'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ZhongriSync = require('../sync-client.js');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const REPO_ROOT = path.resolve(__dirname, '..');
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
        wrongBook: {},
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

function createJsonResponse(status, body, headersObj = {}) {
    const headerMap = new Map(
        Object.entries(headersObj).map(([k, v]) => [k.toLowerCase(), String(v)])
    );
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: {
            get(name) {
                return headerMap.get(String(name).toLowerCase()) ?? null;
            }
        },
        async json() {
            return body;
        }
    };
}

function loadAppSyncFirst(storage = createStorage(), opts = {}) {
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
        location: { reload: opts.onReload || (() => {}) },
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
        vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'), context, { filename: file });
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

function createFakeKV() {
    const store = new Map();
    return {
        store,
        async get(key) {
            return store.has(key) ? store.get(key) : null;
        },
        async put(key, value) {
            store.set(key, String(value));
        }
    };
}

function createFakeDurableStorage() {
    const store = new Map();
    return {
        store,
        async get(key) {
            return store.has(key) ? structuredClone(store.get(key)) : undefined;
        },
        async put(key, value) {
            store.set(key, structuredClone(value));
        }
    };
}

function makeWorkerEnv(workerModule) {
    const rooms = new Map();
    const env = { ZHONGRI_SYNC: createFakeKV() };
    env.SYNC_ROOM = {
        rooms,
        idFromName(name) {
            return { name: String(name), toString() { return String(name); } };
        },
        get(id) {
            const name = typeof id === 'string' ? id : id.name;
            if (!rooms.has(name)) {
                const RoomClass = workerModule.SyncRoom;
                const storage = createFakeDurableStorage();
                const instance = new RoomClass({ id, storage }, env);
                rooms.set(name, { id, storage, instance });
            }
            const entry = rooms.get(name);
            return {
                fetch(request) {
                    return entry.instance.fetch(request);
                }
            };
        }
    };
    return env;
}

function makeWorkerFetch(workerDefault, env) {
    return async (url, init = {}) => {
        const headers = new Headers(init.headers || {});
        if (!headers.has('Origin')) {
            headers.set('Origin', 'https://ibka512.github.io');
        }
        const req = new Request(url, { ...init, headers });
        return workerDefault.fetch(req, env);
    };
}

// ---------------------------------------------------------------------------
// F-01: Incremental 3-way & field-level merge
// ---------------------------------------------------------------------------

test('F-01: mergeSyncData merges all 11 fields with 3-way sets/folders, FSRS, overrides, and wrongBook', () => {
    assert.equal(typeof ZhongriSync.mergeSyncData, 'function', 'ZhongriSync.mergeSyncData must be exported');

    const base = {
        userWords: [
            { _id: 'u-shared', word: '初期', meaning: 'base', updatedAt: 100 }
        ],
        wordOverrides: {
            'builtin-1': { meaning: 'base-meaning', updatedAt: 100 }
        },
        folders: ['默认词库', 'BaseFolder', 'OldFolder'],
        folderLangs: { 默认词库: 'ja', BaseFolder: 'ja', OldFolder: 'en' },
        stars: ['w1', 'w2'],
        records: [{ type: 'daily_punch', date: '2026/12/01' }],
        mtGroupClears: { g1: true },
        mtWordClears: {
            'builtin-1': { kanji: true, kana: false, meaning: false }
        },
        fsrsCards: {
            'ja:w1:meaning': { reps: 1, last_review: '2026-12-01T10:00:00.000Z', state: 1 }
        },
        fsrsReviewLogs: [
            { cardId: 'ja:w1:meaning', review: '2026-12-01T10:00:00.000Z', rating: 3 }
        ],
        wrongBook: {
            wShared: {
                wordId: 'wShared',
                totalWrong: 2,
                totalCorrect: 1,
                correctStreak: 1,
                status: 'reinforcing',
                lastWrongAt: '2026-12-01T09:00:00.000Z',
                lastCorrectAt: '2026-12-01T10:00:00.000Z',
                dimensions: { meaning: 2 },
                sourceCounts: { study: 2 },
                recentAnswers: [
                    { at: '2026-12-01T10:00:00.000Z', correct: true, dimension: 'meaning' }
                ]
            }
        }
    };

    const local = {
        userWords: [
            { _id: 'u-shared', word: '初期', meaning: 'local-newer', updatedAt: 300 },
            { _id: 'u-local', word: '本地词', meaning: 'local', updatedAt: 250 }
        ],
        wordOverrides: {
            'builtin-1': { meaning: 'local-edit', updatedAt: 200 },
            'builtin-2': { meaning: 'only-local', updatedAt: 210 }
        },
        // Removed OldFolder, added LocalFolder
        folders: ['默认词库', 'BaseFolder', 'LocalFolder'],
        folderLangs: { 默认词库: 'ja', BaseFolder: 'ja', LocalFolder: 'ja' },
        // Removed w1, added w3
        stars: ['w2', 'w3'],
        records: [
            { type: 'daily_punch', date: '2026/12/01' },
            { type: 'daily_punch', date: '2026/12/02' }
        ],
        mtGroupClears: { g1: true, gLocal: true },
        mtWordClears: {
            'builtin-1': { kanji: true, kana: true, meaning: false }
        },
        fsrsCards: {
            'ja:w1:meaning': { reps: 2, last_review: '2026-12-02T10:00:00.000Z', state: 2 },
            'ja:wLocal:meaning': { reps: 1, last_review: '2026-12-02T11:00:00.000Z', state: 1 },
            'ja:tie:meaning': { reps: 3, last_review: '2026-12-02T12:00:00.000Z', state: 2 }
        },
        fsrsReviewLogs: [
            { cardId: 'ja:w1:meaning', review: '2026-12-01T10:00:00.000Z', rating: 3 },
            { cardId: 'ja:wLocal:meaning', review: '2026-12-02T11:00:00.000Z', rating: 4 }
        ],
        wrongBook: {
            wShared: {
                wordId: 'wShared',
                totalWrong: 3, // +1 from base
                totalCorrect: 1,
                correctStreak: 0,
                status: 'repeated',
                lastWrongAt: '2026-12-02T08:00:00.000Z',
                lastCorrectAt: '2026-12-01T10:00:00.000Z',
                dimensions: { meaning: 3 },
                sourceCounts: { study: 3 },
                recentAnswers: [
                    { at: '2026-12-02T08:00:00.000Z', correct: false, dimension: 'meaning' },
                    { at: '2026-12-01T10:00:00.000Z', correct: true, dimension: 'meaning' }
                ]
            },
            wLocal: {
                wordId: 'wLocal',
                totalWrong: 1,
                totalCorrect: 0,
                correctStreak: 0,
                status: 'new',
                lastWrongAt: '2026-12-02T09:00:00.000Z',
                dimensions: { spell: 1 },
                sourceCounts: { typing: 1 },
                recentAnswers: [
                    { at: '2026-12-02T09:00:00.000Z', correct: false, dimension: 'spell' }
                ]
            }
        }
    };

    const remote = {
        userWords: [
            { _id: 'u-shared', word: '初期', meaning: 'remote-older', updatedAt: 200 },
            { _id: 'u-remote', word: '云端词', meaning: 'remote', updatedAt: 260 }
        ],
        wordOverrides: {
            'builtin-1': { meaning: 'remote-newer-edit', updatedAt: 400 },
            'builtin-3': { meaning: 'only-remote', updatedAt: 220 }
        },
        // Added RemoteFolder, OldFolder untouched
        folders: ['默认词库', 'BaseFolder', 'OldFolder', 'RemoteFolder'],
        folderLangs: { 默认词库: 'ja', BaseFolder: 'ja', OldFolder: 'en', RemoteFolder: 'en' },
        // Added w4, w1 untouched
        stars: ['w1', 'w2', 'w4'],
        records: [
            { type: 'daily_punch', date: '2026/12/01' },
            { type: 'daily_punch', date: '2026/12/03' }
        ],
        mtGroupClears: { g1: true, gRemote: true },
        mtWordClears: {
            'builtin-1': { kanji: true, kana: false, meaning: true }
        },
        fsrsCards: {
            'ja:w1:meaning': { reps: 5, last_review: '2026-12-03T10:00:00.000Z', state: 2 },
            'ja:wRemote:meaning': { reps: 1, last_review: '2026-12-03T11:00:00.000Z', state: 1 },
            'ja:tie:meaning': { reps: 4, last_review: '2026-12-02T12:00:00.000Z', state: 2 }
        },
        fsrsReviewLogs: [
            { cardId: 'ja:w1:meaning', review: '2026-12-01T10:00:00.000Z', rating: 3 },
            { cardId: 'ja:wRemote:meaning', review: '2026-12-03T11:00:00.000Z', rating: 3 }
        ],
        wrongBook: {
            wShared: {
                wordId: 'wShared',
                totalWrong: 2,
                totalCorrect: 3, // +2 from base
                correctStreak: 3,
                status: 'resolved',
                lastWrongAt: '2026-12-01T09:00:00.000Z',
                lastCorrectAt: '2026-12-03T12:00:00.000Z',
                dimensions: { meaning: 2 },
                sourceCounts: { study: 2 },
                recentAnswers: [
                    { at: '2026-12-03T12:00:00.000Z', correct: true, dimension: 'meaning' },
                    { at: '2026-12-01T10:00:00.000Z', correct: true, dimension: 'meaning' }
                ]
            },
            wRemote: {
                wordId: 'wRemote',
                totalWrong: 1,
                totalCorrect: 0,
                correctStreak: 0,
                status: 'new',
                lastWrongAt: '2026-12-03T09:00:00.000Z',
                dimensions: { reading: 1 },
                sourceCounts: { quiz: 1 },
                recentAnswers: [
                    { at: '2026-12-03T09:00:00.000Z', correct: false, dimension: 'reading' }
                ]
            }
        }
    };

    const merged = ZhongriSync.mergeSyncData(local, remote, {
        base,
        localUpdatedAt: 2000,
        remoteUpdatedAt: 3000
    });

    // 3-way stars: w1 removed by local, w3 added by local, w4 added by remote
    assert.deepEqual(merged.stars.slice().sort(), ['w2', 'w3', 'w4']);

    // 3-way folders & folderLangs: OldFolder deleted by local, LocalFolder & RemoteFolder kept
    assert.ok(merged.folders.includes('LocalFolder'));
    assert.ok(merged.folders.includes('RemoteFolder'));
    assert.ok(!merged.folders.includes('OldFolder'));
    assert.equal(merged.folderLangs.LocalFolder, 'ja');
    assert.equal(merged.folderLangs.RemoteFolder, 'en');
    assert.equal(merged.folderLangs.OldFolder, undefined);

    // records union without duplicates
    assert.deepEqual(
        merged.records.map(r => r.date).sort(),
        ['2026/12/01', '2026/12/02', '2026/12/03']
    );

    // mtGroupClears & mtWordClears ORing
    assert.deepEqual(merged.mtGroupClears, { g1: true, gLocal: true, gRemote: true });
    assert.deepEqual(merged.mtWordClears['builtin-1'], { kanji: true, kana: true, meaning: true });

    // fsrsCards: distinct kept, newer last_review wins, tie -> higher reps
    assert.equal(merged.fsrsCards['ja:w1:meaning'].reps, 5);
    assert.ok(merged.fsrsCards['ja:wLocal:meaning']);
    assert.ok(merged.fsrsCards['ja:wRemote:meaning']);
    assert.equal(merged.fsrsCards['ja:tie:meaning'].reps, 4);

    // fsrsReviewLogs: deduplicated & chronological
    assert.equal(merged.fsrsReviewLogs.length, 3);
    assert.deepEqual(
        merged.fsrsReviewLogs.map(l => l.cardId),
        ['ja:w1:meaning', 'ja:wLocal:meaning', 'ja:wRemote:meaning']
    );

    // wordOverrides & userWords
    assert.equal(merged.wordOverrides['builtin-1'].meaning, 'remote-newer-edit');
    assert.equal(merged.wordOverrides['builtin-2'].meaning, 'only-local');
    assert.equal(merged.wordOverrides['builtin-3'].meaning, 'only-remote');
    const sharedWord = merged.userWords.find(w => w._id === 'u-shared');
    assert.equal(sharedWord.meaning, 'local-newer');
    assert.ok(merged.userWords.some(w => w._id === 'u-local'));
    assert.ok(merged.userWords.some(w => w._id === 'u-remote'));

    // wrongBook with base (additive delta without double counting)
    assert.ok(merged.wrongBook.wLocal);
    assert.ok(merged.wrongBook.wRemote);
    assert.equal(merged.wrongBook.wShared.totalWrong, 3); // base 2 + local(+1) + remote(+0)
    assert.equal(merged.wrongBook.wShared.totalCorrect, 3); // base 1 + local(+0) + remote(+2)
    assert.equal(merged.wrongBook.wShared.status, 'resolved'); // remote more recently active (12-03 > 12-02)
    assert.equal(merged.wrongBook.wShared.correctStreak, 3);
    assert.equal(merged.wrongBook.wShared.recentAnswers.length, 3);
    assert.equal(merged.wrongBook.wShared.recentAnswers[0].at, '2026-12-03T12:00:00.000Z');

    // wrongBook without base (uses max instead of double counting)
    const mergedNoBase = ZhongriSync.mergeSyncData(local, remote, {
        localUpdatedAt: 2000,
        remoteUpdatedAt: 3000
    });
    assert.equal(mergedNoBase.wrongBook.wShared.totalWrong, 3);
    assert.equal(mergedNoBase.wrongBook.wShared.totalCorrect, 3);

    // fsrsReviewLogs capped at 500
    const manyLocalLogs = Array.from({ length: 350 }, (_, i) => ({
        cardId: `cL-${i}`,
        review: new Date(1700000000000 + i * 1000).toISOString(),
        rating: 3
    }));
    const manyRemoteLogs = Array.from({ length: 350 }, (_, i) => ({
        cardId: `cR-${i}`,
        review: new Date(1700000500000 + i * 1000).toISOString(),
        rating: 3
    }));
    const capped = ZhongriSync.mergeSyncData(
        { ...local, fsrsReviewLogs: manyLocalLogs },
        { ...remote, fsrsReviewLogs: manyRemoteLogs },
        { base }
    );
    assert.equal(capped.fsrsReviewLogs.length, 500);
});

test('F-01: End-to-end two-device offline divergence via real SyncRoom DO merges both sides', async () => {
    const workerImport = await import('../sync-worker/src/index.js');
    const workerDefault = workerImport.default;
    const env = makeWorkerEnv(workerImport);
    const workerFetch = makeWorkerFetch(workerDefault, env);

    const storageA = createMockStorage();
    const storageB = createMockStorage();
    const { model: modelA } = createFakeModel({ stars: ['base-star'] });
    const { model: modelB } = createFakeModel({ stars: ['base-star'] });
    const viewA = createFakeView();
    const viewB = createFakeView();

    let clock = 1000;
    const clientA = ZhongriSync.createSyncClient({
        storage: storageA,
        fetch: workerFetch,
        model: modelA,
        view: viewA,
        now: () => clock
    });
    const clientB = ZhongriSync.createSyncClient({
        storage: storageB,
        fetch: workerFetch,
        model: modelB,
        view: viewB,
        now: () => clock
    });

    clientA.saveConfig({ enabled: true, code: VALID_CODE, endpoint: 'https://sync.example' });
    clientB.saveConfig({ enabled: true, code: VALID_CODE, endpoint: 'https://sync.example' });

    // t0: A uploads base, B syncs to base
    const initA = await clientA.syncNow();
    assert.equal(initA.ok, true);
    const initB = await clientB.syncNow();
    assert.equal(initB.ok, true);

    // t1 = 2000: Device A goes offline and edits locally
    clock = 2000;
    modelA.stars.push('star-a');
    modelA.fsrsCards['ja:wA:meaning'] = { reps: 1, last_review: '2026-12-10T02:00:00.000Z', state: 1 };
    modelA.wrongBook.wA = {
        wordId: 'wA',
        totalWrong: 1,
        totalCorrect: 0,
        correctStreak: 0,
        status: 'new',
        lastWrongAt: '2026-12-10T02:00:00.000Z',
        dimensions: { meaning: 1 },
        sourceCounts: { study: 1 },
        recentAnswers: [{ at: '2026-12-10T02:00:00.000Z', correct: false, dimension: 'meaning' }]
    };
    clientA.markLocalDirty();

    // t2 = 5000: Device B stays online, edits locally, and syncs to worker
    clock = 5000;
    modelB.stars.push('star-b');
    modelB.fsrsCards['ja:wB:meaning'] = { reps: 1, last_review: '2026-12-10T05:00:00.000Z', state: 1 };
    modelB.wrongBook.wB = {
        wordId: 'wB',
        totalWrong: 1,
        totalCorrect: 0,
        correctStreak: 0,
        status: 'new',
        lastWrongAt: '2026-12-10T05:00:00.000Z',
        dimensions: { meaning: 1 },
        sourceCounts: { study: 1 },
        recentAnswers: [{ at: '2026-12-10T05:00:00.000Z', correct: false, dimension: 'meaning' }]
    };
    clientB.markLocalDirty();
    const syncB = await clientB.syncNow();
    assert.equal(syncB.ok, true);

    // t3 = 9000: Device A comes online and syncs -> MUST merge, NOT overwrite B
    clock = 9000;
    const syncA = await clientA.syncNow();
    assert.equal(syncA.ok, true);
    assert.equal(syncA.direction, 'merge');

    // Device A model must have both A and B data
    assert.ok(modelA.stars.includes('base-star'));
    assert.ok(modelA.stars.includes('star-a'));
    assert.ok(modelA.stars.includes('star-b'));
    assert.ok(modelA.fsrsCards['ja:wA:meaning']);
    assert.ok(modelA.fsrsCards['ja:wB:meaning']);
    assert.ok(modelA.wrongBook.wA);
    assert.ok(modelA.wrongBook.wB);

    // Cloud worker state must also have both A and B data
    const getRes = await workerFetch('https://sync.example/v1/state', {
        method: 'GET',
        headers: { Authorization: `Bearer ${VALID_CODE}` }
    });
    assert.equal(getRes.status, 200);
    const cloudBody = await getRes.json();
    assert.ok(cloudBody.data.stars.includes('star-a'));
    assert.ok(cloudBody.data.stars.includes('star-b'));
    assert.ok(cloudBody.data.fsrsCards['ja:wA:meaning']);
    assert.ok(cloudBody.data.fsrsCards['ja:wB:meaning']);
    assert.ok(cloudBody.data.wrongBook.wA);
    assert.ok(cloudBody.data.wrongBook.wB);
});

test('F-01: Worker optimistic lock (X-Sync-Version & baseVersion) rejects stale PUT with 409', async () => {
    const workerImport = await import('../sync-worker/src/index.js');
    const workerDefault = workerImport.default;
    const env = makeWorkerEnv(workerImport);
    const workerFetch = makeWorkerFetch(workerDefault, env);

    const payload1 = {
        updatedAt: 1000,
        deviceId: 'dev-1',
        data: {
            userWords: [],
            wordOverrides: {},
            folders: ['默认词库'],
            folderLangs: { 默认词库: 'ja' },
            stars: ['v1'],
            records: [],
            mtGroupClears: {},
            mtWordClears: {},
            fsrsCards: {},
            fsrsReviewLogs: [],
            wrongBook: {}
        }
    };

    const put1 = await workerFetch('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${VALID_CODE}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload1)
    });
    assert.equal(put1.status, 200);
    const v1 = put1.headers.get('X-Sync-Version');
    assert.ok(v1, 'PUT response must include X-Sync-Version header');

    const get1 = await workerFetch('https://sync.example/v1/state', {
        method: 'GET',
        headers: { Authorization: `Bearer ${VALID_CODE}` }
    });
    assert.equal(get1.status, 200);
    assert.equal(get1.headers.get('X-Sync-Version'), v1, 'GET response must include matching X-Sync-Version header');

    // Device 2 writes with current baseVersion -> succeeds and bumps version
    const put2 = await workerFetch('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${VALID_CODE}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...payload1,
            updatedAt: 2000,
            deviceId: 'dev-2',
            baseVersion: Number(v1),
            data: { ...payload1.data, stars: ['v2'] }
        })
    });
    assert.equal(put2.status, 200);
    const v2 = put2.headers.get('X-Sync-Version');
    assert.notEqual(v2, v1);

    // Device 1 writes with stale baseVersion=v1 even though updatedAt=9999 is newer -> 409 stale
    const stalePut = await workerFetch('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${VALID_CODE}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...payload1,
            updatedAt: 9999,
            deviceId: 'dev-1',
            baseVersion: Number(v1),
            data: { ...payload1.data, stars: ['stale-overwrite'] }
        })
    });
    assert.equal(stalePut.status, 409);
    const staleBody = await stalePut.json();
    assert.equal(staleBody.error, 'stale');
    assert.deepEqual(staleBody.data.stars, ['v2']);
    assert.equal(staleBody.updatedAt, 2000);
    assert.equal(staleBody.deviceId, 'dev-2');

    // Verify stored state was not overwritten
    const get2 = await workerFetch('https://sync.example/v1/state', {
        method: 'GET',
        headers: { Authorization: `Bearer ${VALID_CODE}` }
    });
    const stored = await get2.json();
    assert.deepEqual(stored.data.stars, ['v2']);
});

