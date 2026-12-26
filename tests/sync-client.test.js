'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ZhongriSync = require('../sync-client.js');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const VALID_CODE = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';

function createMockStorage() {
    const map = new Map();
    return {
        map,
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: key => map.delete(key)
    };
}

function createFakeModel(overrides = {}) {
    const calls = [];
    const model = {
        db: [{ _id: 'builtin-1', word: '日本', builtIn: true }],
        userWords: [],
        wordOverrides: {},
        folders: ['默认词库'],
        folderLangs: { 默认词库: 'ja' },
        stars: [],
        records: [],
        mtGroupClears: {},
        mtWordClears: {},
        fsrsCards: {},
        fsrsReviewLogs: [],
        rebuildCombinedDB() {
            calls.push('rebuildCombinedDB');
        },
        async saveAllUserData() {
            calls.push('saveAllUserData');
        },
        ...overrides
    };
    return { model, calls };
}

function createFakeView() {
    const calls = [];
    return {
        calls,
        renderDashboard() { calls.push('renderDashboard'); },
        updateWordbankUI() { calls.push('updateWordbankUI'); },
        resetWordbankRenderer() { calls.push('resetWordbankRenderer'); },
        renderBookSelector() { calls.push('renderBookSelector'); }
    };
}

function createJsonResponse(status, body) {
    return {
        ok: status >= 200 && status < 300,
        status,
        async json() {
            return body;
        }
    };
}

function loadAppSyncFirst(storage = createStorage(), opts = {}) {
    const root = path.resolve(__dirname, '..');
    const events = [];
    const winListeners = new Map();
    const docListeners = new Map();
    const toasts = [];
    const rootTimers = [];
    const customSetTimeout = (fn, ms) => {
        const delay = typeof opts.debounceCapMs === 'number' && ms >= 1000 ? opts.debounceCapMs : ms;
        const id = setTimeout(fn, delay);
        rootTimers.push(id);
        return id;
    };
    const context = vm.createContext({
        console,
        structuredClone,
        URL,
        queueMicrotask,
        setTimeout: customSetTimeout,
        clearTimeout,
        TextDecoder,
        crypto: require('node:crypto').webcrypto,
        navigator: { onLine: true },
        localStorage: {
            getItem: key => storage.local.get(key) ?? null,
            setItem: (key, value) => storage.local.set(key, String(value)),
            removeItem: key => storage.local.delete(key)
        },
        idbKeyval: {
            async get(key) {
                if (storage.failReads) throw new Error('IndexedDB unavailable');
                return structuredClone(storage.idb.get(key));
            },
            async set(key, value) {
                if (storage.failWrites) throw new Error('IndexedDB write failed');
                storage.idb.set(key, structuredClone(value));
            },
            async del(key) { storage.idb.delete(key); }
        },
        CustomEvent: class {
            constructor(type, init = {}) {
                this.type = type;
                this.detail = init.detail;
            }
        },
        addEventListener(type, fn) {
            if (!winListeners.has(type)) winListeners.set(type, []);
            winListeners.get(type).push(fn);
        },
        dispatchEvent(event) {
            events.push(event.type);
            for (const fn of winListeners.get(event.type) || []) {
                fn(event);
            }
        },
        matchMedia: () => ({ matches: false }),
        fetch: opts.fetch,
        confirm: opts.confirm,
        showToast: msg => toasts.push(msg),
        document: {
            readyState: 'complete',
            visibilityState: 'visible',
            body: { setAttribute() {} },
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener(type, fn) {
                if (!docListeners.has(type)) docListeners.set(type, []);
                docListeners.get(type).push(fn);
            },
            createElement() {
                const listeners = {};
                return {
                    dataset: {},
                    addEventListener(type, callback) { listeners[type] = callback; },
                    remove() {},
                    listeners
                };
            },
            head: {
                appendChild(script) {
                    run(script.src);
                    script.listeners.load();
                }
            }
        }
    });
    context.window = context;
    function run(file) {
        vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
    }
    for (const file of [
        'data.js', 'english-data.js', 'wordbanks/assets.js', 'wordbank-loader.js',
        'core-utils.js', 'settings-store.js', 'study-card-viewmodel.js',
        'visible-typing-core.js', 'haptics.js', 'rote-learning-core.js',
        'vendor/ts-fsrs.umd.js', 'fsrs-scheduler.js', 'notification-planner.js',
        'root-family-notes-data.js', 'wordbanks/word-sets.js',
        'sync-client.js', 'app.js', 'ui-motion.js', 'wrongbook-trash.js'
    ]) {
        run(file);
    }
    const showToastOrig = context.showToast;
    context.showToast = msg => {
        toasts.push(msg);
        if (typeof showToastOrig === 'function') showToastOrig(msg);
    };
    const cleanup = () => {
        for (const id of rootTimers) clearTimeout(id);
    };
    return {
        ...vm.runInContext('({ Model, Controller, View, ZhongriSync })', context),
        context,
        storage,
        events,
        toasts,
        cleanup
    };
}

test('generateSyncCode returns 32-char URL-safe token and isValidSyncCode enforces 32-128 chars', () => {
    const code = ZhongriSync.generateSyncCode();
    assert.match(code, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(ZhongriSync.isValidSyncCode(code), true);
    assert.equal(ZhongriSync.isValidSyncCode('too-short'), false);
    assert.equal(ZhongriSync.isValidSyncCode('a'.repeat(129)), false);
    assert.equal(ZhongriSync.isValidSyncCode('a'.repeat(31) + '!'), false);
});

test('P1-7: generateSyncCode throws when crypto.getRandomValues is unavailable and normalizeEndpoint rejects remote http', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', {
        value: {},
        configurable: true,
        writable: true
    });
    try {
        assert.throws(() => ZhongriSync.generateSyncCode(), /crypto\.getRandomValues|安全随机/);
    } finally {
        if (descriptor) {
            Object.defineProperty(globalThis, 'crypto', descriptor);
        }
    }

    assert.equal(ZhongriSync.normalizeEndpoint(''), ZhongriSync.DEFAULT_ENDPOINT);
    assert.equal(ZhongriSync.normalizeEndpoint('https://sync.example.com///'), 'https://sync.example.com');
    assert.equal(ZhongriSync.normalizeEndpoint('http://localhost:8787/'), 'http://localhost:8787');
    assert.equal(ZhongriSync.normalizeEndpoint('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
    assert.throws(() => ZhongriSync.normalizeEndpoint('http://example.com'), /HTTPS|localhost|127\.0\.0\.1/);
    assert.throws(() => ZhongriSync.normalizeEndpoint('http://localhost.evil.com'), /HTTPS|localhost|127\.0\.0\.1/);
});

test('P2-2: stableStringify omits undefined object keys and maps undefined array items to null', () => {
    assert.equal(
        ZhongriSync.stableStringify({ a: 1, b: undefined }),
        ZhongriSync.stableStringify({ a: 1 })
    );
    assert.equal(
        ZhongriSync.stableStringify([1, undefined, { x: undefined, y: 2 }]),
        '[1,null,{"y":2}]'
    );
});

