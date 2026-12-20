'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const ROOT = path.resolve(__dirname, '..');

const STEP_2A_WRAPPERS = [
    'originalFilterResult',
    'originalSpellConfirm',
    'originalDtChoice',
    'originalMtChoice',
    'originalRenderExampleBox',
    'originalSaveDB'
];

const STEP_2B_WRAPPERS = [
    'originalModelInit',
    'originalSaveAllUserData',
    'originalCheckFilter',
    'originalBuildBackup',
    'originalNormalizeBackup',
    'originalApplyBackup'
];

const STEP_2A_HOOK_CALLS = [
    { method: 'emit', event: 'filter:test-result' },
    { method: 'emit', event: 'study:spell-confirm' },
    { method: 'emit', event: 'study:dt-choice' },
    { method: 'emit', event: 'study:mt-choice' },
    { method: 'emit', event: 'example:rendered' },
    { method: 'emit', event: 'db:before-save' }
];

const STEP_2B_HOOK_CALLS = [
    { method: 'emitAsync', event: 'model:initialized' },
    { method: 'emitAsync', event: 'model:user-data-saved' },
    { method: 'query', event: 'model:check-filter' },
    { method: 'emit', event: 'backup:built' },
    { method: 'emit', event: 'backup:normalized' },
    { method: 'emitAsync', event: 'backup:applied' }
];

function makeClassList() {
    const classes = new Set();
    return {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        contains: n => classes.has(n),
        toggle: (n, force) => {
            if (force === undefined) {
                if (classes.has(n)) classes.delete(n);
                else classes.add(n);
            } else if (force) {
                classes.add(n);
            } else {
                classes.delete(n);
            }
        }
    };
}

function makeFakeEl(extra = {}) {
    const attrs = new Map();
    const listeners = {};
    return {
        innerHTML: '',
        innerText: '',
        textContent: '',
        value: '',
        className: '',
        offsetWidth: 0,
        dataset: {},
        style: {},
        classList: makeClassList(),
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k) ?? null; },
        addEventListener(type, fn) { listeners[type] = fn; },
        querySelector: () => null,
        querySelectorAll: () => [],
        appendChild() {},
        listeners,
        ...extra
    };
}

test('P1-4 Step 2a + 2b 静态契约：12 处 wrapper 从 app.js 与 wrongbook-trash.js 全部消失，app.js 与 wrongbook-trash.js 通过 ZhongriHooks 接线', () => {
    const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const wrongbookSource = fs.readFileSync(path.join(ROOT, 'wrongbook-trash.js'), 'utf8');

    for (const id of [...STEP_2A_WRAPPERS, ...STEP_2B_WRAPPERS]) {
        const re = new RegExp(`\\b${id}\\b`);
        assert.doesNotMatch(wrongbookSource, re, `wrongbook-trash.js 不应再包含已迁移 wrapper: ${id}`);
        assert.doesNotMatch(appSource, re, `app.js 不应包含 wrapper: ${id}`);
    }

    const forbiddenAssignments = [
        /Controller\.processFilterTestResult\s*=/,
        /Controller\.handleSpellConfirm\s*=/,
        /Controller\.handleDtChoiceClick\s*=/,
        /Controller\.handleMtChoiceClick\s*=/,
        /View\.renderExampleBox\s*=/,
        /Model\.saveDB\s*=/,
        /Model\.init\s*=/,
        /Model\.saveAllUserData\s*=/,
        /Model\.checkFilter\s*=/,
        /Controller\.buildBackupPayload\s*=/,
        /Controller\.normalizeBackupPayload\s*=/,
        /Controller\.applyBackupPayload\s*=/
    ];
    for (const re of forbiddenAssignments) {
        assert.doesNotMatch(wrongbookSource, re, `wrongbook-trash.js 不应再覆盖方法: ${re}`);
    }

    for (const { method, event } of [...STEP_2A_HOOK_CALLS, ...STEP_2B_HOOK_CALLS]) {
        assert.match(
            appSource,
            new RegExp(`ZhongriHooks\\.${method}\\(\\s*['"]${event}['"]`),
            `app.js 必须通过 ZhongriHooks.${method}('${event}', ...) 接线`
        );
        assert.match(
            wrongbookSource,
            new RegExp(`ZhongriHooks\\.on\\(\\s*['"]${event}['"]`),
            `wrongbook-trash.js 必须通过 ZhongriHooks.on('${event}', ...) 监听事件`
        );
    }
});

