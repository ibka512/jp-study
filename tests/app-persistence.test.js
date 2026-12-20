'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createStorage, loadApp } = require('./helpers/app-runtime');

for (const [editedLanguage, startupLanguage] of [['en', 'ja'], ['ja', 'en']]) {
    test(`${editedLanguage} 数据在 ${startupLanguage} 重启、编辑保存及再次切换后保留`, async () => {
        const storage = createStorage();
        let { Model } = loadApp(storage);
        await Model.init();
        await Model.ensureAllBuiltInLanguages();
        const words = Model.db.filter(word => word.lang === editedLanguage);
        const edited = words[0];
        const deletedId = words[1]._id;
        edited.meaning = '审计回归自定义释义';
        Model.stars.push(edited._id);
        Model.recordStudyResult({ word: edited, correct: false });
        Model.db = Model.db.filter(word => word._id !== deletedId);
        await Model.saveAllUserData();
        storage.local.set('langMode', startupLanguage);

        ({ Model } = loadApp(storage));
        await Model.init();
        assert.deepEqual(Array.from(Model.builtInLoadOrder), [startupLanguage], '仍按语言延迟加载');
        assert.ok(Model.stars.includes(edited._id), '重启不能清空未加载语言的收藏');
        assert.equal(Model.wrongBook[edited._id]?.totalWrong, 1, '重启不能清空错题');
        Model.db.find(word => word.lang === startupLanguage).meaning = '另一语言的正常编辑';
        await Model.saveDB();

        ({ Model } = loadApp(storage));
        await Model.init();
        await Model.ensureBuiltInLanguage(editedLanguage);
        assert.equal(Model.getWordById(edited._id).meaning, '审计回归自定义释义');
        assert.equal(Model.getWordById(deletedId), null, '删除标记不能因另一语言保存而丢失');
        assert.ok(Model.stars.includes(edited._id));
        assert.equal(Model.wrongBook[edited._id]?.totalWrong, 1);
    });
}

test('降级写入在重启和主存储恢复后仍为最新值，并可继续正常保存', async () => {
    const storage = createStorage();
    let { Model } = loadApp(storage);
    await Model.writeStorageValue('studyRecords', [{ revision: 1 }]);
    storage.failWrites = true;
    await Model.writeStorageValue('studyRecords', [{ revision: 2 }]);
    storage.failWrites = false;
    ({ Model } = loadApp(storage));
    assert.equal((await Model.readStorageValue('studyRecords'))[0].revision, 2);
    await Model.writeStorageValue('studyRecords', [{ revision: 3 }]);
    ({ Model } = loadApp(storage));
    assert.equal((await Model.readStorageValue('studyRecords'))[0].revision, 3);
    assert.equal(storage.idb.get('studyRecords')[0].revision, 3);
});

test('各类保存共用失败降级规则，旧 localStorage 数据继续可读', async () => {
    const storage = createStorage();
    const { Model } = loadApp(storage);
    storage.local.set('legacy', JSON.stringify({ retained: true }));
    assert.equal((await Model.readStorageValue('legacy')).retained, true);
    Model.folders = ['回归词库'];
    Model.folderLangs = { '回归词库': 'en' };
    Model.stars = ['user-1'];
    Model.records = [{ type: 'daily_punch', date: '2026/11/3' }];
    Model.mtWordClears = { 'user-1': { meaning: true } };
    storage.failWrites = true;
    await Promise.all([
        Model.saveFolders(), Model.saveFolderLangs(), Model.saveStars(),
        Model.saveRecords(), Model.saveClears()
    ]);
    const fresh = loadApp(storage).Model;
    assert.equal((await fresh.readStorageValue('myFolders_v3'))[0], '回归词库');
    assert.equal((await fresh.readStorageValue('myFolderLangs'))['回归词库'], 'en');
    assert.equal((await fresh.readStorageValue('starredWords'))[0], 'user-1');
    assert.equal((await fresh.readStorageValue('studyRecords'))[0].type, 'daily_punch');
    assert.equal((await fresh.readStorageValue('mtWordClears_v3'))['user-1'].meaning, true);
});

