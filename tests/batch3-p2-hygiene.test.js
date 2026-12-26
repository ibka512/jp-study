'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const SettingsStore = require('../settings-store.js');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const ROOT = path.resolve(__dirname, '..');

test('F-09: PREFERENCE_SCHEMA 收录全部剩余持久化偏好键并可正常备份恢复', () => {
    const schema = SettingsStore.PREFERENCE_SCHEMA;
    const expectedKeys = [
        'wrongBookEnabled',
        'roteDisplayMode',
        'lastWordSetFilter',
        'railCollapsed',
        'wordbank_level_ja',
        'wordbank_level_en',
        'wordbank_difficulty_ja',
        'wordbank_difficulty_en'
    ];
    const backupKeys = SettingsStore.getBackupKeys();

    for (const key of expectedKeys) {
        assert.ok(Object.prototype.hasOwnProperty.call(schema, key), `PREFERENCE_SCHEMA 应收录 ${key}`);
        assert.ok(backupKeys.includes(key), `BACKUP_KEYS 应包含 ${key}`);
    }

    const src = new Map();
    const mkStore = map => ({
        getItem: k => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: k => map.delete(k)
    });
    const srcStore = mkStore(src);
    SettingsStore.set('wrongBookEnabled', false, srcStore);
    SettingsStore.set('roteDisplayMode', 'kana', srcStore);
    SettingsStore.set('lastWordSetFilter', '["zsb"]', srcStore);
    SettingsStore.set('railCollapsed', true, srcStore);
    SettingsStore.set('wordbank_level_ja', 'N3', srcStore);
    SettingsStore.set('wordbank_difficulty_en', '4', srcStore);

    const backup = SettingsStore.collectBackupPreferences(srcStore);
    assert.equal(backup.wrongBookEnabled, 'false');
    assert.equal(backup.roteDisplayMode, 'kana');
    assert.equal(backup.lastWordSetFilter, '["zsb"]');
    assert.equal(backup.railCollapsed, 'true');
    assert.equal(backup.wordbank_level_ja, 'N3');
    assert.equal(backup.wordbank_difficulty_en, '4');

    const dst = new Map();
    const dstStore = mkStore(dst);
    const applied = SettingsStore.applyBackupPreferences(backup, dstStore);
    assert.equal(applied, 6);
    assert.equal(SettingsStore.getBool('wrongBookEnabled', dstStore), false);
    assert.equal(SettingsStore.get('roteDisplayMode', dstStore), 'kana');
    assert.equal(SettingsStore.get('lastWordSetFilter', dstStore), '["zsb"]');
    assert.equal(SettingsStore.getBool('railCollapsed', dstStore), true);
    assert.equal(SettingsStore.get('wordbank_level_ja', dstStore), 'N3');
    assert.equal(SettingsStore.get('wordbank_difficulty_en', dstStore), '4');
});

test('F-08: showConfirm 默认按纯文本安全渲染 title 与 msg，仅在显式 allowHTML: true 时解析 HTML', () => {
    const storage = createStorage();
    const { context } = loadApp(storage);

    const makeDialogEl = () => ({
        textContent: '',
        _innerHTML: '',
        classList: { toggle() {}, add() {}, remove() {} },
        onclick: null,
        focus() {},
        set innerHTML(val) { this._innerHTML = String(val); },
        get innerHTML() { return this._innerHTML; }
    });
    const titleEl = makeDialogEl();
    const msgEl = makeDialogEl();
    const confirmEl = makeDialogEl();
    const cancelEl = makeDialogEl();
    const map = {
        'dialog-title': titleEl,
        'dialog-msg': msgEl,
        'dialog-confirm': confirmEl,
        'dialog-cancel': cancelEl
    };
    context.document.getElementById = id => map[id] || null;
    context.toggleModal = () => {};

    // 默认调用：即使传入 <img onerror=...> 也绝不写入 innerHTML
    context.showConfirm('<img src=x onerror=1>', '<b>danger</b><script>alert(1)</script>', () => {});
    assert.equal(titleEl._innerHTML, '', 'dialog-title 不得写入 innerHTML');
    assert.equal(titleEl.textContent, '<img src=x onerror=1>');
    assert.equal(msgEl._innerHTML, '', 'showConfirm 默认不得将 msg 写入 innerHTML');
    assert.equal(msgEl.textContent, '<b>danger</b><script>alert(1)</script>');

    // 显式 allowHTML: true 时仍保留受控富文本能力（title 仍纯文本）
    context.showConfirm('<b>标题</b>', '<strong>提示</strong>', () => {}, { allowHTML: true });
    assert.equal(titleEl._innerHTML, '', 'dialog-title 始终按纯文本渲染');
    assert.equal(titleEl.textContent, '<b>标题</b>');
    assert.equal(msgEl._innerHTML, '<strong>提示</strong>');
});

test('F-10: sync-worker/package.json 声明 type=module 且运行 worker.test.js 零 ESM 告警', () => {
    const pkgPath = path.join(ROOT, 'sync-worker/package.json');
    assert.equal(fs.existsSync(pkgPath), true, 'sync-worker/package.json 必须存在');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    assert.equal(pkg.private, true);
    assert.equal(pkg.type, 'module');

    const res = execFileSync(
        process.execPath,
        ['--test', 'sync-worker/test/worker.test.js'],
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    // Node prints MODULE_TYPELESS_PACKAGE_JSON to stderr; verify stderr via spawnSync if needed
    const { spawnSync } = require('node:child_process');
    const full = spawnSync(process.execPath, ['--test', 'sync-worker/test/worker.test.js'], {
        cwd: ROOT,
        encoding: 'utf8'
    });
    assert.equal(full.status, 0);
    assert.doesNotMatch(full.stderr || '', /MODULE_TYPELESS_PACKAGE_JSON/, '不应再触发 MODULE_TYPELESS_PACKAGE_JSON 告警');
    void res;
});

test('F-10: README.md 测试统计数字与实际仓库测试数保持同步（无滞后 231/62 旧值）', () => {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    assert.doesNotMatch(readme, /\b231_Node\b|\b62_Python\b|231 项|62 项/, 'README.md 不应滞留在旧版 231/62 测试计数');
    assert.match(readme, /2[5-9][0-9]\+?\s*Node|2[5-9][0-9]\s*项|2[5-9][0-9]_Node/, 'README.md 应反映当前 250+ Node 测试规模');
    assert.match(readme, /7[0-9]_Python|7[0-9]\s*项\s*Python/, 'README.md 应反映当前 70+ Python 测试规模');
});