test('ZhongriHooks 总线扩展：emitAsync 按序 await 且忽略返回值，query 返回首个非 undefined 结果，总线保持冻结', async () => {
    const { context } = loadApp();
    const ZhongriHooks = vm.runInContext('ZhongriHooks', context);

    assert.equal(Object.isFrozen(ZhongriHooks), true, 'ZhongriHooks 必须保持 Object.freeze');
    assert.equal(typeof ZhongriHooks.on, 'function');
    assert.equal(typeof ZhongriHooks.emit, 'function');
    assert.equal(typeof ZhongriHooks.emitAsync, 'function');
    assert.equal(typeof ZhongriHooks.query, 'function');

    // emitAsync: 无监听直接返回 undefined
    assert.equal(await ZhongriHooks.emitAsync('test:empty-async', {}), undefined);

    // emitAsync: 按注册顺序严格 await，返回值不用于改写流程
    const order = [];
    const offA1 = ZhongriHooks.on('test:seq-async', async payload => {
        order.push(`start-1:${payload.tag}`);
        await Promise.resolve();
        await new Promise(resolve => setTimeout(resolve, 10));
        order.push('end-1');
        return 'ignored-1';
    });
    const offA2 = ZhongriHooks.on('test:seq-async', payload => {
        order.push(`sync-2:${payload.tag}`);
        return 'ignored-2';
    });
    const asyncRet = await ZhongriHooks.emitAsync('test:seq-async', { tag: 'ok' });
    assert.equal(asyncRet, undefined, 'emitAsync 返回值应为 undefined');
    assert.deepEqual(order, ['start-1:ok', 'end-1', 'sync-2:ok']);
    offA1();
    offA2();

    // query: 无监听返回 undefined
    assert.equal(ZhongriHooks.query('test:empty-query', {}), undefined);

    // query: 返回首个 !== undefined 的结果（包括 false），并短路后续监听
    const queryCalls = [];
    const offQ1 = ZhongriHooks.on('test:query', ({ mode }) => {
        queryCalls.push('q1');
        if (mode === 'first-false') return false;
        return undefined;
    });
    const offQ2 = ZhongriHooks.on('test:query', ({ mode }) => {
        queryCalls.push('q2');
        if (mode === 'second-val') return 0;
        return undefined;
    });
    const offQ3 = ZhongriHooks.on('test:query', () => {
        queryCalls.push('q3');
        return 'should-not-run';
    });

    assert.equal(ZhongriHooks.query('test:query', { mode: 'first-false' }), false);
    assert.deepEqual(queryCalls, ['q1'], '命中 false 后应立即短路');

    queryCalls.length = 0;
    assert.equal(ZhongriHooks.query('test:query', { mode: 'second-val' }), 0);
    assert.deepEqual(queryCalls, ['q1', 'q2'], '命中 0 后应短路后续 handler');

    offQ3();
    queryCalls.length = 0;
    assert.equal(ZhongriHooks.query('test:query', { mode: 'none' }), undefined);
    assert.deepEqual(queryCalls, ['q1', 'q2'], '全返回 undefined 时应返回 undefined');
    offQ1();
    offQ2();
});