// ---------------------------------------------------------------------------
// F-05: wrongBook sync integration + legacy 10-field backward compatibility
// ---------------------------------------------------------------------------

test('F-05: SYNC_FIELDS includes wrongBook and validateRemoteData preserves legacy 10-field compatibility', () => {
    assert.ok(ZhongriSync.SYNC_FIELDS.includes('wrongBook'), 'SYNC_FIELDS must include wrongBook');

    const legacy10Field = {
        userWords: [],
        wordOverrides: {},
        folders: ['默认词库'],
        folderLangs: { 默认词库: 'ja' },
        stars: ['w1'],
        records: [],
        mtGroupClears: {},
        mtWordClears: {},
        fsrsCards: {},
        fsrsReviewLogs: []
    };
    const okLegacy = ZhongriSync.validateRemoteData(legacy10Field);
    assert.equal(okLegacy.ok, true, 'Legacy 10-field remote payload without wrongBook must remain valid');

    const badArrayWrongBook = ZhongriSync.validateRemoteData({ ...legacy10Field, wrongBook: [] });
    assert.equal(badArrayWrongBook.ok, false, 'Non-object wrongBook (array) must be rejected');

    const badStringWrongBook = ZhongriSync.validateRemoteData({ ...legacy10Field, wrongBook: 'invalid' });
    assert.equal(badStringWrongBook.ok, false, 'Non-object wrongBook (string) must be rejected');
});

