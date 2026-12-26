'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadApp, createStorage } = require('./helpers/app-runtime');

const ROOT = path.resolve(__dirname, '..');

function loadRealEnglishWordsWithBridges() {
    const ctx = vm.createContext({});
    ctx.globalThis = ctx;
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'english-data.js'), 'utf8'), ctx);
    for (let i = 1; i <= 8; i++) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, `wordbanks/en-00${i}.js`), 'utf8'), ctx);
    }
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'wordbanks/root-bridges.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'wordbanks/finalize.js'), 'utf8'), ctx);
    return {
        words: vm.runInContext('DefaultEnglishWords', ctx),
        bridges: ctx.ZhongriEnRootBridges,
        finalize: ctx.ZhongriFinalizeWordbanks,
    };
}

function createClassList(initial = []) {
    const set = new Set(initial);
    return {
        add(...names) { names.forEach(n => n && set.add(n)); },
        remove(...names) { names.forEach(n => set.delete(n)); },
        contains(name) { return set.has(name); },
        toggle(name, force) {
            if (force === undefined) {
                if (set.has(name)) { set.delete(name); return false; }
                set.add(name); return true;
            }
            if (force) { set.add(name); return true; }
            set.delete(name); return false;
        },
        toString() { return [...set].join(' '); },
    };
}

function createSimpleEl(id = '') {
    const attrs = new Map();
    const el = {
        id,
        style: {},
        dataset: {},
        hidden: false,
        disabled: false,
        value: '',
        innerText: '',
        textContent: '',
        innerHTML: '',
        classList: createClassList(),
        listeners: {},
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k) ?? null; },
        removeAttribute(k) { attrs.delete(k); },
        toggleAttribute(k, force) {
            if (force) attrs.set(k, '');
            else attrs.delete(k);
        },
        addEventListener(type, fn) {
            (this.listeners[type] ||= []).push(fn);
        },
        dispatchEvent(evt) {
            (this.listeners[evt.type] || []).forEach(fn => fn(evt));
        },
        querySelectorAll() { return []; },
        focus() {},
    };
    Object.defineProperty(el, 'className', {
        get() { return el.classList.toString(); },
        set(val) {
            el.classList = createClassList(String(val || '').split(/\s+/).filter(Boolean));
        },
    });
    return el;
}

test('wordbanks/root-bridges.js 覆盖全部带 roots 的英语词条，且每条 roots 快照与实库逐字一致', () => {
    const bridges = require('../wordbanks/root-bridges.js');
    const { words } = loadRealEnglishWordsWithBridges();
    const withRoots = words.filter(w => String(w.roots || '').trim());
    const byWord = new Map(words.map(w => [String(w.word).toLowerCase(), w]));

    const missing = withRoots.filter(w => !bridges[String(w.word).toLowerCase()]);
    assert.ok(
        missing.length <= 2,
        `缺少语义桥的词应极少（实际 ${missing.length}：${missing.slice(0, 3).map(w => w.word).join(', ')}）`
    );
    assert.ok(Object.keys(bridges).length >= withRoots.length - 2, '语义桥应覆盖几乎全部带 roots 的词');
    assert.ok(withRoots.length > 3200, '英语带 roots 词条应覆盖四六级与专升本高频带根词（第二轮补全后 > 3200）');

    for (const [key, entry] of Object.entries(bridges)) {
        assert.ok(['derived', 'extended', 'opaque'].includes(entry.kind), `${key} kind 合法`);
        const realWord = byWord.get(key);
        assert.ok(realWord, `词库中缺少 ${key}`);
        assert.equal(realWord.roots, entry.roots, `${key} 的 roots 快照必须与当前词库逐字一致`);
        assert.ok(String(entry.bridge || '').trim(), `${key} ${entry.kind} 应带桥接句`);
        if (entry.kind === 'derived' || entry.kind === 'extended') {
            assert.match(entry.bridge, /→/, `${key} ${entry.kind} 桥接句应含 →`);
        }
    }
});

