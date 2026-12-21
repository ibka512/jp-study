'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VT = require('../visible-typing-core.js');

// ---------------------------------------------------------------------------
// 1. 纯逻辑测试：visible-typing-core.js
// ---------------------------------------------------------------------------

test('getSegmentCompletionEvents: 仅在非 done -> done 时返回段 index，重复调用返回空，支持一次跨两段与回退', () => {
    const s0 = [
        { index: 0, status: 'active' },
        { index: 1, status: 'pending' },
        { index: 2, status: 'pending' }
    ];
    const s1 = [
        { index: 0, status: 'done' },
        { index: 1, status: 'active' },
        { index: 2, status: 'pending' }
    ];
    const s2 = [
        { index: 0, status: 'done' },
        { index: 1, status: 'done' },
        { index: 2, status: 'active' }
    ];
    const s3 = [
        { index: 0, status: 'done' },
        { index: 1, status: 'done' },
        { index: 2, status: 'done' }
    ];

    assert.deepEqual(VT.getSegmentCompletionEvents(s0, s1), [0]);
    assert.deepEqual(VT.getSegmentCompletionEvents(s1, s1), []);
    assert.deepEqual(VT.getSegmentCompletionEvents(s0, s2), [0, 1]);
    assert.deepEqual(VT.getSegmentCompletionEvents(s1, s3), [1, 2]);
    // 回退跨回段边界（done -> active）不触发完成事件
    assert.deepEqual(VT.getSegmentCompletionEvents(s1, s0), []);
    // 边界空值
    assert.deepEqual(VT.getSegmentCompletionEvents(null, s0), []);
    assert.deepEqual(VT.getSegmentCompletionEvents(s0, null), []);
});

test('shouldPlayRootStamp: 覆盖首轮/重复 × 开关组合', () => {
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: false, stampEnabled: true, stampOnRepeat: false }), true);
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: false, stampEnabled: true, stampOnRepeat: true }), true);
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: true, stampEnabled: true, stampOnRepeat: false }), false);
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: true, stampEnabled: true, stampOnRepeat: true }), true);
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: false, stampEnabled: false, stampOnRepeat: false }), false);
    assert.equal(VT.shouldPlayRootStamp({ isRepeat: true, stampEnabled: false, stampOnRepeat: true }), false);
});

test('buildRootReplaySteps: 3 段总时长 <= 1800ms、400ms 间距递增且末段 + 停留 <= 1800', () => {
    const alignment = VT.alignWordToRoots('abandon', 'a(去、离开)-ban(禁止)-don(给予)');
    assert.ok(alignment);
    const steps = VT.buildRootReplaySteps(alignment);
    assert.equal(steps.length, 3);
    assert.deepEqual(
        steps.map(s => ({ index: s.index, text: s.text, meaning: s.meaning, colorIdx: s.colorIdx })),
        [
            { index: 0, text: 'a', meaning: '去、离开', colorIdx: 0 },
            { index: 1, text: 'ban', meaning: '禁止', colorIdx: 1 },
            { index: 2, text: 'don', meaning: '给予', colorIdx: 2 }
        ]
    );
    assert.deepEqual(steps.map(s => s.delayMs), [0, 400, 800]);
    for (let i = 1; i < steps.length; i++) {
        assert.ok(steps[i].delayMs > steps[i - 1].delayMs, 'delayMs 必须严格递增');
    }
    const last = steps[steps.length - 1];
    assert.ok(last.totalMs <= 1800);
    assert.ok(last.delayMs + (last.holdMs ?? 300) <= 1800);

    // 4 段词同样满足总时长 <= 1800
    const fourSeg = VT.alignWordToRoots('accommodate', 'ac(加强)-com(共同)-mod(模式)-ate(动词后缀)');
    const fourSteps = VT.buildRootReplaySteps(fourSeg);
    assert.equal(fourSteps.length, 4);
    for (let i = 1; i < fourSteps.length; i++) {
        assert.ok(fourSteps[i].delayMs > fourSteps[i - 1].delayMs);
    }
    assert.ok(fourSteps[fourSteps.length - 1].delayMs + (fourSteps[fourSteps.length - 1].holdMs ?? 300) <= 1800);
    assert.deepEqual(VT.buildRootReplaySteps(null), []);
});

test('alignWordToRoots & interlinear helpers: 分段进度、紧凑顿号截断与视口模式判定', () => {
    const alignment = VT.alignWordToRoots('abandon', 'a(去、离开)-ban(禁止)-don(给予)');
    assert.ok(alignment);
    assert.equal(alignment.exact, true);
    assert.equal(alignment.segments.length, 3);
    assert.deepEqual(alignment.charToSegment, [0, 1, 1, 1, 2, 2, 2]);

    // 进度比例：don（start=4, end=7）打 0/1/2/3 字对应 0 / 0.333 / 0.667 / 1
    assert.equal(typeof VT.getSegmentProgressRatio, 'function');
    const donSeg = alignment.segments[2];
    assert.equal(VT.getSegmentProgressRatio(donSeg, 4), 0);
    assert.ok(Math.abs(VT.getSegmentProgressRatio(donSeg, 6) - 2 / 3) < 0.001);
    assert.equal(VT.getSegmentProgressRatio(donSeg, 7), 1);
    assert.equal(VT.getSegmentProgressRatio(donSeg, 2, { completed: true }), 1);

    // 移动端顿号截断
    assert.equal(typeof VT.formatInterlinearGloss, 'function');
    assert.equal(VT.formatInterlinearGloss('去、离开', { compact: false }), '去、离开');
    assert.equal(VT.formatInterlinearGloss('去、离开', { compact: true }), '去');
    assert.equal(VT.formatInterlinearGloss('禁止', { compact: true }), '禁止');

    // 视口模式判定：<420px compact，>=4 段且 <420px（含 390–419px）提前进 compact-focus
    assert.equal(typeof VT.resolveInterlinearMode, 'function');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 1280 }), 'full');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 420 }), 'full');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 419 }), 'compact');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 375 }), 'compact');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 420 }), 'full');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 419 }), 'compact-focus');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 400 }), 'compact-focus');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 380 }), 'compact-focus');
});

// ---------------------------------------------------------------------------
// 2. 净删旧节点 & HTML / CSS 契约测试（节奏 / 60fps / reduced-motion / <420px）
// ---------------------------------------------------------------------------

test('旧架构节点已净删：全库源码不存在 vt-root-caption / vt-root-strip / vt-root-replay 创建或样式代码', () => {
    const sourceFiles = ['app.js', 'ui-motion.js', 'wrongbook-trash.js', 'style.css', 'index.html', 'visible-typing-core.js'];
    for (const rel of sourceFiles) {
        const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.doesNotMatch(content, /vt-root-caption/, `${rel} 不得残留 vt-root-caption`);
        assert.doesNotMatch(content, /vt-root-strip/, `${rel} 不得残留 vt-root-strip`);
        assert.doesNotMatch(content, /vt-root-replay/, `${rel} 不得残留 vt-root-replay`);
    }
});

