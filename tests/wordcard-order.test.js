'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const htmlPath = path.resolve(__dirname, '..', 'index.html');

const extractSection = (html, startMarker, endMarker) => {
    const start = html.indexOf(startMarker);
    assert.notEqual(start, -1, `缺少起始标记: ${startMarker}`);
    const end = html.indexOf(endMarker, start);
    assert.notEqual(end, -1, `缺少结束标记: ${endMarker}`);
    return html.slice(start, end);
};

test('学习单词卡片 #flash-card 自上而下顺序：单词 -> 词性/释义块 -> 音标/假名 -> 例句', () => {
    const html = fs.readFileSync(htmlPath, 'utf8');
    const flashCard = extractSection(html, 'id="flash-card"', 'class="study-right-col"');

    const ids = [
        'id="w-word"',
        'id="w-type"',
        'id="w-roots"',
        'id="w-meaning"',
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
    assert.ok(pos['id="w-type"'] < pos['id="w-roots"'], '词性应位于词根之前');
    assert.ok(pos['id="w-roots"'] < pos['id="w-meaning"'], '词根应位于中文释义之前');
    assert.ok(pos['id="w-meaning"'] < pos['id="w-kana"'], '释义块（词性 + 中文释义）应整体位于音标/假名之前');
    assert.ok(pos['id="w-kana"'] < pos['id="vt-status-row"'], '音标/假名应位于跟打状态行之前');
    assert.ok(pos['id="vt-status-row"'] < pos['id="w-example-box"'], '跟打状态行应位于例句之前');
});

test('词库详情弹窗 #detail-overlay 顺序保持不变（dt-kana 仍在 dt-mean 之前）', () => {
    const html = fs.readFileSync(htmlPath, 'utf8');
    const detailOverlay = extractSection(html, 'id="detail-overlay"', 'id="root-review-overlay"');

    const kanaIdx = detailOverlay.indexOf('id="dt-kana"');
    const meanIdx = detailOverlay.indexOf('id="dt-mean"');
    assert.notEqual(kanaIdx, -1, '#detail-overlay 缺少 #dt-kana');
    assert.notEqual(meanIdx, -1, '#detail-overlay 缺少 #dt-mean');
    assert.ok(kanaIdx < meanIdx, '#detail-overlay 应保持原顺序');
});
