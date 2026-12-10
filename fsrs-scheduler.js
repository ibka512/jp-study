(function (global) {
  'use strict';

  const lib = global.FSRS || global.tsfsrs || global.tsFsrs || (typeof module !== 'undefined' ? require('./vendor/ts-fsrs.umd.js') : null);
  if (!lib) {
    console.error('[FSRS] 调度库未加载，已跳过长期复习功能');
    global.ZhongriFsrsScheduler = null;
    return;
  }

  const DIMENSIONS = Object.freeze({
    ja: Object.freeze(['kanji', 'reading', 'meaning']),
    en: Object.freeze(['spelling', 'listening', 'meaning'])
  });
  const RATING = Object.freeze({ again: lib.Rating.Again, hard: lib.Rating.Hard, good: lib.Rating.Good, easy: lib.Rating.Easy });
  const DAY = 86400000;
  const scheduler = lib.fsrs({ request_retention: 0.9 });

  function dimensionFor(language, dimension) {
    const list = DIMENSIONS[language] || DIMENSIONS.ja;
    const normalizedLanguage = language === 'en' ? 'en' : 'ja';
    const normalizedDimension = String(dimension || '').toLowerCase();
    const aliases = normalizedLanguage === 'en'
      ? {
          spell: 'spelling',
          word: 'spelling',
          kanji: 'spelling',
          audio: 'listening',
          kana: 'listening',
          reading: 'listening'
        }
      : {
          word: 'kanji',
          spell: 'kanji',
          spelling: 'kanji',
          kana: 'reading',
          audio: 'reading',
          listening: 'reading'
        };
    const canonicalDimension = aliases[normalizedDimension] || normalizedDimension;
    if (list.includes(canonicalDimension)) {
      return canonicalDimension;
    }
    console.warn(`[FSRS] 未认识的复习维度「${language}:${dimension}」，已按「${list[list.length - 1]}」记录`);
    return list[list.length - 1];
  }
  function key(wordId, language, dimension) {
    return `${language || 'ja'}:${String(wordId)}:${dimensionFor(language, dimension)}`;
  }
  function date(value, fallback) {
    if (!value) return fallback;
    const parsed = value instanceof Date ? value : new Date(value);
    return Number.isNaN(parsed.getTime()) ? fallback : parsed;
  }
  function isNonNegInt(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
  }
  function hydrate(raw, now) {
    const at = date(now, new Date());
    const empty = lib.createEmptyCard(at);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return empty;
    }
    const state = raw.state;
    if (typeof state !== 'number' || !Number.isInteger(state) || state < 0 || state > 3) {
      return empty;
    }
    if (!isNonNegInt(raw.reps) || !isNonNegInt(raw.lapses)) {
      return empty;
    }
    if (raw.learning_steps !== undefined && !isNonNegInt(raw.learning_steps)) {
      return empty;
    }
    if (state === 0) {
      if (raw.stability !== 0 || raw.difficulty !== 0) {
        return empty;
      }
      return Object.assign(empty, { due: date(raw.due, empty.due) });
    }
    if (
      typeof raw.stability !== 'number' || !Number.isFinite(raw.stability) || raw.stability <= 0 ||
      typeof raw.difficulty !== 'number' || !Number.isFinite(raw.difficulty) || raw.difficulty <= 0
    ) {
      return empty;
    }
    let lastReview = raw.last_review ? date(raw.last_review, undefined) : undefined;
    if (lastReview && lastReview.getTime() > at.getTime()) {
      lastReview = at;
    }
    return Object.assign(empty, raw, {
      due: date(raw.due, empty.due),
      last_review: lastReview
    });
  }
  function serialize(card) {
    return Object.assign({}, card, {
      due: card.due instanceof Date ? card.due.toISOString() : card.due,
      last_review: card.last_review instanceof Date ? card.last_review.toISOString() : card.last_review
    });
  }
  function rating(value) {
    if (typeof value === 'number') return Object.values(RATING).includes(value) ? value : RATING.good;
    return RATING[String(value || 'good').toLowerCase()] || RATING.good;
  }
  function formatInterval(days) {
    if (!Number.isFinite(days) || days <= 0) return '现在';
    if (days < 1) return `${Math.max(1, Math.round(days * 1440))} 分钟后`;
    if (days < 30) return `${Math.max(1, Math.round(days))} 天后`;
    if (days < 365) return `${Math.round(days / 30)} 个月后`;
    return `${(days / 365).toFixed(1)} 年后`;
  }
  function preview(rawCard, now) {
    const at = date(now, new Date());
    const card = hydrate(rawCard, at);
    const result = scheduler.repeat(card, at);
    return Object.keys(RATING).reduce((out, name) => {
      const item = result[RATING[name]];
      const dueDate = date(item.card.due, at);
      const exactDays = Math.max(0, (dueDate.getTime() - at.getTime()) / DAY);
      const intervalDays = item.card.scheduled_days > 0 ? item.card.scheduled_days : exactDays;
      out[name] = { card: serialize(item.card), log: item.log, interval: intervalDays, label: formatInterval(intervalDays) };
      return out;
    }, {});
  }
  function review(rawCard, value, now) {
    const at = date(now, new Date());
    const result = scheduler.next(hydrate(rawCard, at), at, rating(value));
    return { card: serialize(result.card), log: Object.assign({}, result.log, { review: date(result.log.review, at).toISOString(), due: date(result.log.due, at).toISOString() }) };
  }
  function isDue(rawCard, now) {
    if (!rawCard) return true;
    return date(rawCard.due, new Date(0)).getTime() <= date(now, new Date()).getTime();
  }
  function getDueCards(cards, now) {
    return Object.keys(cards || {}).filter(id => isDue(cards[id], now));
  }

  const DEFAULT_TYPING_LIMITS = Object.freeze({
    easyMaxTypos: 0,
    goodMaxTypos: 1,
    hardMaxTypos: 3
  });

  function suggestRatingFromTyping({
    typoCount = 0,
    usedHint = false,
    isSkipped = false,
    conservative = false,
    limits = DEFAULT_TYPING_LIMITS
  } = {}) {
    if (isSkipped || usedHint) return 'again';
    const typos = Math.max(0, Number.isFinite(Number(typoCount)) ? Number(typoCount) : 0);
    const cfg = Object.assign({}, DEFAULT_TYPING_LIMITS, limits || {});
    if (typos <= cfg.easyMaxTypos) return conservative ? 'good' : 'easy';
    if (typos <= cfg.goodMaxTypos) return 'good';
    if (typos <= cfg.hardMaxTypos) return 'hard';
    return 'again';
  }

  const api = { DIMENSIONS, RATING, DAY, DEFAULT_TYPING_LIMITS, key, dimensionFor, hydrate, serialize, rating, formatInterval, preview, review, isDue, getDueCards, suggestRatingFromTyping };
  global.ZhongriFsrsScheduler = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