test('P0-1: isLocalDataEmpty treats all built-in wordbook folders as empty and real user data as non-empty', () => {
    assert.equal(
        ZhongriSync.isLocalDataEmpty({
            folders: ['默认词库', '四级词汇', '六级词汇', '专升本词汇', 'N5 词汇', 'N1 词汇'],
            folderLangs: { 默认词库: 'ja', 专升本词汇: 'en' },
            userWords: [],
            wordOverrides: {},
            stars: [],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }),
        true
    );
    assert.equal(
        ZhongriSync.isLocalDataEmpty({
            folders: ['默认词库', '自建生词本'],
            userWords: [],
            wordOverrides: {},
            stars: [],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }),
        false
    );
});

test('Disabled, missing code, or invalid code safely no-ops without calling fetch', async () => {
    let fetchCount = 0;
    const localStorage = createMockStorage();
    const { model } = createFakeModel();
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        fetch: async () => {
            fetchCount++;
            return createJsonResponse(200, {});
        }
    });

    const disabledRes = await client.syncNow();
    assert.equal(disabledRes.ok, false);
    assert.equal(disabledRes.skipped, true);
    assert.equal(disabledRes.reason, 'disabled');

    client.saveConfig({ enabled: true, code: '' });
    const noCodeRes = await client.syncNow();
    assert.equal(noCodeRes.ok, false);
    assert.equal(noCodeRes.skipped, true);
    assert.equal(noCodeRes.reason, 'no_code');

    client.saveConfig({ enabled: true, code: 'bad' });
    const badCodeRes = await client.syncNow();
    assert.equal(badCodeRes.ok, false);
    assert.match(badCodeRes.error, /同步码/);
    assert.equal(fetchCount, 0);
});

test('GET 404 uploads only the 10 sync fields (excluding db) and records metadata', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({
        db: [{ _id: 'builtin-1', word: '词库本体不应该上传', builtIn: true }],
        userWords: [{ _id: 'u1', word: '自建词', meaning: 'custom' }],
        stars: ['u1']
    });
    const requests = [];
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 5000,
        fetch: async (url, init = {}) => {
            requests.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
            if ((init.method || 'GET') === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            return createJsonResponse(200, { ok: true, updatedAt: 5000 });
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();

    assert.equal(res.ok, true);
    assert.equal(res.direction, 'upload');
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, `${ZhongriSync.DEFAULT_ENDPOINT}/v1/state`);
    assert.equal(requests[0].headers.Authorization, `Bearer ${VALID_CODE}`);
    assert.equal(requests[1].method, 'PUT');
    assert.equal(requests[1].body.updatedAt, 5000);
    assert.ok(requests[1].body.deviceId);
    assert.equal('db' in requests[1].body.data, false, '不能上传 db 词库本体');
    assert.deepEqual(
        Object.keys(requests[1].body.data).sort(),
        [...ZhongriSync.SYNC_FIELDS].sort()
    );
    assert.equal(requests[1].body.data.stars[0], 'u1');

    const cfg = client.getConfig();
    assert.equal(cfg.lastSyncAt, 5000);
    assert.equal(cfg.lastDirection, 'upload');
});

test('Remote newer downloads, backs up local first, rebuilds combined DB before saveAllUserData, and refreshes UI', async () => {
    const localStorage = createMockStorage();
    const { model, calls } = createFakeModel({
        stars: ['local-star'],
        folders: ['默认词库']
    });
    const view = createFakeView();
    const restoreCalls = [];
    const controller = {
        async storePreImportRestorePoint(kind) {
            restoreCalls.push({ kind, starsBefore: [...model.stars] });
            return { kind };
        }
    };
    const remoteState = {
        updatedAt: 9000,
        deviceId: 'remote-dev',
        data: {
            userWords: [{ _id: 'u-remote', word: '雲', meaning: 'cloud' }],
            wordOverrides: { 'b-1': { meaning: 'edited' } },
            folders: ['默认词库', '云端词库'],
            folderLangs: { 默认词库: 'ja', 云端词库: 'ja' },
            stars: ['u-remote'],
            records: [{ type: 'daily_punch', date: '2026/12/12' }],
            mtGroupClears: { g1: true },
            mtWordClears: { 'u-remote': { meaning: true } },
            fsrsCards: { 'ja:u-remote:meaning': { reps: 2 } },
            fsrsReviewLogs: [{ wordId: 'u-remote' }]
        }
    };

    const client = ZhongriSync.createSyncClient({
        model,
        view,
        controller,
        localStorage,
        now: () => 12000,
        fetch: async () => createJsonResponse(200, remoteState)
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();

    assert.equal(res.ok, true);
    assert.equal(res.direction, 'download');
    assert.equal(restoreCalls.length, 1);
    assert.equal(restoreCalls[0].kind, 'pre-cloud-sync');
    assert.deepEqual(restoreCalls[0].starsBefore, ['local-star']);
    assert.deepEqual(model.stars, ['u-remote']);
    assert.deepEqual(model.folders, ['默认词库', '云端词库']);
    assert.equal(calls.indexOf('rebuildCombinedDB') < calls.indexOf('saveAllUserData'), true);
    assert.deepEqual(view.calls, ['renderDashboard', 'updateWordbankUI', 'resetWordbankRenderer', 'renderBookSelector']);
    assert.equal(client.getConfig().lastDirection, 'download');
});

test('Download falls back to localStorage.zhongriSyncLocalBackup_v1 when Controller restore point is unavailable', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['keep-backup'] });
    const remoteState = {
        updatedAt: 9000,
        deviceId: 'remote-dev',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['remote-star'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };

    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 15000,
        fetch: async () => createJsonResponse(200, remoteState)
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, true);
    assert.equal(res.direction, 'download');
    const backup = JSON.parse(localStorage.getItem(ZhongriSync.LOCAL_BACKUP_KEY));
    assert.equal(backup.savedAt, 15000);
    assert.deepEqual(backup.data.stars, ['keep-backup']);
});

test('decideSyncAction protects cloud progress on unchanged or fresh empty devices and uploads modified local', () => {
    const actionFresh = ZhongriSync.decideSyncAction({
        hasRemote: true,
        remoteUpdatedAt: 1000,
        localUpdatedAt: 0,
        localEmpty: true,
        localHash: 'h-empty',
        remoteHash: 'h-cloud',
        lastSyncedHash: ''
    });
    assert.equal(actionFresh, 'download');

    const actionUnchanged = ZhongriSync.decideSyncAction({
        hasRemote: true,
        remoteUpdatedAt: 2000,
        localUpdatedAt: 1000,
        localEmpty: false,
        localHash: 'h-prev',
        remoteHash: 'h-cloud',
        lastSyncedHash: 'h-prev'
    });
    assert.equal(actionUnchanged, 'download');

    const actionModifiedLocal = ZhongriSync.decideSyncAction({
        hasRemote: true,
        remoteUpdatedAt: 2000,
        localUpdatedAt: 3000,
        localEmpty: false,
        localHash: 'h-edited',
        remoteHash: 'h-prev',
        lastSyncedHash: 'h-prev'
    });
    assert.equal(actionModifiedLocal, 'upload');

    const actionBothModified = ZhongriSync.decideSyncAction({
        hasRemote: true,
        remoteUpdatedAt: 2000,
        localUpdatedAt: 3000,
        localEmpty: false,
        localHash: 'h-edited',
        remoteHash: 'h-cloud',
        lastSyncedHash: 'h-prev'
    });
    assert.equal(actionBothModified, 'merge');

    const actionSameHash = ZhongriSync.decideSyncAction({
        hasRemote: true,
        remoteUpdatedAt: 2000,
        localUpdatedAt: 1000,
        localEmpty: false,
        localHash: 'h-same',
        remoteHash: 'h-same',
        lastSyncedHash: 'h-same'
    });
    assert.equal(actionSameHash, 'noop');
});