test('assets.js 清单包含 ./wordbanks/root-bridges.js 且位于 en-008 之后、finalize 之前', () => {
    const manifest = require('../wordbanks/assets.js');
    const enAssets = manifest.WORD_BANK_LANG_ASSETS.en;
    assert.equal(enAssets.at(-1), './wordbanks/root-bridges.js');
    assert.equal(enAssets.at(-2), './wordbanks/en-008.js');
    assert.ok(!manifest.WORD_BANK_LANG_ASSETS.ja.includes('./wordbanks/root-bridges.js'));

    const all = manifest.WORD_BANK_ASSETS;
    const bridgeIdx = all.indexOf('./wordbanks/root-bridges.js');
    const en8Idx = all.indexOf('./wordbanks/en-008.js');
    const finIdx = all.indexOf('./wordbanks/finalize.js');
    assert.ok(bridgeIdx > en8Idx && bridgeIdx < finIdx);

    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.match(sw, /'\.\/wordbanks\/root-bridges\.js'/);
});

test('finalize.js 仅在 entry.roots === word.roots 时挂载 bridgeKind 与 bridge', () => {
    const { words, finalize } = loadRealEnglishWordsWithBridges();
    const byWord = new Map(words.map(w => [String(w.word).toLowerCase(), w]));

    assert.equal(byWord.get('predict').bridgeKind, 'derived');
    assert.match(byWord.get('predict').bridge, /→/);

    assert.equal(byWord.get('absolute').bridgeKind, 'extended');
    assert.match(byWord.get('absolute').bridge, /→/);

    assert.equal(byWord.get('abandon').bridgeKind, 'opaque');
    assert.match(byWord.get('abandon').bridge, /助记/);

    // 修改 roots 后重新 finalize，失配词条不应挂载旧桥接
    const tampered = byWord.get('absolute');
    delete tampered.bridgeKind;
    delete tampered.bridge;
    tampered.roots = 'ab(离去)-sol(太阳)';
    finalize();
    assert.equal(tampered.bridgeKind, undefined);
    assert.equal(tampered.bridge, undefined);
});

test('View.renderRoots 三档渲染各自正确，且遮罩下绝不泄题', () => {
    const { View } = loadApp();

    // derived：胶囊原样 + 单行淡灰 is-derived 桥接，→ 引导
    const derivedHtml = View.renderRoots('pre(前)-dict(说)', false, false, {
        bridgeKind: 'derived',
        bridge: '提前说出 → 预言',
    });
    assert.match(derivedHtml, /root-capsule capsule-0/);
    assert.match(derivedHtml, /class="root-bridge is-derived blur-target"/);
    assert.match(derivedHtml, /<span class="rb-arrow" aria-hidden="true">→<\/span><span class="rb-text">提前说出 → 预言<\/span>/);
    assert.doesNotMatch(derivedHtml, /is-opaque/);

    // derived 在遮罩下同样绝不泄题
    const derivedMaskHtml = View.renderRoots('pre(前)-dict(说)', false, true, {
        bridgeKind: 'derived',
        bridge: '提前说出 → 预言',
    });
    assert.doesNotMatch(derivedMaskHtml, /root-bridge/);
    assert.doesNotMatch(derivedMaskHtml, /提前说出/);

    // extended：单行淡灰，→ 引导
    const extHtml = View.renderRoots('ab(离去)-solute(松开)', false, false, {
        bridgeKind: 'extended',
        bridge: '彻底松开束缚 → 不受任何限制 → 绝对的',
    });
    assert.match(extHtml, /class="root-bridge is-extended blur-target"/);
    assert.match(extHtml, /→/);
    assert.match(extHtml, /彻底松开束缚 → 不受任何限制 → 绝对的/);
    assert.doesNotMatch(extHtml, /is-opaque/);

    // opaque：虚线中性胶囊 .is-opaque + 前置 <span class="rb-tag">助记</span>
    const opaqueHtml = View.renderRoots('a(去)-ban(禁止)-don(给予)', false, false, {
        bridgeKind: 'opaque',
        bridge: '助记拆解，非真词源；源自古法语，直接记“放弃”',
    });
    assert.match(opaqueHtml, /root-capsule capsule-0 is-opaque/);
    assert.match(opaqueHtml, /class="root-bridge is-opaque blur-target"/);
    assert.match(opaqueHtml, /<span class="rb-tag">助记<\/span>/);
    assert.match(opaqueHtml, /助记拆解，非真词源/);

    // 防泄题：maskWord || maskMean 任一为真都不渲染桥接明文
    const maskWordHtml = View.renderRoots('ab(离去)-solute(松开)', true, false, {
        bridgeKind: 'extended',
        bridge: '彻底松开束缚 → 不受任何限制 → 绝对的',
    });
    assert.doesNotMatch(maskWordHtml, /root-bridge/);
    assert.doesNotMatch(maskWordHtml, /彻底松开束缚/);

    const maskMeanHtml = View.renderRoots('a(去)-ban(禁止)-don(给予)', false, true, {
        bridgeKind: 'opaque',
        bridge: '助记拆解，非真词源；源自古法语，直接记“放弃”',
    });
    assert.doesNotMatch(maskMeanHtml, /root-bridge/);
    assert.doesNotMatch(maskMeanHtml, /助记拆解/);

    // 详情卡 interactive + opaque 同时生效
    const detailOpaqueHtml = View.renderRoots('a(去)-ban(禁止)-don(给予)', false, false, {
        interactive: true,
        bridgeKind: 'opaque',
        bridge: '助记拆解，非真词源；源自古法语，直接记“放弃”',
    });
    assert.match(detailOpaqueHtml, /<button type="button" class="root-capsule capsule-0 is-clickable is-opaque"/);
    assert.match(detailOpaqueHtml, /<span class="rb-tag">助记<\/span>/);
});