test('style.css 与 index.html 满足方案二节奏契约、GPU 属性约束、reduced-motion 与 <420px 移动端规则', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

    // 三个设置控件仍存在且默认状态正确
    assert.match(indexHtml, /id="setting-typing-root-stamp"[^>]*checked|checked[^>]*id="setting-typing-root-stamp"/);
    assert.match(indexHtml, /id="setting-typing-root-replay"/);
    assert.match(indexHtml, /id="setting-typing-root-stamp-repeat"/);

    // 核心结构类与固定 28px 旁注槽（零重排，字号 17px 用）
    assert.match(styleCss, /\.vt-seg-col\b/);
    assert.match(styleCss, /\.vt-seg-rule\b/);
    assert.match(styleCss, /\.vt-gloss-slot\s*\{[^}]*min-height:\s*28px/s);
    assert.match(styleCss, /\.vt-brace-rule\b/);
    assert.match(styleCss, /#w-roots\.vt-roots-collapsed/);

    // 四个区间的缓动与时长契约：
    // 1) 0-85ms 字母级：85ms + cubic-bezier(0.23, 1, 0.32, 1)
    assert.match(styleCss, /85ms\s+cubic-bezier\(\s*0\.23\s*,\s*1\s*,\s*0\.32\s*,\s*1\s*\)/);
    // 2) 60-260ms 段级：200ms + cubic-bezier(0.23, 1, 0.32, 1) + 60ms delay
    assert.match(styleCss, /200ms\s+cubic-bezier\(\s*0\.23\s*,\s*1\s*,\s*0\.32\s*,\s*1\s*\)\s+60ms/);
    // 3) 40-220ms 整词级：180ms + cubic-bezier(0.16, 1, 0.3, 1) + 40ms delay（<= 250ms）
    assert.match(styleCss, /180ms\s+cubic-bezier\(\s*0\.16\s*,\s*1\s*,\s*0\.3\s*,\s*1\s*\)\s+40ms/);
    // 4) 80-240ms 余韵：160ms + cubic-bezier(0.32, 0.72, 0, 1) + 80ms delay（<= 250ms）
    assert.match(styleCss, /160ms\s+cubic-bezier\(\s*0\.32\s*,\s*0\.72\s*,\s*0\s*,\s*1\s*\)\s+80ms/);

    // 方案二新增 keyframes 禁止动 width/height/top/left
    const kfNames = ['vtGlossDropIn', 'vtBraceExpand', 'vtMeaningLift', 'vtStatusFadeIn', 'vtReducedFadeIn'];
    for (const name of kfNames) {
        const re = new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`, 'm');
        const m = styleCss.match(re);
        assert.ok(m, `缺少 @keyframes ${name}`);
        assert.doesNotMatch(
            m[1],
            /\b(?:width|height|top|left)\s*:/,
            `@keyframes ${name} 不允许动画化布局属性`
        );
    }

    // reduced-motion 规则：120ms 纯 opacity 淡入 + 2.5px 活动段中线 + 4px 端点 + 4px 左侧竖条 + 括线静态实线
    const rmBlocks = [...styleCss.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/g)].map(m => m[0]);
    const rmBlock = rmBlocks.find(block => block.includes('.vt-gloss-label'));
    assert.ok(rmBlock, '缺少方案二 prefers-reduced-motion: reduce 规则块');
    assert.match(rmBlock, /120ms/);
    assert.match(rmBlock, /2\.5px/);
    assert.match(rmBlock, /4px/);
    assert.match(rmBlock, /vt-brace-rule/);

    // <420px 移动端规则：精确使用 max-width: 419px 与 JS <420 对齐，单词 28px + 旁注 13px + max-width: 4.5em + text-overflow: ellipsis
    const mobileBlocks = [...styleCss.matchAll(/@media\s*\(max-width:\s*419px\)\s*\{[\s\S]*?\n\}/g)].map(m => m[0]);
    const mobileBlock = mobileBlocks.find(block => block.includes('.vt-gloss-label'));
    assert.ok(mobileBlock, '缺少 @media (max-width: 419px) 移动端适配规则块（不得用 420px 产生 1px 偏差）');
    assert.match(mobileBlock, /font-size:\s*28px/);
    assert.match(mobileBlock, /#w-word\.vt-interlinear\s+\.vt-gloss-label\s*\{[^}]*font-size:\s*13px/s, '<420px .vt-gloss-label 字号应降到 13px');
    assert.match(mobileBlock, /max-width:\s*4\.5em/);
    assert.match(mobileBlock, /text-overflow:\s*ellipsis/);

    // 暗色模式：旁注前景色覆写，不再沿用写死的 #1a1714，也不用刺眼纯白
    const darkGlossMatch = styleCss.match(/body\[data-theme="dark"\]\s+\.vt-gloss-label[^{]*\{([^}]+)\}/);
    assert.ok(darkGlossMatch, '缺少暗色模式 body[data-theme="dark"] .vt-gloss-label 覆写规则');
    assert.doesNotMatch(darkGlossMatch[1], /#1a1714/i, '暗色模式旁注不得混入写死的深墨 #1a1714');
    assert.doesNotMatch(darkGlossMatch[1], /(?:#fff(?:fff)?\b|\bwhite\b)/i, '暗色模式旁注不得使用刺眼纯白');
    assert.match(darkGlossMatch[1], /var\(--on-surface/, '暗色模式旁注应混入柔和的主题前景色 var(--on-surface)');
});

// ---------------------------------------------------------------------------
// 3. DOM / 交互行为集成测试（Mock DOM + 真实 app.js & visible-typing-core.js）
// ---------------------------------------------------------------------------

function createMockElement(tagName = 'div', id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
        tagName: tagName.toUpperCase(),
        id,
        hidden: false,
        dataset: {},
        style: {},
        children,
        parentNode: null,
        _innerHTML: '',
        _textContent: '',
        offsetTop: 24,
        offsetWidth: 200,
        disabled: false,
        checked: false,
        value: '',
        classList: {
            add(...names) { names.forEach(n => n && classes.add(n)); },
            remove(...names) { names.forEach(n => classes.delete(n)); },
            toggle(name, force) {
                if (force === undefined) {
                    if (classes.has(name)) { classes.delete(name); return false; }
                    classes.add(name); return true;
                }
                if (force) classes.add(name); else classes.delete(name);
                return Boolean(force);
            },
            contains(name) { return classes.has(name); }
        },
        get className() { return Array.from(classes).join(' '); },
        set className(val) {
            classes.clear();
            String(val || '').split(/\s+/).filter(Boolean).forEach(n => classes.add(n));
        },
        get innerHTML() {
            if (children.length > 0) {
                return children.map(c => `<${c.tagName.toLowerCase()} class="${c.className}">${c.innerHTML}</${c.tagName.toLowerCase()}>`).join('');
            }
            return this._innerHTML;
        },
        set innerHTML(val) {
            children.forEach(c => { c.parentNode = null; });
            children.length = 0;
            this._textContent = '';
            this._innerHTML = String(val ?? '');
        },
        get textContent() {
            if (children.length > 0) {
                return children.map(c => c.textContent).join('');
            }
            return this._textContent || this._innerHTML.replace(/<[^>]+>/g, '');
        },
        set textContent(val) {
            children.forEach(c => { c.parentNode = null; });
            children.length = 0;
            this._textContent = String(val ?? '');
            this._innerHTML = this._textContent;
        },
        get innerText() { return this.textContent; },
        set innerText(val) { this.textContent = val; },
        setAttribute(k, v) {
            attrs.set(k, String(v));
            if (k === 'id') this.id = String(v);
            if (k === 'class') this.className = String(v);
            if (k.startsWith('data-')) {
                const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                this.dataset[camel] = String(v);
            }
        },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        removeAttribute(k) { attrs.delete(k); },
        appendChild(child) {
            if (child.parentNode && child.parentNode.children) {
                const i = child.parentNode.children.indexOf(child);
                if (i !== -1) child.parentNode.children.splice(i, 1);
            }
            child.parentNode = this;
            children.push(child);
            return child;
        },
        insertAdjacentElement(pos, child) {
            if (!this.parentNode) return child;
            const siblings = this.parentNode.children;
            if (child.parentNode && child.parentNode.children) {
                const oldIdx = child.parentNode.children.indexOf(child);
                if (oldIdx !== -1) child.parentNode.children.splice(oldIdx, 1);
            }
            const idx = siblings.indexOf(this);
            child.parentNode = this.parentNode;
            if (pos === 'afterend' && idx !== -1) {
                siblings.splice(idx + 1, 0, child);
            } else {
                siblings.push(child);
            }
            return child;
        },
        remove() {
            if (this.parentNode && this.parentNode.children) {
                const idx = this.parentNode.children.indexOf(this);
                if (idx !== -1) this.parentNode.children.splice(idx, 1);
            }
            this.parentNode = null;
        },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
            const list = listeners.get(type);
            if (!list) return;
            const i = list.indexOf(fn);
            if (i !== -1) list.splice(i, 1);
        },
        dispatchEvent(evt) {
            const list = (listeners.get(evt.type) || []).slice();
            list.forEach(fn => fn(evt));
        },
        click() {
            this._clicked = (this._clicked || 0) + 1;
            this.dispatchEvent({ type: 'click', target: this });
        },
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
        querySelectorAll(sel) {
            const found = [];
            const walk = node => {
                for (const c of node.children) {
                    if (matchesSelector(c, sel)) found.push(c);
                    walk(c);
                }
            };
            walk(this);
            return found;
        }
    };
    return el;
}

function matchesSingleSelector(el, token) {
    if (!el || !token) return false;
    if (token.startsWith('#')) return el.id === token.slice(1);
    const clsMatches = [...token.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map(m => m[1]);
    const attrMatches = [...token.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
    if (clsMatches.length && !clsMatches.every(c => el.classList.contains(c))) return false;
    for (const [, k, v] of attrMatches) {
        const actual = el.getAttribute(k);
        if (actual === null) return false;
        if (v !== undefined && actual !== v) return false;
    }
    return clsMatches.length > 0 || attrMatches.length > 0;
}

function matchesSelector(el, sel) {
    if (!sel) return false;
    const parts = sel.trim().split(/\s+/);
    if (!matchesSingleSelector(el, parts[parts.length - 1])) return false;
    let cur = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
        while (cur && !matchesSingleSelector(cur, parts[i])) {
            cur = cur.parentNode;
        }
        if (!cur) return false;
        cur = cur.parentNode;
    }
    return true;
}

function createVisibleTypingHarness(localPrefs = {}, { innerWidth = 1280, reducedMotion = false } = {}) {
    const localMap = new Map(Object.entries({
        studyVisibleTyping: 'on',
        showRoots: 'true',
        typingRepeatCount: '1',
        autoNextOnTyped: 'false',
        ...localPrefs
    }));
    let nowMs = 1000;
    let nextTimerId = 1;
    const timers = new Map();
    const docListeners = new Map();
    const winListeners = new Map();

    const flashCard = createMockElement('div', 'flash-card');
    const cardBody = createMockElement('div', '');
    cardBody.className = 'flash-card-body';
    const wordEl = createMockElement('div', 'w-word');
    wordEl.className = 'word-main';
    const statusRow = createMockElement('div', 'vt-status-row');
    const rootsEl = createMockElement('div', 'w-roots');
    rootsEl.className = 'roots-row';
    rootsEl.style.display = 'flex';
    const meaningEl = createMockElement('div', 'w-meaning');
    meaningEl.className = 'meaning-row';
    meaningEl.textContent = '放弃；抛弃；遗弃';
    const btnNext = createMockElement('button', 'btn-next');
    const btnFinish = createMockElement('button', 'btn-finish');
    btnFinish.style.display = 'none';
    const btnExitStudy = createMockElement('button', 'btn-exit-study');

    cardBody.appendChild(wordEl);
    cardBody.appendChild(statusRow);
    cardBody.appendChild(rootsEl);
    cardBody.appendChild(meaningEl);
    flashCard.appendChild(cardBody);

    const rootTree = createMockElement('body', 'body');
    rootTree.appendChild(flashCard);
    rootTree.appendChild(btnNext);
    rootTree.appendChild(btnFinish);
    rootTree.appendChild(btnExitStudy);

    const findById = (node, id) => {
        if (node.id === id) return node;
        for (const c of node.children) {
            const hit = findById(c, id);
            if (hit) return hit;
        }
        return null;
    };

    const normalizeEvent = evt => {
        const e = Object.assign({
            defaultPrevented: false,
            propagationStopped: false,
            immediatePropagationStopped: false
        }, evt);
        const origPrevent = e.preventDefault;
        e.preventDefault = function () {
            this.defaultPrevented = true;
            if (typeof origPrevent === 'function') origPrevent.call(this);
        };
        const origStop = e.stopPropagation;
        e.stopPropagation = function () {
            this.propagationStopped = true;
            if (typeof origStop === 'function') origStop.call(this);
        };
        const origStopImm = e.stopImmediatePropagation;
        e.stopImmediatePropagation = function () {
            this.propagationStopped = true;
            this.immediatePropagationStopped = true;
            if (typeof origStopImm === 'function') origStopImm.call(this);
        };
        return e;
    };

    const documentMock = {
        documentElement: { dataset: {} },
        getElementById: id => findById(rootTree, id),
        querySelector: sel => rootTree.querySelector(sel),
        querySelectorAll: sel => rootTree.querySelectorAll(sel),
        createElement: tag => createMockElement(tag),
        addEventListener(type, fn, opts) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push({ fn, capture: Boolean(opts && (opts === true || opts.capture)) });
        },
        removeEventListener(type, fn, opts) {
            const list = docListeners.get(type);
            if (!list) return;
            const capture = Boolean(opts && (opts === true || opts.capture));
            const idx = list.findIndex(item => item.fn === fn && (opts === undefined || item.capture === capture));
            if (idx !== -1) list.splice(idx, 1);
        },
        dispatchEvent(evt) {
            const e = normalizeEvent(evt);
            const list = (docListeners.get(e.type) || []).slice();
            const captureList = list.filter(item => item.capture);
            const bubbleList = list.filter(item => !item.capture);
            for (const item of captureList) {
                item.fn(e);
                if (e.immediatePropagationStopped) return e;
            }
            if (e.propagationStopped) return e;
            for (const item of bubbleList) {
                item.fn(e);
                if (e.immediatePropagationStopped) return e;
            }
            return e;
        },
        dispatchDocEvent(evt) {
            return this.dispatchEvent(evt);
        },
        head: { appendChild() {} }
    };

    const context = vm.createContext({
        console,
        structuredClone,
        TextDecoder,
        setTimeout(fn, delay = 0) {
            const id = nextTimerId++;
            timers.set(id, { id, fn, runAt: nowMs + Math.max(0, Number(delay) || 0) });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        crypto: require('node:crypto').webcrypto,
        navigator: {},
        innerWidth,
        localStorage: {
            getItem: k => (localMap.has(k) ? localMap.get(k) : null),
            setItem: (k, v) => localMap.set(k, String(v)),
            removeItem: k => localMap.delete(k)
        },
        idbKeyval: {
            async get() { return undefined; },
            async set() {},
            async del() {}
        },
        CustomEvent: class { constructor(type) { this.type = type; } },
        addEventListener(type, fn) {
            if (!winListeners.has(type)) winListeners.set(type, []);
            winListeners.get(type).push(fn);
        },
        removeEventListener(type, fn) {
            const list = winListeners.get(type);
            if (!list) return;
            const idx = list.indexOf(fn);
            if (idx !== -1) list.splice(idx, 1);
        },
        dispatchEvent(evt) {
            const e = normalizeEvent(evt);
            const list = (winListeners.get(e.type) || []).slice();
            for (const fn of list) {
                fn(e);
                if (e.immediatePropagationStopped) break;
            }
            return e;
        },
        matchMedia: q => ({
            matches: Boolean(reducedMotion && String(q || '').includes('prefers-reduced-motion'))
        }),
        getComputedStyle: el => ({ display: el?.style?.display || 'flex' }),
        document: documentMock
    });
    context.window = context;
    vm.runInContext('Date.now = () => __mockNow();', Object.assign(context, { __mockNow: () => nowMs }));

    for (const file of [
        'data.js', 'english-data.js', 'wordbanks/assets.js', 'wordbank-loader.js',
        'core-utils.js', 'settings-store.js', 'study-card-viewmodel.js',
        'visible-typing-core.js', 'haptics.js', 'rote-learning-core.js',
        'vendor/ts-fsrs.umd.js', 'fsrs-scheduler.js', 'notification-planner.js',
        'root-family-notes-data.js', 'wordbanks/word-sets.js', 'app.js', 'ui-motion.js', 'wrongbook-trash.js'
    ]) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
    }

    const VisibleTypingUI = vm.runInContext('VisibleTypingUI', context);
    const Hardware = vm.runInContext('Hardware', context);
    const hapticsLog = [];
    const soundsLog = [];
    Hardware.haptic = type => { hapticsLog.push(type); };
    Hardware.playSound = (type, opts) => { soundsLog.push({ type, opts }); };
    Hardware.speakWord = () => {};

    const advanceTimers = ms => {
        const target = nowMs + ms;
        while (true) {
            let next = null;
            for (const t of timers.values()) {
                if (t.runAt <= target && (!next || t.runAt < next.runAt)) {
                    next = t;
                }
            }
            if (!next) break;
            timers.delete(next.id);
            nowMs = next.runAt;
            next.fn();
        }
        nowMs = target;
    };

    // 模拟 app.js 真实冒泡层学习区键盘分发，保证所有按键走 document 捕获 -> 冒泡全链路
    documentMock.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            btnExitStudy.click();
            return;
        }
        if (VisibleTypingUI.session) {
            if (e.key === ' ' && VisibleTypingUI.handleSpace(e)) return;
            if (VisibleTypingUI.handleKeydown(e)) return;
        }
        if (e.key === 'Enter' || e.key === 'ArrowRight') {
            if (!btnNext.disabled && btnNext.style.display !== 'none') {
                e.preventDefault();
                btnNext.click();
            }
        }
    });

    const typeKey = key => documentMock.dispatchEvent({
        type: 'keydown',
        key,
        code: key === 'Backspace'
            ? 'Backspace'
            : (key === ' ' ? 'Space' : (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : key))
    });

    return {
        VisibleTypingUI,
        window: context,
        document: documentMock,
        winListeners,
        flashCard,
        wordEl,
        rootsEl,
        meaningEl,
        statusRow,
        btnNext,
        btnExitStudy,
        timers,
        hapticsLog,
        soundsLog,
        localMap,
        advanceTimers,
        typeKey
    };
}

test('方案二旁注槽结构与折叠规则：每段一个 .vt-gloss-slot，未完成为空、完成后=meaning；跟打折叠 #w-roots、detach/关开关恢复', () => {
    const h = createVisibleTypingHarness();
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };

    const attached = h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(attached, true);

    // 1. 不存在旧节点
    assert.equal(h.document.getElementById('vt-root-strip'), null);
    assert.equal(h.document.getElementById('vt-root-caption'), null);
    assert.equal(h.document.getElementById('vt-root-replay'), null);

    // 2. 跟打期间折叠 #w-roots
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), true, '跟打期间应折叠 #w-roots');
    assert.equal(h.rootsEl.style.display, 'none', '跟打期间 #w-roots 应隐藏');

    // 3. 字-注一体结构：3 个 .vt-seg-col，每段一个 .vt-gloss-slot 且未完成时为空
    const cols = h.wordEl.querySelectorAll('.vt-seg-col');
    const slots = h.wordEl.querySelectorAll('.vt-gloss-slot');
    assert.equal(cols.length, 3);
    assert.equal(slots.length, 3);
    slots.forEach((slot, i) => {
        assert.equal(slot.textContent.trim(), '', `初始第 ${i} 段旁注槽必须为空，不剧透`);
    });

    // 4. 打完第 0 段 'a'：第 0 段旁注槽 = '去、离开'，中线 scaleX(1)，其余槽仍为空
    h.typeKey('a');
    assert.equal(slots[0].textContent.trim(), '去、离开');
    assert.equal(slots[1].textContent.trim(), '');
    assert.equal(slots[2].textContent.trim(), '');
    assert.equal(cols[0].classList.contains('is-ink-peak'), true, '刚完成段应进入渗墨态');
    assert.ok(h.hapticsLog.includes('selection'), '首轮段完成应触发 selection 触感');

    // 5. 第 1 段拼错 'z'：中线变红（.is-wrong），旁注不出现
    const hapticsBeforeWrong = h.hapticsLog.length;
    h.typeKey('z');
    assert.equal(cols[1].classList.contains('is-wrong'), true, '拼错段应标记 is-wrong');
    assert.equal(slots[1].textContent.trim(), '', '拼错段不得显示旁注');
    assert.equal(h.hapticsLog.length, hapticsBeforeWrong, '拼错不触发段完成触感');

    // 6. 退格清错字并退回第 0 段边界再重打 'a'：不重复落印
    h.typeKey('Backspace');
    h.typeKey('Backspace');
    assert.equal(slots[0].textContent.trim(), '', '回退后未完成段旁注清空');
    const hapticsBeforeRetype = h.hapticsLog.length;
    h.typeKey('a');
    assert.equal(slots[0].textContent.trim(), '去、离开', '重打完成后旁注恢复显示');
    assert.equal(h.hapticsLog.length, hapticsBeforeRetype, '退格跨回边界后重打不得重复落印/震动');
    const gloss0 = slots[0].querySelector('.vt-gloss-label');
    assert.equal(gloss0.classList.contains('is-entering'), false, '重打已完成过的段不应重复播放落印动效');

    // 7. 打完剩余字母 'bandon'：三段旁注齐备 + 辞书汇总括线 + 释义微托 + 余韵退墨
    for (const ch of 'bandon') h.typeKey(ch);
    assert.equal(slots[0].textContent.trim(), '去、离开');
    assert.equal(slots[1].textContent.trim(), '禁止');
    assert.equal(slots[2].textContent.trim(), '给予');
    const braceWrap = h.document.getElementById('vt-brace-wrap');
    assert.ok(braceWrap, '整词完成后应存在辞书汇总括线容器 #vt-brace-wrap');
    assert.equal(braceWrap.classList.contains('is-complete'), true, '整词完成后括线应进入 is-complete');
    assert.equal(h.meaningEl.classList.contains('vt-meaning-lift'), true, '整词完成后 #w-meaning 应轻托呼应');

    // 余韵阶段 680-1100ms 退去段底色
    h.advanceTimers(1150);
    assert.equal(cols[2].classList.contains('is-ink-peak'), false, '余韵结束后应退净段底色');

    // 8. 关闭 typingRootStamp 后重渲染应恢复 #w-roots 显示
    h.localMap.set('typingRootStamp', 'false');
    h.VisibleTypingUI.render();
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), false, '关闭开关后应取消折叠 #w-roots');
    assert.equal(h.rootsEl.style.display, 'flex', '关闭开关后 #w-roots 应恢复 flex 显示');
    assert.equal(h.wordEl.querySelectorAll('.vt-gloss-slot').length, 0, '关闭开关后旁注槽不出现');

    // 9. 重新开启并 detach：清空所有定时器与新增节点且恢复 #w-roots
    h.localMap.set('typingRootStamp', 'true');
    h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(h.rootsEl.style.display, 'none');
    h.VisibleTypingUI.detach();
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), false, 'detach 后必须恢复 #w-roots');
    assert.equal(h.rootsEl.style.display, 'flex', 'detach 后 #w-roots 必须恢复原显示值');
    assert.equal(h.document.getElementById('vt-brace-wrap'), null, 'detach 后应移除 #vt-brace-wrap');
    assert.equal(h.document.getElementById('vt-gloss-focus'), null, 'detach 后应移除 #vt-gloss-focus');
    assert.equal(h.meaningEl.classList.contains('vt-meaning-lift'), false);
    assert.equal(h.timers.size, 0, 'detach 后不得残留定时器');
});

test('方案二重复轮次：第 2 遍默认只更新中线与旁注不落印，开启 typingRootStampOnRepeat 后才落印', () => {
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };

    // 1. typingRootStampOnRepeat = false（默认）
    const h1 = createVisibleTypingHarness({ typingRepeatCount: '2', typingRootStampOnRepeat: 'false' });
    h1.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') h1.typeKey(ch);
    const round1Haptics = h1.hapticsLog.filter(x => x === 'selection').length;
    assert.ok(round1Haptics >= 2);

    h1.advanceTimers(400);
    h1.typeKey('a');
    assert.equal(h1.hapticsLog.filter(x => x === 'selection').length, round1Haptics, '第 2 遍默认不播段完成触感');
    const col0 = h1.wordEl.querySelectorAll('.vt-seg-col')[0];
    const label0 = col0.querySelector('.vt-gloss-label');
    assert.equal(label0.textContent.trim(), '去、离开', '第 2 遍旁注文本照常更新');
    assert.equal(label0.classList.contains('is-entering'), false, '第 2 遍默认不播落印动效');
    assert.equal(col0.classList.contains('is-ink-peak'), false, '第 2 遍默认不播段底渗墨');

    // 2. typingRootStampOnRepeat = true
    const h2 = createVisibleTypingHarness({ typingRepeatCount: '2', typingRootStampOnRepeat: 'true' });
    h2.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') h2.typeKey(ch);
    const r1Count = h2.hapticsLog.filter(x => x === 'selection').length;
    h2.advanceTimers(400);
    h2.typeKey('a');
    assert.ok(h2.hapticsLog.filter(x => x === 'selection').length > r1Count, '开启重复落印后第 2 遍应触发段触感');
    const col0Repeat = h2.wordEl.querySelectorAll('.vt-seg-col')[0];
    assert.equal(col0Repeat.querySelector('.vt-gloss-label').classList.contains('is-entering'), true, '开启重复落印后应播落印动效');
});

test('方案二边界条件：无 roots / <2 段 / showRoots=false / 多词短语 / typingRootStamp=false 均不启用旁注且不折叠 #w-roots', () => {
    const cases = [
        { prefs: {}, word: { _id: 'w1', word: 'apple', lang: 'en' } },
        { prefs: {}, word: { _id: 'w2', word: 'book', lang: 'en', roots: 'book(书)' } },
        { prefs: { showRoots: 'false' }, word: { _id: 'w3', word: 'abandon', lang: 'en', roots: 'a(去)-ban(禁)-don(给)' } },
        { prefs: {}, word: { _id: 'w4', word: 'give up', lang: 'en', roots: 'give(给)-up(上)' } },
        { prefs: { typingRootStamp: 'false' }, word: { _id: 'w5', word: 'abandon', lang: 'en', roots: 'a(去)-ban(禁)-don(给)' } }
    ];

    for (const c of cases) {
        const h = createVisibleTypingHarness(c.prefs);
        h.VisibleTypingUI.attach(c.word, { mode: 'pendulum', displayMode: 'all' });
        assert.equal(h.wordEl.querySelectorAll('.vt-gloss-slot').length, 0, `${c.word._id} 不应渲染旁注槽`);
        assert.equal(h.document.getElementById('vt-brace-wrap'), null, `${c.word._id} 不应渲染括线`);
        assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), false, `${c.word._id} 不得折叠 #w-roots`);
        for (const ch of c.word.word) h.typeKey(ch);
        assert.equal(h.hapticsLog.filter(x => x === 'selection').length, 0, `${c.word._id} 不应触发词根段触感`);
    }
});

