'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createStorage, loadApp } = require('./helpers/app-runtime');

const ROOT = path.resolve(__dirname, '..');

const MIGRATED_WRAPPERS = [
    'originalFilterResult',
    'originalSpellConfirm',
    'originalDtChoice',
    'originalMtChoice',
    'originalRenderExampleBox',
    'originalSaveDB'
];

const REMAINING_WRAPPERS = [
    'originalModelInit',
    'originalSaveAllUserData',
    'originalCheckFilter',
    'originalBuildBackup',
    'originalNormalizeBackup',
    'originalApplyBackup'
];

const NEW_HOOK_EVENTS = [
    'filter:test-result',
    'study:spell-confirm',
    'study:dt-choice',
    'study:mt-choice',
    'example:rendered',
    'db:before-save'
];

function makeClassList() {
    const classes = new Set();
    return {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        contains: n => classes.has(n),
        toggle: (n, force) => {
            if (force === undefined) {
                if (classes.has(n)) classes.delete(n);
                else classes.add(n);
            } else if (force) {
                classes.add(n);
            } else {
                classes.delete(n);
            }
        }
    };
}

function makeFakeEl(extra = {}) {
    const attrs = new Map();
    const listeners = {};
    return {
        innerHTML: '',
        innerText: '',
        textContent: '',
        value: '',
        className: '',
        offsetWidth: 0,
        dataset: {},
        style: {},
        classList: makeClassList(),
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k) ?? null; },
        addEventListener(type, fn) { listeners[type] = fn; },
        querySelector: () => null,
        querySelectorAll: () => [],
        appendChild() {},
        listeners,
        ...extra
    };
}

test('P1-4 Step 2a 静态契约：6 处已转 wrapper 从 wrongbook-trash.js 消失，app.js 发出 6 个事件，其余 6 处保留', () => {
    const appSource = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
    const wrongbookSource = fs.readFileSync(path.join(ROOT, 'wrongbook-trash.js'), 'utf8');

    for (const id of MIGRATED_WRAPPERS) {
        const re = new RegExp(`\\b${id}\\b`);
        assert.doesNotMatch(wrongbookSource, re, `wrongbook-trash.js 不应再包含已迁移 wrapper: ${id}`);
        assert.doesNotMatch(appSource, re, `app.js 不应包含 wrapper: ${id}`);
    }

    const forbiddenAssignments = [
        /Controller\.processFilterTestResult\s*=/,
        /Controller\.handleSpellConfirm\s*=/,
        /Controller\.handleDtChoiceClick\s*=/,
        /Controller\.handleMtChoiceClick\s*=/,
        /View\.renderExampleBox\s*=/,
        /Model\.saveDB\s*=/
    ];
    for (const re of forbiddenAssignments) {
        assert.doesNotMatch(wrongbookSource, re, `wrongbook-trash.js 不应再覆盖方法: ${re}`);
    }

    for (const eventName of NEW_HOOK_EVENTS) {
        assert.match(
            appSource,
            new RegExp(`ZhongriHooks\\.emit\\(\\s*['"]${eventName}['"]`),
            `app.js 必须通过 ZhongriHooks.emit('${eventName}', ...) 发出事件`
        );
        assert.match(
            wrongbookSource,
            new RegExp(`ZhongriHooks\\.on\\(\\s*['"]${eventName}['"]`),
            `wrongbook-trash.js 必须通过 ZhongriHooks.on('${eventName}', ...) 监听事件`
        );
    }

    for (const id of REMAINING_WRAPPERS) {
        assert.match(
            wrongbookSource,
            new RegExp(`const\\s+${id}\\s*=`),
            `wrongbook-trash.js 本轮必须保留未转换的 const ${id}`
        );
    }
});

