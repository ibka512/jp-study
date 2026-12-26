(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ZhongriSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONFIG_STORAGE_KEY = 'zhongriSyncConfig_v1';
  const LOCAL_BACKUP_KEY = 'zhongriSyncLocalBackup_v1';
  const BASE_SNAPSHOT_KEY = 'zhongriSyncBaseSnapshot_v1';
  const DEFAULT_ENDPOINT = 'https://zhongri-sync.moyu54433.workers.dev';
  const AUTO_PUSH_DEBOUNCE_MS = 30000;
  const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const CODE_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

  const BUILTIN_FOLDERS = new Set([
    '默认词库',
    '四级词汇',
    '六级词汇',
    '专升本词汇',
    'N5 词汇',
    'N4 词汇',
    'N3 词汇',
    'N2 词汇',
    'N1 词汇',
    'N5',
    'N4',
    'N3',
    'N2',
    'N1'
  ]);
  const ARRAY_FIELDS = new Set(['userWords', 'folders', 'stars', 'records', 'fsrsReviewLogs']);
  const OBJECT_FIELDS = new Set(['wordOverrides', 'folderLangs', 'mtGroupClears', 'mtWordClears', 'fsrsCards', 'wrongBook', 'motivationState']);
  const SYNC_FIELDS = [
    'userWords',
    'wordOverrides',
    'folders',
    'folderLangs',
    'stars',
    'records',
    'mtGroupClears',
    'mtWordClears',
    'fsrsCards',
    'fsrsReviewLogs',
    'wrongBook',
    'motivationState'
  ];

  function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function cloneValue(value) {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(value);
      } catch (_) {}
    }
    return JSON.parse(JSON.stringify(value));
  }

  function stableStringify(value) {
    if (Array.isArray(value)) {
      return '[' + value.map(item => (item === undefined || typeof item === 'function' || typeof item === 'symbol' ? 'null' : stableStringify(item))).join(',') + ']';
    }
    if (isPlainObject(value)) {
      const keys = Object.keys(value)
        .filter(k => value[k] !== undefined && typeof value[k] !== 'function' && typeof value[k] !== 'symbol')
        .sort();
      return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function computeHash(data) {
    const str = stableStringify(data);
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function generateSyncCode(length = 32) {
    const size = Math.max(32, Math.min(128, Number(length) || 32));
    const cryptoObj = globalThis.crypto;
    if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
      throw new Error('当前环境缺少安全随机数生成器（crypto.getRandomValues），无法生成同步码');
    }
    const bytes = new Uint8Array(size);
    cryptoObj.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < size; i++) {
      out += CODE_ALPHABET[bytes[i] & 63]; // 64-char alphabet -> zero modulo bias
    }
    return out;
  }

  function generateDeviceId() {
    return 'dev_' + generateSyncCode(32).slice(0, 16);
  }

  function isValidSyncCode(code) {
    return typeof code === 'string' && CODE_REGEX.test(code.trim());
  }

  function normalizeEndpoint(endpoint) {
    const raw = typeof endpoint === 'string' ? endpoint.trim() : '';
    const cleaned = raw.replace(/\/+$/, '');
    if (!cleaned) return DEFAULT_ENDPOINT;
    let protocol = '';
    let hostname = '';
    if (typeof URL === 'function') {
      try {
        const parsed = new URL(cleaned);
        protocol = parsed.protocol;
        hostname = parsed.hostname;
      } catch (_) {
        throw new Error('同步服务地址格式无效，仅支持 HTTPS 或本机 http://localhost / http://127.0.0.1');
      }
    } else {
      const match = cleaned.match(/^(https?:)\/\/([^/:?#]+)(?::\d+)?(?:\/[^?#]*)?$/i);
      if (!match) {
        throw new Error('同步服务地址格式无效，仅支持 HTTPS 或本机 http://localhost / http://127.0.0.1');
      }
      protocol = match[1].toLowerCase();
      hostname = match[2].toLowerCase();
    }
    const isHttps = protocol === 'https:';
    const isLocalHttp = protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      throw new Error('同步服务地址仅支持 HTTPS，或本机 http://localhost / http://127.0.0.1');
    }
    return cleaned;
  }

  function collectLocalData(model) {
    const src = model || {};
    const out = {};
    for (const field of SYNC_FIELDS) {
      if (ARRAY_FIELDS.has(field)) {
        const val = Array.isArray(src[field]) ? src[field] : [];
        out[field] = cloneValue(field === 'fsrsReviewLogs' ? val.slice(-500) : val);
      } else {
        const val = isPlainObject(src[field]) ? src[field] : {};
        out[field] = cloneValue(val);
      }
    }
    return out;
  }

  function validateRemoteData(data) {
    if (!isPlainObject(data)) {
      return { ok: false, error: '云端数据格式异常，已保留本地数据' };
    }
    for (const field of SYNC_FIELDS) {
      if (field === 'wrongBook' || field === 'motivationState') {
        if (data[field] !== undefined && !isPlainObject(data[field])) {
          return { ok: false, error: `云端数据字段 ${field} 格式异常，已保留本地数据` };
        }
        continue;
      }
      if (ARRAY_FIELDS.has(field)) {
        if (!Array.isArray(data[field])) {
          return { ok: false, error: `云端数据字段 ${field} 格式异常，已保留本地数据` };
        }
      } else if (!isPlainObject(data[field])) {
        return { ok: false, error: `云端数据字段 ${field} 格式异常，已保留本地数据` };
      }
    }
    return { ok: true };
  }

  function isLocalDataEmpty(data) {
    if (!isPlainObject(data)) return true;
    const foldersEmpty = !Array.isArray(data.folders) || data.folders.every(f => BUILTIN_FOLDERS.has(f));
    return (
      foldersEmpty &&
      (!Array.isArray(data.userWords) || data.userWords.length === 0) &&
      (!isPlainObject(data.wordOverrides) || Object.keys(data.wordOverrides).length === 0) &&
      (!Array.isArray(data.stars) || data.stars.length === 0) &&
      (!Array.isArray(data.records) || data.records.length === 0) &&
      (!isPlainObject(data.mtGroupClears) || Object.keys(data.mtGroupClears).length === 0) &&
      (!isPlainObject(data.mtWordClears) || Object.keys(data.mtWordClears).length === 0) &&
      (!isPlainObject(data.fsrsCards) || Object.keys(data.fsrsCards).length === 0) &&
      (!Array.isArray(data.fsrsReviewLogs) || data.fsrsReviewLogs.length === 0) &&
      (!isPlainObject(data.wrongBook) || Object.keys(data.wrongBook).length === 0) &&
      (!isPlainObject(data.motivationState) || Object.keys(data.motivationState).length === 0)
    );
  }

  function parseTs(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value) {
      const parsed = Date.parse(value);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
  }

  function mergeThreeWaySet(localArr, remoteArr, baseArr) {
    const seen = new Set();
    const out = [];
    const pushUnique = item => {
      if (seen.has(item)) return;
      seen.add(item);
      out.push(item);
    };

    if (Array.isArray(baseArr)) {
      const baseSet = new Set(baseArr);
      const remoteSet = new Set(remoteArr);
      for (const item of localArr) {
        if (remoteSet.has(item) || !baseSet.has(item)) {
          pushUnique(item);
        }
      }
      for (const item of remoteArr) {
        if (!baseSet.has(item)) {
          pushUnique(item);
        }
      }
      return out;
    }

    for (const item of localArr) pushUnique(item);
    for (const item of remoteArr) pushUnique(item);
    return out;
  }

  function userWordKey(word) {
    if (word && typeof word._id === 'string' && word._id) return word._id;
    const lang = word?.lang || 'ja';
    const text = word?.word || '';
    const folder = word?.folder || '';
    const kana = word?.kana || '';
    const meaning = word?.meaning || '';
    return `${lang}|${text}|${folder}|${kana}|${meaning}`;
  }

  function mergeCounter(localVal, remoteVal, baseVal, hasBase) {
    const l = Number(localVal) || 0;
    const r = Number(remoteVal) || 0;
    if (hasBase) {
      const b = Number(baseVal) || 0;
      return Math.max(0, b + Math.max(0, l - b) + Math.max(0, r - b));
    }
    return Math.max(l, r);
  }

  function mergeWrongBookEntry(localRec, remoteRec, baseRec, preferRemoteOnTie) {
    const hasBase = isPlainObject(baseRec);
    const lWrongTs = parseTs(localRec.lastWrongAt);
    const rWrongTs = parseTs(remoteRec.lastWrongAt);
    const lCorrectTs = parseTs(localRec.lastCorrectAt);
    const rCorrectTs = parseTs(remoteRec.lastCorrectAt);
    const lActivity = Math.max(lWrongTs, lCorrectTs);
    const rActivity = Math.max(rWrongTs, rCorrectTs);
    const useRemoteActive = rActivity > lActivity || (rActivity === lActivity && preferRemoteOnTie);
    const activeSide = useRemoteActive ? remoteRec : localRec;

    const mergedDims = {};
    const dimKeys = new Set([
      ...Object.keys(isPlainObject(localRec.dimensions) ? localRec.dimensions : {}),
      ...Object.keys(isPlainObject(remoteRec.dimensions) ? remoteRec.dimensions : {}),
      ...(hasBase && isPlainObject(baseRec.dimensions) ? Object.keys(baseRec.dimensions) : [])
    ]);
    for (const k of dimKeys) {
      mergedDims[k] = mergeCounter(
        localRec.dimensions?.[k],
        remoteRec.dimensions?.[k],
        hasBase ? baseRec.dimensions?.[k] : 0,
        hasBase
      );
    }

    const mergedSources = {};
    const srcKeys = new Set([
      ...Object.keys(isPlainObject(localRec.sourceCounts) ? localRec.sourceCounts : {}),
      ...Object.keys(isPlainObject(remoteRec.sourceCounts) ? remoteRec.sourceCounts : {}),
      ...(hasBase && isPlainObject(baseRec.sourceCounts) ? Object.keys(baseRec.sourceCounts) : [])
    ]);
    for (const k of srcKeys) {
      mergedSources[k] = mergeCounter(
        localRec.sourceCounts?.[k],
        remoteRec.sourceCounts?.[k],
        hasBase ? baseRec.sourceCounts?.[k] : 0,
        hasBase
      );
    }

    const answerSeen = new Set();
    const mergedAnswers = [];
    for (const ans of [
      ...(Array.isArray(localRec.recentAnswers) ? localRec.recentAnswers : []),
      ...(Array.isArray(remoteRec.recentAnswers) ? remoteRec.recentAnswers : [])
    ]) {
      if (!isPlainObject(ans)) continue;
      const key = `${ans.at || ''}|${ans.dimension || ''}|${Boolean(ans.correct)}|${ans.userAnswer || ''}`;
      if (answerSeen.has(key)) continue;
      answerSeen.add(key);
      mergedAnswers.push(cloneValue(ans));
    }
    mergedAnswers.sort((a, b) => parseTs(b.at) - parseTs(a.at));

    const lastWrongAt = rWrongTs > lWrongTs || (rWrongTs === lWrongTs && preferRemoteOnTie && remoteRec.lastWrongAt)
      ? (remoteRec.lastWrongAt || localRec.lastWrongAt || '')
      : (localRec.lastWrongAt || remoteRec.lastWrongAt || '');
    const lastCorrectAt = rCorrectTs > lCorrectTs || (rCorrectTs === lCorrectTs && preferRemoteOnTie && remoteRec.lastCorrectAt)
      ? (remoteRec.lastCorrectAt || localRec.lastCorrectAt || '')
      : (localRec.lastCorrectAt || remoteRec.lastCorrectAt || '');

    return {
      ...cloneValue(activeSide),
      totalWrong: mergeCounter(localRec.totalWrong, remoteRec.totalWrong, hasBase ? baseRec.totalWrong : 0, hasBase),
      totalCorrect: mergeCounter(localRec.totalCorrect, remoteRec.totalCorrect, hasBase ? baseRec.totalCorrect : 0, hasBase),
      dimensions: mergedDims,
      sourceCounts: mergedSources,
      recentAnswers: mergedAnswers.slice(0, 20),
      lastWrongAt,
      lastCorrectAt
    };
  }

  function mergeSyncData(local, remote, { base = null, localUpdatedAt = 0, remoteUpdatedAt = 0 } = {}) {
    const loc = collectLocalData(local);
    const rem = collectLocalData(remote);
    const hasBase = isPlainObject(base);
    const baseNorm = hasBase ? collectLocalData(base) : null;
    const preferRemoteOnTie = remoteUpdatedAt > localUpdatedAt;

    const stars = mergeThreeWaySet(
      loc.stars,
      rem.stars,
      hasBase && Array.isArray(base.stars) ? baseNorm.stars : null
    );

    const localWordsMap = new Map();
    for (const w of loc.userWords) {
      if (isPlainObject(w)) localWordsMap.set(userWordKey(w), w);
    }
    const remoteWordsMap = new Map();
    for (const w of rem.userWords) {
      if (isPlainObject(w)) remoteWordsMap.set(userWordKey(w), w);
    }
    const baseWordsMap = new Map();
    if (hasBase && Array.isArray(base.userWords)) {
      for (const w of baseNorm.userWords) {
        if (isPlainObject(w)) baseWordsMap.set(userWordKey(w), w);
      }
    }

    const userWords = [];
    const wordKeys = new Set([...localWordsMap.keys(), ...remoteWordsMap.keys()]);
    for (const k of wordKeys) {
      const l = localWordsMap.get(k);
      const r = remoteWordsMap.get(k);
      const b = baseWordsMap.get(k);
      let chosen = null;
      if (l && r) {
        if (b) {
          const lChanged = stableStringify(l) !== stableStringify(b);
          const rChanged = stableStringify(r) !== stableStringify(b);
          if (lChanged && !rChanged) chosen = l;
          else if (rChanged && !lChanged) chosen = r;
          else if (!lChanged && !rChanged) chosen = l;
          else {
            const lTs = parseTs(l.updatedAt || l.importedAt);
            const rTs = parseTs(r.updatedAt || r.importedAt);
            chosen = rTs > lTs || (rTs === lTs && preferRemoteOnTie) ? r : l;
          }
        } else {
          const lTs = parseTs(l.updatedAt || l.importedAt);
          const rTs = parseTs(r.updatedAt || r.importedAt);
          chosen = rTs > lTs || (rTs === lTs && preferRemoteOnTie) ? r : l;
        }
      } else if (l) {
        if (b) {
          if (stableStringify(l) !== stableStringify(b)) chosen = l;
        } else {
          chosen = l;
        }
      } else if (r) {
        if (b) {
          if (stableStringify(r) !== stableStringify(b)) chosen = r;
        } else {
          chosen = r;
        }
      }
      if (chosen) userWords.push(cloneValue(chosen));
    }

    const wordOverrides = {};
    const ovKeys = new Set([
      ...Object.keys(loc.wordOverrides),
      ...Object.keys(rem.wordOverrides)
    ]);
    for (const k of ovKeys) {
      const l = loc.wordOverrides[k];
      const r = rem.wordOverrides[k];
      const b = hasBase && isPlainObject(base.wordOverrides) ? baseNorm.wordOverrides[k] : undefined;
      let chosen = null;
      if (l !== undefined && r !== undefined) {
        if (b !== undefined) {
          const lChanged = stableStringify(l) !== stableStringify(b);
          const rChanged = stableStringify(r) !== stableStringify(b);
          if (lChanged && !rChanged) chosen = l;
          else if (rChanged && !lChanged) chosen = r;
          else if (!lChanged && !rChanged) chosen = l;
          else {
            const lTs = parseTs(l?.updatedAt);
            const rTs = parseTs(r?.updatedAt);
            chosen = rTs > lTs || (rTs === lTs && preferRemoteOnTie) ? r : l;
          }
        } else {
          const lTs = parseTs(l?.updatedAt);
          const rTs = parseTs(r?.updatedAt);
          chosen = rTs > lTs || (rTs === lTs && preferRemoteOnTie) ? r : l;
        }
      } else if (l !== undefined) {
        if (b !== undefined) {
          if (stableStringify(l) !== stableStringify(b)) chosen = l;
        } else {
          chosen = l;
        }
      } else if (r !== undefined) {
        if (b !== undefined) {
          if (stableStringify(r) !== stableStringify(b)) chosen = r;
        } else {
          chosen = r;
        }
      }
      if (chosen !== null && chosen !== undefined) {
        wordOverrides[k] = cloneValue(chosen);
      }
    }

    const folders = mergeThreeWaySet(
      loc.folders,
      rem.folders,
      hasBase && Array.isArray(base.folders) ? baseNorm.folders : null
    );
    const folderSet = new Set(folders);
    for (const w of userWords) {
      if (typeof w.folder === 'string' && w.folder && !folderSet.has(w.folder)) {
        folderSet.add(w.folder);
        folders.push(w.folder);
      }
    }
    for (const ov of Object.values(wordOverrides)) {
      if (isPlainObject(ov) && typeof ov.folder === 'string' && ov.folder && !folderSet.has(ov.folder)) {
        folderSet.add(ov.folder);
        folders.push(ov.folder);
      }
    }

    const folderLangs = {};
    for (const f of folders) {
      const lLang = loc.folderLangs[f];
      const rLang = rem.folderLangs[f];
      if (lLang && rLang) {
        folderLangs[f] = lLang === rLang ? lLang : (preferRemoteOnTie ? rLang : lLang);
      } else {
        folderLangs[f] = lLang || rLang || 'ja';
      }
    }

    const records = [];
    const recSeen = new Set();
    for (const rec of [...loc.records, ...rem.records]) {
      const key = isPlainObject(rec) && rec.type === 'daily_punch' && rec.date
        ? `daily_punch:${rec.date}`
        : stableStringify(rec);
      if (recSeen.has(key)) continue;
      recSeen.add(key);
      records.push(cloneValue(rec));
    }

    const mtGroupClears = {};
    for (const k of new Set([...Object.keys(loc.mtGroupClears), ...Object.keys(rem.mtGroupClears)])) {
      const hasL = k in loc.mtGroupClears;
      const hasR = k in rem.mtGroupClears;
      if (hasL && hasR) {
        const l = loc.mtGroupClears[k];
        const r = rem.mtGroupClears[k];
        if (typeof l === 'boolean' && typeof r === 'boolean') {
          mtGroupClears[k] = l || r;
        } else if (typeof l === 'number' && typeof r === 'number') {
          mtGroupClears[k] = Math.max(l, r);
        } else {
          mtGroupClears[k] = cloneValue(preferRemoteOnTie ? r : l);
        }
      } else {
        mtGroupClears[k] = cloneValue(hasL ? loc.mtGroupClears[k] : rem.mtGroupClears[k]);
      }
    }

    const mtWordClears = {};
    for (const k of new Set([...Object.keys(loc.mtWordClears), ...Object.keys(rem.mtWordClears)])) {
      const hasL = k in loc.mtWordClears;
      const hasR = k in rem.mtWordClears;
      if (hasL && hasR) {
        const a = isPlainObject(loc.mtWordClears[k]) ? loc.mtWordClears[k] : {};
        const b = isPlainObject(rem.mtWordClears[k]) ? rem.mtWordClears[k] : {};
        const baseEntry = baseNorm?.mtWordClears?.[k];
        const mergedEntry = {
          kanji: Boolean(a.kanji ?? a.word) || Boolean(b.kanji ?? b.word),
          kana: Boolean(a.kana) || Boolean(b.kana),
          meaning: Boolean(a.meaning) || Boolean(b.meaning)
        };
        if ('needsReview' in a || 'needsReview' in b) {
          if (isPlainObject(baseEntry) && 'needsReview' in baseEntry) {
            const aChanged = a.needsReview !== baseEntry.needsReview;
            const bChanged = b.needsReview !== baseEntry.needsReview;
            if (aChanged && !bChanged) mergedEntry.needsReview = a.needsReview;
            else if (bChanged && !aChanged) mergedEntry.needsReview = b.needsReview;
            else mergedEntry.needsReview = preferRemoteOnTie ? b.needsReview : a.needsReview;
          } else if ('needsReview' in a && 'needsReview' in b) {
            mergedEntry.needsReview = preferRemoteOnTie ? b.needsReview : a.needsReview;
          } else {
            mergedEntry.needsReview = 'needsReview' in a ? a.needsReview : b.needsReview;
          }
        }
        mtWordClears[k] = mergedEntry;
      } else {
        mtWordClears[k] = cloneValue(hasL ? loc.mtWordClears[k] : rem.mtWordClears[k]);
      }
    }

    const fsrsCards = {};
    for (const k of new Set([...Object.keys(loc.fsrsCards), ...Object.keys(rem.fsrsCards)])) {
      const l = loc.fsrsCards[k];
      const r = rem.fsrsCards[k];
      if (l !== undefined && r !== undefined) {
        const lRev = parseTs(l?.last_review);
        const rRev = parseTs(r?.last_review);
        let pickRemote = false;
        if (rRev !== lRev) {
          pickRemote = rRev > lRev;
        } else {
          const lReps = Number(l?.reps || 0);
          const rReps = Number(r?.reps || 0);
          if (rReps !== lReps) {
            pickRemote = rReps > lReps;
          } else {
            const lLapses = Number(l?.lapses || 0);
            const rLapses = Number(r?.lapses || 0);
            if (rLapses !== lLapses) {
              pickRemote = rLapses > lLapses;
            } else {
              const lDue = parseTs(l?.due);
              const rDue = parseTs(r?.due);
              if (rDue !== lDue) {
                pickRemote = rDue > lDue;
              } else {
                pickRemote = preferRemoteOnTie;
              }
            }
          }
        }
        fsrsCards[k] = cloneValue(pickRemote ? r : l);
      } else {
        fsrsCards[k] = cloneValue(l !== undefined ? l : r);
      }
    }

    const logSeen = new Set();
    const fsrsReviewLogs = [];
    for (const log of [...loc.fsrsReviewLogs, ...rem.fsrsReviewLogs]) {
      let key = '';
      if (isPlainObject(log)) {
        const idPart = log.key || log.cardId || log.wordId || '';
        const revPart = log.review || '';
        const ratPart = log.rating ?? '';
        key = (idPart || revPart || ratPart !== '')
          ? `${idPart}|${revPart}|${ratPart}`
          : stableStringify(log);
      } else {
        key = stableStringify(log);
      }
      if (logSeen.has(key)) continue;
      logSeen.add(key);
      fsrsReviewLogs.push(cloneValue(log));
    }
    fsrsReviewLogs.sort((a, b) => parseTs(a?.review) - parseTs(b?.review));

    const wrongBook = {};
    for (const k of new Set([...Object.keys(loc.wrongBook), ...Object.keys(rem.wrongBook)])) {
      const l = loc.wrongBook[k];
      const r = rem.wrongBook[k];
      if (isPlainObject(l) && isPlainObject(r)) {
        const baseRec = baseNorm?.wrongBook?.[k];
        wrongBook[k] = mergeWrongBookEntry(l, r, baseRec, preferRemoteOnTie);
      } else {
        wrongBook[k] = cloneValue(isPlainObject(l) ? l : r);
      }
    }

    const motivationState = (() => {
      const l = isPlainObject(loc.motivationState) ? loc.motivationState : {};
      const r = isPlainObject(rem.motivationState) ? rem.motivationState : {};
      if (globalThis.ZhongriMotivationStore && typeof globalThis.ZhongriMotivationStore.mergeStates === 'function') {
        return globalThis.ZhongriMotivationStore.mergeStates(l, r);
      }
      const dailyCounts = {};
      const lDays = isPlainObject(l.dailyCounts) ? l.dailyCounts : {};
      const rDays = isPlainObject(r.dailyCounts) ? r.dailyCounts : {};
      for (const dk of new Set([...Object.keys(lDays), ...Object.keys(rDays)])) {
        dailyCounts[dk] = Math.max(Number(lDays[dk]) || 0, Number(rDays[dk]) || 0);
      }
      const seals = {};
      const lSeals = isPlainObject(l.seals) ? l.seals : {};
      const rSeals = isPlainObject(r.seals) ? r.seals : {};
      for (const sk of new Set([...Object.keys(lSeals), ...Object.keys(rSeals)])) {
        const ld = lSeals[sk];
        const rd = rSeals[sk];
        seals[sk] = ld && rd ? (ld <= rd ? ld : rd) : (ld || rd);
      }
      const freezeUsedDates = [...new Set([
        ...(Array.isArray(l.freezeUsedDates) ? l.freezeUsedDates : []),
        ...(Array.isArray(r.freezeUsedDates) ? r.freezeUsedDates : [])
      ])].sort().slice(-60);
      return {
        dailyCounts,
        bestCombo: Math.max(Number(l.bestCombo) || 0, Number(r.bestCombo) || 0),
        totalSessions: Math.max(Number(l.totalSessions) || 0, Number(r.totalSessions) || 0),
        seals,
        freezeTokens: Math.min(2, Math.max(Number(l.freezeTokens) || 0, Number(r.freezeTokens) || 0)),
        freezeUsedDates,
        lastFreezeMilestone: Math.max(Number(l.lastFreezeMilestone) || 0, Number(r.lastFreezeMilestone) || 0)
      };
    })();

    return {
      userWords,
      wordOverrides,
      folders,
      folderLangs,
      stars,
      records,
      mtGroupClears,
      mtWordClears,
      fsrsCards,
      fsrsReviewLogs: fsrsReviewLogs.slice(-500),
      wrongBook,
      motivationState
    };
  }

  function decideSyncAction({
    hasRemote,
    remoteUpdatedAt = 0,
    localUpdatedAt = 0,
    localEmpty = false,
    localHash = '',
    remoteHash = '',
    lastSyncedHash = ''
  }) {
    if (!hasRemote) return 'upload';
    if (remoteHash && localHash && remoteHash === localHash) return 'noop';

    if (lastSyncedHash && localHash === lastSyncedHash) {
      return remoteUpdatedAt > localUpdatedAt ? 'download' : 'noop';
    }

    if (!lastSyncedHash && localEmpty) {
      return remoteUpdatedAt > 0 ? 'download' : 'upload';
    }

    if (lastSyncedHash && localHash !== lastSyncedHash && remoteHash && remoteHash !== lastSyncedHash) {
      return 'merge';
    }

    if (lastSyncedHash && localHash !== lastSyncedHash) {
      return 'upload';
    }

    return remoteUpdatedAt > (localUpdatedAt || 0) ? 'download' : 'upload';
  }

  function mapHttpError(status, payload) {
    const code = payload && typeof payload.error === 'string' ? payload.error : '';
    if (status === 401 || code === 'unauthorized') return '同步码不对';
    if (status === 400 && code === 'invalid_sync_code') return '同步码格式不对（需 32–128 位字母、数字、- 或 _）';
    if (status === 400 && code === 'invalid_updated_at') return '设备时间异常，请校准系统时间后重试';
    if (status === 413 || code === 'payload_too_large') return '同步数据超过 1.5MB 上限';
    if (status === 403) return '当前页面来源未获同步服务允许';
    if (status === 409) return '云端有更新版本，请重试同步';
    if (status >= 500) return '云端同步服务暂时不可用';
    return `同步失败（HTTP ${status}）`;
  }

  function formatTimestamp(ms) {
    if (!ms || !Number.isFinite(ms)) return '';
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ms));
    } catch (_) {
      return new Date(ms).toISOString();
    }
  }

  function resolveLexicalGlobal(name, override) {
    if (override) return override;
    try {
      if (name === 'Model' && typeof Model !== 'undefined') return Model;
      if (name === 'View' && typeof View !== 'undefined') return View;
      if (name === 'Controller' && typeof Controller !== 'undefined') return Controller;
    } catch (_) {}
    return globalThis[name] || null;
  }

  function createSyncClient(options = {}) {
    const getStorage = () => options.localStorage || options.storage || globalThis.localStorage;
    const getFetch = () => options.fetch || globalThis.fetch;
    const getWin = () => options.window || (typeof window !== 'undefined' ? window : globalThis);
    const getDoc = () => options.document || (typeof document !== 'undefined' ? document : null);
    const getNav = () => options.navigator || (typeof navigator !== 'undefined' ? navigator : null);
    const getNow = () => (typeof options.now === 'function' ? options.now() : Date.now());
    const debounceMs = typeof options.debounceMs === 'number' ? options.debounceMs : AUTO_PUSH_DEBOUNCE_MS;

    let isSyncing = false;
    let isApplyingRemote = false;
    let pendingResync = false;
    let debounceTimer = null;
    let lastError = '';
    let lifecycleInstalled = false;
    let syncEpoch = 0;

    function getConfig() {
      const storage = getStorage();
      let parsed = {};
      let hadStoredConfig = false;
      try {
        const raw = storage?.getItem?.(CONFIG_STORAGE_KEY);
        if (raw) {
          const obj = JSON.parse(raw);
          if (isPlainObject(obj)) {
            parsed = obj;
            hadStoredConfig = true;
          }
        }
      } catch (_) {}

      const deviceId = typeof parsed.deviceId === 'string' && parsed.deviceId
        ? parsed.deviceId
        : generateDeviceId();
      let endpoint = DEFAULT_ENDPOINT;
      try {
        endpoint = normalizeEndpoint(parsed.endpoint);
      } catch (_) {
        endpoint = DEFAULT_ENDPOINT;
      }
      const config = {
        enabled: parsed.enabled === true,
        code: typeof parsed.code === 'string' ? parsed.code.trim() : '',
        deviceId,
        endpoint,
        lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : null,
        lastDirection: typeof parsed.lastDirection === 'string' ? parsed.lastDirection : '',
        localUpdatedAt: typeof parsed.localUpdatedAt === 'number' ? parsed.localUpdatedAt : 0,
        lastSyncedHash: typeof parsed.lastSyncedHash === 'string' ? parsed.lastSyncedHash : ''
      };

      if (hadStoredConfig && !parsed.deviceId && storage?.setItem) {
        try {
          storage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
        } catch (_) {}
      }
      return config;
    }

    function saveConfig(patch = {}) {
      const current = getConfig();
      const next = {
        ...current,
        ...patch
      };
      next.enabled = next.enabled === true;
      next.code = typeof next.code === 'string' ? next.code.trim() : '';
      next.endpoint = normalizeEndpoint(next.endpoint);
      if (next.code !== current.code || next.endpoint !== current.endpoint) {
        next.lastSyncedHash = '';
        next.lastSyncAt = null;
        next.lastDirection = '';
        next.localUpdatedAt = 0;
        clearBaseSnapshot();
      }
      if (!next.deviceId) next.deviceId = generateDeviceId();
      try {
        getStorage()?.setItem?.(CONFIG_STORAGE_KEY, JSON.stringify(next));
      } catch (_) {}
      renderStatus();
      return next;
    }

    function readBaseSnapshot() {
      try {
        const raw = getStorage()?.getItem?.(BASE_SNAPSHOT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return isPlainObject(parsed) ? parsed : null;
      } catch (_) {
        return null;
      }
    }

    function writeBaseSnapshot(data) {
      try {
        getStorage()?.setItem?.(BASE_SNAPSHOT_KEY, JSON.stringify(collectLocalData(data)));
      } catch (_) {}
    }

    function clearBaseSnapshot() {
      try {
        getStorage()?.removeItem?.(BASE_SNAPSHOT_KEY);
      } catch (_) {}
    }

    function markLocalDirty() {
      return saveConfig({ localUpdatedAt: Math.max(getConfig().localUpdatedAt || 0, getNow()) });
    }

    function disconnectAndClear() {
      syncEpoch += 1;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      pendingResync = false;
      lastError = '';
      try {
        const storage = getStorage();
        storage?.removeItem?.(CONFIG_STORAGE_KEY);
        storage?.removeItem?.(LOCAL_BACKUP_KEY);
        storage?.removeItem?.(BASE_SNAPSHOT_KEY);
      } catch (_) {}
      const doc = getDoc();
      if (doc && typeof doc.getElementById === 'function') {
        const enabledEl = doc.getElementById('setting-cloud-sync-enabled');
        const codeEl = doc.getElementById('setting-cloud-sync-code');
        if (enabledEl) enabledEl.checked = false;
        if (codeEl) codeEl.value = '';
      }
      renderStatus();
    }

    function isOnline() {
      const nav = getNav();
      return !nav || nav.onLine !== false;
    }

    function renderStatus(stateOverride = null) {
      const doc = getDoc();
      if (!doc || typeof doc.getElementById !== 'function') return;
      const statusEl = doc.getElementById('cloud-sync-status');
      const syncBtn = doc.getElementById('btn-cloud-sync-now');
      if (syncBtn) {
        syncBtn.disabled = isSyncing;
      }
      if (!statusEl) return;

      const cfg = getConfig();
      if (stateOverride === 'syncing') {
        statusEl.textContent = '正在同步…';
        statusEl.dataset.state = 'syncing';
        return;
      }
      if (lastError) {
        statusEl.textContent = lastError;
        statusEl.dataset.state = 'error';
        return;
      }
      if (!cfg.enabled) {
        statusEl.textContent = '未开启云端同步';
        statusEl.dataset.state = 'idle';
        return;
      }
      if (!cfg.code) {
        statusEl.textContent = '请填写或生成同步码';
        statusEl.dataset.state = 'idle';
        return;
      }
      if (cfg.lastSyncAt) {
        const dirText = cfg.lastDirection === 'upload'
          ? '上传'
          : cfg.lastDirection === 'download'
            ? '下载'
            : cfg.lastDirection === 'merge'
              ? '已合并'
              : '已是最新';
        statusEl.textContent = `上次同步：${formatTimestamp(cfg.lastSyncAt)} · ${dirText}`;
        statusEl.dataset.state = 'ok';
        return;
      }
      statusEl.textContent = '已开启，等待首次同步';
      statusEl.dataset.state = 'idle';
    }

    async function backupLocalState(localData, deviceId, now) {
      const controller = resolveLexicalGlobal('Controller', options.controller);
      if (controller && typeof controller.storePreImportRestorePoint === 'function') {
        try {
          await controller.storePreImportRestorePoint('pre-cloud-sync');
          return;
        } catch (_) {}
      }
      const storage = getStorage();
      if (storage?.setItem) {
        storage.setItem(
          LOCAL_BACKUP_KEY,
          JSON.stringify({
            savedAt: now,
            deviceId,
            data: localData
          })
        );
      }
    }

    async function applyRemoteState(remote, localData, config, now, optsOrConflict = false) {
      const applyOpts = isPlainObject(optsOrConflict)
        ? optsOrConflict
        : { direction: 'download', conflictResolved: Boolean(optsOrConflict), saveBase: true, persistConfig: true };
      const direction = applyOpts.direction || 'download';
      const conflictResolved = Boolean(applyOpts.conflictResolved);
      const saveBase = applyOpts.saveBase !== false;
      const persistConfig = applyOpts.persistConfig !== false;

      const validation = validateRemoteData(remote?.data);
      if (!validation.ok) {
        return { ok: false, error: validation.error };
      }

      const model = resolveLexicalGlobal('Model', options.model);
      if (!model) {
        return { ok: false, error: '应用尚未就绪，请稍后重试' };
      }

      await backupLocalState(localData, config.deviceId, now);

      const remoteData = collectLocalData(remote.data);
      isApplyingRemote = true;
      try {
        for (const field of SYNC_FIELDS) {
          if (field === 'fsrsReviewLogs') {
            model[field] = cloneValue(remoteData[field]).slice(-500);
          } else {
            model[field] = cloneValue(remoteData[field]);
          }
        }
        if (typeof model.rebuildCombinedDB === 'function') {
          model.rebuildCombinedDB();
        }
        if (typeof model.saveAllUserData === 'function') {
          await model.saveAllUserData();
        }
        // Keep guard across microtasks so async zhongri-study-data-changed emits do not echo-push.
        await Promise.resolve();
        await Promise.resolve();
      } catch (_) {
        for (const field of SYNC_FIELDS) {
          if (field === 'fsrsReviewLogs') {
            model[field] = cloneValue(localData[field]).slice(-500);
          } else {
            model[field] = cloneValue(localData[field]);
          }
        }
        if (typeof model.rebuildCombinedDB === 'function') {
          try { model.rebuildCombinedDB(); } catch (_) {}
        }
        let rollbackSaved = true;
        if (typeof model.saveAllUserData === 'function') {
          try {
            await model.saveAllUserData();
            await Promise.resolve();
            await Promise.resolve();
          } catch (_) {
            rollbackSaved = false;
          }
        }
        return {
          ok: false,
          error: rollbackSaved
            ? '同步失败，已恢复本地数据'
            : '同步失败，本地存储写入失败，请立即导出 JSON 备份'
        };
      } finally {
        isApplyingRemote = false;
      }

      const view = resolveLexicalGlobal('View', options.view);
      try { view?.renderDashboard?.(); } catch (_) {}
      try { view?.updateWordbankUI?.(); } catch (_) {}
      try { view?.resetWordbankRenderer?.(); } catch (_) {}
      try { view?.renderBookSelector?.(); } catch (_) {}

      const appliedData = collectLocalData(model);
      const appliedHash = computeHash(appliedData);
      const remoteUpdatedAt = typeof remote.updatedAt === 'number' ? remote.updatedAt : now;
      const conflictMessage = '检测到另一台设备更新的数据，将以云端为准，本地已备份';
      lastError = '';
      if (saveBase) {
        writeBaseSnapshot(appliedData);
      }
      if (persistConfig) {
        saveConfig({
          lastSyncAt: now,
          lastDirection: direction,
          localUpdatedAt: remoteUpdatedAt,
          lastSyncedHash: appliedHash
        });
      }
      if (conflictResolved) {
        try { getWin()?.showToast?.(conflictMessage); } catch (_) {}
      }

      return {
        ok: true,
        direction,
        updatedAt: remoteUpdatedAt,
        ...(conflictResolved ? { conflictResolved: true, conflictMessage } : {})
      };
    }

    const parseVersionHeader = res => {
      const raw = res?.headers?.get?.('X-Sync-Version');
      if (raw == null) return null;
      const n = Number(raw);
      return Number.isInteger(n) && n >= 0 ? n : null;
    };

    async function requestJson(url, init) {
      const fetchFn = getFetch();
      if (typeof fetchFn !== 'function') {
        return { networkError: '当前环境不支持网络同步' };
      }
      let res;
      try {
        res = await fetchFn(url, init);
      } catch (_) {
        return { networkError: '服务器连不上，请检查网络或服务地址' };
      }
      let body = null;
      try {
        body = await res.json();
      } catch (_) {}
      return { res, body };
    }

    async function syncNow(_opts = {}) {
      const config = getConfig();
      if (!config.enabled) {
        lastError = '';
        renderStatus();
        return { ok: false, skipped: true, reason: 'disabled' };
      }
      if (!config.code) {
        lastError = '';
        renderStatus();
        return { ok: false, skipped: true, reason: 'no_code' };
      }
      if (!isValidSyncCode(config.code)) {
        const err = '同步码格式不对（需 32–128 位字母、数字、- 或 _）';
        lastError = err;
        renderStatus();
        return { ok: false, error: err };
      }
      if (!isOnline()) {
        const err = '当前处于离线状态';
        lastError = err;
        renderStatus();
        return { ok: false, skipped: true, reason: 'offline', error: err };
      }
      if (isSyncing) {
        return { ok: false, skipped: true, reason: 'busy' };
      }

      const model = resolveLexicalGlobal('Model', options.model);
      if (!model) {
        return { ok: false, skipped: true, reason: 'model_not_ready' };
      }

      const myEpoch = syncEpoch;
      const isAborted = () => myEpoch !== syncEpoch;
      const abortedResult = () => ({ ok: false, skipped: true, reason: 'disconnected' });

      isSyncing = true;
      lastError = '';
      renderStatus('syncing');

      try {
        const now = getNow();
        const localData = collectLocalData(model);
        const localHash = computeHash(localData);
        const localEmpty = isLocalDataEmpty(localData);
        const stateUrl = `${config.endpoint}/v1/state`;
        const authHeaders = { Authorization: `Bearer ${config.code}` };

        const getResult = await requestJson(stateUrl, {
          method: 'GET',
          headers: authHeaders
        });
        if (isAborted()) return abortedResult();
        if (getResult.networkError) {
          lastError = getResult.networkError;
          return { ok: false, error: lastError };
        }

        const { res: getRes, body: getBody } = getResult;
        let hasRemote = false;
        let remoteState = null;
        let remoteVersion = null;

        if (getRes.status === 404) {
          hasRemote = false;
        } else if (getRes.ok && isPlainObject(getBody)) {
          hasRemote = true;
          remoteState = getBody;
          remoteVersion = parseVersionHeader(getRes);
        } else {
          lastError = mapHttpError(getRes.status, getBody);
          return { ok: false, error: lastError };
        }

        const performMergeAndPush = async ({
          currentLocal,
          curRemote,
          curRemoteHash,
          curRemoteVersion
        }) => {
          const baseSnapshot = readBaseSnapshot();
          let activeRemote = curRemote;
          let activeRemoteHash = curRemoteHash;
          let activeRemoteVersion = curRemoteVersion;

          for (let attempt = 0; attempt < 3; attempt++) {
            const merged = mergeSyncData(currentLocal, collectLocalData(activeRemote.data), {
              base: baseSnapshot,
              localUpdatedAt: config.localUpdatedAt || 0,
              remoteUpdatedAt: typeof activeRemote.updatedAt === 'number' ? activeRemote.updatedAt : 0
            });
            const mergedHash = computeHash(merged);
            let finalTs = Math.max(config.localUpdatedAt || 0, activeRemote.updatedAt || 0, now);

            if (mergedHash !== activeRemoteHash) {
              const buildMergePut = ts => ({
                method: 'PUT',
                headers: {
                  ...authHeaders,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  data: merged,
                  updatedAt: ts,
                  deviceId: config.deviceId,
                  ...(activeRemoteVersion !== null ? { baseVersion: activeRemoteVersion } : {})
                })
              });

              let putTs = Math.max(now, config.localUpdatedAt || 0, (activeRemote.updatedAt || 0) + 1);
              let putResObj = await requestJson(stateUrl, buildMergePut(putTs));
              if (isAborted()) return abortedResult();
              if (putResObj.networkError) {
                lastError = putResObj.networkError;
                return { ok: false, error: lastError };
              }
              if (
                putResObj.res.status === 400 &&
                putResObj.body?.error === 'invalid_updated_at' &&
                putTs > now
              ) {
                putTs = now;
                putResObj = await requestJson(stateUrl, buildMergePut(putTs));
                if (isAborted()) return abortedResult();
                if (putResObj.networkError) {
                  lastError = putResObj.networkError;
                  return { ok: false, error: lastError };
                }
              }

              const { res: mPutRes, body: mPutBody } = putResObj;
              if (mPutRes.status === 409 && attempt < 2) {
                let nextRemote = isPlainObject(mPutBody) && isPlainObject(mPutBody.data) ? mPutBody : null;
                let nextVersion = parseVersionHeader(mPutRes);
                if (!nextRemote) {
                  const retryGet = await requestJson(stateUrl, { method: 'GET', headers: authHeaders });
                  if (isAborted()) return abortedResult();
                  if (retryGet.networkError) {
                    lastError = retryGet.networkError;
                    return { ok: false, error: lastError };
                  }
                  if (!retryGet.res.ok || !isPlainObject(retryGet.body)) {
                    lastError = mapHttpError(retryGet.res.status, retryGet.body);
                    return { ok: false, error: lastError };
                  }
                  nextRemote = retryGet.body;
                  nextVersion = parseVersionHeader(retryGet.res);
                }
                const checkNext = validateRemoteData(nextRemote.data);
                if (!checkNext.ok) {
                  lastError = checkNext.error;
                  return { ok: false, error: lastError };
                }
                activeRemote = nextRemote;
                activeRemoteHash = computeHash(collectLocalData(nextRemote.data));
                activeRemoteVersion = nextVersion;
                continue;
              }

              if (!mPutRes.ok) {
                lastError = mapHttpError(mPutRes.status, mPutBody);
                return { ok: false, error: lastError };
              }
              finalTs = putTs;
            }

            if (isAborted()) return abortedResult();

            const latestLocal = collectLocalData(model);
            const hadMidFlightEdit = computeHash(latestLocal) !== localHash;
            const dataToApply = hadMidFlightEdit
              ? mergeSyncData(latestLocal, merged, {
                  base: currentLocal,
                  localUpdatedAt: getConfig().localUpdatedAt || getNow(),
                  remoteUpdatedAt: finalTs
                })
              : merged;
            const backupSource = hadMidFlightEdit ? latestLocal : currentLocal;

            const applied = await applyRemoteState(
              { data: dataToApply, updatedAt: finalTs },
              backupSource,
              config,
              now,
              { direction: 'merge', conflictResolved: false, saveBase: false, persistConfig: false }
            );
            if (isAborted()) return abortedResult();
            if (!applied.ok) {
              lastError = applied.error;
              return applied;
            }

            const latestCfg = getConfig();
            lastError = '';
            writeBaseSnapshot(merged);
            saveConfig({
              lastSyncAt: now,
              lastDirection: 'merge',
              localUpdatedAt: Math.max(latestCfg.localUpdatedAt || 0, finalTs),
              lastSyncedHash: mergedHash
            });
            if (hadMidFlightEdit || computeHash(collectLocalData(model)) !== mergedHash) {
              pendingResync = true;
            }
            try { getWin()?.showToast?.('已合并多设备学习进度'); } catch (_) {}
            return { ok: true, direction: 'merge', merged: true, updatedAt: finalTs };
          }

          lastError = mapHttpError(409, null);
          return { ok: false, error: lastError };
        };

        let remoteHash = '';
        if (hasRemote) {
          const check = validateRemoteData(remoteState.data);
          if (!check.ok) {
            lastError = check.error;
            return { ok: false, error: lastError };
          }
          remoteHash = computeHash(collectLocalData(remoteState.data));
        }

        let action;
        if (!config.lastSyncedHash && hasRemote && !localEmpty && remoteHash !== localHash) {
          const win = getWin();
          if (typeof win?.confirm === 'function') {
            const accepted = win.confirm('本地有数据，云端也有数据，用云端覆盖本地？');
            if (!accepted) {
              lastError = '已取消同步，保留本地数据';
              try { win?.showToast?.(lastError); } catch (_) {}
              return { ok: false, cancelled: true, error: lastError };
            }
            action = 'download';
          }
        }

        if (!action) {
          action = decideSyncAction({
            hasRemote,
            remoteUpdatedAt: hasRemote && typeof remoteState.updatedAt === 'number' ? remoteState.updatedAt : 0,
            localUpdatedAt: config.localUpdatedAt || 0,
            localEmpty,
            localHash,
            remoteHash,
            lastSyncedHash: config.lastSyncedHash || '',
            now
          });
        }

        if (action === 'noop') {
          if (computeHash(collectLocalData(model)) !== localHash) {
            pendingResync = true;
            return { ok: false, skipped: true, reason: 'local_changed_during_sync' };
          }
          const remoteTs = hasRemote && typeof remoteState.updatedAt === 'number' ? remoteState.updatedAt : now;
          const latestCfg = getConfig();
          lastError = '';
          if (hasRemote) {
            writeBaseSnapshot(localData);
          }
          saveConfig({
            lastSyncAt: now,
            lastDirection: config.lastDirection || 'noop',
            localUpdatedAt: Math.max(latestCfg.localUpdatedAt || 0, config.localUpdatedAt || 0, remoteTs),
            lastSyncedHash: localHash
          });
          return { ok: true, direction: 'noop', updatedAt: remoteTs };
        }

        if (action === 'download') {
          if (computeHash(collectLocalData(model)) !== localHash) {
            pendingResync = true;
            saveConfig({ localUpdatedAt: Math.max(getConfig().localUpdatedAt || 0, getNow()) });
            return { ok: false, skipped: true, reason: 'local_changed_during_sync' };
          }
          const applied = await applyRemoteState(remoteState, localData, config, now, false);
          if (!applied.ok) lastError = applied.error;
          return applied;
        }

        if (action === 'merge') {
          if (computeHash(collectLocalData(model)) !== localHash) {
            pendingResync = true;
            saveConfig({ localUpdatedAt: Math.max(getConfig().localUpdatedAt || 0, getNow()) });
            return { ok: false, skipped: true, reason: 'local_changed_during_sync' };
          }
          return await performMergeAndPush({
            currentLocal: localData,
            curRemote: remoteState,
            curRemoteHash: remoteHash,
            curRemoteVersion: remoteVersion
          });
        }

        const buildPutRequest = (ts) => ({
          method: 'PUT',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            data: localData,
            updatedAt: ts,
            deviceId: config.deviceId,
            ...(remoteVersion !== null ? { baseVersion: remoteVersion } : {})
          })
        });

        let putUpdatedAt = Math.max(now, config.localUpdatedAt || 0);
        let putResult = await requestJson(stateUrl, buildPutRequest(putUpdatedAt));
        if (isAborted()) return abortedResult();
        if (putResult.networkError) {
          lastError = putResult.networkError;
          return { ok: false, error: lastError };
        }

        if (
          putResult.res.status === 400 &&
          putResult.body?.error === 'invalid_updated_at' &&
          (config.localUpdatedAt || 0) > now
        ) {
          saveConfig({ localUpdatedAt: now });
          putUpdatedAt = now;
          putResult = await requestJson(stateUrl, buildPutRequest(putUpdatedAt));
          if (isAborted()) return abortedResult();
          if (putResult.networkError) {
            lastError = putResult.networkError;
            return { ok: false, error: lastError };
          }
        }

        const { res: putRes, body: putBody } = putResult;
        if (putRes.ok) {
          const latestCfg = getConfig();
          const mergedLocalUpdatedAt = Math.max(latestCfg.localUpdatedAt || 0, putUpdatedAt);
          lastError = '';
          writeBaseSnapshot(localData);
          saveConfig({
            lastSyncAt: now,
            lastDirection: 'upload',
            localUpdatedAt: mergedLocalUpdatedAt,
            lastSyncedHash: localHash
          });
          if (computeHash(collectLocalData(model)) !== localHash) {
            pendingResync = true;
          }
          return { ok: true, direction: 'upload', updatedAt: putUpdatedAt };
        }

        if (putRes.status === 409) {
          let conflictRemote = isPlainObject(putBody) && isPlainObject(putBody.data) ? putBody : null;
          let conflictVersion = parseVersionHeader(putRes);
          if (!conflictRemote) {
            const retryGet = await requestJson(stateUrl, {
              method: 'GET',
              headers: authHeaders
            });
            if (isAborted()) return abortedResult();
            if (retryGet.networkError) {
              lastError = retryGet.networkError;
              return { ok: false, error: lastError };
            }
            if (!retryGet.res.ok || !isPlainObject(retryGet.body)) {
              lastError = mapHttpError(retryGet.res.status, retryGet.body);
              return { ok: false, error: lastError };
            }
            conflictRemote = retryGet.body;
            conflictVersion = parseVersionHeader(retryGet.res);
          }
          if (computeHash(collectLocalData(model)) !== localHash) {
            pendingResync = true;
            saveConfig({ localUpdatedAt: Math.max(getConfig().localUpdatedAt || 0, getNow()) });
            return { ok: false, skipped: true, reason: 'local_changed_during_sync' };
          }
          if (config.lastSyncedHash) {
            const checkConflict = validateRemoteData(conflictRemote.data);
            if (!checkConflict.ok) {
              lastError = checkConflict.error;
              return { ok: false, error: lastError };
            }
            return await performMergeAndPush({
              currentLocal: localData,
              curRemote: conflictRemote,
              curRemoteHash: computeHash(collectLocalData(conflictRemote.data)),
              curRemoteVersion: conflictVersion
            });
          }
          const applied = await applyRemoteState(conflictRemote, localData, config, now, true);
          if (!applied.ok) lastError = applied.error;
          return applied;
        }

        lastError = mapHttpError(putRes.status, putBody);
        return { ok: false, error: lastError };
      } catch (_) {
        lastError = '同步过程中发生异常，已恢复本地数据';
        return { ok: false, error: lastError };
      } finally {
        isSyncing = false;
        renderStatus();
        if (pendingResync && !isAborted()) {
          pendingResync = false;
          if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
          }
          const latest = getConfig();
          if (latest.enabled && isValidSyncCode(latest.code) && isOnline()) {
            const scheduleResync = typeof queueMicrotask === 'function'
              ? queueMicrotask
              : fn => Promise.resolve().then(fn);
            scheduleResync(() => {
              void syncNow({ reason: 'pending-resync' });
            });
          }
        }
      }
    }

    function scheduleDebouncedPush() {
      const cfg = getConfig();
      if (!cfg.enabled || !isValidSyncCode(cfg.code) || !isOnline()) {
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        const latest = getConfig();
        if (latest.enabled && isValidSyncCode(latest.code) && isOnline()) {
          void syncNow({ reason: 'auto-change' });
        }
      }, debounceMs);
    }

    function bindUI() {
      const doc = getDoc();
      if (!doc || typeof doc.getElementById !== 'function') return;

      const enabledEl = doc.getElementById('setting-cloud-sync-enabled');
      const codeEl = doc.getElementById('setting-cloud-sync-code');
      const toggleCodeBtn = doc.getElementById('btn-cloud-sync-toggle-code');
      const copyBtn = doc.getElementById('btn-cloud-sync-copy');
      const genBtn = doc.getElementById('btn-cloud-sync-generate');
      const endpointEl = doc.getElementById('setting-cloud-sync-endpoint');
      const nowBtn = doc.getElementById('btn-cloud-sync-now');
      const cfg = getConfig();

      if (enabledEl) {
        enabledEl.checked = cfg.enabled;
        if (!enabledEl.dataset?.syncBound) {
          if (enabledEl.dataset) enabledEl.dataset.syncBound = 'true';
          enabledEl.addEventListener('change', () => {
            lastError = '';
            saveConfig({ enabled: enabledEl.checked });
          });
        }
      }

      if (codeEl) {
        codeEl.value = cfg.code;
        if (!codeEl.dataset?.syncBound) {
          if (codeEl.dataset) codeEl.dataset.syncBound = 'true';
          const commitCode = () => {
            lastError = '';
            saveConfig({ code: codeEl.value.trim() });
          };
          codeEl.addEventListener('change', commitCode);
          codeEl.addEventListener('blur', commitCode);
        }
      }

      if (toggleCodeBtn && codeEl && !toggleCodeBtn.dataset?.syncBound) {
        if (toggleCodeBtn.dataset) toggleCodeBtn.dataset.syncBound = 'true';
        toggleCodeBtn.addEventListener('click', () => {
          const reveal = codeEl.type !== 'text';
          codeEl.type = reveal ? 'text' : 'password';
          toggleCodeBtn.textContent = reveal ? '隐藏' : '显示';
          toggleCodeBtn.setAttribute('aria-label', reveal ? '隐藏同步码' : '显示同步码');
          toggleCodeBtn.setAttribute('aria-pressed', reveal ? 'true' : 'false');
        });
      }

      if (copyBtn && !copyBtn.dataset?.syncBound) {
        if (copyBtn.dataset) copyBtn.dataset.syncBound = 'true';
        copyBtn.addEventListener('click', async () => {
          const win = getWin();
          const code = (codeEl ? codeEl.value : getConfig().code || '').trim();
          if (!code) {
            try { win?.showToast?.('请先填写或生成同步码'); } catch (_) {}
            return;
          }
          let copiedOk = false;
          const clipboard = getNav()?.clipboard;
          if (clipboard && typeof clipboard.writeText === 'function') {
            try {
              await clipboard.writeText(code);
              copiedOk = true;
            } catch (_) {}
          }
          if (!copiedOk && doc && typeof doc.createElement === 'function' && doc.body && typeof doc.execCommand === 'function') {
            let temp = null;
            try {
              temp = doc.createElement('textarea');
              temp.value = code;
              temp.setAttribute('readonly', '');
              temp.style.position = 'fixed';
              temp.style.opacity = '0';
              temp.style.pointerEvents = 'none';
              doc.body.appendChild(temp);
              temp.select();
              copiedOk = doc.execCommand('copy') === true;
            } catch (_) {
              copiedOk = false;
            } finally {
              if (temp && temp.parentNode) temp.parentNode.removeChild(temp);
            }
          }
          try {
            win?.showToast?.(copiedOk ? '同步码已复制' : '复制失败，请点击“显示”后手动复制');
          } catch (_) {}
        });
      }

      if (genBtn && !genBtn.dataset?.syncBound) {
        if (genBtn.dataset) genBtn.dataset.syncBound = 'true';
        genBtn.addEventListener('click', () => {
          try {
            const code = generateSyncCode(32);
            lastError = '';
            if (codeEl) codeEl.value = code;
            saveConfig({ code });
          } catch (err) {
            lastError = err?.message || '无法生成安全同步码';
            renderStatus();
          }
        });
      }

      if (endpointEl) {
        endpointEl.value = cfg.endpoint || DEFAULT_ENDPOINT;
        if (!endpointEl.dataset?.syncBound) {
          if (endpointEl.dataset) endpointEl.dataset.syncBound = 'true';
          const commitEndpoint = () => {
            try {
              lastError = '';
              const nextCfg = saveConfig({ endpoint: endpointEl.value });
              endpointEl.value = nextCfg.endpoint;
            } catch (err) {
              lastError = err?.message || '同步服务地址无效';
              renderStatus();
            }
          };
          endpointEl.addEventListener('change', commitEndpoint);
          endpointEl.addEventListener('blur', commitEndpoint);
        }
      }

      if (nowBtn && !nowBtn.dataset?.syncBound) {
        if (nowBtn.dataset) nowBtn.dataset.syncBound = 'true';
        nowBtn.addEventListener('click', () => {
          if (codeEl) saveConfig({ code: codeEl.value.trim() });
          if (endpointEl) {
            try {
              saveConfig({ endpoint: endpointEl.value });
            } catch (err) {
              lastError = err?.message || '同步服务地址无效';
              renderStatus();
              return;
            }
          }
          void syncNow({ reason: 'manual' });
        });
      }

      renderStatus();
    }

    function installLifecycle() {
      if (lifecycleInstalled) return;
      lifecycleInstalled = true;

      const win = getWin();
      const doc = getDoc();

      if (win && typeof win.addEventListener === 'function') {
        win.addEventListener('zhongri-study-data-changed', event => {
          if (isApplyingRemote) return;
          if (event?.detail?.reason === 'book-switch') return;
          const cfg = getConfig();
          if ((!cfg.enabled || !isValidSyncCode(cfg.code)) && !cfg.lastSyncedHash) return;
          saveConfig({ localUpdatedAt: getNow() });
          if (isSyncing) {
            pendingResync = true;
            return;
          }
          scheduleDebouncedPush();
        });
      }

      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', () => {
          if (doc.visibilityState !== 'visible') return;
          const cfg = getConfig();
          if (cfg.enabled && isValidSyncCode(cfg.code) && isOnline()) {
            void syncNow({ reason: 'visibility' });
          }
        });
      }

      const registerStartup = () => {
        bindUI();
        const controller = resolveLexicalGlobal('Controller', options.controller);
        if (win?.ZhongriAppReady) {
          Promise.resolve(win.ZhongriAppReady).then(() => {
            const cfg = getConfig();
            if (cfg.enabled && isValidSyncCode(cfg.code) && isOnline()) {
              void syncNow({ reason: 'startup' });
            }
          });
          return;
        }
        if (controller && typeof controller.registerInitExtension === 'function') {
          controller.registerInitExtension('cloud-sync', () => {
            const cfg = getConfig();
            if (cfg.enabled && isValidSyncCode(cfg.code) && isOnline()) {
              void syncNow({ reason: 'startup' });
            }
          });
        }
      };

      if (doc && doc.readyState === 'loading' && typeof doc.addEventListener === 'function') {
        doc.addEventListener('DOMContentLoaded', registerStartup, { once: true });
      } else {
        registerStartup();
      }
    }

    return {
      DEFAULT_ENDPOINT,
      CONFIG_STORAGE_KEY,
      LOCAL_BACKUP_KEY,
      BASE_SNAPSHOT_KEY,
      SYNC_FIELDS,
      generateSyncCode,
      isValidSyncCode,
      normalizeEndpoint,
      stableStringify,
      computeHash,
      isLocalDataEmpty,
      collectLocalData,
      validateRemoteData,
      mergeSyncData,
      decideSyncAction,
      getConfig,
      saveConfig,
      markLocalDirty,
      disconnectAndClear,
      syncNow,
      bindUI,
      installLifecycle
    };
  }

  const defaultClient = createSyncClient();
  if (typeof document !== 'undefined') {
    defaultClient.installLifecycle();
  }

  return {
    ...defaultClient,
    createSyncClient
  };
});
