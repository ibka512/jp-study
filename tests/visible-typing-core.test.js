'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const VT = require('../visible-typing-core.js');
const SettingsStore = require('../settings-store.js');

test('P0-1: 英语可见跟打支持逐字绿红状态、忽略大小写、原地错字提示不移位与空格冷却', () => {
    let clock = 1000;
    const session = VT.createVisibleTypingSession({
        word: { word: 'Abandon', lang: 'en' },
        repeatTarget: 1,
        spaceCooldownTime: 300,
        now: () => clock
    });

    // 正确敲入 ab
    assert.equal(session.inputKey({ key: 'a', code: 'KeyA' }).event, 'typed');
    assert.equal(session.inputKey({ key: 'b', code: 'KeyB' }).event, 'typed');

    // 在第 3 位敲错 x：当前位标红但不推进光标，后续直接敲正确字母即可继续
    const wrongRes = session.inputKey({ key: 'x', code: 'KeyX' });
    assert.equal(wrongRes.event, 'wrong_char');
    assert.equal(wrongRes.snapshot.inputText, 'ab');
    assert.equal(wrongRes.snapshot.hasWrong, true);
    assert.equal(wrongRes.snapshot.typoCount, 1);
    assert.equal(wrongRes.snapshot.charStates[0].status, 'correct');
    assert.equal(wrongRes.snapshot.charStates[2].status, 'wrong');

    // 直接继续敲正确字母 andon，无需连按退格
    let lastRes = null;
    'andon'.split('').forEach(ch => {
        lastRes = session.inputKey({ key: ch, code: `Key${ch.toUpperCase()}` });
    });
    assert.equal(lastRes.event, 'completed_word');
    assert.equal(lastRes.snapshot.completed, true);
    assert.equal(lastRes.snapshot.typoCount, 1);

    // Space cooldown check
    assert.equal(session.canSpaceAdvance(), false);
    clock += 350;
    assert.equal(session.canSpaceAdvance(), true);
});

test('P0-1: 英语多词短语支持空格、撇号与 IME Process/code 回退', () => {
    const session = VT.createVisibleTypingSession({
        word: { word: "don't give up", lang: 'en' }
    });

    const leadingSpace = session.inputKey({ key: ' ', code: 'Space' });
    assert.equal(leadingSpace.handled, false);

    // 模拟中文/日语输入法下 key === 'Process' 但 code === 'KeyD'
    const imeRes = session.inputKey({ key: 'Process', code: 'KeyD', isComposing: true });
    assert.equal(imeRes.event, 'typed');
    assert.equal(imeRes.snapshot.inputText, 'd');

    let lastRes = null;
    "on't give up".split('').forEach(ch => {
        lastRes = session.inputKey({ key: ch, code: ch === ' ' ? 'Space' : '' });
    });
    assert.equal(lastRes.event, 'completed_word');
    assert.equal(lastRes.snapshot.completed, true);
});

test('P0-1: 日语假名跟打支持罗马音直打、促音、拨音、片假名等价、词尾单 n 与含汉字假名清洗', () => {
    // 1. 促音 + 词尾拨音：きっさてん (喫茶店)
    const s1 = VT.createVisibleTypingSession({
        word: { word: '喫茶店', kana: '【きっさてん】', lang: 'ja' }
    });
    let res1 = null;
    'kissaten'.split('').forEach(ch => {
        res1 = s1.inputKey({ key: ch });
    });
    assert.equal(res1.event, 'completed_word');
    assert.equal(res1.snapshot.completed, true);

    // 2. 片假名 + 长音：コーヒー
    const s2 = VT.createVisibleTypingSession({
        word: { word: 'コーヒー', kana: 'コーヒー', lang: 'ja' }
    });
    let res2 = null;
    'ko-hi-'.split('').forEach(ch => {
        res2 = s2.inputKey({ key: ch });
    });
    assert.equal(res2.event, 'completed_word');
    assert.equal(res2.snapshot.completed, true);

    // 3. 假名字段混入汉字的内置词（如 徐々にじょじょに）应自动剥离汉字
    const s3 = VT.createVisibleTypingSession({
        word: { word: '徐々に', kana: '徐々にじょじょに', lang: 'ja' }
    });
    assert.equal(s3.getSnapshot().targetText, 'じょじょに');
    let res3 = null;
    'jojoni'.split('').forEach(ch => {
        res3 = s3.inputKey({ key: ch });
    });
    assert.equal(res3.event, 'completed_word');
});

