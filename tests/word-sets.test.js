'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const REPO_ROOT = path.resolve(__dirname, '..');

function loadWords(file, variable) {
    const context = {};
    vm.createContext(context);
    const language = variable === 'DefaultWords' ? 'ja' : 'en';
    const chunks = fs.readdirSync(path.join(REPO_ROOT, 'wordbanks'))
        .filter(name => name.startsWith(`${language}-`) && name.endsWith('.js'))
        .sort()
        .map(name => fs.readFileSync(path.join(REPO_ROOT, 'wordbanks', name), 'utf8'))
        .join('\n');
    vm.runInContext(
        fs.readFileSync(path.join(REPO_ROOT, file), 'utf8') +
            chunks +
            fs.readFileSync(path.join(REPO_ROOT, 'wordbanks/finalize.js'), 'utf8') +
            `;globalThis.__words=${variable}`,
        context
    );
    return context.__words;
}

function createStubElement(tagName = 'div', id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = {};
    let _className = '';
    let _innerHTML = '';
    let _textContent = '';

    const camelToDataAttr = prop => 'data-' + String(prop).replace(/[A-Z]/g, ch => '-' + ch.toLowerCase());
    const datasetProxy = new Proxy({}, {
        get(_target, prop) {
            return attrs.get(camelToDataAttr(prop));
        },
        set(_target, prop, value) {
            attrs.set(camelToDataAttr(prop), String(value));
            return true;
        }
    });

    const el = {
        tagName: tagName.toUpperCase(),
        id,
        children: [],
        dataset: datasetProxy,
        style: {
            setProperty() {},
            removeProperty() {}
        },
        hidden: false,
        disabled: false,
        type: '',
        value: '',
        options: [],
        add(opt) { this.options.push(opt); },
        get className() {
            return _className;
        },
        set className(val) {
            _className = String(val || '');
            classes.clear();
            for (const part of _className.split(/\s+/).filter(Boolean)) {
                classes.add(part);
            }
        },
        classList: {
            add: (...names) => {
                names.filter(Boolean).forEach(n => classes.add(n));
                _className = [...classes].join(' ');
            },
            remove: (...names) => {
                names.forEach(n => classes.delete(n));
                _className = [...classes].join(' ');
            },
            contains: name => classes.has(name),
            toggle: (name, force) => {
                if (force === undefined) {
                    if (classes.has(name)) classes.delete(name); else classes.add(name);
                } else if (force) {
                    classes.add(name);
                } else {
                    classes.delete(name);
                }
                _className = [...classes].join(' ');
            }
        },
        get innerHTML() {
            return _innerHTML;
        },
        set innerHTML(val) {
            _innerHTML = String(val || '');
            if (_innerHTML === '') this.children = [];
        },
        get textContent() {
            if (_textContent) return _textContent;
            const childText = this.children.map(c => c.textContent).join(' ');
            const stripped = _innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            return [childText, stripped].filter(Boolean).join(' ').trim();
        },
        set textContent(val) {
            _textContent = String(val ?? '');
            this.children = [];
        },
        get innerText() {
            return this.textContent;
        },
        set innerText(val) {
            this.textContent = val;
        },
        appendChild(child) {
            this.children.push(child);
            return child;
        },
        remove() {},
        setAttribute(key, val) {
            attrs.set(key, String(val));
        },
        getAttribute(key) {
            return attrs.get(key) ?? null;
        },
        addEventListener(type, fn) {
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        },
        dispatchEvent(ev) {
            for (const fn of listeners[ev.type] || []) fn(ev);
        },
        click() {
            if (this.disabled) return;
            this.dispatchEvent({ type: 'click', target: this, preventDefault() {} });
        },
        querySelector(selector) {
            return this.querySelectorAll(selector)[0] || null;
        },
        querySelectorAll(selector) {
            const results = [];
            const matchSimple = (node, sel) => {
                if (sel.startsWith('.')) {
                    const cls = sel.slice(1);
                    return node.classList.contains(cls) || _hasClassInHtml(node.innerHTML, cls);
                }
                const attrMatch = sel.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
                if (attrMatch) {
                    const attrVal = node.getAttribute(attrMatch[1]);
                    return attrMatch[2] === undefined ? attrVal !== null : attrVal === attrMatch[2];
                }
                return node.tagName.toLowerCase() === sel.toLowerCase();
            };
            const visit = node => {
                for (const child of node.children) {
                    if (matchSimple(child, selector)) results.push(child);
                    visit(child);
                }
            };
            visit(this);
            return results;
        }
    };
    return el;
}

function _hasClassInHtml(html, cls) {
    if (!html) return false;
    return new RegExp(`class="[^"]*\\b${cls}\\b`).test(html);
}

