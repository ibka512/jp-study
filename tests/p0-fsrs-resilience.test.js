'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const scheduler = require('../fsrs-scheduler.js');
const { loadApp } = require('./helpers/app-runtime');

test('P0-2: FSRS 调度器兼容 24h/72h 未来 last_review 与各类损坏字段且不抛错', () => {
    const now = new Date('2026-07-22T00:00:00.000Z');
    const validCard = scheduler.review(null, 'good', now).card;

    for (const hours of [24, 72]) {
        const futureCard = {
            ...validCard,
            last_review: new Date(now.getTime() + hours * 3600 * 1000).toISOString()
        };
        const hydrated = scheduler.hydrate(futureCard, now);
        assert.ok(hydrated.last_review instanceof Date);
        assert.ok(hydrated.last_review.getTime() <= now.getTime(), `${hours}h 未来 last_review 应被钳制`);

        const preview = scheduler.preview(futureCard, now);
        for (const key of ['again', 'hard', 'good', 'easy']) {
            assert.ok(preview[key].card.due, `${hours}h preview.${key} 应返回有效 due`);
        }
        const reviewed = scheduler.review(futureCard, 'good', now);
        assert.ok(reviewed.card.due, `${hours}h review 应返回有效 due`);
    }

    const malformedCases = [
        { ...validCard, stability: null },
        { ...validCard, state: 2, stability: 0 },
        { ...validCard, state: 2, difficulty: 0 },
        { ...validCard, state: 2, difficulty: NaN },
        { ...validCard, state: 'bad' },
        { ...validCard, state: 9 },
        { ...validCard, reps: -1 },
        { ...validCard, lapses: NaN }
    ];

    for (const bad of malformedCases) {
        const hydrated = scheduler.hydrate(bad, now);
        assert.equal(hydrated.state, 0);
        assert.equal(hydrated.stability, 0);
        assert.equal(hydrated.difficulty, 0);
        assert.equal(hydrated.reps, 0);
        assert.equal(hydrated.lapses, 0);

        const preview = scheduler.preview(bad, now);
        assert.ok(preview.good.card.due);
        const reviewed = scheduler.review(bad, 'good', now);
        assert.equal(reviewed.card.reps, 1);
    }

    // 正常 New 卡与已复习卡保留原有行为
    const validNew = scheduler.serialize(scheduler.hydrate(null, now));
    assert.equal(scheduler.hydrate(validNew, now).state, 0);
    const normalHydrated = scheduler.hydrate(validCard, new Date(now.getTime() + 86400000));
    assert.equal(normalHydrated.state, validCard.state);
    assert.equal(normalHydrated.stability, validCard.stability);
});

test('P0-2: Controller.applyFsrsRating 在 recordFsrsReview 抛错时解除 isAnimating 锁并提示，不卡死', async () => {
    const { Model, Controller, context } = loadApp();
    await Model.init();
    const toasts = [];
    context.showToast = msg => toasts.push(String(msg));

    Model.state.mode = 'fsrs-review';
    Model.state.fsrsAnswerRevealed = true;
    Model.state.isAnimating = false;
    Model.state.currentIndex = 0;
    Model.state.studySessionId = 42;
    Model.state.fsrsReviewItems = [
        { key: 'ja:w1:meaning', word: Model.db[0], dimension: 'meaning' },
        { key: 'ja:w2:meaning', word: Model.db[1], dimension: 'meaning' }
    ];

    const originalRecord = Model.recordFsrsReview.bind(Model);
    Model.recordFsrsReview = () => {
        throw new Error('simulated fsrs crash');
    };

    assert.doesNotThrow(() => Controller.applyFsrsRating('good'));
    assert.equal(Model.state.isAnimating, false, '异常后必须复位 isAnimating');
    assert.equal(Model.state.currentIndex, 0, '异常后不应推进队列');
    assert.ok(toasts.length >= 1, '异常后应弹出用户提示');

    // 恢复正常后仍可正常评分推进
    Model.recordFsrsReview = originalRecord;
    Controller.applyFsrsRating('good');
    assert.equal(Model.state.isAnimating, true);
    await new Promise(resolve => setTimeout(resolve, 260));
    assert.equal(Model.state.isAnimating, false);
    assert.equal(Model.state.currentIndex, 1);
});

test('P0-2: Controller.renderFsrsReviewControls 在 preview 抛错时仍能渲染四个评分按钮', async () => {
    const { Model, Controller, View, context } = loadApp();
    await Model.init();

    const makeEl = () => ({
        innerText: '',
        innerHTML: '',
        classList: { toggle() {}, add() {}, remove() {} },
        setAttribute() {},
        onclick: null
    });
    const fakeEls = {
        'fsrs-rating-buttons': makeEl(),
        'fsrs-review-dimension': makeEl(),
        'fsrs-review-progress': makeEl(),
        'fsrs-reveal-answer': makeEl(),
        'fsrs-review-tip': makeEl()
    };
    View.getEl = id => fakeEls[id] || null;

    Model.fsrsCards['ja:bad:meaning'] = {
        state: 2,
        stability: 2,
        difficulty: 2,
        reps: 1,
        lapses: 0
    };
    Model.state.mode = 'fsrs-review';
    Model.state.fsrsAnswerRevealed = true;
    Model.state.currentIndex = 0;
    Model.state.fsrsReviewItems = [
        { key: 'ja:bad:meaning', word: Model.db[0], dimension: 'meaning' }
    ];

    const origPreview = context.ZhongriFsrsScheduler.preview;
    let callCount = 0;
    context.ZhongriFsrsScheduler.preview = (card, now) => {
        callCount += 1;
        if (card !== null) throw new Error('corrupted card preview failure');
        return origPreview(card, now);
    };

    assert.doesNotThrow(() => Controller.renderFsrsReviewControls());
    assert.match(fakeEls['fsrs-rating-buttons'].innerHTML, /data-rating="again"/);
    assert.match(fakeEls['fsrs-rating-buttons'].innerHTML, /data-rating="easy"/);
    assert.ok(callCount >= 1);
});
