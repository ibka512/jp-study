'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { loadApp } = require('./helpers/app-runtime');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
        add: (...names) => names.forEach(n => set.add(n)),
        remove: (...names) => names.forEach(n => set.delete(n)),
        contains: name => set.has(name),
        toggle: (name, force) => {
            if (force === undefined) {
                if (set.has(name)) {
                    set.delete(name);
                    return false;
                }
                set.add(name);
                return true;
            }
            if (force) set.add(name);
            else set.delete(name);
            return Boolean(force);
        },
        toArray: () => [...set]
    };
}

function makeEl(id, { text = '', htmlContent = '', display = 'block', classes = [], attrs = {} } = {}) {
    const listeners = {};
    const attrMap = new Map(Object.entries(attrs));
    const el = {
        id,
        innerText: text,
        textContent: text,
        innerHTML: htmlContent,
        hidden: false,
        dataset: {},
        style: { display, width: '' },
        classList: makeClassList(classes),
        children: [],
        getAttribute: name => attrMap.has(name) ? attrMap.get(name) : null,
        setAttribute: (name, value) => attrMap.set(name, String(value)),
        removeAttribute: name => attrMap.delete(name),
        toggleAttribute: (name, force) => {
            if (force) attrMap.set(name, '');
            else attrMap.delete(name);
            return Boolean(force);
        },
        addEventListener: (type, cb) => {
            listeners[type] = cb;
        },
        querySelector: selector => el._queryMap?.[selector] || null,
        querySelectorAll: selector => el._queryAllMap?.[selector] || [],
        _listeners: listeners,
        _queryMap: {},
        _queryAllMap: {}
    };
    return el;
}

function extractMediaBlock(source, marker) {
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, `缺少 CSS 规则块: ${marker}`);
    const open = source.indexOf('{', start);
    assert.notEqual(open, -1, `规则块缺少 {: ${marker}`);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
        if (source[i] === '{') depth++;
        else if (source[i] === '}') {
            depth--;
            if (depth === 0) return source.slice(start, i + 1);
        }
    }
    assert.fail(`规则块未闭合: ${marker}`);
}

test('DOM 结构：#study-progress-track 位于 #study-top-bar 内，#study-context-dock 位于 .study-right-col 内，#flash-card 顺序保持不变', () => {
    const topBarStart = html.indexOf('id="study-top-bar"');
    const layoutStart = html.indexOf('class="study-layout-container"');
    assert.ok(topBarStart !== -1 && layoutStart > topBarStart, '缺少 #study-top-bar 或 .study-layout-container');
    const topBar = html.slice(topBarStart, layoutStart);
    assert.match(topBar, /id="study-progress-track"[^>]*aria-hidden="true"/, '#study-top-bar 必须包含 #study-progress-track');
    assert.match(topBar, /id="study-progress-fill"/, '#study-progress-track 内必须包含 #study-progress-fill');

    const rightColStart = html.indexOf('class="study-right-col"');
    const kbdHintStart = html.indexOf('id="keyboard-hint-bar"');
    assert.ok(rightColStart !== -1 && kbdHintStart > rightColStart, '缺少 .study-right-col 或 #keyboard-hint-bar');
    const rightCol = html.slice(rightColStart, kbdHintStart);
    const fsrsIdx = rightCol.indexOf('id="capsule-fsrs-review"');
    const dockIdx = rightCol.indexOf('id="study-context-dock"');
    assert.ok(fsrsIdx !== -1 && dockIdx > fsrsIdx, '#study-context-dock 必须位于 #capsule-fsrs-review 下方');
    for (const childId of ['study-dock-pulse', 'study-dock-memory', 'study-dock-context', 'study-dock-example']) {
        assert.match(rightCol, new RegExp(`id="${childId}"`), `.study-right-col 内的 dock 缺少 #${childId}`);
    }

    const flashCard = html.slice(html.indexOf('id="flash-card"'), rightColStart);
    const orderedIds = ['w-word', 'w-type', 'w-meaning', 'w-roots', 'w-kana', 'vt-status-row', 'w-example-box'];
    let lastPos = -1;
    for (const id of orderedIds) {
        const pos = flashCard.indexOf(`id="${id}"`);
        assert.ok(pos > lastPos, `#flash-card 内元素顺序被破坏: ${id}`);
        lastPos = pos;
    }
});

