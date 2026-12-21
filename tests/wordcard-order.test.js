'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const htmlPath = path.resolve(__dirname, '..', 'index.html');
const cssPath = path.resolve(__dirname, '..', 'style.css');

const extractSection = (html, startMarker, endMarker) => {
    const start = html.indexOf(startMarker);
    assert.notEqual(start, -1, `缺少起始标记: ${startMarker}`);
    const end = html.indexOf(endMarker, start);
    assert.notEqual(end, -1, `缺少结束标记: ${endMarker}`);
    return html.slice(start, end);
};

test('学习单词卡片 #flash-card 词典式排版：单词 -> 同行(词性在释义左侧) -> 词根 -> 音标/假名 -> 例句', () => {
    const html = fs.readFileSync(htmlPath, 'utf8');
    const flashCard = extractSection(html, 'id="flash-card"', 'class="study-right-col"');

    const ids = [
        'id="w-word"',
        'id="w-type"',
        'id="w-meaning"',
        'id="w-roots"',
        'id="w-kana"',
        'id="vt-status-row"',
        'id="w-example-box"'
    ];

    const pos = Object.fromEntries(
        ids.map(token => {
            const idx = flashCard.indexOf(token);
            assert.notEqual(idx, -1, `#flash-card 内缺少元素 ${token}`);
            return [token, idx];
        })
    );

    assert.ok(pos['id="w-word"'] < pos['id="w-type"'], '单词应位于词性之前');
    assert.ok(pos['id="w-type"'] < pos['id="w-meaning"'], '词性应位于中文释义左侧（DOM 在前）');
    assert.ok(pos['id="w-meaning"'] < pos['id="w-roots"'], '中文释义应位于词根之前');
    assert.ok(pos['id="w-roots"'] < pos['id="w-kana"'], '词根应位于音标/假名之前');
    assert.ok(pos['id="w-kana"'] < pos['id="vt-status-row"'], '音标/假名应位于跟打状态行之前');
    assert.ok(pos['id="vt-status-row"'] < pos['id="w-example-box"'], '跟打状态行应位于例句之前');

    const meaningLineMatch = flashCard.match(
        /<div\s+class="meaning-line[^"]*">([\s\S]*?)<\/div>\s*<div\s+class="roots-row/
    );
    assert.ok(meaningLineMatch, '#flash-card 应使用 .meaning-line 将 #w-type 与 #w-meaning 包在同一行容器内');
    const meaningLineBody = meaningLineMatch[1];
    assert.match(meaningLineBody, /class="type-row\s+blur-target"\s+id="w-type"/, '#w-type 应保留 type-row 与 blur-target 类');
    assert.match(meaningLineBody, /class="meaning-row\s+blur-target"\s+id="w-meaning"/, '#w-meaning 应保留 meaning-row 与 blur-target 类');
    assert.ok(
        meaningLineBody.indexOf('id="w-type"') < meaningLineBody.indexOf('id="w-meaning"'),
        '.meaning-line 内 #w-type 必须在 #w-meaning 之前'
    );
});