test('F-05: Real app.js + wrongbook-trash.js + sync-client.js syncs wrongBook and restores on fresh device', async () => {
    const storage = createStorage();
    let uploadedPayload = null;
    const runtime = loadAppSyncFirst(storage, {
        debounceCapMs: 20,
        fetch: async (_url, init = {}) => {
            if ((init.method || 'GET') === 'GET') {
                return createJsonResponse(404, { error: 'empty' });
            }
            uploadedPayload = JSON.parse(init.body);
            return createJsonResponse(200, { ok: true, updatedAt: uploadedPayload.updatedAt }, { 'X-Sync-Version': '1' });
        }
    });
    try {
        const { Model, ZhongriSync: appSync } = runtime;
        await Model.init();
        appSync.saveConfig({ enabled: true, code: VALID_CODE });

        const beforeCfg = appSync.getConfig();
        const builtIn = Model.db.find(w => w.lang === 'ja');
        Model.recordStudyResult({
            word: builtIn,
            dimension: 'meaning',
            correct: false,
            userAnswer: '错误答案',
            correctAnswer: builtIn.meaning,
            source: 'study'
        });
        await new Promise(r => setTimeout(r, 10));

        const afterCfg = appSync.getConfig();
        assert.ok(afterCfg.localUpdatedAt > (beforeCfg.localUpdatedAt || 0), 'recordStudyResult must advance localUpdatedAt');

        const uploadRes = await appSync.syncNow();
        assert.equal(uploadRes.ok, true);
        assert.ok(uploadedPayload?.data?.wrongBook?.[builtIn._id], 'Uploaded payload must include wrongBook entry');

        // Fresh device downloads wrongBook
        const freshStorage = createStorage();
        const fresh = loadAppSyncFirst(freshStorage, {
            fetch: async () => createJsonResponse(200, uploadedPayload, { 'X-Sync-Version': '1' })
        });
        try {
            await fresh.Model.init();
            fresh.ZhongriSync.saveConfig({ enabled: true, code: VALID_CODE });
            const downloadRes = await fresh.ZhongriSync.syncNow();
            assert.equal(downloadRes.ok, true);
            assert.ok(fresh.Model.wrongBook[builtIn._id], 'Fresh device Model.wrongBook must be restored');
            assert.equal(fresh.Model.wrongBook[builtIn._id].totalWrong, 1);

            // Survives restart
            const restarted = loadApp(freshStorage, REPO_ROOT).Model;
            await restarted.init();
            assert.ok(restarted.wrongBook[builtIn._id], 'wrongBook must survive app restart');
            assert.equal(restarted.wrongBook[builtIn._id].totalWrong, 1);
        } finally {
            fresh.cleanup();
        }
    } finally {
        runtime.cleanup();
    }
});

