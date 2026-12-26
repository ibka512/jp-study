(function (root, factory) {
    const api = factory();

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }

    root.ZhongriMotivationStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const STORAGE_KEY = 'motivationState_v1';
    const GOAL_OPTIONS = Object.freeze([10, 20, 30, 50]);
    const DEFAULT_GOAL = 20;
    const MAX_DAILY_LOG_DAYS = 180;
    const MAX_FREEZE_TOKENS = 2;
    const FREEZE_EARN_EVERY_DAYS = 5;

    const SEALS = Object.freeze([
        Object.freeze({ id: 'first_round', name: '初印', short: '初', desc: '完成首轮学习' }),
        Object.freeze({ id: 'daily_goal_1', name: '日课初成', short: '日', desc: '首次达成每日学习目标' }),
        Object.freeze({ id: 'combo_10', name: '十连无错', short: '十', desc: '单轮连击达到 10' }),
        Object.freeze({ id: 'combo_20', name: '二十连破', short: '廿', desc: '单轮连击达到 20' }),
        Object.freeze({ id: 'streak_3', name: '三日连印', short: '三', desc: '连续学习 3 天' }),
        Object.freeze({ id: 'streak_7', name: '七日长明', short: '七', desc: '连续学习 7 天' }),
        Object.freeze({ id: 'streak_30', name: '月印圆满', short: '月', desc: '连续学习 30 天' }),
        Object.freeze({ id: 'mastery_50', name: '五十初识', short: '伍', desc: '累计完全掌握 50 词' }),
        Object.freeze({ id: 'mastery_200', name: '双百破壁', short: '百', desc: '累计完全掌握 200 词' }),
        Object.freeze({ id: 'perfect_round', name: '秋毫无失', short: '净', desc: '单轮 ≥10 词且 100% 正确' })
    ]);

    const SEAL_BY_ID = Object.freeze(
        SEALS.reduce((acc, seal) => {
            acc[seal.id] = seal;
            return acc;
        }, {})
    );

    const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

    const formatDateKey = (input = new Date()) => {
        const d = input instanceof Date ? input : parseDateKey(input);
        if (!d) return '';
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    };

    const parseDateKey = value => {
        if (value instanceof Date && !Number.isNaN(value.getTime())) {
            return new Date(value.getFullYear(), value.getMonth(), value.getDate());
        }
        if (typeof value !== 'string') return null;
        const trimmed = value.trim();
        if (DATE_KEY_RE.test(trimmed)) {
            const [y, m, d] = trimmed.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
                return dt;
            }
            return null;
        }
        const parsed = new Date(trimmed);
        if (Number.isNaN(parsed.getTime())) return null;
        return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    };

    const normalizeGoal = raw => {
        const num = Math.round(Number(raw));
        return GOAL_OPTIONS.includes(num) ? num : DEFAULT_GOAL;
    };

    const createEmptyState = () => ({
        dailyCounts: {},
        bestCombo: 0,
        totalSessions: 0,
        seals: {},
        freezeTokens: 0,
        freezeUsedDates: [],
        lastFreezeMilestone: 0
    });

    const pruneDailyCounts = (dailyCounts, today = new Date()) => {
        const out = {};
        if (!dailyCounts || typeof dailyCounts !== 'object' || Array.isArray(dailyCounts)) {
            return out;
        }
        const todayDate = parseDateKey(today) || new Date();
        const keys = Object.keys(dailyCounts)
            .filter(k => DATE_KEY_RE.test(k))
            .sort();
        for (const k of keys) {
            const d = parseDateKey(k);
            if (!d) continue;
            const diffDays = Math.round((todayDate.getTime() - d.getTime()) / 86400000);
            if (diffDays > MAX_DAILY_LOG_DAYS || diffDays < -1) continue;
            const count = Math.max(0, Math.floor(Number(dailyCounts[k]) || 0));
            if (count > 0) out[k] = count;
        }
        return out;
    };

    const normalizeState = (raw, today = new Date()) => {
        const base = createEmptyState();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return base;
        }
        base.dailyCounts = pruneDailyCounts(raw.dailyCounts, today);
        base.bestCombo = Math.max(0, Math.floor(Number(raw.bestCombo) || 0));
        base.totalSessions = Math.max(0, Math.floor(Number(raw.totalSessions) || 0));

        if (raw.seals && typeof raw.seals === 'object' && !Array.isArray(raw.seals)) {
            for (const [id, dateStr] of Object.entries(raw.seals)) {
                if (Object.prototype.hasOwnProperty.call(SEAL_BY_ID, id) && DATE_KEY_RE.test(String(dateStr || ''))) {
                    base.seals[id] = String(dateStr);
                }
            }
        }

        base.freezeTokens = Math.min(MAX_FREEZE_TOKENS, Math.max(0, Math.floor(Number(raw.freezeTokens) || 0)));
        if (Array.isArray(raw.freezeUsedDates)) {
            const used = new Set();
            for (const entry of raw.freezeUsedDates) {
                const s = String(entry || '').trim();
                if (DATE_KEY_RE.test(s)) used.add(s);
            }
            base.freezeUsedDates = [...used].sort().slice(-60);
        }
        base.lastFreezeMilestone = Math.max(0, Math.floor(Number(raw.lastFreezeMilestone) || 0));
        return base;
    };

    const load = (storage, today = new Date()) => {
        if (!storage || typeof storage.getItem !== 'function') return createEmptyState();
        try {
            const raw = storage.getItem(STORAGE_KEY);
            if (!raw) return createEmptyState();
            return normalizeState(JSON.parse(raw), today);
        } catch (_) {
            return createEmptyState();
        }
    };

    const save = (state, storage, today = new Date()) => {
        const normalized = normalizeState(state, today);
        if (!storage || typeof storage.setItem !== 'function') return normalized;
        try {
            storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch (err) {
            console.warn('[MotivationStore] 写入失败', err);
        }
        return normalized;
    };

    const addDays = (date, delta) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);

    /**
     * Compute effective streak using real studied dates plus previously-used freeze dates.
     * Optionally auto-consumes 1 freeze token if ONLY yesterday was missed while the day before was studied.
     */
    const calculateEffectiveStreak = (studiedDatesInput, freezeUsedDatesInput = [], freezeTokens = 0, todayInput = new Date(), { consumeFreeze = false } = {}) => {
        const today = parseDateKey(todayInput) || new Date();
        const studied = new Set();
        const iter = studiedDatesInput instanceof Set ? studiedDatesInput : (Array.isArray(studiedDatesInput) ? studiedDatesInput : []);
        for (const item of iter) {
            const key = formatDateKey(item);
            if (key) studied.add(key);
        }

        const used = new Set();
        for (const item of (Array.isArray(freezeUsedDatesInput) ? freezeUsedDatesInput : [])) {
            const key = formatDateKey(item);
            if (key && !studied.has(key)) used.add(key);
        }

        let tokens = Math.min(MAX_FREEZE_TOKENS, Math.max(0, Math.floor(Number(freezeTokens) || 0)));
        const todayKey = formatDateKey(today);
        const yesterday = addDays(today, -1);
        const yesterdayKey = formatDateKey(yesterday);
        const twoDaysAgoKey = formatDateKey(addDays(today, -2));

        let consumedDate = '';
        if (consumeFreeze && tokens > 0 && !studied.has(yesterdayKey) && !used.has(yesterdayKey) && studied.has(twoDaysAgoKey)) {
            used.add(yesterdayKey);
            tokens -= 1;
            consumedDate = yesterdayKey;
        }

        const activeDates = new Set([...studied, ...used]);
        let cursor = studied.has(todayKey) ? today : yesterday;
        if (!activeDates.has(formatDateKey(cursor))) {
            return {
                streak: 0,
                freezeTokens: tokens,
                freezeUsedDates: [...used].sort().slice(-60),
                consumedDate
            };
        }

        let streak = 0;
        let guard = 0;
        while (guard < 4000 && activeDates.has(formatDateKey(cursor))) {
            if (studied.has(formatDateKey(cursor))) {
                streak += 1;
            }
            cursor = addDays(cursor, -1);
            guard += 1;
        }

        return {
            streak,
            freezeTokens: tokens,
            freezeUsedDates: [...used].sort().slice(-60),
            consumedDate
        };
    };

    const maybeAwardFreezeToken = (state, effectiveStreak) => {
        const milestone = Math.floor(effectiveStreak / FREEZE_EARN_EVERY_DAYS) * FREEZE_EARN_EVERY_DAYS;
        if (milestone >= FREEZE_EARN_EVERY_DAYS && milestone > (state.lastFreezeMilestone || 0)) {
            state.lastFreezeMilestone = milestone;
            if (state.freezeTokens < MAX_FREEZE_TOKENS) {
                state.freezeTokens += 1;
                return true;
            }
        }
        return false;
    };

    const recordWordProgress = (state, delta = 1, todayInput = new Date()) => {
        const next = normalizeState(state, todayInput);
        const key = formatDateKey(todayInput);
        const inc = Math.max(0, Math.floor(Number(delta) || 0));
        if (key && inc > 0) {
            next.dailyCounts[key] = (next.dailyCounts[key] || 0) + inc;
        }
        return next;
    };

    const evaluateSessionRewards = (rawState, sessionStats = {}, context = {}) => {
        const today = parseDateKey(context.today) || new Date();
        const todayKey = formatDateKey(today);
        const state = normalizeState(rawState, today);
        const dailyGoal = normalizeGoal(context.dailyGoal);
        const prevTodayCount = state.dailyCounts[todayKey] || 0;

        const wordsCount = Math.max(0, Math.floor(Number(sessionStats.wordsCount) || 0));
        const attempts = Math.max(0, Math.floor(Number(sessionStats.attempts) || 0));
        const correctCount = Math.max(0, Math.floor(Number(sessionStats.correctCount) || 0));
        const maxCombo = Math.max(0, Math.floor(Number(sessionStats.maxCombo) || 0));
        const totalMastered = Math.max(0, Math.floor(Number(context.totalMastered) || 0));
        const countAdded = Boolean(sessionStats.alreadyCountedLive) ? 0 : wordsCount;

        if (countAdded > 0) {
            state.dailyCounts[todayKey] = prevTodayCount + countAdded;
        }
        const todayCount = state.dailyCounts[todayKey] || 0;
        const goalJustCompleted = prevTodayCount < dailyGoal && todayCount >= dailyGoal;
        const remainingToGoal = Math.max(0, dailyGoal - todayCount);

        state.totalSessions += 1;
        if (maxCombo > state.bestCombo) state.bestCombo = maxCombo;

        const studiedDates = new Set(context.studiedDates || []);
        if (wordsCount > 0 || todayCount > 0) studiedDates.add(todayKey);
        const streakResult = calculateEffectiveStreak(
            studiedDates,
            state.freezeUsedDates,
            state.freezeTokens,
            today,
            { consumeFreeze: true }
        );
        state.freezeTokens = streakResult.freezeTokens;
        state.freezeUsedDates = streakResult.freezeUsedDates;
        const freezeEarned = maybeAwardFreezeToken(state, streakResult.streak);

        const newlyUnlockedSeals = [];
        const unlock = id => {
            if (!state.seals[id] && SEAL_BY_ID[id]) {
                state.seals[id] = todayKey;
                newlyUnlockedSeals.push(SEAL_BY_ID[id]);
            }
        };

        if (state.totalSessions >= 1) unlock('first_round');
        if (todayCount >= dailyGoal) unlock('daily_goal_1');
        if (maxCombo >= 10 || state.bestCombo >= 10) unlock('combo_10');
        if (maxCombo >= 20 || state.bestCombo >= 20) unlock('combo_20');
        if (streakResult.streak >= 3) unlock('streak_3');
        if (streakResult.streak >= 7) unlock('streak_7');
        if (streakResult.streak >= 30) unlock('streak_30');
        if (totalMastered >= 50) unlock('mastery_50');
        if (totalMastered >= 200) unlock('mastery_200');
        if (wordsCount >= 10 && attempts >= 10 && correctCount === attempts) unlock('perfect_round');

        return {
            state,
            todayKey,
            todayCount,
            dailyGoal,
            goalJustCompleted,
            remainingToGoal,
            newlyUnlockedSeals,
            effectiveStreak: streakResult.streak,
            freezeTokens: state.freezeTokens,
            freezeEarned,
            freezeConsumedDate: streakResult.consumedDate
        };
    };

    const mergeStates = (localRaw, remoteRaw, today = new Date()) => {
        const loc = normalizeState(localRaw, today);
        const rem = normalizeState(remoteRaw, today);
        const merged = createEmptyState();

        const dayKeys = new Set([...Object.keys(loc.dailyCounts), ...Object.keys(rem.dailyCounts)]);
        for (const key of dayKeys) {
            merged.dailyCounts[key] = Math.max(loc.dailyCounts[key] || 0, rem.dailyCounts[key] || 0);
        }
        merged.dailyCounts = pruneDailyCounts(merged.dailyCounts, today);

        merged.bestCombo = Math.max(loc.bestCombo, rem.bestCombo);
        merged.totalSessions = Math.max(loc.totalSessions, rem.totalSessions);
        merged.freezeTokens = Math.min(MAX_FREEZE_TOKENS, Math.max(loc.freezeTokens, rem.freezeTokens));
        merged.lastFreezeMilestone = Math.max(loc.lastFreezeMilestone, rem.lastFreezeMilestone);

        const used = new Set([...loc.freezeUsedDates, ...rem.freezeUsedDates]);
        merged.freezeUsedDates = [...used].sort().slice(-60);

        const sealIds = new Set([...Object.keys(loc.seals), ...Object.keys(rem.seals)]);
        for (const id of sealIds) {
            const ld = loc.seals[id];
            const rd = rem.seals[id];
            if (ld && rd) merged.seals[id] = ld <= rd ? ld : rd;
            else merged.seals[id] = ld || rd;
        }
        return merged;
    };

    return Object.freeze({
        STORAGE_KEY,
        GOAL_OPTIONS,
        DEFAULT_GOAL,
        MAX_FREEZE_TOKENS,
        SEALS,
        SEAL_BY_ID,
        formatDateKey,
        parseDateKey,
        normalizeGoal,
        createEmptyState,
        normalizeState,
        load,
        save,
        calculateEffectiveStreak,
        recordWordProgress,
        evaluateSessionRewards,
        mergeStates
    });
});
