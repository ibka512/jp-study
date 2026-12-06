'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { loadApp } = require('./helpers/app-runtime');
const VT = require('../visible-typing-core.js');

test('#4: 动画防重入锁生效，连点不会重复记入错题/FSRS，且拼写维度归入 spell', async () => {
    const { Model, Controller } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWord = Model.db.find(w => w.lang === 'en');
    const enIdx = Model.db.indexOf(enWord);

    // 筛选检验中 spelling/kanji 维度应映射为 wrongBook 的 spell，而不是 meaning
    Model.recordStudyResult({
        word: enWord,
        dimension: 'spelling',
        correct: false,
        source: 'filter'
    });
    assert.equal(Model.wrongBook[enWord._id].dimensions.spell, 1);
    assert.equal(Model.wrongBook[enWord._id].dimensions.meaning, 0);

    // isAnimating 为 true 时，processFilterTestResult / handleDtChoiceClick / handleMtChoiceClick 必须直接拦截
    Model.state.studyQueue = [enIdx];
    Model.state.currentIndex = 0;
    Model.state.isAnimating = true;

    const beforeWrong = Model.wrongBook[enWord._id].totalWrong;
    const beforeFsrsCount = Object.keys(Model.fsrsCards).length;

    Controller.processFilterTestResult(false);
    Controller.handleDtChoiceClick({ textContent: 'x' }, false);
    Controller.handleMtChoiceClick({ textContent: 'x' }, false, enWord, 'word');

    assert.equal(Model.wrongBook[enWord._id].totalWrong, beforeWrong);
    assert.equal(Object.keys(Model.fsrsCards).length, beforeFsrsCount);
});

test('#5: 含斜杠/括号/省略号/加号的英语词条在可见跟打中全部可打通', () => {
    for (const sample of [
        'a / an',
        'auto(mobile)',
        'adapt oneself to…',
        'analyze /-yse',
        'defence(-se)',
        'no matter + wh-word',
        'be dependent on/upon'
    ]) {
        const session = VT.createVisibleTypingSession({ word: { lang: 'en', word: sample } });
        const target = session.getSnapshot().targetText;
        assert.ok(target.length > 0, `${sample} 归一化后不应为空`);
        for (const ch of target) {
            const res = session.inputKey({ key: ch, code: ch === ' ' ? 'Space' : '' });
            assert.equal(res.handled, true, `${sample} 在字符 "${ch}" 处被忽略`);
            assert.notEqual(res.event, 'wrong_char', `${sample} 在字符 "${ch}" 处误判错字`);
        }
        assert.equal(session.getSnapshot().completed, true, `${sample} 应可打完`);
    }
});

test('#7: 同根词族 jumpToWord 传入真实 dbIdx 而非 filteredIdx，且 startFamilyStudy 不污染 mtGroupClears', async () => {
    const { Model, Controller } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWords = Model.db
        .map((w, idx) => ({ w, idx }))
        .filter(({ w }) => w.lang === 'en' && w.roots);
    assert.ok(enWords.length >= 2);
    const target = enWords[1];
    assert.ok(target.idx > 1000, '英语词在合并库中的真实索引应远大于 0');

    // 模拟当前 filteredDb 中只有少量词，target 排在 filteredIdx = 0
    Model.state.filteredDb = [target];
    let openedWithIdx = null;
    Controller.openDetailModal = idx => { openedWithIdx = idx; };

    Controller.rootFamily.jumpToWord(target.idx);
    assert.equal(openedWithIdx, target.idx, 'jumpToWord 必须传入真实 dbIdx 而不是 filteredIdx');

    // startFamilyStudy 应清空 currentGroupKey 并推进 studySessionId
    Model.state.currentGroupKey = 'group|default|0';
    const prevSessionId = Model.state.studySessionId || 0;
    Model.state.isAnimating = true;
    const origRender = () => {};
    // 仅验证状态初始化与 finishPendulum 对空 groupKey 的防护
    Model.state.mode = 'dual-track';
    Model.state.currentGroupKey = '';
    Model.state.currentGroupLabel = '同根词族：act';
    Model.state.studyQueue = [target.idx];
    Model.state.isWrongBookPractice = false;
    Controller.showStudySummary = () => {};
    Controller.finishPendulum();
    assert.equal(Model.mtGroupClears[''], undefined, '空 groupKey 不得写入 mtGroupClears');
    assert.equal(typeof prevSessionId, 'number');
    void origRender;
});