// ---------------------------------------------------------------------------
// F-02: fullResetApp() disconnects cloud sync & clears credentials
// ---------------------------------------------------------------------------

test('F-02: fullResetApp clears sync credentials/backup/filter and reload does not overwrite cloud', async () => {
    const storage = createStorage();
    let cloudState = null;
    const putCallsAfterReset = [];
    let isResetDone = false;

    const mockFetch = async (_url, init = {}) => {
        const method = init.method || 'GET';
        if (method === 'GET') {
            if (!cloudState) return createJsonResponse(404, { error: 'empty' });
            return createJsonResponse(200, cloudState, { 'X-Sync-Version': '1' });
        }
        if (isResetDone) {
            putCallsAfterReset.push(JSON.parse(init.body));
        }
        cloudState = JSON.parse(init.body);
        return createJsonResponse(200, { ok: true, updatedAt: cloudState.updatedAt }, { 'X-Sync-Version': '1' });
    };

    const runtime = loadAppSyncFirst(storage, {
        debounceCapMs: 20,
        fetch: mockFetch
    });

    try {
        const { Model, Controller, ZhongriSync: appSync } = runtime;
        await Model.init();
        const targetWord = Model.db.find(w => w.lang === 'ja');
        Model.stars.push(targetWord._id);
        Model.records.push({ type: 'daily_punch', date: '2026/12/15' });
        storage.local.set('lastWordSetFilter', 'n5');
        await Model.saveAllUserData();

        appSync.saveConfig({ enabled: true, code: VALID_CODE });
        const up = await appSync.syncNow();
        assert.equal(up.ok, true);
        assert.ok(cloudState, 'Cloud state must exist before fullResetApp');
        assert.ok(storage.local.get('zhongriSyncConfig_v1'));

        await Controller.fullResetApp();
        isResetDone = true;

        assert.equal(storage.local.get('zhongriSyncConfig_v1') ?? null, null, 'zhongriSyncConfig_v1 must be cleared');
        assert.equal(storage.local.get('zhongriSyncLocalBackup_v1') ?? null, null, 'zhongriSyncLocalBackup_v1 must be cleared');
        assert.equal(storage.local.get('lastWordSetFilter') ?? null, null, 'lastWordSetFilter must be cleared');

        // Simulate reload with same storage and cloud server
        const reloaded = loadAppSyncFirst(storage, { fetch: mockFetch });
        try {
            await reloaded.Model.init();
            const startupRes = await reloaded.ZhongriSync.syncNow({ reason: 'startup' });
            assert.equal(startupRes.skipped, true);
            assert.equal(startupRes.reason, 'disabled');
            assert.equal(putCallsAfterReset.length, 0, 'Reload after fullResetApp must NOT PUT to cloud');
            assert.ok(cloudState.data.stars.includes(targetWord._id), 'Cloud data must remain intact');
        } finally {
            reloaded.cleanup();
        }
    } finally {
        runtime.cleanup();
    }
});