test('CSS 响应式：宽横屏对所有学习模式启用双栏网格且不依赖 :has(#dual-track-ui...)', () => {
    assert.doesNotMatch(
        css,
        /\.study-layout-container:has\(#dual-track-ui:not\(\.hidden\),\s*#memory-test-ui:not\(\.hidden\)\)/,
        '宽横屏双栏不应再仅限 dual-track / memory-test 模式'
    );
    assert.match(css, /container:\s*study-stage\s*\/\s*inline-size/, '.study-layout-container 需声明 inline-size 容器');
    assert.match(css, /container:\s*study-dock\s*\/\s*inline-size/, '#study-context-dock 需声明 inline-size 容器');
    assert.match(css, /#study-context-dock\s*\{[\s\S]*?overflow-y:\s*auto;[\s\S]*?overscroll-behavior:\s*contain;[\s\S]*?scrollbar-gutter:\s*stable;/, 'dock 需配置独立滚动与 scrollbar-gutter');
    assert.match(css, /#study-context-dock\s*\{[\s\S]*?display:\s*none;/, '默认竖屏/窄屏应隐藏 #study-context-dock');

    const wideBlock = extractMediaBlock(css, '@media (min-width: 900px) and (min-height: 561px)');
    assert.match(wideBlock, /grid-template-columns:\s*minmax\(0,\s*1\.28fr\)\s+minmax\(0,\s*0\.92fr\)/, '宽横屏需使用 minmax(0, 1.28fr) minmax(0, 0.92fr)');
    assert.match(wideBlock, /#pixel-matrix\.is-dense\s*\{\s*display:\s*none;/, '宽横屏需隐藏密集像素矩阵');
    assert.match(wideBlock, /#study-dock-example\s*\{\s*display:\s*none\s*!important;/, '宽横屏必须隐藏右侧重复例句');
    assert.match(wideBlock, /100dvh/, '宽横屏应使用 dvh 动态视口高度');

    const lowHeightBlock = extractMediaBlock(css, '@media (min-width: 600px) and (max-height: 560px)');
    assert.match(lowHeightBlock, /grid-template-columns:\s*minmax\(0,\s*1\.15fr\)\s+minmax\(0,\s*0\.85fr\)/, '矮横屏需使用紧凑双栏网格');
    assert.match(lowHeightBlock, /#study-area\.has-dock-example\s+#flash-card\s+#w-example-box\s*\{\s*display:\s*none\s*!important;/, '矮横屏有 dock 例句时隐藏主卡内例句');
    assert.match(lowHeightBlock, /max-height:\s*calc\(100dvh\s*-\s*64px\)/, '矮横屏主卡高度需适配 calc(100dvh - 64px)');
});

test('Model.getRootSiblings：按主词根匹配英语同根词、忽略常见短词缀、排除自身并遵守 limit', () => {
    const { Model } = loadApp();
    const target = { _id: 'w1', lang: 'en', word: 'inspect', meaning: '检查', roots: 'in(向内)-spec(看)' };
    const sibs = [
        { _id: 'w2', lang: 'en', word: 'respect', meaning: '尊重', roots: 're(再)-spec(看)' },
        { _id: 'w3', lang: 'en', word: 'prospect', meaning: '前景', roots: 'pro(向前)-spec(看)' },
        { _id: 'w4', lang: 'en', word: 'aspect', meaning: '方面', roots: 'a(向)-spec(看)' },
        { _id: 'w5', lang: 'en', word: 'spectacle', meaning: '奇观', roots: 'spec(看)-acle(物)' },
        { _id: 'w6', lang: 'en', word: 'suspect', meaning: '怀疑', roots: 'sub(在下)-spec(看)' },
        { _id: 'w7', lang: 'en', word: 'inspector', meaning: '检查员', roots: 'in(向内)-spec(看)-or(人)' },
        { _id: 'w8', lang: 'en', word: 'inside', meaning: '内部', roots: 'in(向内)-side(边)' },
        { _id: 'w9', lang: 'ja', word: '見る', kana: 'みる', meaning: '看', roots: 'spec(看)' }
    ];
    Model.db = [target, ...sibs];
    Model._rootSiblingIndex = null;

    const all = Model.getRootSiblings(target, 5);
    assert.equal(all.length, 5, '应遵守 limit=5 上限');
    const words = all.map(item => item.word);
    assert.ok(!words.includes('inspect'), '不应包含单词自身');
    assert.ok(!words.includes('inside'), '不应仅因短前缀 in 误匹配 inside');
    assert.ok(!words.includes('見る'), '不应混入日语词条');
    assert.ok(words.includes('respect') && words.includes('prospect'), '应匹配共享主词根 spec 的英语词');

    const capped = Model.getRootSiblings(target, 2);
    assert.equal(capped.length, 2, '应遵守自定义 limit=2');

    assert.equal(Model.getRootSiblings({ _id: 'j1', lang: 'ja', word: '猫', kana: 'ねこ', meaning: '猫' }, 5).length, 0);
    assert.equal(Model.getRootSiblings({ _id: 'e0', lang: 'en', word: 'apple', meaning: '苹果' }, 5).length, 0);
});

test('View.renderStudyContextDock：遮盖态严防剧透，揭晓后展示同根词、记忆状态、例句镜像并保留今日徽章', () => {
    const { Model, View, context } = loadApp();
    const target = {
        _id: 'en_inspect',
        lang: 'en',
        word: 'inspect',
        meaning: '检查',
        type: 'v.',
        folder: '四级词汇',
        roots: 'in(向内)-spec(看)',
        rootFamilyNote: 'spec 表示看、观察',
        example: 'Inspect the engine carefully. / 仔细检查发动机。'
    };
    const sibling = {
        _id: 'en_respect',
        lang: 'en',
        word: 'respect',
        meaning: '尊重',
        type: 'v.',
        roots: 're(再)-spec(看)'
    };
    Model.db = [target, sibling];
    Model.state.studyQueue = [0];
    Model.state.currentIndex = 0;
    Model.state.comboCount = 4;
    Model.state.sessionMetrics = { attempts: 10, correctCount: 8, maxCombo: 6 };
    Model.mtWordClears = { en_inspect: { kanji: true, kana: false, meaning: true } };
    Model.wrongBook = { en_inspect: { totalWrong: 2 } };
    Model.fsrsCards = {
        'en:en_inspect:meaning': {
            state: 2,
            reps: 3,
            due: new Date(Date.now() + 3 * 86400000).toISOString()
        }
    };
    Model._rootSiblingIndex = null;

    const spoken = [];
    vm.runInContext('Hardware', context).speakWord = word => spoken.push(word.word);

    const elements = {
        'study-area': makeEl('study-area'),
        'study-context-dock': makeEl('study-context-dock'),
        'study-dock-pulse': makeEl('study-dock-pulse'),
        'study-dock-memory': makeEl('study-dock-memory'),
        'study-dock-context': makeEl('study-dock-context'),
        'study-dock-example': makeEl('study-dock-example'),
        'study-dock-today-pill': makeEl('study-dock-today-pill', { text: '今日 12/20' }),
        'w-word': makeEl('w-word', { text: '■■■', classes: ['is-masked'] }),
        'w-meaning': makeEl('w-meaning', { text: '检查' }),
        'w-example-box': makeEl('w-example-box', {
            htmlContent: '<div class="ex-item"><div class="dt-ex-jp" data-speak="Inspect">Inspect</div></div>'
        })
    };
    elements['study-dock-today-pill'].hidden = false;
    elements['study-dock-pulse']._queryMap['#study-dock-today-pill'] = elements['study-dock-today-pill'];

    const previewEl = makeEl('preview');
    previewEl.hidden = true;
    const chipEl = makeEl('chip');
    elements['study-context-dock']._queryMap['.study-dock-chip-preview'] = previewEl;
    elements['study-context-dock']._queryAllMap['.study-dock-chip.is-active'] = [chipEl];

    View.getEl = id => elements[id] || null;

    // 1. 遮盖态（词被遮盖）
    View.renderStudyContextDock(target, { isMaskedWord: true, isMaskedMeaning: false });
    assert.match(elements['study-dock-context'].innerHTML, /study-dock-masked/, '遮盖态应显示防剧透占位');
    assert.doesNotMatch(elements['study-dock-context'].innerHTML, /respect|inspect|spec|检查/, '遮盖态不得泄露单词/释义/词根/同根词');
    assert.equal(elements['study-dock-example'].hidden, true, '遮盖态应隐藏右侧例句镜像');
    assert.equal(elements['study-dock-example'].innerHTML, '', '遮盖态应清空右侧例句 HTML');
    assert.equal(elements['study-area'].classList.contains('has-dock-example'), false);

    // 保留今日进度徽章与统计
    assert.match(elements['study-dock-pulse'].innerHTML, /正确率 80%/);
    assert.match(elements['study-dock-pulse'].innerHTML, /连击 4 \/ 最高 6/);
    assert.match(elements['study-dock-pulse'].innerHTML, /今日 12\/20/);

    // 2. 释义被 blur-text 遮盖也必须防剧透
    elements['w-word'].innerText = 'inspect';
    elements['w-word'].textContent = 'inspect';
    elements['w-word'].classList.remove('is-masked');
    elements['w-meaning'].classList.add('blur-text');
    View.renderStudyContextDock(target);
    assert.match(elements['study-dock-context'].innerHTML, /study-dock-masked/, '释义 blur-text 时仍须防剧透');
    assert.equal(elements['study-dock-example'].hidden, true);

    // 3. 完整揭晓后正常展示
    elements['w-meaning'].classList.remove('blur-text');
    View.renderStudyContextDock(target);
    assert.doesNotMatch(elements['study-dock-context'].innerHTML, /study-dock-masked/);
    assert.match(elements['study-dock-context'].innerHTML, /spec 表示看、观察/, '应展示词族说明');
    assert.match(elements['study-dock-context'].innerHTML, /data-dock-word-idx="1"[^>]*>respect</, '应渲染可点击同根词 chip');
    assert.match(elements['study-dock-memory'].innerHTML, /复习中 · 下次 3 天后/, '应展示 FSRS 下次复习状态');
    assert.match(elements['study-dock-memory'].innerHTML, /错 2/, '应展示错题次数');
    assert.match(elements['study-dock-memory'].innerHTML, /is-cleared/, '应渲染已通关维度圆点');
    assert.equal(elements['study-dock-example'].hidden, false, '揭晓后应展示右侧例句镜像');
    assert.equal(elements['study-area'].classList.contains('has-dock-example'), true);

    // 4. 点击同根词 chip 播放音频并展示简洁释义预览
    const clickHandler = elements['study-context-dock']._listeners.click;
    assert.equal(typeof clickHandler, 'function', '应绑定委托点击事件');
    const clickedChip = makeEl('clicked-chip');
    clickedChip.dataset.dockWordIdx = '1';
    clickHandler({ target: { closest: sel => sel === '.study-dock-chip' ? clickedChip : null } });
    assert.deepEqual(spoken, ['respect']);
    assert.equal(previewEl.hidden, false);
    assert.equal(previewEl.textContent, 'respect — 尊重');
});

test('View.updateStudyProgressBar：设置进度条宽度并在 total > 24 时切换 .is-dense', () => {
    const { View } = loadApp();
    const fill = makeEl('study-progress-fill');
    const matrix = makeEl('pixel-matrix');
    View.getEl = id => id === 'study-progress-fill' ? fill : (id === 'pixel-matrix' ? matrix : null);

    View.updateStudyProgressBar(0, 0);
    assert.equal(fill.style.width, '0%');
    assert.equal(matrix.classList.contains('is-dense'), false);

    View.updateStudyProgressBar(6, 24);
    assert.equal(fill.style.width, '25%');
    assert.equal(matrix.classList.contains('is-dense'), false, 'total=24 不应标记为密集');

    View.updateStudyProgressBar(15, 30);
    assert.equal(fill.style.width, '50%');
    assert.equal(matrix.classList.contains('is-dense'), true, 'total>24 应标记为 .is-dense');

    View.updateStudyProgressBar(99, 30);
    assert.equal(fill.style.width, '100%', '超过总数时应钳制到 100%');
});