test('P0-2: repeatTarget > 1 时原地重复跟打并在末遍触发 completed_word', () => {
    const session = VT.createVisibleTypingSession({
        word: { word: 'cat', lang: 'en' },
        repeatTarget: 2
    });

    let r1 = null;
    'cat'.split('').forEach(ch => { r1 = session.inputKey({ key: ch }); });
    assert.equal(r1.event, 'completed_repeat');
    assert.equal(r1.snapshot.repeatDone, 1);
    assert.equal(r1.snapshot.completed, false);

    session.resetForNextRepeat();
    let r2 = null;
    'cat'.split('').forEach(ch => { r2 = session.inputKey({ key: ch }); });
    assert.equal(r2.event, 'completed_word');
    assert.equal(r2.snapshot.repeatDone, 2);
    assert.equal(r2.snapshot.completed, true);
});

test('P1-2 & P2-2: 全角标点映射、首条例句提取与串播判定', () => {
    assert.equal(
        VT.normalizeFullWidthKey({ key: '—', code: 'Minus', shiftKey: false }, 'ー'),
        'ー'
    );
    assert.equal(
        VT.normalizeFullWidthKey({ key: '’', code: 'Quote', shiftKey: false }, "'"),
        "'"
    );

    const ex = '$\\overset{きせつ}{季節}$の変わり目 / 季节交替 || 次の例 / 下一句';
    assert.equal(VT.extractFirstExampleText(ex), '季節の変わり目');

    assert.equal(
        VT.shouldChainFirstSentence({
            autoPlayFirstSentence: true,
            mode: 'pendulum',
            isWordVisible: true,
            exampleText: ex,
            alreadyPlayed: false
        }),
        true
    );
    assert.equal(
        VT.shouldChainFirstSentence({
            autoPlayFirstSentence: false,
            mode: 'pendulum',
            isWordVisible: true,
            exampleText: ex,
            alreadyPlayed: false
        }),
        false
    );

    const backupKeys = SettingsStore.getBackupKeys();
    [
        'studyVisibleTyping',
        'typingRepeatCount',
        'autoNextOnTyped',
        'waitTimeForChangeWord',
        'spaceCooldownTime',
        'typingKeySound',
        'autoPlayFirstSentence'
    ].forEach(k => assert.ok(backupKeys.includes(k), `missing backup key ${k}`));
});

test('词根联动第 1 项: 精确对齐与词干微变对齐（accommodate / academic）及实时词素状态流转', () => {
    const exact = VT.alignWordToRoots('accommodate', 'ac(加强)-com(共同)-mod(模式)-ate(动词后缀)');
    assert.ok(exact);
    assert.equal(exact.exact, true);
    assert.deepEqual(
        exact.segments.map(s => s.text),
        ['ac', 'com', 'mod', 'ate']
    );

    const st0 = VT.getMorphemeTypingStates(exact, 0, { completed: false, hasWrong: false });
    assert.deepEqual(st0.map(s => s.status), ['active', 'pending', 'pending', 'pending']);

    const st2 = VT.getMorphemeTypingStates(exact, 2, { completed: false, hasWrong: false });
    assert.deepEqual(st2.map(s => s.status), ['done', 'active', 'pending', 'pending']);

    const stWrong = VT.getMorphemeTypingStates(exact, 3, { completed: false, hasWrong: true });
    assert.deepEqual(stWrong.map(s => s.status), ['done', 'wrong', 'pending', 'pending']);

    const stDone = VT.getMorphemeTypingStates(exact, 11, { completed: true, hasWrong: false });
    assert.deepEqual(stDone.map(s => s.status), ['done', 'done', 'done', 'done']);

    // 词干微变兼容：academic => academy(学院)-ic(形容词后缀)
    const fuzzy = VT.alignWordToRoots('academic', 'academy(学院)-ic(形容词后缀)');
    assert.ok(fuzzy);
    assert.equal(fuzzy.exact, false);
    assert.deepEqual(fuzzy.segments.map(s => s.text), ['academ', 'ic']);
});