// ---------------------------------------------------------------------------
// F-10: Dual-license LICENSE & root AGENTS.md
// ---------------------------------------------------------------------------

test('F-10: Root LICENSE and AGENTS.md exist with required dual-license and harness sections', () => {
    const licensePath = path.join(REPO_ROOT, 'LICENSE');
    assert.equal(fs.existsSync(licensePath), true, 'Root LICENSE file must exist');
    const licenseText = fs.readFileSync(licensePath, 'utf8');
    assert.match(licenseText, /MIT License/, 'LICENSE must specify MIT License for source code');
    assert.match(licenseText, /CC BY-SA 4\.0/, 'LICENSE must specify CC BY-SA 4.0 for built-in wordbank data');
    assert.match(licenseText, /THIRD_PARTY_WORD_BANKS\.md/, 'LICENSE must reference THIRD_PARTY_WORD_BANKS.md');

    const agentsPath = path.join(REPO_ROOT, 'AGENTS.md');
    assert.equal(fs.existsSync(agentsPath), true, 'Root AGENTS.md file must exist');
    const agentsText = fs.readFileSync(agentsPath, 'utf8');
    for (const heading of ['## Project', '## Commands', '## Ownership', '## Done means', '## Never']) {
        assert.ok(agentsText.includes(heading), `AGENTS.md must include section "${heading}"`);
    }
});

