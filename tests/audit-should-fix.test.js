'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const { createStorage, loadApp } = require('./helpers/app-runtime');

test('#13: group|all|* 通关计数按语种严格隔离且不破坏旧版日语计数', async () => {
    const { Model } = loadApp(createStorage());
    Model.mtGroupClears = { 'group|all|0': 2 };

    // 日语应兼容读取旧键
    assert.equal(Model.getGroupClearCount('group|all|0', 'ja'), 2);
    // 英语绝不能读到日语的旧 group|all|0
    assert.equal(Model.getGroupClearCount('group|all|0', 'en'), 0);

    Model.incrementGroupClear('group|all|0', 'en');
    assert.equal(Model.getGroupClearCount('group|all|0', 'en'), 1);
    assert.equal(Model.getGroupClearCount('group|all|0', 'ja'), 2);

    Model.incrementGroupClear('group|all|0', 'ja');
    assert.equal(Model.getGroupClearCount('group|all|0', 'ja'), 3);
    assert.equal(Model.getGroupClearCount('group|all|0', 'en'), 1);
});

test('#13: index.html 首屏词库加载失败时不标记为已加载，允许后续重试', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    assert.match(html, /let failed = 0;/);
    assert.match(html, /if \(remaining === 0 && failed === 0\)/);
    assert.match(html, /script\.addEventListener\('error', onError/);
    assert.match(html, /script\.remove\(\);/);
});

test('#14: HorizontalScrollAdapter 多次 attach 只注册一套全局 window 监听', () => {
    const { context } = loadApp(createStorage());
    let windowPointerMoveCount = 0;
    context.window = {
        addEventListener(type) {
            if (type === 'pointermove') windowPointerMoveCount++;
        }
    };
    const adapter = vm.runInContext('HorizontalScrollAdapter', context);
    for (let i = 0; i < 5; i++) {
        adapter.attach({
            dataset: {},
            classList: { toggle() {}, add() {}, remove() {} },
            scrollWidth: 500,
            clientWidth: 200,
            scrollLeft: 0,
            addEventListener() {}
        });
    }
    assert.equal(windowPointerMoveCount, 1, '多次 attach 不得重复绑定全局 window pointermove');
});

test('#15: getDueFsrsCards 与 checkFilter 避免 O(N*M) 线性退化并截断内存日志', async () => {
    const { Model } = loadApp(createStorage());
    await Model.init();
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    for (let i = 0; i < 1000; i++) {
        const w = Model.db[i];
        Model.fsrsCards[`ja:${w._id}:meaning`] = { due: pastIso, reps: 1 };
    }
    const t0 = performance.now();
    const due = Model.getDueFsrsCards(new Date(), 'ja');
    const elapsed = performance.now() - t0;
    assert.equal(due.length, 1000);
    assert.ok(elapsed < 500, `1000 张到期卡检索耗时应远小于 500ms，实际 ${elapsed.toFixed(1)}ms`);

    // 非错题筛选不调用 getWrongRecord
    let wrongLookups = 0;
    const origGetWrong = Model.getWrongRecord;
    Model.getWrongRecord = (...args) => { wrongLookups++; return origGetWrong.apply(Model, args); };
    Model.checkFilter(Model.db[0], 'all');
    Model.checkFilter(Model.db[0], '默认词库');
    Model.getWrongRecord = origGetWrong;
    assert.equal(wrongLookups, 0);
});

test('#16: 备份保留词根笔记、校验 userWords 与保留文件夹名并确认易混词入口已移除', async () => {
    const storage = createStorage();
    const { Model, Controller, context } = loadApp(storage);
    await Model.init();

    // 1. 保留文件夹名 / 原型链名被拒绝
    const isValidFolderName = vm.runInContext('isValidFolderName', context);
    for (const bad of ['__proto__', 'constructor', 'toString', 'all', 'default', 'virtual_custom']) {
        assert.equal(isValidFolderName(bad), false, `非法文件夹名应被拒绝：${bad}`);
    }
    assert.equal(isValidFolderName('考研核心'), true);

    // 2. validateBackupPayload 校验 userWords
    assert.throws(() => Controller.validateBackupPayload({
        format: 'zhongri-backup',
        data: { db: [], folders: ['默认词库'], userWords: [{ word: 123 }], wordOverrides: {} }
    }), /自定义词汇/);

    // 3. 备份导出与导入保留 rootFamilyNotes，且易混词辨析入口已移除
    assert.equal(Controller.confusables, undefined);
    Controller.rootFamily.saveUserFamilyNotes({ testroot: { note: '测试母词注释' } });
    const backup = Controller.buildBackupPayload('manual');
    assert.equal(backup.data.rootFamilyNotes.testroot.note, '测试母词注释');

    const freshStorage = createStorage();
    const fresh = loadApp(freshStorage);
    await fresh.Model.init();
    const normalized = fresh.Controller.normalizeBackupPayload(JSON.parse(JSON.stringify(backup)));
    fresh.Controller.validateBackupPayload(normalized);
    await fresh.Controller.applyBackupPayload(normalized);
    assert.equal(fresh.Controller.rootFamily.getFamilyNote('testroot')?.note, '测试母词注释');
});

test('#16/#19: 易混词浮层已彻底移除且 sync-shell-assets 将图标字体移出 NETWORK_FIRST', () => {
    const htmlSrc = fs.readFileSync('index.html', 'utf8');
    assert.doesNotMatch(htmlSrc, /confusables-overlay|home-confusables-card|confusables-data\.js/);

    const nativeSrc = fs.readFileSync('native-app.js', 'utf8');
    assert.doesNotMatch(nativeSrc, /confusables-overlay/);

    const swSrc = fs.readFileSync('sw.js', 'utf8');
    const netBlock = swSrc.match(/\/\/ @sync-shell-assets:network-first:start[\s\S]*?\/\/ @sync-shell-assets:network-first:end/)[0];
    assert.doesNotMatch(netBlock, /material-symbols-rounded\.woff2/);
});


