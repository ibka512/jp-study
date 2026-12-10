'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { createStorage, loadApp } = require('./helpers/app-runtime');
const SettingsStore = require('../settings-store.js');

const ROOT = path.resolve(__dirname, '..');

function makeQuotaError() {
    const err = new Error('QuotaExceededError: storage quota exceeded');
    err.name = 'QuotaExceededError';
    return err;
}

test('P0-1: writeStorageValue 在 localStorage 写入失败时 warn 并抛出 STORAGE_WRITE_FAILED', async () => {
    const storage = createStorage();
    const { Model, context } = loadApp(storage);
    Model.idbAvailable = false;
    context.localStorage.setItem = () => {
        throw makeQuotaError();
    };

    await assert.rejects(
        () => Model.writeStorageValue('studyRecords', [{ a: 1 }]),
        error => error && error.code === 'STORAGE_WRITE_FAILED'
    );
});

test('P0-1: idbAvailable=false 时 createMigrationSnapshot 只存用户差量、不含 db，restoreMigrationSnapshot 可正常恢复', async () => {
    const storage = createStorage();
    const { Model } = loadApp(storage);
    await Model.init();
    Model.userWords.push({
        _id: 'user-delta-1',
        word: 'テスト',
        kana: 'てすと',
        meaning: '测试',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    });
    Model.idbAvailable = false;

    const snapshot = await Model.createMigrationSnapshot(1);
    assert.equal('db' in snapshot, false, 'IDB 不可用时快照不应包含全量 db');
    for (const key of [
        'userWords',
        'wordOverrides',
        'folders',
        'folderLangs',
        'stars',
        'records',
        'mtGroupClears',
        'mtWordClears',
        'fsrsCards',
        'fsrsReviewLogs'
    ]) {
        assert.ok(key in snapshot, `快照应包含用户差量字段 ${key}`);
    }

    const savedPending = JSON.parse(
        storage.local.get('zhongriPendingStorage_v1:migrationSafetySnapshot_v1')
    );
    assert.equal('db' in savedPending, false);

    // 清空内存 db 后用无 db 的差量快照恢复
    Model.db = [];
    Model.userWords = [];
    await Model.restoreMigrationSnapshot(savedPending);
    assert.ok(Model.db.length > 0, '恢复后应重建组合词库');
    assert.equal(Model.getWordById('user-delta-1')?.word, 'テスト');
});

test('P0-1: IDB 不可用且 localStorage 满配额时，Model.init 不抛错、不写 dataSchemaVersion、弹轻提示并继续启动', async () => {
    const storage = createStorage();
    storage.failReads = true;
    storage.failWrites = true;
    const { Model, context } = loadApp(storage);
    const toasts = [];
    context.showToast = msg => toasts.push(String(msg));
    context.localStorage.setItem = (key, value) => {
        throw makeQuotaError();
    };

    await Model.init();
    assert.ok(Model.db.length > 0, '词库仍应在内存中可用');
    assert.equal(storage.local.get('dataSchemaVersion'), undefined);
    assert.ok(toasts.length >= 1 && toasts[0].length > 0, '应给出用户可见的轻提示');
});

test('P0-1: IDB 不可用但 localStorage 可写时，迁移完成后写入 dataSchemaVersion 且快照不含 db', async () => {
    const storage = createStorage();
    storage.failReads = true;
    storage.failWrites = true;
    const { Model } = loadApp(storage);

    await Model.init();
    assert.equal(storage.local.get('dataSchemaVersion'), '8');
    const savedPending = JSON.parse(
        storage.local.get('zhongriPendingStorage_v1:migrationSafetySnapshot_v1')
    );
    assert.equal('db' in savedPending, false);
});

test('P0-1: settings-store 在 localStorage.setItem 抛错时不抛出且返回安全值', () => {
    const throwingStore = {
        getItem: () => null,
        setItem: () => {
            throw makeQuotaError();
        },
        removeItem: () => {
            throw makeQuotaError();
        }
    };

    assert.equal(SettingsStore.set('theme', 'dark', throwingStore), false);
    assert.equal(SettingsStore.set('theme', null, throwingStore), false);
    assert.equal(SettingsStore.applyBackupPreferences({ theme: 'dark', langMode: 'en' }, throwingStore), 0);
});