test('等价性 1：processFilterTestResult 在未锁定时记录 wrongBook 与 FSRS，锁定时拦阻', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWord = Model.db.find(w => w.lang === 'en');
    const enIdx = Model.db.indexOf(enWord);

    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    try {
        const displaySelect = makeFakeEl({ value: 'kana' });
        const origGetEl = View.getEl.bind(View);
        View.getEl = id => (id === 'test-display-select' ? displaySelect : origGetEl(id));
        View.playStudyFeedback = () => {};

        Model.state.mode = 'filter-test';
        Model.state.studyQueue = [enIdx];
        Model.state.currentIndex = 0;
        Model.state.isAnimating = false;

        Controller.processFilterTestResult(false);

        const record = Model.wrongBook[enWord._id];
        assert.ok(record, '答错后应记录错题');
        assert.equal(record.totalWrong, 1);
        assert.equal(record.dimensions.spell, 1, '英语 kana 模式归一为 word → spelling → spell');
        assert.equal(record.recentAnswers[0].source, 'filter');
        assert.equal(record.recentAnswers[0].userAnswer, '自评错误');
        assert.equal(record.recentAnswers[0].correctAnswer, enWord.word);

        const fsrsKey = `en:${enWord._id}:spelling`;
        assert.ok(Model.fsrsCards[fsrsKey], '筛选检验后应写入 FSRS 卡片');
        assert.equal(Model.fsrsCards[fsrsKey].reps, 1);

        // 此时 isAnimating 已为 true，再次调用不得重复记录
        Controller.processFilterTestResult(false);
        assert.equal(Model.wrongBook[enWord._id].totalWrong, 1);
        assert.equal(Model.fsrsCards[fsrsKey].reps, 1);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 2：handleSpellConfirm 在正确/错误/空输入/锁定下与原 wrapper 行为完全一致', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();
    await Model.ensureBuiltInLanguage('en');

    const enWord = Model.db.find(w => w.lang === 'en' && /^[a-zA-Z]+$/.test(w.word));
    assert.ok(enWord);

    const EnglishInput = vm.runInContext('EnglishInput', context);
    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.showRoteFullCard = () => {};
    View.syncRootsDisplay = () => {};
    View.revealStudyAnswer = () => {};

    const inputEl = makeFakeEl();
    try {
        // 1. 空输入不记录
        Model.state.mode = 'rote-learning';
        Model.state.isAnimating = false;
        EnglishInput.buffer = '';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id], undefined, '空输入不应记录学习结果');

        // 2. 拼写错误记录 wrongBook（含 userAnswer 与 correctAnswer）
        EnglishInput.buffer = 'wrongspell';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].userAnswer, 'wrongspell');
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].question, '键盘拼写');

        // 3. 拼写正确（即使内部调用了 EnglishInput.reset()）仍应记录正确并推进 correctStreak
        Model.state.isAnimating = false;
        EnglishInput.buffer = enWord.word;
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(EnglishInput.buffer, '', '原逻辑应已重置 EnglishInput.buffer');
        assert.equal(Model.wrongBook[enWord._id].correctStreak, 1, '答对后应更新连对计数');
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].correct, true);
        assert.equal(Model.wrongBook[enWord._id].recentAnswers[0].userAnswer, enWord.word.toLowerCase());

        // 4. 锁定时不记录
        assert.equal(Model.state.isAnimating, true);
        EnglishInput.buffer = 'anotherwrong';
        Controller.handleSpellConfirm(inputEl, enWord, 'word');
        assert.equal(Model.wrongBook[enWord._id].totalWrong, 1, 'isAnimating 锁定时不应记录');

        // 5. 日语拼写：错误与正确（含 rote-learning 中 RomajiEngine.reset() 后仍保留 pre-reset userAnswer）
        const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja' && w.kana);
        assert.ok(jaWord);
        const RomajiEngine = vm.runInContext('RomajiEngine', context);
        const expectedJaTarget = String(jaWord.kana || jaWord.word || '').replace(/[【】\[\]()（）\s]/g, '');
        const firstJaKana = expectedJaTarget.split(/[\/／・,，;；]/)[0].replace(/[\u4E00-\u9FFF々〆ヶ]/g, '');

        Model.state.mode = 'rote-learning';
        Model.state.isAnimating = false;
        RomajiEngine.reset();
        RomajiEngine.raw = 'ちがう';
        Controller.handleSpellConfirm(inputEl, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.reading, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, 'ちがう');
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correctAnswer, expectedJaTarget);

        Model.state.isAnimating = false;
        RomajiEngine.reset();
        RomajiEngine.raw = firstJaKana;
        Controller.handleSpellConfirm(inputEl, jaWord, 'word');
        assert.equal(RomajiEngine.getFinalText(), '', '原逻辑应已重置 RomajiEngine');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, firstJaKana);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 3：handleDtChoiceClick 在答错/答对/锁定时等价记录 wrongBook', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja');
    const jaIdx = Model.db.indexOf(jaWord);

    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    context.requestAnimationFrame = fn => fn();
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.syncRootsDisplay = () => {};

    const exBox = makeFakeEl();
    const origGetById = context.document.getElementById;
    context.document.getElementById = id => (id === 'w-example-box' ? exBox : origGetById(id));

    try {
        Model.state.mode = 'dual-track';
        Model.state.studyQueue = [jaIdx];
        Model.state.currentIndex = 0;
        Model.state.isAnimating = false;

        const wrongBtn = makeFakeEl({
            querySelector: sel => (sel === 'span:last-child' ? { textContent: '错误释义' } : null)
        });
        Controller.handleDtChoiceClick(wrongBtn, false);
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.meaning, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, '错误释义');
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correctAnswer, jaWord.meaning);

        const rightBtn = makeFakeEl({ textContent: jaWord.meaning });
        Controller.handleDtChoiceClick(rightBtn, true);
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);

        // 此时 isAnimating = true，再次触发不得写入
        Controller.handleDtChoiceClick(wrongBtn, false);
        assert.equal(Model.wrongBook[jaWord._id].totalWrong, 1);
    } finally {
        context.setTimeout = origSetTimeout;
        context.document.getElementById = origGetById;
    }
});

