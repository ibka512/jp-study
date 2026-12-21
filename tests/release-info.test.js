'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const release = require('../release-info.js');
const pkg = require('../package.json');
const readme = fs.readFileSync(path.resolve(__dirname, '../README.md'), 'utf8');

assert.equal(Object.isFrozen(release), true);
assert.match(release.version, /^V\d+(?:\.\d+)?$/);
assert.match(release.build, /^\d{4}\.\d{2}\.\d{2}\.\d+$/);
assert.equal(Number.isNaN(new Date(release.publishedAt).getTime()), false);

// P2-4: release-info.js / package.json / README.md 版本与元数据对齐
assert.equal(release.version, 'V9.2');
assert.equal(release.build, '2026.12.20.1');
assert.equal(release.publishedAt, '2026-12-20T00:00:00Z');
assert.equal(pkg.version, '9.2.0');
assert.equal(
    `V${pkg.version.split('.').slice(0, 2).join('.')}`,
    release.version,
    'package.json 主次版本号必须与 release-info.js 对齐'
);
assert.doesNotMatch(readme, /https:\/\/ibka512\.github\.io\/jp-study\//, 'README.md 不应残留旧 github.io 域名');
assert.match(readme, /https:\/\/ibka4536\.loc\.cc\//, 'README.md 应指向新域名 https://ibka4536.loc.cc/');
assert.match(readme, new RegExp(`版本-${release.version.replace('.', '\\.')}-`), 'README.md 版本徽章应与 release-info.js 对齐');
assert.doesNotMatch(readme, /共\s*29\s*项/, 'README.md 资产数不应滞留在 29 项');
const swSource = fs.readFileSync(path.resolve(__dirname, '../sw.js'), 'utf8');
const localBlock = swSource.match(/@sync-shell-assets:local:start([\s\S]*?)@sync-shell-assets:local:end/);
const localCount = localBlock ? (localBlock[1].match(/'\.\/[^']*'/g) || []).length : 0;
assert.ok(localCount > 0, 'sw.js 应包含 @sync-shell-assets 资产清单');
assert.match(
    readme,
    new RegExp(`共\\s*${localCount}\\s*项`),
    `README.md 资产数应与 sw.js 清单 (${localCount} 项) 对齐`
);
assert.doesNotMatch(readme, /\b91_Node\b|全部\s*\*\*91\s*项\*\*|#\s*91\s*项\s*Node\.js|\(91\/91\)|（91\/91）/, 'README.md 测试数不应滞留在 91');

console.log('发布信息模块测试通过');