test('方案二原位回放（无浮层）：按 400ms 逐段重播旁注 + 括线扫一次，总时长 <= 1.8s，任意键跳过且协同自动下一个', () => {
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };

    // 1. 完整播放期间不提前自动切词，播完 <= 1800ms 后自动切词
    const h1 = createVisibleTypingHarness({ typingRootReplay: 'true', autoNextOnTyped: 'true' });
    h1.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') h1.typeKey(ch);
    assert.equal(h1.document.getElementById('vt-root-replay'), null, '不得创建旧浮层 #vt-root-replay');
    assert.equal(h1.wordEl.classList.contains('vt-replaying'), true, '原位回放应在 #w-word 上激活 vt-replaying');

    const cols = h1.wordEl.querySelectorAll('.vt-seg-col');
    h1.advanceTimers(10);
    assert.equal(cols[0].classList.contains('is-replay-lit'), true, '0ms 时第 0 段应亮起');
    h1.advanceTimers(400);
    assert.equal(cols[1].classList.contains('is-replay-lit'), true, '400ms 时第 1 段应亮起');
    h1.advanceTimers(400);
    assert.equal(cols[2].classList.contains('is-replay-lit'), true, '800ms 时第 2 段应亮起');
    assert.equal(h1.btnNext._clicked || 0, 0, '回放未结束时不得提前自动切词');

    h1.advanceTimers(350);
    const brace = h1.document.getElementById('vt-brace-wrap');
    assert.equal(brace.classList.contains('is-replay-sweep'), true, '末段亮完后括线应扫一次');

    h1.advanceTimers(900);
    assert.equal(h1.wordEl.classList.contains('vt-replaying'), false, '回放总时长 <= 1.8s 应结束并清理');
    assert.equal(h1.btnNext._clicked, 1, '回放结束后应自动切下一张卡');

    // 2. 任意按键立即跳过回放并允许继续自动切词
    const h2 = createVisibleTypingHarness({ typingRootReplay: 'true', autoNextOnTyped: 'true' });
    h2.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') h2.typeKey(ch);
    assert.equal(h2.wordEl.classList.contains('vt-replaying'), true);
    h2.document.dispatchDocEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(h2.wordEl.classList.contains('vt-replaying'), false, '任意按键应立即跳过原位回放');
    h2.advanceTimers(350);
    assert.equal(h2.btnNext._clicked, 1, '跳过后自动切词应正常推进');
});