test('P0-3 & P2-1: PUT 409 consumes remote data directly without extra GET, backs up local, and notifies user (falls back to GET if data missing)', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-edited'] });
    const toasts = [];
    const remoteNewer = {
        updatedAt: 50000,
        deviceId: 'other-device',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['from-409-body'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const calls = [];
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        window: { showToast: msg => toasts.push(msg) },
        now: () => 20000,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            calls.push(method);
            if (method === 'GET' && calls.length === 1) {
                return createJsonResponse(404, { error: 'empty' });
            }
            if (method === 'PUT') {
                return createJsonResponse(409, { error: 'stale', ...remoteNewer });
            }
            throw new Error('不应再次 GET');
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, true);
    assert.equal(res.direction, 'download');
    assert.equal(res.conflictResolved, true);
    assert.deepEqual(calls, ['GET', 'PUT']);
    assert.deepEqual(model.stars, ['from-409-body']);
    assert.ok(
        toasts.some(m => m.includes('检测到另一台设备更新的数据，将以云端为准，本地已备份')),
        `应通过 toast 告知冲突并已备份，实际: ${JSON.stringify(toasts)}`
    );
    const backup = JSON.parse(localStorage.getItem(ZhongriSync.LOCAL_BACKUP_KEY));
    assert.deepEqual(backup.data.stars, ['local-edited']);

    // Fallback: if 409 body lacks data, issue one fallback GET
    const fallbackCalls = [];
    const fallbackModel = createFakeModel({ stars: ['local-2'] }).model;
    const fallbackClient = ZhongriSync.createSyncClient({
        model: fallbackModel,
        localStorage: createMockStorage(),
        window: { showToast() {} },
        now: () => 21000,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            fallbackCalls.push(method);
            if (method === 'GET' && fallbackCalls.length === 1) {
                return createJsonResponse(404, { error: 'empty' });
            }
            if (method === 'PUT') {
                return createJsonResponse(409, { error: 'stale' });
            }
            return createJsonResponse(200, remoteNewer);
        }
    });
    fallbackClient.saveConfig({ enabled: true, code: VALID_CODE });
    const fallbackRes = await fallbackClient.syncNow();
    assert.equal(fallbackRes.ok, true);
    assert.equal(fallbackRes.conflictResolved, true);
    assert.deepEqual(fallbackCalls, ['GET', 'PUT', 'GET']);
    assert.deepEqual(fallbackModel.stars, ['from-409-body']);
});

test('Invalid remote payload, 401, 413, and network errors leave local data untouched and return Chinese error', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['untouched'] });

    const clientBadData = ZhongriSync.createSyncClient({
        model,
        localStorage,
        fetch: async () => createJsonResponse(200, {
            updatedAt: 9999,
            deviceId: 'bad',
            data: { userWords: 'not-an-array' }
        })
    });
    clientBadData.saveConfig({ enabled: true, code: VALID_CODE });
    const badRes = await clientBadData.syncNow();
    assert.equal(badRes.ok, false);
    assert.match(badRes.error, /格式/);
    assert.deepEqual(model.stars, ['untouched']);

    const client401 = ZhongriSync.createSyncClient({
        model,
        localStorage,
        fetch: async () => createJsonResponse(401, { error: 'unauthorized' })
    });
    const unauthRes = await client401.syncNow();
    assert.equal(unauthRes.ok, false);
    assert.match(unauthRes.error, /同步码/);
    assert.deepEqual(model.stars, ['untouched']);

    const client413 = ZhongriSync.createSyncClient({
        model,
        localStorage,
        fetch: async (_url, init = {}) => {
            if ((init.method || 'GET') === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            return createJsonResponse(413, { error: 'payload_too_large' });
        }
    });
    const largeRes = await client413.syncNow();
    assert.equal(largeRes.ok, false);
    assert.match(largeRes.error, /1\.5MB/);
    assert.deepEqual(model.stars, ['untouched']);

    const clientNet = ZhongriSync.createSyncClient({
        model,
        localStorage,
        fetch: async () => {
            throw new Error('Failed to fetch');
        }
    });
    const netRes = await clientNet.syncNow();
    assert.equal(netRes.ok, false);
    assert.match(netRes.error, /服务器连不上/);
    assert.deepEqual(model.stars, ['untouched']);
});

test('Auto-sync debounces data-changed, ignores echo during remote apply, pulls on visibilitychange, and enforces mutex', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel();
    const winListeners = {};
    const docListeners = {};
    const doc = {
        visibilityState: 'hidden',
        readyState: 'complete',
        getElementById: () => null,
        addEventListener(type, fn) { docListeners[type] = fn; }
    };
    const win = {
        addEventListener(type, fn) { winListeners[type] = fn; }
    };

    let releaseFirstFetch;
    let fetchCount = 0;
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        window: win,
        document: doc,
        navigator: { onLine: true },
        debounceMs: 25,
        now: () => 30000,
        fetch: async (_url, init = {}) => {
            fetchCount++;
            if (fetchCount === 1) {
                await new Promise(resolve => { releaseFirstFetch = resolve; });
                return createJsonResponse(404, { error: 'empty' });
            }
            if ((init.method || 'GET') === 'PUT') {
                return createJsonResponse(200, { ok: true, updatedAt: 30000 });
            }
            return createJsonResponse(404, { error: 'empty' });
        }
    });
    client.saveConfig({ enabled: true, code: VALID_CODE });
    client.installLifecycle();

    // Concurrency mutex
    const first = client.syncNow();
    const second = await client.syncNow();
    assert.equal(second.skipped, true);
    assert.equal(second.reason, 'busy');
    releaseFirstFetch();
    assert.equal((await first).ok, true);

    // Debounced push on zhongri-study-data-changed
    const beforeChangeFetches = fetchCount;
    model.stars.push('new-star');
    winListeners['zhongri-study-data-changed']();
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.ok(fetchCount > beforeChangeFetches, 'data-changed 应在防抖后触发同步');

    // Visibility change to visible pulls
    const beforeVisFetches = fetchCount;
    doc.visibilityState = 'visible';
    docListeners.visibilitychange();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(fetchCount > beforeVisFetches, '切回前台应拉取同步');
});