test('等价性 4：handleMtChoiceClick 覆盖答错早退、memory-test 早退与 rote-learning 路径', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const jaWord = Model.db.find(w => (w.lang || 'ja') === 'ja');
    const Hardware = vm.runInContext('Hardware', context);
    const origSetTimeout = context.setTimeout;
    context.setTimeout = () => 0;
    Hardware.playSound = () => {};
    Hardware.vibrate = () => {};
    View.playStudyFeedback = () => {};
    View.updateComboBadge = () => {};
    View.syncRootsDisplay = () => {};
    View.revealStudyElement = () => {};
    View.showRoteFullCard = () => {};

    const wMeaning = makeFakeEl();
    const origGetEl = View.getEl.bind(View);
    View.getEl = id => (id === 'w-meaning' ? wMeaning : origGetEl(id));

    try {
        // 1. memory-test 第 1 轮答错（走 !isCorrect 分支）
        Model.state.mode = 'memory-test';
        Model.state.mtRound = 1;
        Model.state.mtStep = 1;
        Model.state.isAnimating = false;
        const wrongBtn = makeFakeEl({ textContent: '误选' });
        Controller.handleMtChoiceClick(wrongBtn, false, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id]?.totalWrong, 1);
        assert.equal(Model.wrongBook[jaWord._id].dimensions.meaning, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].userAnswer, '误选');

        // 2. memory-test 第 1 轮答对（走 memory-test 分支）
        const rightBtn = makeFakeEl({ textContent: jaWord.meaning });
        Controller.handleMtChoiceClick(rightBtn, true, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 1);
        assert.equal(Model.wrongBook[jaWord._id].recentAnswers[0].correct, true);

        // 3. rote-learning 答对（走 rote-learning 分支）
        Model.state.mode = 'rote-learning';
        Model.state.mtStep = 1;
        Model.state.isAnimating = false;
        Controller.handleMtChoiceClick(rightBtn, true, jaWord, 'word');
        assert.equal(Model.wrongBook[jaWord._id].correctStreak, 2);
    } finally {
        context.setTimeout = origSetTimeout;
    }
});