test('方案二移动端适配（<420px 顿号截断；>=4 段且 <390px 居中单条焦点）与 stem-change 近似对齐', () => {
    // 1. <420px（375px）3 段词：旁注按顿号取第一个主释义词
    const hCompact = createVisibleTypingHarness({}, { innerWidth: 375 });
    const abandon = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    hCompact.VisibleTypingUI.attach(abandon, { mode: 'pendulum', displayMode: 'all' });
    hCompact.typeKey('a');
    const compactSlots = hCompact.wordEl.querySelectorAll('.vt-gloss-slot');
    assert.equal(compactSlots[0].textContent.trim(), '去', '<420px 应按顿号截断只显示首个主释义词');

    // 2. >=4 段词且 <390px（375px）：仅居中显示刚完成段的 token · meaning，其余段只留彩色中线
    const hFocus = createVisibleTypingHarness({}, { innerWidth: 375 });
    const fourWord = {
        _id: 'en_accommodate',
        word: 'accommodate',
        lang: 'en',
        roots: 'ac(加强)-com(共同)-mod(模式)-ate(动词后缀)'
    };
    hFocus.VisibleTypingUI.attach(fourWord, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(hFocus.wordEl.classList.contains('vt-interlinear-focus'), true);
    for (const ch of 'ac') hFocus.typeKey(ch);
    const focusEl = hFocus.document.getElementById('vt-gloss-focus');
    assert.ok(focusEl, '<390px 且 >=4 段应显示居中单行焦点旁注 #vt-gloss-focus');
    assert.equal(focusEl.textContent.trim(), 'ac · 加强');
    hFocus.wordEl.querySelectorAll('.vt-gloss-slot').forEach(slot => {
        assert.equal(slot.textContent.trim(), '', 'compact-focus 模式下各列旁注槽应留空，仅留彩色中线');
    });
    for (const ch of 'com') hFocus.typeKey(ch);
    assert.equal(focusEl.textContent.trim(), 'com · 共同', '完成下一段后焦点旁注应切换为当前刚完成段');

    // 3. stem-change 近似对齐（exact=false）照常工作
    const hFuzzy = createVisibleTypingHarness();
    const academic = { _id: 'en_academic', word: 'academic', lang: 'en', roots: 'academy(学院)-ic(形容词后缀)' };
    hFuzzy.VisibleTypingUI.attach(academic, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(hFuzzy.VisibleTypingUI.rootAlignment.exact, false);
    for (const ch of 'academ') hFuzzy.typeKey(ch);
    assert.equal(hFuzzy.wordEl.querySelectorAll('.vt-gloss-slot')[0].textContent.trim(), '学院');
});

test('跟打动效只认系统「减弱动态效果」，不受数据集 input=keyboard 影响（回归：动效曾被全局 isMotionReduced 静默关闭）', async () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

    assert.match(appJs, /_isTypingMotionReduced\(\)\s*\{/, '应有跟打专用的动效判定函数');
    assert.match(
        appJs,
        /_isTypingMotionReduced\(\)\s*\{[\s\S]*?matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches[\s\S]*?\}/,
        '跟打判定只应依据系统减弱动态设置'
    );
    assert.doesNotMatch(
        appJs,
        /const reduced = isMotionReduced\(\);/,
        '盖章路径不得再使用全局 isMotionReduced（键盘输入时恒为 true）'
    );
    assert.doesNotMatch(
        appJs,
        /triggerShake\(\)\s*\{[\s\S]{0,200}?isMotionReduced\(\)/,
        '错误抖动不得再被全局 isMotionReduced 关闭'
    );

    // 行为验证：经由 document 捕获链派发按键，dataset.input 被置为 keyboard 后渗墨态仍落到 DOM
    const h = createVisibleTypingHarness();
    h.VisibleTypingUI.attach({ _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去)-ban(禁止)-don(给予)' }, { mode: 'pendulum', displayMode: 'all' });
    h.typeKey('a');
    assert.equal(h.document.documentElement.dataset.input, 'keyboard', 'typeKey 必须经由 document 捕获监听将 dataset.input 设为 keyboard');
    assert.equal(
        h.document.querySelectorAll('.is-ink-peak').length,
        1,
        '键盘输入后应立即出现段级渗墨态（此前被静默跳过）'
    );
});

test('P1-8: reducedMotion=true 时不出现 is-ink-peak 与 vt-shake，旁注仍正常显示', () => {
    const h = createVisibleTypingHarness({}, { reducedMotion: true });
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });

    h.typeKey('a');
    const cols = h.wordEl.querySelectorAll('.vt-seg-col');
    const slots = h.wordEl.querySelectorAll('.vt-gloss-slot');
    assert.equal(slots[0].textContent.trim(), '去、离开', 'reduced-motion 下旁注仍应显示');
    assert.equal(cols[0].classList.contains('is-ink-peak'), false, 'reduced-motion 下不得出现 is-ink-peak');
    assert.equal(cols[0].classList.contains('is-ink-fade'), false, 'reduced-motion 下不得出现 is-ink-fade');

    h.typeKey('z');
    assert.equal(h.wordEl.classList.contains('vt-shake'), false, 'reduced-motion 下拼错不得触发抖动');
});

test('P1-4: 整词打完后触发 cloze 重打（resetRoundState）会归零括线与完成态、清空 _stampedSegIndices 并重新播印章', () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    // 确认例句 cloze 点击与重复定时器两处统一调用 resetRoundState
    assert.match(
        appJs,
        /w-example-box'\)\?\.addEventListener\('click'[\s\S]{0,450}?VisibleTypingUI\.resetRoundState\(/,
        'w-example-box cloze 点击事件必须调用 VisibleTypingUI.resetRoundState'
    );

    const h = createVisibleTypingHarness();
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') h.typeKey(ch);

    const braceWrap = h.document.getElementById('vt-brace-wrap');
    assert.equal(braceWrap.classList.contains('is-complete'), true);
    assert.equal(h.meaningEl.classList.contains('vt-meaning-lift'), true);
    assert.equal(h.VisibleTypingUI._stampedSegIndices.size, 3);

    // 触发 cloze 重打
    assert.equal(typeof h.VisibleTypingUI.resetRoundState, 'function', '应提供 VisibleTypingUI.resetRoundState');
    h.VisibleTypingUI.resetRoundState({ isRepeat: false });

    assert.equal(braceWrap.classList.contains('is-complete'), false, '重打后括线 is-complete 必须归零');
    assert.equal(h.meaningEl.classList.contains('vt-meaning-lift'), false, '重打后 #w-meaning.vt-meaning-lift 必须归零');
    assert.equal(h.statusRow.classList.contains('vt-status-afterglow'), false, '重打后状态行余韵类必须归零');
    assert.equal(h.VisibleTypingUI._stampedSegIndices.size, 0, '重打后 _stampedSegIndices 必须清空');
    assert.equal(h.VisibleTypingUI._wordCompleteAnimated, false);

    // 再敲同一段 'a' 应重新播印章与触感
    const hapticsBefore = h.hapticsLog.filter(x => x === 'selection').length;
    h.typeKey('a');
    const cols = h.wordEl.querySelectorAll('.vt-seg-col');
    const label0 = cols[0].querySelector('.vt-gloss-label');
    assert.equal(cols[0].classList.contains('is-ink-peak'), true, 'cloze 重打同一段应重新进入渗墨态');
    assert.equal(label0.classList.contains('is-entering'), true, 'cloze 重打同一段应重新播放落印动效');
    assert.equal(h.hapticsLog.filter(x => x === 'selection').length, hapticsBefore + 1, 'cloze 重打同一段应重新触发 selection 触感');
});

test('P1-5: displayMode="word" 遮盖释义模式下不剧透旁注文本，旁注槽占位 28px 且进度线照常推进', () => {
    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    assert.match(styleCss, /\.vt-gloss-slot\s*\{[^}]*height:\s*28px/s, '旁注槽应维持 28px 占位防跳动');

    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    const h = createVisibleTypingHarness();
    const attached = h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'word' });
    assert.equal(attached, true);
    assert.equal(h.VisibleTypingUI.displayMode, 'word', 'attach() 必须记录 displayMode');

    h.typeKey('a');
    const cols = h.wordEl.querySelectorAll('.vt-seg-col');
    const slots = h.wordEl.querySelectorAll('.vt-gloss-slot');
    assert.equal(slots.length, 3, '旁注槽必须保持占位');
    const label0 = slots[0].querySelector('.vt-gloss-label');
    assert.ok(!label0 || label0.textContent.trim() === '', 'displayMode="word" 下不得输出 .vt-gloss-label 释义');
    assert.equal(slots[0].textContent.trim(), '', 'displayMode="word" 下旁注槽文本必须为空');

    const ruleFill0 = cols[0].querySelector('.vt-seg-rule-fill');
    assert.ok(ruleFill0, '进度线节点必须存在');
    assert.equal(ruleFill0.style.transform, 'scaleX(1)', '敲完第 0 段后进度线必须推至 scaleX(1)');

    // compact-focus 模式在 displayMode="word" 下也不得在焦点槽泄露释义
    const hFocus = createVisibleTypingHarness({}, { innerWidth: 375 });
    const fourWord = {
        _id: 'en_accommodate',
        word: 'accommodate',
        lang: 'en',
        roots: 'ac(加强)-com(共同)-mod(模式)-ate(动词后缀)'
    };
    hFocus.VisibleTypingUI.attach(fourWord, { mode: 'pendulum', displayMode: 'word' });
    for (const ch of 'ac') hFocus.typeKey(ch);
    const focusEl = hFocus.document.getElementById('vt-gloss-focus');
    assert.equal(focusEl ? focusEl.textContent.trim() : '', '', 'compact-focus 在 word 模式下不得泄露词根释义');
});