test('等价性 1：processFilterTestResult 在未锁定时记录 wrongBook 与 FSRS，锁定时拦阻', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWord = Model.db.find(w => w.lang === 'en');
    const enIdx = Model.db.indexOf(enWord);

    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    try {
        const displaySelect = makeFakeEl({ value: 'kana' });
        const origGetEl = View.getEl.bind(View);
        View.getEl = id => (id === 'test-display-select' ? displaySelect : origGetEl(id));
        View.playStudyFeedback = () => {};

        Model.state.mode = 'filter-test';
        Model.state.studyQueue = [enIdx];
        Model.state.currentIndex = 0;
        Model.state.isAnimating = false;

        Controller.processFilterTestResult(false);

        const record = Model.wrongBook[enWord._id];
        assert.ok(record, '答错后应记录错题');
        assert.equal(record.totalWrong, 1);
        assert.equal(record.dimensions.spell, 1, '英语 kana 模式归一为 word → spelling → spell');
        assert.equal(record.recentAnswers[0].source, 'filter');
        assert.equal(record.recentAnswers[0].userAnswer, '自评错误');
        assert.equal(record.recentAnswers[0].correctAnswer, enWord.word);

        const fsrsKey = `en:${enWord._id}:spelling`;
        assert.ok(Model.fsrsCards[fsrsKey], '筛选检验后应写入 FSRS 卡片');
        assert.equal(Model.fsrsCards[fsrsKey].reps, 1);

        // 此时 isAnimating 已为 true，再次调用不得重复记录
        Controller.processFilterTestResult(false);
        assert.equal(Model.wrongBook[enWord._id].totalWrong, 1);
        assert.equal(Model.fsrsCards[fsrsKey].reps, 1);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 2：handleSpellConfirm 在正确/错误/空输入/锁定下与原 wrapper 行为完全一致', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWord = Model.db.find(w => w.lang === 'en' && /^[a-zA-Z]+$/.test(w.word));
    assert.ok(enWord);

    const EnglishInput = vm.runInContext('EnglishInput', context);
    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.showRoteFullCard = () => {};
    View.syncRootsDisplay = () => {};
    View.revealStudyAnswer = () => {};

    const inputEl = makeFakeEl();
    try {
        // 1. 空输入不记录
        Model.state.mode = 'rote-learning';
        Model.state.isAnimating = false;
        EnglishInput.buffer = '';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id], undefined, '空输入不应记录学习结果');

        // 2. 拼写错误记录 wrongBook（含 userAnswer 与 correctAnswer）
        EnglishInput.buffer = 'wrongspell';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].userAnswer, 'wrongspell');
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].question, '键盘拼写');

        // 3. 拼写正确（即使内部调用了 EnglishInput.reset()）仍应记录正确并推进 correctStreak
        Model.state.isAnimating = false;
        EnglishInput.buffer = enWord.word;
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(EnglishInput.buffer, '', '原逻辑应已重置 EnglishInput.buffer');
        assert.equal(Model.wrongBook[enWord._id].correctStreak, 1, '答对后应更新连对计数');
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].correct, true);
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].userAnswer, enWord.word.toLowerCase());

        // 4. 锁定时不记录
        assert.equal(Model.state.isAnimating, true);
        EnglishInput.buffer = 'anotherwrong';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id].totalWrong, 1, 'isAnimating 锁定时不应记录');

        // 5. 日语拼写：错误与正确（含 rote-learning 中 RomajiEngine.reset() 后仍保留 pre-reset userAnswer）
        const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja' && w.kana);
        assert.ok(jaWord);
        const RomajiEngine = vm.runInContext('RomajiEngine', context);
        const expectedJaTarget = String(jaWord.kana || jaWord.word || '').replace(/[【】\[\]()（）\s]/g, '');
        const firstJaKana = expectedJaTarget.split(/[\/／・,，;；]/)[0].replace(/[\u4E00-\u9FFF々〆ヶ]/g, '');

        Model.state.mode = 'rote-learning';
        Model.state.isAnimating = false;
        RomajiEngine.reset();
        RomajiEngine.raw = 'ちがう';
        Controller.handleSpellConfirm(inputEl, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.reading, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, 'ちがう');
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correctAnswer, expectedJaTarget);

        Model.state.isAnimating = false;
        RomajiEngine.reset();
        RomajiEngine.raw = firstJaKana;
        Controller.handleSpellConfirm(inputEl, jaWord, 'word');
        assert.equal(RomajiEngine.getFinalText(), '', '原逻辑应已重置 RomajiEngine');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, firstJaKana);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 3：handleDtChoiceClick 在答错/答对/锁定时等价记录 wrongBook', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja');
    const jaIdx = Model.db.indexOf(jaWord);

    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    context.requestAnimationFrame = fn => fn();
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.syncRootsDisplay = () => {};

    const exBox = makeFakeEl();
    const origGetById = context.document.getElementById;
    context.document.getElementById = id => (id === 'w-example-box' ? exBox : origGetById(id));

    try {
        Model.state.mode = 'dual-track';
        Model.state.studyQueue = [jaIdx];
        Model.state.currentIndex = 0;
        Model.state.isAnimating = false;

        const wrongBtn = makeFakeEl({
            querySelector: sel => (sel === 'span:last-child' ? { textContent: '错误释义' } : null)
        });
        Controller.handleDtChoiceClick(wrongBtn, false);
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.meaning, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, '错误释义');
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correctAnswer, jaWord.meaning);

        const rightBtn = makeFakeEl({ textContent: jaWord.meaning });
        Controller.handleDtChoiceClick(rightBtn, true);
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);

        // 此时 isAnimating = true，再次触发不得写入
        Controller.handleDtChoiceClick(wrongBtn, false);
        assert.equal(Model.wrongBook[jaWord._id].totalWrong, 1);
    } finally {
        context.setTimeout = origSetTimeout;
        context.document.getElementById = origGetById;
    }
});