// ---------------------------------------------------------------------------
// Revise regressions: merge PUT commit atomicity, 409 retry idempotency, epoch guard
// ---------------------------------------------------------------------------

test('Revise-1: Failed merge PUT does not advance lastSyncedHash or mutate local Model; subsequent sync merges cleanly', async () => {
    const storage = createMockStorage();
    const { model } = createFakeModel({ stars: ['base'] });
    const view = createFakeView();
    let clock = 1000;
    let putShouldFail = false;
    let serverState = null;
    let serverVersion = 0;

    const client = ZhongriSync.createSyncClient({
        localStorage: storage,
        model,
        view,
        now: () => clock,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            if (method === 'GET') {
                if (!serverState) return createJsonResponse(404, { error: 'empty' });
                return createJsonResponse(200, serverState, { 'X-Sync-Version': String(serverVersion) });
            }
            if (putShouldFail) {
                return createJsonResponse(500, { error: 'internal_error' });
            }
            const body = JSON.parse(init.body);
            serverVersion += 1;
            serverState = { data: body.data, updatedAt: body.updatedAt, deviceId: body.deviceId };
            return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt }, { 'X-Sync-Version': String(serverVersion) });
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE, endpoint: 'https://sync.example' });
    const first = await client.syncNow();
    assert.equal(first.ok, true);
    const baseHash = client.getConfig().lastSyncedHash;
    assert.ok(baseHash);

    // Local offline edit at t=2000; another device updates cloud at t=5000
    clock = 2000;
    model.stars.push('local-offline');
    client.markLocalDirty();

    serverVersion = 2;
    serverState = {
        data: { ...ZhongriSync.collectLocalData(createFakeModel({ stars: ['base', 'remote-b'] }).model) },
        updatedAt: 5000,
        deviceId: 'dev-b'
    };

    // Merge PUT fails with 500 at t=9000
    clock = 9000;
    putShouldFail = true;
    const failedMerge = await client.syncNow();
    assert.equal(failedMerge.ok, false);
    assert.equal(client.getConfig().lastSyncedHash, baseHash, 'Failed merge PUT must NOT advance lastSyncedHash');
    assert.deepEqual(model.stars, ['base', 'local-offline'], 'Failed merge PUT must leave local Model untouched');

    // Another device updates cloud again at t=9500; now server recovers and Device A retries at t=10000
    serverVersion = 3;
    serverState = {
        data: { ...ZhongriSync.collectLocalData(createFakeModel({ stars: ['base', 'remote-b', 'remote-c'] }).model) },
        updatedAt: 9500,
        deviceId: 'dev-c'
    };
    putShouldFail = false;
    clock = 10000;
    const retry = await client.syncNow();
    assert.equal(retry.ok, true);
    assert.equal(retry.direction, 'merge');
    assert.ok(model.stars.includes('local-offline'), 'Local offline edit must survive failed merge PUT and be merged on retry');
    assert.ok(model.stars.includes('remote-b'));
    assert.ok(model.stars.includes('remote-c'));
    assert.ok(serverState.data.stars.includes('local-offline'), 'Cloud must receive local offline edit on retry');
    assert.ok(serverState.data.stars.includes('remote-c'));
});