test('P2-3: formatInterlinearGloss 兼容 /、；、; 截断，连续 render 不重复写 statusRow.innerHTML 与 node.className，且无重复兜底', () => {
    // 1. 分隔符截断兼容 /、；、;
    assert.equal(VT.formatInterlinearGloss('去/离开', { compact: true }), '去');
    assert.equal(VT.formatInterlinearGloss('去；离开', { compact: true }), '去');
    assert.equal(VT.formatInterlinearGloss('去;离开', { compact: true }), '去');
    assert.equal(VT.formatInterlinearGloss('去/离开', { compact: false }), '去/离开');

    // 2. VisibleTypingUI 源码不再手写 typeof VISIBLE_TYPING.* === 'function' 兜底
    const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const vtStart = appJs.indexOf('const VisibleTypingUI = {');
    const vtEnd = appJs.indexOf('const View = {', vtStart);
    const vtBlock = appJs.slice(vtStart, vtEnd);
    assert.doesNotMatch(
        vtBlock,
        /typeof\s+VISIBLE_TYPING\.[a-zA-Z0-9_]+\s*[!=]==?\s*'function'/,
        'VisibleTypingUI 入口已守卫 VISIBLE_TYPING，不应再写重复 typeof 兜底'
    );

    // 3. 同一 snap 连续 render 两次不再写入 statusRow.innerHTML 与 .vt-char node.className
    const h = createVisibleTypingHarness();
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });

    const origStatusDesc = Object.getOwnPropertyDescriptor(h.statusRow, 'innerHTML');
    let statusWrites = 0;
    Object.defineProperty(h.statusRow, 'innerHTML', {
        get() { return origStatusDesc.get.call(this); },
        set(val) { statusWrites++; return origStatusDesc.set.call(this, val); },
        configurable: true
    });

    const firstCharNode = h.wordEl.querySelector('.vt-char');
    const origClassDesc = Object.getOwnPropertyDescriptor(firstCharNode, 'className');
    let classWrites = 0;
    Object.defineProperty(firstCharNode, 'className', {
        get() { return origClassDesc.get.call(this); },
        set(val) { classWrites++; return origClassDesc.set.call(this, val); },
        configurable: true
    });

    // 同一 snap 连续 render 两次，应 0 次写 innerHTML 与 0 次写 className
    h.VisibleTypingUI.render();
    h.VisibleTypingUI.render();
    assert.equal(statusWrites, 0, '同一 snap 连续 render 不应重复写 statusRow.innerHTML');
    assert.equal(classWrites, 0, '同一 snap 连续 render 不应重复写字符节点 className');
});