test('P0-1: native-app.js 在 localStorage.setItem 抛错时保存设置不抛未捕获异常', async () => {
    const elements = new Map();
    const getOrCreateEl = id => {
        if (!elements.has(id)) {
            const listeners = {};
            elements.set(id, {
                id,
                value: '20:00',
                checked: false,
                disabled: false,
                dataset: {},
                textContent: '',
                classList: { add() {}, remove() {}, contains: () => false },
                querySelectorAll: () => [],
                addEventListener(type, fn) {
                    listeners[type] = fn;
                },
                listeners
            });
        }
        return elements.get(id);
    };

    let domReady;
    const context = vm.createContext({
        console,
        navigator: {},
        showToast: () => {},
        setTimeout,
        clearTimeout,
        localStorage: {
            getItem: () => null,
            setItem: () => {
                throw makeQuotaError();
            }
        },
        document: {
            readyState: 'loading',
            getElementById: getOrCreateEl,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener(type, fn) {
                if (type === 'DOMContentLoaded') domReady = fn;
            }
        },
        addEventListener() {},
        ZhongriNotificationPlanner: require('../notification-planner.js'),
        ZhongriReminderData: { getSnapshot: () => ({ cards: [], studyDates: [] }) },
        ZhongriAppReady: Promise.resolve(),
        Capacitor: {
            isNativePlatform: () => true,
            getPlatform: () => 'android',
            Plugins: {
                LocalNotifications: {
                    checkPermissions: async () => {
                        throw new Error('permission bridge error');
                    },
                    createChannel: async () => {},
                    registerActionTypes: async () => {},
                    addListener: async () => {},
                    cancel: async () => {},
                    schedule: async () => {}
                },
                App: { addListener: async () => {} }
            }
        }
    });
    context.window = context;

    vm.runInContext(fs.readFileSync(path.join(ROOT, 'native-app.js'), 'utf8'), context);
    context.document.readyState = 'complete';
    await domReady();

    const enabledEl = getOrCreateEl('setting-study-reminder-enabled');
    enabledEl.checked = true;
    await assert.doesNotReject(() => enabledEl.listeners.change());
    assert.equal(getOrCreateEl('study-reminder-status').textContent, '设置失败，请稍后重试');
});

test('P0-1: root-review.js 在 localStorage.setItem 抛错时不阻断加载和保存决策', async () => {
    const elements = new Map();
    const getOrCreateEl = id => {
        if (!elements.has(id)) {
            const listeners = {};
            elements.set(id, {
                id,
                value: '',
                hidden: false,
                disabled: false,
                textContent: '',
                innerHTML: '',
                style: {},
                dataset: {},
                classList: {
                    add() {},
                    remove() {},
                    toggle() {},
                    contains: () => false
                },
                setAttribute() {},
                removeAttribute() {},
                focus() {},
                addEventListener(type, fn) {
                    listeners[type] = fn;
                },
                listeners
            });
        }
        return elements.get(id);
    };

    let domReady;
    const context = vm.createContext({
        console,
        navigator: {},
        showToast: () => {},
        setTimeout,
        clearTimeout,
        Event: class {
            constructor(type) {
                this.type = type;
            }
        },
        localStorage: {
            getItem: () => null,
            setItem: () => {
                throw makeQuotaError();
            }
        },
        fetch: async () => ({
            ok: true,
            json: async () => ({
                level: 'EN',
                generated_at: '2026-12-10',
                suggestions: [
                    {
                        id: 'r-1',
                        word: 'preview',
                        meaning: '预览',
                        roots: 'pre(前)-view(看)',
                        publishedReview: 'human'
                    }
                ]
            })
        }),
        document: {
            readyState: 'loading',
            activeElement: null,
            body: { classList: { add() {}, remove() {} } },
            getElementById: getOrCreateEl,
            querySelector: () => null,
            addEventListener(type, fn) {
                if (type === 'DOMContentLoaded') domReady = fn;
            }
        }
    });
    context.window = context;

    vm.runInContext(fs.readFileSync(path.join(ROOT, 'root-review.js'), 'utf8'), context);
    context.document.readyState = 'complete';
    domReady();

    getOrCreateEl('btn-open-root-review').listeners.click();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(getOrCreateEl('root-review-entry-total').textContent, 1);
    assert.doesNotThrow(() => {
        getOrCreateEl('root-review-accept').listeners.click();
    });
});