test('Real app.js runtime integration: sync-client loaded before app.js reads and writes live Model', async () => {
    const storage = createStorage();
    const fetched = [];
    const runtime = loadAppSyncFirst(storage, {
        fetch: async (_url, init = {}) => {
            fetched.push({ method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
            if ((init.method || 'GET') === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            return createJsonResponse(200, { ok: true, updatedAt: 77777 });
        }
    });
    try {
        const { Model, ZhongriSync: appSync } = runtime;
        await Model.init();
        const builtIn = Model.db.find(w => w.lang === 'ja');
        builtIn.meaning = '云同步自定义释义';
        Model.stars.push(builtIn._id);
        Model.recordStudyResult({ word: builtIn, correct: false });
        await Model.saveAllUserData();

        appSync.saveConfig({ enabled: true, code: VALID_CODE });
        const uploadRes = await appSync.syncNow();
        assert.equal(uploadRes.ok, true);
        assert.equal(uploadRes.direction, 'upload');
        const uploadedPayload = fetched[1].body;
        assert.equal(uploadedPayload.data.wordOverrides[builtIn._id].meaning, '云同步自定义释义');
        assert.ok(uploadedPayload.data.stars.includes(builtIn._id));

        // Download onto a fresh app instance (sync-client.js loaded before app.js)
        const freshStorage = createStorage();
        const fresh = loadAppSyncFirst(freshStorage, {
            fetch: async () => createJsonResponse(200, uploadedPayload)
        });
        try {
            await fresh.Model.init();
            fresh.ZhongriSync.saveConfig({ enabled: true, code: VALID_CODE });
            const downloadRes = await fresh.ZhongriSync.syncNow();
            assert.equal(downloadRes.ok, true);
            assert.equal(downloadRes.direction, 'download');
            assert.equal(fresh.Model.getWordById(builtIn._id).meaning, '云同步自定义释义');
            assert.ok(fresh.Model.stars.includes(builtIn._id));

            // Verify persistence survives app restart
            const restarted = loadApp(freshStorage, path.resolve(__dirname, '..')).Model;
            await restarted.init();
            assert.equal(restarted.getWordById(builtIn._id).meaning, '云同步自定义释义');
            assert.ok(restarted.stars.includes(builtIn._id));
        } finally {
            fresh.cleanup();
        }
    } finally {
        runtime.cleanup();
    }
});

test('P0-1: fresh device switching to English wordbook before pairing downloads cloud without overwriting it', async () => {
    const remoteState = {
        updatedAt: 1000,
        deviceId: 'old-device',
        data: {
            userWords: [{ _id: 'cloud-w1', word: '雲', meaning: 'cloud' }],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['cloud-w1'],
            records: [{ type: 'daily_punch', date: '2026/12/10' }],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const methods = [];
    const runtime = loadAppSyncFirst(createStorage(), {
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            methods.push(method);
            return createJsonResponse(200, remoteState);
        }
    });
    try {
        const { Model, context, ZhongriSync: appSync } = runtime;
        await Model.init();
        // Simulate switching to English wordbook on a brand-new device before enabling sync
        await Model.ensureBuiltInLanguage('en');
        context.dispatchEvent(new context.CustomEvent('zhongri-study-data-changed', { detail: { reason: 'book-switch' } }));
        assert.ok(Model.folders.includes('专升本词汇'), '切换英语词书后 Model.folders 含专升本词汇');
        assert.equal(appSync.getConfig().localUpdatedAt, 0, '未配对切词书不得推进 localUpdatedAt');

        // Enter old sync code and sync
        appSync.saveConfig({ enabled: true, code: VALID_CODE });
        const res = await appSync.syncNow();
        assert.equal(res.ok, true);
        assert.equal(res.direction, 'download');
        assert.equal(methods.filter(m => m === 'PUT').length, 0, '绝不能 PUT 覆盖云端');
        assert.ok(Model.stars.includes('cloud-w1'));
    } finally {
        runtime.cleanup();
    }
});

test('P0-1: first-time pairing with real local data prompts confirm; cancel aborts, ok downloads', async () => {
    const remoteState = {
        updatedAt: 5000,
        deviceId: 'old-device',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['cloud-star'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const confirmPrompts = [];
    let confirmAnswer = false;
    const methods = [];
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-real-star'] });
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        window: {
            confirm(msg) {
                confirmPrompts.push(msg);
                return confirmAnswer;
            },
            showToast() {}
        },
        now: () => 20000,
        fetch: async (_url, init = {}) => {
            methods.push(init.method || 'GET');
            return createJsonResponse(200, remoteState);
        }
    });
    client.saveConfig({ enabled: true, code: VALID_CODE });

    // Cancel first
    confirmAnswer = false;
    const cancelRes = await client.syncNow();
    assert.equal(cancelRes.ok, false);
    assert.equal(cancelRes.cancelled, true);
    assert.equal(confirmPrompts.length, 1);
    assert.match(confirmPrompts[0], /本地有数据，云端也有数据，用云端覆盖本地/);
    assert.deepEqual(model.stars, ['local-real-star']);
    assert.equal(methods.filter(m => m === 'PUT').length, 0);

    // Confirm download
    confirmAnswer = true;
    const okRes = await client.syncNow();
    assert.equal(okRes.ok, true);
    assert.equal(okRes.direction, 'download');
    assert.deepEqual(model.stars, ['cloud-star']);
});

test('P0-2: Model.saveDB/saveStars/saveFolders/saveFolderLangs/saveClears advance localUpdatedAt and trigger debounced PUT', async () => {
    const methods = [];
    const runtime = loadAppSyncFirst(createStorage(), {
        debounceCapMs: 15,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            methods.push(method);
            if (method === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            return createJsonResponse(200, { ok: true, updatedAt: Date.now() });
        }
    });
    try {
        const { Model, ZhongriSync: appSync } = runtime;
        await Model.init();
        appSync.saveConfig({ enabled: true, code: VALID_CODE, localUpdatedAt: 1 });

        const ops = [
            ['saveDB', async () => {
                Model.db.push({ _id: 'user-p02', word: '試す', kana: 'ためす', meaning: 'test', lang: 'ja', folder: '默认词库', builtIn: false });
                await Model.saveDB();
            }],
            ['saveStars', async () => {
                Model.stars.push('user-p02');
                await Model.saveStars();
            }],
            ['saveFolders', async () => {
                Model.folders.push('自建夹');
                await Model.saveFolders();
            }],
            ['saveFolderLangs', async () => {
                Model.folderLangs['自建夹'] = 'ja';
                await Model.saveFolderLangs();
            }],
            ['saveClears', async () => {
                Model.mtGroupClears['g-p02'] = true;
                await Model.saveClears();
            }]
        ];

        for (const [label, fn] of ops) {
            const prevTs = appSync.getConfig().localUpdatedAt;
            const prevPuts = methods.filter(m => m === 'PUT').length;
            await new Promise(r => setTimeout(r, 5));
            await fn();
            await new Promise(r => setTimeout(r, 50));
            const nextTs = appSync.getConfig().localUpdatedAt;
            const nextPuts = methods.filter(m => m === 'PUT').length;
            assert.ok(nextTs > prevTs, `${label} 应推进 localUpdatedAt (${prevTs} -> ${nextTs})`);
            assert.ok(nextPuts > prevPuts, `${label} 防抖后应触发 PUT (${prevPuts} -> ${nextPuts})`);
        }
    } finally {
        runtime.cleanup();
    }
});

test('P0-2: applyRemoteState suppresses echo from zhongri-study-data-changed and does not trigger PUT', async () => {
    const remoteState = {
        updatedAt: 42000,
        deviceId: 'remote-dev',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['echo-check'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const methods = [];
    const runtime = loadAppSyncFirst(createStorage(), {
        debounceCapMs: 15,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            methods.push(method);
            return createJsonResponse(200, remoteState);
        }
    });
    try {
        const { Model, ZhongriSync: appSync } = runtime;
        await Model.init();
        appSync.saveConfig({ enabled: true, code: VALID_CODE });
        const eventsBefore = runtime.events.filter(e => e === 'zhongri-study-data-changed').length;
        const res = await appSync.syncNow();
        assert.equal(res.ok, true);
        assert.equal(res.direction, 'download');
        const eventsAfter = runtime.events.filter(e => e === 'zhongri-study-data-changed').length;
        assert.ok(eventsAfter > eventsBefore, 'applyRemoteState 期间确实派发了 zhongri-study-data-changed 事件');
        await new Promise(r => setTimeout(r, 60));
        assert.equal(methods.filter(m => m === 'PUT').length, 0, '下载应用期间派发的事件不得回声触发 PUT');
        assert.equal(appSync.getConfig().localUpdatedAt, 42000, '回声事件不得改写 localUpdatedAt');
    } finally {
        runtime.cleanup();
    }
});

test('P0-4: applyRemoteState failure rolls back Model fields to localData and reports restore message', async () => {
    const localStorage = createMockStorage();
    const { model, calls } = createFakeModel({
        stars: ['local-orig'],
        folders: ['默认词库', '本地自建'],
        userWords: [{ _id: 'lw1', word: '本地词', meaning: 'local' }],
        async saveAllUserData() {
            calls.push('saveAllUserData-throw');
            throw new Error('QuotaExceededError');
        }
    });
    const remoteState = {
        updatedAt: 99000,
        deviceId: 'remote-dev',
        data: {
            userWords: [{ _id: 'rw1', word: '远端词', meaning: 'remote' }],
            wordOverrides: { x: { meaning: 'changed' } },
            folders: ['默认词库', '远端夹'],
            folderLangs: { 默认词库: 'ja', 远端夹: 'ja' },
            stars: ['remote-star'],
            records: [{ date: '2026/12/12' }],
            mtGroupClears: { g1: true },
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 50000,
        fetch: async () => createJsonResponse(200, remoteState)
    });
    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, false);
    assert.equal(res.error, '同步失败，本地存储写入失败，请立即导出 JSON 备份');
    assert.equal(res.error.includes('已保留本地数据'), false);
    assert.deepEqual(model.stars, ['local-orig']);
    assert.deepEqual(model.folders, ['默认词库', '本地自建']);
    assert.deepEqual(model.userWords, [{ _id: 'lw1', word: '本地词', meaning: 'local' }]);
    assert.deepEqual(model.wordOverrides, {});
    assert.equal(calls.filter(c => c === 'rebuildCombinedDB').length, 2, '应用和回滚均需调用 rebuildCombinedDB');
});

test('P1-3: mid-flight local star during suspended GET or PUT is not overwritten and triggers pendingResync', async () => {
    // Part A: suspended GET (would download) + mid-flight local edit
    const storageA = createMockStorage();
    const { model: modelA } = createFakeModel({ stars: ['initial'] });
    const winListenersA = {};
    let nowA = 10000;
    let releaseGet;
    const reqsA = [];
    const remoteOlder = {
        updatedAt: 15000,
        deviceId: 'other-dev',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['remote-old'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const clientA = ZhongriSync.createSyncClient({
        model: modelA,
        localStorage: storageA,
        window: { addEventListener(t, fn) { winListenersA[t] = fn; } },
        document: { readyState: 'complete', getElementById: () => null, addEventListener() {} },
        navigator: { onLine: true },
        debounceMs: 5000,
        now: () => nowA,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            const body = init.body ? JSON.parse(init.body) : null;
            reqsA.push({ method, body });
            if (reqsA.length === 1) {
                await new Promise(r => { releaseGet = r; });
                return createJsonResponse(200, remoteOlder);
            }
            if (method === 'GET') {
                return createJsonResponse(200, remoteOlder);
            }
            return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt });
        }
    });
    const initHash = ZhongriSync.computeHash(ZhongriSync.collectLocalData(modelA));
    clientA.saveConfig({ enabled: true, code: VALID_CODE, localUpdatedAt: 10000, lastSyncedHash: initHash });
    clientA.installLifecycle();

    const pGet = clientA.syncNow();
    // Mid-flight local star added while GET is pending
    nowA = 20000;
    modelA.stars.push('mid-flight-star');
    winListenersA['zhongri-study-data-changed']({});
    releaseGet();
    await pGet;
    // Allow queued pendingResync microtask + async fetches to finish
    await new Promise(r => setTimeout(r, 30));

    assert.ok(modelA.stars.includes('mid-flight-star'), '在途 GET 返回旧快照不得覆盖新收藏');
    const putsA = reqsA.filter(r => r.method === 'PUT');
    assert.ok(putsA.length >= 1, '在途改动后应补发一次同步上传');
    assert.ok(putsA[putsA.length - 1].body.data.stars.includes('mid-flight-star'));

    // Part B: suspended PUT + mid-flight local edit preserves newer localUpdatedAt and triggers resync
    const storageB = createMockStorage();
    const { model: modelB } = createFakeModel({ stars: ['s1'] });
    const winListenersB = {};
    let nowB = 30000;
    let releasePut;
    const reqsB = [];
    let serverState = null;
    const clientB = ZhongriSync.createSyncClient({
        model: modelB,
        localStorage: storageB,
        window: { addEventListener(t, fn) { winListenersB[t] = fn; } },
        document: { readyState: 'complete', getElementById: () => null, addEventListener() {} },
        navigator: { onLine: true },
        debounceMs: 5000,
        now: () => nowB,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            const body = init.body ? JSON.parse(init.body) : null;
            reqsB.push({ method, body });
            if (method === 'GET') {
                return serverState ? createJsonResponse(200, serverState) : createJsonResponse(404, { error: 'empty' });
            }
            if (reqsB.filter(r => r.method === 'PUT').length === 1) {
                await new Promise(r => { releasePut = r; });
            }
            serverState = { data: body.data, updatedAt: body.updatedAt, deviceId: body.deviceId };
            return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt });
        }
    });
    clientB.saveConfig({ enabled: true, code: VALID_CODE, localUpdatedAt: 30000 });
    clientB.installLifecycle();

    const pPut = clientB.syncNow();
    await new Promise(r => setTimeout(r, 10));
    // Local star added while PUT is in flight
    nowB = 35000;
    modelB.stars.push('during-put-star');
    winListenersB['zhongri-study-data-changed']({});
    releasePut();
    await pPut;
    await new Promise(r => setTimeout(r, 30));

    assert.ok(clientB.getConfig().localUpdatedAt >= 35000, 'PUT 成功不得把 localUpdatedAt 倒拨回旧值');
    const putsB = reqsB.filter(r => r.method === 'PUT');
    assert.equal(putsB.length, 2, 'PUT 在途改动后应补发第二次 PUT');
    assert.ok(putsB[1].body.data.stars.includes('during-put-star'));
});