test('P2-5: 回放期间按 Space / Enter / Escape 跳过必须 preventDefault + stopPropagation 且不触发下一个词或退出', () => {
    const word = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    for (const key of [' ', 'Enter', 'Escape']) {
        const h = createVisibleTypingHarness({ typingRootReplay: 'true', autoNextOnTyped: 'false', spaceCooldownTime: '0' });
        h.VisibleTypingUI.attach(word, { mode: 'pendulum', displayMode: 'all' });
        for (const ch of 'abandon') h.typeKey(ch);
        assert.equal(h.wordEl.classList.contains('vt-replaying'), true, `${key}: 应进入回放态`);

        // 推进一点时间确保即便没有冷却，Space 也不应穿透到 handleSpace 翻页
        h.advanceTimers(100);
        const evt = h.document.dispatchEvent({
            type: 'keydown',
            key,
            code: key === ' ' ? 'Space' : key
        });
        assert.equal(h.wordEl.classList.contains('vt-replaying'), false, `${key}: 应立即跳过回放`);
        assert.equal(evt.defaultPrevented, true, `${key}: 跳过回放必须 preventDefault()`);
        assert.equal(evt.propagationStopped, true, `${key}: 跳过回放必须 stopPropagation()`);
        assert.equal(h.btnNext._clicked || 0, 0, `${key}: 跳过回放不得顺带触发下一个词`);
        assert.equal(h.btnExitStudy._clicked || 0, 0, `${key}: 跳过回放不得顺带退出学习区`);
    }
});