test('初始化探测失败的会话写入，在下次正常启动读取时仍保留', async () => {
    const storage = createStorage();
    let { Model } = loadApp(storage);
    await Model.writeStorageValue('probe-regression', { revision: 1 });
    Model.idbAvailable = false;
    await Model.writeStorageValue('probe-regression', { revision: 2 });
    ({ Model } = loadApp(storage));
    assert.equal((await Model.readStorageValue('probe-regression')).revision, 2);
    storage.failWrites = true;
    await Model.writeStorageValue('probe-regression', { revision: 3 });
    assert.equal((await Model.readStorageValue('probe-regression')).revision, 3);
    storage.failWrites = false;
    await Model.writeStorageValue('probe-regression', { revision: 4 });
    assert.equal((await loadApp(storage).Model.readStorageValue('probe-regression')).revision, 4);
});

test('备用存储中的恢复点清除后，主存储恢复不会让旧恢复点复活', async () => {
    const storage = createStorage();
    const { Model, Controller } = loadApp(storage);
    const key = 'preImportRestorePoint_v1';
    await Model.writeStorageValue(key, { data: { db: [] } });
    storage.failWrites = true;
    await Controller.removePreImportRestorePoint();
    storage.failWrites = false;
    const fresh = loadApp(storage).Model;
    assert.equal(await fresh.readStorageValue(key), null);
    await fresh.writeStorageValue(key, null);
    assert.equal(await loadApp(storage).Model.readStorageValue(key), null);
});

test('完整备份导入往返保留双语覆盖、收藏、错题及 FSRS', async () => {
    const { Model, Controller } = loadApp();
    await Model.init();
    await Model.ensureAllBuiltInLanguages();
    const word = Model.db.find(item => item.lang === 'en');
    word.meaning = '备份回归释义';
    Model.stars.push(word._id);
    Model.recordStudyResult({ word, correct: false });
    Model.recordFsrsReview({ word, dimension: 'meaning' });
    await Model.saveAllUserData();
    const backup = Controller.buildBackupPayload();
    const fresh = loadApp();
    await fresh.Model.init();
    const payload = fresh.Controller.normalizeBackupPayload(JSON.parse(JSON.stringify(backup)));
    fresh.Controller.validateBackupPayload(payload);
    await fresh.Controller.applyBackupPayload(payload);
    const restarted = loadApp(fresh.storage).Model;
    await restarted.init();
    await restarted.ensureAllBuiltInLanguages();
    assert.equal(restarted.getWordById(word._id).meaning, '备份回归释义');
    assert.ok(restarted.stars.includes(word._id));
    assert.equal(restarted.wrongBook[word._id].totalWrong, 1);
    assert.equal(restarted.fsrsCards[`en:${word._id}:meaning`].reps, 1);
});

test('单次 IndexedDB 不可用启动不会把空数据写入 pending 并覆盖主存储', async () => {
    const storage = createStorage();
    let { Model } = loadApp(storage);
    await Model.init();
    const target = Model.db[0];
    target.meaning = '主存储宝贵编辑';
    Model.db.push({
        _id: 'user-keep-me',
        word: '大切',
        kana: 'たいせつ',
        meaning: '珍贵',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    });
    Model.recordStudyResult({ word: target, correct: false });
    Model.addRecycleItem('word', { word: { _id: 'trash-1', word: '消去' } }, '消去');
    await Model.saveAllUserData();

    // 模拟一次 idb-keyval 不可用（例如探针失败或脚本未加载）的启动
    storage.failReads = true;
    storage.failWrites = true;
    ({ Model } = loadApp(storage));
    await Model.init();
    assert.equal(Model.idbAvailable, false);
    assert.equal(storage.local.get('zhongriPendingStorage_v1:userWords_v1'), undefined);
    assert.equal(storage.local.get('zhongriPendingStorage_v1:wordOverrides_v1'), undefined);
    assert.equal(storage.local.get('zhongriPendingStorage_v1:wrongBook_v1'), undefined);
    assert.equal(storage.local.get('zhongriPendingStorage_v1:recycleBin_v1'), undefined);

    // 下次正常启动：主存储里的全部数据必须完好保留
    storage.failReads = false;
    storage.failWrites = false;
    ({ Model } = loadApp(storage));
    await Model.init();
    assert.equal(Model.getWordById(target._id).meaning, '主存储宝贵编辑');
    assert.equal(Model.getWordById('user-keep-me')?.meaning, '珍贵');
    assert.equal(Model.wrongBook[target._id]?.totalWrong, 1);
    assert.equal(Model.recycleBin.length, 1);
});