test('词根联动第 2 项: 默写分级脚手架先露结构与中文逻辑，再逐词素揭晓英文', () => {
    const s1 = VT.buildRootScaffoldState('accelerate', 'ac(加强)-celer(速度)-ate(动词后缀)', 1);
    assert.ok(s1);
    assert.equal(s1.maxStage, 4);
    assert.equal(s1.isFullyRevealed, false);
    assert.deepEqual(s1.items.map(i => i.text), ['■■', '■■■■■', '■■■']);
    assert.deepEqual(s1.items.map(i => i.meaning), ['加强', '速度', '动词后缀']);

    const s2 = VT.buildRootScaffoldState('accelerate', 'ac(加强)-celer(速度)-ate(动词后缀)', 2);
    assert.deepEqual(s2.items.map(i => i.text), ['ac', '■■■■■', '■■■']);
    assert.equal(s2.isFullyRevealed, false);

    const s4 = VT.buildRootScaffoldState('accelerate', 'ac(加强)-celer(速度)-ate(动词后缀)', 4);
    assert.deepEqual(s4.items.map(i => i.text), ['ac', 'celer', 'ate']);
    assert.equal(s4.isFullyRevealed, true);
});

test('P2-3(a): visible-typing-core 导出 ROMAJI_MAP/hasRomajiPrefix/consumeRomajiBuffer，app.js RomajiEngine 复用且语义等价', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const vm = require('node:vm');
    const { loadApp } = require('./helpers/app-runtime');

    assert.equal(typeof VT.ROMAJI_MAP, 'object');
    assert.equal(VT.ROMAJI_MAP.shi, 'し');
    assert.equal(typeof VT.hasRomajiPrefix, 'function');
    assert.equal(typeof VT.consumeRomajiBuffer, 'function');

    const appSource = fs.readFileSync(path.resolve(__dirname, '../app.js'), 'utf8');
    assert.doesNotMatch(
        appSource,
        /"ka":"か","ki":"き","ku":"く"/,
        'app.js 的 RomajiEngine 不应再保留重复的罗马音映射表'
    );

    const { context } = loadApp();
    const RomajiEngine = vm.runInContext('RomajiEngine', context);
    const loadedVT = context.ZhongriVisibleTypingCore;
    assert.equal(RomajiEngine.map, loadedVT.ROMAJI_MAP, 'RomajiEngine.map 应直接复用 visible-typing-core 的 ROMAJI_MAP');

    const typeSeq = (str) => {
        for (const ch of str) RomajiEngine.input(ch);
    };

    // 平假名：促音、拨音、长音、词尾 n
    RomajiEngine.reset();
    typeSeq('gakkou');
    assert.equal(RomajiEngine.getFinalText(), 'がっこう');

    RomajiEngine.reset();
    typeSeq('kanji');
    assert.equal(RomajiEngine.getFinalText(), 'かんじ');

    RomajiEngine.reset();
    typeSeq("hon");
    assert.equal(RomajiEngine.buffer, 'n');
    assert.equal(RomajiEngine.getFinalText(), 'ほん');

    // Backspace 先删 buffer 再删 raw
    RomajiEngine.reset();
    typeSeq('kat');
    assert.equal(RomajiEngine.raw, 'か');
    assert.equal(RomajiEngine.buffer, 't');
    RomajiEngine.input('Backspace');
    assert.equal(RomajiEngine.raw, 'か');
    assert.equal(RomajiEngine.buffer, '');
    RomajiEngine.input('Backspace');
    assert.equal(RomajiEngine.raw, '');

    // 片假名模式：促音/拨音/长音/词尾 n
    RomajiEngine.reset();
    RomajiEngine.mode = 'katakana';
    typeSeq('konpyu-ta-');
    assert.equal(RomajiEngine.getFinalText(), 'コンピューター');

    RomajiEngine.reset();
    RomajiEngine.mode = 'katakana';
    typeSeq('kattan');
    assert.equal(RomajiEngine.getFinalText(), 'カッタン');

    // 非法前缀自动丢弃不卡死 & 公共辅助方法
    RomajiEngine.reset();
    typeSeq('qa');
    assert.equal(RomajiEngine.getFinalText(), 'あ');
    assert.equal(RomajiEngine.hasPrefix('sh'), true);
    assert.equal(RomajiEngine.hasPrefix('q'), false);
    assert.equal(RomajiEngine.toHiragana('カタカナ'), 'かたかな');
    assert.equal(RomajiEngine.toKatakana('ひらがな'), 'ヒラガナ');
});