test('View.syncRootsDisplay 在任一侧隐藏或遮罩时隐藏 .root-bridge，双面可见时恢复', () => {
    const { View } = loadApp();
    const wWord = createSimpleEl('w-word');
    const wMean = createSimpleEl('w-meaning');
    const wRoots = createSimpleEl('w-roots');
    const bridgeNode = createSimpleEl();
    wRoots.style.display = 'flex';
    wRoots.querySelectorAll = sel => (sel === '.root-bridge' ? [bridgeNode] : []);

    const els = { 'w-word': wWord, 'w-meaning': wMean, 'w-roots': wRoots };
    View.getEl = id => els[id] || null;

    // 释义遮罩
    wWord.innerText = 'absolute';
    wWord.style.display = 'block';
    wMean.innerText = '■■■';
    wMean.style.display = 'block';
    View.syncRootsDisplay();
    assert.equal(bridgeNode.hidden, true);

    // 单词隐藏（如盲听/拼写）
    wWord.innerText = 'absolute';
    wWord.style.display = 'none';
    wMean.innerText = '绝对的';
    wMean.style.display = 'block';
    View.syncRootsDisplay();
    assert.equal(bridgeNode.hidden, true);

    // 双面可见
    wWord.style.display = 'block';
    View.syncRootsDisplay();
    assert.equal(bridgeNode.hidden, false);
});