test('P0-2 (a): switching sync code A -> B resets sync metadata and forces first-pair confirm instead of silent PUT or false noop', async () => {
    const CODE_B = 'ZyXwVuTsRqPoNmLkJiHgFeDcBa987654';
    const remoteStateB = {
        updatedAt: 4000,
        deviceId: 'device-b',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['cloud-b-star'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };

    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-a-star'] });
    const confirmPrompts = [];
    let confirmAnswer = false;
    let now = 5000;
    const requests = [];

    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        window: {
            confirm(msg) {
                confirmPrompts.push(msg);
                return confirmAnswer;
            },
            showToast() {}
        },
        now: () => now,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            const auth = init.headers?.Authorization || '';
            requests.push({ method, auth });
            if (auth === `Bearer ${VALID_CODE}`) {
                if (method === 'GET') return createJsonResponse(404, { error: 'empty' });
                return createJsonResponse(200, { ok: true, updatedAt: now });
            }
            if (auth === `Bearer ${CODE_B}`) {
                if (method === 'GET') return createJsonResponse(200, remoteStateB);
                return createJsonResponse(200, { ok: true, updatedAt: now });
            }
            throw new Error(`Unexpected auth: ${auth}`);
        }
    });

    // Step 1: Sync with code A
    client.saveConfig({ enabled: true, code: VALID_CODE });
    const uploadA = await client.syncNow();
    assert.equal(uploadA.ok, true);
    assert.equal(uploadA.direction, 'upload');
    assert.ok(client.getConfig().lastSyncedHash, '同步码 A 上传后应记录 lastSyncedHash');

    // Modify local data after syncing with A (previously caused silent PUT overwrite on B)
    now = 6000;
    model.stars.push('local-after-a');
    client.saveConfig({ localUpdatedAt: now });

    // Step 2: Switch to code B -> must reset sync metadata
    const switchedCfg = client.saveConfig({ code: CODE_B });
    assert.equal(switchedCfg.lastSyncedHash, '', '更换同步码后 lastSyncedHash 必须归空');
    assert.equal(switchedCfg.lastSyncAt, null, '更换同步码后 lastSyncAt 必须重置为 null');
    assert.equal(switchedCfg.lastDirection, '', '更换同步码后 lastDirection 必须归空');
    assert.equal(switchedCfg.localUpdatedAt, 0, '更换同步码后 localUpdatedAt 必须重置为 0');

    // Step 3: Next sync against code B must prompt first-pair confirm, never silent PUT
    now = 7000;
    confirmAnswer = false;
    const cancelRes = await client.syncNow();
    assert.equal(cancelRes.ok, false);
    assert.equal(cancelRes.cancelled, true);
    assert.equal(confirmPrompts.length, 1);
    assert.match(confirmPrompts[0], /本地有数据，云端也有数据，用云端覆盖本地/);
    assert.equal(
        requests.filter(r => r.auth === `Bearer ${CODE_B}` && r.method === 'PUT').length,
        0,
        '切换到同步码 B 后不得静默 PUT 覆盖云端'
    );

    // Step 4: Confirming downloads code B's cloud state without any PUT
    confirmAnswer = true;
    const downloadRes = await client.syncNow();
    assert.equal(downloadRes.ok, true);
    assert.equal(downloadRes.direction, 'download');
    assert.deepEqual(model.stars, ['cloud-b-star']);
    assert.equal(
        requests.filter(r => r.auth === `Bearer ${CODE_B}` && r.method === 'PUT').length,
        0
    );
});