test('P1-6: 短列标记、跨越 420/390 断点防抖 resize 重排与 detach 解绑、compact-focus 原位回放刷新焦点槽', () => {
    const fourWord = {
        _id: 'en_accommodate',
        word: 'accommodate',
        lang: 'en',
        roots: 'ac(加强)-com(共同)-mod(模式)-ate(动词后缀)'
    };

    // 1. 短列（1-2 字母段）标记 .is-short-seg；防抖 resize 跨越 420 断点时自动切到 compact-focus，detach 时解绑
    const h = createVisibleTypingHarness({}, { innerWidth: 1280 });
    h.VisibleTypingUI.attach(fourWord, { mode: 'pendulum', displayMode: 'all' });
    const initialCols = h.wordEl.querySelectorAll('.vt-seg-col');
    assert.equal(initialCols[0].classList.contains('is-short-seg'), true, '2 字母段 ac 应标记 is-short-seg 防撞');
    assert.equal(initialCols[1].classList.contains('is-short-seg'), false, '3 字母段 com 不应标记 is-short-seg');
    assert.equal(h.wordEl.classList.contains('vt-interlinear-focus'), false, '1280px 初始不应进入 compact-focus');
    assert.equal((h.winListeners.get('resize') || []).length, 1, 'attach 后应注册 resize 监听');

    // 先打完第 0 段，再缩小视口至 405px（390-419px 且 >=4 段 -> 提前进 compact-focus）
    for (const ch of 'ac') h.typeKey(ch);
    h.window.innerWidth = 405;
    h.window.dispatchEvent({ type: 'resize' });
    // 防抖未到期前尚未切换
    assert.equal(h.wordEl.classList.contains('vt-interlinear-focus'), false, 'resize 应有防抖，不得同步立即重排');
    h.advanceTimers(180);
    assert.equal(h.wordEl.classList.contains('vt-interlinear-focus'), true, '跨越 420 断点（405px，4 段）防抖后应切入 compact-focus');
    const focusAfterResize = h.document.getElementById('vt-gloss-focus');
    assert.ok(focusAfterResize, '切入 compact-focus 后应创建 #vt-gloss-focus');
    assert.equal(focusAfterResize.textContent.trim(), 'ac · 加强');

    // 再拉回 500px，跨越 420 断点恢复 full
    h.window.innerWidth = 500;
    h.window.dispatchEvent({ type: 'resize' });
    h.advanceTimers(180);
    assert.equal(h.wordEl.classList.contains('vt-interlinear-focus'), false, '拉回 >=420px 应退出 compact-focus');
    assert.equal(h.document.getElementById('vt-gloss-focus'), null, '退出 compact-focus 后应移除焦点槽');

    // detach 时必须解绑 resize 监听且清空防抖定时器
    h.window.innerWidth = 375;
    h.window.dispatchEvent({ type: 'resize' });
    h.VisibleTypingUI.detach();
    assert.equal((h.winListeners.get('resize') || []).length, 0, 'detach 后必须解绑 resize 监听');
    assert.equal(h.timers.size, 0, 'detach 后不得残留 resize 防抖定时器');

    // 2. compact-focus 模式下原位回放（_playRootReplay）每段切换同步刷新 #vt-gloss-focus
    const hReplay = createVisibleTypingHarness({ typingRootReplay: 'true', autoNextOnTyped: 'false' }, { innerWidth: 400 });
    hReplay.VisibleTypingUI.attach(fourWord, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(hReplay.wordEl.classList.contains('vt-interlinear-focus'), true, '400px 4 段词应直接进入 compact-focus');
    for (const ch of 'accommodate') hReplay.typeKey(ch);
    assert.equal(hReplay.wordEl.classList.contains('vt-replaying'), true, '整词完成后应启动原位回放');

    const focusEl = hReplay.document.getElementById('vt-gloss-focus');
    assert.ok(focusEl, 'compact-focus 回放期间应存在 #vt-gloss-focus');
    // 4 段词 buildRootReplaySteps 间隔：floor((1800-600-300)/3) = 300ms -> 0, 300, 600, 900
    hReplay.advanceTimers(10);
    assert.equal(focusEl.textContent.trim(), 'ac · 加强', '回放第 0 段时焦点槽应切回 ac · 加强');
    hReplay.advanceTimers(300);
    assert.equal(focusEl.textContent.trim(), 'com · 共同', '回放第 1 段时焦点槽应跟随切到 com · 共同');
    hReplay.advanceTimers(300);
    assert.equal(focusEl.textContent.trim(), 'mod · 模式', '回放第 2 段时焦点槽应跟随切到 mod · 模式');
    hReplay.advanceTimers(300);
    assert.equal(focusEl.textContent.trim(), 'ate · 动词后缀', '回放第 3 段时焦点槽应跟随切到 ate · 动词后缀');
});

test('第 17 轮：跟打期间折叠 #w-roots，拼写完成自动展开并按遮罩刷新 .root-bridge，repeat/切词回折叠，边界不误展开', () => {
    const populateRootsDom = (h, { bridgeHidden = true } = {}) => {
        h.rootsEl.innerHTML = '';
        const cap = h.document.createElement('div');
        cap.className = 'root-capsule capsule-0';
        const rText = h.document.createElement('span');
        rText.className = 'r-text';
        rText.dataset.real = 'a';
        rText.textContent = 'a';
        const rMean = h.document.createElement('span');
        rMean.className = 'r-mean';
        rMean.dataset.real = '去、离开';
        rMean.textContent = '去、离开';
        cap.appendChild(rText);
        cap.appendChild(rMean);
        const bridge = h.document.createElement('div');
        bridge.className = 'root-bridge is-extended';
        bridge.textContent = '离开并放弃 → 遗弃';
        bridge.hidden = bridgeHidden;
        h.rootsEl.appendChild(cap);
        h.rootsEl.appendChild(bridge);
        return { rText, rMean, bridge };
    };

    const abandon = { _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去、离开)-ban(禁止)-don(给予)' };
    const absolute = { _id: 'en_absolute', word: 'absolute', lang: 'en', roots: 'ab(离去)-solute(松开)' };

    // 1. 词/义双面可见：未完成折叠 → 完成后自动展开且 .root-bridge 恢复可见，行间注保持完整
    const h = createVisibleTypingHarness();
    const dom1 = populateRootsDom(h, { bridgeHidden: true });
    h.VisibleTypingUI.attach(abandon, { mode: 'pendulum', displayMode: 'all' });

    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), true, '未完成时 #w-roots 应折叠');
    assert.equal(h.rootsEl.style.display, 'none', '未完成时 #w-roots 应为 display: none');
    assert.equal(h.rootsEl.hidden, true);

    for (const ch of 'abando') h.typeKey(ch);
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), true, '最后一个字母未敲完前保持折叠');
    assert.equal(h.rootsEl.style.display, 'none');

    h.typeKey('n');
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), false, '拼写完成后应自动取消折叠 #w-roots');
    assert.equal(h.rootsEl.style.display, 'flex', '拼写完成后应恢复原 display: flex');
    assert.equal(h.rootsEl.hidden, false);
    assert.equal(h.rootsEl.classList.contains('vt-roots-revealed'), true, '拼写完成后应附加轻显现类名');
    assert.equal(dom1.bridge.hidden, false, '双面可见时展开后应通过 syncRootsDisplay 显示 .root-bridge');
    assert.equal(dom1.rText.textContent, 'a');
    assert.equal(dom1.rMean.textContent, '去、离开');
    assert.equal(h.wordEl.querySelectorAll('.vt-gloss-slot').length, 3, '完成后行间注应保持原样');

    // 2. 重来一轮（resetRoundState）与切下一词（attach）回到折叠态
    h.VisibleTypingUI.resetRoundState({ isRepeat: false });
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), true, '重来一轮后应回到折叠态');
    assert.equal(h.rootsEl.style.display, 'none');
    assert.equal(h.rootsEl.classList.contains('vt-roots-revealed'), false);

    for (const ch of 'abandon') h.typeKey(ch);
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), false, '重打完成后应再次自动展开');

    h.VisibleTypingUI.attach(absolute, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(h.rootsEl.classList.contains('vt-roots-collapsed'), true, '切下一词后应回到折叠态');
    assert.equal(h.rootsEl.style.display, 'none');

    // 3. 遮罩态（释义为 ■■■）：完成后展开仍须隐藏 .root-bridge 且遮罩 .r-mean，防泄题
    const hMask = createVisibleTypingHarness();
    hMask.meaningEl.textContent = '■■■';
    const domMask = populateRootsDom(hMask, { bridgeHidden: false });
    hMask.VisibleTypingUI.attach(abandon, { mode: 'pendulum', displayMode: 'word' });
    assert.equal(hMask.rootsEl.classList.contains('vt-roots-collapsed'), true);
    for (const ch of 'abandon') hMask.typeKey(ch);
    assert.equal(hMask.rootsEl.classList.contains('vt-roots-collapsed'), false, '遮罩态完成后可展开胶囊行');
    assert.equal(hMask.rootsEl.style.display, 'flex');
    assert.equal(domMask.bridge.hidden, true, '释义仍遮罩（■）时 .root-bridge 必须保持隐藏防泄题');
    assert.equal(domMask.rMean.textContent, '■■■', '释义仍遮罩（■）时 .r-mean 必须保持遮罩');

    // 4. typingRootStamp=false：跟打前后均不折叠
    const hOff = createVisibleTypingHarness({ typingRootStamp: 'false' });
    const domOff = populateRootsDom(hOff, { bridgeHidden: false });
    hOff.VisibleTypingUI.attach(abandon, { mode: 'pendulum', displayMode: 'all' });
    assert.equal(hOff.rootsEl.classList.contains('vt-roots-collapsed'), false, 'typingRootStamp=false 初始不得折叠');
    assert.equal(hOff.rootsEl.style.display, 'flex');
    for (const ch of 'abandon') hOff.typeKey(ch);
    assert.equal(hOff.rootsEl.classList.contains('vt-roots-collapsed'), false);
    assert.equal(hOff.rootsEl.style.display, 'flex');
    assert.equal(domOff.bridge.hidden, false);

    // 5. repeat 模式（typingRepeatCount=2）：第 1 遍未完成整词时保持折叠，第 2 遍完成整词后展开
    const hRepeat = createVisibleTypingHarness({ typingRepeatCount: '2' });
    const domRep = populateRootsDom(hRepeat, { bridgeHidden: true });
    hRepeat.VisibleTypingUI.attach(abandon, { mode: 'pendulum', displayMode: 'all' });
    for (const ch of 'abandon') hRepeat.typeKey(ch);
    assert.equal(hRepeat.rootsEl.classList.contains('vt-roots-collapsed'), true, '第 1/2 遍 completed_repeat 时 snap.completed=false，应保持折叠');
    hRepeat.advanceTimers(400);
    assert.equal(hRepeat.rootsEl.classList.contains('vt-roots-collapsed'), true, '进入第 2/2 遍仍应保持折叠');
    for (const ch of 'abandon') hRepeat.typeKey(ch);
    assert.equal(hRepeat.rootsEl.classList.contains('vt-roots-collapsed'), false, '第 2/2 遍整词完成后应自动展开');
    assert.equal(domRep.bridge.hidden, false);

    // 6. 原本不显示 #w-roots（无词根 / showRoots=false / 日语）完成时不得硬显示
    for (const edge of [
        { prefs: {}, word: { _id: 'no_root', word: 'apple', lang: 'en' } },
        { prefs: { showRoots: 'false' }, word: abandon },
        { prefs: {}, word: { _id: 'ja_word', word: '猫', kana: 'ねこ', lang: 'ja' } }
    ]) {
        const hEdge = createVisibleTypingHarness(edge.prefs);
        hEdge.rootsEl.style.display = 'none';
        if (edge.word.lang === 'ja') {
            const kanaEl = hEdge.document.createElement('div');
            kanaEl.id = 'w-kana';
            hEdge.flashCard.children[0].appendChild(kanaEl);
        }
        hEdge.VisibleTypingUI.attach(edge.word, { mode: 'pendulum', displayMode: 'all' });
        const keys = edge.word.lang === 'ja' ? 'neko' : edge.word.word;
        for (const ch of keys) hEdge.typeKey(ch);
        assert.equal(hEdge.rootsEl.style.display, 'none', `${edge.word._id} 原为 display:none 时完成后不得硬显示`);
    }
});

