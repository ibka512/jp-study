'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { createStorage, loadApp } = require('./helpers/app-runtime');

function makeElement(id = '') {
    const children = [];
    const classes = new Set();
    const attrs = new Map();
    const style = {
        setProperty(k, v) { this[k] = String(v); },
        removeProperty(k) { delete this[k]; }
    };
    return {
        id,
        innerHTML: '',
        innerText: '',
        textContent: '',
        className: '',
        hidden: false,
        disabled: false,
        value: '',
        dataset: {},
        style,
        children,
        options: [],
        classList: {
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
        },
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: k => attrs.get(k) ?? null,
        removeAttribute: k => attrs.delete(k),
        appendChild(child) {
            children.push(child);
            return child;
        },
        removeChild(child) {
            const idx = children.indexOf(child);
            if (idx >= 0) children.splice(idx, 1);
            return child;
        },
        insertBefore(node, ref) {
            const idx = children.indexOf(ref);
            if (idx >= 0) children.splice(idx, 0, node);
            else children.push(node);
            return node;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {}
    };
}

test('P1-1: 备份导入清洗非法词库名与回收站条目，不抛错且不污染 Model.folders', async () => {
    const storage = createStorage();
    const { Model, Controller } = loadApp(storage);
    await Model.init();

    const baseWord = Model.db[0];
    const backup = Controller.buildBackupPayload('manual');
    backup.data.folders = ['默认词库', 'toString', '__proto__', 'a|b'];
    backup.data.folderLangs = {
        '默认词库': 'ja',
        toString: 'ja',
        '__proto__': 'en',
        'a|b': 'ja'
    };
    backup.data.db = [
        {
            _id: 'u-bad-1',
            word: '猫',
            kana: 'ねこ',
            meaning: '猫',
            folder: 'toString',
            lang: 'ja',
            builtIn: false
        },
        {
            _id: 'u-bad-2',
            word: '犬',
            kana: 'いぬ',
            meaning: '狗',
            folder: '__proto__',
            lang: 'ja',
            builtIn: false
        },
        {
            _id: 'u-bad-3',
            word: '鳥',
            kana: 'とり',
            meaning: '鸟',
            folder: 'a|b',
            lang: 'ja',
            builtIn: false
        }
    ];
    backup.data.userWords = JSON.parse(JSON.stringify(backup.data.db));
    backup.data.wordOverrides = {
        [baseWord._id]: { folder: 'a|b' }
    };
    backup.data.recycleBin = [
        null,
        { kind: 'constructor' },
        {
            id: 'trash-bad-folder',
            kind: 'word',
            label: '坏分组',
            deletedAt: new Date().toISOString(),
            expiresAt: Date.now() + 86400000,
            payload: {
                word: { _id: 'u-bad-trash', word: '虫', kana: 'むし', meaning: '虫', folder: 'a|b', lang: 'ja' }
            }
        },
        {
            id: 'trash-ok',
            kind: 'word',
            label: '合法词',
            deletedAt: new Date().toISOString(),
            expiresAt: Date.now() + 86400000,
            payload: {
                word: { _id: 'u-ok-trash', word: '魚', kana: 'さかな', meaning: '鱼', folder: '默认词库', lang: 'ja' }
            }
        }
    ];

    const normalized = Controller.normalizeBackupPayload(JSON.parse(JSON.stringify(backup)));
    assert.doesNotThrow(() => Controller.validateBackupPayload(normalized));
    const importReport = await Controller.applyBackupPayload(normalized);

    assert.ok(!Model.folders.includes('toString'));
    assert.ok(!Model.folders.includes('__proto__'));
    assert.ok(!Model.folders.includes('a|b'));
    assert.ok(Model.folders.includes('默认词库'));
    assert.equal(Model.getWordById('u-bad-1')?.folder, '默认词库');
    assert.equal(Model.getWordById('u-bad-2')?.folder, '默认词库');
    assert.equal(Model.getWordById('u-bad-3')?.folder, '默认词库');
    assert.equal(Model.getWordById(baseWord._id)?.folder, '默认词库');
    assert.deepEqual(Model.recycleBin.map(item => item.id), ['trash-ok']);
    assert.ok(importReport && importReport.invalidFolders >= 3, '应记录被清洗的非法词库名计数');
    assert.ok(importReport.droppedRecycleItems >= 3, '应记录被丢弃的非法回收站条目计数');
});

test('P1-1: rebuildCombinedDB、runDataMigrations 与 restoreTrashItem 拒绝非法分组名', async () => {
    const storage = createStorage();
    const { Model, Controller, View } = loadApp(storage);
    View.updateWordbankUI = () => {};
    View.resetWordbankRenderer = () => {};
    await Model.init();

    Model.userWords.push({
        _id: 'u-rebuild-bad',
        word: '風',
        kana: 'かぜ',
        meaning: '风',
        folder: 'a|b',
        lang: 'ja',
        builtIn: false
    });
    Model.rebuildCombinedDB();
    assert.equal(Model.folders.includes('a|b'), false);
    assert.equal(Model.getWordById('u-rebuild-bad')?.folder, '默认词库');

    Model.folders.push('toString');
    Model.db[0].folder = 'a|b';
    await Model.runDataMigrations();
    assert.equal(Model.folders.includes('toString'), false);
    assert.equal(Model.folders.includes('a|b'), false);
    assert.equal(Model.db[0].folder, '默认词库');

    Model.recycleBin = [{
        id: 'trash-restore-bad',
        kind: 'word',
        label: '恢复测试',
        deletedAt: new Date().toISOString(),
        expiresAt: Date.now() + 86400000,
        payload: {
            originalIndex: 0,
            word: {
                _id: 'u-restore-bad',
                word: '雲',
                kana: 'くも',
                meaning: '云',
                folder: 'a|b',
                lang: 'ja',
                builtIn: false
            }
        }
    }];
    const ok = await Controller.restoreTrashItem('trash-restore-bad', true);
    assert.equal(ok, true);
    assert.equal(Model.folders.includes('a|b'), false);
    assert.equal(Model.getWordById('u-restore-bad')?.folder, '默认词库');
});

test('P1-1: BottomSheet 字典查询与 renderRecycleBin 不泄漏原生函数文本且对输出做 escapeHTML', async () => {
    const storage = createStorage();
    const { Model, Controller, context } = loadApp(storage);
    await Model.init();

    const bsOptions = makeElement('bs-options');
    const bsOverlay = makeElement('bs-overlay');
    const bsTitle = makeElement('bs-title');
    const recycleList = makeElement('recycle-bin-list');
    const recycleEmpty = makeElement('recycle-bin-empty');
    const recycleCount = makeElement('recycle-bin-count');
    const recycleClear = makeElement('btn-clear-recycle-bin');
    const elMap = {
        'bs-options': bsOptions,
        'bs-overlay': bsOverlay,
        'bs-title': bsTitle,
        'recycle-bin-list': recycleList,
        'recycle-bin-empty': recycleEmpty,
        'recycle-bin-count': recycleCount,
        'btn-clear-recycle-bin': recycleClear
    };
    context.document.getElementById = id => elMap[id] || null;
    context.document.createElement = () => makeElement('');
    context.toggleModal = () => {};

    const BottomSheet = vm.runInContext('BottomSheet', context);
    BottomSheet.open({
        id: 'import-folder-select',
        options: [
            { value: 'toString', text: '普通分组', selected: false, style: { display: '' } },
            { value: 'constructor', text: '构造分组', selected: false, style: { display: '' } }
        ]
    });
    const renderedHtml = bsOptions.children.map(btn => btn.innerHTML).join('\n');
    assert.doesNotMatch(renderedHtml, /function\s+(?:toString|Object)\s*\(/);
    assert.doesNotMatch(renderedHtml, /\[native code\]/);
    assert.match(renderedHtml, /\btune\b/);

    Model.recycleBin = [{
        id: 't-proto',
        kind: 'toString',
        label: '测试',
        deletedAt: new Date().toISOString(),
        expiresAt: Date.now() + 86400000,
        payload: {}
    }];
    Controller.renderRecycleBin();
    assert.doesNotMatch(recycleList.innerHTML, /function\s+(?:toString|Object)\s*\(/);
    assert.doesNotMatch(recycleList.innerHTML, /\[native code\]/);
    assert.match(recycleList.innerHTML, /项目/);
});

test('P1-4: 4 个自动写库工作流跑完整测试且 3 个 workflow_dispatch 不跳过参数校验', (t) => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '..');

    const writeWorkflows = [
        '.github/workflows/update-wordbank.yml',
        '.github/workflows/generate-wordbank-examples.yml',
        '.github/workflows/generate-wordbank-roots.yml',
        '.github/workflows/apply-wordbank-root-review.yml'
    ];
    const { execFileSync } = require('node:child_process');
    let hasPyYaml = true;
    try {
        execFileSync('python3', ['-c', 'import yaml'], { stdio: 'ignore' });
    } catch (_) {
        hasPyYaml = false;
    }
    for (const rel of writeWorkflows) {
        const fullPath = path.join(root, rel);
        const content = fs.readFileSync(fullPath, 'utf8');
        if (hasPyYaml) {
            execFileSync('python3', ['-c', 'import yaml, sys; data = yaml.safe_load(open(sys.argv[1], encoding="utf-8")); assert isinstance(data, dict) and "jobs" in data', fullPath], { cwd: root });
        }
        assert.match(content, /\bnpm test\b/, `${rel} 提交前应运行 npm test`);
        assert.match(content, /\bnpm run check:assets\b/, `${rel} 提交前应运行 npm run check:assets`);
        assert.match(content, /unittest/, `${rel} 提交前应运行 Python unittest`);
        assert.ok(content.indexOf('npm test') < content.indexOf('git push'), `${rel} 应在 push 前跑 npm test`);
    }

    // 3 个带 workflow_dispatch 的工作流，校验不能仅限 push
    const dispatchWorkflows = [
        '.github/workflows/update-wordbank.yml',
        '.github/workflows/generate-wordbank-examples.yml',
        '.github/workflows/generate-wordbank-roots.yml'
    ];
    for (const rel of dispatchWorkflows) {
        const content = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.match(content, /workflow_dispatch:/);
        assert.match(content, /校验运行参数/);
        // 确认校验步骤没有被 if: github.event_name == 'push' 跳过
        const checkSection = content.slice(content.indexOf('校验运行参数'), content.indexOf('校验运行参数') + 800);
        assert.doesNotMatch(checkSection, /github\.event_name\s*==\s*['"]push['"]/, `${rel} 参数校验不应跳过 workflow_dispatch`);
    }

    if (!hasPyYaml) {
        t.skip('本机 python3 缺少 PyYAML，跳过 YAML 解析（CI 会安装 pyyaml）');
    }
});

test('P1-5: 连续天数、28 天印谱与提醒快照共用 getStudiedDateSet（只复习不打卡一致）', async () => {
    const storage = createStorage();
    const { Model, View, context } = loadApp(storage);
    await Model.init();

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 0, 0);
    const toLocalKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    Model.records = [];
    Model.fsrsReviewLogs = [
        { key: 'ja:w1:meaning', review: yesterday.toISOString(), rating: 3 },
        { key: 'ja:w1:meaning', review: today.toISOString(), rating: 3 }
    ];

    assert.equal(typeof Model.getStudiedDateSet, 'function', 'Model.getStudiedDateSet 应存在');
    const dateSet = Model.getStudiedDateSet();
    assert.deepEqual([...dateSet].sort(), [toLocalKey(yesterday), toLocalKey(today)].sort());

    const stats = Model.calculateStats();
    assert.equal(stats.totalDays, 2);
    assert.equal(stats.streak, 2, '只复习不打卡也应计入连续天数');

    const grid = makeElement('checkin-stamp-grid');
    const summaryEl = makeElement('checkin-ledger-summary');
    const origGetEl = View.getEl.bind(View);
    View.getEl = id => (id === 'checkin-stamp-grid' ? grid : id === 'checkin-ledger-summary' ? summaryEl : origGetEl(id));
    View.renderCheckinLedger();
    assert.equal(summaryEl.textContent, '近 28 天 2 印');

    const snapshot = context.ZhongriReminderData.getSnapshot();
    assert.deepEqual([...snapshot.studyDates].sort(), [...dateSet].sort());
    assert.equal(snapshot.streak, stats.streak);
});

test('P1-5: 删词同步清理 fsrsCards 并可随回收站恢复还原', async () => {
    const storage = createStorage();
    const { Model, View, Controller } = loadApp(storage);
    View.updateWordbankUI = () => {};
    View.resetWordbankRenderer = () => {};
    Controller.renderRecycleBin = () => {};
    Controller.closeDetailIfOpen = () => {};
    await Model.init();

    const word = Model.db[0];
    const wordId = Model.getWordId(word);
    Model.recordFsrsReview({ word, dimension: 'meaning', rating: 'good' });
    Model.recordFsrsReview({ word, dimension: 'reading', rating: 'good' });
    assert.ok(Model.fsrsCards[`ja:${wordId}:meaning`]);
    assert.ok(Model.fsrsCards[`ja:${wordId}:reading`]);

    await Controller.deleteWord(0);
    const remainingKeys = Object.keys(Model.fsrsCards).filter(k => k.split(':')[1] === wordId);
    assert.deepEqual(remainingKeys, [], '删词后 fsrsCards 不应残留该词条的键');

    const trashId = Model.recycleBin[0].id;
    await Controller.restoreTrashItem(trashId, true);
    assert.ok(Model.fsrsCards[`ja:${wordId}:meaning`], '恢复词条后应还原 FSRS 记忆卡片');
    assert.ok(Model.fsrsCards[`ja:${wordId}:reading`]);
});

test('P1-5: batchDelete 与 restoreTrashBatch 20 词只统一写盘一次', async () => {
    const storage = createStorage();
    const { Model, View, Controller } = loadApp(storage);
    View.updateWordbankUI = () => {};
    View.resetWordbankRenderer = () => {};
    Controller.renderRecycleBin = () => {};
    Controller.closeDetailIfOpen = () => {};
    await Model.init();

    const writeCountsByKey = new Map();
    const origWrite = Model.writeStorageValue.bind(Model);
    Model.writeStorageValue = async (key, value) => {
        writeCountsByKey.set(key, (writeCountsByKey.get(key) || 0) + 1);
        return origWrite(key, value);
    };
    let saveAllCalls = 0;
    const origSaveAll = Model.saveAllUserData.bind(Model);
    Model.saveAllUserData = async () => {
        saveAllCalls++;
        return origSaveAll();
    };

    for (let i = 0; i < 20; i++) {
        Model.state.selectedSet.add(i);
    }

    await Controller.batchDelete();
    assert.equal(saveAllCalls, 1, 'batchDelete 应只统一调用一次 saveAllUserData()');
    assert.equal(writeCountsByKey.get('recycleBin_v1'), 1, 'batchDelete 写入 recycleBin_v1 应仅 1 次 (<= 2)');
    assert.equal(Model.recycleBin.length, 20);

    const trashIds = Model.recycleBin.map(item => item.id).reverse();
    writeCountsByKey.clear();
    saveAllCalls = 0;

    await Controller.restoreTrashBatch(trashIds);
    assert.equal(saveAllCalls, 1, 'restoreTrashBatch 应只统一调用一次 saveAllUserData()');
    assert.equal(writeCountsByKey.get('recycleBin_v1'), 1, 'restoreTrashBatch 写入 recycleBin_v1 应仅 1 次 (<= 2)');
    assert.equal(Model.recycleBin.length, 0);
});

test('P1-6: 虚拟列表单次渲染含装饰元数据且滚动帧不触发 getComputedStyle / getBoundingClientRect', async () => {
    const fs = require('node:fs');
    const storage = createStorage();
    const { Model, View, context } = loadApp(storage);
    await Model.init();

    Model.state.filteredDb = Model.db.slice(0, 60).map((w, idx) => ({ w, idx }));

    let styleReads = 0;
    let rectReads = 0;
    const grid = makeElement('wb-grid');
    const container = makeElement('wb-grid-container');
    container.getBoundingClientRect = () => {
        rectReads++;
        return { top: 200, width: 720 };
    };
    const colSelect = { value: '3' };
    const blurSelect = { value: 'all' };
    const colStatus = makeElement('wb-actual-columns');
    const sentinel = makeElement('wb-scroll-sentinel');

    const origGetEl = View.getEl.bind(View);
    View.getEl = id => ({
        'wb-grid': grid,
        'wb-grid-container': container,
        'wb-col-select': colSelect,
        'wb-blur-select': blurSelect,
        'wb-actual-columns': colStatus,
        'wb-scroll-sentinel': sentinel
    }[id] || origGetEl(id));

    context.getComputedStyle = () => {
        styleReads++;
        return {
            gridTemplateColumns: '1fr 1fr 1fr',
            gridAutoRows: '196px',
            rowGap: '16px'
        };
    };
    context.scrollY = 0;
    context.innerHeight = 400;
    context.innerWidth = 1024;
    context.document.createElement = () => makeElement('');

    // 首次渲染计算并缓存布局，且卡片内联生成 wb-meta-row
    View.renderVirtualGrid();
    assert.ok(grid.children.length > 0);
    assert.ok(
        grid.children.some(c => c.innerHTML.includes('wb-meta-row')),
        'renderVirtualGrid 应直接渲染 wb-meta-row，不依赖二次 decorateWordbankCards'
    );
    assert.equal(styleReads, 1);
    assert.equal(rectReads, 1);

    // 滚动帧内复用缓存，不再触发重排读取
    styleReads = 0;
    rectReads = 0;
    context.scrollY = 3000;
    const rendered = View.renderVirtualGrid();
    assert.equal(rendered, true);
    assert.equal(styleReads, 0, '滚动帧内不得读取 getComputedStyle');
    assert.equal(rectReads, 0, '滚动帧内不得读取 getBoundingClientRect');

    const appSrc = fs.readFileSync('app.js', 'utf8');
    assert.doesNotMatch(appSrc, /if \(didRender !== false\)\s*\{\s*decorateWordbankCards\(\)/);
});

test('P1-6: Cmd+K 搜索不被 16 个前缀匹配截断精确命中，且跨语种切换按 wordId 等待完成后打开', async () => {
    const fs = require('node:fs');
    const storage = createStorage();
    const { Model, Controller, context } = loadApp(storage);
    await Model.init();
    const EditorialWorkspace = vm.runInContext('EditorialWorkspace', context);

    // 1. 构造 16 个前缀匹配排在前面，第 17 个是精确匹配
    const mockWords = [];
    for (let i = 1; i <= 16; i++) {
        mockWords.push({
            _id: `u-prefix-${i}`,
            word: `apple${String(i).padStart(2, '0')}`,
            phonetic: '',
            meaning: `前缀${i}`,
            lang: 'en',
            builtIn: false
        });
    }
    mockWords.push({
        _id: 'u-exact-apple',
        word: 'apple',
        phonetic: '/ˈæpl/',
        meaning: '苹果',
        lang: 'en',
        builtIn: false
    });
    Model.db = mockWords;

    const hits = EditorialWorkspace._searchWords('apple');
    assert.ok(hits.length > 0);
    assert.match(hits[0].title, /^apple\b(?!0)/, '精确匹配 apple 必须命中并排在首位');

    // 2. 跨语种点击：切换耗时 120ms（> 60ms），且切换后索引发生变化，应按 wordId 打开正确索引
    Model.state.currentLangMode = 'ja';
    let openedIdx = null;
    Controller.openDetailModal = idx => { openedIdx = idx; };
    let switchResolved = false;
    Controller.switchLanguage = async targetLang => {
        await new Promise(resolve => setTimeout(resolve, 120));
        Model.state.currentLangMode = targetLang;
        // 模拟重建 DB 后 target 词条索引从 16 变成 0
        Model.db = [mockWords[16], ...mockWords.slice(0, 16)];
        switchResolved = true;
    };

    const exactHit = hits[0];
    await exactHit.run();
    assert.equal(switchResolved, true, '应在语种切换完成后再打开详情');
    assert.equal(openedIdx, 0, '应按 wordId 解析切换后的新索引 0');

    const appSrc = fs.readFileSync('app.js', 'utf8');
    assert.doesNotMatch(appSrc, /setTimeout\(\s*\(\)\s*=>\s*Controller\.openDetailModal\(/);
});

test('P1-6: ensureBuiltInLanguage 并发调用同一语种只加载和重建一次', async () => {
    const storage = createStorage();
    const { Model, context } = loadApp(storage);
    await Model.init();

    let loadCalls = 0;
    let rebuildCalls = 0;
    const origRebuild = Model.rebuildCombinedDB.bind(Model);
    Model.rebuildCombinedDB = () => {
        rebuildCalls++;
        return origRebuild();
    };
    const origAppend = context.document.head.appendChild;
    context.document.head.appendChild = script => {
        loadCalls++;
        setTimeout(() => origAppend(script), 25);
    };
    context.ZhongriWordbankLoader = {
        ...context.ZhongriWordbankLoader,
        async loadLanguage(lang) {
            loadCalls++;
            await new Promise(resolve => setTimeout(resolve, 40));
            return lang;
        }
    };

    await Promise.all([
        Model.ensureBuiltInLanguage('en'),
        Model.ensureBuiltInLanguage('en')
    ]);

    assert.equal(rebuildCalls, 1, '并发调用 ensureBuiltInLanguage("en") 应只调用一次 rebuildCombinedDB');
    assert.equal(loadCalls, 1, '并发调用 ensureBuiltInLanguage("en") 应只调用一次 loadLanguage');
});

async function setupNativeAppBridge({ exactAlarmStatus = 'denied', onSchedule = null } = {}) {
    const fs = require('node:fs');
    const planner = require('../notification-planner.js');
    const now = new Date(2026, 10, 3, 8);
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
        static now() { return now.getTime(); }
    }
    const localStore = new Map();
    localStore.set('nativeStudyReminderSettingsV2', JSON.stringify({
        ...planner.DEFAULT_SETTINGS,
        enabled: true,
        exact: false
    }));

    const elements = new Map();
    const getOrCreate = id => {
        if (!elements.has(id)) {
            const listeners = {};
            elements.set(id, {
                id,
                value: id.includes('mode') ? 'smart' : '20:00',
                checked: id === 'setting-study-reminder-enabled' || id === 'setting-study-due-enabled' || id === 'setting-study-rescue-enabled' || id === 'setting-study-quiet-enabled',
                disabled: false,
                dataset: {},
                textContent: '',
                classList: { add() {}, remove() {}, contains: () => false },
                querySelectorAll: () => [],
                addEventListener(type, fn) { listeners[type] = fn; },
                listeners
            });
        }
        return elements.get(id);
    };

    const handlers = new Map();
    const scheduled = new Map();
    let currentExactStatus = exactAlarmStatus;
    let initialize;
    const notifications = {
        async checkPermissions() { return { display: 'granted' }; },
        async checkExactNotificationSetting() { return { exact_alarm: currentExactStatus }; },
        async changeExactNotificationSetting() {},
        async createChannel() {},
        async registerActionTypes() {},
        async addListener(name, fn) { handlers.set(name, fn); },
        async cancel({ notifications: list }) { list.forEach(item => scheduled.delete(item.id)); },
        async schedule({ notifications: list }) {
            if (onSchedule) onSchedule(list);
            list.forEach(item => scheduled.set(item.id, item));
        }
    };

    const warns = [];
    const context = vm.createContext({
        Date: FixedDate,
        console: { ...console, warn: (...args) => warns.push(args.join(' ')) },
        showToast() {},
        localStorage: {
            getItem: k => localStore.get(k) ?? null,
            setItem: (k, v) => localStore.set(k, String(v))
        },
        document: {
            readyState: 'loading',
            getElementById: getOrCreate,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener(name, fn) { if (name === 'DOMContentLoaded') initialize = fn; }
        },
        addEventListener(name, fn) { handlers.set(name, fn); },
        setTimeout,
        clearTimeout,
        ZhongriNotificationPlanner: planner,
        ZhongriReminderData: {
            getSnapshot: () => ({ cards: [{ due: now.toISOString(), dimension: 'meaning' }], studyDates: [] })
        },
        ZhongriAppReady: Promise.resolve(),
        Capacitor: {
            isNativePlatform: () => true,
            getPlatform: () => 'android',
            Plugins: {
                LocalNotifications: notifications,
                App: { async addListener(name, fn) { handlers.set(name, fn); } }
            }
        }
    });
    context.window = context;
    vm.runInContext(fs.readFileSync('native-app.js', 'utf8'), context);
    context.document.readyState = 'complete';
    await initialize();
    const flush = () => new Promise(resolve => setImmediate(resolve));
    return {
        elements,
        handlers,
        scheduled,
        localStore,
        warns,
        flush,
        setExactStatus: s => { currentExactStatus = s; }
    };
}

test('P1-7: 开启准时提醒跳设置后不立即回写 false，回前台 appStateChange 再核验同步', async () => {
    const bridge = await setupNativeAppBridge({ exactAlarmStatus: 'denied' });
    const exactCheckbox = bridge.elements.get('setting-study-reminder-exact');

    // 用户点击开启准时提醒，changeExactNotificationSetting 立即 resolve 但权限暂仍 denied
    exactCheckbox.checked = true;
    await exactCheckbox.listeners.change();
    assert.equal(exactCheckbox.checked, true, '跳转设置页后不得立即将开关写回 false');
    const savedBeforeReturn = JSON.parse(bridge.localStore.get('nativeStudyReminderSettingsV2'));
    assert.equal(savedBeforeReturn.exact, false, '未核验前不应覆盖写入结果或提前放弃');

    // 模拟用户在系统设置授权后切回前台
    bridge.setExactStatus('granted');
    bridge.handlers.get('appStateChange')({ isActive: true });
    await bridge.flush();
    await bridge.flush();

    assert.equal(exactCheckbox.checked, true, '回前台核验通过后开关应保持 true');
    const savedAfterReturn = JSON.parse(bridge.localStore.get('nativeStudyReminderSettingsV2'));
    assert.equal(savedAfterReturn.exact, true, '回前台核验通过后应持久化 exact: true');
    const planned = bridge.scheduled.get(require('../notification-planner.js').PLANNED_NOTIFICATION_BASE_ID);
    assert.equal(planned.schedule.allowWhileIdle, true, '授权后排程应启用 allowWhileIdle');
});

test('P1-7: handleNotificationAction 异常保护不冒泡，只记录 warn', async () => {
    const bridge = await setupNativeAppBridge({
        onSchedule: () => { throw new Error('schedule bridge crash'); }
    });
    const handler = bridge.handlers.get('localNotificationActionPerformed');
    await assert.doesNotReject(() => handler({ actionId: 'SNOOZE_30', notification: {} }));
    assert.ok(bridge.warns.some(w => w.includes('通知') || w.includes('schedule')), '异常应记入 console.warn');
});

test('P1-7: ZhongriReminderData.getSnapshot 汇总日英双语到期卡，文档注明 SCHEDULE_EXACT_ALARM 用途', async () => {
    const fs = require('node:fs');
    const storage = createStorage();
    const { Model, context } = loadApp(storage);
    await Model.init();
    await Model.ensureAllBuiltInLanguages();

    const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja');
    const enWord = Model.db.find(w => w.lang === 'en');
    assert.ok(jaWord && enWord);

    Model.state.currentLangMode = 'ja';
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    Model.fsrsCards = {
        [`ja:${Model.getWordId(jaWord)}:meaning`]: { due: pastIso, reps: 1 },
        [`en:${Model.getWordId(enWord)}:spelling`]: { due: pastIso, reps: 1 }
    };

    const snap = context.ZhongriReminderData.getSnapshot();
    const langs = new Set(snap.cards.map(c => c.lang));
    assert.equal(snap.cards.length, 2, '即使当前为日语模式，快照也应汇总日英双语到期卡片');
    assert.ok(langs.has('ja') && langs.has('en'), '快照应包含 ja 和 en 两语种');

    const doc = fs.readFileSync('docs/ANDROID_BUILD.md', 'utf8');
    assert.match(doc, /SCHEDULE_EXACT_ALARM/);
    assert.match(doc, /Google Play 审核需说明用途/);
    const manifestPatch = fs.readFileSync('scripts/patch-android-manifest.mjs', 'utf8');
    assert.match(manifestPatch, /SCHEDULE_EXACT_ALARM/);
});

test('P1-8: 跟打建议评分绑定 wordId 且进入 FSRS 时清空，不跨词/跨模式泄漏', async () => {
    const storage = createStorage();
    const { Model, Controller, View } = loadApp(storage);
    await Model.init();

    const wordA = Model.db[0];
    const wordB = Model.db[1];
    const idA = Model.getWordId(wordA);
    const idB = Model.getWordId(wordB);

    const makeBtnEl = () => ({
        innerText: '',
        innerHTML: '',
        classList: { toggle() {}, add() {}, remove() {} },
        setAttribute() {},
        focus() {},
        onclick: null
    });
    const ratingBox = makeBtnEl();
    const fakeEls = {
        'fsrs-rating-buttons': ratingBox,
        'fsrs-review-dimension': makeBtnEl(),
        'fsrs-review-progress': makeBtnEl(),
        'fsrs-reveal-answer': makeBtnEl(),
        'fsrs-review-tip': makeBtnEl(),
        'capsule-pendulum': makeBtnEl(),
        'capsule-filter-test': makeBtnEl(),
        'capsule-filter-judge': makeBtnEl(),
        'capsule-fsrs-review': makeBtnEl(),
        'keyboard-hint-bar': makeBtnEl(),
        'pixel-matrix': makeBtnEl()
    };
    View.getEl = id => fakeEls[id] || null;
    View.showPage = () => {};
    View.renderStudyCard = () => {};
    Controller.beginStudySession = () => {};

    // 1. 模拟词 A 跟打后，直接 startFsrsReview 进入词 B 的复习：应清空，首张卡不得高亮
    Model.state.lastTypingSuggestedRating = { wordId: idA, rating: 'good' };
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    Model.fsrsCards = {
        [`ja:${idB}:meaning`]: { due: pastIso, reps: 1, state: 2, stability: 1, difficulty: 5, elapsed_days: 1, scheduled_days: 1, lapses: 0, last_review: pastIso }
    };
    Controller.startFsrsReview();
    assert.equal(Model.state.lastTypingSuggestedRating, null, 'startFsrsReview 应清空遗留跟打建议评分');
    assert.doesNotMatch(ratingBox.innerHTML, /is-suggested/, '首张卡不应出现旧模式的建议高亮');

    // 2. 手动设置不同 wordId 的建议评分：渲染词 B 时不得高亮
    Model.state.lastTypingSuggestedRating = { wordId: idA, rating: 'good' };
    Model.state.fsrsAnswerRevealed = true;
    Controller.renderFsrsReviewControls();
    assert.doesNotMatch(ratingBox.innerHTML, /is-suggested/, 'wordId 不匹配时不得显示建议高亮');

    // 3. 同一 wordId 匹配时才高亮
    Model.state.lastTypingSuggestedRating = { wordId: idB, rating: 'good' };
    Controller.renderFsrsReviewControls();
    assert.match(ratingBox.innerHTML, /data-rating="good"[^>]*is-suggested|is-suggested" data-rating="good"/, '同词 wordId 匹配时应高亮对应评分');
});

test('P1-8: haptics 在原生方法抛同步错或缺失时不崩溃且仅 console.warn', () => {
    const fs = require('node:fs');
    const warns = [];
    const scheduled = [];
    let timerId = 0;

    const context = vm.createContext({
        console: { ...console, warn: (...args) => warns.push(args.join(' ')) },
        navigator: {},
        localStorage: { getItem: () => null, setItem() {} },
        setTimeout: (fn, delay) => {
            const id = ++timerId;
            scheduled.push({ id, fn, delay });
            return id;
        },
        clearTimeout: () => {},
        Capacitor: {
            isNativePlatform: () => true,
            Plugins: {
                Haptics: {
                    impact() { throw new Error('sync impact failure'); },
                    notification() { throw new Error('sync notification failure'); },
                    vibrate: undefined
                }
            }
        }
    });
    context.globalThis = context;
    vm.runInContext(fs.readFileSync('haptics.js', 'utf8'), context);
    const haptics = context.ZhongriHaptics;

    assert.doesNotThrow(() => haptics.trigger('tap', { force: true }));
    assert.doesNotThrow(() => haptics.trigger('celebration', { force: true }));
    assert.doesNotThrow(() => haptics.trigger('success', { force: true }));
    assert.doesNotThrow(() => haptics.triggerLegacy(60, { force: true }));
    assert.doesNotThrow(() => {
        while (scheduled.length) scheduled.shift().fn();
    });
    assert.ok(warns.length >= 1, '原生 haptics 同步异常应记录 console.warn');
});
