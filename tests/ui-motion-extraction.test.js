'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

const EXTRACTED_DECLS = [
    ['Nav', /^const Nav = \{/m],
    ['SliderMotion', /^const SliderMotion = \{/m],
    ['BottomSheet', /^const BottomSheet = \{/m]
];

test('P1-4 Step 3: app.js 不含 Nav / SliderMotion / BottomSheet 定义，ui-motion.js 三者齐全', () => {
    const appPath = path.join(ROOT, 'app.js');
    const motionPath = path.join(ROOT, 'ui-motion.js');

    assert.equal(fs.existsSync(motionPath), true, 'ui-motion.js 必须存在');

    const appSource = fs.readFileSync(appPath, 'utf8');
    const motionSource = fs.readFileSync(motionPath, 'utf8');

    for (const [name, re] of EXTRACTED_DECLS) {
        assert.doesNotMatch(appSource, re, `app.js 不应再包含 const ${name} = {`);
        assert.match(motionSource, re, `ui-motion.js 必须包含 const ${name} = {`);
    }
});

test('P1-4 Step 3: index.html 加载顺序满足 app.js < ui-motion.js < wrongbook-trash.js', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    const appMatch = html.match(/<script\s+src="app\.js(?:\?[^"]*)?"><\/script>/);
    const motionMatch = html.match(/<script\s+src="ui-motion\.js(?:\?[^"]*)?"><\/script>/);
    const wrongbookMatch = html.match(/<script\s+src="wrongbook-trash\.js(?:\?[^"]*)?"><\/script>/);

    assert.ok(appMatch, 'index.html 必须加载 app.js');
    assert.ok(motionMatch, 'index.html 必须加载 ui-motion.js');
    assert.ok(wrongbookMatch, 'index.html 必须加载 wrongbook-trash.js');

    const appIdx = html.indexOf(appMatch[0]);
    const motionIdx = html.indexOf(motionMatch[0]);
    const wrongbookIdx = html.indexOf(wrongbookMatch[0]);

    assert.ok(appIdx < motionIdx, 'ui-motion.js 必须位于 app.js 之后');
    assert.ok(motionIdx < wrongbookIdx, 'ui-motion.js 必须位于 wrongbook-trash.js 之前');
});

test('P1-4 Step 3: sw.js LOCAL_ASSETS 包含 ./ui-motion.js', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const localBlockMatch = sw.match(
        /\/\/ @sync-shell-assets:local:start[\s\S]*?\/\/ @sync-shell-assets:local:end/
    );
    assert.ok(localBlockMatch, 'sw.js 必须包含 LOCAL_ASSETS 自动同步区块');
    assert.match(
        localBlockMatch[0],
        /'\.\/ui-motion\.js(?:\?[^']*)?'/,
        'sw.js LOCAL_ASSETS 必须包含 ./ui-motion.js'
    );
});
