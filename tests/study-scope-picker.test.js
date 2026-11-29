'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStorage, loadApp } = require('./helpers/app-runtime');

test('双层范围模型：英语即使旧存档缺少专升本夹，也自动提供专升本/四级/六级词书与交集筛选', () => {
    const { Model, Controller } = loadApp(createStorage());

    Model.state.currentLangMode = 'en';
    // 模拟老用户只缓存了「四级词汇」的文件夹列表
    Model.folders = ['四级词汇', '自建英语夹'];
    Model.folderLangs = { '四级词汇': 'en', '自建英语夹': 'en' };
    Model.db = [
        { id: 'e1', word: 'ability', meaning: '能力', lang: 'en', folder: '四级词汇', level: 'CET-4', tags: ['专升本'] },
        { id: 'e2', word: 'abroad', meaning: '在国外', lang: 'en', folder: '四级词汇', level: 'CET-4', tags: ['专升本'] },
        { id: 'e3', word: 'abstract', meaning: '抽象的', lang: 'en', folder: '六级词汇', level: 'CET-6', tags: [] },
        { id: 'e4', word: 'custom', meaning: '自定义词', lang: 'en', folder: '自建英语夹', level: '', tags: [] }
    ];
    // e1 收藏且已完全通关；e2 未通关且仅掌握释义（拼写/听力未掌握）
    const id1 = Model.getWordId(Model.db[0]);
    const id2 = Model.getWordId(Model.db[1]);
    const id3 = Model.getWordId(Model.db[2]);
    Model.stars = [id1];
    Model.mtWordClears = {
        [id1]: { kanji: true, kana: true, meaning: true },
        [id2]: { kanji: false, kana: false, meaning: true },
        [id3]: { kanji: false, kana: false, meaning: false }
    };

    const scopes = Model.getAvailableSourceScopes('en').map(s => s.cat);
    assert.ok(scopes.includes('all'), '应包含全部词汇');
    assert.ok(scopes.includes('四级词汇'), '应包含四级词汇');
    assert.ok(scopes.includes('六级词汇'), '应包含六级词汇');
    assert.ok(scopes.includes('专升本词汇'), '即使 folders 未列出也应自动包含专升本词汇');
    assert.ok(scopes.includes('自建英语夹'), '应保留用户自建文件夹');

    // 交集测试：专升本 ∩ 收藏
    const zsbStarred = Model.getScopedWords('en', '专升本词汇', 'virtual_starred');
    assert.deepEqual(zsbStarred.map(x => x.w.word), ['ability']);

    // 交集测试：专升本 ∩ 未通关
    const zsbUncleared = Model.getScopedWords('en', '专升本词汇', 'virtual_uncleared');
    assert.deepEqual(zsbUncleared.map(x => x.w.word), ['abroad']);

    // 交集测试：专升本 ∩ 未掌握拼写
    const zsbMissKanji = Model.getScopedWords('en', '专升本词汇', 'virtual_miss_kanji');
    assert.deepEqual(zsbMissKanji.map(x => x.w.word), ['abroad']);

    // 交集测试：专升本 ∩ 未了解释义（e1/e2 都已掌握释义，应为空）
    const zsbMissMeaning = Model.getScopedWords('en', '专升本词汇', 'virtual_miss_meaning');
    assert.equal(zsbMissMeaning.length, 0);

    // Controller.getStudyGroup 解析 4 段复合 key
    Model.state.currentGroupKey = Model.buildStudyGroupKey('专升本词汇', 'virtual_uncleared', 0);
    assert.equal(Model.state.currentGroupKey, 'group|专升本词汇|virtual_uncleared|0');
    const studyGroup = Controller.getStudyGroup();
    assert.deepEqual(studyGroup.sourceWords.map(x => x.w.word), ['abroad']);
    assert.match(studyGroup.groupLabel, /专升本词汇 · 未通关/);
});