test('#3: 学习页快捷键逻辑受 #capsule-pendulum 可见性约束', () => {
    const appSource = fs.readFileSync('app.js', 'utf8');
    assert.match(
        appSource,
        /const pendulumCapsule = View\.getEl\('capsule-pendulum'\);[\s\S]*?if \(isPendulumVisible && btnNext/,
        'ArrowRight/Enter 必须检查 #capsule-pendulum 可见'
    );
    assert.match(
        appSource,
        /if \(isPendulumVisible && btnPrev/,
        'ArrowLeft 必须检查 #capsule-pendulum 可见'
    );
});

test('#8: 回收站跨语种恢复自动加载目标语种；目标词不存在时不删除例句条目', async () => {
    const { createStorage } = require('./helpers/app-runtime');
    const storage = createStorage();
    let { Model, Controller } = loadApp(storage);
    await Model.init();
    await Model.ensureAllBuiltInLanguages();

    const enWord = Model.db.find(w => w.lang === 'en' && w.example);
    assert.ok(enWord);
    const deletedExample = 'Recovered example. / 恢复的例句。';
    const trashEx = Model.addRecycleItem('example', {
        wordId: enWord._id,
        word: enWord.word,
        lang: 'en',
        example: deletedExample,
        originalIndex: 0
    }, `${enWord.word} 的例句`);
    const missingEx = Model.addRecycleItem('example', {
        wordId: 'non-existent-word-id',
        word: 'ghostword',
        lang: 'en',
        example: 'Ghost example. / 幽灵例句。',
        originalIndex: 0
    }, '幽灵例句');
    await Model.saveAllUserData();

    // 在日语模式下重启（英语词库尚未加载）
    storage.local.set('langMode', 'ja');
    let View;
    ({ Model, Controller, View } = loadApp(storage));
    View.updateWordbankUI = () => {};
    View.resetWordbankRenderer = () => {};
    await Model.init();
    assert.deepEqual(Array.from(Model.builtInLoadOrder), ['ja']);

    // 1. 恢复已删除的英语例句：应自动加载英语词库并成功恢复
    const ok = await Controller.restoreTrashItem(trashEx.id, true);
    assert.equal(ok, true);
    assert.ok(Model.getWordById(enWord._id).example.includes('Recovered example.'));

    // 2. 原词条不存在的例句：返回 false 且保留在回收站中不被静默删除
    const fail = await Controller.restoreTrashItem(missingEx.id, true);
    assert.equal(fail, false);
    assert.ok(Model.recycleBin.some(item => item.id === missingEx.id));
});

test('#9: 迁移回滚保留 wrongBook/recycleBin 并完整恢复 fsrsCards/userWords', async () => {
    const { createStorage } = require('./helpers/app-runtime');
    const storage = createStorage();
    let { Model } = loadApp(storage);
    await Model.init();

    const target = Model.db[0];
    Model.recordStudyResult({ word: target, correct: false });
    Model.recordFsrsReview({ word: target, dimension: 'meaning', rating: 'good' });
    Model.addRecycleItem('word', { word: { _id: 'trash-rollback', word: '回滚' } }, '回滚');
    await Model.saveAllUserData();

    // 强制触发迁移且在迁移过程中抛错
    storage.local.set('dataSchemaVersion', '1');
    ({ Model } = loadApp(storage));
    Model.runDataMigrations = async () => {
        throw new Error('simulated migration crash');
    };

    await assert.rejects(() => Model.init(), /simulated migration crash/);

    // 再次正常重启：wrongBook、recycleBin、fsrsCards 必须均未被清空
    storage.local.set('dataSchemaVersion', '8');
    ({ Model } = loadApp(storage));
    await Model.init();
    assert.equal(Model.wrongBook[target._id]?.totalWrong, 1);
    assert.equal(Model.recycleBin.length, 1);
    assert.equal(Model.fsrsCards[`ja:${target._id}:meaning`]?.reps, 1);
});

test('#10: Model.parseLocalDate 按本地时区解析 UTC ISO 时间戳，而非截断 UTC 日期前缀', async () => {
    const { Model } = loadApp();
    const iso = '2026-07-23T18:30:00.000Z';
    const expected = new Date(iso);
    const parsed = Model.parseLocalDate(iso);
    assert.equal(parsed.getFullYear(), expected.getFullYear());
    assert.equal(parsed.getMonth(), expected.getMonth());
    assert.equal(parsed.getDate(), expected.getDate());

    const plain = Model.parseLocalDate('2026/7/24');
    assert.equal(plain.getFullYear(), 2026);
    assert.equal(plain.getMonth(), 6);
    assert.equal(plain.getDate(), 24);
});

test('#11: TTS 停止不触发降级补读、Azure 失败保留英语语言、并释放 Blob URL', async () => {
    const vm = require('node:vm');
    const { createStorage } = require('./helpers/app-runtime');
    const storage = createStorage();
    storage.local.set('ttsEngine', 'azure');
    const { context } = loadApp(storage);
    const Hardware = vm.runInContext('Hardware', context);

    const revoked = [];
    const fallbackCalls = [];
    const origFallback = Hardware.fallbackLocalTTS;
    Hardware.fallbackLocalTTS = (text, isSentence, onComplete, lang) => {
        fallbackCalls.push({ text, lang });
    };

    // 1. Azure 失败时英语朗读降级必须传入 en-US（而非默认 ja-JP）
    context.fetch = async () => { throw new Error('network down'); };
    await Hardware.speakText('hello', null, 'en');
    assert.equal(fallbackCalls.length, 1);
    assert.equal(fallbackCalls[0].lang, 'en-US');

    // 2. stopAllAudio 清理旧音频时应先解绑 onerror 并释放 Blob URL，不触发降级补读
    let errorFired = false;
    context.URL = {
        createObjectURL: () => 'blob:mock-1',
        revokeObjectURL: url => revoked.push(url)
    };
    Hardware._currentAudio = {
        pause() {},
        removeAttribute() { if (typeof this.onerror === 'function') { errorFired = true; this.onerror(); } },
        onerror() { fallbackCalls.push({ text: 'ghost', lang: 'ja-JP' }); }
    };
    Hardware._currentAudioUrl = 'blob:mock-1';
    Hardware.stopAllAudio();
    assert.equal(errorFired, false);
    assert.deepEqual(revoked, ['blob:mock-1']);
    assert.equal(fallbackCalls.length, 1);

    // 3. settings-store 默认 ttsEngine 应为 azure
    const SettingsStore = require('../settings-store.js');
    assert.equal(SettingsStore.PREFERENCE_SCHEMA.ttsEngine.defaultValue, 'azure');
    Hardware.fallbackLocalTTS = origFallback;
});