test('第 17 轮样式契约：跟打激活顶对齐防跳动 + #w-roots 极轻纯透明显现（含 reduced-motion）', () => {
    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    assert.match(
        styleCss,
        /#flash-card\[data-typing-active="true"\]\s+\.flash-card-body\s*\{[^}]*justify-content:\s*flex-start/s,
        '跟打激活时卡片主体应顶对齐，避免 #w-roots 展开导致 #w-word 向上跳动'
    );
    assert.match(
        styleCss,
        /#w-roots\.vt-roots-revealed\s*\{[^}]*animation:\s*vtStatusFadeIn\s+160ms\s+cubic-bezier\(\s*0\.23\s*,\s*1\s*,\s*0\.32\s*,\s*1\s*\)\s+both/s,
        '展开态应提供 0ms 延迟 160ms 纯透明显现动画'
    );
    const rmBlocks = [...styleCss.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/g)].map(m => m[0]);
    const rmBlock = rmBlocks.find(block => block.includes('.vt-gloss-label'));
    assert.ok(rmBlock, '缺少方案二 prefers-reduced-motion: reduce 规则块');
    assert.match(rmBlock, /#w-roots\.vt-roots-revealed\s*\{[^}]*vtReducedFadeIn\s+120ms\s+ease\s+both/s);
});