test('FSRS 未翻面、盲听、showRoots 关闭、日语模式均不展示桥接，跟打折叠同步折叠 #w-roots', () => {
    const vmHelper = require('../study-card-viewmodel.js');
    const enWord = {
        word: 'absolute',
        meaning: '绝对的',
        roots: 'ab(离去)-solute(松开)',
        bridgeKind: 'extended',
        bridge: '彻底松开束缚 → 不受任何限制 → 绝对的',
    };

    // FSRS 未翻面
    const fsrsFront = vmHelper.buildFsrsCardViewModel({
        word: enWord, dimension: 'meaning', isRevealed: false, isEnglish: true, showRootsPref: true,
    });
    assert.equal(fsrsFront.showRoots, false);

    // showRoots 关闭
    const fsrsNoRoots = vmHelper.buildFsrsCardViewModel({
        word: enWord, dimension: 'meaning', isRevealed: true, isEnglish: true, showRootsPref: false,
    });
    assert.equal(fsrsNoRoots.showRoots, false);

    // 日语模式
    const jaVm = vmHelper.buildFsrsCardViewModel({
        word: enWord, dimension: 'meaning', isRevealed: true, isEnglish: false, showRootsPref: true,
    });
    assert.equal(jaVm.showRoots, false);

    // 盲听（FilterTest audio state A）：双面遮罩 -> renderRoots 不渲染桥接
    const blindVm = vmHelper.buildFilterTestCardViewModel({
        word: enWord, displayMode: 'audio', ftState: 'A', isEnglish: true, showRootsPref: true,
    });
    assert.equal(blindVm.maskRootText, true);
    assert.equal(blindVm.maskRootMeaning, true);
    const { View, context } = loadApp();
    const blindHtml = View.renderRoots(enWord.roots, blindVm.maskRootText, blindVm.maskRootMeaning, {
        bridgeKind: enWord.bridgeKind,
        bridge: enWord.bridge,
    });
    assert.doesNotMatch(blindHtml, /root-bridge/);

    // 跟打折叠：_setRootsCollapsed(true) 直接折叠包含 .root-bridge 的 #w-roots
    const wRoots = createSimpleEl('w-roots');
    wRoots.style.display = 'flex';
    wRoots.innerHTML = View.renderRoots(enWord.roots, false, false, {
        bridgeKind: enWord.bridgeKind,
        bridge: enWord.bridge,
    });
    context.document.getElementById = id => (id === 'w-roots' ? wRoots : null);
    const typingController = vm.runInContext('VisibleTypingUI', context);
    typingController._setRootsCollapsed(true);
    assert.equal(wRoots.classList.contains('vt-roots-collapsed'), true);
    assert.equal(wRoots.style.display, 'none');
    typingController._setRootsCollapsed(false);
    assert.equal(wRoots.classList.contains('vt-roots-collapsed'), false);
    assert.equal(wRoots.style.display, 'flex');
});

test('编辑单词修改 roots 后清空该词 bridge/bridgeKind，重建词库时也防失配', () => {
    const { Model } = loadApp(createStorage());
    const canonical = {
        _id: 'builtin-en-cet4-00005',
        lang: 'en',
        word: 'absolute',
        type: '形容词',
        meaning: '绝对的；完全的',
        roots: 'ab(离去)-solute(松开)',
        bridgeKind: 'extended',
        bridge: '彻底松开束缚 → 不受任何限制 → 绝对的',
        builtIn: true,
        tags: [],
    };
    Model.builtInWords = [canonical];
    Model.wordOverrides = {
        'builtin-en-cet4-00005': {
            roots: 'ab(离去)-sol(独自)',
        },
    };
    Model.rebuildCombinedDB();
    const merged = Model.db.find(w => w._id === 'builtin-en-cet4-00005');
    assert.equal(merged.roots, 'ab(离去)-sol(独自)');
    assert.equal(merged.bridge, undefined);
    assert.equal(merged.bridgeKind, undefined);

    // roots 未改时保留原桥接
    Model.wordOverrides = {
        'builtin-en-cet4-00005': {
            meaning: '绝对的',
        },
    };
    Model.rebuildCombinedDB();
    const kept = Model.db.find(w => w._id === 'builtin-en-cet4-00005');
    assert.equal(kept.bridgeKind, 'extended');
    assert.equal(kept.bridge, '彻底松开束缚 → 不受任何限制 → 绝对的');
});