function mountPickerRuntime(storage = createStorage()) {
    const app = loadApp(storage);
    const { context, View } = app;
    const Hardware = vm.runInContext('Hardware', context);
    const elements = new Map();
    const ids = [
        'group-list-container',
        'custom-group-text',
        'group-study-summary',
        'filter-study-summary',
        'test-range-select',
        'test-display-select',
        'pixel-matrix',
        'next-display-mode',
        'study-area'
    ];
    for (const id of ids) {
        elements.set(id, createStubElement(id.endsWith('select') ? 'select' : 'div', id));
    }
    const testSel = elements.get('test-range-select');
    testSel.value = 'all';
    const displaySel = elements.get('test-display-select');
    displaySel.value = 'kana';
    const nextDisplayMode = elements.get('next-display-mode');
    nextDisplayMode.options = [0, 1, 2, 3].map(() => ({ text: '', style: {} }));
    const sheetTitle = createStubElement('h2');

    context.Option = class {
        constructor(text, value) {
            this.text = text;
            this.value = value;
        }
    };
    context.Event = class {
        constructor(type) {
            this.type = type;
        }
    };
    context.requestAnimationFrame = fn => fn();
    context.toggleModal = () => {};
    context.showToast = msg => {
        app._lastToast = msg;
    };
    context.showConfirm = (title, msg) => {
        app._lastConfirm = { title, msg };
    };
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    Hardware.haptic = () => {};
    View.showPage = () => {};
    View.updateComboBadge = () => {};
    View.renderStudyCard = () => {};

    context.document.getElementById = id => elements.get(id) ?? null;
    context.document.querySelector = sel => {
        if (sel === '#group-select-overlay .sheet-center-title') return sheetTitle;
        return null;
    };
    const origCreateElement = context.document.createElement;
    context.document.createElement = tag => {
        if (String(tag).toLowerCase() === 'script') return origCreateElement(tag);
        return createStubElement(tag);
    };

    return { ...app, elements, sheetTitle };
}

test('wordbanks/word-sets.js 浏览器加载暴露三份词表与元数据且归一去重', () => {
    const windowObj = {};
    const context = { window: windowObj };
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(
        fs.readFileSync(path.join(REPO_ROOT, 'wordbanks/word-sets.js'), 'utf8'),
        context
    );

    const sets = windowObj.ZHONGRI_WORD_SETS;
    const meta = windowObj.ZHONGRI_WORD_SET_META;
    assert.ok(sets && typeof sets === 'object', '应暴露 window.ZHONGRI_WORD_SETS');
    assert.ok(meta && typeof meta === 'object', '应暴露 window.ZHONGRI_WORD_SET_META');

    assert.equal(sets.highfreq690.length, 682);
    assert.equal(sets.exam600.length, 600);
    assert.equal(sets.must2287.length, 2287);

    assert.equal(meta.highfreq690.declared, 682);
    assert.equal(meta.highfreq690.parsed, 682);
    assert.equal(meta.exam600.declared, 600);
    assert.equal(meta.exam600.parsed, 600);
    assert.equal(meta.must2287.declared, 2287);
    assert.equal(meta.must2287.parsed, 2287);

    for (const [key, list] of Object.entries(sets)) {
        assert.equal(new Set(list).size, list.length, `${key} 不应有重复词`);
        for (const word of list) {
            assert.equal(word, word.trim().toLowerCase(), `${key} 词条未归一: ${word}`);
        }
    }
});