test('等价性 4：handleMtChoiceClick 覆盖答错早退、memory-test 早退与 rote-learning 路径', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja');
    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.syncRootsDisplay = () => {};
    View.revealStudyElement = () => {};
    View.showRoteFullCard = () => {};

    const wMeaning = makeFakeEl();
    const origGetEl = View.getEl.bind(View);
    View.getEl = id => (id === 'w-meaning' ? wMeaning : origGetEl(id));

    try {
        // 1. memory-test 第 1 轮答错（走 !isCorrect 分支）
        Model.state.mode = 'memory-test';
        Model.state.mtRound = 1;
        Model.state.mtStep = 1;
        Model.state.isAnimating = false;
        const wrongBtn = makeFakeEl({ textContent: '误选' });
        Controller.handleMtChoiceClick(wrongBtn, false, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.meaning, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, '误选');

        // 2. memory-test 第 1 轮答对（走 memory-test 分支）
        const rightBtn = makeFakeEl({ textContent: jaWord.meaning });
        Controller.handleMtChoiceClick(rightBtn, true, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);

        // 3. rote-learning 答对（走 rote-learning 分支）
        Model.state.mode = 'rote-learning';
        Model.state.mtStep = 1;
        Model.state.isAnimating = false;
        Controller.handleMtChoiceClick(rightBtn, true, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 2);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 5：View.renderExampleBox 仅对 dt-example-box + word 挂载删除按钮，并触发 deleteExample', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const word = Model.db[0];
    const appendedButtons = [];
    const actionRow = makeFakeEl({
        appendChild(btn) { appendedButtons.push(btn); }
    });
    const exItem = makeFakeEl({
        querySelector: sel => (sel === '.dt-ex-jp' ? actionRow : null)
    });
    const detailBox = makeFakeEl({
        querySelectorAll: sel => (sel === '.ex-item' ? [exItem] : [])
    });
    const studyBox = makeFakeEl({
        querySelectorAll: sel => (sel === '.ex-item' ? [exItem] : [])
    });

    const origGetEl = View.getEl.bind(View);
    View.getEl = id => {
        if (id === 'dt-example-box') return detailBox;
        if (id === 'w-example-box') return studyBox;
        return origGetEl(id);
    };

    const createdButtons = [];
    const origCreateEl = context.document.createElement;
    context.document.createElement = tag => {
        const el = makeFakeEl({ tagName: tag });
        createdButtons.push(el);
        return el;
    };

    let deletedArgs = null;
    const origDeleteExample = Controller.deleteExample;
    Controller.deleteExample = (w, idx) => { deletedArgs = { w, idx }; };

    try {
        // 1. 非 dt-example-box 不挂载删除按钮
        View.renderExampleBox('今日は晴れです / 今天晴天', 'w-example-box', 'normal', word);
        assert.equal(appendedButtons.length, 0);

        // 2. dt-example-box 且传入 word 时挂载删除按钮
        View.renderExampleBox('今日は晴れです / 今天晴天', 'dt-example-box', 'normal', word);
        assert.equal(appendedButtons.length, 1);
        assert.equal(actionRow.classList.contains('has-example-actions'), true);
        assert.equal(appendedButtons[0].className, 'example-delete-btn');
        assert.equal(appendedButtons[0].getAttribute('aria-label'), '删除这条例句');

        // 点击删除按钮应调用 Controller.deleteExample(word, 0)
        let stopped = false;
        appendedButtons[0].listeners.click({ stopPropagation() { stopped = true; } });
        assert.equal(stopped, true);
        assert.deepEqual(deletedArgs, { w: word, idx: 0 });
    } finally {
        context.document.createElement = origCreateEl;
        Controller.deleteExample = origDeleteExample;
    }
});

