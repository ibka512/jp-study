'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

const REMAINING_PATCH_IDENTIFIERS = [
    'originalModelInit',
    'originalSaveAllUserData',
    'originalCheckFilter',
    'originalBuildBackup',
    'originalNormalizeBackup',
    'originalApplyBackup'
];

const MIGRATED_TO_HOOKS_IDENTIFIERS = [
    'originalSaveDB',
    'originalFilterResult',
    'originalSpellConfirm',
    'originalDtChoice',
    'originalMtChoice',
    'originalRenderExampleBox'
];

test('P1-4 Step 1 + Step 2a: app.js 不含 12 处 monkey patch 标识，wrongbook-trash.js 仅保留未转事件的 6 处', () => {
    const appPath = path.join(ROOT, 'app.js');
    const wrongbookPath = path.join(ROOT, 'wrongbook-trash.js');

    assert.equal(fs.existsSync(wrongbookPath), true, 'wrongbook-trash.js 必须存在');

    const appSource = fs.readFileSync(appPath, 'utf8');
    const wrongbookSource = fs.readFileSync(wrongbookPath, 'utf8');

    for (const id of [...REMAINING_PATCH_IDENTIFIERS, ...MIGRATED_TO_HOOKS_IDENTIFIERS]) {
        const re = new RegExp(`\\b${id}\\b`);
        assert.doesNotMatch(appSource, re, `app.js 不应再包含已抽离的补丁标识 ${id}`);
    }

    for (const id of REMAINING_PATCH_IDENTIFIERS) {
        const re = new RegExp(`\\b${id}\\b`);
        assert.match(wrongbookSource, re, `wrongbook-trash.js 必须保留未转换的补丁标识 ${id}`);
    }

    for (const id of MIGRATED_TO_HOOKS_IDENTIFIERS) {
        const re = new RegExp(`\\b${id}\\b`);
        assert.doesNotMatch(wrongbookSource, re, `wrongbook-trash.js 已转事件的补丁标识 ${id} 必须移除`);
    }
});

test('P1-4 Step 1: index.html 在 app.js 之后、native-app.js 之前加载 wrongbook-trash.js', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const appMatch = html.match(/<script\s+src="app\.js(?:\?[^"]*)?"><\/script>/);
    const wrongbookMatch = html.match(/<script\s+src="wrongbook-trash\.js(?:\?[^"]*)?"><\/script>/);
    const nativeMatch = html.match(/<script\s+src="native-app\.js(?:\?[^"]*)?"><\/script>/);

    assert.ok(appMatch, 'index.html 必须加载 app.js');
    assert.ok(wrongbookMatch, 'index.html 必须加载 wrongbook-trash.js');
    assert.ok(nativeMatch, 'index.html 必须加载 native-app.js');

    const appIdx = html.indexOf(appMatch[0]);
    const wrongbookIdx = html.indexOf(wrongbookMatch[0]);
    const nativeIdx = html.indexOf(nativeMatch[0]);

    assert.ok(appIdx < wrongbookIdx, 'wrongbook-trash.js 必须位于 app.js 之后');
    assert.ok(wrongbookIdx < nativeIdx, 'wrongbook-trash.js 必须位于 native-app.js 之前');
});

test('P1-4 Step 1: sw.js LOCAL_ASSETS 包含 ./wrongbook-trash.js', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const localBlockMatch = sw.match(
        /\/\/ @sync-shell-assets:local:start[\s\S]*?\/\/ @sync-shell-assets:local:end/
    );
    assert.ok(localBlockMatch, 'sw.js 必须包含 LOCAL_ASSETS 自动同步区块');
    assert.match(
        localBlockMatch[0],
        /'\.\/wrongbook-trash\.js(?:\?[^']*)?'/,
        'sw.js LOCAL_ASSETS 必须包含 ./wrongbook-trash.js'
    );
});
