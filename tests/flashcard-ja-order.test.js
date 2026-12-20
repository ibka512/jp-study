'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

test('UI-3: body[data-lang="ja"] 仅对 #flash-card 闪卡使用 flex order 将 #w-kana 提前至释义/词性之上', () => {
    assert.match(
        styleCss,
        /\.info-row-group\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/,
        '.info-row-group 应维持垂直 flex 容器以便 order 生效'
    );

    const ruleMatch = styleCss.match(
        /body\[data-lang="ja"\]\s+#flash-card\s+\.info-row-group\s*>\s*#w-kana\s*\{([^}]*)\}/
    );
    assert.ok(
        ruleMatch,
        'style.css 应定义 body[data-lang="ja"] #flash-card .info-row-group > #w-kana 的 flex order 规则'
    );

    const orderMatch = ruleMatch[1].match(/\border\s*:\s*(-?\d+)\s*;/);
    assert.ok(orderMatch, '日语闪卡 #w-kana 规则必须显式声明 order');
    assert.ok(
        Number(orderMatch[1]) < 0,
        `#w-kana 的 order 应小于默认 0，使假名排在 #w-meaning / #w-type / #w-roots / #vt-status-row 之前，实际: ${orderMatch[1]}`
    );

    const cssNoComments = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(
        cssNoComments,
        /body\[data-lang="en"\][^{]*#flash-card[^{]*\{[^}]*\border\s*:/,
        '英语闪卡不应改变默认可视顺序'
    );
    assert.doesNotMatch(
        cssNoComments,
        /#detail-overlay[^{]*\.info-row-group[^{]*\{[^}]*\border\s*:/,
        '详情卡 #detail-overlay 不应被闪卡顺序规则影响'
    );
});