test('等价性 6：Model.saveDB 在持久化前同步补齐缺失 _id 并返回存储 Promise', async () => {
    const storage = createStorage();
    const { Model } = loadApp(storage);
    await Model.init();

    const newWord = {
        word: '試す',
        kana: 'ためす',
        meaning: '尝试',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    };
    Model.db.push(newWord);

    const pending = Model.saveDB();
    assert.ok(typeof newWord._id === 'string' && newWord._id.length > 0, 'saveDB 必须同步补齐 _id');
    assert.ok(pending && typeof pending.then === 'function', 'saveDB 必须保留返回 Promise 的语义');
    await pending;

    const persisted = storage.idb.get('userWords_v1');
    assert.ok(
        Array.isArray(persisted) && persisted.some(w => w._id === newWord._id && w.word === '試す'),
        '持久化结果应包含已分配稳定 _id 的词条'
    );
});

test('等价性 7：Model.init 加载 wrongBook 与 recycleBin，含旧 ID 迁移、损坏兜底与过期清理', async () => {
    const storage = createStorage();
    // 先启动一次获取真实内置词条用于构造旧 ID 映射与合法回收站条目
    const seed = loadApp(storage);
    await seed.Model.init();
    const targetWord = seed.Model.db.find(w => (w.lang || 'ja') === 'ja');
    assert.ok(targetWord);

    const activeTrashItem = {
        id: 'trash-active-1',
        kind: 'word',
        label: '保留词',
        deletedAt: new Date().toISOString(),
        expiresAt: Date.now() + 86400000,
        payload: { word: { _id: 'u-trash-1', word: '森', kana: 'もり', meaning: '森林', folder: '默认词库', lang: 'ja' } }
    };
    const expiredTrashItem = {
        id: 'trash-expired-1',
        kind: 'word',
        label: '过期词',
        deletedAt: new Date(Date.now() - 40 * 86400000).toISOString(),
        expiresAt: Date.now() - 1000,
        payload: { word: { _id: 'u-trash-2', word: '林', kana: 'はやし', meaning: '树林', folder: '默认词库', lang: 'ja' } }
    };

    storage.idb.set('wrongBook_v1', {
        'legacy-stale-id': {
            wordId: 'legacy-stale-id',
            word: targetWord.word,
            lang: targetWord.lang || 'ja',
            folder: targetWord.folder,
            totalWrong: 2,
            status: 'new',
            dimensions: { spell: 0, listening: 0, reading: 1, meaning: 1 }
        },
        'unloaded-en-id': {
            wordId: 'unloaded-en-id',
            word: 'serendipity',
            lang: 'en',
            folder: '四级词汇',
            totalWrong: 1,
            status: 'new',
            dimensions: { spell: 1, listening: 0, reading: 0, meaning: 0 }
        }
    });
    storage.idb.set('recycleBin_v1', [activeTrashItem, expiredTrashItem]);

    const fresh = loadApp(storage);
    await fresh.Model.init();

    assert.equal(fresh.Model.wrongBook['legacy-stale-id'], undefined, '旧 ID 应迁移后删除');
    assert.equal(fresh.Model.wrongBook[targetWord._id]?.totalWrong, 2, '错题记录应映射到真实 word._id');
    assert.equal(fresh.Model.wrongBook[targetWord._id]?.wordId, targetWord._id);
    assert.equal(fresh.Model.wrongBook['unloaded-en-id']?.totalWrong, 1, '未加载语言的错题记录应保留');
    assert.deepEqual(
        fresh.Model.recycleBin.map(item => item.id),
        ['trash-active-1'],
        'init 时应加载并清理过期回收站条目'
    );
    assert.ok(storage.idb.get('wrongBook_v1')[targetWord._id], '重映射后的 wrongBook 应回写存储');

    // 非法存储类型兜底（array wrongBook / non-array recycleBin）
    const corruptStorage = createStorage();
    corruptStorage.idb.set('wrongBook_v1', ['corrupt']);
    corruptStorage.idb.set('recycleBin_v1', { corrupt: true });
    const recovered = loadApp(corruptStorage);
    await recovered.Model.init();
    assert.deepEqual({ ...recovered.Model.wrongBook }, {});
    assert.deepEqual([...recovered.Model.recycleBin], []);
});