test('Revise-2: Merge PUT 409 CAS retry does not double-count wrongBook, resurrect v1 deletions, or clobber local backup', async () => {
    const storage = createMockStorage();
    const baseWrong = {
        wShared: {
            wordId: 'wShared',
            totalWrong: 2,
            totalCorrect: 0,
            correctStreak: 0,
            status: 'new',
            lastWrongAt: '2026-12-01T08:00:00.000Z',
            dimensions: { meaning: 2 },
            sourceCounts: { study: 2 },
            recentAnswers: [{ at: '2026-12-01T08:00:00.000Z', correct: false, dimension: 'meaning' }]
        }
    };
    const { model } = createFakeModel({ stars: ['base'], wrongBook: structuredClone(baseWrong) });
    const view = createFakeView();
    let clock = 1000;
    let serverState = null;
    let serverVersion = 0;
    let mergePutAttempts = 0;

    const v2RemoteData = ZhongriSync.collectLocalData(createFakeModel({
        stars: ['base', 'temp-v2'],
        wrongBook: {
            wShared: {
                ...structuredClone(baseWrong.wShared),
                totalWrong: 4, // +2 from base
                lastWrongAt: '2026-12-02T08:00:00.000Z',
                dimensions: { meaning: 4 },
                sourceCounts: { study: 4 }
            }
        }
    }).model);

    const v3RemoteData = ZhongriSync.collectLocalData(createFakeModel({
        // v3 deleted temp-v2 and added final-v3, plus 1 more wrong (+3 total from base)
        stars: ['base', 'final-v3'],
        wrongBook: {
            wShared: {
                ...structuredClone(baseWrong.wShared),
                totalWrong: 5, // +3 from base (includes v2's +2)
                lastWrongAt: '2026-12-03T08:00:00.000Z',
                dimensions: { meaning: 5 },
                sourceCounts: { study: 5 }
            }
        }
    }).model);

    const client = ZhongriSync.createSyncClient({
        localStorage: storage,
        model,
        view,
        now: () => clock,
        fetch: async (_url, init = {}) => {
            const method = init.method || 'GET';
            if (method === 'GET') {
                if (!serverState) return createJsonResponse(404, { error: 'empty' });
                return createJsonResponse(200, serverState, { 'X-Sync-Version': String(serverVersion) });
            }
            const body = JSON.parse(init.body);
            if (serverVersion === 0) {
                serverVersion = 1;
                serverState = { data: body.data, updatedAt: body.updatedAt, deviceId: body.deviceId };
                return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt }, { 'X-Sync-Version': '1' });
            }
            mergePutAttempts += 1;
            if (mergePutAttempts === 1) {
                // Simulate concurrent v2 -> v3 transition right before merge PUT arrives
                serverVersion = 3;
                serverState = { data: v3RemoteData, updatedAt: 6000, deviceId: 'dev-c' };
                return createJsonResponse(409, { error: 'stale', ...serverState }, { 'X-Sync-Version': '3' });
            }
            assert.equal(body.baseVersion, 3, 'Retry PUT must send updated baseVersion=3');
            serverVersion = 4;
            serverState = { data: body.data, updatedAt: body.updatedAt, deviceId: body.deviceId };
            return createJsonResponse(200, { ok: true, updatedAt: body.updatedAt }, { 'X-Sync-Version': '4' });
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE, endpoint: 'https://sync.example' });
    assert.equal((await client.syncNow()).ok, true);

    // Local offline edit: +1 wrong on wShared (2 -> 3), +1 star
    clock = 2000;
    model.stars.push('local-star');
    model.wrongBook.wShared.totalWrong = 3;
    model.wrongBook.wShared.dimensions.meaning = 3;
    model.wrongBook.wShared.sourceCounts.study = 3;
    model.wrongBook.wShared.lastWrongAt = '2026-12-01T12:00:00.000Z';
    client.markLocalDirty();

    // Cloud currently serves v2 on GET, then races to v3 on PUT (409)
    serverVersion = 2;
    serverState = { data: v2RemoteData, updatedAt: 5000, deviceId: 'dev-b' };

    clock = 9000;
    const res = await client.syncNow();
    assert.equal(res.ok, true);
    assert.equal(res.direction, 'merge');
    assert.equal(mergePutAttempts, 2);

    // No double-counting of v2's +2 delta: base(2) + local(+1) + v3(+3) = 6 (NOT 8)
    assert.equal(model.wrongBook.wShared.totalWrong, 6, 'wrongBook totalWrong must not double-count v2 delta on 409 retry');
    assert.equal(model.wrongBook.wShared.dimensions.meaning, 6);
    assert.equal(serverState.data.wrongBook.wShared.totalWrong, 6);

    // No resurrection of temp-v2 which v3 deleted
    assert.ok(model.stars.includes('local-star'));
    assert.ok(model.stars.includes('final-v3'));
    assert.equal(model.stars.includes('temp-v2'), false, 'temp-v2 deleted in v3 must not be resurrected');

    // Pre-sync backup preserves original local stars without intermediate temp-v2
    const backup = JSON.parse(storage.getItem(ZhongriSync.LOCAL_BACKUP_KEY));
    assert.deepEqual(backup.data.stars, ['base', 'local-star'], 'Pre-sync backup must preserve clean pre-sync local state');
});

