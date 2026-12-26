'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../motivation-store.js');

function createMemStorage() {
    const map = new Map();
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(k, String(v)); },
        removeItem(k) { map.delete(k); }
    };
}

test('motivation-store: 每日计数、目标达标与印章解锁', () => {
    const today = new Date(2026, 11, 26); // 2026-12-26
    const empty = store.createEmptyState();

    const r1 = store.evaluateSessionRewards(
        empty,
        { wordsCount: 12, attempts: 12, correctCount: 12, maxCombo: 12 },
        { today, dailyGoal: 20, totalMastered: 52, studiedDates: ['2026-12-24', '2026-12-25', '2026-12-26'] }
    );
    assert.equal(r1.todayCount, 12);
    assert.equal(r1.remainingToGoal, 8);
    assert.equal(r1.goalJustCompleted, false);
    assert.equal(r1.effectiveStreak, 3);
    const ids1 = r1.newlyUnlockedSeals.map(s => s.id);
    assert.ok(ids1.includes('first_round'));
    assert.ok(ids1.includes('combo_10'));
    assert.ok(ids1.includes('streak_3'));
    assert.ok(ids1.includes('mastery_50'));
    assert.ok(ids1.includes('perfect_round'));
    assert.ok(!ids1.includes('daily_goal_1'));

    const r2 = store.evaluateSessionRewards(
        r1.state,
        { wordsCount: 10, attempts: 10, correctCount: 8, maxCombo: 5 },
        { today, dailyGoal: 20, totalMastered: 55, studiedDates: ['2026-12-24', '2026-12-25', '2026-12-26'] }
    );
    assert.equal(r2.todayCount, 22);
    assert.equal(r2.remainingToGoal, 0);
    assert.equal(r2.goalJustCompleted, true);
    assert.deepEqual(r2.newlyUnlockedSeals.map(s => s.id), ['daily_goal_1']);
});