test('P0-2 (b): changing sync endpoint resets sync metadata and forces first-pair confirm', async () => {
    const NEW_ENDPOINT = 'https://custom-sync.example.com';
    const remoteState = {
        updatedAt: 3000,
        deviceId: 'other-server-dev',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['new-endpoint-star'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };

    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-star'] });
    const confirmPrompts = [];
    const requests = [];
    let now = 5000;

    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        window: {
            confirm(msg) {
                confirmPrompts.push(msg);
                return false;
            },
            showToast() {}
        },
        now: () => now,
        fetch: async (url, init = {}) => {
            const method = init.method || 'GET';
            requests.push({ url, method });
            if (url.startsWith(ZhongriSync.DEFAULT_ENDPOINT)) {
                if (method === 'GET') return createJsonResponse(404, { error: 'empty' });
                return createJsonResponse(200, { ok: true, updatedAt: now });
            }
            if (url.startsWith(NEW_ENDPOINT)) {
                if (method === 'GET') return createJsonResponse(200, remoteState);
                return createJsonResponse(200, { ok: true, updatedAt: now });
            }
            throw new Error(`Unexpected url: ${url}`);
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const firstUpload = await client.syncNow();
    assert.equal(firstUpload.ok, true);
    assert.ok(client.getConfig().lastSyncedHash);

    // Switch to a different endpoint (with trailing slash to verify normalized comparison)
    const nextCfg = client.saveConfig({ endpoint: `${NEW_ENDPOINT}/` });
    assert.equal(nextCfg.endpoint, NEW_ENDPOINT);
    assert.equal(nextCfg.lastSyncedHash, '');
    assert.equal(nextCfg.lastSyncAt, null);
    assert.equal(nextCfg.lastDirection, '');
    assert.equal(nextCfg.localUpdatedAt, 0);

    // Next sync against new endpoint triggers first-pair confirm (no false noop, no silent PUT)
    now = 8000;
    const res = await client.syncNow();
    assert.equal(res.ok, false);
    assert.equal(res.cancelled, true);
    assert.equal(confirmPrompts.length, 1);
    assert.equal(
        requests.filter(r => r.url.startsWith(NEW_ENDPOINT) && r.method === 'PUT').length,
        0
    );
});

test('P0-2 (c): saving same normalized code/endpoint or toggling enabled does not reset sync metadata', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['keep-hash-star'] });

    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 5000,
        fetch: async (_url, init = {}) => {
            if ((init.method || 'GET') === 'GET') return createJsonResponse(404, { error: 'empty' });
            return createJsonResponse(200, { ok: true, updatedAt: 5000 });
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const uploadRes = await client.syncNow();
    assert.equal(uploadRes.ok, true);
    const baseline = client.getConfig();
    assert.ok(baseline.lastSyncedHash);
    assert.equal(baseline.lastSyncAt, 5000);
    assert.equal(baseline.lastDirection, 'upload');
    assert.equal(baseline.localUpdatedAt, 5000);

    // Same code with surrounding whitespace
    const afterSameCode = client.saveConfig({ code: `  ${VALID_CODE}  ` });
    assert.equal(afterSameCode.lastSyncedHash, baseline.lastSyncedHash);
    assert.equal(afterSameCode.lastSyncAt, baseline.lastSyncAt);
    assert.equal(afterSameCode.lastDirection, baseline.lastDirection);
    assert.equal(afterSameCode.localUpdatedAt, baseline.localUpdatedAt);

    // Same endpoint with trailing slashes or empty string (normalizes to DEFAULT_ENDPOINT)
    const afterSameEndpointSlash = client.saveConfig({ endpoint: `${ZhongriSync.DEFAULT_ENDPOINT}///` });
    assert.equal(afterSameEndpointSlash.lastSyncedHash, baseline.lastSyncedHash);
    assert.equal(afterSameEndpointSlash.lastSyncAt, baseline.lastSyncAt);
    assert.equal(afterSameEndpointSlash.lastDirection, baseline.lastDirection);
    assert.equal(afterSameEndpointSlash.localUpdatedAt, baseline.localUpdatedAt);

    const afterDefaultEndpoint = client.saveConfig({ endpoint: '' });
    assert.equal(afterDefaultEndpoint.lastSyncedHash, baseline.lastSyncedHash);
    assert.equal(afterDefaultEndpoint.lastSyncAt, baseline.lastSyncAt);
    assert.equal(afterDefaultEndpoint.lastDirection, baseline.lastDirection);
    assert.equal(afterDefaultEndpoint.localUpdatedAt, baseline.localUpdatedAt);

    // Toggling enabled off and back on
    const afterDisable = client.saveConfig({ enabled: false });
    assert.equal(afterDisable.lastSyncedHash, baseline.lastSyncedHash);
    assert.equal(afterDisable.lastSyncAt, baseline.lastSyncAt);
    assert.equal(afterDisable.lastDirection, baseline.lastDirection);
    assert.equal(afterDisable.localUpdatedAt, baseline.localUpdatedAt);

    const afterEnable = client.saveConfig({ enabled: true });
    assert.equal(afterEnable.lastSyncedHash, baseline.lastSyncedHash);
    assert.equal(afterEnable.lastSyncAt, baseline.lastSyncAt);
    assert.equal(afterEnable.lastDirection, baseline.lastDirection);
    assert.equal(afterEnable.localUpdatedAt, baseline.localUpdatedAt);
});