test('词库详情弹窗 #detail-overlay：dt-kana 仍在 dt-mean 之前，且 dt-type 与 dt-mean 同行（词性在左）', () => {
    const html = fs.readFileSync(htmlPath, 'utf8');
    const detailOverlay = extractSection(html, 'id="detail-overlay"', 'id="root-review-overlay"');

    const kanaIdx = detailOverlay.indexOf('id="dt-kana"');
    const typeIdx = detailOverlay.indexOf('id="dt-type"');
    const meanIdx = detailOverlay.indexOf('id="dt-mean"');
    assert.notEqual(kanaIdx, -1, '#detail-overlay 缺少 #dt-kana');
    assert.notEqual(typeIdx, -1, '#detail-overlay 缺少 #dt-type');
    assert.notEqual(meanIdx, -1, '#detail-overlay 缺少 #dt-mean');
    assert.ok(kanaIdx < meanIdx, '#detail-overlay 应保持 dt-kana 在 dt-mean 之前');
    assert.ok(typeIdx < meanIdx, '#detail-overlay 中 #dt-type 应位于 #dt-mean 左侧（DOM 在前）');

    const detailLineMatch = detailOverlay.match(
        /<div\s+class="meaning-line[^"]*">([\s\S]*?)<\/div>\s*<\/div>\s*<div\s+class="dt-example-box"/
    );
    assert.ok(detailLineMatch, '#detail-overlay 应使用 .meaning-line 将 #dt-type 与 #dt-mean 包在同一行容器内');
    const detailLineBody = detailLineMatch[1];
    assert.match(detailLineBody, /class="dt-type"\s+id="dt-type"/, '#dt-type 应保留原 class 与 id');
    assert.match(detailLineBody, /class="dt-mean"\s+id="dt-mean"/, '#dt-mean 应保留原 class 与 id');
    assert.ok(
        detailLineBody.indexOf('id="dt-type"') < detailLineBody.indexOf('id="dt-mean"'),
        '详情卡 .meaning-line 内 #dt-type 必须在 #dt-mean 之前'
    );
});

test('style.css 词典式同行排版：胶囊不挤歪、长释义正常换行、空词性不留空洞、遮罩样式完整', () => {
    const css = fs.readFileSync(cssPath, 'utf8');

    const lineRule = css.match(/\.meaning-line\s*\{([^}]*)\}/);
    assert.ok(lineRule, 'style.css 应定义 .meaning-line 容器样式');
    assert.match(lineRule[1], /display:\s*flex\s*;/, '.meaning-line 应为 flex 容器');
    assert.match(lineRule[1], /align-items:\s*(?:flex-start|baseline)\s*;/, '.meaning-line 应对齐到首行顶端/基线以防多行释义把胶囊挤偏');
    assert.match(lineRule[1], /justify-content:\s*center\s*;/, '.meaning-line 应居中排布');
    assert.match(lineRule[1], /gap:\s*[^;]+;/, '.meaning-line 应声明词性与释义间距 gap');

    const typeNoShrink = css.match(/\.meaning-line\s*>\s*\.type-row,\s*\.meaning-line\s*>\s*\.dt-type\s*\{([^}]*)\}/);
    assert.ok(typeNoShrink, 'style.css 应对 .meaning-line 内的 .type-row / .dt-type 声明防挤压规则');
    assert.match(typeNoShrink[1], /flex:\s*0\s+0\s+auto\s*;|flex-shrink:\s*0\s*;/, '词性容器不应被长释义挤压变形');

    const meanWrap = css.match(/\.meaning-line\s*>\s*\.meaning-row,\s*\.meaning-line\s*>\s*\.dt-mean\s*\{([^}]*)\}/);
    assert.ok(meanWrap, 'style.css 应对 .meaning-line 内的 .meaning-row / .dt-mean 声明换行排版规则');
    assert.match(meanWrap[1], /min-width:\s*0\s*;/, '释义列需设置 min-width: 0 以支持 flex 容器内正常换行');

    const capsuleRule = css.match(/\.type-capsule\s*\{([^}]*)\}/);
    assert.ok(capsuleRule, 'style.css 应包含 .type-capsule 样式');
    assert.match(capsuleRule[1], /white-space:\s*nowrap\s*;/, '.type-capsule 不应在中途断行');

    assert.match(
        css,
        /\.type-row:empty,\s*\.dt-type:empty\s*\{[^}]*display:\s*none\s*!important\s*;/,
        '无词性时（:empty）必须隐藏词性容器，避免 flex gap 留下空洞'
    );

    assert.match(css, /\.meaning-row\.is-masked/, '应保留释义遮罩（■）样式');
    assert.match(css, /\.type-row\.blur-text/, '应保留词性模糊点击揭晓样式');
});