test('等价性 8：Model.saveAllUserData 一并持久化 wrongBook 与 recycleBin', async () => {
    const storage = createStorage();
    const { Model } = loadApp(storage);
    await Model.init();

    const word = Model.db[0];
    Model.wrongBook[word._id] = {
        wordId: word._id,
        word: word.word,
        lang: word.lang || 'ja',
        totalWrong: 3,
        status: 'repeated',
        dimensions: { spell: 1, listening: 0, reading: 1, meaning: 1 }
    };
    Model.recycleBin = [{
        id: 'trash-save-all-1',
        kind: 'word',
        label: '保存测试',
        deletedAt: new Date().toISOString(),
        expiresAt: Date.now() + 86400000,
        payload: { word: { _id: 'u-sa-1', word: '空', kana: 'そら', meaning: '天空', folder: '默认词库', lang: 'ja' } }
    }];

    await Model.saveAllUserData();

    assert.equal(storage.idb.get('wrongBook_v1')?.[word._id]?.totalWrong, 3, 'saveAllUserData 应保存 wrongBook');
    assert.deepEqual(
        storage.idb.get('recycleBin_v1')?.map(i => i.id),
        ['trash-save-all-1'],
        'saveAllUserData 应保存 recycleBin'
    );
});

test('等价性 9：Model.checkFilter 支持全部 virtual_wrong_* 维度，非 virtual 与未知 filter 走原逻辑', async () => {
    const { Model } = loadApp();
    await Model.init();

    const [wordSpell, wordResolved, wordRepeated, wordClean] = Model.db;
    assert.ok(wordSpell && wordResolved && wordRepeated && wordClean);

    Model.wrongBook[wordSpell._id] = {
        wordId: wordSpell._id,
        totalWrong: 1,
        status: 'new',
        dimensions: { spell: 1, listening: 0, reading: 0, meaning: 0 }
    };
    Model.wrongBook[wordResolved._id] = {
        wordId: wordResolved._id,
        totalWrong: 2,
        status: 'resolved',
        dimensions: { spell: 2, listening: 0, reading: 0, meaning: 0 }
    };
    Model.wrongBook[wordRepeated._id] = {
        wordId: wordRepeated._id,
        totalWrong: 4,
        status: 'repeated',
        dimensions: { spell: 0, listening: 1, reading: 1, meaning: 2 }
    };

    // virtual_wrong_all：活跃错题为 true，已解决与无错题为 false
    assert.equal(Model.checkFilter(wordSpell, 'virtual_wrong_all'), true);
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_all'), true);
    assert.equal(Model.checkFilter(wordResolved, 'virtual_wrong_all'), false);
    assert.equal(Model.checkFilter(wordClean, 'virtual_wrong_all'), false);

    // virtual_wrong_spell / listening / reading / meaning
    assert.equal(Model.checkFilter(wordSpell, 'virtual_wrong_spell'), true);
    assert.equal(Model.checkFilter(wordResolved, 'virtual_wrong_spell'), false);
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_spell'), false);
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_listening'), true);
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_reading'), true);
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_meaning'), true);

    // virtual_wrong_repeated / virtual_wrong_resolved
    assert.equal(Model.checkFilter(wordRepeated, 'virtual_wrong_repeated'), true);
    assert.equal(Model.checkFilter(wordSpell, 'virtual_wrong_repeated'), false);
    assert.equal(Model.checkFilter(wordResolved, 'virtual_wrong_resolved'), true);
    assert.equal(Model.checkFilter(wordSpell, 'virtual_wrong_resolved'), false);

    // 非 virtual 走原逻辑
    assert.equal(Model.checkFilter(wordClean, 'all'), true);
    assert.equal(Model.checkFilter(wordClean, wordClean.folder), true);
    assert.equal(Model.checkFilter(wordClean, '不存在的词库名'), false);

    // 未知 virtual_wrong_* 同样回落原逻辑（不会返回 undefined）
    assert.equal(Model.checkFilter(wordClean, 'virtual_wrong_nonexistent'), false);
});