test('补齐 6 个缺词后英语 6130 / 专升本 2208 / 全库 12036，字段完整且全词表 100% 覆盖', () => {
    const japanese = loadWords('data.js', 'DefaultWords');
    const english = loadWords('english-data.js', 'DefaultEnglishWords');

    assert.equal(english.length, 6130);
    assert.equal(japanese.length + english.length, 12036);

    const zsbWords = english.filter(w => w.folder === '专升本词汇' && w.level === '专升本');
    assert.equal(zsbWords.length, 2208);

    const allIds = new Set();
    for (const w of [...japanese, ...english]) {
        assert.ok(w._id, `${w.word} 缺少 _id`);
        assert.equal(allIds.has(w._id), false, `重复 _id: ${w._id}`);
        allIds.add(w._id);
    }

    const byLowerWord = new Map(english.map(w => [String(w.word || '').trim().toLowerCase(), w]));
    const expectedAdded = [
        { word: 'defence', phonetic: '/dɪˈfens/', meaning: 'n. 防御，保卫；防御物' },
        { word: 'exam', phonetic: '/ɪɡˈzæm/', meaning: 'n. 考试；检查' },
        { word: 'photo', phonetic: '/ˈfəʊtəʊ/', meaning: 'n. 照片，相片' },
        { word: 'toward', phonetic: '/təˈwɔːdz/', meaning: 'prep. 向，朝；对于，关于' },
        { word: 'meter', phonetic: '/ˈmiːtə/', meaning: 'n. 米，公尺；仪表' },
        { word: 'ok', phonetic: '/ˌəʊˈkeɪ/', meaning: 'adj./adv. 好，行；可以' }
    ];

    for (const spec of expectedAdded) {
        const entry = byLowerWord.get(spec.word);
        assert.ok(entry, `缺少补录词: ${spec.word}`);
        assert.match(entry._id, /^builtin-en-zsb-\d{5}$/);
        assert.equal(entry.folder, '专升本词汇');
        assert.equal(entry.level, '专升本');
        assert.ok(Array.isArray(entry.tags) && entry.tags.includes('专升本') && entry.tags.includes('必背核心'));
        assert.equal(entry.phonetic, spec.phonetic);
        assert.equal(entry.meaning, spec.meaning);
        assert.ok(String(entry.type || '').trim(), `${spec.word} 缺少词性`);
        assert.match(String(entry.example || ''), / \/ /, `${spec.word} 缺少中英双语例句`);
    }

    const { ZHONGRI_WORD_SETS } = require('../wordbanks/word-sets.js');
    for (const [key, list] of Object.entries(ZHONGRI_WORD_SETS)) {
        const missing = list.filter(w => !byLowerWord.has(w));
        assert.deepEqual(missing, [], `${key} 在词库中仍有缺词: ${missing.join(', ')}`);
    }
});

test('词表筛选：未选择时结果与原范围完全一致；单选高频词与多选并集精确生效', async () => {
    const { Model, Controller } = mountPickerRuntime();
    await Model.ensureBuiltInLanguage('en');
    Model.state.currentLangMode = 'en';

    const allEnglishIndices = Model.db
        .map((w, i) => ({ w, i }))
        .filter(item => (item.w.lang || 'ja') === 'en')
        .map(item => item.i);

    // 默认未选词表：与原逻辑返回完全同一批索引
    assert.deepEqual(
        Model.getScopedWords('en', 'all', 'all').map(x => x.i),
        allEnglishIndices
    );

    Model.state.currentGroupKey = 'group|all|0';
    assert.deepEqual(
        Controller.getStudyGroup().sourceWords.map(x => x.i),
        allEnglishIndices.slice(0, 10)
    );
    assert.deepEqual(
        Controller.getFilterTestWords().map(x => x.i),
        allEnglishIndices
    );

    // 单选「高频词」：队列与筛选检验只含 highfreq690
    const { ZHONGRI_WORD_SETS } = require('../wordbanks/word-sets.js');
    const hfSet = new Set(ZHONGRI_WORD_SETS.highfreq690);
    const examSet = new Set(ZHONGRI_WORD_SETS.exam600);

    Model.setSelectedWordSets(['highfreq690']);
    const hfScoped = Model.getScopedWords('en', 'all', 'all');
    assert.equal(hfScoped.length, hfSet.size);
    assert.ok(hfScoped.every(x => hfSet.has(String(x.w.word).trim().toLowerCase())));

    Controller.startPendulum('pendulum');
    assert.ok(Model.state.studyQueue.length > 0);
    assert.ok(
        Model.state.studyQueue.every(idx => hfSet.has(String(Model.db[idx].word).trim().toLowerCase())),
        '学习队列应只含高频词'
    );

    const hfFilterWords = Controller.getFilterTestWords();
    assert.equal(hfFilterWords.length, hfSet.size);
    assert.ok(hfFilterWords.every(x => hfSet.has(String(x.w.word).trim().toLowerCase())));

    // 多选「高频词 + 真题词」：取并集
    Model.setSelectedWordSets(['highfreq690', 'exam600']);
    const unionScoped = Model.getScopedWords('en', 'all', 'all');
    const expectedUnion = allEnglishIndices.filter(idx => {
        const w = String(Model.db[idx].word).trim().toLowerCase();
        return hfSet.has(w) || examSet.has(w);
    });
    assert.deepEqual(unionScoped.map(x => x.i), expectedUnion);
    assert.ok(unionScoped.length > hfScoped.length, '高频词与真题词并集应大于单个高频词表');
});