test('root-review.js 复核卡按三档展示徽章（可直推/需引申/推不出·助记）及桥接文本', () => {
    const els = {};
    const ids = [
        'root-review-progress-text', 'root-review-progress-bar', 'root-review-loading',
        'root-review-card', 'root-review-actions', 'root-review-complete',
        'root-review-word', 'root-review-meaning', 'root-review-level', 'root-review-state',
        'root-review-roots-input', 'root-review-parts', 'root-review-bridge',
        'root-review-bridge-badge', 'root-review-bridge-text',
        'root-review-prev', 'root-review-next', 'root-review-accept', 'root-review-hide',
        'root-review-overlay', 'root-review-entry-total', 'root-review-entry-done',
    ];
    ids.forEach(id => { els[id] = createSimpleEl(id); });

    const bridges = require('../wordbanks/root-bridges.js');
    const storage = new Map();
    const ctx = vm.createContext({
        console,
        setTimeout,
        clearTimeout,
        Event: class { constructor(type) { this.type = type; } },
        localStorage: {
            getItem: k => storage.get(k) ?? null,
            setItem: (k, v) => storage.set(k, String(v)),
        },
        navigator: {},
        ZhongriEnRootBridges: bridges,
        DefaultEnglishWords: [
            { _id: '1', word: 'predict', meaning: '预言', level: 'CET-4', roots: 'pre(前)-dict(说)', bridgeKind: 'derived', bridge: bridges.predict.bridge },
            { _id: '2', word: 'absolute', meaning: '绝对的', level: 'CET-4', roots: 'ab(离去)-solute(松开)', bridgeKind: 'extended', bridge: bridges.absolute.bridge },
            { _id: '3', word: 'abandon', meaning: '放弃', level: 'CET-4', roots: 'a(去)-ban(禁止)-don(给予)', bridgeKind: 'opaque', bridge: bridges.abandon.bridge },
        ],
        document: {
            readyState: 'complete',
            activeElement: null,
            body: { classList: createClassList() },
            getElementById: id => els[id] || null,
            querySelector: () => null,
            addEventListener() {},
        },
    });
    ctx.window = ctx;
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'root-review.js'), 'utf8'), ctx);
    const api = ctx.ZhongriRootReview;
    assert.ok(api && typeof api.renderBridge === 'function', 'root-review.js 应暴露只读桥接渲染入口供测试');

    api.renderBridge({ word: 'predict' }, 'pre(前)-dict(说)');
    assert.equal(els['root-review-bridge'].hidden, false);
    assert.equal(els['root-review-bridge-badge'].textContent, '可直推');
    assert.equal(els['root-review-bridge-text'].textContent, bridges.predict.bridge);
    assert.equal(els['root-review-bridge-text'].hidden, false);

    api.renderBridge({ word: 'absolute' }, 'ab(离去)-solute(松开)');
    assert.equal(els['root-review-bridge'].hidden, false);
    assert.equal(els['root-review-bridge-badge'].textContent, '需引申');
    assert.equal(els['root-review-bridge-text'].textContent, bridges.absolute.bridge);

    api.renderBridge({ word: 'abandon' }, 'a(去)-ban(禁止)-don(给予)');
    assert.equal(els['root-review-bridge'].hidden, false);
    assert.equal(els['root-review-bridge-badge'].textContent, '推不出·助记');
    assert.equal(els['root-review-bridge-text'].textContent, bridges.abandon.bridge);

    // roots 修改失配后隐藏桥接
    api.renderBridge({ word: 'absolute' }, 'ab(离去)-sol(太阳)');
    assert.equal(els['root-review-bridge'].hidden, true);
});

test('style.css 包含语义桥样式、虚线胶囊、助记标签、低高度适配且无动画', () => {
    const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    assert.match(css, /\.root-bridge\s*\{[\s\S]*?flex:\s*0\s+0\s+100%/);
    assert.match(css, /\.root-bridge\s*\{[\s\S]*?font-size:\s*0\.78rem/);
    assert.match(css, /\.root-bridge\s*\{[\s\S]*?-webkit-line-clamp:\s*2/);
    assert.match(css, /\.root-bridge\.is-derived\s*\{[\s\S]*?var\(--text-faint\)/);
    assert.match(css, /\.root-capsule\.is-opaque\s*\{[\s\S]*?dashed/);
    assert.match(css, /\.rb-tag\s*\{/);
    assert.match(css, /max-height:\s*560px\)[\s\S]*?#flash-card\s+\.root-bridge/);
    const bridgeBlock = css.match(/\.root-bridge\s*\{[^}]*\}/)?.[0] || '';
    assert.doesNotMatch(bridgeBlock, /animation|transition/);
    const derivedBlock = css.match(/\.root-bridge\.is-derived\s*\{[^}]*\}/)?.[0] || '';
    assert.doesNotMatch(derivedBlock, /animation|transition/);
});