test('等价性 10：buildBackupPayload 与 normalizeBackupPayload 携带 wrongBook/recycleBin 且 backupVersion >= 7', async () => {
    const { Model, Controller } = loadApp();
    await Model.init();

    const word = Model.db[0];
    Model.wrongBook[word._id] = {
        wordId: word._id,
        word: word.word,
        lang: word.lang || 'ja',
        totalWrong: 1,
        status: 'new',
        dimensions: { spell: 1, listening: 0, reading: 0, meaning: 0 }
    };
    Model.recycleBin = [{
        id: 'trash-bk-1',
        kind: 'word',
        label: '备份词',
        deletedAt: new Date().toISOString(),
        expiresAt: Date.now() + 86400000,
        payload: { word: { _id: 'u-bk-1', word: '海', kana: 'うみ', meaning: '大海', folder: '默认词库', lang: 'ja' } }
    }];

    const built = Controller.buildBackupPayload('manual');
    assert.ok(built.backupVersion >= 7, 'backupVersion 应 >= 7');
    assert.equal(built.data.wrongBook[word._id]?.totalWrong, 1);
    assert.deepEqual(built.data.recycleBin.map(i => i.id), ['trash-bk-1']);

    // 深拷贝隔离：修改导出 payload 不污染内存状态
    built.data.wrongBook[word._id].totalWrong = 99;
    built.data.recycleBin.push({ id: 'mutated' });
    assert.equal(Model.wrongBook[word._id].totalWrong, 1);
    assert.equal(Model.recycleBin.length, 1);

    // normalizeBackupPayload：新版格式保留 wrongBook / recycleBin
    const normalized = Controller.normalizeBackupPayload(JSON.parse(JSON.stringify(built)));
    assert.equal(normalized.data.wrongBook[word._id]?.totalWrong, 99);
    assert.equal(normalized.data.recycleBin.length, 2);

    // normalizeBackupPayload：缺失字段兜底为 {} / []（含旧版 v4 格式）
    const legacyNormalized = Controller.normalizeBackupPayload({
        db: [],
        folders: ['默认词库']
    });
    assert.deepEqual({ ...legacyNormalized.data.wrongBook }, {});
    assert.deepEqual([...legacyNormalized.data.recycleBin], []);

    // 非法备份依然抛错
    assert.throws(() => Controller.normalizeBackupPayload({ invalid: true }), /无法识别此备份文件/);
});

test('等价性 11：applyBackupPayload 恢复并保存 wrongBook/recycleBin、更新统计并返还 report', async () => {
    const storage = createStorage();
    const { Model, View, Controller } = loadApp(storage);
    await Model.init();

    const word = Model.db.find(w => (w.lang || 'ja') === 'ja');
    assert.ok(word);

    const backup = Controller.buildBackupPayload('manual');
    backup.data.wrongBook = {
        [word._id]: {
            wordId: word._id,
            word: word.word,
            lang: word.lang || 'ja',
            totalWrong: 2,
            status: 'new',
            dimensions: { spell: 1, listening: 0, reading: 1, meaning: 0 }
        }
    };
    backup.data.recycleBin = [
        null,
        {
            id: 'trash-apply-ok',
            kind: 'word',
            label: '恢复词',
            deletedAt: new Date().toISOString(),
            expiresAt: Date.now() + 86400000,
            payload: { word: { _id: 'u-apply-1', word: '山', kana: 'やま', meaning: '山', folder: '默认词库', lang: 'ja' } }
        }
    ];

    const wrongCountEl = makeFakeEl();
    const trashCountEl = makeFakeEl();
    const origGetEl = View.getEl.bind(View);
    View.getEl = id => {
        if (id === 'settings-wrong-count') return wrongCountEl;
        if (id === 'settings-trash-count') return trashCountEl;
        return origGetEl(id);
    };

    let recycleRendered = 0;
    const origRenderRecycleBin = Controller.renderRecycleBin;
    Controller.renderRecycleBin = () => { recycleRendered += 1; };

    try {
        const normalized = Controller.normalizeBackupPayload(JSON.parse(JSON.stringify(backup)));
        const report = await Controller.applyBackupPayload(normalized);

        assert.equal(Model.wrongBook[word._id]?.totalWrong, 2, 'wrongBook 应已恢复到内存');
        assert.deepEqual(Model.recycleBin.map(i => i.id), ['trash-apply-ok'], 'recycleBin 应已清洗并恢复到内存');
        assert.equal(storage.idb.get('wrongBook_v1')?.[word._id]?.totalWrong, 2, 'wrongBook 应已持久化');
        assert.deepEqual(
            storage.idb.get('recycleBin_v1')?.map(i => i.id),
            ['trash-apply-ok'],
            'recycleBin 应已持久化'
        );
        assert.equal(recycleRendered, 1, '应调用 renderRecycleBin()');
        assert.equal(wrongCountEl.textContent, 1, '应更新设置页错题统计');
        assert.equal(trashCountEl.textContent, 1, '应更新设置页回收站统计');
        assert.deepEqual({ ...report }, { invalidFolders: 0, droppedRecycleItems: 1 });
        assert.equal(Controller.lastBackupImportReport, report);
    } finally {
        Controller.renderRecycleBin = origRenderRecycleBin;
    }
});