test('词表筛选：弹窗层顺序、复用 chips 样式与 localStorage 持久化；日语模式隐藏该层且不受影响', async () => {
    const storage = createStorage();
    const first = mountPickerRuntime(storage);
    await first.Model.ensureBuiltInLanguage('en');
    first.Model.state.currentLangMode = 'en';

    first.View.renderGroupRangePicker();
    const container = first.elements.get('group-list-container');
    const labels = container.querySelectorAll('.group-range-layer-label').map(el => el.textContent);
    assert.deepEqual(labels, [
        '1. 选择词库范围',
        '2. 叠加词表筛选（可多选）',
        '3. 叠加掌握状态筛选'
    ]);

    const wordSetBar = container.querySelector('[data-layer="word-sets"]');
    assert.ok(wordSetBar, '英语模式应渲染词表筛选层');
    assert.ok(wordSetBar.classList.contains('group-range-status-bar'), '应复用 .group-range-status-bar');

    const chips = wordSetBar.querySelectorAll('.group-range-status-chip');
    assert.equal(chips.length, 3);
    const hfChip = wordSetBar.querySelector('[data-word-set="highfreq690"]');
    const examChip = wordSetBar.querySelector('[data-word-set="exam600"]');
    hfChip.click();
    examChip.click();

    const persisted = JSON.parse(storage.local.get('lastWordSetFilter'));
    assert.deepEqual(persisted, ['highfreq690', 'exam600']);

    // 重开弹窗 / 新建会话应恢复选中态
    const second = mountPickerRuntime(storage);
    await second.Model.ensureBuiltInLanguage('en');
    second.Model.state.currentLangMode = 'en';
    second.View.renderGroupRangePicker();

    const reopenedBar = second.elements.get('group-list-container').querySelector('[data-layer="word-sets"]');
    assert.equal(reopenedBar.querySelector('[data-word-set="highfreq690"]').classList.contains('active'), true);
    assert.equal(reopenedBar.querySelector('[data-word-set="exam600"]').classList.contains('active'), true);
    assert.equal(reopenedBar.querySelector('[data-word-set="must2287"]').classList.contains('active'), false);
    assert.equal(reopenedBar.querySelector('[data-word-set="highfreq690"]').getAttribute('aria-pressed'), 'true');

    // 筛选模式同样渲染词表层并反映在计数里
    second.View.renderGroupRangePicker({ mode: 'filter' });
    const filterContainer = second.elements.get('group-list-container');
    assert.ok(filterContainer.querySelector('[data-layer="word-sets"]'), '筛选模式应渲染词表筛选层');
    assert.match(filterContainer.querySelector('.filter-scope-preview').innerHTML, /高频词\+真题词/);

    // 日语模式下不渲染词表筛选层，且即使存有 lastWordSetFilter 也不影响日语词库筛选
    await second.Model.ensureBuiltInLanguage('ja');
    second.Model.state.currentLangMode = 'ja';
    second.View.renderGroupRangePicker();
    const jaContainer = second.elements.get('group-list-container');
    assert.equal(jaContainer.querySelector('[data-layer="word-sets"]'), null, '日语模式不应渲染词表筛选层');
    assert.deepEqual(
        jaContainer.querySelectorAll('.group-range-layer-label').map(el => el.textContent),
        ['1. 选择词库范围', '2. 叠加掌握状态筛选']
    );

    const allJaCount = second.Model.db.filter(w => (w.lang || 'ja') === 'ja').length;
    assert.equal(second.Model.getScopedWords('ja', 'all', 'all').length, allJaCount);
});

test('词表筛选：空交集时在分组模式与筛选模式均给出明确空状态文案，不白屏', async () => {
    const app = mountPickerRuntime();
    await app.Model.ensureBuiltInLanguage('en');
    app.Model.state.currentLangMode = 'en';

    // 六级词汇与必背词 2287 交集为 0（经实测 must2287 仅分布在四级词汇 766 + 专升本词汇 1517）
    app.Model.state.currentGroupKey = 'group|六级词汇|0';
    app.Model.setSelectedWordSets(['must2287']);

    app.View.renderGroupRangePicker();
    const container = app.elements.get('group-list-container');
    const emptyEl = container.querySelector('.group-range-empty');
    assert.ok(emptyEl, '空交集时应渲染 .group-range-empty');
    assert.match(emptyEl.innerHTML, /所选词表在当前范围里没有词/);

    // 筛选模式下空交集禁用确认按钮并展示空状态文案
    app.elements.get('test-range-select').value = '六级词汇';
    app.View.renderGroupRangePicker({ mode: 'filter' });
    const preview = container.querySelector('.filter-scope-preview');
    assert.ok(preview, '筛选模式应渲染预览卡');
    assert.match(preview.innerHTML, /所选词表在当前范围里没有词/);
    assert.match(preview.innerHTML, /class="ui-primary-action filter-scope-confirm-btn" disabled/);
});