test('Revise-3: disconnectAndClear aborts in-flight syncNow without writing stale config, base snapshot, or remote data', async () => {
    const storage = createMockStorage();
    const { model } = createFakeModel({ stars: ['local-only'] });
    let releaseGet;
    const remoteData = ZhongriSync.collectLocalData(createFakeModel({ stars: ['remote-star'] }).model);

    const client = ZhongriSync.createSyncClient({
        localStorage: storage,
        model,
        now: () => 5000,
        fetch: async () => {
            await new Promise(resolve => { releaseGet = resolve; });
            return createJsonResponse(200, { data: remoteData, updatedAt: 9000, deviceId: 'dev-r' }, { 'X-Sync-Version': '2' });
        }
    });

    client.saveConfig({ enabled: true, code: VALID_CODE, endpoint: 'https://sync.example' });
    const inFlight = client.syncNow();
    await Promise.resolve();

    client.disconnectAndClear();
    releaseGet();
    const res = await inFlight;

    assert.equal(res.ok, false);
    assert.equal(res.reason, 'disconnected');
    assert.equal(storage.getItem(ZhongriSync.CONFIG_STORAGE_KEY), null);
    assert.equal(storage.getItem(ZhongriSync.BASE_SNAPSHOT_KEY), null);
    assert.deepEqual(model.stars, ['local-only']);
});