test('双层范围模型：日语第一层提供默认词库与 N5–N1 级别词书，并支持叠加状态筛选', () => {
    const { Model } = loadApp(createStorage());

    Model.state.currentLangMode = 'ja';
    Model.folders = ['默认词库'];
    Model.folderLangs = { '默认词库': 'ja' };
    Model.db = [
        { id: 'j1', word: '食べる', kana: 'たべる', meaning: '吃', lang: 'ja', folder: '默认词库', level: 'N5', tags: [] },
        { id: 'j2', word: '飲む', kana: 'のむ', meaning: '喝', lang: 'ja', folder: '默认词库', level: 'N5', tags: [] },
        { id: 'j3', word: '経済', kana: 'けいざい', meaning: '经济', lang: 'ja', folder: '默认词库', level: 'N3', tags: [] },
        { id: 'j4', word: '抽象', kana: 'ちゅうしょう', meaning: '抽象', lang: 'ja', folder: '默认词库', level: 'N1', tags: [] }
    ];
    const jid1 = Model.getWordId(Model.db[0]);
    const jid2 = Model.getWordId(Model.db[1]);
    const jid4 = Model.getWordId(Model.db[3]);
    Model.stars = [jid1, jid4];
    Model.mtWordClears = {
        [jid1]: { kanji: true, kana: true, meaning: true },
        [jid2]: { kanji: false, kana: true, meaning: true }
    };

    const scopes = Model.getAvailableSourceScopes('ja').map(s => s.cat);
    assert.ok(scopes.includes('default'), '应包含默认词库');
    assert.ok(scopes.includes('N5 词汇'), '应包含 N5 词汇');
    assert.ok(scopes.includes('N3 词汇'), '应包含 N3 词汇');
    assert.ok(scopes.includes('N1 词汇'), '应包含 N1 词汇');
    assert.ok(!scopes.includes('N4 词汇'), '当前库内无 N4 词时不应显示空选项');

    assert.deepEqual(
        Model.getScopedWords('ja', 'N5 词汇', 'virtual_starred').map(x => x.w.word),
        ['食べる']
    );
    assert.deepEqual(
        Model.getScopedWords('ja', 'N5 词汇', 'virtual_miss_kanji').map(x => x.w.word),
        ['飲む']
    );
});

test('双层范围模型：兼容旧 3 段分组键、旧筛选键与下一组自动推进', () => {
    const { Model, Controller } = loadApp(createStorage());

    Model.state.currentLangMode = 'en';
    Model.folders = ['四级词汇'];
    Model.folderLangs = { '四级词汇': 'en' };
    Model.db = Array.from({ length: 15 }, (_, idx) => ({
        id: `z${idx}`,
        word: `word${idx}`,
        meaning: `释义${idx}`,
        lang: 'en',
        folder: '四级词汇',
        level: 'CET-4',
        tags: ['专升本']
    }));
    Model.mtWordClears = {};

    // 旧 3 段纯状态键自动映射为 source='all' + status
    assert.deepEqual(
        { ...Model.parseStudyScopeKey('group|virtual_starred|2', { mode: 'group', lang: 'en' }) },
        { source: 'all', status: 'virtual_starred', groupIndex: 2 }
    );
    // 状态为 all 时继续输出 3 段格式以兼容旧 mtGroupClears_v3
    assert.equal(Model.buildStudyGroupKey('专升本词汇', 'all', 0), 'group|专升本词汇|0');
    // 筛选检验复合键往返一致
    const filterKey = Model.buildFilterScopeValue('专升本词汇', 'virtual_miss_kanji');
    assert.equal(filterKey, 'scope|专升本词汇|virtual_miss_kanji');
    assert.deepEqual(
        { ...Model.parseStudyScopeKey(filterKey, { mode: 'filter', lang: 'en' }) },
        { source: '专升本词汇', status: 'virtual_miss_kanji' }
    );

    // 下一组推进保留双层交集状态
    const next = Controller.getNextGroupInfo('group|专升本词汇|virtual_uncleared|0', 'pendulum');
    assert.ok(next, '15 个词应存在下一组');
    assert.equal(next.groupKey, 'group|专升本词汇|virtual_uncleared|1');
    assert.match(next.groupLabel, /专升本词汇 · 未通关/);
});
