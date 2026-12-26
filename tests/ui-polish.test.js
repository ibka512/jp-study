const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const uiCss = fs.readFileSync(path.join(ROOT, 'ui-system.css'), 'utf8');

function hexToRgb(h) {
    const clean = h.replace('#', '');
    return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
    ];
}

function relLum([r, g, b]) {
    const f = (c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(hex1, hex2) {
    const l1 = relLum(hexToRgb(hex1));
    const l2 = relLum(hexToRgb(hex2));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test('UI-Polish #1: 关闭词库详情弹窗时保留滚动位置且焦点归还不触发滚动', () => {
    assert.match(appJs, /resetWordbankRenderer\(\{\s*preserveScroll\s*=\s*false\s*\}\s*=\s*\{\}\)/);
    assert.match(appJs, /if\s*\(!preserveScroll\)\s*\{\s*window\.scrollTo\(/);
    const preserveCalls = appJs.match(/View\.resetWordbankRenderer\(\{\s*preserveScroll:\s*true\s*\}\)/g) || [];
    assert.ok(preserveCalls.length >= 3, `应至少在 3 处关闭详情路径保留滚动，实际 ${preserveCalls.length}`);
    assert.match(appJs, /previousFocusElement\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
});

test('UI-Polish #2: 三套调色板亮/暗 --text-muted 在所有表面与词性底色上对比度 >= 4.5:1', () => {
    const mutedMatches = [...uiCss.matchAll(/--text-muted:\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => m[1]);
    assert.equal(mutedMatches.length, 6, 'ui-system.css 应定义 6 处 --text-muted（3 调色板 × 亮/暗）');

    const lightPos = ['#e8f1fa', '#fcebe5', '#fcf2d6', '#fae8ef', '#e5f4eb', '#f0e9fa', '#e3f4f4', '#f1ede6'];
    const darkPos = ['#192634', '#321f1b', '#2f2615', '#301d26', '#182b22', '#261e34', '#162b2d', '#25221e'];
    const surfaceSets = [
        ['#fcfaf5', '#f2ede3', '#e8e1d3', ...lightPos],
        ['#161614', '#20201d', '#292824', '#2f2e29', ...darkPos],
        ['#fdfbf6', '#f4eee4', '#eae0d1', ...lightPos],
        ['#171311', '#221c18', '#2a221d', '#302721', ...darkPos],
        ['#ffffff', '#eae7e0', '#e2dfd7', ...lightPos],
        ['#101010', '#191919', '#212121', '#242424', ...darkPos],
    ];

    mutedMatches.forEach((fg, idx) => {
        for (const bg of surfaceSets[idx]) {
            const cr = contrastRatio(fg, bg);
            assert.ok(cr >= 4.5, `调色板 #${idx + 1} --text-muted (${fg}) 在 ${bg} 上对比度 ${cr.toFixed(2)} < 4.5`);
        }
    });
});

test('UI-Polish #5: 词库搜索与 ⌘K 输入框具备防抖与 IME 组词跳过保护', () => {
    assert.match(appJs, /cmdComposing/);
    assert.match(appJs, /cmdDebounceTimer/);
    assert.match(appJs, /wbSearchComposing/);
    assert.match(appJs, /wbSearchTimer/);
    const compStartCount = (appJs.match(/addEventListener\(\s*['"]compositionstart['"]/g) || []).length;
    const compEndCount = (appJs.match(/addEventListener\(\s*['"]compositionend['"]/g) || []).length;
    assert.ok(compStartCount >= 2 && compEndCount >= 2, '词库搜索与 ⌘K 都应监听 compositionstart/compositionend');
});

test('UI-Polish #9: ⌘K 容器具备 focus-within 焦点环，词库空结果提供一键清空按钮', () => {
    assert.match(styleCss, /\.cmd-palette-header:focus-within\s*\{[^}]*box-shadow:/);
    assert.match(appJs, /id="btn-wb-empty-reset"/);
    assert.match(appJs, /清空搜索与筛选/);
});

test('UI-Polish #10: style.css 同作用域重复选择器 <= 10 且 ui-system.css 无非测试依赖的零引用变量', () => {
    const clean = styleCss.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '));
    const scopeStack = ['root'];
    const seen = new Map();
    let buf = '';
    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (ch === '{') {
            const header = buf.trim().replace(/\s+/g, ' ');
            const curScope = scopeStack[scopeStack.length - 1];
            if (header.startsWith('@')) {
                scopeStack.push(`${curScope} > ${header}`);
            } else {
                for (const sel of header.split(',').map((s) => s.trim()).filter(Boolean)) {
                    const key = `${curScope} || ${sel}`;
                    seen.set(key, (seen.get(key) || 0) + 1);
                }
                let depth = 1;
                i++;
                while (i < clean.length && depth > 0) {
                    if (clean[i] === '{') depth++;
                    else if (clean[i] === '}') depth--;
                    i++;
                }
                i--;
            }
            buf = '';
        } else if (ch === '}') {
            if (scopeStack.length > 1) scopeStack.pop();
            buf = '';
        } else {
            buf += ch;
        }
    }
    const dupCount = [...seen.values()].filter((n) => n > 1).length;
    assert.ok(dupCount <= 10, `style.css 同作用域重复选择器应 <= 10，实际 ${dupCount}`);

    const declared = new Set([...uiCss.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
    const repoFiles = ['style.css', 'ui-system.css', 'index.html', 'app.js', 'native-app.css', 'native-app.js', 'ui-motion.js', 'root-review.js', 'wrongbook-trash.js']
        .filter((f) => fs.existsSync(path.join(ROOT, f)));
    const allSrc = repoFiles.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
    const testPinned = new Set(['--on-seal', '--secondary']);
    const unused = [...declared].filter((v) => !testPinned.has(v) && !new RegExp(`var\\(\\s*${v}\\b|["']${v}["']`).test(allSrc));
    assert.deepEqual(unused, [], `ui-system.css 仍有未引用变量: ${unused.join(', ')}`);
});