test('motivation-store: 连续 5 天攒护签印，漏签 1 天自动消耗护签印保连击', () => {
    const day5 = new Date(2026, 11, 20);
    const earned = store.evaluateSessionRewards(
        store.createEmptyState(),
        { wordsCount: 5, attempts: 5, correctCount: 5, maxCombo: 5 },
        {
            today: day5,
            dailyGoal: 10,
            studiedDates: ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']
        }
    );
    assert.equal(earned.effectiveStreak, 5);
    assert.equal(earned.freezeEarned, true);
    assert.equal(earned.freezeTokens, 1);

    // 2026-12-21 漏签，2026-12-22 回来学习 -> 自动消耗 1 枚护签印桥接 12-21
    const resumed = store.calculateEffectiveStreak(
        new Set(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-22']),
        earned.state.freezeUsedDates,
        earned.freezeTokens,
        new Date(2026, 11, 22),
        { consumeFreeze: true }
    );
    assert.equal(resumed.consumedDate, '2026-12-21');
    assert.equal(resumed.freezeTokens, 0);
    assert.equal(resumed.streak, 6);
});

test('motivation-store: 本地持久化与多端 mergeStates 无冲突合并', () => {
    const storage = createMemStorage();
    const today = new Date(2026, 11, 26);

    const local = store.normalizeState({
        dailyCounts: { '2026-12-25': 10, '2026-12-26': 14 },
        bestCombo: 9,
        totalSessions: 3,
        seals: { first_round: '2026-12-25', streak_3: '2026-12-26' },
        freezeTokens: 1,
        freezeUsedDates: ['2026-12-20']
    }, today);
    store.save(local, storage, today);
    assert.deepEqual(store.load(storage, today), local);

    const remote = {
        dailyCounts: { '2026-12-25': 18, '2026-12-26': 6 },
        bestCombo: 15,
        totalSessions: 5,
        seals: { first_round: '2026-12-24', combo_10: '2026-12-26' },
        freezeTokens: 2,
        freezeUsedDates: ['2026-12-21']
    };
    const merged = store.mergeStates(local, remote, today);
    assert.equal(merged.dailyCounts['2026-12-25'], 18);
    assert.equal(merged.dailyCounts['2026-12-26'], 14);
    assert.equal(merged.bestCombo, 15);
    assert.equal(merged.totalSessions, 5);
    assert.equal(merged.seals.first_round, '2026-12-24'); // 取最早解锁日期
    assert.equal(merged.seals.streak_3, '2026-12-26');
    assert.equal(merged.seals.combo_10, '2026-12-26');
    assert.equal(merged.freezeTokens, 2);
    assert.deepEqual(merged.freezeUsedDates, ['2026-12-20', '2026-12-21']);
});

test('motivation-store: 目标值归一化与脏数据容错', () => {
    assert.equal(store.normalizeGoal(10), 10);
    assert.equal(store.normalizeGoal('30'), 30);
    assert.equal(store.normalizeGoal(999), 20);
    const bad = store.normalizeState({ dailyCounts: { bad: 5, '2026-12-26': -3 }, seals: { fake: '2026-12-26' } }, new Date(2026, 11, 26));
    assert.deepEqual(bad.dailyCounts, {});
    assert.deepEqual(bad.seals, {});
});

test('motivation-store: app.js 备份/恢复与 sync-client.js mergeSyncData 向后兼容 motivationState', () => {
    const syncClient = require('../sync-client.js');
    const local = {
        userWords: [], wordOverrides: {}, folders: ['默认词库'], folderLangs: { '默认词库': 'ja' },
        stars: [], records: [], mtGroupClears: {}, mtWordClears: {}, fsrsCards: {}, fsrsReviewLogs: [],
        motivationState: {
            dailyCounts: { '2026-12-26': 12 },
            bestCombo: 8,
            totalSessions: 2,
            seals: { first_round: '2026-12-25' },
            freezeTokens: 1,
            freezeUsedDates: ['2026-12-20']
        }
    };
    const remote = {
        userWords: [], wordOverrides: {}, folders: ['默认词库'], folderLangs: { '默认词库': 'ja' },
        stars: [], records: [], mtGroupClears: {}, mtWordClears: {}, fsrsCards: {}, fsrsReviewLogs: [],
        motivationState: {
            dailyCounts: { '2026-12-26': 18, '2026-12-25': 5 },
            bestCombo: 14,
            totalSessions: 4,
            seals: { first_round: '2026-12-24', combo_10: '2026-12-26' },
            freezeTokens: 2,
            freezeUsedDates: ['2026-12-21']
        }
    };
    const merged = syncClient.mergeSyncData(local, remote);
    assert.equal(merged.motivationState.dailyCounts['2026-12-26'], 18);
    assert.equal(merged.motivationState.dailyCounts['2026-12-25'], 5);
    assert.equal(merged.motivationState.bestCombo, 14);
    assert.equal(merged.motivationState.totalSessions, 4);
    assert.equal(merged.motivationState.seals.first_round, '2026-12-24');
    assert.equal(merged.motivationState.seals.combo_10, '2026-12-26');
    assert.equal(merged.motivationState.freezeTokens, 2);
    assert.deepEqual(merged.motivationState.freezeUsedDates, ['2026-12-20', '2026-12-21']);

    // 旧版云端快照缺少 motivationState 仍通过 validateRemoteData
    const legacy = { ...local };
    delete legacy.motivationState;
    assert.equal(syncClient.validateRemoteData(legacy).ok, true);
});

test('motivation-store: startQuickSprint 清空旧分组且 finishPendulum 不误记分组通关或三杠掌握', () => {
    const { loadApp } = require('./helpers/app-runtime');
    const { Model, Controller, View } = loadApp();
    Model.db = [
        { _id: 'ja-1', lang: 'ja', word: '元気', kana: 'げんき', meaning: '精神', folder: '默认词库' },
        { _id: 'ja-2', lang: 'ja', word: '学校', kana: 'がっこう', meaning: '学校', folder: '默认词库' }
    ];
    Model.state.currentLangMode = 'ja';
    Model.state.currentGroupKey = 'group|all|all|0';
    Model.state.currentGroupLabel = '默认词库（第 1–10 词）';
    Model.mtGroupClears = {};
    Model.mtWordClears = {};
    View.showPage = () => {};
    View.renderStudyCard = () => {};
    View.updateComboBadge = () => {};
    let summaryArgs = null;
    Controller.showStudySummary = args => { summaryArgs = args; };

    Controller.startQuickSprint(2);
    assert.equal(Model.state.currentGroupKey, '');
    assert.equal(Model.state.isQuickSprint, true);
    assert.match(Model.state.currentGroupLabel, /3 分钟速刷/);

    Controller.finishPendulum();
    assert.equal(Model.state.isQuickSprint, false);
    assert.equal(Object.keys(Model.mtGroupClears).length, 0);
    assert.equal(Object.keys(Model.mtWordClears).length, 0);
    assert.equal(summaryArgs.allowNextGroup, false);
    assert.equal(summaryArgs.title, '速刷完成');
});

test('motivation-store: clearLearningProgress 重置 motivationState', async () => {
    const { loadApp } = require('./helpers/app-runtime');
    const { Model, Controller, context } = loadApp();
    Model.motivationState = store.normalizeState({
        dailyCounts: { [store.formatDateKey(new Date())]: 15 },
        bestCombo: 12,
        totalSessions: 4,
        seals: { first_round: '2026-12-26', mastery_200: '2026-12-26' },
        freezeTokens: 2,
        freezeUsedDates: ['2026-12-20']
    });
    Model.saveMotivationState();
    Controller.runSafeDataOperation = async (_tag, fn) => { await fn(); };

    await Controller.clearLearningProgress();
    assert.equal(Object.keys(Model.motivationState.dailyCounts).length, 0);
    assert.equal(Object.keys(Model.motivationState.seals).length, 0);
    assert.equal(Model.motivationState.bestCombo, 0);
    assert.equal(Model.motivationState.totalSessions, 0);
    assert.equal(Model.motivationState.freezeTokens, 0);
    const saved = JSON.parse(context.localStorage.getItem('motivationState_v1'));
    assert.deepEqual(saved.seals, {});
});

test('motivation-store: saveMotivationState 触发 study:data-changed 通知云同步', () => {
    const { loadApp } = require('./helpers/app-runtime');
    const { Model, context } = loadApp();
    let emitted = 0;
    context.ZhongriHooks.on('study:data-changed', payload => {
        if (payload?.source === 'motivationState') emitted += 1;
    });
    Model.incrementTodayProgress(1);
    assert.equal(emitted, 1);
});

test('motivation-store: 提前退出速刷重置 isQuickSprint，且长按打卡 punchTimer 不含 isQuickSprint 崩溃分支', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const appSrc = fs.readFileSync(path.resolve(__dirname, '../app.js'), 'utf8');

    // 1. punchTimer 回调内绝不能混入 finishPendulum 的 isQuickSprint 代码块（避免 ReferenceError: groupLabel is not defined）
    const punchMatch = appSrc.match(/punchTimer\s*=\s*setTimeout\(\(\)\s*=>\s*\{([\s\S]*?)\},\s*1500\);/);
    assert.ok(punchMatch, '未找到 punchTimer 回调');
    assert.doesNotMatch(punchMatch[1], /isQuickSprint|groupLabel|finishedMode/, 'punchTimer 不得包含 isQuickSprint / 未声明变量');

    // 2. btn-exit-study 回调必须重置 Model.state.isQuickSprint = false
    const exitMatch = appSrc.match(/View\.getEl\('btn-exit-study'\)\.addEventListener\('click',\s*\(\)\s*=>\s*\{([\s\S]*?)\}\);/);
    assert.ok(exitMatch, '未找到 btn-exit-study 监听');
    assert.match(exitMatch[1], /Model\.state\.isQuickSprint\s*=\s*false\s*;/, 'btn-exit-study 必须重置 isQuickSprint');
});