test('P1-2: stale future localUpdatedAt (+24h) recovers on 400 invalid_updated_at, retries once with now, and never loops', async () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const FIVE_MIN_MS = 5 * 60 * 1000;
    let now = 1_700_000_000_000;

    // Case 1: worker enforces +5min ceiling; client with localUpdatedAt = now + 24h self-heals & succeeds
    const storage1 = createMockStorage();
    const { model: model1 } = createFakeModel({ stars: ['local-s1'] });
    const putTimestamps1 = [];
    let serverRecord = null;
    const client1 = ZhongriSync.createSyncClient({
        model: model1,
        localStorage: storage1,
        now: () => now,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            if (method === 'GET') {
                return serverRecord
                    ? createJsonResponse(200, serverRecord)
                    : createJsonResponse(404, { error: 'empty' });
            }
            const body = JSON.parse(init.body);
            putTimestamps1.push(body.updatedAt);
            if (body.updatedAt > now + FIVE_MIN_MS) {
                return createJsonResponse(400, { error: 'invalid_updated_at' });
            }
            serverRecord = { data: body.data, updatedAt: body.updatedAt, deviceId: body.deviceId };
            return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt });
        }
    });

    client1.saveConfig({ enabled: true, code: VALID_CODE });
    client1.saveConfig({ localUpdatedAt: now + DAY_MS });
    const firstRes = await client1.syncNow();
    assert.equal(firstRes.ok, true, '400 invalid_updated_at 后应重置 localUpdatedAt 并立即重试成功');
    assert.equal(firstRes.direction, 'upload');
    assert.deepEqual(putTimestamps1, [now + DAY_MS, now], '应先发旧时间戳遭 400，再以 now 重试一次 PUT');
    assert.ok(client1.getConfig().localUpdatedAt <= now, 'syncNow 后 localUpdatedAt 必须纠正到 <= now');
    assert.equal(client1.getConfig().localUpdatedAt, now);

    // Second sync after another local edit uploads directly with updatedAt ≈ now in a single PUT
    now += 1000;
    model1.stars.push('local-s2');
    const secondRes = await client1.syncNow();
    assert.equal(secondRes.ok, true);
    assert.equal(secondRes.direction, 'upload');
    assert.equal(secondRes.updatedAt, now);
    assert.deepEqual(putTimestamps1, [now - 1000 + DAY_MS, now - 1000, now]);

    // Case 2: server always rejects with 400 invalid_updated_at (device clock still ahead) -> retries at most once, no infinite loop
    const storage2 = createMockStorage();
    const { model: model2 } = createFakeModel({ stars: ['local-s3'] });
    const putTimestamps2 = [];
    const client2 = ZhongriSync.createSyncClient({
        model: model2,
        localStorage: storage2,
        now: () => now,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            if (method === 'GET') return createJsonResponse(404, { error: 'empty' });
            const body = JSON.parse(init.body);
            putTimestamps2.push(body.updatedAt);
            return createJsonResponse(400, { error: 'invalid_updated_at' });
        }
    });
    client2.saveConfig({ enabled: true, code: VALID_CODE });
    client2.saveConfig({ localUpdatedAt: now + DAY_MS });
    const failRes = await client2.syncNow();
    assert.equal(failRes.ok, false);
    assert.match(failRes.error, /设备时间异常/);
    assert.equal(putTimestamps2.length, 2, '持续 400 时最多重试一次，绝不死循环');
    assert.ok(client2.getConfig().localUpdatedAt <= now, '即便重试仍失败，localUpdatedAt 也应被纠正到 <= now');
});

