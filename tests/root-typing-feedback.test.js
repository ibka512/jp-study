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

    // 视口模式判定：<420px compact，>=4 段且 <390px compact-focus
    assert.equal(typeof VT.resolveInterlinearMode, 'function');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 1280 }), 'full');
    assert.equal(VT.resolveInterlinearMode({ segCount: 3, viewportWidth: 375 }), 'compact');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 380 }), 'compact-focus');
    assert.equal(VT.resolveInterlinearMode({ segCount: 4, viewportWidth: 400 }), 'compact');
});

// ---------------------------------------------------------------------------
// 2. 净删旧节点 & HTML / CSS 契约测试（节奏 / 60fps / reduced-motion / <420px）
// ---------------------------------------------------------------------------

test('旧架构节点已净删：全库源码不存在 vt-root-caption / vt-root-strip / vt-root-replay 创建或样式代码', () => {
    const sourceFiles = ['app.js', 'style.css', 'index.html', 'visible-typing-core.js'];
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
    // 3) 260-650ms 整词级：390ms + cubic-bezier(0.16, 1, 0.3, 1) + 260ms delay
    assert.match(styleCss, /390ms\s+cubic-bezier\(\s*0\.16\s*,\s*1\s*,\s*0\.3\s*,\s*1\s*\)\s+260ms/);
    // 4) 680-1100ms 余韵：420ms + cubic-bezier(0.32, 0.72, 0, 1)
    assert.match(styleCss, /420ms\s+cubic-bezier\(\s*0\.32\s*,\s*0\.72\s*,\s*0\s*,\s*1\s*\)/);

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

    // <420px 移动端规则：单词 28px + max-width: 4.5em + text-overflow: ellipsis
    const mobileBlocks = [...styleCss.matchAll(/@media\s*\(max-width:\s*4(?:19|20)(?:\.\d+)?px\)\s*\{[\s\S]*?\n\}/g)].map(m => m[0]);
    const mobileBlock = mobileBlocks.find(block => block.includes('.vt-gloss-label'));
    assert.ok(mobileBlock, '缺少 <420px 移动端适配规则块');
    assert.match(mobileBlock, /font-size:\s*28px/);
    assert.match(mobileBlock, /max-width:\s*4\.5em/);
    assert.match(mobileBlock, /text-overflow:\s*ellipsis/);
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

    cardBody.appendChild(wordEl);
    cardBody.appendChild(statusRow);
    cardBody.appendChild(rootsEl);
    cardBody.appendChild(meaningEl);
    flashCard.appendChild(cardBody);

    const rootTree = createMockElement('body', 'body');
    rootTree.appendChild(flashCard);
    rootTree.appendChild(btnNext);
    rootTree.appendChild(btnFinish);

    const findById = (node, id) => {
        if (node.id === id) return node;
        for (const c of node.children) {
            const hit = findById(c, id);
            if (hit) return hit;
        }
        return null;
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
        removeEventListener(type, fn) {
            const list = docListeners.get(type);
            if (!list) return;
            const idx = list.findIndex(item => item.fn === fn);
            if (idx !== -1) list.splice(idx, 1);
        },
        dispatchDocEvent(evt) {
            const list = (docListeners.get(evt.type) || []).slice();
            list.forEach(item => item.fn(evt));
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
        addEventListener() {},
        dispatchEvent() {},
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
        'root-family-notes-data.js', 'wordbanks/word-sets.js', 'app.js'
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

    const typeKey = key => VisibleTypingUI.handleKeydown({
        key,
        code: key === 'Backspace' ? 'Backspace' : (key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : ''),
        preventDefault() {}
    });

    return {
        VisibleTypingUI,
        document: documentMock,
        flashCard,
        wordEl,
        rootsEl,
        meaningEl,
        statusRow,
        btnNext,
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

    // 行为验证：键盘输入下渗墨态应真的落到 DOM 上
    const h = createVisibleTypingHarness();
    h.VisibleTypingUI.attach({ _id: 'en_abandon', word: 'abandon', lang: 'en', roots: 'a(去)-ban(禁止)-don(给予)' }, { mode: 'pendulum', displayMode: 'all' });
    h.typeKey('a');
    assert.equal(
        h.document.querySelectorAll('.is-ink-peak').length,
        1,
        '键盘输入后应立即出现段级渗墨态（此前被静默跳过）'
    );
});
