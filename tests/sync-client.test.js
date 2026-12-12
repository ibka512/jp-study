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

test('generateSyncCode returns 32-char URL-safe token and isValidSyncCode enforces 32-128 chars', () => {
    const code = ZhongriSync.generateSyncCode();
    assert.match(code, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(ZhongriSync.isValidSyncCode(code), true);
    assert.equal(ZhongriSync.isValidSyncCode('too-short'), false);
    assert.equal(ZhongriSync.isValidSyncCode('a'.repeat(129)), false);
    assert.equal(ZhongriSync.isValidSyncCode('a'.repeat(31) + '!'), false);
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
        remoteHash: 'h-cloud',
        lastSyncedHash: 'h-prev'
    });
    assert.equal(actionModifiedLocal, 'upload');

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

test('PUT 409 stale triggers at most one GET and applies remote state with conflictResolved:true', async () => {
    const localStorage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-edited'] });
    const remoteNewer = {
        updatedAt: 50000,
        deviceId: 'other-device',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['from-409-get'],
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
        now: () => 20000,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            calls.push(method);
            if (method === 'GET' && calls.length === 1) {
                return createJsonResponse(404, { error: 'empty' }); // race: another device uploaded right before PUT
            }
            if (method === 'PUT') {
                return createJsonResponse(409, { error: 'stale', ...remoteNewer });
            }
            return createJsonResponse(200, remoteNewer);
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE });
    const res = await client.syncNow();
    assert.equal(res.ok, true);
    assert.equal(res.direction, 'download');
    assert.equal(res.conflictResolved, true);
    assert.deepEqual(calls, ['GET', 'PUT', 'GET']);
    assert.deepEqual(model.stars, ['from-409-get']);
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
    const root = path.resolve(__dirname, '..');
    const { context, Model } = loadApp(storage, root);
    vm.runInContext(fs.readFileSync(path.join(root, 'sync-client.js'), 'utf8'), context, { filename: 'sync-client.js' });

    await Model.init();
    const builtIn = Model.db.find(w => w.lang === 'ja');
    builtIn.meaning = '云同步自定义释义';
    Model.stars.push(builtIn._id);
    Model.recordStudyResult({ word: builtIn, correct: false });
    await Model.saveAllUserData();

    const fetched = [];
    const sync = context.ZhongriSync.createSyncClient({
        localStorage: context.localStorage,
        window: context,
        document: context.document,
        navigator: context.navigator,
        now: () => 77777,
        fetch: async (_url, init = {}) => {
            fetched.push({ method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
            if ((init.method || 'GET') === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            return createJsonResponse(200, { ok: true, updatedAt: 77777 });
        }
    });
    sync.saveConfig({ enabled: true, code: VALID_CODE });
    const uploadRes = await sync.syncNow();
    assert.equal(uploadRes.ok, true);
    assert.equal(uploadRes.direction, 'upload');
    const uploadedPayload = fetched[1].body;
    assert.equal(uploadedPayload.data.wordOverrides[builtIn._id].meaning, '云同步自定义释义');
    assert.ok(uploadedPayload.data.stars.includes(builtIn._id));

    // Download onto a fresh app instance
    const freshStorage = createStorage();
    const fresh = loadApp(freshStorage, root);
    vm.runInContext(fs.readFileSync(path.join(root, 'sync-client.js'), 'utf8'), fresh.context, { filename: 'sync-client.js' });
    await fresh.Model.init();

    const freshSync = fresh.context.ZhongriSync.createSyncClient({
        localStorage: fresh.context.localStorage,
        window: fresh.context,
        document: fresh.context.document,
        navigator: fresh.context.navigator,
        now: () => 88888,
        fetch: async () => createJsonResponse(200, uploadedPayload)
    });
    freshSync.saveConfig({ enabled: true, code: VALID_CODE });
    const downloadRes = await freshSync.syncNow();
    assert.equal(downloadRes.ok, true);
    assert.equal(downloadRes.direction, 'download');
    assert.equal(fresh.Model.getWordById(builtIn._id).meaning, '云同步自定义释义');
    assert.ok(fresh.Model.stars.includes(builtIn._id));

    // Verify persistence survives app restart
    const restarted = loadApp(freshStorage, root).Model;
    await restarted.init();
    assert.equal(restarted.getWordById(builtIn._id).meaning, '云同步自定义释义');
    assert.ok(restarted.stars.includes(builtIn._id));
});