test('motivation-store: startQuickSprint 跳过 status === resolved 或 totalWrong <= 0 的错题本条目', () => {
    const { loadApp } = require('./helpers/app-runtime');
    const { Model, Controller, View } = loadApp();
    Model.db = [
        { _id: 'ja-1', lang: 'ja', word: '已解决', kana: 'かいけつ', meaning: '已解决词', folder: '默认词库' },
        { _id: 'ja-2', lang: 'ja', word: '零错词', kana: 'ぜろ', meaning: '零错词', folder: '默认词库' },
        { _id: 'ja-3', lang: 'ja', word: '活跃错', kana: 'かつやく', meaning: '活跃错词', folder: '默认词库' },
        { _id: 'ja-4', lang: 'ja', word: '普通词', kana: 'ふつう', meaning: '普通词', folder: '默认词库' }
    ];
    Model.rebuildCombinedDB = () => {};
    Model._wordByIdMap = new Map(Model.db.map(w => [w._id, w]));
    Model.state.currentLangMode = 'ja';
    Model.getDueFsrsCards = () => [];
    Model.wrongBook = {
        'ja-1': { totalWrong: 3, status: 'resolved' },
        'ja-2': { totalWrong: 0, status: 'active' },
        'ja-3': { totalWrong: 2, status: 'active' }
    };
    Controller.getStudyGroup = () => ({ sourceWords: [] });
    View.showPage = () => {};
    View.renderStudyCard = () => {};
    View.updateComboBadge = () => {};

    Controller.startQuickSprint(1);
    assert.equal(Model.state.studyQueue.length, 1);
    assert.equal(Model.db[Model.state.studyQueue[0]]._id, 'ja-3');
});

test('motivation-store: getStudiedDateSet 与 calculateStats 纳入 motivationState.dailyCounts 学习日', () => {
    const { loadApp } = require('./helpers/app-runtime');
    const { Model } = loadApp();
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const todayKey = store.formatDateKey(today);
    const yesterdayKey = store.formatDateKey(yesterday);

    Model.records = [];
    Model.fsrsReviewLogs = [];
    Model.motivationState = store.normalizeState({
        dailyCounts: { [yesterdayKey]: 10, [todayKey]: 5 }
    }, today);

    const studied = Model.getStudiedDateSet();
    assert.ok(studied.has(yesterdayKey), '应包含昨日 dailyCounts 学习日');
    assert.ok(studied.has(todayKey), '应包含今日 dailyCounts 学习日');

    const stats = Model.calculateStats();
    assert.equal(stats.totalDays, 2);
    assert.equal(stats.streak, 2);
});