test('等价性 5：View.renderExampleBox 仅对 dt-example-box + word 挂载删除按钮，并触发 deleteExample', async () => {
    const { Model, View, Controller, context } = loadApp();
    await Model.init();

    const word = Model.db[0];
    const appendedButtons = [];
    const actionRow = makeFakeEl({
        appendChild(btn) { appendedButtons.push(btn); }
    });
    const exItem = makeFakeEl({
        querySelector: sel => (sel === '.dt-ex-jp' ? actionRow : null)
    });
    const detailBox = makeFakeEl({
        querySelectorAll: sel => (sel === '.ex-item' ? [exItem] : [])
    });
    const studyBox = makeFakeEl({
        querySelectorAll: sel => (sel === '.ex-item' ? [exItem] : [])
    });

    const origGetEl = View.getEl.bind(View);
    View.getEl = id => {
        if (id === 'dt-example-box') return detailBox;
        if (id === 'w-example-box') return studyBox;
        return origGetEl(id);
    };

    const createdButtons = [];
    const origCreateEl = context.document.createElement;
    context.document.createElement = tag => {
        const el = makeFakeEl({ tagName: tag });
        createdButtons.push(el);
        return el;
    };

    let deletedArgs = null;
    const origDeleteExample = Controller.deleteExample;
    Controller.deleteExample = (w, idx) => { deletedArgs = { w, idx }; };

    try {
        // 1. 非 dt-example-box 不挂载删除按钮
        View.renderExampleBox('今日は晴れです / 今天晴天', 'w-example-box', 'normal', word);
        assert.equal(appendedButtons.length, 0);

        // 2. dt-example-box 且传入 word 时挂载删除按钮
        View.renderExampleBox('今日は晴れです / 今天晴天', 'dt-example-box', 'normal', word);
        assert.equal(appendedButtons.length, 1);
        assert.equal(actionRow.classList.contains('has-example-actions'), true);
        assert.equal(appendedButtons[0].className, 'example-delete-btn');
        assert.equal(appendedButtons[0].getAttribute('aria-label'), '删除这条例句');

        // 点击删除按钮应调用 Controller.deleteExample(word, 0)
        let stopped = false;
        appendedButtons[0].listeners.click({ stopPropagation() { stopped = true; } });
        assert.equal(stopped, true);
        assert.deepEqual(deletedArgs, { w: word, idx: 0 });
    } finally {
        context.document.createElement = origCreateEl;
        Controller.deleteExample = origDeleteExample;
    }
});

test('等价性 6：Model.saveDB 在持久化前同步补齐缺失 _id 并返回存储 Promise', async () => {
    const storage = createStorage();
    const { Model } = loadApp(storage);
    await Model.init();

    const newWord = {
        word: '試す',
        kana: 'ためす',
        meaning: '尝试',
        folder: '默认词库',
        lang: 'ja',
        builtIn: false
    };
    Model.db.push(newWord);

    const pending = Model.saveDB();
    assert.ok(typeof newWord._id === 'string' && newWord._id.length > 0, 'saveDB 必须同步补齐 _id');
    assert.ok(pending && typeof pending.then === 'function', 'saveDB 必须保留返回 Promise 的语义');
    await pending;

    const persisted = storage.idb.get('userWords_v1');
    assert.ok(
        Array.isArray(persisted) && persisted.some(w => w._id === newWord._id && w.word === '試す'),
        '持久化结果应包含已分配稳定 _id 的词条'
    );
});