test('损坏的 pending localStorage 条目不会阻断启动并回退到主存储', async () => {
    const storage = createStorage();
    let { Model } = loadApp(storage);
    await Model.writeStorageValue('studyRecords', [{ ok: true }]);
    storage.local.set('zhongriPendingStorage_v1:studyRecords', '{broken-json');
    ({ Model } = loadApp(storage));
    const value = await Model.readStorageValue('studyRecords');
    assert.equal(value[0].ok, true);
    assert.equal(storage.local.get('zhongriPendingStorage_v1:studyRecords'), undefined);
});

test('P2-3(b): Model.getWordById 维护 O(1) _wordByIdMap 索引，增删/去重/懒加载同步且缺索引可回退', async () => {
    const { Model } = loadApp();
    await Model.init();

    assert.equal(Object.prototype.toString.call(Model._wordByIdMap), '[object Map]', 'rebuildCombinedDB 后必须维护 _wordByIdMap 索引');
    const firstBuiltIn = Model.db[0];
    assert.equal(Model._wordByIdMap.get(firstBuiltIn._id), firstBuiltIn);
    assert.equal(Model.getWordById(firstBuiltIn._id), firstBuiltIn);

    // 1. 新增词后（保存前 & 保存后）均能正确查找
    const addedWord = {
        _id: 'user-idx-add-1',
        word: '索引テスト',
        kana: 'さくいんてすと',
        meaning: '索引测试',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    };
    Model.db.push(addedWord);
    assert.equal(Model.getWordById('user-idx-add-1')?.word, '索引テスト', '新增词未 saveDB 前也应可查到');
    await Model.saveDB();
    assert.equal(Model._wordByIdMap.get('user-idx-add-1')?.word, '索引テスト', 'saveDB 后索引必须同步包含新增词');
    assert.equal(Model.getWordById('user-idx-add-1')?.word, '索引テスト');

    // 2. 删除词后（保存前 & 保存后）均返回 null
    const delIdx = Model.db.findIndex(w => w._id === 'user-idx-add-1');
    assert.ok(delIdx >= 0);
    Model.db.splice(delIdx, 1);
    assert.equal(Model.getWordById('user-idx-add-1'), null, '删词未 saveDB 前不得命中过期索引');
    await Model.saveDB();
    assert.equal(Model._wordByIdMap.has('user-idx-add-1'), false, 'saveDB 后索引必须移除已删词');
    assert.equal(Model.getWordById('user-idx-add-1'), null);

    // 3. 去重（userWords 复用内置词 _id）后索引同步指向去重后的新 _id
    Model.userWords.push({
        _id: firstBuiltIn._id,
        word: '重複IDテスト',
        kana: 'ちょうふく',
        meaning: '重复ID测试',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    });
    Model.rebuildCombinedDB();
    const dedupedUserWord = Model.userWords.find(w => w.word === '重複IDテスト');
    assert.ok(dedupedUserWord);
    assert.notEqual(dedupedUserWord._id, firstBuiltIn._id);
    assert.equal(Model.getWordById(firstBuiltIn._id).word, firstBuiltIn.word);
    assert.equal(Model.getWordById(dedupedUserWord._id).word, '重複IDテスト');
    assert.equal(Model._wordByIdMap.get(dedupedUserWord._id), dedupedUserWord);

    // 4. 懒加载另一语种后索引自动包含新语种词条
    await Model.ensureBuiltInLanguage('en');
    const enWord = Model.db.find(w => w.lang === 'en');
    assert.ok(enWord);
    assert.equal(Model._wordByIdMap.get(enWord._id), enWord);
    assert.equal(Model.getWordById(enWord._id), enWord);

    // 5. 索引缺失时回退原扫描
    Model._wordByIdMap = null;
    assert.equal(Model.getWordById(enWord._id), enWord, '索引缺失时应回退扫描仍返回正确词条');
    assert.equal(Model.getWordById('non-existent-word-id'), null);
});
