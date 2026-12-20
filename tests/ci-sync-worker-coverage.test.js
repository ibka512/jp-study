'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

test('P1-5: package.json test:js 与 CI workflow 覆盖 sync-worker 测试和语法检查', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const testJs = String(pkg?.scripts?.['test:js'] || '');
    assert.match(
        testJs,
        /\bsync-worker\/test\/worker\.test\.js\b/,
        `package.json scripts["test:js"] 必须包含 sync-worker/test/worker.test.js，实际为: ${testJs}`
    );

    const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
    assert.match(
        workflow,
        /node\s+--check\s+sync-worker\/src\/index\.js\b/,
        '.github/workflows/test.yml 必须包含 node --check sync-worker/src/index.js'
    );
});