test('P1-6 (UI): index.html sync code input defaults to password with toggle/copy buttons and bindUI handles them safely', async () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

    const inputMatch = html.match(/<input\b[^>]*id="setting-cloud-sync-code"[^>]*>/);
    assert.ok(inputMatch, 'index.html 应包含 #setting-cloud-sync-code 输入框');
    assert.match(inputMatch[0], /\btype="password"/, '同步码框默认必须为 type="password"');

    const toggleBtnMatch = html.match(/<button\b[^>]*id="btn-cloud-sync-toggle-code"[^>]*>[\s\S]*?<\/button>/);
    assert.ok(toggleBtnMatch, 'index.html 应包含显示/隐藏按钮 #btn-cloud-sync-toggle-code');
    assert.match(toggleBtnMatch[0], /\bclass="[^"]*\bbtn-setting-action\b[^"]*"/);
    assert.match(toggleBtnMatch[0], /\baria-label="[^"]+"/);
    assert.match(toggleBtnMatch[0], /\baria-pressed="false"/);

    const copyBtnMatch = html.match(/<button\b[^>]*id="btn-cloud-sync-copy"[^>]*>[\s\S]*?<\/button>/);
    assert.ok(copyBtnMatch, 'index.html 应包含复制按钮 #btn-cloud-sync-copy');
    assert.match(copyBtnMatch[0], /\bclass="[^"]*\bbtn-setting-action\b[^"]*"/);
    assert.match(copyBtnMatch[0], /\baria-label="[^"]+"/);

    // Behavioral verification via bindUI
    function makeEl(initial = {}) {
        const listeners = {};
        const attrs = { ...(initial.attrs || {}) };
        return {
            dataset: {},
            type: initial.type || '',
            value: initial.value || '',
            checked: Boolean(initial.checked),
            disabled: false,
            textContent: initial.textContent || '',
            addEventListener(type, fn) {
                if (!listeners[type]) listeners[type] = [];
                listeners[type].push(fn);
            },
            async click() {
                for (const fn of listeners.click || []) await fn();
            },
            setAttribute(k, v) { attrs[k] = String(v); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
            attrs,
            listeners
        };
    }

    const storage = createMockStorage();
    let setItemCount = 0;
    const origSetItem = storage.setItem;
    storage.setItem = (k, v) => {
        setItemCount++;
        return origSetItem(k, v);
    };

    const codeEl = makeEl({ type: 'password' });
    const toggleBtn = makeEl({ textContent: '显示', attrs: { 'aria-label': '显示同步码', 'aria-pressed': 'false' } });
    const copyBtn = makeEl({ textContent: '复制', attrs: { 'aria-label': '复制同步码' } });
    const genBtn = makeEl({ textContent: '随机生成' });
    const statusEl = makeEl();
    const elements = {
        'setting-cloud-sync-code': codeEl,
        'btn-cloud-sync-toggle-code': toggleBtn,
        'btn-cloud-sync-copy': copyBtn,
        'btn-cloud-sync-generate': genBtn,
        'cloud-sync-status': statusEl
    };
    const toasts = [];
    const copied = [];
    let clipboardShouldFail = false;

    const client = ZhongriSync.createSyncClient({
        localStorage: storage,
        window: { showToast: msg => toasts.push(msg) },
        document: { getElementById: id => elements[id] || null },
        navigator: {
            onLine: true,
            clipboard: {
                async writeText(text) {
                    if (clipboardShouldFail) throw new Error('denied');
                    copied.push(text);
                }
            }
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    client.bindUI();
    assert.equal(codeEl.value, VALID_CODE);
    assert.equal(codeEl.type, 'password');

    const writesBeforeToggle = setItemCount;
    await toggleBtn.click();
    assert.equal(codeEl.type, 'text', '点击显示后 input.type 应变为 text');
    assert.equal(codeEl.value, VALID_CODE, '显隐切换不得改值');
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'true');
    assert.match(toggleBtn.getAttribute('aria-label'), /隐藏/);
    assert.equal(setItemCount, writesBeforeToggle, '显隐切换不得触发 saveConfig');

    await toggleBtn.click();
    assert.equal(codeEl.type, 'password', '再次点击后 input.type 应恢复为 password');
    assert.equal(codeEl.value, VALID_CODE);
    assert.equal(toggleBtn.getAttribute('aria-pressed'), 'false');
    assert.match(toggleBtn.getAttribute('aria-label'), /显示/);
    assert.equal(setItemCount, writesBeforeToggle, '再次切换不得触发 saveConfig');

    // Copy succeeds without modifying value or triggering saveConfig
    await copyBtn.click();
    assert.deepEqual(copied, [VALID_CODE]);
    assert.equal(codeEl.value, VALID_CODE);
    assert.equal(codeEl.type, 'password');
    assert.equal(setItemCount, writesBeforeToggle, '复制不得触发 saveConfig');
    assert.ok(toasts.some(m => m.includes('已复制')));

    // Copy failure degrades gracefully with toast and never mutates value
    clipboardShouldFail = true;
    await copyBtn.click();
    assert.equal(codeEl.value, VALID_CODE);
    assert.equal(setItemCount, writesBeforeToggle);
    assert.ok(toasts.some(m => m.includes('复制失败')));

    // Empty code copy prompts user and skips clipboard
    clipboardShouldFail = false;
    codeEl.value = '';
    const copiedBeforeEmpty = copied.length;
    await copyBtn.click();
    assert.equal(copied.length, copiedBeforeEmpty);
    assert.ok(toasts.some(m => m.includes('同步码')));

    // Existing generate button still works
    await genBtn.click();
    assert.equal(ZhongriSync.isValidSyncCode(codeEl.value), true);
    assert.equal(client.getConfig().code, codeEl.value);
});

test('P2-2: applyRemoteState 半失败回滚内存后补跑 saveAllUserData 成功时落盘恢复并返回恢复提示', async () => {
    const localStorage = createMockStorage();
    let saveCalls = 0;
    let persistedStars = ['local-orig'];
    const { model, calls } = createFakeModel({
        stars: ['local-orig'],
        folders: ['默认词库', '本地自建'],
        userWords: [{ _id: 'lw1', word: '本地词', meaning: 'local' }],
        async saveAllUserData() {
            saveCalls += 1;
            calls.push(`saveAllUserData-${saveCalls}`);
            if (saveCalls === 1) {
                // Simulate partial write before failing
                persistedStars = [...this.stars];
                throw new Error('QuotaExceededError');
            }
            persistedStars = [...this.stars];
        }
    });
    const remoteState = {
        updatedAt: 99000,
        deviceId: 'remote-dev',
        data: {
            userWords: [{ _id: 'rw1', word: '远端词', meaning: 'remote' }],
            wordOverrides: { x: { meaning: 'changed' } },
            folders: ['默认词库', '远端夹'],
            folderLangs: { 默认词库: 'ja', 远端夹: 'ja' },
            stars: ['remote-star'],
            records: [{ date: '2026/12/12' }],
            mtGroupClears: { g1: true },
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 50000,
        fetch: async () => createJsonResponse(200, remoteState)
    });
    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, false);
    assert.equal(res.error, '同步失败，已恢复本地数据');
    assert.equal(saveCalls, 2, '回滚内存后应再尝试一次 saveAllUserData 覆盖半写入磁盘');
    assert.deepEqual(persistedStars, ['local-orig'], '磁盘应重新落盘为本地数据');
    assert.deepEqual(model.stars, ['local-orig']);
    assert.deepEqual(model.folders, ['默认词库', '本地自建']);
    assert.equal(calls.filter(c => c === 'rebuildCombinedDB').length, 2);
});

test('P2-2: applyRemoteState 回滚后补跑 saveAllUserData 仍失败时明确提示本地存储写入失败并建议导出 JSON 备份', async () => {
    const localStorage = createMockStorage();
    let saveCalls = 0;
    const { model, calls } = createFakeModel({
        stars: ['local-orig'],
        folders: ['默认词库', '本地自建'],
        userWords: [{ _id: 'lw1', word: '本地词', meaning: 'local' }],
        async saveAllUserData() {
            saveCalls += 1;
            calls.push(`saveAllUserData-fail-${saveCalls}`);
            throw new Error('QuotaExceededError');
        }
    });
    const remoteState = {
        updatedAt: 99000,
        deviceId: 'remote-dev',
        data: {
            userWords: [{ _id: 'rw1', word: '远端词', meaning: 'remote' }],
            wordOverrides: { x: { meaning: 'changed' } },
            folders: ['默认词库', '远端夹'],
            folderLangs: { 默认词库: 'ja', 远端夹: 'ja' },
            stars: ['remote-star'],
            records: [{ date: '2026/12/12' }],
            mtGroupClears: { g1: true },
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: []
        }
    };
    const client = ZhongriSync.createSyncClient({
        model,
        localStorage,
        now: () => 50000,
        fetch: async () => createJsonResponse(200, remoteState)
    });
    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, false);
    assert.equal(saveCalls, 2, '应先应用落盘失败再尝试回滚落盘');
    assert.match(res.error, /本地存储写入失败/);
    assert.match(res.error, /导出 JSON 备份/);
    assert.deepEqual(model.stars, ['local-orig']);
    assert.deepEqual(model.folders, ['默认词库', '本地自建']);
    assert.deepEqual(model.userWords, [{ _id: 'lw1', word: '本地词', meaning: 'local' }]);
    assert.equal(calls.filter(c => c === 'rebuildCombinedDB').length, 2);
});
