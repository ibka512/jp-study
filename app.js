/**
  * 钟日 - 核心控制逻辑
 */

const DATA_SCHEMA_VERSION = 8;
const MIGRATION_SNAPSHOT_KEY = 'migrationSafetySnapshot_v1';

const BACKUP_FORMAT_ID = 'zhongri-backup';
const BACKUP_FORMAT_VERSION = 10;

const USER_WORDS_STORAGE_KEY = 'userWords_v1';
const WORD_OVERRIDES_STORAGE_KEY = 'wordOverrides_v1';
const LEGACY_WORD_DB_STORAGE_KEY = 'myWordDB_v3';
const WORD_STORAGE_VERSION_KEY = 'wordStorageVersion';
const WORD_STORAGE_VERSION = 1;
const PRE_IMPORT_RESTORE_KEY = 'preImportRestorePoint_v1';
const PENDING_STORAGE_PREFIX = 'zhongriPendingStorage_v1:';

const CORE_UTILS = globalThis.ZhongriCoreUtils;
const HAPTICS = globalThis.ZhongriHaptics;
const WORD_BANK_LOADER = globalThis.ZhongriWordbankLoader;
const SETTINGS_STORE = globalThis.ZhongriSettingsStore;
const STUDY_CARD_VM = globalThis.ZhongriStudyCardViewModel;
const VISIBLE_TYPING = globalThis.ZhongriVisibleTypingCore || null;
const RELEASE_INFO = globalThis.ZhongriReleaseInfo || Object.freeze({
    version: '未知版本',
    build: '本地缓存',
    publishedAt: null
});
const ROTE_CORE = globalThis.RoteLearningCore;


if (!CORE_UTILS) {
    throw new Error('钟日公共工具模块加载失败');
}

if (!HAPTICS) {
    throw new Error('钟日触感模块加载失败');
}

if (!ROTE_CORE) {
    throw new Error('循环强记核心模块加载失败');
}

if (!SETTINGS_STORE) {
    throw new Error('钟日偏好存储模块加载失败');
}

if (!STUDY_CARD_VM) {
    throw new Error('钟日学习卡片视图模型模块加载失败');
}

const {
    cloneDataValue,
    escapeHTML,
    escapeRegExp,
    hashStableText,
    normalizeEntryText
} = CORE_UTILS;

const BACKUP_PREFERENCE_KEYS = SETTINGS_STORE.getBackupKeys();

const normalizeFolderName = value => {
    return normalizeEntryText(value);
};

const RESERVED_FOLDER_NAMES = new Set([
    '__proto__',
    'constructor',
    'prototype',
    'tostring',
    'valueof',
    'hasownproperty',
    'all',
    'default'
]);

const isValidFolderName = value => {
    if (typeof value !== 'string') {
        return false;
    }

    const normalized = normalizeFolderName(value);
    const lower = normalized.toLowerCase();

    return Boolean(
        normalized &&
        normalized.length <= 80 &&
        !/[<>|\u0000-\u001F\u007F]/.test(normalized) &&
        !RESERVED_FOLDER_NAMES.has(lower) &&
        !lower.startsWith('virtual_')
    );
};

const sanitizeFolderName = (value, fallback = '默认词库') => {
    return isValidFolderName(value) ? normalizeFolderName(value) : fallback;
};

const VALID_RECYCLE_KINDS = new Set(['word', 'example']);

const sanitizeRecycleBinList = rawList => {
    if (!Array.isArray(rawList)) {
        return { items: [], dropped: rawList == null ? 0 : 1 };
    }
    const items = [];
    let dropped = 0;
    for (const item of rawList) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            dropped++;
            continue;
        }
        const kind = Object.hasOwn(item, 'kind') ? item.kind : '';
        if (typeof kind !== 'string' || !VALID_RECYCLE_KINDS.has(kind)) {
            dropped++;
            continue;
        }
        if (!item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload)) {
            dropped++;
            continue;
        }
        if (item.folder !== undefined && item.folder !== null && String(item.folder).trim() !== '' && !isValidFolderName(item.folder)) {
            dropped++;
            continue;
        }
        if (kind === 'word') {
            const word = item.payload.word;
            if (!word || typeof word !== 'object' || Array.isArray(word) || typeof word.word !== 'string') {
                dropped++;
                continue;
            }
            if (word.folder !== undefined && word.folder !== null && String(word.folder).trim() !== '' && !isValidFolderName(word.folder)) {
                dropped++;
                continue;
            }
        } else if (kind === 'example') {
            if (typeof item.payload.example !== 'string') {
                dropped++;
                continue;
            }
            if (item.payload.folder !== undefined && item.payload.folder !== null && String(item.payload.folder).trim() !== '' && !isValidFolderName(item.payload.folder)) {
                dropped++;
                continue;
            }
        }
        items.push(item);
    }
    return { items, dropped };
};

const createRandomWordId = () => {
    if (
        typeof crypto !== 'undefined' &&
        typeof crypto.randomUUID === 'function'
    ) {
        return `user-${crypto.randomUUID()}`;
    }

    return (
        `user-${Date.now().toString(36)}-` +
        Math.random().toString(36).slice(2, 10)
    );
};

const createFallbackBuiltInWordId = entry => {
    const lang = entry?.lang === 'en' ? 'en' : 'ja';
    const word = String(entry?.word || '').normalize('NFKC').trim();
    const reading = lang === 'en'
        ? String(entry?.phonetic || '').normalize('NFKC').trim()
        : String(entry?.kana || '').normalize('NFKC').trim();

    return `builtin-${lang}-${hashStableText(`${lang}|${word}|${reading}`)}`;
};

const ensureStableWordId = (
    entry,
    { builtInHint = false } = {}
) => {
    if (!entry || typeof entry !== 'object') {
        return '';
    }

    const existingId = String(entry._id || '').trim();

    if (existingId) {
        entry._id = existingId;
        return existingId;
    }

    const isBuiltIn =
        builtInHint ||
        entry.builtIn === true;

    entry._id = isBuiltIn
        ? createFallbackBuiltInWordId(entry)
        : createRandomWordId();

    return entry._id;
};

const getStableWordId = entry => {
    return ensureStableWordId(entry, {
        builtInHint: entry?.builtIn === true
    });
};

const normalizeWordAliases = value => {
    const source = Array.isArray(value)
        ? value
        : String(value ?? '').split(/[、,，;；|｜/]+/);

    return [
        ...new Set(
            source
                .map(item => String(item ?? '').normalize('NFKC').trim())
                .filter(Boolean)
        )
    ].slice(0, 24);
};

const normalizeReviewStatus = value => {
    const normalized = String(value || '').trim().toLowerCase();

    return ['draft', 'reviewed', 'verified'].includes(normalized)
        ? normalized
        : 'draft';
};

const normalizeWordSources = value => {
    const source = Array.isArray(value)
        ? value
        : String(value ?? '').split(/[\n;；|｜]+/);

    return [
        ...new Set(
            source
                .map(item => {
                    if (typeof item === 'string') {
                        return item.trim();
                    }

                    if (item && typeof item === 'object') {
                        return String(
                            item.name ||
                            item.source ||
                            item.title ||
                            ''
                        ).trim();
                    }

                    return '';
                })
                .filter(Boolean)
        )
    ].slice(0, 20);
};

const normalizeHeadword = (value, lang = 'ja') => {
    let text = normalizeEntryText(value)
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/\s*([-‐‑‒–—])\s*/g, '-')
        .trim();

    if (lang === 'en') {
        text = text
            .replace(/\s*'\s*/g, "'")
            .replace(/\s+/g, ' ');
    }

    return text;
};

const normalizeWordType = (value) => {
    const aliasMap = new Map([
        ['名', '名词'],
        ['名词', '名词'],
        ['名詞', '名词'],
        ['noun', '名词'],
        ['n', '名词'],
        ['动', '动词'],
        ['動', '动词'],
        ['动词', '动词'],
        ['動詞', '动词'],
        ['verb', '动词'],
        ['v', '动词'],
        ['vt', '及物动词'],
        ['vi', '不及物动词'],
        ['aux', '助动词'],
        ['形', '形容词'],
        ['形容词', '形容词'],
        ['形容詞', '形容词'],
        ['adjective', '形容词'],
        ['adj', '形容词'],
        ['a', '形容词'],
        ['形动', '形容动词'],
        ['形動', '形容动词'],
        ['ナ形', '形容动词'],
        ['形容动词', '形容动词'],
        ['形容動詞', '形容动词'],
        ['ナ形容词', '形容动词'],
        ['ナ形容詞', '形容动词'],
        ['副', '副词'],
        ['副词', '副词'],
        ['副詞', '副词'],
        ['adverb', '副词'],
        ['adv', '副词'],
        ['ad', '副词'],
        ['代', '代词'],
        ['代词', '代词'],
        ['代詞', '代词'],
        ['pronoun', '代词'],
        ['pron', '代词'],
        ['介词', '介词'],
        ['介詞', '介词'],
        ['前置词', '介词'],
        ['前置詞', '介词'],
        ['preposition', '介词'],
        ['prep', '介词'],
        ['连词', '连词'],
        ['連詞', '连词'],
        ['接续词', '连词'],
        ['接続詞', '连词'],
        ['conjunction', '连词'],
        ['conj', '连词'],
        ['助词', '助词'],
        ['助詞', '助词'],
        ['助动词', '助动词'],
        ['助動詞', '助动词'],
        ['感叹词', '感叹词'],
        ['感嘆詞', '感叹词'],
        ['int', '感叹词'],
        ['interj', '感叹词'],
        ['冠词', '冠词'],
        ['冠詞', '冠词'],
        ['article', '冠词'],
        ['art', '冠词'],
        ['短语', '短语'],
        ['词组', '短语'],
        ['phr', '短语'],
        ['phrase', '短语'],
        ['固定搭配', '固定搭配'],
        ['惯用语', '惯用语'],
        ['慣用句', '惯用语'],
        ['熟语', '熟语'],
        ['熟語', '熟语'],
        ['数词', '数词'],
        ['数詞', '数词'],
        ['num', '数词'],
        ['量词', '量词'],
        ['量詞', '量词'],
        ['接头词', '接头词'],
        ['接頭辞', '接头词'],
        ['接尾词', '接尾词'],
        ['接尾辞', '接尾词']
    ]);

    const source = normalizeEntryText(value)
        .replace(/[／/、，,;；|＋+&＆]+/g, '・')
        .replace(/\s*・\s*/g, '・')
        .replace(/・{2,}/g, '・')
        .replace(/^・|・$/g, '');

    const parts = source
        .split('・')
        .map(part => {
            let token = part
                .replace(/\s+/g, '')
                .replace(/[.]$/g, '')
                .replace(/名詞/g, '名词')
                .replace(/動詞/g, '动词')
                .replace(/形容詞/g, '形容词')
                .replace(/形容動詞/g, '形容动词')
                .replace(/副詞/g, '副词')
                .replace(/代詞/g, '代词')
                .replace(/介詞/g, '介词')
                .replace(/接続詞/g, '连词')
                .replace(/助動詞/g, '助动词')
                .replace(/自動詞/g, '自动词')
                .replace(/他動詞/g, '他动词')
                .replace(/サ変/g, 'サ变');

            const lower = token.toLowerCase();

            if (aliasMap.has(token)) {
                return aliasMap.get(token);
            }

            if (aliasMap.has(lower)) {
                return aliasMap.get(lower);
            }

            const suruMatch = token.match(
                /^サ变(?:动词)?(?:する)?([自他]?)$/
            );

            if (suruMatch) {
                return `サ变动词する${suruMatch[1] || ''}`;
            }

            if (/^形动(?:词)?$/.test(token)) {
                return '形容动词';
            }

            return token;
        })
        .filter(Boolean);

    return [...new Set(parts)].join('・');
};

const normalizeMeaningText = (value) => {
    const source = normalizeEntryText(value, false)
        .replace(/\r?\n+/g, '；')
        .replace(/[、,，;；]+/g, '；')
        .replace(/\s*；\s*/g, '；')
        .replace(/；{2,}/g, '；')
        .replace(/^；|；$/g, '');

    return [...new Set(
        source
            .split('；')
            .map(part => part.trim())
            .filter(Boolean)
    )].join('；');
};

const normalizePhoneticText = (value) => {
    let text = normalizeEntryText(value, false)
        .replace(/^\s*[\/\[【(（]+/, '')
        .replace(/[\/\]】)）]+\s*$/, '')
        .trim();

    if (!text) {
        return '';
    }

    text = text.replace(/\s+/g, ' ');

    return `/${text}/`;
};

const normalizeKanaText = (value) => {
    return normalizeEntryText(value)
        .replace(/[【】\[\]()（）]/g, '')
        .replace(/\s+/g, '');
};

const normalizeRootsText = (value) => {
    const text = normalizeEntryText(value, false)
        .replace(/[（]/g, '(')
        .replace(/[）]/g, ')')
        .replace(/[‐‑‒–—−]+/g, '-')
        .replace(/\s*-\s*/g, '-')
        .replace(/-{2,}/g, '-')
        .trim();

    if (
        /^(?:无|暂无|不确定|无法可靠拆解|none|null|n\/a)$/i
            .test(text)
    ) {
        return '';
    }

    return text;
};

const WORD_LEVEL_OPTIONS = Object.freeze({
    ja: Object.freeze(['N5', 'N4', 'N3', 'N2', 'N1']),
    en: Object.freeze(['CET-4', 'CET-6', '专升本'])
});

const DIFFICULTY_LABELS = Object.freeze({
    0: '难度未定',
    1: '入门',
    2: '较易',
    3: '中等',
    4: '较难',
    5: '困难'
});

// 内置考试词书与级别范围：同一个词可能同时属于多个考纲（如四级 + 专升本），
// 入库时只保留一条记录，另一个考纲记在 tags 里，所以词书范围要按「级别或标签」判定。
const EXAM_BOOK_LEVELS = Object.freeze({
    '四级词汇': 'CET-4',
    '六级词汇': 'CET-6',
    '专升本词汇': '专升本',
    'N5 词汇': 'N5',
    'N4 词汇': 'N4',
    'N3 词汇': 'N3',
    'N2 词汇': 'N2',
    'N1 词汇': 'N1',
    N5: 'N5',
    N4: 'N4',
    N3: 'N3',
    N2: 'N2',
    N1: 'N1'
});

const VIRTUAL_STATUS_FILTERS = Object.freeze(new Set([
    'virtual_starred',
    'virtual_cleared',
    'virtual_uncleared',
    'virtual_know_kanji',
    'virtual_know_kana',
    'virtual_know_meaning',
    'virtual_miss_kanji',
    'virtual_miss_kana',
    'virtual_miss_meaning'
]));

const normalizeWordLevel = (value, lang = 'ja') => {
    const raw = normalizeEntryText(value)
        .toUpperCase()
        .replace(/\s+/g, '')
        .replace(/^JLPT[-_]?/, '')
        .replace(/^CET[-_]?([46])$/, 'CET-$1')
        .replace(/^大学英语([四六])级$/, match => {
            return match.includes('四') ? 'CET-4' : 'CET-6';
        });

    if (!raw) {
        return '';
    }

    if (lang === 'ja') {
        const normalized = /^N[1-5]$/.test(raw)
            ? raw
            : '';

        return normalized;
    }

    if (/^(?:CET-?4|四级)$/.test(raw)) {
        return 'CET-4';
    }

    if (/^(?:CET-?6|六级)$/.test(raw)) {
        return 'CET-6';
    }

    if (/^(?:专升本|专升本英语|英语专升本|公共英语专升本|统招专升本|ZSB|ZSB[-_]?EN)$/.test(raw)) {
        return '专升本';
    }

    return '';
};

const normalizeSourceLevels = (value, lang = 'ja') => {
    const source = Array.isArray(value) ? value : [];

    return source
        .map(item => {
            if (typeof item === 'string') {
                const level = normalizeWordLevel(item, lang);
                return level ? { source: '', level } : null;
            }

            if (!item || typeof item !== 'object') {
                return null;
            }

            const level = normalizeWordLevel(item.level, lang);

            if (!level) {
                return null;
            }

            return {
                source: String(item.source || '').trim(),
                level
            };
        })
        .filter(Boolean)
        .slice(0, 20);
};

const normalizeWordDifficulty = value => {
    const parsed = Number.parseInt(value, 10);

    if (!Number.isFinite(parsed)) {
        return 0;
    }

    return Math.min(5, Math.max(0, parsed));
};

const normalizeWordTags = value => {
    const source = Array.isArray(value)
        ? value
        : String(value ?? '')
            .split(/[、,，;；|｜/]+/);

    return [
        ...new Set(
            source
                .map(tag => normalizeEntryText(tag))
                .filter(Boolean)
        )
    ].slice(0, 12);
};

const WORD_SPECIAL_TAG_PRIORITY = Object.freeze([
    '片假名词',
    '拟声拟态',
    '缩略语',
    '口语',
    '尊敬语',
    '谦让语',
    '礼貌语',
    '惯用表达',
    '接头词',
    '接尾词',
    '构词成分',
    '异体写法'
]);

const normalizeWordFrequency = value => {
    const normalized = String(value ?? '')
        .normalize('NFKC')
        .trim()
        .toLowerCase();

    if (!normalized) {
        return '';
    }

    if (
        normalized.includes('高频') ||
        normalized === 'high' ||
        normalized.includes('high-frequency') ||
        normalized.includes('high frequency')
    ) {
        return '高频';
    }

    if (
        normalized.includes('中频') ||
        normalized === 'medium' ||
        normalized === 'mid' ||
        normalized.includes('medium-frequency') ||
        normalized.includes('medium frequency')
    ) {
        return '中频';
    }

    if (
        normalized.includes('低频') ||
        normalized === 'low' ||
        normalized.includes('low-frequency') ||
        normalized.includes('low frequency')
    ) {
        return '低频';
    }

    return '';
};

const isRedundantWordMetadataTag = (tag, lang = 'ja') => {
    const normalized = normalizeEntryText(tag)
        .normalize('NFKC')
        .trim();
    const compactTag = normalized
        .toUpperCase()
        .replace(/[\s_-]+/g, '');

    return Boolean(
        normalizeWordLevel(normalized, lang) ||
        normalizeWordFrequency(normalized) ||
        /^JLPT(?:词汇)?$/i.test(normalized) ||
        /^(?:大学英语|大学英语词汇|四六级|CET)$/i.test(normalized) ||
        compactTag === '难度未定' ||
        Object.values(DIFFICULTY_LABELS).includes(normalized)
    );
};

const normalizeWordPitch = value => {
    return normalizeEntryText(value || '', false)
        .replace(/\s+/g, '')
        .slice(0, 24);
};

const CIRCLED_PITCH_NUMBERS = Object.freeze([
    '⓪', '①', '②', '③', '④', '⑤', '⑥',
    '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬',
    '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'
]);

const formatWordPitchDisplay = value => {
    const normalized = normalizeWordPitch(value);

    if (!normalized) {
        return '';
    }

    const numberMatches = normalized.match(/\d{1,2}/g);

    if (numberMatches?.length) {
        return numberMatches
            .map(token => {
                const number = Number.parseInt(token, 10);

                return CIRCLED_PITCH_NUMBERS[number] || token;
            })
            .join(' ');
    }

    const circledMatches = normalized.match(
        /[⓪①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]/g
    );

    if (circledMatches?.length) {
        return circledMatches.join(' ');
    }

    return normalized;
};

const normalizeWordSpecialTags = value => {
    const normalized = normalizeWordTags(value).map(tag => {
        if (/カタカナ|片假名/.test(tag)) {
            return '片假名词';
        }

        if (/オノマトペ|拟声|擬声|拟态|擬態/.test(tag)) {
            return '拟声拟态';
        }

        if (/略語|缩略|縮略/.test(tag)) {
            return '缩略语';
        }

        if (/口語|口语|口頭語|口头语/.test(tag)) {
            return '口语';
        }

        if (/尊敬語|尊敬语/.test(tag)) {
            return '尊敬语';
        }

        if (/謙譲語|谦让语|謙讓語/.test(tag)) {
            return '谦让语';
        }

        if (/丁寧語|礼貌语|禮貌語/.test(tag)) {
            return '礼貌语';
        }

        if (/慣用|惯用|成句/.test(tag)) {
            return '惯用表达';
        }

        if (/接頭|接头/.test(tag)) {
            return '接头词';
        }

        if (/接尾/.test(tag)) {
            return '接尾词';
        }

        if (/造語|构词|構詞|造词|造詞/.test(tag)) {
            return '构词成分';
        }

        if (/異体|异体|異表記|异写|異寫/.test(tag)) {
            return '异体写法';
        }

        return tag;
    });

    const unique = [...new Set(normalized.filter(Boolean))];
    const priority = new Map(
        WORD_SPECIAL_TAG_PRIORITY.map((tag, index) => [tag, index])
    );

    return unique
        .sort((left, right) => {
            const leftIndex = priority.has(left)
                ? priority.get(left)
                : Number.MAX_SAFE_INTEGER;
            const rightIndex = priority.has(right)
                ? priority.get(right)
                : Number.MAX_SAFE_INTEGER;

            if (leftIndex !== rightIndex) {
                return leftIndex - rightIndex;
            }

            return left.localeCompare(right, 'zh-CN');
        })
        .slice(0, 12);
};

const normalizeWordSourceText = (value, maxLength = 160) => {
    return normalizeEntryText(value || '').slice(0, maxLength);
};

const getDifficultyLabel = value => {
    return DIFFICULTY_LABELS[
        normalizeWordDifficulty(value)
    ] || DIFFICULTY_LABELS[0];
};

const getWordMetadataHTML = (
    entry = {},
    {
        compact = false,
        showUnassigned = false,
        includeTags = false,
        specialTagLimit = null
    } = {}
) => {
    const lang = entry.lang === 'en' ? 'en' : 'ja';
    const level = normalizeWordLevel(entry.level, lang);
    const frequency = normalizeWordFrequency(entry.frequency);
    const difficulty = normalizeWordDifficulty(
        entry.difficulty
    );
    const tags = normalizeWordTags(entry.tags)
        .filter(tag => !isRedundantWordMetadataTag(tag, lang));
    const specialTags = normalizeWordSpecialTags(
        entry.specialTags
    ).filter(tag => !isRedundantWordMetadataTag(tag, lang));
    const maxSpecialTags = Number.isInteger(specialTagLimit)
        ? Math.max(0, specialTagLimit)
        : (compact ? 1 : 2);
    const chips = [];

    // 一个词可能同时属于多个考纲（CET-4 + 专升本），tags 里的其他考试级别也显示出来，
    // 否则共享词在界面上只露出先导入的那个级别。
    const examLevels = [];
    const pushExamLevel = value => {
        const normalized = normalizeWordLevel(value, lang);
        if (normalized && !examLevels.includes(normalized)) {
            examLevels.push(normalized);
        }
    };
    pushExamLevel(entry.level);
    normalizeWordTags(entry.tags).forEach(pushExamLevel);

    if (examLevels.length) {
        examLevels.forEach((value, index) => {
            chips.push(
                `<span class="word-meta-chip is-level${index > 0 ? ' is-level-alt' : ''}">${escapeHTML(value)}</span>`
            );
        });
    } else if (showUnassigned) {
        chips.push(
            '<span class="word-meta-chip is-muted">未分级</span>'
        );
    }

    if (frequency) {
        const frequencyClass = {
            '高频': 'frequency-high',
            '中频': 'frequency-medium',
            '低频': 'frequency-low'
        }[frequency] || '';

        chips.push(
            `<span class="word-meta-chip is-frequency ${frequencyClass}">` +
                `${escapeHTML(frequency)}` +
            '</span>'
        );
    }

    if (difficulty > 0) {
        chips.push(
            `<span class="word-meta-chip is-difficulty difficulty-${difficulty}">` +
                `${compact ? difficulty + '·' + escapeHTML(getDifficultyLabel(difficulty)) : escapeHTML(getDifficultyLabel(difficulty))}` +
            '</span>'
        );
    } else if (showUnassigned && !compact) {
        chips.push(
            '<span class="word-meta-chip is-muted">难度未定</span>'
        );
    }

    specialTags
        .slice(0, maxSpecialTags)
        .forEach(tag => {
            chips.push(
                `<span class="word-meta-chip is-special">${escapeHTML(tag)}</span>`
            );
        });

    if (includeTags) {
        const specialTagSet = new Set(specialTags);

        tags
            .filter(tag => {
                if (normalizeWordFrequency(tag)) {
                    return false;
                }

                const normalizedSpecial =
                    normalizeWordSpecialTags([tag])[0] || '';

                return !specialTagSet.has(normalizedSpecial);
            })
            .slice(0, 4)
            .forEach(tag => {
                chips.push(
                    `<span class="word-meta-chip is-tag">${escapeHTML(tag)}</span>`
                );
            });
    }

    return chips.join('');
};

const validateVocabularyData = (entries = []) => {
    const issues = [];
    const idMap = new Map();
    const identityMap = new Map();

    const addIssue = (
        severity,
        index,
        word,
        message,
        field = ''
    ) => {
        issues.push({
            severity,
            index,
            word: String(word || `第 ${index + 1} 条`),
            message,
            field
        });
    };

    entries.forEach((rawEntry, index) => {
        const raw = rawEntry && typeof rawEntry === 'object'
            ? rawEntry
            : {};
        const lang = raw.lang === 'en' ? 'en' : 'ja';
        const normalized = normalizeWordEntry(
            raw,
            { preserveWord: true }
        );
        const wordLabel = normalized.word || `第 ${index + 1} 条`;
        const id = String(raw._id || '').trim();

        if (!id) {
            addIssue(
                'error',
                index,
                wordLabel,
                '缺少稳定 ID（_id）',
                '_id'
            );
        } else if (idMap.has(id)) {
            addIssue(
                'error',
                index,
                wordLabel,
                `稳定 ID 与第 ${idMap.get(id) + 1} 条重复：${id}`,
                '_id'
            );
        } else {
            idMap.set(id, index);
        }

        if (!normalized.word) {
            addIssue('error', index, wordLabel, '缺少单词', 'word');
        }

        if (!normalized.type) {
            addIssue('error', index, wordLabel, '缺少词性', 'type');
        }

        if (!normalized.meaning) {
            addIssue('error', index, wordLabel, '缺少中文释义', 'meaning');
        }

        const normalizedReading = normalizeEntryText(normalized.kana || '').toLowerCase();
        const identity =
            lang === 'ja' && normalizedReading
                ? `${lang}::${normalizeHeadword(normalized.word, lang).toLowerCase()}::${normalizedReading}`
                : `${lang}::${normalizeHeadword(normalized.word, lang).toLowerCase()}`;

        if (normalized.word) {
            if (identityMap.has(identity)) {
                const firstIndex = identityMap.get(identity);
                const bothBuiltIn =
                    raw.builtIn === true &&
                    entries[firstIndex]?.builtIn === true;

                addIssue(
                    bothBuiltIn ? 'error' : 'warning',
                    index,
                    wordLabel,
                    `与第 ${firstIndex + 1} 条同语言同词重复`,
                    'word'
                );
            } else {
                identityMap.set(identity, index);
            }
        }

        const rawLevel = normalizeEntryText(raw.level || '');
        const normalizedLevel = normalizeWordLevel(rawLevel, lang);

        if (rawLevel && !normalizedLevel) {
            addIssue(
                'error',
                index,
                wordLabel,
                lang === 'en'
                    ? '级别只能是 CET-4、CET-6 或专升本'
                    : '级别只能是 N5、N4、N3、N2 或 N1',
                'level'
            );
        } else if (raw.builtIn === true && !normalizedLevel) {
            addIssue(
                'error',
                index,
                wordLabel,
                '内置词缺少级别',
                'level'
            );
        }

        const rawDifficulty = raw.difficulty;
        const difficulty = normalizeWordDifficulty(rawDifficulty);

        if (
            rawDifficulty !== undefined &&
            rawDifficulty !== null &&
            String(rawDifficulty).trim() !== '' &&
            Number(rawDifficulty) !== 0 &&
            (
                !Number.isInteger(Number(rawDifficulty)) ||
                Number(rawDifficulty) < 1 ||
                Number(rawDifficulty) > 5
            )
        ) {
            addIssue(
                'error',
                index,
                wordLabel,
                '难度必须是 1～5 的整数',
                'difficulty'
            );
        }

        if (lang === 'ja') {
            const containsKanji =
                /[\u3400-\u4DBF\u4E00-\u9FFF々〆ヶ]/
                    .test(normalized.word);

            if (containsKanji && !normalized.kana) {
                addIssue(
                    'error',
                    index,
                    wordLabel,
                    '日语汉字词缺少假名',
                    'kana'
                );
            }
        } else if (
            !normalized.phonetic &&
            normalized.type !== '短语' &&
            !String(normalized.word || '').includes(' ')
        ) {
            addIssue(
                raw.builtIn === true ? 'error' : 'warning',
                index,
                wordLabel,
                '英语词缺少音标',
                'phonetic'
            );
        }

        if (!normalized.example) {
            addIssue(
                'warning',
                index,
                wordLabel,
                '缺少例句',
                'example'
            );
        } else {
            const exampleBlocks = normalized.example
                .split('||')
                .map(block => block.trim())
                .filter(Boolean);

            const missingTranslation = exampleBlocks.some(block => {
                const divider = findExampleDividerIndex(block);
                return divider <= 0 || divider >= block.length - 1;
            });

            if (missingTranslation) {
                addIssue(
                    'warning',
                    index,
                    wordLabel,
                    '部分例句缺少中文翻译',
                    'example'
                );
            }
        }
    });

    const errors = issues.filter(issue => {
        return issue.severity === 'error';
    });
    const warnings = issues.filter(issue => {
        return issue.severity === 'warning';
    });

    return {
        total: entries.length,
        japanese: entries.filter(entry => {
            return (entry?.lang || 'ja') === 'ja';
        }).length,
        english: entries.filter(entry => {
            return entry?.lang === 'en';
        }).length,
        builtIn: entries.filter(entry => {
            return entry?.builtIn === true;
        }).length,
        errors,
        warnings,
        issues,
        passed: errors.length === 0
    };
};

const findExampleDividerIndex = (block) => {
    const spacedDivider = block.search(/\s\/\s/);

    if (spacedDivider !== -1) {
        return spacedDivider + 1;
    }

    for (
        let index = block.lastIndexOf('/');
        index !== -1;
        index = block.lastIndexOf('/', index - 1)
    ) {
        const translation = block
            .slice(index + 1)
            .trim();

        if (
            translation &&
            /[\u3400-\u4DBF\u4E00-\u9FFF]/
                .test(translation)
        ) {
            return index;
        }
    }

    return -1;
};

const normalizeExampleBlock = (value) => {
    const block = normalizeEntryText(value, false)
        .replace(/\r?\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!block) {
        return '';
    }

    const dividerIndex = findExampleDividerIndex(block);

    if (dividerIndex <= 0 || dividerIndex >= block.length - 1) {
        return block;
    }

    const original = block
        .slice(0, dividerIndex)
        .trim();

    const translation = block
        .slice(dividerIndex + 1)
        .trim();

    if (!original || !translation) {
        return block;
    }

    return `${original} / ${translation}`;
};

const normalizeExampleText = (value, lang = '') => {
    const source = String(value ?? '')
        .normalize('NFC')
        .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
        .replace(/／/g, '/')
        .replace(/[｜|]{2}/g, '||')
        .trim();

    if (!source) {
        return '';
    }

    let blocks = source
        .split(/\s*\|\|\s*/)
        .map(block => block.trim())
        .filter(Boolean);

    const allBlocksHaveNoDivider = blocks.every(block => {
        return findExampleDividerIndex(block) === -1;
    });

    /*
     * 只在能够明确判断“原文 + 中文翻译”时，
     * 才把相邻的两个 || 区块配成一条例句。
     * 这样不会把两个独立外语例句误拼成一组翻译。
     */
    const canPairAsBilingual =
        blocks.length >= 2 &&
        blocks.length % 2 === 0 &&
        allBlocksHaveNoDivider &&
        blocks.every((block, index) => {
            if (index % 2 === 1) {
                return /[\u3400-\u4DBF\u4E00-\u9FFF]/
                    .test(block);
            }

            if (lang === 'en') {
                return /[A-Za-z]/.test(block);
            }

            if (lang === 'ja') {
                return /[ぁ-ゖァ-ヺー]/u.test(block);
            }

            return false;
        });

    if (canPairAsBilingual) {
        const pairedBlocks = [];

        for (let index = 0; index < blocks.length; index += 2) {
            pairedBlocks.push(
                `${blocks[index]} / ${blocks[index + 1]}`
            );
        }

        blocks = pairedBlocks;
    }

    const normalizedBlocks = blocks
        .map(normalizeExampleBlock)
        .filter(Boolean);

    return [...new Set(normalizedBlocks)].join(' || ');
};

const normalizeWordEntry = (
    entry = {},
    { preserveWord = false } = {}
) => {
    const lang = entry.lang === 'en' ? 'en' : 'ja';
    const normalizedTags = normalizeWordTags(entry.tags);
    const explicitSpecialTags = Array.isArray(entry.specialTags)
        ? entry.specialTags.length > 0
        : Boolean(String(entry.specialTags || '').trim());
    const specialTagSource = explicitSpecialTags
        ? entry.specialTags
        : normalizedTags;
    const normalizedSpecialTags = normalizeWordSpecialTags(
        specialTagSource
    );
    const frequency =
        normalizeWordFrequency(entry.frequency) ||
        normalizeWordFrequency(
            normalizedTags.join(' ')
        );

    const normalized = {
        ...entry,
        lang,
        word: preserveWord
            ? String(entry.word ?? '')
            : normalizeHeadword(entry.word, lang),
        type: normalizeWordType(entry.type),
        meaning: normalizeMeaningText(entry.meaning),
        example: normalizeExampleText(entry.example, lang),
        folder: normalizeEntryText(entry.folder || ''),
        level: normalizeWordLevel(entry.level, lang),
        difficulty: normalizeWordDifficulty(entry.difficulty),
        tags: normalizedTags,
        frequency,
        pitch: lang === 'ja'
            ? normalizeWordPitch(
                entry.pitch || entry.vocabPitch
            )
            : '',
        specialTags: explicitSpecialTags
            ? normalizedSpecialTags
            : normalizedSpecialTags.filter(tag => {
                return WORD_SPECIAL_TAG_PRIORITY.includes(tag);
            }),
        sourceId: normalizeWordSourceText(
            entry.sourceId || entry.sourceID,
            128
        ),
        sourceName: normalizeWordSourceText(
            entry.sourceName,
            120
        ),
        sourceVersion: normalizeWordSourceText(
            entry.sourceVersion,
            80
        ),
        aliases: normalizeWordAliases(entry.aliases),
        sourceLevels: normalizeSourceLevels(entry.sourceLevels, lang),
        reviewStatus: normalizeReviewStatus(entry.reviewStatus),
        source: normalizeWordSources(entry.source),
        dataVersion: Math.max(
            1,
            Number.parseInt(entry.dataVersion, 10) || 1
        ),
        builtIn: entry.builtIn === true
    };

    if (lang === 'en') {
        normalized.phonetic = normalizePhoneticText(
            entry.phonetic
        );
        normalized.roots = normalizeRootsText(entry.roots);
    } else {
        normalized.kana = normalizeKanaText(entry.kana);
        normalized.roots = '';
    }

    return normalized;
};

window.createStarParticles = (el) => {
    let rect = el.getBoundingClientRect();
    for (let i = 0; i < 5; i++) {
        let p = document.createElement('div'); 
        p.className = 'star-particle';
        p.style.left = (rect.left + rect.width / 2) + 'px'; 
        p.style.top = (rect.top + rect.height / 2) + 'px';
        let angle = Math.random() * Math.PI * 2; 
        let dist = 25 + Math.random() * 25;
        p.style.setProperty('--tx', Math.cos(angle) * dist + 'px'); 
        p.style.setProperty('--ty', Math.sin(angle) * dist + 'px');
        document.body.appendChild(p); 
        setTimeout(() => p.remove(), 400);
    }
};

// 新增：用于记录打开弹窗前最后操作的 DOM 元素
const isMotionReduced = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.input === 'keyboard';

document.addEventListener('pointerdown', event => {
    if (event.isTrusted) document.documentElement.dataset.input = 'pointer';
}, { capture: true, passive: true });
document.addEventListener('keydown', () => {
    document.documentElement.dataset.input = 'keyboard';
}, { capture: true });

let previousFocusElement = null;

const syncModalAccessibility = (overlay, isOpen) => {
    if (!overlay) return;

    const isSplitPane = isOpen && overlay.classList.contains('is-split-pane');
    overlay.setAttribute('role', isSplitPane ? 'complementary' : 'dialog');

    if (!overlay.hasAttribute('aria-labelledby') &&
        !overlay.hasAttribute('aria-label')) {
        const heading = overlay.querySelector('h2, h3');

        if (heading) {
            if (!heading.id) {
                heading.id = `${overlay.id || 'modal'}-title`;
            }

            heading
                .querySelectorAll('.material-symbols-rounded')
                .forEach(icon => icon.setAttribute('aria-hidden', 'true'));
            overlay.setAttribute('aria-labelledby', heading.id);
        } else {
            overlay.setAttribute(
                'aria-label',
                overlay.id === 'detail-overlay'
                    ? '单词详情'
                    : '对话框'
            );
        }
    }

    if (isOpen) {
        overlay.removeAttribute('inert');
        overlay.setAttribute('aria-hidden', 'false');
        if (isSplitPane) {
            overlay.removeAttribute('aria-modal');
        } else {
            overlay.setAttribute('aria-modal', 'true');
        }
    } else {
        /*
         * 关闭的抽屉仍保留在 DOM 中以支持动画和快速复用。
         * inert 同时移除其点击、键盘焦点与无障碍树暴露，
         * 防止 Tab 键进入屏幕外的控件。
         */
        overlay.setAttribute('inert', '');
        overlay.setAttribute('aria-hidden', 'true');
        overlay.removeAttribute('aria-modal');
    }
};

document
    .querySelectorAll('.modal-overlay')
    .forEach(overlay => {
        syncModalAccessibility(
            overlay,
            overlay.classList.contains('active')
        );
    });

window.toggleModal = (id, show) => {
    let el = document.getElementById(id);
    if (!el) return;

    if (show) {
        // 1. 焦点借出：仅在当前没有任何弹窗开启时记录焦点
        if (document.querySelectorAll('.modal-overlay.active').length === 0) {
            previousFocusElement = document.activeElement;
        }
        syncModalAccessibility(el, true);
        el.classList.add('active');
        if (typeof HorizontalScrollAdapter !== 'undefined') {
            HorizontalScrollAdapter.refreshIn(el);
        }
        
        // 2. 焦点入场：延迟等待 CSS 动画生效后，自动聚焦弹窗内第一个可交互元素（右侧分栏预览不抢焦点，保持左侧词库可顺畅滚动）
        if (!el.classList.contains('is-split-pane')) {
            setTimeout(() => {
                let focusable = Array.from(el.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                                     .filter(node => node.offsetParent !== null);
                
                if (el.classList.contains('active') && focusable.length > 0 && !el.contains(document.activeElement)) {
                    focusable[0].focus();
                }
            }, 100);
        }
        
    } else {
        el.classList.remove('active');
        syncModalAccessibility(el, false);
        if (id === 'detail-overlay' && typeof EditorialWorkspace !== 'undefined') {
            EditorialWorkspace.clearDetailSplit();
        }
        if (id === 'cmd-palette-overlay' && typeof EditorialWorkspace !== 'undefined') {
            EditorialWorkspace._cmdOpen = false;
        }
        
        // 3. 焦点归还：当所有弹窗都关闭时，将焦点还给触发弹窗的原元素
        if (document.querySelectorAll('.modal-overlay.active').length === 0 && previousFocusElement) {
            previousFocusElement.focus();
            previousFocusElement = null;
        }
    }
    
    const hasBlockingModal = Array.from(document.querySelectorAll('.modal-overlay.active'))
        .some(node => !node.classList.contains('is-split-pane'));
    document.body.classList.toggle('modal-open', hasBlockingModal);
};


window.showToast = (msg) => {
    let t = document.getElementById('toast');
    if (!t) return;
    t.innerText = msg;
    t.classList.add('show');
    if (window._toastTimer) clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
};

window.showConfirm = (title, msg, onConfirm, { confirmLabel = '确定', danger = false } = {}) => {
    document.getElementById('dialog-title').innerHTML = title;
    document.getElementById('dialog-msg').innerHTML = msg;
    const confirm = document.getElementById('dialog-confirm');
    confirm.textContent = confirmLabel;
    confirm.classList.toggle('ui-danger-action', danger);
    confirm.onclick = () => { Hardware.haptic(danger ? 'delete' : 'confirm'); window.toggleModal('dialog-overlay', false); onConfirm(); };
    const cancel = document.getElementById('dialog-cancel');
    cancel.onclick = () => { Hardware.haptic('sheetClose'); window.toggleModal('dialog-overlay', false); };
    window.toggleModal('dialog-overlay', true);
    if (danger) cancel.focus({ preventScroll: true });
};

window.showPrompt = (title, defaultVal, onConfirm) => {
    const titleEl = document.getElementById('prompt-title');
    const helperEl = document.getElementById('prompt-helper');
    const iconEl = document.getElementById('prompt-icon');
    const input = document.getElementById('prompt-input');

    titleEl.textContent = title;
    helperEl.hidden = true;
    helperEl.textContent = '';

    iconEl.textContent = 'edit';

    input.type = 'text';
    input.autocomplete = 'off';
    input.placeholder = '请输入内容';
    input.value = defaultVal || '';

    window.toggleModal('prompt-overlay', true);

    setTimeout(() => {
        input.focus();
        input.select();
    }, 100);

    document.getElementById('prompt-confirm').onclick = () => {
        Hardware.haptic('confirm');

        const val = input.value.trim();

        if (val) {
            window.toggleModal('prompt-overlay', false);
            onConfirm(val);
        }
    };

    document.getElementById('prompt-cancel').onclick = () => {
        Hardware.haptic('sheetClose');
        window.toggleModal('prompt-overlay', false);
    };
};

/* Explicit Lifecycle Hook Bus — Replaces nested monkey-patch chains */
const ZhongriHooks = (() => {
    const listeners = new Map();
    return Object.freeze({
        on(eventName, handler) {
            if (typeof handler !== 'function') return () => {};
            let set = listeners.get(eventName);
            if (!set) {
                set = new Set();
                listeners.set(eventName, set);
            }
            set.add(handler);
            return () => set.delete(handler);
        },
        emit(eventName, payload) {
            const set = listeners.get(eventName);
            if (!set || set.size === 0) return;
            set.forEach(handler => handler(payload));
        }
    });
})();
window.ZhongriHooks = ZhongriHooks;

const Nav = {
    _spring: {
        pos: 0,
        target: 0,
        vel: 0,
        pillPos: 0,
        pillTarget: 0,
        pillVel: 0,
        pillMin: 0,
        pillMax: 0,
        axis: 'x',
        stiffness: 440,
        damping: 27,
        pillStiffness: 390,
        pillDamping: 30,
        rafId: null,
        lastTime: 0,
        initialized: false
    },
    _scrub: {
        active: false,
        isScrubbing: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastTime: 0,
        vx: 0,
        navRect: null,
        clientLeft: 0,
        ribbonW: 34,
        pillW: 104,
        slotTargets: [],
        pillTargets: [],
        previewIdx: -1
    },
    _getRibbonMetrics(nav, ribbon, pill, items) {
        const style = window.getComputedStyle(nav);
        const isVertical = style.flexDirection === 'column';
        const axis = isVertical ? 'y' : 'x';
        let slotTargets;
        let pillTargets;
        if (isVertical) {
            const ribbonH = ribbon.offsetHeight || 24;
            pillTargets = items.map(el => Math.round(el.offsetTop));
            slotTargets = items.map(el => Math.round(el.offsetTop + (el.offsetHeight - ribbonH) / 2));
        } else {
            // 移动端悬浮展开胶囊岛：未选中 48px / 选中 104px，共享胶囊色块与顶边丝带同轴精确落点
            const padLeft = Number.parseFloat(style.paddingLeft) || 6;
            const gap = Number.parseFloat(style.columnGap || style.gap) || 6;
            const inactiveW = 48;
            const activeW = (pill && pill.offsetWidth) || 104;
            const ribbonW = ribbon.offsetWidth || 34;
            pillTargets = items.map((_, idx) => Math.round(padLeft + idx * (inactiveW + gap)));
            slotTargets = pillTargets.map(px => Math.round(px + activeW / 2 - ribbonW / 2));
        }
        return { isVertical, axis, slotTargets, pillTargets };
    },
    _nearestSlotIndex(pos, slotTargets) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < slotTargets.length; i++) {
            const dist = Math.abs(pos - slotTargets[i]);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
        return bestIdx;
    },
    _applyRibbonTransform(ribbon, pos, axis, vel = 0, options = {}) {
        const { maxStretch = 0.85, velScale = 1050, allowStretch = true } = options;
        if (axis === 'y') {
            ribbon.style.transform = `translate3d(0, ${pos.toFixed(2)}px, 0)`;
        } else {
            ribbon.style.transform = `translate3d(${pos.toFixed(2)}px, 0, 0)`;
        }
        const inner = ribbon.firstElementChild;
        if (!inner) return;
        if (!allowStretch || Math.abs(vel) < 12) {
            inner.style.transform = 'scale(1, 1)';
            return;
        }
        const stretch = 1 + Math.min(maxStretch, Math.abs(vel) / velScale);
        const squeeze = 1 - Math.min(0.18, (stretch - 1) * 0.2);
        inner.style.transform = axis === 'y'
            ? `scale(${squeeze.toFixed(3)}, ${stretch.toFixed(3)})`
            : `scale(${stretch.toFixed(3)}, ${squeeze.toFixed(3)})`;
    },
    _applyPillTransform(pill, pos, axis, vel = 0, options = {}) {
        if (!pill) return;
        const { maxStretch = 0.1, velScale = 3600, allowStretch = true } = options;
        let renderPos = pos;
        const s = this._spring;
        if (axis === 'x' && s.pillMax > s.pillMin) {
            // 软限幅保护：即便剧烈甩动也不越出悬浮岛外框 6px 内边距
            renderPos = Math.max(s.pillMin - 4, Math.min(s.pillMax + 4, pos));
        }
        const translate = axis === 'y'
            ? `translate3d(0, ${renderPos.toFixed(2)}px, 0)`
            : `translate3d(${renderPos.toFixed(2)}px, 0, 0)`;
        if (!allowStretch || Math.abs(vel) < 18) {
            pill.style.transform = translate;
            return;
        }
        const stretch = 1 + Math.min(maxStretch, Math.abs(vel) / velScale);
        const squeeze = 1 - Math.min(0.045, (stretch - 1) * 0.4);
        const scale = axis === 'y'
            ? `scale(${squeeze.toFixed(3)}, ${stretch.toFixed(3)})`
            : `scale(${stretch.toFixed(3)}, ${squeeze.toFixed(3)})`;
        pill.style.transform = `${translate} ${scale}`;
    },
    _stopSpring(ribbon, pill) {
        const s = this._spring;
        if (s.rafId !== null) {
            cancelAnimationFrame(s.rafId);
            s.rafId = null;
        }
        if (ribbon) {
            ribbon.style.willChange = '';
            if (ribbon.firstElementChild) ribbon.firstElementChild.style.willChange = '';
        }
        if (pill) {
            pill.style.willChange = '';
        }
    },
    _startSpring(ribbon, pill) {
        const s = this._spring;
        if (s.rafId !== null) return;
        ribbon.style.willChange = 'transform';
        if (ribbon.firstElementChild) ribbon.firstElementChild.style.willChange = 'transform';
        if (pill) pill.style.willChange = 'transform';
        s.lastTime = 0;

        const tick = (now) => {
            if (!ribbon.isConnected) {
                this._stopSpring(ribbon, pill);
                return;
            }
            // 首帧按 16.7ms 稳定起步（避免切页 DOM 渲染耗时导致首帧跳变）；切后台超过 1.5s 直接落位
            const rawDt = s.lastTime === 0
                ? (1 / 60)
                : Math.max(0.001, (now - s.lastTime) / 1000);
            s.lastTime = now;
            if (rawDt > 1.5) {
                s.pos = s.target;
                s.vel = 0;
                s.pillPos = s.pillTarget;
                s.pillVel = 0;
                this._applyRibbonTransform(ribbon, s.pos, s.axis, 0, { allowStretch: false });
                this._applyPillTransform(pill, s.pillPos, s.axis, 0, { allowStretch: false });
                this._stopSpring(ribbon, pill);
                return;
            }
            let remaining = Math.min(0.1, rawDt);
            const maxStep = 1 / 240;
            while (remaining > 0) {
                const dt = Math.min(remaining, maxStep);
                const ribAccel = s.stiffness * (s.target - s.pos) - s.damping * s.vel;
                s.vel += ribAccel * dt;
                s.pos += s.vel * dt;

                const pillAccel = s.pillStiffness * (s.pillTarget - s.pillPos) - s.pillDamping * s.pillVel;
                s.pillVel += pillAccel * dt;
                s.pillPos += s.pillVel * dt;
                remaining -= dt;
            }

            const ribbonSettled = Math.abs(s.target - s.pos) < 0.25 && Math.abs(s.vel) < 2.5;
            const pillSettled = !pill || (Math.abs(s.pillTarget - s.pillPos) < 0.25 && Math.abs(s.pillVel) < 2.5);

            if (ribbonSettled && pillSettled) {
                s.pos = s.target;
                s.vel = 0;
                s.pillPos = s.pillTarget;
                s.pillVel = 0;
                this._applyRibbonTransform(ribbon, s.pos, s.axis, 0, { allowStretch: false });
                this._applyPillTransform(pill, s.pillPos, s.axis, 0, { allowStretch: false });
                this._stopSpring(ribbon, pill);
                return;
            }

            this._applyRibbonTransform(ribbon, s.pos, s.axis, s.vel);
            this._applyPillTransform(pill, s.pillPos, s.axis, s.pillVel);
            s.rafId = requestAnimationFrame(tick);
        };

        s.rafId = requestAnimationFrame(tick);
    },
    syncRibbon(animate = false, options = {}) {
        const nav = document.getElementById('bottom-nav');
        const ribbon = document.getElementById('nav-ribbon');
        const pill = document.getElementById('nav-pill');
        if (!nav || !ribbon) return;
        const items = Array.from(nav.querySelectorAll('.nav-item'));
        const activeIdx = items.findIndex(el => el.classList.contains('active'));
        if (activeIdx < 0) return;

        const { axis, slotTargets, pillTargets } = this._getRibbonMetrics(nav, ribbon, pill, items);
        const target = slotTargets[activeIdx];
        const pillTarget = pillTargets[activeIdx];
        const s = this._spring;
        const axisChanged = s.initialized && s.axis !== axis;
        s.axis = axis;
        s.target = target;
        s.pillTarget = pillTarget;
        s.pillMin = pillTargets[0];
        s.pillMax = pillTargets[pillTargets.length - 1];

        const canAnimate = animate
            && s.initialized
            && !axisChanged
            && !isMotionReduced()
            && typeof requestAnimationFrame === 'function';

        if (!canAnimate) {
            this._stopSpring(ribbon, pill);
            s.pos = target;
            s.vel = 0;
            s.pillPos = pillTarget;
            s.pillVel = 0;
            s.initialized = true;
            this._applyRibbonTransform(ribbon, target, axis, 0, { allowStretch: false });
            this._applyPillTransform(pill, pillTarget, axis, 0, { allowStretch: false });
        } else {
            // 保留中途打断时的瞬时速度，或注入跟手松手时的指尖动量（色块与丝带双层协同）
            s.stiffness = options.stiffness || 440;
            s.damping = options.damping || 27;
            s.pillStiffness = options.pillStiffness || 390;
            s.pillDamping = options.pillDamping || 30;
            if (typeof options.initialVelocity === 'number' && Number.isFinite(options.initialVelocity)) {
                const clampedVel = Math.max(-2400, Math.min(2400, options.initialVelocity));
                s.vel = clampedVel;
                s.pillVel = clampedVel;
            }
            const ribbonDone = Math.abs(s.target - s.pos) < 0.25 && Math.abs(s.vel) < 2.5;
            const pillDone = !pill || (Math.abs(s.pillTarget - s.pillPos) < 0.25 && Math.abs(s.pillVel) < 2.5);
            if (ribbonDone && pillDone) {
                this._stopSpring(ribbon, pill);
                s.pos = target;
                s.vel = 0;
                s.pillPos = pillTarget;
                s.pillVel = 0;
                this._applyRibbonTransform(ribbon, target, axis, 0, { allowStretch: false });
                this._applyPillTransform(pill, pillTarget, axis, 0, { allowStretch: false });
            } else {
                this._startSpring(ribbon, pill);
            }
        }

        const markReady = () => {
            ribbon.classList.add('is-ready');
            if (pill) pill.classList.add('is-ready');
        };
        if (!ribbon.classList.contains('is-ready') || (pill && !pill.classList.contains('is-ready'))) {
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(markReady);
            } else {
                markReady();
            }
        }
    },
    bindScrubGesture() {
        const nav = document.getElementById('bottom-nav');
        const ribbon = document.getElementById('nav-ribbon');
        const pill = document.getElementById('nav-pill');
        if (!nav || !ribbon) return;

        const finishScrub = (e, cancelled) => {
            const drag = this._scrub;
            if (!drag.active || (e && drag.pointerId !== null && e.pointerId !== drag.pointerId)) return;
            drag.active = false;
            const wasScrubbing = drag.isScrubbing;
            drag.isScrubbing = false;
            nav.classList.remove('is-scrubbing');
            try {
                if (drag.pointerId !== null && nav.hasPointerCapture?.(drag.pointerId)) {
                    nav.releasePointerCapture(drag.pointerId);
                }
            } catch (_) {}
            drag.pointerId = null;

            if (!wasScrubbing) return;
            const items = Array.from(nav.querySelectorAll('.nav-item'));
            if (items.length === 0 || drag.slotTargets.length !== items.length) {
                this.syncRibbon(true);
                return;
            }

            // 手指停顿超过 75ms 后抬起则清零惯性，避免定格瞄准后误抛
            const stale = (performance.now() - drag.lastTime) > 75;
            const releaseVx = (cancelled || stale) ? 0 : Math.max(-2200, Math.min(2200, drag.vx));
            const s = this._spring;
            const projected = cancelled
                ? s.pos
                : s.pos + Math.max(-1600, Math.min(1600, releaseVx)) * 0.06;
            const finalIdx = this._nearestSlotIndex(projected, drag.slotTargets);
            const currentIdx = items.findIndex(el => el.classList.contains('active'));
            const finalBtn = items[finalIdx];

            if (!cancelled && finalBtn && finalIdx !== currentIdx) {
                Hardware.haptic('navigation');
                this.switchTab(
                    finalBtn.getAttribute('data-target'),
                    finalBtn.getAttribute('data-title'),
                    finalBtn,
                    { skipRibbonSync: true }
                );
            }

            this.syncRibbon(true, {
                initialVelocity: releaseVx,
                damping: cancelled ? 27 : 25,
                pillDamping: cancelled ? 30 : 27.5
            });
        };

        nav.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const items = Array.from(nav.querySelectorAll('.nav-item'));
            const { isVertical, slotTargets, pillTargets } = this._getRibbonMetrics(nav, ribbon, pill, items);
            if (isVertical || slotTargets.length < 2) return;

            const now = performance.now();
            const drag = this._scrub;
            drag.active = true;
            drag.isScrubbing = false;
            drag.pointerId = e.pointerId;
            drag.startX = e.clientX;
            drag.startY = e.clientY;
            drag.lastX = e.clientX;
            drag.lastTime = now;
            drag.vx = 0;
            drag.navRect = nav.getBoundingClientRect();
            drag.clientLeft = nav.clientLeft || 0;
            drag.ribbonW = ribbon.offsetWidth || 34;
            drag.pillW = (pill && pill.offsetWidth) || 104;
            drag.slotTargets = slotTargets;
            drag.pillTargets = pillTargets;
            drag.previewIdx = items.findIndex(el => el.classList.contains('active'));
        });

        window.addEventListener('pointermove', (e) => {
            const drag = this._scrub;
            if (!drag.active || e.pointerId !== drag.pointerId) return;

            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;
            if (!drag.isScrubbing) {
                if (Math.abs(dx) <= 8 || Math.abs(dx) <= Math.abs(dy) * 1.15) return;
                drag.isScrubbing = true;
                nav.classList.add('is-scrubbing');
                this._stopSpring(ribbon, pill);
                ribbon.style.willChange = 'transform';
                if (ribbon.firstElementChild) ribbon.firstElementChild.style.willChange = 'transform';
                if (pill) pill.style.willChange = 'transform';
                const itemsNow = Array.from(nav.querySelectorAll('.nav-item'));
                drag.previewIdx = itemsNow.findIndex(el => el.classList.contains('active'));
                try { nav.setPointerCapture?.(e.pointerId); } catch (_) {}
            }

            const now = performance.now();
            const dt = Math.max(4, now - drag.lastTime);
            const instVx = ((e.clientX - drag.lastX) / dt) * 1000;
            drag.vx = drag.vx * 0.55 + instVx * 0.45;
            drag.lastX = e.clientX;
            drag.lastTime = now;

            const pointerLocalX = e.clientX - (drag.navRect.left + drag.clientLeft);
            const minT = drag.slotTargets[0];
            const maxT = drag.slotTargets[drag.slotTargets.length - 1];
            let raw = pointerLocalX - drag.ribbonW / 2;
            if (raw < minT) {
                raw = minT + (raw - minT) * 0.22;
            } else if (raw > maxT) {
                raw = maxT + (raw - maxT) * 0.22;
            }
            // 保留顶边平直区间余量，橡皮筋阻尼不滑入两端半圆弧
            raw = Math.max(minT - 10, Math.min(maxT + 10, raw));

            const minP = drag.pillTargets[0];
            const maxP = drag.pillTargets[drag.pillTargets.length - 1];
            let pillRaw = pointerLocalX - drag.pillW / 2;
            if (pillRaw < minP) {
                pillRaw = minP + (pillRaw - minP) * 0.2;
            } else if (pillRaw > maxP) {
                pillRaw = maxP + (pillRaw - maxP) * 0.2;
            }
            pillRaw = Math.max(minP - 4, Math.min(maxP + 4, pillRaw));

            const s = this._spring;
            s.axis = 'x';
            s.pos = raw;
            s.vel = drag.vx;
            s.pillPos = pillRaw;
            s.pillVel = drag.vx;
            s.pillMin = minP;
            s.pillMax = maxP;
            s.initialized = true;
            this._applyRibbonTransform(ribbon, raw, 'x', drag.vx, {
                maxStretch: 0.65,
                velScale: 1400,
                allowStretch: !isMotionReduced()
            });
            this._applyPillTransform(pill, pillRaw, 'x', drag.vx, {
                maxStretch: 0.08,
                velScale: 4200,
                allowStretch: !isMotionReduced()
            });

            const nearestIdx = this._nearestSlotIndex(raw, drag.slotTargets);
            if (nearestIdx !== drag.previewIdx) {
                drag.previewIdx = nearestIdx;
                const items = Array.from(nav.querySelectorAll('.nav-item'));
                const targetBtn = items[nearestIdx];
                if (targetBtn) {
                    Hardware.haptic('key');
                    this.switchTab(
                        targetBtn.getAttribute('data-target'),
                        targetBtn.getAttribute('data-title'),
                        targetBtn,
                        { skipRibbonSync: true }
                    );
                }
            }
        }, { passive: true });

        window.addEventListener('pointerup', (e) => finishScrub(e, false), { passive: true });
        window.addEventListener('pointercancel', (e) => finishScrub(e, true), { passive: true });
    },
    init() {
        document.querySelectorAll('.nav-item').forEach(item => {
            // 1. 响应手指按下：实现“即刻反馈”，单次触发 navigation 触感避免与 click 冲突互相打断
            item.addEventListener('pointerdown', (e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                Hardware.haptic('navigation');
                Hardware.playSound('click', { haptic: false });
                let targetId = e.currentTarget.getAttribute('data-target');
                let titleData = e.currentTarget.getAttribute('data-title');
                this.switchTab(targetId, titleData, e.currentTarget);
            });
            
            // 2. 保留 click 用于兼容：拦截真实的物理抬手点击(防重复执行)，但放行代码级别的虚拟点击(如使用电脑键盘左右方向键切换 Tab)
            item.addEventListener('click', (e) => {
                // 触摸/鼠标已在 pointerdown 中响应；键盘生成的 click
                // detail 为 0，必须保留，确保 Enter/Space 可以切换页面。
                if (e.isTrusted && e.detail !== 0) return;
                Hardware.haptic('navigation');
                Hardware.playSound('click', { haptic: false });
                let targetId = e.currentTarget.getAttribute('data-target');
                let titleData = e.currentTarget.getAttribute('data-title');
                this.switchTab(targetId, titleData, e.currentTarget);
            });
        });

        this.bindScrubGesture();
        this.syncRibbon(false);
        window.addEventListener('resize', () => this.syncRibbon(false), { passive: true });
    },
    _entranceAnim: null,
    switchTab(targetId, titleData, navItemEl, options = {}) {
        if (Model.state.batchMode || Model.state.manageMode) {
            Model.state.batchMode = false;
            Model.state.manageMode = false;
            Model.state.selectedSet.clear();
            
            View.updateWordbankUI(); 
            Model.state.renderedStartIndex = -1; 
        }

        const nav = document.getElementById('bottom-nav');
        const navItems = nav ? Array.from(nav.querySelectorAll('.nav-item')) : [];
        const prevIdx = navItems.findIndex(el => el.classList.contains('active'));
        const nextIdx = navItemEl
            ? navItems.indexOf(navItemEl)
            : navItems.findIndex(el => el.dataset.target === targetId);
        const dir = (prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx)
            ? (nextIdx > prevIdx ? 1 : -1)
            : 0;

        const previous = prevIdx >= 0 ? navItems[prevIdx] : document.querySelector('.nav-item.active');
        const changed = previous?.dataset.target !== targetId;
        if (this._entranceAnim) {
            this._entranceAnim.cancel();
            this._entranceAnim = null;
        }
        window.ZhongriPopovers?.closeAll();

        document.querySelectorAll('.nav-item').forEach(el => {
            el.classList.remove('active');
            el.removeAttribute('aria-current');
        });
        if (navItemEl) {
            navItemEl.classList.add('active');
            navItemEl.setAttribute('aria-current', 'page');
        }
        if (!options.skipRibbonSync) {
            this.syncRibbon(changed);
        }

        document.querySelectorAll('.tab-content').forEach(el => {
            el.classList.add('hidden');
            el.classList.remove('active');
        });
        
        let targetEl = document.getElementById(targetId);
        if (targetEl) {
            targetEl.classList.remove('hidden');
            void targetEl.offsetWidth; 
            targetEl.classList.add('active');
            if (changed && !isMotionReduced() && typeof targetEl.animate === 'function') {
                const isVertical = nav && window.getComputedStyle(nav).flexDirection === 'column';
                let fromTransform = 'translate3d(0, 6px, 0)';
                if (dir !== 0) {
                    fromTransform = isVertical
                        ? `translate3d(0, ${dir * 12}px, 0)`
                        : `translate3d(${dir * 16}px, 0, 0)`;
                }
                this._entranceAnim = targetEl.animate([
                    { opacity: 0, transform: fromTransform },
                    { opacity: 1, transform: 'translate3d(0, 0, 0)' }
                ], { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
            }
        }

        if (titleData) {
            let [icon, text] = titleData.split('|');
            let titleEl = document.getElementById('app-global-title');
            if(titleEl) titleEl.innerHTML = `<span class="material-symbols-rounded header-title-icon" aria-hidden="true">${icon}</span><span>${text}</span>`;
        }

        if (targetId === 'tab-home') {
            View.renderDashboard();
        } else if (targetId === 'tab-wordbank') {
            View.invalidateWordbankLayout?.();
            if(Model.state.renderedStartIndex === -1) {
                View.resetWordbankRenderer();
            } else {
                View.renderVirtualGrid();
            }
        }
        
        ZhongriHooks.emit('nav:switch', { targetId, titleData, navItemEl });
        window.dispatchEvent(new Event('scroll')); 
    }
};

/* Unified Spring & 1:1 Drag Motion for All Segmented Controls & Toggle Switches */
const SliderMotion = {
    _states: new WeakMap(),
    _containers: new Set(),
    _resizeObserver: null,
    _initialized: false,
    _getItems(container) {
        return Array.from(container.children).filter(
            el => el.classList && (el.classList.contains('segmented-option') || el.classList.contains('lang-pill-btn'))
        );
    },
    _ensureState(container) {
        let st = this._states.get(container);
        if (st) return st;
        let thumb = Array.from(container.children).find(el => el.classList && el.classList.contains('seg-thumb'));
        if (!thumb && typeof document.createElement === 'function') {
            thumb = document.createElement('span');
            thumb.className = 'seg-thumb';
            thumb.setAttribute('aria-hidden', 'true');
            container.insertBefore(thumb, container.firstChild);
        }
        container.classList.add('has-seg-thumb');
        st = {
            thumb,
            x: 0,
            w: 0,
            targetX: 0,
            targetW: 0,
            vx: 0,
            vw: 0,
            minX: 0,
            maxX: 0,
            stiffness: 430,
            damping: 29,
            rafId: null,
            lastTime: 0,
            initialized: false,
            suppressClickUntil: 0,
            pendingVelocity: null
        };
        this._states.set(container, st);
        this._containers.add(container);
        if (this._resizeObserver) {
            this._resizeObserver.observe(container);
        }
        this._bindSegmentedScrub(container, st);
        return st;
    },
    _applyThumb(st, x, w, vx = 0, allowStretch = true) {
        const { thumb } = st;
        if (!thumb) return;
        let renderX = x;
        if (st.maxX > st.minX) {
            renderX = Math.max(st.minX - 2.5, Math.min(st.maxX + 2.5, x));
        }
        thumb.style.width = `${Math.max(0, w).toFixed(2)}px`;
        if (!allowStretch || Math.abs(vx) < 20) {
            thumb.style.transform = `translate3d(${renderX.toFixed(2)}px, 0, 0)`;
            return;
        }
        const sx = 1 + Math.min(0.065, Math.abs(vx) / 4000);
        const sy = 1 - Math.min(0.03, (sx - 1) * 0.45);
        thumb.style.transform = `translate3d(${renderX.toFixed(2)}px, 0, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    },
    _stopSpring(st) {
        if (st.rafId !== null) {
            cancelAnimationFrame(st.rafId);
            st.rafId = null;
        }
        if (st.thumb) st.thumb.style.willChange = '';
    },
    _startSpring(container, st) {
        if (st.rafId !== null || !st.thumb) return;
        st.thumb.style.willChange = 'transform, width';
        st.lastTime = 0;

        const tick = (now) => {
            if (!container.isConnected || !st.thumb.isConnected) {
                this._stopSpring(st);
                return;
            }
            const rawDt = st.lastTime === 0
                ? (1 / 60)
                : Math.max(0.001, (now - st.lastTime) / 1000);
            st.lastTime = now;
            if (rawDt > 1.5) {
                st.x = st.targetX;
                st.w = st.targetW;
                st.vx = 0;
                st.vw = 0;
                this._applyThumb(st, st.x, st.w, 0, false);
                this._stopSpring(st);
                return;
            }
            let remaining = Math.min(0.1, rawDt);
            const maxStep = 1 / 240;
            while (remaining > 0) {
                const dt = Math.min(remaining, maxStep);
                const ax = st.stiffness * (st.targetX - st.x) - st.damping * st.vx;
                st.vx += ax * dt;
                st.x += st.vx * dt;

                const aw = st.stiffness * (st.targetW - st.w) - (st.damping + 3) * st.vw;
                st.vw += aw * dt;
                st.w += st.vw * dt;
                remaining -= dt;
            }

            const settled = Math.abs(st.targetX - st.x) < 0.25
                && Math.abs(st.vx) < 2.5
                && Math.abs(st.targetW - st.w) < 0.25
                && Math.abs(st.vw) < 2.5;

            if (settled) {
                st.x = st.targetX;
                st.w = st.targetW;
                st.vx = 0;
                st.vw = 0;
                this._applyThumb(st, st.x, st.w, 0, false);
                this._stopSpring(st);
                return;
            }

            this._applyThumb(st, st.x, st.w, st.vx, true);
            st.rafId = requestAnimationFrame(tick);
        };

        st.rafId = requestAnimationFrame(tick);
    },
    syncContainer(container, animate = false, options = {}) {
        if (!container) return;
        const st = this._ensureState(container);
        const items = this._getItems(container);
        if (items.length === 0) return;

        const targetEl = options.targetEl || items.find(el => el.classList.contains('active')) || items[0];
        if (!targetEl) return;

        const targetW = targetEl.offsetWidth || 0;
        if (container.offsetWidth === 0 || targetW === 0) {
            st.initialized = false;
            return;
        }

        const targetX = targetEl.offsetLeft;
        const firstX = items[0].offsetLeft;
        const lastX = items[items.length - 1].offsetLeft;
        st.minX = firstX;
        st.maxX = lastX;
        st.targetX = targetX;
        st.targetW = targetW;

        const canAnimate = animate
            && st.initialized
            && !isMotionReduced()
            && typeof requestAnimationFrame === 'function';

        if (!canAnimate) {
            this._stopSpring(st);
            st.x = targetX;
            st.w = targetW;
            st.vx = 0;
            st.vw = 0;
            st.initialized = true;
            this._applyThumb(st, targetX, targetW, 0, false);
        } else {
            st.stiffness = options.stiffness || 430;
            st.damping = options.damping || 29;
            const injectedVel = typeof options.initialVelocity === 'number'
                ? options.initialVelocity
                : st.pendingVelocity;
            st.pendingVelocity = null;
            if (typeof injectedVel === 'number' && Number.isFinite(injectedVel)) {
                st.vx = Math.max(-2200, Math.min(2200, injectedVel));
            }
            const done = Math.abs(st.targetX - st.x) < 0.25
                && Math.abs(st.vx) < 2.5
                && Math.abs(st.targetW - st.w) < 0.25
                && Math.abs(st.vw) < 2.5;
            if (done) {
                this._stopSpring(st);
                st.x = targetX;
                st.w = targetW;
                st.vx = 0;
                st.vw = 0;
                this._applyThumb(st, targetX, targetW, 0, false);
            } else {
                this._startSpring(container, st);
            }
        }

        if (st.thumb && !st.thumb.classList.contains('is-ready')) {
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => st.thumb.classList.add('is-ready'));
            } else {
                st.thumb.classList.add('is-ready');
            }
        }
    },
    syncAll(animate = false) {
        this._containers.forEach(container => this.syncContainer(container, animate));
    },
    _bindSegmentedScrub(container, st) {
        const drag = {
            active: false,
            isScrubbing: false,
            pointerId: null,
            startX: 0,
            startY: 0,
            lastX: 0,
            lastTime: 0,
            vx: 0,
            rect: null,
            clientLeft: 0,
            slots: [],
            previewIdx: -1
        };

        const nearestSlot = (centerX, slots) => {
            let best = 0;
            let bestDist = Infinity;
            for (let i = 0; i < slots.length; i++) {
                const dist = Math.abs(centerX - slots[i].center);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = i;
                }
            }
            return best;
        };

        const clearPreview = (items) => {
            items.forEach(el => el.classList.remove('is-scrub-target'));
        };

        container.addEventListener('click', (e) => {
            if (performance.now() < st.suppressClickUntil) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);

        container.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const items = this._getItems(container);
            if (items.length < 2 || container.offsetWidth === 0) return;
            if (items.some(el => el.disabled)) return;

            const now = performance.now();
            drag.active = true;
            drag.isScrubbing = false;
            drag.pointerId = e.pointerId;
            drag.startX = e.clientX;
            drag.startY = e.clientY;
            drag.lastX = e.clientX;
            drag.lastTime = now;
            drag.vx = 0;
            drag.rect = container.getBoundingClientRect();
            drag.clientLeft = container.clientLeft || 0;
            drag.slots = items.map(el => ({
                el,
                left: el.offsetLeft,
                width: el.offsetWidth,
                center: el.offsetLeft + el.offsetWidth / 2
            }));
            drag.previewIdx = Math.max(0, items.findIndex(el => el.classList.contains('active')));
        });

        const finishScrub = (e, cancelled) => {
            if (!drag.active || (e && drag.pointerId !== null && e.pointerId !== drag.pointerId)) return;
            drag.active = false;
            const wasScrubbing = drag.isScrubbing;
            drag.isScrubbing = false;
            container.classList.remove('is-scrubbing');
            try {
                if (drag.pointerId !== null && container.hasPointerCapture?.(drag.pointerId)) {
                    container.releasePointerCapture(drag.pointerId);
                }
            } catch (_) {}
            drag.pointerId = null;

            const items = this._getItems(container);
            clearPreview(items);
            if (!wasScrubbing || drag.slots.length === 0) return;

            st.suppressClickUntil = performance.now() + 260;
            const stale = (performance.now() - drag.lastTime) > 75;
            const releaseVx = (cancelled || stale) ? 0 : Math.max(-2000, Math.min(2000, drag.vx));
            const curCenter = st.x + st.w / 2;
            const projectedCenter = cancelled
                ? curCenter
                : curCenter + Math.max(-1400, Math.min(1400, releaseVx)) * 0.055;
            const finalIdx = nearestSlot(projectedCenter, drag.slots);
            const activeIdx = items.findIndex(el => el.classList.contains('active'));
            const targetBtn = drag.slots[finalIdx]?.el;

            if (!cancelled && targetBtn && finalIdx !== activeIdx) {
                st.pendingVelocity = releaseVx;
                // 暂时放行我们主动触发的合成点击，再恢复拦截残余物理 click
                const prevSuppress = st.suppressClickUntil;
                st.suppressClickUntil = 0;
                targetBtn.click();
                st.suppressClickUntil = prevSuppress;
                this.syncContainer(container, true, {
                    targetEl: targetBtn,
                    initialVelocity: releaseVx,
                    damping: 26
                });
            } else {
                this.syncContainer(container, true, {
                    initialVelocity: cancelled ? 0 : releaseVx,
                    damping: 27
                });
            }
        };

        window.addEventListener('pointermove', (e) => {
            if (!drag.active || e.pointerId !== drag.pointerId) return;
            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;

            if (!drag.isScrubbing) {
                if (Math.abs(dx) <= 7 || Math.abs(dx) <= Math.abs(dy) * 1.15) return;
                drag.isScrubbing = true;
                container.classList.add('is-scrubbing');
                this._stopSpring(st);
                if (st.thumb) st.thumb.style.willChange = 'transform, width';
                try { container.setPointerCapture?.(e.pointerId); } catch (_) {}
            }

            const now = performance.now();
            const dt = Math.max(4, now - drag.lastTime);
            const instVx = ((e.clientX - drag.lastX) / dt) * 1000;
            drag.vx = drag.vx * 0.55 + instVx * 0.45;
            drag.lastX = e.clientX;
            drag.lastTime = now;

            const localX = e.clientX - (drag.rect.left + drag.clientLeft);
            const idx = nearestSlot(localX, drag.slots);
            const targetW = drag.slots[idx].width;
            const minX = drag.slots[0].left;
            const maxX = drag.slots[drag.slots.length - 1].left;
            let rawX = localX - targetW / 2;
            if (rawX < minX) rawX = minX + (rawX - minX) * 0.2;
            else if (rawX > maxX) rawX = maxX + (rawX - maxX) * 0.2;
            rawX = Math.max(minX - 2.5, Math.min(maxX + 2.5, rawX));

            st.minX = minX;
            st.maxX = maxX;
            st.x = rawX;
            st.w = st.w ? (st.w * 0.72 + targetW * 0.28) : targetW;
            st.vx = drag.vx;
            st.initialized = true;
            this._applyThumb(st, st.x, st.w, drag.vx, !isMotionReduced());

            if (idx !== drag.previewIdx) {
                drag.previewIdx = idx;
                drag.slots.forEach((slot, i) => slot.el.classList.toggle('is-scrub-target', i === idx));
                const slotEl = drag.slots[idx]?.el;
                if (slotEl && slotEl.getAttribute('data-haptic') !== 'none') {
                    Hardware.haptic('key');
                }
            }
        }, { passive: true });

        window.addEventListener('pointerup', (e) => finishScrub(e, false), { passive: true });
        window.addEventListener('pointercancel', (e) => finishScrub(e, true), { passive: true });
    },
    _initSwitchDrag() {
        const wraps = document.querySelectorAll('.tactile-switch-wrap, .native-reminder-toggle, .native-reminder-mini-toggle');
        wraps.forEach(label => {
            const input = label.querySelector('input[type="checkbox"]');
            const track = label.querySelector('.tactile-slider, .native-switch, .native-mini-switch');
            if (!input || !track || track.dataset.dragBound === '1') return;
            track.dataset.dragBound = '1';

            let suppressClickUntil = 0;
            const drag = {
                active: false,
                isDragging: false,
                pointerId: null,
                startX: 0,
                startY: 0,
                baseX: 0,
                previewOn: false
            };

            label.addEventListener('click', (e) => {
                if (performance.now() < suppressClickUntil) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            }, true);

            track.addEventListener('pointerdown', (e) => {
                if (input.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
                drag.active = true;
                drag.isDragging = false;
                drag.pointerId = e.pointerId;
                drag.startX = e.clientX;
                drag.startY = e.clientY;
                drag.baseX = input.checked ? 20 : 0;
                drag.previewOn = input.checked;
            });

            const finishSwitchDrag = (e, cancelled) => {
                if (!drag.active || (e && drag.pointerId !== null && e.pointerId !== drag.pointerId)) return;
                drag.active = false;
                const wasDragging = drag.isDragging;
                drag.isDragging = false;
                try {
                    if (drag.pointerId !== null && track.hasPointerCapture?.(drag.pointerId)) {
                        track.releasePointerCapture(drag.pointerId);
                    }
                } catch (_) {}
                drag.pointerId = null;

                track.classList.remove('is-dragging', 'is-drag-on', 'is-drag-off');
                track.style.removeProperty('--drag-x');
                if (!wasDragging) return;

                suppressClickUntil = performance.now() + 260;
                if (!cancelled && drag.previewOn !== input.checked) {
                    input.checked = drag.previewOn;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            };

            window.addEventListener('pointermove', (e) => {
                if (!drag.active || e.pointerId !== drag.pointerId) return;
                const dx = e.clientX - drag.startX;
                const dy = e.clientY - drag.startY;
                if (!drag.isDragging) {
                    if (Math.abs(dx) <= 6 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
                    drag.isDragging = true;
                    track.classList.add('is-dragging');
                    try { track.setPointerCapture?.(e.pointerId); } catch (_) {}
                }

                // 拖动时拇指宽 23px，可滑区间 [0, 17]（23+17=40），超出带轻量橡皮筋阻力
                const maxThumbX = 17;
                let raw = (drag.baseX ? maxThumbX : 0) + dx;
                if (raw < 0) raw = raw * 0.22;
                else if (raw > maxThumbX) raw = maxThumbX + (raw - maxThumbX) * 0.22;
                raw = Math.max(-2, Math.min(maxThumbX + 2, raw));

                track.style.setProperty('--drag-x', `${raw.toFixed(2)}px`);
                const nowOn = raw >= maxThumbX / 2;
                track.classList.toggle('is-drag-on', nowOn);
                track.classList.toggle('is-drag-off', !nowOn);

                if (nowOn !== drag.previewOn) {
                    drag.previewOn = nowOn;
                    if (label.getAttribute('data-haptic') !== 'none' && input.getAttribute('data-haptic') !== 'none') {
                        Hardware.haptic('key');
                    }
                }
            }, { passive: true });

            window.addEventListener('pointerup', (e) => finishSwitchDrag(e, false), { passive: true });
            window.addEventListener('pointercancel', (e) => finishSwitchDrag(e, true), { passive: true });
        });
    },
    init() {
        if (this._initialized) return;
        this._initialized = true;
        if (typeof ResizeObserver === 'function') {
            this._resizeObserver = new ResizeObserver(entries => {
                entries.forEach(entry => {
                    if (entry.contentRect.width > 0) {
                        this.syncContainer(entry.target, false);
                    }
                });
            });
        }
        document.querySelectorAll('.header-lang-switch, .segmented-control').forEach(container => {
            this._ensureState(container);
            this.syncContainer(container, false);
        });
        this._initSwitchDrag();
        window.addEventListener('resize', () => this.syncAll(false), { passive: true });
    }
};

/* Claude-Inspired Editorial Workspace: Collapsible Rail, Artifacts Split Inspector & Cmd+K Palette */
const EditorialWorkspace = {
    _initialized: false,
    _cmdItems: [],
    _cmdActiveIdx: 0,
    _cmdOpen: false,
    _railResizeTimer: null,

    isDesktopSplitEligible() {
        if (typeof window === 'undefined') return false;
        if (!document.getElementById('tab-wordbank')?.classList.contains('active')) return false;
        const isDesktop = window.innerWidth >= 1100 && window.innerHeight >= 561;
        const isLandscape = window.innerWidth > window.innerHeight && window.innerWidth >= 680;
        return isDesktop || isLandscape;
    },

    applyDetailSplitState(idx) {
        const overlay = document.getElementById('detail-overlay');
        if (!overlay) return false;
        const useSplit = this.isDesktopSplitEligible();
        overlay.classList.toggle('is-split-pane', useSplit);
        document.body.classList.toggle('detail-split-open', useSplit);
        this.highlightInspectedCard(useSplit ? idx : -1);
        if (useSplit) {
            clearTimeout(this._railResizeTimer);
            this._railResizeTimer = setTimeout(() => {
                window.dispatchEvent(new Event('resize'));
            }, 270);
        }
        return useSplit;
    },

    clearDetailSplit() {
        const overlay = document.getElementById('detail-overlay');
        if (overlay) overlay.classList.remove('is-split-pane');
        const wasOpen = document.body?.classList?.contains('detail-split-open');
        document.body?.classList?.remove('detail-split-open');
        this.highlightInspectedCard(-1);
        if (wasOpen) {
            clearTimeout(this._railResizeTimer);
            this._railResizeTimer = setTimeout(() => {
                window.dispatchEvent(new Event('resize'));
            }, 270);
        }
    },

    highlightInspectedCard(idx) {
        document.querySelectorAll('#wb-grid .wb-card.is-inspecting').forEach(el => {
            el.classList.remove('is-inspecting');
        });
        if (typeof idx === 'number' && idx >= 0) {
            const card = document.querySelector(`#wb-grid .wb-card[data-idx="${idx}"]`);
            if (card) card.classList.add('is-inspecting');
        }
    },

    syncRailCollapseUI() {
        const collapsed = Boolean(document.body?.classList?.contains('rail-collapsed'));
        const btn = document.getElementById('rail-collapse-btn');
        if (btn) {
            btn.setAttribute('aria-expanded', String(!collapsed));
            btn.setAttribute('title', collapsed ? '展开侧边栏' : '折叠侧边栏');
            btn.setAttribute('aria-label', collapsed ? '展开侧边栏' : '折叠侧边栏');
        }
    },

    toggleRailCollapse() {
        if (!document.body) return;
        const nextCollapsed = !document.body.classList.contains('rail-collapsed');
        document.body.classList.toggle('rail-collapsed', nextCollapsed);
        try { localStorage.setItem('railCollapsed', nextCollapsed ? 'true' : 'false'); } catch (_) {}
        this.syncRailCollapseUI();
        Hardware.haptic('key');
        Nav.syncRibbon(false);
        clearTimeout(this._railResizeTimer);
        this._railResizeTimer = setTimeout(() => {
            Nav.syncRibbon(false);
            window.dispatchEvent(new Event('resize'));
        }, 270);
    },

    _buildCommands() {
        const isDark = document.body?.getAttribute('data-theme') === 'dark';
        const curLang = Model.getCurrentLang ? Model.getCurrentLang() : (Model.state?.currentLangMode || 'ja');
        const dueCount = Model.getDueFsrsCards ? Model.getDueFsrsCards(new Date(), curLang).length : 0;
        const railCollapsed = Boolean(document.body?.classList?.contains('rail-collapsed'));
        const actions = [];

        if (dueCount > 0) {
            actions.push({
                id: 'cmd-fsrs',
                group: '学习与复习',
                icon: 'local_fire_department',
                title: `开始到期复习（${dueCount} 项）`,
                sub: 'FSRS 间隔重复记忆调度',
                keywords: 'review fsrs 复习 到期',
                run: () => document.getElementById('btn-start-fsrs-review')?.click()
            });
        }

        actions.push(
            {
                id: 'cmd-browse',
                group: '学习与复习',
                icon: 'explore',
                title: '自由浏览',
                sub: '翻卡听音，快速熟悉词形与读音',
                kbd: 'A',
                keywords: 'browse 浏览 翻卡 a',
                run: () => {
                    document.querySelector('.nav-item[data-target="tab-home"]')?.click();
                    document.getElementById('btn-start-pendulum')?.click();
                }
            },
            {
                id: 'cmd-dual',
                group: '学习与复习',
                icon: 'sync_alt',
                title: '往复检验',
                sub: '交替练习读音拼写与词义辨认',
                kbd: 'B',
                keywords: 'dual 往复 检验 拼写 b',
                run: () => {
                    document.querySelector('.nav-item[data-target="tab-home"]')?.click();
                    document.getElementById('btn-start-dual-track')?.click();
                }
            },
            {
                id: 'cmd-rote',
                group: '学习与复习',
                icon: 'menu_book',
                title: '循环强记',
                sub: '反复巩固当前词组，错词自动加练',
                kbd: 'C',
                keywords: 'rote 循环 强记 c',
                run: () => {
                    document.querySelector('.nav-item[data-target="tab-home"]')?.click();
                    document.getElementById('btn-start-rote-learning')?.click();
                }
            },
            {
                id: 'cmd-test',
                group: '学习与复习',
                icon: 'workspace_premium',
                title: '三轮通关',
                sub: '三轮递进测验，点亮三杠掌握标记',
                kbd: 'D',
                keywords: 'test 三轮 通关 测验 d',
                run: () => {
                    document.querySelector('.nav-item[data-target="tab-home"]')?.click();
                    document.getElementById('btn-start-memory-test')?.click();
                }
            },
            {
                id: 'cmd-filter',
                group: '学习与复习',
                icon: 'content_cut',
                title: '筛选检验',
                sub: '按薄弱词或新词优先查漏补缺',
                kbd: 'E',
                keywords: 'filter 筛选 检验 错题 e',
                run: () => {
                    document.querySelector('.nav-item[data-target="tab-home"]')?.click();
                    document.getElementById('btn-start-filter-test')?.click();
                }
            },
            {
                id: 'cmd-lang',
                group: '快捷操作',
                icon: 'translate',
                title: curLang === 'ja' ? '切换到英语词书（CET-4 / CET-6 / 专升本）' : '切换到日语词书（JLPT N5–N1）',
                sub: '双语进度、收藏与复习曲线独立隔离',
                keywords: 'lang language 英语 日语 切换 词书 en ja',
                run: () => {
                    const target = curLang === 'ja' ? 'en' : 'ja';
                    const trigger = document.querySelector(`.lang-pill-btn[data-lang="${target}"]`)
                        || document.querySelector(`.book-card[data-lang="${target}"]`);
                    trigger?.click();
                }
            },
            {
                id: 'cmd-theme',
                group: '快捷操作',
                icon: isDark ? 'light_mode' : 'dark_mode',
                title: isDark ? '切换为浅色模式' : '切换为深色模式',
                sub: '切换日间与夜间界面配色',
                keywords: 'theme dark light 夜间 日间 深色 浅色 外观',
                run: () => document.querySelector('.theme-toggle-btn')?.click()
            },
            {
                id: 'cmd-palette-washi',
                group: '快捷操作',
                icon: 'spa',
                title: '配色：和纸朱印（默认）',
                sub: '暖宣纸底色 · 靛蓝 / 松绿 · 朱砂印',
                keywords: 'palette washi 和纸 朱印 配色 主题',
                run: () => View.applyColorPalette?.('washi', { persist: true, toast: true })
            },
            {
                id: 'cmd-palette-terracotta',
                group: '快捷操作',
                icon: 'spa',
                title: '配色：陶土日轮',
                sub: '羊皮纸底色 · 赤陶橘 · 普鲁士蓝',
                keywords: 'palette terracotta 陶土 赤陶 配色 主题 claude',
                run: () => View.applyColorPalette?.('terracotta', { persist: true, toast: true })
            },
            {
                id: 'cmd-palette-swiss',
                group: '快捷操作',
                icon: 'spa',
                title: '配色：瑞士印刷',
                sub: '石膏灰纸 · 墨黑印刷 · 信号红',
                keywords: 'palette swiss 瑞士 极简 配色 主题',
                run: () => View.applyColorPalette?.('swiss', { persist: true, toast: true })
            },
            {
                id: 'cmd-nav-wordbank',
                group: '页面导航',
                icon: 'grid_view',
                title: '前往我的词库',
                sub: '浏览、筛选与管理全部词条',
                keywords: 'wordbank 词库 词汇 列表',
                run: () => document.querySelector('.nav-item[data-target="tab-wordbank"]')?.click()
            },
            {
                id: 'cmd-nav-settings',
                group: '页面导航',
                icon: 'settings',
                title: '前往学习偏好设置',
                sub: '外观配色、朗读语速、触感与备份',
                keywords: 'settings 设置 偏好 触感 语速 备份',
                run: () => document.querySelector('.nav-item[data-target="tab-settings"]')?.click()
            }
        );

        if (window.innerWidth >= 1000 && window.innerHeight >= 561) {
            actions.push({
                id: 'cmd-rail',
                group: '快捷操作',
                icon: railCollapsed ? 'chevron_right' : 'chevron_left',
                title: railCollapsed ? '展开左侧导航栏' : '折叠左侧导航栏',
                sub: '释放更宽阔的词库与学习阅读区',
                keywords: 'sidebar rail 侧栏 侧边栏 折叠 展开',
                run: () => this.toggleRailCollapse()
            });
        }
        return actions;
    },

    _searchWords(query) {
        const q = query.trim().toLowerCase();
        if (!q || !Array.isArray(Model.db)) return [];
        const curLang = Model.getCurrentLang ? Model.getCurrentLang() : (Model.state?.currentLangMode || 'ja');
        const exact = [];
        const prefix = [];
        const partial = [];
        let curLangExactCount = 0;
        for (let idx = 0; idx < Model.db.length; idx++) {
            const w = Model.db[idx];
            if (!w || w.isDeleted) continue;
            const wLang = w.lang || 'ja';
            const priority = wLang === curLang ? 0 : 1;
            const word = String(w.word || '').toLowerCase();
            const kana = String(w.kana || w.phonetic || '').toLowerCase();
            const mean = String(w.meaning || '').toLowerCase();
            if (word === q || kana === q) {
                exact.push({ w, idx, priority });
                if (priority === 0) curLangExactCount++;
                if (curLangExactCount >= 8) break;
            } else if (word.startsWith(q) || kana.startsWith(q)) {
                prefix.push({ w, idx, priority });
            } else if (word.includes(q) || kana.includes(q) || mean.includes(q)) {
                partial.push({ w, idx, priority });
            }
        }
        const merged = [
            ...exact.sort((a, b) => a.priority - b.priority),
            ...prefix.sort((a, b) => a.priority - b.priority),
            ...partial.sort((a, b) => a.priority - b.priority)
        ].slice(0, 8);

        return merged.map(({ w, idx }) => {
            const visuals = View.getCardVisuals(w.type, w.lang || 'ja');
            const reading = (w.lang === 'en' ? w.phonetic : w.kana) || '';
            const meaning = String(w.meaning || '').replace(/\s+/g, ' ').trim();
            const wordId = Model.getWordId(w);
            return {
                id: `word-${idx}`,
                group: '词条直达',
                posStrip: visuals.strip,
                title: `${w.word}${reading ? `  ${reading}` : ''}`,
                sub: `${w.type ? `[${w.type}] ` : ''}${meaning}`,
                kbd: (w.lang || 'ja') === 'en' ? 'EN' : '日',
                run: async () => {
                    const targetLang = w.lang || 'ja';
                    if (targetLang !== Model.state.currentLangMode) {
                        const trigger = document.querySelector(`.lang-pill-btn[data-lang="${targetLang}"]`);
                        if (typeof Controller.switchLanguage === 'function') {
                            await Controller.switchLanguage(targetLang, trigger);
                        } else {
                            trigger?.click();
                        }
                    }
                    document.querySelector('.nav-item[data-target="tab-wordbank"]')?.click();
                    const resolvedIdx = Model.db.findIndex(entry => Model.getWordId(entry) === wordId);
                    if (resolvedIdx >= 0) {
                        Controller.openDetailModal(resolvedIdx);
                    }
                }
            };
        });
    },

    renderCommandPalette(query = '') {
        const listEl = document.getElementById('cmd-palette-list');
        if (!listEl) return;
        const q = String(query || '').trim().toLowerCase();
        const allCommands = this._buildCommands();
        let items = [];

        if (!q) {
            items = allCommands;
        } else {
            const wordHits = this._searchWords(q);
            const cmdHits = allCommands.filter(cmd =>
                cmd.title.toLowerCase().includes(q)
                || cmd.sub.toLowerCase().includes(q)
                || cmd.keywords.toLowerCase().includes(q)
            );
            items = [...wordHits, ...cmdHits];
        }

        this._cmdItems = items;
        this._cmdActiveIdx = 0;

        if (items.length === 0) {
            listEl.innerHTML = '<div class="cmd-palette-empty">未找到匹配的词条或命令</div>';
            return;
        }

        let html = '';
        let lastGroup = '';
        items.forEach((item, idx) => {
            if (item.group !== lastGroup) {
                lastGroup = item.group;
                html += `<div class="cmd-palette-section-label">${escapeHTML(lastGroup)}</div>`;
            }
            const iconHTML = item.posStrip
                ? `<span class="cmd-palette-item-icon"><span class="cmd-palette-pos-dot" style="background: ${item.posStrip};"></span></span>`
                : `<span class="cmd-palette-item-icon"><span class="material-symbols-rounded" aria-hidden="true">${escapeHTML(item.icon)}</span></span>`;
            const kbdHTML = item.kbd ? `<kbd class="cmd-palette-item-kbd">${escapeHTML(item.kbd)}</kbd>` : '';
            html += `
                <button type="button" class="cmd-palette-item${idx === 0 ? ' is-active' : ''}" role="option" aria-selected="${idx === 0}" data-cmd-idx="${idx}">
                    ${iconHTML}
                    <span class="cmd-palette-item-body">
                        <span class="cmd-palette-item-title">${escapeHTML(item.title)}</span>
                        <span class="cmd-palette-item-sub">${escapeHTML(item.sub)}</span>
                    </span>
                    ${kbdHTML}
                </button>`;
        });
        listEl.innerHTML = html;
    },

    _setCmdActive(nextIdx) {
        if (this._cmdItems.length === 0) return;
        const len = this._cmdItems.length;
        this._cmdActiveIdx = ((nextIdx % len) + len) % len;
        const listEl = document.getElementById('cmd-palette-list');
        if (!listEl) return;
        const buttons = listEl.querySelectorAll('.cmd-palette-item');
        buttons.forEach((btn, i) => {
            const active = i === this._cmdActiveIdx;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', String(active));
            if (active && typeof btn.scrollIntoView === 'function') {
                btn.scrollIntoView({ block: 'nearest' });
            }
        });
    },

    openCommandPalette() {
        const overlay = document.getElementById('cmd-palette-overlay');
        const input = document.getElementById('cmd-palette-input');
        if (!overlay || !input) return;
        this._cmdOpen = true;
        input.value = '';
        this.renderCommandPalette('');
        window.toggleModal('cmd-palette-overlay', true);
        Hardware.haptic('sheetOpen');
        requestAnimationFrame(() => input.focus());
    },

    closeCommandPalette() {
        if (!this._cmdOpen) return;
        this._cmdOpen = false;
        window.toggleModal('cmd-palette-overlay', false);
    },

    executeCmdIndex(idx) {
        const item = this._cmdItems[idx];
        if (!item) return;
        Hardware.haptic('navigation');
        this.closeCommandPalette();
        item.run();
    },

    init() {
        if (this._initialized) return;
        this._initialized = true;
        this.syncRailCollapseUI();

        document.getElementById('rail-collapse-btn')?.addEventListener('click', () => {
            this.toggleRailCollapse();
        });

        document.getElementById('rail-cmd-trigger')?.addEventListener('click', () => {
            this.openCommandPalette();
        });

        document.getElementById('header-cmd-btn')?.addEventListener('click', () => {
            this.openCommandPalette();
        });

        const overlay = document.getElementById('cmd-palette-overlay');
        const input = document.getElementById('cmd-palette-input');
        const list = document.getElementById('cmd-palette-list');

        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) this.closeCommandPalette();
            });
        }
        if (input) {
            input.addEventListener('input', () => {
                this.renderCommandPalette(input.value);
            });
            input.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    this._setCmdActive(this._cmdActiveIdx + 1);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    this._setCmdActive(this._cmdActiveIdx - 1);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    this.executeCmdIndex(this._cmdActiveIdx);
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    this.closeCommandPalette();
                }
            });
        }
        if (list) {
            list.addEventListener('click', (e) => {
                const btn = e.target.closest('.cmd-palette-item[data-cmd-idx]');
                if (!btn) return;
                this.executeCmdIndex(Number(btn.dataset.cmdIdx));
            });
            list.addEventListener('pointermove', (e) => {
                if (e.pointerType !== 'mouse') return;
                const btn = e.target.closest('.cmd-palette-item[data-cmd-idx]');
                if (!btn) return;
                const idx = Number(btn.dataset.cmdIdx);
                if (idx !== this._cmdActiveIdx) this._setCmdActive(idx);
            });
        }

        // Global Cmd/Ctrl + K shortcut
        window.addEventListener('keydown', (e) => {
            if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (this._cmdOpen) this.closeCommandPalette();
                else this.openCommandPalette();
            }
        });

        // Leaving wordbank tab cleanly closes right-hand split inspector
        ZhongriHooks.on('nav:switch', ({ targetId }) => {
            if (targetId !== 'tab-wordbank' && document.body?.classList?.contains('detail-split-open')) {
                window.toggleModal('detail-overlay', false);
            }
        });

        // Responsive sync: seamlessly toggle right split inspector on resize or orientation change
        window.addEventListener('resize', () => {
            const detailOverlay = document.getElementById('detail-overlay');
            if (!detailOverlay?.classList.contains('active')) return;
            const eligible = this.isDesktopSplitEligible();
            const isSplit = detailOverlay.classList.contains('is-split-pane');
            if (!eligible && isSplit) {
                this.clearDetailSplit();
                syncModalAccessibility(detailOverlay, true);
                document.body.classList.add('modal-open');
            } else if (eligible && !isSplit) {
                this.applyDetailSplitState(Model.state.activeDetailIdx);
                syncModalAccessibility(detailOverlay, true);
                const hasBlockingModal = Array.from(document.querySelectorAll('.modal-overlay.active'))
                    .some(node => !node.classList.contains('is-split-pane'));
                document.body.classList.toggle('modal-open', hasBlockingModal);
            }
        }, { passive: true });

        document.querySelectorAll('.import-format-code').forEach(el => {
            HorizontalScrollAdapter.attach(el);
        });
    }
};

/* Horizontal Scrollbar Ergonomics: Dynamic Edge Fades, Wheel-to-Horizontal & Mouse Drag-to-Pan */
const HorizontalScrollAdapter = {
    _ro: null,
    _globalBound: false,
    _activeDrag: null,
    _ensureObserver() {
        if (!this._ro && typeof ResizeObserver === 'function') {
            this._ro = new ResizeObserver(entries => {
                entries.forEach(entry => this.updateFade(entry.target));
            });
        }
        return this._ro;
    },
    _ensureGlobalListeners() {
        if (this._globalBound || typeof window === 'undefined') return;
        this._globalBound = true;
        const endDrag = (e) => {
            const drag = this._activeDrag;
            if (!drag || (e && drag.pointerId !== null && e.pointerId !== drag.pointerId)) return;
            this._activeDrag = null;
            const { el, wasDragging, pointerId } = { el: drag.el, wasDragging: drag.dragging, pointerId: drag.pointerId };
            el.classList.remove('is-grabbing');
            try {
                if (pointerId !== null && el.hasPointerCapture?.(pointerId)) {
                    el.releasePointerCapture(pointerId);
                }
            } catch (_) {}
            if (wasDragging) {
                el._hScrollSuppressClickUntil = performance.now() + 240;
            }
        };
        window.addEventListener('pointermove', (e) => {
            const drag = this._activeDrag;
            if (!drag || e.pointerId !== drag.pointerId) return;
            const dx = e.clientX - drag.startX;
            if (!drag.dragging) {
                if (Math.abs(dx) <= 6) return;
                drag.dragging = true;
                drag.el.classList.add('is-grabbing');
                try { drag.el.setPointerCapture?.(e.pointerId); } catch (_) {}
            }
            drag.el.scrollLeft = drag.startScroll - dx;
            this.updateFade(drag.el);
        }, { passive: true });
        window.addEventListener('pointerup', endDrag, { passive: true });
        window.addEventListener('pointercancel', endDrag, { passive: true });
    },
    unobserveIn(root) {
        if (!this._ro || !root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('[data-h-scroll-bound="1"]').forEach(el => {
            this._ro.unobserve(el);
            if (this._activeDrag?.el === el) {
                this._activeDrag = null;
            }
        });
    },
    updateFade(el) {
        if (!el || !el.classList) return;
        const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
        const hasOverflow = maxScroll > 4;
        el.classList.toggle('has-h-overflow', hasOverflow);
        const fadeLeft = hasOverflow && el.scrollLeft > 4;
        const fadeRight = hasOverflow && el.scrollLeft < maxScroll - 4;
        el.classList.toggle('h-scroll-fade-both', fadeLeft && fadeRight);
        el.classList.toggle('h-scroll-fade-left', fadeLeft && !fadeRight);
        el.classList.toggle('h-scroll-fade-right', !fadeLeft && fadeRight);
    },
    refresh(el) {
        if (!el) return;
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => this.updateFade(el));
        } else {
            this.updateFade(el);
        }
    },
    refreshIn(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return;
        root.querySelectorAll('.group-range-tabs, .group-range-chunks, .import-format-code').forEach(el => {
            this.refresh(el);
        });
    },
    attach(el) {
        if (!el || el.dataset?.hScrollBound === '1') {
            this.refresh(el);
            return;
        }
        if (el.dataset) el.dataset.hScrollBound = '1';

        const ro = this._ensureObserver();
        if (ro) ro.observe(el);
        this._ensureGlobalListeners();

        el.addEventListener('scroll', () => this.updateFade(el), { passive: true });

        // 桌面鼠标滚轮：直接上下滚动滚轮即可顺滑横向滚动（无需按住 Shift）
        el.addEventListener('wheel', (e) => {
            if (el.scrollWidth <= el.clientWidth + 2) return;
            if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
            const prev = el.scrollLeft;
            el.scrollLeft += e.deltaY;
            if (el.scrollLeft !== prev) {
                e.preventDefault();
                this.updateFade(el);
            }
        }, { passive: false });

        // 桌面鼠标拖拽平移（超过 6px 触发抓手拖动，短按点击不受影响）
        el.addEventListener('click', (e) => {
            if (performance.now() < (el._hScrollSuppressClickUntil || 0)) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);

        el.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            if (el.scrollWidth <= el.clientWidth + 2) return;
            this._activeDrag = {
                el,
                dragging: false,
                pointerId: e.pointerId,
                startX: e.clientX,
                startScroll: el.scrollLeft
            };
        });

        this.refresh(el);
    }
};

const BottomSheet = {
    init() {
        document.querySelectorAll('select:not(.no-bs)').forEach(sel => {
            let facade = document.createElement('div');
            facade.className = 'bs-facade';
            facade.setAttribute('tabindex', '0');
            facade.setAttribute('role', 'button');
            facade.setAttribute('aria-haspopup', 'listbox');
            const explicitLabel = sel.getAttribute('aria-label')
                || (sel.id ? document.querySelector(`label[for="${sel.id}"]`)?.textContent?.trim() : '');
            if (explicitLabel) {
                facade.setAttribute('aria-label', explicitLabel);
            }

            if (sel.style.marginBottom) {
                facade.style.marginBottom = sel.style.marginBottom;
            }

            if (sel.style.flex) {
                facade.style.flex = sel.style.flex;
            }

            if (sel.style.width) {
                facade.style.width = sel.style.width;
            }

            if (sel.style.marginTop) {
                facade.style.marginTop = sel.style.marginTop;
            }

            let textSpan = document.createElement('span');
            textSpan.className = 'bs-facade-text';
            textSpan.innerText =
                sel.options[sel.selectedIndex]?.text || '';

            let arrowSpan = document.createElement('span');
            arrowSpan.className = 'material-symbols-rounded';
            arrowSpan.setAttribute('aria-hidden', 'true');
            arrowSpan.innerText = 'keyboard_arrow_down';
            arrowSpan.style.opacity = '0.5';

            facade.appendChild(textSpan);
            facade.appendChild(arrowSpan);

            sel.style.display = 'none';
            sel.parentNode.insertBefore(facade, sel.nextSibling);

            const openSheet = () => {
                Hardware.haptic('sheetOpen');
                this.open(sel, textSpan);
            };

            facade.addEventListener('click', openSheet);
            facade.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openSheet();
                }
            });

            sel.addEventListener('facade-update', () => {
                textSpan.innerText =
                    sel.options[sel.selectedIndex]?.text || '';
            });
        });

        /*
         * 为所有底部抽屉安装右上角收起按钮，
         * 同时保留原有的拖动关闭能力。
         */
        this.installCollapseButtons();
        this.initDragSupport();
    },

    installCollapseButtons() {
        document
            .querySelectorAll('.modal-overlay .bottom-sheet')
            .forEach(sheet => {
                const alreadyInstalled =
                    Array.from(sheet.children).some(child => {
                        return child.classList?.contains(
                            'sheet-collapse-btn'
                        );
                    });

                if (alreadyInstalled) {
                    return;
                }

                const overlay =
                    sheet.closest('.modal-overlay');

                if (!overlay?.id || sheet.querySelector('[data-sheet-close]')) {
                    return;
                }

                const button =
                    document.createElement('button');

                button.type = 'button';
                button.className = 'sheet-collapse-btn';
                button.title = '关闭';
                button.setAttribute('aria-label', '关闭');
                button.innerHTML = `
                    <span class="material-symbols-rounded">
                        close
                    </span>
                `;

                button.addEventListener('click', event => {
                    event.stopPropagation();
                    Hardware.haptic('sheetClose');
                    window.toggleModal(overlay.id, false);
                });

                sheet.insertBefore(button, sheet.firstChild);
            });
    },

    initDragSupport() {
        document
            .querySelectorAll('.modal-overlay .bottom-sheet')
            .forEach(sheet => {
                /*
                 * 防止初始化函数重复执行时，
                 * 同一个抽屉被绑定多次事件。
                 */
                if (sheet.dataset.dragReady === 'true') {
                    return;
                }

                const overlay =
                    sheet.closest('.modal-overlay');

                /*
                 * 只寻找抽屉最外层的横条，
                 * 避免误选内容区内的同名元素。
                 */
                const handle =
                    Array.from(sheet.children).find(child => {
                        return child.classList.contains('bs-handle');
                    });

                if (!overlay || !handle) {
                    return;
                }

                sheet.dataset.dragReady = 'true';

                /*
                 * 横条同时支持键盘操作。
                 */
                handle.setAttribute('role', 'button');
                handle.setAttribute('tabindex', '0');
                handle.setAttribute(
                    'aria-label',
                    '向下拖动关闭抽屉'
                );

                let dragging = false;
                let pointerId = null;
                let startY = 0;
                let currentY = 0;
                let startTime = 0;
                let finishTimer = null;

                const clearMotionState = () => {
                    if (finishTimer) {
                        window.clearTimeout(finishTimer);
                        finishTimer = null;
                    }

                    dragging = false;
                    pointerId = null;
                    currentY = 0;

                    sheet.classList.remove(
                        'is-dragging',
                        'is-settling',
                        'is-dismissing'
                    );

                    handle.classList.remove('is-dragging');
                    overlay.classList.remove('sheet-dismissing');

                    sheet.style.transform = '';
                    overlay.style.opacity = '';
                };

                /*
                 * 没有达到关闭距离时，
                 * 让抽屉与遮罩同步弹回原位。
                 */
                const springBack = () => {
                    sheet.classList.remove(
                        'is-dragging',
                        'is-dismissing'
                    );

                    handle.classList.remove('is-dragging');
                    overlay.classList.remove(
                        'sheet-dismissing'
                    );

                    sheet.classList.add('is-settling');
                    sheet.style.transform = 'translate3d(0, 0, 0)';
                    overlay.style.opacity = '';

                    finishTimer = window.setTimeout(() => {
                        sheet.classList.remove('is-settling');
                        sheet.style.transform = '';
                        finishTimer = null;
                    }, 260);
                };

                /*
                 * 完整执行抽屉退出动画（使用 --ease-sheet，避免 ease-in 粘滞），
                 * 然后调用现有的弹窗关闭方法。
                 */
                const dismissSheet = () => {
                    sheet.classList.remove(
                        'is-dragging',
                        'is-settling'
                    );

                    handle.classList.remove('is-dragging');

                    sheet.classList.add('is-dismissing');
                    overlay.classList.add(
                        'sheet-dismissing'
                    );

                    const dismissDistance = Math.max(
                        window.innerHeight,
                        sheet.offsetHeight + 120
                    );

                    sheet.style.transform = `translate3d(0, ${dismissDistance}px, 0)`;
                    overlay.style.opacity = '0';

                    Hardware.haptic('sheetClose');

                    finishTimer = window.setTimeout(() => {
                        window.toggleModal(
                            overlay.id,
                            false
                        );

                        finishTimer =
                            window.setTimeout(() => {
                                clearMotionState();
                            }, 380);
                    }, 220);
                };

                const endDrag = event => {
                    if (
                        !dragging ||
                        event.pointerId !== pointerId
                    ) {
                        return;
                    }

                    const elapsed = Math.max(
                        performance.now() - startTime,
                        1
                    );

                    const totalDistance = Math.max(
                        0,
                        event.clientY - startY
                    );

                    const velocity =
                        totalDistance / elapsed;

                    /*
                     * 抽屉越高，关闭阈值会适当增加，
                     * 但不会超过 160 像素。
                     */
                    const closeThreshold = Math.min(
                        160,
                        Math.max(
                            90,
                            sheet.offsetHeight * 0.22
                        )
                    );

                    dragging = false;

                    try {
                        handle.releasePointerCapture(
                            pointerId
                        );
                    } catch (error) {}

                    pointerId = null;

                    /*
                     * 满足任一条件即可关闭：
                     * 1. 下拉距离足够；
                     * 2. 下拉距离超过 24 像素且甩出速度 > 0.35 px/ms。
                     */
                    const shouldClose =
                        currentY > closeThreshold ||
                        (
                            currentY > 24 &&
                            velocity > 0.35
                        );

                    if (shouldClose) {
                        dismissSheet();
                    } else {
                        springBack();
                    }
                };

                handle.addEventListener(
                    'pointerdown',
                    event => {
                        if (
                            !overlay.classList.contains(
                                'active'
                            )
                        ) {
                            return;
                        }

                        if (
                            event.pointerType === 'mouse' &&
                            event.button !== 0
                        ) {
                            return;
                        }

                        if (
                            overlay.classList.contains(
                                'sheet-dismissing'
                            )
                        ) {
                            return;
                        }

                        if (dragging) {
                            return;
                        }

                        event.preventDefault();

                        if (finishTimer) {
                            window.clearTimeout(
                                finishTimer
                            );

                            finishTimer = null;
                        }

                        dragging = true;
                        pointerId = event.pointerId;
                        startY = event.clientY;
                        currentY = 0;
                        startTime = performance.now();

                        sheet.classList.remove(
                            'is-settling',
                            'is-dismissing'
                        );

                        overlay.classList.remove(
                            'sheet-dismissing'
                        );

                        sheet.classList.add(
                            'is-dragging'
                        );

                        handle.classList.add(
                            'is-dragging'
                        );

                        sheet.style.transform = 'translate3d(0, 0, 0)';

                        try {
                            handle.setPointerCapture(
                                pointerId
                            );
                        } catch (error) {}
                    }
                );

                handle.addEventListener(
                    'pointermove',
                    event => {
                        if (
                            !dragging ||
                            event.pointerId !== pointerId
                        ) {
                            return;
                        }

                        event.preventDefault();

                        const rawDistance =
                            event.clientY - startY;

                        /*
                         * 向下时 1:1 跟手；向上越界时呈递增阻尼（rubber-band），
                         * 最多平滑上移 22 像素。
                         */
                        currentY = rawDistance < 0
                            ? -22 * (1 - Math.exp(rawDistance / 90))
                            : rawDistance;

                        sheet.style.transform = `translate3d(0, ${currentY}px, 0)`;

                        const sheetSpan = Math.max(
                            sheet.offsetHeight || 320,
                            240
                        );
                        const dragRatio = currentY > 0
                            ? Math.min(currentY / sheetSpan, 1)
                            : 0;
                        overlay.style.opacity = String(
                            Math.max(0.25, 1 - dragRatio * 0.65)
                        );
                    }
                );

                handle.addEventListener(
                    'pointerup',
                    endDrag
                );

                handle.addEventListener(
                    'pointercancel',
                    event => {
                        if (
                            !dragging ||
                            event.pointerId !== pointerId
                        ) {
                            return;
                        }

                        dragging = false;
                        pointerId = null;

                        springBack();
                    }
                );

                /*
                 * 为键盘和辅助设备提供关闭方式。
                 */
                handle.addEventListener(
                    'keydown',
                    event => {
                        if (
                            !overlay.classList.contains(
                                'active'
                            )
                        ) {
                            return;
                        }

                        if (
                            event.key === 'Enter' ||
                            event.key === ' ' ||
                            event.key === 'ArrowDown'
                        ) {
                            event.preventDefault();
                            dismissSheet();
                        }
                    }
                );
            });
    },

    open(selectEl, textSpan) {
        const container =
            document.getElementById('bs-options');

        const overlay =
            document.getElementById('bs-overlay');

        const isWordbankPicker =
            selectEl.id === 'wb-folder-filter';

        const isRangePicker =
            selectEl.id === 'test-range-select';

        const isDisplayModePicker = [
            'next-display-mode',
            'test-display-select'
        ].includes(selectEl.id);

        container.innerHTML = '';
        container.className = 'bs-options';

        [
            'wordbank-picker-open',
            'range-picker-open',
            'display-mode-picker-open',
            'compact-picker-open'
        ].forEach(className => {
            overlay?.classList.remove(className);
        });

        container.classList.toggle(
            'is-wordbank-picker',
            isWordbankPicker
        );

        container.classList.toggle(
            'is-range-picker',
            isRangePicker
        );

        container.classList.toggle(
            'is-display-mode-picker',
            isDisplayModePicker
        );

        overlay?.classList.toggle(
            'wordbank-picker-open',
            isWordbankPicker
        );

        overlay?.classList.toggle(
            'range-picker-open',
            isRangePicker
        );

        overlay?.classList.toggle(
            'display-mode-picker-open',
            isDisplayModePicker
        );

        const titleMap = {
            'test-range-select': '选择检验范围',
            'test-display-select': '默认显示模式',
            'next-display-mode': (
                Model.state.mode === 'rote-learning' &&
                Model.state.currentLangMode === 'en'
            )
                ? '选择强化模式'
                : '遮盖模式',
            'wb-folder-filter': '选择词库',
            'wb-level-filter': '选择考试级别',
            'wb-difficulty-filter': '选择学习难度',
            'move-dest-select': '移动至目标文件夹',
            'import-lang-select': '选择词汇语言',
            'import-folder-select': '选择目标词库',
            'import-level-select': '选择批次级别',
            'import-difficulty-select': '选择批次难度',
            'import-duplicate-mode': '选择重复词处理方式',
            'setting-word-order-mode': '选择词汇排列方式'
        };

        document.getElementById('bs-title').innerText =
            (Object.hasOwn(titleMap, selectEl.id) ? titleMap[selectEl.id] : '') || '请选择';

        const visibleOptions =
            Array.from(selectEl.options).filter(option => {
                return option.style.display !== 'none';
            });

        const longestOptionLength =
            visibleOptions.reduce((maxLength, option) => {
                return Math.max(
                    maxLength,
                    Array.from(option.text.trim()).length
                );
            }, 0);

        const saveSelection = option => {
            Hardware.vibrate(15);
            selectEl.value = option.value;

            if (selectEl.id === 'test-range-select') {
                localStorage.setItem(
                    'lastTestRange',
                    option.value
                );
            }

            if (selectEl.id === 'test-display-select') {
                localStorage.setItem(
                    'lastTestDisplay',
                    option.value
                );
            }

            if (selectEl.id === 'wb-folder-filter') {
                localStorage.setItem(
                    'lastSelectedFolder',
                    option.value
                );
            }

            selectEl.dispatchEvent(
                new Event('facade-update')
            );

            selectEl.dispatchEvent(
                new Event('change')
            );

            window.toggleModal('bs-overlay', false);
        };

        const countWordsForOption = option => {
            if (!isWordbankPicker && !isRangePicker) {
                return null;
            }

            return Model.db.filter(word => {
                if (
                    (word.lang || 'ja') !==
                    Model.state.currentLangMode
                ) {
                    return false;
                }

                return option.value === 'all'
                    ? true
                    : Model.checkFilter(
                          word,
                          option.value
                      );
            }).length;
        };

        const displayIconMap = {
            all: 'visibility',
            word: 'text_fields',
            kana: 'record_voice_over',
            meaning: 'translate',
            audio: 'headphones',
            spell: 'spellcheck'
        };

        const genericIconMap = {
            all: 'grid_view',
            ja: 'translate',
            en: 'abc',
            N5: 'looks_5',
            N4: 'looks_4',
            N3: 'looks_3',
            N2: 'looks_two',
            N1: 'looks_one',
            'CET-4': 'filter_4',
            'CET-6': 'filter_6',
            '专升本': 'school',
            '1': 'filter_1',
            '2': 'filter_2',
            '3': 'filter_3',
            '4': 'filter_4',
            '5': 'filter_5',
            skip: 'skip_next',
            overwrite: 'sync',
            update: 'sync',
            keep: 'content_copy'
        };

        const makeButton = (option, meta = {}) => {
            const button = document.createElement('div');
            const count = countWordsForOption(option);

            button.className = 'bs-option';
            button.classList.toggle('selected', option.selected);
            button.classList.toggle('is-wide', Boolean(meta.wide));
            button.classList.toggle(
                'is-featured',
                Boolean(meta.featured)
            );

            button.setAttribute('tabindex', '0');
            button.setAttribute('role', 'button');
            button.setAttribute(
                'aria-pressed',
                option.selected ? 'true' : 'false'
            );

            const iconMap = isDisplayModePicker
                ? displayIconMap
                : genericIconMap;
            const mappedIcon = Object.hasOwn(iconMap, option.value)
                ? iconMap[option.value]
                : '';
            const icon = meta.icon || mappedIcon || 'tune';

            button.innerHTML = `
                <span class="bs-option-icon material-symbols-rounded">
                    ${escapeHTML(icon)}
                </span>

                <span class="bs-option-label">
                    ${escapeHTML(meta.label || option.text)}
                </span>

                ${
                    count === null
                        ? ''
                        : `
                            <span class="bs-option-count">
                                ${count}
                            </span>
                        `
                }

                <span class="bs-option-check material-symbols-rounded">
                    check
                </span>
            `;

            button.addEventListener('click', () => {
                saveSelection(option);
            });

            button.addEventListener('keydown', event => {
                if (
                    event.key !== 'Enter' &&
                    event.key !== ' '
                ) {
                    return;
                }

                event.preventDefault();
                saveSelection(option);
            });

            return button;
        };

        const buildGroupedPicker = (
            groupDefinitions,
            resolveMeta
        ) => {
            const groups = {};

            groupDefinitions.forEach(([key, title]) => {
                const section =
                    document.createElement('section');

                const heading =
                    document.createElement('div');

                const grid =
                    document.createElement('div');

                section.className =
                    `bs-option-group bs-option-group-${key}`;

                section.hidden = true;
                heading.className = 'bs-option-group-title';
                heading.textContent = title;
                grid.className = 'bs-option-grid';

                section.appendChild(heading);
                section.appendChild(grid);
                container.appendChild(section);

                groups[key] = { section, grid };
            });

            visibleOptions.forEach(option => {
                const meta = resolveMeta(option);
                const target = groups[meta.group];

                if (!target) {
                    return;
                }

                target.section.hidden = false;
                target.grid.appendChild(
                    makeButton(option, meta)
                );
            });
        };

        if (isWordbankPicker) {
            const metaMap = {
                all: ['quick', '查看所有', 'grid_view'],
                virtual_starred: [
                    'quick',
                    '收藏词汇',
                    'star'
                ],
                virtual_wrong_all: [
                    'wrong',
                    '智能错题本',
                    'error_med',
                    true,
                    true
                ],
                virtual_wrong_spell: [
                    'wrong',
                    '拼写',
                    'spellcheck'
                ],
                virtual_wrong_listening: [
                    'wrong',
                    '听力',
                    'headphones'
                ],
                virtual_wrong_reading: [
                    'wrong',
                    '读音',
                    'record_voice_over'
                ],
                virtual_wrong_meaning: [
                    'wrong',
                    '释义',
                    'translate'
                ],
                virtual_wrong_repeated: [
                    'wrong',
                    '反复出错',
                    'priority_high'
                ],
                virtual_wrong_resolved: [
                    'wrong',
                    '已解决',
                    'task_alt',
                    true
                ],
                virtual_cleared: [
                    'progress',
                    '完全通关',
                    'workspace_premium'
                ],
                virtual_uncleared: [
                    'progress',
                    '未通关',
                    'hourglass_empty'
                ],
                virtual_know_kanji: [
                    'progress',
                    Model.state.currentLangMode === 'en'
                        ? '拼写掌握'
                        : '汉字了解',
                    'visibility'
                ],
                virtual_know_kana: [
                    'progress',
                    Model.state.currentLangMode === 'en'
                        ? '听力掌握'
                        : '读音了解',
                    Model.state.currentLangMode === 'en'
                        ? 'hearing'
                        : 'record_voice_over'
                ],
                virtual_know_meaning: [
                    'progress',
                    '释义了解',
                    'psychology_alt'
                ]
            };

            buildGroupedPicker(
                [
                    ['quick', '快捷入口'],
                    ['wrong', '错题本'],
                    ['progress', '学习状态'],
                    ['folders', '我的词库']
                ],
                option => {
                    const fixed = Object.hasOwn(metaMap, option.value)
                        ? metaMap[option.value]
                        : null;

                    if (fixed) {
                        return {
                            group: fixed[0],
                            label: fixed[1],
                            icon: fixed[2],
                            wide: Boolean(fixed[3]),
                            featured: Boolean(fixed[4])
                        };
                    }

                    const label = option.text.trim();

                    return {
                        group: 'folders',
                        label,
                        icon: option.value === 'default'
                            ? 'library_books'
                            : 'folder',
                        wide: Array.from(label).length >= 9
                    };
                }
            );
        } else if (isRangePicker) {
            buildGroupedPicker(
                [
                    ['folders', '词库'],
                    ['quick', '快捷范围'],
                    ['weak', '专项攻坚'],
                    ['review', '复习巩固']
                ],
                option => {
                    const value = option.value;
                    const label = option.text
                        .replace(/^专项攻坚[:：]\s*/, '')
                        .replace(/^复习巩固[:：]\s*/, '')
                        .trim();

                    if (value.startsWith('virtual_miss_')) {
                        const icon = value.endsWith('kanji')
                            ? 'spellcheck'
                            : value.endsWith('kana')
                                ? 'headphones'
                                : 'translate';

                        return {
                            group: 'weak',
                            label,
                            icon
                        };
                    }

                    if (value.startsWith('virtual_know_')) {
                        const icon = value.endsWith('kanji')
                            ? 'verified'
                            : value.endsWith('kana')
                                ? 'hearing_disabled'
                                : 'psychology_alt';

                        return {
                            group: 'review',
                            label,
                            icon
                        };
                    }

                    if (value === 'virtual_starred') {
                        return {
                            group: 'quick',
                            label: '收藏词汇',
                            icon: 'star'
                        };
                    }

                    if (value === 'virtual_cleared') {
                        return {
                            group: 'quick',
                            label: '完全通关',
                            icon: 'workspace_premium'
                        };
                    }

                    if (value === 'virtual_uncleared') {
                        return {
                            group: 'quick',
                            label: '所有未通关',
                            icon: 'hourglass_empty'
                        };
                    }

                    return {
                        group: 'folders',
                        label: option.text,
                        icon: 'folder',
                        wide:
                            Array.from(option.text).length >= 10
                    };
                }
            );
        } else {
            const useCompactGrid =
                visibleOptions.length >= 2 &&
                visibleOptions.length <= 8 &&
                longestOptionLength <= 18;

            container.classList.toggle(
                'is-compact-grid',
                useCompactGrid
            );

            container.classList.toggle(
                'is-compact-list',
                !useCompactGrid
            );

            container.classList.toggle(
                'is-display-mode-picker',
                isDisplayModePicker
            );

            overlay?.classList.add('compact-picker-open');

            visibleOptions.forEach(option => {
                container.appendChild(
                    makeButton(option)
                );
            });
        }

        window.toggleModal('bs-overlay', true);
    }
};

const RomajiEngine = {
    mode: 'hiragana', // 'hiragana' or 'katakana'
    raw: '',          // 已转换的假名
    buffer: '',       // 缓冲中的罗马字
    map: {
        "a":"あ","i":"い","u":"う","e":"え","o":"お","ka":"か","ki":"き","ku":"く","ke":"け","ko":"こ","ga":"が","gi":"ぎ","gu":"ぐ","ge":"げ","go":"ご",
        "sa":"さ","shi":"し","si":"し","su":"す","se":"せ","so":"そ","za":"ざ","ji":"じ","zi":"じ","zu":"ず","ze":"ぜ","zo":"ぞ",
        "ta":"た","chi":"ち","ti":"ち","tsu":"つ","tu":"つ","te":"て","to":"と","da":"だ","di":"ぢ","du":"づ","de":"で","do":"ど",
        "na":"な","ni":"に","nu":"ぬ","ne":"ね","no":"の","ha":"は","hi":"ひ","fu":"ふ","hu":"ふ","he":"へ","ho":"ほ",
        "ba":"ば","bi":"び","bu":"ぶ","be":"べ","bo":"ぼ","pa":"ぱ","pi":"ぴ","pu":"ぷ","pe":"ぺ","po":"ぽ",
        "ma":"ま","mi":"み","mu":"む","me":"め","mo":"も","ya":"や","yu":"ゆ","yo":"よ","ra":"ら","ri":"り","ru":"る","re":"れ","ro":"ろ",
        "wa":"わ","wo":"を","nn":"ん","n'":"ん","n ":"ん","-":"ー",
        "kya":"きゃ","kyu":"きゅ","kyo":"きょ","gya":"ぎゃ","gyu":"ぎゅ","gyo":"ぎょ",
        "sha":"しゃ","sya":"しゃ","shu":"しゅ","syu":"しゅ","sho":"しょ","syo":"しょ","she":"しぇ","sye":"しぇ",
        "ja":"じゃ","zya":"じゃ","jya":"じゃ","ju":"じゅ","zyu":"じゅ","jyu":"じゅ","jo":"じょ","zyo":"じょ","jyo":"じょ","je":"じぇ","zye":"じぇ","jye":"じぇ",
        "cha":"ちゃ","tya":"ちゃ","cya":"ちゃ","chu":"ちゅ","tyu":"ちゅ","cyu":"ちゅ","cho":"ちょ","tyo":"ちょ","cyo":"ちょ","che":"ちぇ","tye":"ちぇ","cye":"ちぇ",
        "nya":"にゃ","nyu":"にゅ","nyo":"にょ","hya":"ひゃ","hyu":"ひゅ","hyo":"ひょ",
        "bya":"びゃ","byu":"びゅ","byo":"びょ","pya":"ぴゃ","pyu":"ぴゅ","pyo":"ぴょ",
        "mya":"みゃ","myu":"みゅ","myo":"みょ","rya":"りゃ","ryu":"りゅ","ryo":"りょ",
        "fa":"ふぁ","fi":"ふぃ","fe":"ふぇ","fo":"ふぉ","fyu":"ふゅ",
        "wi":"うぃ","we":"うぇ","wha":"うぁ","whi":"うぃ","whe":"うぇ","who":"うぉ",
        "thi":"てぃ","tha":"てゃ","thu":"てゅ","the":"てぇ","tho":"てょ",
        "dhi":"でぃ","dha":"でゃ","dhu":"でゅ","dhe":"でぇ","dho":"でょ",
        "tsa":"つぁ","tsi":"つぃ","tse":"つぇ","tso":"つぉ",
        "va":"ゔぁ","vi":"ゔぃ","vu":"ゔ","ve":"ゔぇ","vo":"ゔぉ",
        "xa":"ぁ","xi":"ぃ","xu":"ぅ","xe":"ぇ","xo":"ぉ","xtu":"っ","xtsu":"っ","xya":"ゃ","xyu":"ゅ","xyo":"ょ",
        "la":"ぁ","li":"ぃ","lu":"ぅ","le":"ぇ","lo":"ぉ","ltu":"っ","ltsu":"っ","lya":"ゃ","lyu":"ゅ","lyo":"ょ"
    },
    reset() { this.raw = ''; this.buffer = ''; this.mode = 'hiragana'; },
    toggleMode() { this.mode = this.mode === 'hiragana' ? 'katakana' : 'hiragana'; Hardware.haptic('selection'); },
    toKatakana(hira) { return hira.replace(/[\u3041-\u3096]/g, m => String.fromCharCode(m.charCodeAt(0) + 0x60)); },
    toHiragana(text) { return String(text || '').replace(/[\u30A1-\u30F6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60)); },
    hasPrefix(prefix) { return Object.keys(this.map).some(k => k.startsWith(prefix)); },
    input(char) {
        if (char === 'Backspace') {
            if (this.buffer.length > 0) this.buffer = this.buffer.slice(0, -1);
            else if (this.raw.length > 0) this.raw = this.raw.slice(0, -1);
            Hardware.haptic('key'); return;
        }
        const lower = String(char || '').toLowerCase();
        if (!/^[a-z'-]$/.test(lower)) return;
        Hardware.haptic('key');
        this.buffer += lower;

        let safety = 0;
        while (this.buffer.length > 0 && safety++ < 8) {
            // 促音规则
            if (this.buffer.length >= 2 && this.buffer[0] === this.buffer[1] && !"aeiouyn'-".includes(this.buffer[0])) {
                this.raw += this.mode === 'hiragana' ? "っ" : "ッ";
                this.buffer = this.buffer.slice(1);
                continue;
            }
            // 拨音规则（n 后接非元音/y/n/撇号）
            if (this.buffer.length >= 2 && this.buffer[0] === 'n' && this.buffer[1] !== 'n' && !"aeiouy'-".includes(this.buffer[1])) {
                this.raw += this.mode === 'hiragana' ? "ん" : "ン";
                this.buffer = this.buffer.slice(1);
                continue;
            }
            // 最长匹配合成
            let matched = false;
            for (let i = Math.min(4, this.buffer.length); i > 0; i--) {
                let chunk = this.buffer.slice(0, i);
                if (this.map[chunk]) {
                    let kana = this.map[chunk];
                    this.raw += this.mode === 'hiragana' ? kana : this.toKatakana(kana);
                    this.buffer = this.buffer.slice(i);
                    matched = true;
                    break;
                }
            }
            if (matched) continue;
            // 若当前缓冲不是任何合法罗马音前缀，丢弃无法匹配的首字符避免永久卡死
            if (!this.hasPrefix(this.buffer)) {
                this.buffer = this.buffer.slice(1);
                continue;
            }
            break;
        }
    },
    getDisplayText() { return this.raw + (this.buffer ? `<span class="pending-romaji">${this.buffer}</span>` : ''); },
    getFinalText() { 
        let finalBuf = this.buffer;
        if (finalBuf === 'n') finalBuf = this.mode === 'hiragana' ? 'ん' : 'ン';
        return this.raw + finalBuf; 
    }
};

const normalizeEnglishSpellText = value => {
    return String(value || '')
        .replace(/[’‘`]/g, "'")
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
};

const getEnglishPhraseMeta = word => {
    const normalized = normalizeEnglishSpellText(word);
    if (!normalized) {
        return { isMultiWord: false, wordCount: 0, letterCounts: [] };
    }
    const parts = normalized.split(' ').filter(Boolean);
    return {
        isMultiWord: parts.length > 1,
        wordCount: parts.length,
        letterCounts: parts.map(part => part.length)
    };
};

// Simple English word & phrase input buffer for spelling mode
const EnglishInput = {
    buffer: '',
    reset() { this.buffer = ''; },
    input(char) {
        if (char === 'Backspace') {
            this.buffer = this.buffer.slice(0, -1);
            return;
        }
        if (char === 'Space' || char === ' ') {
            if (this.buffer.length > 0 && !this.buffer.endsWith(' ')) {
                this.buffer += ' ';
            }
            return;
        }
        const normalizedChar = char === '’' || char === '‘' ? "'" : char;
        if (typeof normalizedChar === 'string' && normalizedChar.length === 1 && /[a-zA-Z\-']/.test(normalizedChar)) {
            this.buffer += normalizedChar.toLowerCase();
        }
    },
    getDisplayText() { return this.buffer || ''; },
    getFinalText() { return normalizeEnglishSpellText(this.buffer); }
};

const Model = {
  db: [],
  builtInWords: [],
  builtInLoadOrder: [],
  userWords: [],
  wordOverrides: {},
  builtInIdSet: new Set(),
  folders: ["默认词库"],
  folderLangs: { "默认词库": "ja" },
  stars: [],
  records: [],
  fsrsCards: {},
  fsrsReviewLogs: [],
  editingIdx: -1,
  mtGroupClears: {},
  mtWordClears: {},
  getFolderLang(folderName) {
    return this.folderLangs[folderName] || "ja";
  },
    getCurrentLang() {
    return this.state.currentLangMode || "ja";
  },

  state: {
    mode: 'none', studyQueue: [], currentIndex: 0, currentGroupLabel: '', currentGroupKey: '',
    dtWordAppearanceMap: {}, dtSubMode: '', dtSpellTarget: [], dtSpellCurrentIdx: 0,
    fsrsReviewItems: [], fsrsAnswerRevealed: false,
    mtRound: 1, mtStep: 1, currentWordFailed: false, totalTestWords: 0, mtBaseQueue: [],
    ftState: 'A', ftHint: null, ftShowKanaHint: false,
        comboCount: 0,
    maxProgressSeen: 0, uniqueWordCount: 0, initialQueueLength: 0,
    batchMode: false, manageMode: false, selectedSet: new Set(), activeDetailIdx: 0, detailArray: [], moveTargetIdx: -1, 
    isAnimating: false, filteredDb: [], renderedStartIndex: -1, renderedEndIndex: -1, currentLangMode: 'ja'
  },


  getWordId(word) {
      return getStableWordId(word);
  },

  getWordById(wordId) {
      const target = String(wordId || '').trim();

      if (!target) {
          return null;
      }

      return this.db.find(word => {
          return this.getWordId(word) === target;
      }) || null;
  },

  isStarred(word) {
      const wordId = this.getWordId(word);
      return Boolean(wordId && this.stars.includes(wordId));
  },

  getClearState(word) {
      const wordId = this.getWordId(word);
      const stored = wordId
          ? this.mtWordClears[wordId]
          : null;

      if (!stored || typeof stored !== 'object') {
          return {
              kanji: false,
              kana: false,
              meaning: false
          };
      }

      if (
          word?.lang === 'en' &&
          stored.word !== undefined
      ) {
          return {
              ...stored,
              kanji: Boolean(stored.kanji ?? stored.word),
              kana: Boolean(stored.kana),
              meaning: Boolean(stored.meaning)
          };
      }

      return stored;
  },

  ensureClearState(word) {
      const wordId = this.getWordId(word);

      if (!wordId) {
          return null;
      }

      if (
          !this.mtWordClears[wordId] ||
          typeof this.mtWordClears[wordId] !== 'object'
      ) {
          this.mtWordClears[wordId] = {
              kanji: false,
              kana: false,
              meaning: false
          };
      }

      return this.mtWordClears[wordId];
  },

  getDefaultBuiltInWords() {
      const words = [];
      const readRaw = lang => (
          WORD_BANK_LOADER && typeof WORD_BANK_LOADER.getLanguageRawWords === 'function'
              ? WORD_BANK_LOADER.getLanguageRawWords(lang)
              : (lang === 'en'
                  ? (typeof DefaultEnglishWords !== 'undefined' ? DefaultEnglishWords : [])
                  : (typeof DefaultWords !== 'undefined' ? DefaultWords : []))
      );
      const sources = {
          ja: readRaw('ja'),
          en: readRaw('en')
      };
      const languages = this.builtInLoadOrder.length
          ? this.builtInLoadOrder
          : ['ja', 'en'].filter(language => sources[language].length);

      languages.forEach(language => {
          const sourceWords = sources[language] || [];
          const defaultFolder =
              WORD_BANK_LOADER && typeof WORD_BANK_LOADER.getDefaultFolderForLanguage === 'function'
                  ? WORD_BANK_LOADER.getDefaultFolderForLanguage(language)
                  : (language === 'en' ? '四级词汇' : '默认词库');

          sourceWords.forEach(word => {
              const entry = normalizeWordEntry({
                  ...cloneDataValue(word),
                  lang: language,
                  folder: word.folder || defaultFolder,
                  builtIn: true
              });

              ensureStableWordId(entry, {
                  builtInHint: true
              });

              words.push(entry);
          });
      });

      return words;
  },

  refreshBuiltInWords() {
      this.builtInWords = this.getDefaultBuiltInWords();
      this.builtInIdSet = new Set(
          this.builtInWords.map(word => this.getWordId(word))
      );
  },

  async ensureBuiltInLanguage(language, { rebuild = true } = {}) {
      const normalizedLanguage = language === 'en' ? 'en' : 'ja';
      const loader = globalThis.ZhongriWordbankLoader || WORD_BANK_LOADER;

      if (!loader) {
          throw new Error('词库加载器初始化失败');
      }

      if (!this._ensureLangInflight) {
          this._ensureLangInflight = new Map();
      }

      const inflight = this._ensureLangInflight.get(normalizedLanguage);
      if (inflight) {
          return inflight;
      }

      const prevQueue = this._ensureLangQueue || Promise.resolve();
      const task = prevQueue.catch(() => {}).then(async () => {
          await loader.loadLanguage(normalizedLanguage);

          if (!this.builtInLoadOrder.includes(normalizedLanguage)) {
              this.builtInLoadOrder.push(normalizedLanguage);
          }

          this.refreshBuiltInWords();
          if (rebuild) {
              this.rebuildCombinedDB();
          }
      });

      this._ensureLangQueue = task;
      this._ensureLangInflight.set(normalizedLanguage, task);
      try {
          return await task;
      } finally {
          if (this._ensureLangInflight.get(normalizedLanguage) === task) {
              this._ensureLangInflight.delete(normalizedLanguage);
          }
      }
  },

  async ensureAllBuiltInLanguages() {
      for (const language of ['ja', 'en']) {
          await this.ensureBuiltInLanguage(language);
      }
  },

  getWordIdentity(word, includeFolder = true) {
      const lang = word?.lang === 'en' ? 'en' : 'ja';
      const headword = normalizeHeadword(
          word?.word || '',
          lang
      ).toLowerCase();
      const folder = includeFolder
          ? normalizeEntryText(word?.folder || '')
          : '';

      return includeFolder
          ? `${lang}::${folder}::${headword}`
          : `${lang}::${headword}`;
  },

  buildWordOverride(canonical, current) {
      const editableFields = [
          'word',
          'kana',
          'phonetic',
          'type',
          'meaning',
          'example',
          'roots',
          'folder',
          'level',
          'difficulty',
          'tags',
          'frequency',
          'pitch',
          'specialTags',
          'sourceId',
          'sourceName',
          'sourceVersion',
          'aliases',
          'sourceLevels',
          'reviewStatus',
          'source',
          'dataVersion'
      ];
      const override = {};

      editableFields.forEach(field => {
          const baseValue = canonical[field];
          const currentValue = current[field];

          if (
              JSON.stringify(baseValue ?? null) !==
              JSON.stringify(currentValue ?? null)
          ) {
              override[field] = cloneDataValue(currentValue);
          }
      });

      if (Object.keys(override).length > 0) {
          override.updatedAt = new Date().toISOString();
      }

      return override;
  },

  rebuildCombinedDB() {
      const merged = [];
      const seenIds = new Set();
      const overrides =
          this.wordOverrides &&
          typeof this.wordOverrides === 'object' &&
          !Array.isArray(this.wordOverrides)
              ? this.wordOverrides
              : {};

      this.builtInWords.forEach(canonical => {
          const wordId = this.getWordId(canonical);
          const override = overrides[wordId];

          if (override?._deleted === true) {
              return;
          }

          const combined = normalizeWordEntry({
              ...cloneDataValue(canonical),
              ...(override || {}),
              _id: wordId,
              lang: canonical.lang,
              builtIn: true
          });

          if (combined.folder && !isValidFolderName(combined.folder)) {
              combined.folder = '默认词库';
          }

          ensureStableWordId(combined, {
              builtInHint: true
          });

          merged.push(combined);
          seenIds.add(wordId);
      });

      const normalizedUsers = [];

      (Array.isArray(this.userWords)
          ? this.userWords
          : []
      ).forEach(rawWord => {
          const word = normalizeWordEntry({
              ...cloneDataValue(rawWord),
              builtIn: false
          });

          if (word.folder && !isValidFolderName(word.folder)) {
              word.folder = '默认词库';
          }

          ensureStableWordId(word, {
              builtInHint: false
          });

          if (seenIds.has(word._id)) {
              word._id = createRandomWordId();
          }

          seenIds.add(word._id);
          normalizedUsers.push(word);
          merged.push(word);
      });

      this.userWords = normalizedUsers;
      this.db = merged;
      this.builtInIdSet = new Set(
          this.builtInWords.map(word => this.getWordId(word))
      );

      // 确保按需载入另一语种词库后，其内置文件夹立即注册到 folders / folderLangs
      if (Array.isArray(this.folders) && this.folderLangs && typeof this.folderLangs === 'object') {
          this.db.forEach(word => {
              let folder = normalizeEntryText(
                  word.folder || (word.lang === 'en' ? '四级词汇' : '默认词库')
              );
              if (!isValidFolderName(folder)) {
                  folder = '默认词库';
                  word.folder = folder;
              }
              if (!this.folders.includes(folder)) {
                  this.folders.push(folder);
              }
              if (!Object.hasOwn(this.folderLangs, folder)) {
                  this.folderLangs[folder] = word.lang === 'en' ? 'en' : 'ja';
              }
          });
      }
  },

  migrateLegacyWordStorage(
      legacyWords,
      { markMissingBuiltInsAsDeleted = true } = {}
  ) {
      const canonicalById = new Map();
      const canonicalByIdentity = new Map();
      const canonicalByLooseIdentity = new Map();

      this.builtInWords.forEach(word => {
          const wordId = this.getWordId(word);
          canonicalById.set(wordId, word);
          canonicalByIdentity.set(
              this.getWordIdentity(word, true),
              word
          );

          const looseIdentity = this.getWordIdentity(
              word,
              false
          );

          if (!canonicalByLooseIdentity.has(looseIdentity)) {
              canonicalByLooseIdentity.set(
                  looseIdentity,
                  []
              );
          }

          canonicalByLooseIdentity.get(looseIdentity).push(word);
      });

      const userWords = [];
      const overrides = {};
      const foundBuiltInIds = new Set();

      (Array.isArray(legacyWords)
          ? legacyWords
          : []
      ).forEach(rawWord => {
          if (!rawWord || typeof rawWord !== 'object') {
              return;
          }

          const normalized = normalizeWordEntry({
              ...cloneDataValue(rawWord),
              lang: rawWord.lang === 'en' ? 'en' : 'ja'
          });
          const rawId = String(rawWord._id || '').trim();
          let canonical = rawId
              ? canonicalById.get(rawId)
              : null;

          if (!canonical) {
              canonical = canonicalByIdentity.get(
                  this.getWordIdentity(normalized, true)
              ) || null;
          }

          if (!canonical) {
              const candidates = canonicalByLooseIdentity.get(
                  this.getWordIdentity(normalized, false)
              ) || [];

              if (candidates.length === 1) {
                  const candidate = candidates[0];
                  const rawFolder = normalizeEntryText(
                      normalized.folder || ''
                  );
                  const canonicalFolder = normalizeEntryText(
                      candidate.folder || ''
                  );
                  const comparableFields = normalized.lang === 'en'
                      ? [
                          'phonetic',
                          'type',
                          'meaning',
                          'example',
                          'roots'
                      ]
                      : [
                          'kana',
                          'type',
                          'meaning',
                          'example'
                      ];
                  const comparableValues = comparableFields.filter(field => {
                      return Boolean(
                          normalizeEntryText(candidate[field] || '')
                      );
                  });
                  const matchingValues = comparableValues.filter(field => {
                      return (
                          normalizeEntryText(normalized[field] || '') ===
                          normalizeEntryText(candidate[field] || '')
                      );
                  });
                  const contentLooksBuiltIn =
                      comparableValues.length > 0 &&
                      matchingValues.length >= Math.min(
                          3,
                          comparableValues.length
                      );
                  const likelyLegacyBuiltIn =
                      rawWord.builtIn === true ||
                      !rawFolder ||
                      rawFolder === canonicalFolder ||
                      contentLooksBuiltIn;

                  if (likelyLegacyBuiltIn) {
                      canonical = candidate;
                  }
              }
          }

          if (canonical) {
              const wordId = this.getWordId(canonical);
              const current = normalizeWordEntry({
                  ...normalized,
                  _id: wordId,
                  builtIn: true,
                  lang: canonical.lang
              });
              const override = this.buildWordOverride(
                  canonical,
                  current
              );

              foundBuiltInIds.add(wordId);

              if (Object.keys(override).length > 0) {
                  overrides[wordId] = override;
              }

              return;
          }

          normalized.builtIn = false;
          ensureStableWordId(normalized, {
              builtInHint: false
          });
          userWords.push(normalized);
      });

      if (markMissingBuiltInsAsDeleted) {
          this.builtInWords.forEach(word => {
              const wordId = this.getWordId(word);

              if (!foundBuiltInIds.has(wordId)) {
                  overrides[wordId] = {
                      _deleted: true,
                      updatedAt: new Date().toISOString()
                  };
              }
          });
      }

      this.userWords = userWords;
      this.wordOverrides = overrides;
      this.rebuildCombinedDB();
  },

  async persistSeparatedWordData() {
      await Promise.all([
          this.writeStorageValue(
              USER_WORDS_STORAGE_KEY,
              this.userWords
          ),
          this.writeStorageValue(
              WORD_OVERRIDES_STORAGE_KEY,
              this.wordOverrides
          )
      ]);

      localStorage.setItem(
          WORD_STORAGE_VERSION_KEY,
          String(WORD_STORAGE_VERSION)
      );
  },

  async init() {
      if (window.__zhongriInitialWordbankPromise) {
          await window.__zhongriInitialWordbankPromise;
      }

      const initialLanguage =
          localStorage.getItem('langMode') === 'en'
              ? 'en'
              : 'ja';

      this.state.currentLangMode = initialLanguage;
      await this.ensureBuiltInLanguage(initialLanguage, {
          rebuild: false
      });
      await this.loadData();
  },

  idbAvailable: true,

  async readStorageValue(key) {
      // A fallback write is newer than IndexedDB until a later successful save.
      // Keep it authoritative across restarts; reads do not mutate either copy.
      const pending = localStorage.getItem(PENDING_STORAGE_PREFIX + key);
      if (pending !== null) {
          try {
              return JSON.parse(pending);
          } catch (error) {
              console.warn(`[Storage] 备用数据 ${key} 已损坏，已忽略`, error);
              localStorage.removeItem(PENDING_STORAGE_PREFIX + key);
          }
      }

      if (
          this.idbAvailable &&
          typeof idbKeyval !== 'undefined'
      ) {
          try {
              const storedValue = await idbKeyval.get(key);

              if (storedValue !== undefined) {
                  return storedValue;
              }
          } catch (error) {
              console.warn(
                  `[Storage] 读取 ${key} 失败，尝试本地备用存储`,
                  error
              );
          }
      }

      const rawValue = localStorage.getItem(key);

      if (rawValue === null) {
          return null;
      }

      try {
          return JSON.parse(rawValue);
      } catch (error) {
          return rawValue;
      }
  },

  async writeStorageValue(key, value) {
      if (
          this.idbAvailable &&
          typeof idbKeyval !== 'undefined'
      ) {
          try {
              await idbKeyval.set(key, value);
              try {
                  localStorage.removeItem(PENDING_STORAGE_PREFIX + key);
              } catch (_) {}
              return;
          } catch (error) {
              console.warn(
                  `[Storage] 写入 ${key} 失败，尝试本地备用存储`,
                  error
              );
          }
      }

      try {
          localStorage.setItem(
              PENDING_STORAGE_PREFIX + key,
              JSON.stringify(value)
          );
      } catch (error) {
          console.warn(
              `[Storage] 备用存储写入 ${key} 失败`,
              error
          );
          const storageError = new Error(`存储写入失败（${key}）`);
          storageError.code = 'STORAGE_WRITE_FAILED';
          storageError.cause = error;
          throw storageError;
      }
  },

  async createMigrationSnapshot(fromVersion) {
      const snapshot = {
          type: 'migration-snapshot',
          createdAt: new Date().toISOString(),
          fromVersion,
          toVersion: DATA_SCHEMA_VERSION,

          ...(this.idbAvailable ? { db: structuredClone(this.db) } : {}),
          userWords: structuredClone(this.userWords),
          wordOverrides: structuredClone(this.wordOverrides),
          folders: structuredClone(this.folders),
          folderLangs: structuredClone(this.folderLangs),
          stars: structuredClone(this.stars),
          records: structuredClone(this.records),
          mtGroupClears: structuredClone(
              this.mtGroupClears
          ),
          mtWordClears: structuredClone(
              this.mtWordClears
          ),
          fsrsCards: structuredClone(this.fsrsCards),
          fsrsReviewLogs: structuredClone(this.fsrsReviewLogs)
      };

      try {
          await this.writeStorageValue(
              MIGRATION_SNAPSHOT_KEY,
              snapshot
          );

          console.log(
              '[Migration] 更新前安全快照已保存'
          );
      } catch (error) {
          /*
           * 快照保存失败时停止迁移。
           * 宁可暂时不更新，也不能冒险改坏用户数据。
           */
          console.error(
              '[Migration] 无法建立安全快照',
              error
          );

          throw new Error(
              '无法建立数据安全快照，已停止更新'
          );
      }

      return snapshot;
  },

  async saveAllUserData() {
      await Promise.all([
          this.saveDB(),
          this.saveFolders(),
          this.saveFolderLangs(),
          this.saveStars(),
          this.saveRecords(),
          this.saveClears(),
          this.saveFsrs()
      ]);
  },

  async restoreMigrationSnapshot(snapshot) {
      if (!snapshot) {
          throw new Error('没有可恢复的数据快照');
      }

      this.db = Array.isArray(snapshot.db)
          ? structuredClone(snapshot.db)
          : [];

      if (Array.isArray(snapshot.userWords)) {
          this.userWords = structuredClone(snapshot.userWords);
      }

      if (
          snapshot.wordOverrides &&
          typeof snapshot.wordOverrides === 'object' &&
          !Array.isArray(snapshot.wordOverrides)
      ) {
          this.wordOverrides = structuredClone(snapshot.wordOverrides);
      }

      if (!Array.isArray(snapshot.db)) {
          this.rebuildCombinedDB();
      }

      this.folders = Array.isArray(snapshot.folders)
          ? structuredClone(snapshot.folders)
          : ['默认词库'];

      this.folderLangs =
          snapshot.folderLangs &&
          typeof snapshot.folderLangs === 'object'
              ? structuredClone(snapshot.folderLangs)
              : { '默认词库': 'ja' };

      this.stars = Array.isArray(snapshot.stars)
          ? structuredClone(snapshot.stars)
          : [];

      this.records = Array.isArray(snapshot.records)
          ? structuredClone(snapshot.records)
          : [];

      this.mtGroupClears =
          snapshot.mtGroupClears &&
          typeof snapshot.mtGroupClears === 'object'
              ? structuredClone(snapshot.mtGroupClears)
              : {};

      this.mtWordClears =
          snapshot.mtWordClears &&
          typeof snapshot.mtWordClears === 'object'
              ? structuredClone(snapshot.mtWordClears)
              : {};

      if (
          snapshot.fsrsCards &&
          typeof snapshot.fsrsCards === 'object' &&
          !Array.isArray(snapshot.fsrsCards)
      ) {
          this.fsrsCards = structuredClone(snapshot.fsrsCards);
      }

      if (Array.isArray(snapshot.fsrsReviewLogs)) {
          this.fsrsReviewLogs = structuredClone(snapshot.fsrsReviewLogs);
      }

      // 仅恢复本次迁移涉及的核心数据，避免在 Model.init 尚未读取 wrongBook/recycleBin 前用空值覆写存储
      await Promise.all([
          Array.isArray(snapshot.userWords) && snapshot.wordOverrides
              ? this.persistSeparatedWordData()
              : this.saveDB(),
          this.saveFolders(),
          this.saveFolderLangs(),
          this.saveStars(),
          this.saveRecords(),
          this.saveClears(),
          this.saveFsrs()
      ]);

      console.warn(
          '[Migration] 已恢复更新前的数据快照'
      );
  },

  async runDataMigrations() {
      let dbChanged = false;
      let foldersChanged = false;
      let starsChanged = false;
      let clearsChanged = false;

      if (Array.isArray(this.folders)) {
          const cleanFolders = [];
          this.folders.forEach(folder => {
              if (isValidFolderName(folder)) {
                  const clean = normalizeFolderName(folder);
                  if (!cleanFolders.includes(clean)) {
                      cleanFolders.push(clean);
                  }
              } else {
                  foldersChanged = true;
              }
          });
          if (cleanFolders.length !== this.folders.length || foldersChanged) {
              this.folders = cleanFolders;
              foldersChanged = true;
          }
      }
      if (this.folderLangs && typeof this.folderLangs === 'object') {
          const cleanFolderLangs = {};
          Object.keys(this.folderLangs).forEach(key => {
              if (isValidFolderName(key)) {
                  cleanFolderLangs[normalizeFolderName(key)] =
                      this.folderLangs[key] === 'en' ? 'en' : 'ja';
              } else {
                  foldersChanged = true;
              }
          });
          this.folderLangs = cleanFolderLangs;
      }

      for (const word of this.db) {
          if (!word.lang) {
              word.lang = 'ja';
              dbChanged = true;
          }

          const shouldBeBuiltIn =
              this.builtInIdSet.has(String(word._id || '')) ||
              word.builtIn === true;

          if (word.builtIn !== shouldBeBuiltIn) {
              word.builtIn = shouldBeBuiltIn;
              dbChanged = true;
          }

          const previousId = String(word._id || '');
          ensureStableWordId(word, {
              builtInHint: shouldBeBuiltIn
          });

          if (previousId !== word._id) {
              dbChanged = true;
          }

          const normalized = normalizeWordEntry(
              word,
              { preserveWord: true }
          );

          if (
              normalized.builtIn === true &&
              normalized.lang === 'en' &&
              normalized.folder === '四级词汇' &&
              !normalized.level
          ) {
              normalized.level = 'CET-4';
          }

          const trackedFields = [
              '_id',
              'lang',
              'type',
              'meaning',
              'example',
              'folder',
              'phonetic',
              'kana',
              'roots',
              'level',
              'difficulty',
              'tags',
              'frequency',
              'pitch',
              'specialTags',
              'sourceId',
              'sourceName',
              'sourceVersion',
              'aliases',
              'sourceLevels',
              'reviewStatus',
              'source',
              'dataVersion',
              'builtIn'
          ];

          const hasChange = trackedFields.some(field => {
              return (
                  JSON.stringify(word[field] ?? null) !==
                  JSON.stringify(normalized[field] ?? null)
              );
          });

          if (hasChange) {
              Object.assign(word, normalized);
              dbChanged = true;
          }

          let folder = word.folder || (
              word.lang === 'en'
                  ? '四级词汇'
                  : '默认词库'
          );

          if (!isValidFolderName(folder)) {
              folder = '默认词库';
              word.folder = folder;
              dbChanged = true;
          }

          if (!word.folder) {
              word.folder = folder;
              dbChanged = true;
          }

          if (!this.folders.includes(folder)) {
              this.folders.push(folder);
              foldersChanged = true;
          }

          const folderLang = word.lang === 'en' ? 'en' : 'ja';

          if (!Object.hasOwn(this.folderLangs, folder) || this.folderLangs[folder] !== folderLang) {
              this.folderLangs[folder] = folderLang;
              foldersChanged = true;
          }
      }

      const validIds = new Set(
          this.db.map(word => this.getWordId(word))
      );
      const wordsByLegacyKey = new Map();

      const addLegacyKey = (key, wordId) => {
          const normalizedKey = String(key || '').trim();

          if (!normalizedKey) {
              return;
          }

          if (!wordsByLegacyKey.has(normalizedKey)) {
              wordsByLegacyKey.set(normalizedKey, new Set());
          }

          wordsByLegacyKey.get(normalizedKey).add(wordId);
      };

      this.db.forEach(word => {
          const wordId = this.getWordId(word);
          const lang = word.lang === 'en' ? 'en' : 'ja';
          const headword = String(word.word || '').trim();

          addLegacyKey(headword, wordId);
          addLegacyKey(
              normalizeHeadword(headword, lang).toLowerCase(),
              wordId
          );
      });

      const migratedStars = [];
      const migratedStarSet = new Set();

      (Array.isArray(this.stars) ? this.stars : []).forEach(storedKey => {
          const key = String(storedKey || '').trim();
          let targetIds = [];

          if (validIds.has(key)) {
              targetIds = [key];
          } else {
              const direct = wordsByLegacyKey.get(key);
              const normalized = wordsByLegacyKey.get(
                  key.toLowerCase()
              );

              targetIds = [
                  ...(direct || []),
                  ...(normalized || [])
              ];
          }

          // The other language may not have been loaded yet. Only explicit
          // deletion may remove an unresolved reference (as with clear states).
          if (targetIds.length === 0 && key) {
              targetIds = [key];
          }

          targetIds.forEach(wordId => {
              if (!migratedStarSet.has(wordId)) {
                  migratedStarSet.add(wordId);
                  migratedStars.push(wordId);
              }
          });
      });

      if (
          JSON.stringify(migratedStars) !==
          JSON.stringify(this.stars)
      ) {
          this.stars = migratedStars;
          starsChanged = true;
      }

      const normalizeClearState = value => {
          if (!value || typeof value !== 'object') {
              return {
                  kanji: false,
                  kana: false,
                  meaning: false
              };
          }

          const normalized = {
              ...cloneDataValue(value),
              kanji: Boolean(
                  value.kanji ?? value.word ?? false
              ),
              kana: Boolean(value.kana ?? false),
              meaning: Boolean(value.meaning ?? false),
              needsReview: Boolean(value.needsReview)
          };
          delete normalized.word;
          return normalized;
      };

      const mergeClearState = (base, incoming) => {
          if (!base) {
              return normalizeClearState(incoming);
          }

          const next = normalizeClearState(base);
          const addition = normalizeClearState(incoming);

          next.kanji = next.kanji || addition.kanji;
          next.kana = next.kana || addition.kana;
          next.meaning = next.meaning || addition.meaning;
          next.needsReview =
              next.needsReview || addition.needsReview;

          return next;
      };

      const migratedClears = {};

      Object.entries(
          this.mtWordClears &&
          typeof this.mtWordClears === 'object'
              ? this.mtWordClears
              : {}
      ).forEach(([storedKey, storedState]) => {
          const key = String(storedKey || '').trim();
          let targetIds = [];

          if (validIds.has(key)) {
              targetIds = [key];
          } else {
              const direct = wordsByLegacyKey.get(key);
              const normalized = wordsByLegacyKey.get(
                  key.toLowerCase()
              );

              targetIds = [
                  ...(direct || []),
                  ...(normalized || [])
              ];
          }

          if (targetIds.length === 0) {
              migratedClears[key] = normalizeClearState(storedState);
              return;
          }

          [...new Set(targetIds)].forEach(wordId => {
              migratedClears[wordId] = mergeClearState(
                  migratedClears[wordId],
                  storedState
              );
          });
      });

      if (
          JSON.stringify(migratedClears) !==
          JSON.stringify(this.mtWordClears)
      ) {
          this.mtWordClears = migratedClears;
          clearsChanged = true;
      }

      if (dbChanged) {
          await this.saveDB();
      }

      if (foldersChanged) {
          await Promise.all([
              this.saveFolders(),
              this.saveFolderLangs()
          ]);
      }

      if (starsChanged) {
          await this.saveStars();
      }

      if (clearsChanged) {
          await this.saveClears();
      }
  },

  async loadData() {
      const storedSchemaVersion = Number.parseInt(
          localStorage.getItem('dataSchemaVersion') || '0',
          10
      );
      const needsMigration =
          storedSchemaVersion < DATA_SCHEMA_VERSION;

      try {
          if (typeof idbKeyval === 'undefined') {
              this.idbAvailable = false;
          } else {
              await idbKeyval.get('__zhongri_storage_probe__');
          }
      } catch (error) {
          console.warn(
              '[DB] idb-keyval 不可用，降级至 localStorage',
              error
          );
          this.idbAvailable = false;
      }

      this.builtInWords = this.getDefaultBuiltInWords();
      this.builtInIdSet = new Set(
          this.builtInWords.map(word => this.getWordId(word))
      );

      const [
          storedUserWords,
          storedOverrides,
          legacyDB,
          storedFolders,
          storedFolderLangs,
          storedStars,
          storedRecords,
          storedGroupClears,
          storedWordClears,
          storedFsrsCards,
          storedFsrsReviewLogs
      ] = await Promise.all([
          this.readStorageValue(USER_WORDS_STORAGE_KEY),
          this.readStorageValue(WORD_OVERRIDES_STORAGE_KEY),
          this.readStorageValue(LEGACY_WORD_DB_STORAGE_KEY),
          this.readStorageValue('myFolders_v3'),
          this.readStorageValue('myFolderLangs'),
          this.readStorageValue('starredWords'),
          this.readStorageValue('studyRecords'),
          this.readStorageValue('mtGroupClears_v3'),
          this.readStorageValue('mtWordClears_v3'),
          this.readStorageValue('fsrsCards_v1'),
          this.readStorageValue('fsrsReviewLogs_v1')
      ]);

      const hasSeparatedStorage =
          Array.isArray(storedUserWords) ||
          (
              storedOverrides &&
              typeof storedOverrides === 'object' &&
              !Array.isArray(storedOverrides)
          ) ||
          Number.parseInt(
              localStorage.getItem(WORD_STORAGE_VERSION_KEY) || '0',
              10
          ) >= WORD_STORAGE_VERSION;

      let migratedFromLegacy = false;

      if (hasSeparatedStorage) {
          this.userWords = Array.isArray(storedUserWords)
              ? cloneDataValue(storedUserWords)
              : [];
          this.wordOverrides =
              storedOverrides &&
              typeof storedOverrides === 'object' &&
              !Array.isArray(storedOverrides)
                  ? cloneDataValue(storedOverrides)
                  : {};
          this.rebuildCombinedDB();
      } else if (Array.isArray(legacyDB)) {
          // 旧版把全部内置词直接写入同一数据库。迁移前须补齐两种语言，
          // 否则未加载语言的内置词会被错误地当作自定义词。
          await this.ensureAllBuiltInLanguages();
          this.migrateLegacyWordStorage(legacyDB, {
              markMissingBuiltInsAsDeleted: true
          });
          migratedFromLegacy = true;
      } else {
          this.userWords = [];
          this.wordOverrides = {};
          this.rebuildCombinedDB();
      }

      this.folders = Array.isArray(storedFolders)
          ? cloneDataValue(storedFolders)
          : ['默认词库'];
      this.folderLangs =
          storedFolderLangs &&
          typeof storedFolderLangs === 'object' &&
          !Array.isArray(storedFolderLangs)
              ? cloneDataValue(storedFolderLangs)
              : { '默认词库': 'ja' };
      this.stars = Array.isArray(storedStars)
          ? cloneDataValue(storedStars)
          : [];
      this.records = Array.isArray(storedRecords)
          ? cloneDataValue(storedRecords)
          : [];
      this.mtGroupClears =
          storedGroupClears &&
          typeof storedGroupClears === 'object' &&
          !Array.isArray(storedGroupClears)
              ? cloneDataValue(storedGroupClears)
              : {};
      this.mtWordClears =
          storedWordClears &&
          typeof storedWordClears === 'object' &&
          !Array.isArray(storedWordClears)
              ? cloneDataValue(storedWordClears)
              : {};
      this.fsrsCards = storedFsrsCards && typeof storedFsrsCards === 'object' && !Array.isArray(storedFsrsCards)
          ? cloneDataValue(storedFsrsCards)
          : {};
      this.fsrsReviewLogs = Array.isArray(storedFsrsReviewLogs)
          ? cloneDataValue(storedFsrsReviewLogs).slice(-500)
          : [];

      this.builtInWords.forEach(word => {
          const folder = word.folder || (
              word.lang === 'en'
                  ? '四级词汇'
                  : '默认词库'
          );

          if (!this.folders.includes(folder)) {
              this.folders.push(folder);
          }

          this.folderLangs[folder] =
              word.lang === 'en' ? 'en' : 'ja';
      });

      let migrationSnapshot = null;

      if (needsMigration) {
          try {
              migrationSnapshot =
                  await this.createMigrationSnapshot(
                      storedSchemaVersion
                  );
          } catch (snapshotError) {
              console.error(
                  '[Migration] 安全快照保存失败，跳过本次数据迁移',
                  snapshotError
              );
              if (typeof showToast === 'function') {
                  showToast('本地存储受限，已跳过本次数据升级');
              }
              return;
          }
      }

      try {
          if (this.idbAvailable || migratedFromLegacy || storedUserWords !== null || storedOverrides !== null) {
              await this.runDataMigrations();
          }
          if (migratedFromLegacy || (this.idbAvailable && !hasSeparatedStorage)) {
              await this.persistSeparatedWordData();
          }

          if (needsMigration) {
              try {
                  localStorage.setItem(
                      'dataSchemaVersion',
                      String(DATA_SCHEMA_VERSION)
                  );
              } catch (versionError) {
                  console.warn(
                      '[Migration] 无法写入数据版本标记',
                      versionError
                  );
              }

              console.log(
                  `[Migration] 数据格式已从 ${storedSchemaVersion} 升级到 ${DATA_SCHEMA_VERSION}`
              );
          }
      } catch (error) {
          console.error('[Migration] 数据迁移失败', error);

          if (migrationSnapshot) {
              try {
                  await this.restoreMigrationSnapshot(
                      migrationSnapshot
                  );

                  localStorage.setItem(
                      'dataSchemaVersion',
                      String(storedSchemaVersion)
                  );
              } catch (restoreError) {
                  console.error(
                      '[Migration] 自动恢复也失败',
                      restoreError
                  );
              }
          }

          throw error;
      }
  },

  saveDB() {
      const canonicalMap = new Map(
          this.builtInWords.map(word => [
              this.getWordId(word),
              word
          ])
      );
      const currentById = new Map();
      const userWords = [];
      // Recalculate only loaded built-ins; retain edits/deletions belonging to
      // languages which are still lazy-loaded.
      const overrides = Object.fromEntries(
          Object.entries(this.wordOverrides).filter(([wordId]) => {
              return !canonicalMap.has(wordId);
          })
      );

      this.db.forEach(rawWord => {
          Object.assign(
              rawWord,
              normalizeWordEntry(
                  rawWord,
                  { preserveWord: true }
              )
          );

          ensureStableWordId(rawWord, {
              builtInHint: rawWord.builtIn === true
          });

          if (currentById.has(rawWord._id)) {
              rawWord._id = createRandomWordId();
              rawWord.builtIn = false;
          }

          currentById.set(rawWord._id, rawWord);
      });

      this.db.forEach(word => {
          const canonical = canonicalMap.get(word._id);

          if (canonical) {
              word.builtIn = true;
              word.lang = canonical.lang;

              const override = this.buildWordOverride(
                  canonical,
                  word
              );

              if (Object.keys(override).length > 0) {
                  overrides[word._id] = override;
              }

              return;
          }

          word.builtIn = false;
          userWords.push(cloneDataValue(word));
      });

      this.builtInWords.forEach(canonical => {
          const wordId = this.getWordId(canonical);

          if (!currentById.has(wordId)) {
              overrides[wordId] = {
                  _deleted: true,
                  updatedAt: new Date().toISOString()
              };
          }
      });

      this.userWords = userWords;
      this.wordOverrides = overrides;

      return this.notifyDataChanged(this.persistSeparatedWordData());
  },
  notifyDataChanged(pending) {
      Promise.resolve(pending).then(() => ZhongriHooks.emit('study:data-changed'), () => {});
      return pending;
  },
  saveFolders() {
      return this.notifyDataChanged(this.writeStorageValue('myFolders_v3', this.folders));
  },
  saveFolderLangs() {
      return this.notifyDataChanged(this.writeStorageValue('myFolderLangs', this.folderLangs));
  },
  saveStars() {
      return this.notifyDataChanged(this.writeStorageValue('starredWords', this.stars));
  },
  saveRecords() {
      return this.notifyDataChanged(this.writeStorageValue('studyRecords', this.records));
  },
  saveFsrs() {
      return this.notifyDataChanged(Promise.all([
          this.writeStorageValue('fsrsCards_v1', this.fsrsCards),
          this.writeStorageValue('fsrsReviewLogs_v1', this.fsrsReviewLogs.slice(-500))
      ]));
  },
  recordFsrsReview({ word, dimension, rating = 'good', source = 'study', now = new Date() } = {}) {
      if (!word || !globalThis.ZhongriFsrsScheduler) return null;
      const language = word.lang || 'ja';
      const normalizedDimension = globalThis.ZhongriFsrsScheduler.dimensionFor(language, dimension);
      const cardKey = globalThis.ZhongriFsrsScheduler.key(this.getWordId(word), language, normalizedDimension);
      const previous = this.fsrsCards[cardKey] || null;
      const result = globalThis.ZhongriFsrsScheduler.review(previous, rating, now);
      this.fsrsCards[cardKey] = result.card;
      this.fsrsReviewLogs.push({
          key: cardKey,
          wordId: this.getWordId(word),
          lang: language,
          dimension: normalizedDimension,
          source,
          rating: result.log.rating,
          review: result.log.review,
          due: result.card.due
      });
      if (this.fsrsReviewLogs.length > 600) {
          this.fsrsReviewLogs = this.fsrsReviewLogs.slice(-500);
      }
      this.saveFsrs().catch(error => console.warn('[FSRS] 保存失败', error));
      return result;
  },
  getDueFsrsCards(now = new Date(), language = this.getCurrentLang()) {
      const dueKeys = globalThis.ZhongriFsrsScheduler
          ? globalThis.ZhongriFsrsScheduler.getDueCards(this.fsrsCards, now)
          : [];
      if (!dueKeys.length) return [];
      const wordById = new Map();
      for (const word of this.db) {
          wordById.set(this.getWordId(word), word);
      }
      return dueKeys.map(key => {
          const parts = key.split(':');
          const word = wordById.get(parts[1]) || null;
          return word && (word.lang || 'ja') === language
              ? { key, word, dimension: parts.slice(2).join(':') }
              : null;
      }).filter(Boolean);
  },
  
  checkFilter(w, filterName) {
      if (!filterName || filterName === 'all') return true;
      const st = this.getClearState(w);

      if (filterName === 'virtual_starred') return this.isStarred(w);
      // 统一三杠判断：日语和英语均用 kanji + kana + meaning
      if (filterName === 'virtual_cleared') {
          return st.kanji && st.kana && st.meaning;
      }
      if (filterName === 'virtual_uncleared') {
          return !(st.kanji && st.kana && st.meaning);
      }
      if (filterName === 'virtual_know_kanji') return st.kanji;
      if (filterName === 'virtual_know_kana') return st.kana;
      if (filterName === 'virtual_know_meaning') return st.meaning;
      if (filterName === 'virtual_miss_kanji') return !st.kanji;
      if (filterName === 'virtual_miss_kana') return !st.kana;
      if (filterName === 'virtual_miss_meaning') return !st.meaning;

      const examLevel = EXAM_BOOK_LEVELS[filterName];
      if (examLevel) {
          const lang = w.lang === 'en' ? 'en' : 'ja';
          const level = normalizeWordLevel(w.level, lang);
          const tags = Array.isArray(w.tags) ? w.tags : [];
          return (
              w.folder === filterName ||
              level === examLevel ||
              tags.includes(examLevel)
          );
      }

      return w.folder === (filterName === 'default' ? '默认词库' : filterName);
  },

  getAvailableSourceScopes(lang = this.state.currentLangMode) {
      const targetLang = lang === 'en' ? 'en' : 'ja';
      const langWords = this.db.filter(word => (word.lang || 'ja') === targetLang);
      const candidates = [];
      const seen = new Set();
      const addCandidate = entry => {
          if (!entry || seen.has(entry.cat)) return;
          seen.add(entry.cat);
          candidates.push(entry);
      };

      addCandidate({
          cat: 'all',
          text: '全部词汇',
          icon: 'library_books',
          tone: 'library'
      });

      if (targetLang === 'en') {
          ['四级词汇', '六级词汇', '专升本词汇'].forEach(book => {
              addCandidate({
                  cat: book,
                  text: book,
                  icon: 'school',
                  tone: 'library'
              });
          });
      } else {
          addCandidate({
              cat: 'default',
              text: '默认词库',
              icon: 'library_books',
              tone: 'library'
          });
          ['N5 词汇', 'N4 词汇', 'N3 词汇', 'N2 词汇', 'N1 词汇'].forEach(book => {
              addCandidate({
                  cat: book,
                  text: book,
                  icon: 'school',
                  tone: 'library'
              });
          });
      }

      this.folders.forEach(folder => {
          if ((this.folderLangs[folder] || 'ja') !== targetLang) return;
          const cat = folder === '默认词库' ? 'default' : folder;
          addCandidate({
              cat,
              text: folder,
              icon: folder === '默认词库' ? 'library_books' : 'folder',
              tone: 'library'
          });
      });

      return candidates
          .map(entry => {
              const words = entry.cat === 'all'
                  ? langWords
                  : langWords.filter(word => this.checkFilter(word, entry.cat));
              return { ...entry, words };
          })
          .filter(entry => entry.words.length > 0);
  },

  getStatusFilterOptions(lang = this.state.currentLangMode, { includeKnown = false } = {}) {
      const isEnglish = lang === 'en';
      const options = [
          { cat: 'all', text: '全部', shortText: '全部', icon: 'grid_view', tone: 'library' },
          { cat: 'virtual_starred', text: '收藏词汇', shortText: '收藏', icon: 'star', tone: 'favorite' },
          { cat: 'virtual_uncleared', text: '未通关', shortText: '未通关', icon: 'hourglass_empty', tone: 'review' },
          { cat: 'virtual_cleared', text: '完全通关', shortText: '完全通关', icon: 'workspace_premium', tone: 'review' },
          {
              cat: 'virtual_miss_kanji',
              text: isEnglish ? '未掌握拼写' : '未了解汉字',
              shortText: isEnglish ? '未掌握拼写' : '未了解汉字',
              icon: 'spellcheck',
              tone: 'weak'
          },
          {
              cat: 'virtual_miss_kana',
              text: isEnglish ? '未掌握听力' : '未了解读音',
              shortText: isEnglish ? '未掌握听力' : '未了解读音',
              icon: isEnglish ? 'headphones' : 'record_voice_over',
              tone: 'weak'
          },
          { cat: 'virtual_miss_meaning', text: '未了解释义', shortText: '未了解释义', icon: 'translate', tone: 'weak' }
      ];
      if (includeKnown) {
          options.push(
              {
                  cat: 'virtual_know_kanji',
                  text: isEnglish ? '已掌握拼写' : '已了解汉字',
                  shortText: isEnglish ? '已掌握拼写' : '已了解汉字',
                  icon: 'check_circle',
                  tone: 'review'
              },
              {
                  cat: 'virtual_know_kana',
                  text: isEnglish ? '已掌握听力' : '已了解读音',
                  shortText: isEnglish ? '已掌握听力' : '已了解读音',
                  icon: 'check_circle',
                  tone: 'review'
              },
              { cat: 'virtual_know_meaning', text: '已了解释义', shortText: '已了解释义', icon: 'check_circle', tone: 'review' }
          );
      }
      return options;
  },

  getAvailableWordSets() {
      const rawSets = globalThis.ZHONGRI_WORD_SETS;
      if (!rawSets || typeof rawSets !== 'object') return [];
      const rawMeta = globalThis.ZHONGRI_WORD_SET_META || {};
      if (this._wordSetCache?.source !== rawSets) {
          const map = new Map();
          const specs = [
              { id: 'highfreq690', defaultLabel: '高频词', icon: 'local_fire_department' },
              { id: 'exam600', defaultLabel: '真题词', icon: 'fact_check' },
              { id: 'must2287', defaultLabel: '必背词', icon: 'verified' }
          ];
          specs.forEach(spec => {
              const list = rawSets[spec.id];
              if (!Array.isArray(list) || list.length === 0) return;
              const wordSet = new Set(list.map(w => String(w || '').trim().toLowerCase()).filter(Boolean));
              const meta = rawMeta[spec.id] || {};
              map.set(spec.id, {
                  id: spec.id,
                  label: meta.label || spec.defaultLabel,
                  icon: spec.icon,
                  count: wordSet.size,
                  wordSet,
                  meta
              });
          });
          this._wordSetCache = { source: rawSets, map };
      }
      return [...this._wordSetCache.map.values()];
  },

  getSelectedWordSets(lang = this.state.currentLangMode) {
      if (lang !== 'en') return [];
      const available = this.getAvailableWordSets();
      if (!available.length) return [];
      let parsed = [];
      try {
          const raw = localStorage.getItem('lastWordSetFilter');
          if (raw) {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr)) parsed = arr;
          }
      } catch (_error) {}
      const selected = new Set(parsed.map(id => String(id || '').trim()));
      return available.map(item => item.id).filter(id => selected.has(id));
  },

  setSelectedWordSets(ids = []) {
      const available = this.getAvailableWordSets();
      const input = new Set((Array.isArray(ids) ? ids : []).map(id => String(id || '').trim()));
      const normalized = available.map(item => item.id).filter(id => input.has(id));
      if (normalized.length > 0) {
          localStorage.setItem('lastWordSetFilter', JSON.stringify(normalized));
      } else {
          localStorage.removeItem('lastWordSetFilter');
      }
      return normalized;
  },

  matchesWordSets(word, wordSetIds = this.getSelectedWordSets(this.state.currentLangMode)) {
      if (!Array.isArray(wordSetIds) || wordSetIds.length === 0) return true;
      const available = this.getAvailableWordSets();
      if (!available.length) return true;
      const key = String(word?.word || '').trim().toLowerCase();
      if (!key) return false;
      for (const opt of available) {
          if (wordSetIds.includes(opt.id) && opt.wordSet.has(key)) {
              return true;
          }
      }
      return false;
  },

  getScopedWords(lang = this.state.currentLangMode, sourceCat = 'all', statusCat = 'all') {
      const targetLang = lang === 'en' ? 'en' : 'ja';
      const activeWordSets = targetLang === 'en' ? this.getSelectedWordSets('en') : [];
      return this.db
          .map((w, i) => ({ w, i }))
          .filter(item => {
              if ((item.w.lang || 'ja') !== targetLang) return false;
              if (sourceCat && sourceCat !== 'all' && !this.checkFilter(item.w, sourceCat)) {
                  return false;
              }
              if (activeWordSets.length > 0 && !this.matchesWordSets(item.w, activeWordSets)) {
                  return false;
              }
              if (statusCat && statusCat !== 'all' && !this.checkFilter(item.w, statusCat)) {
                  return false;
              }
              return true;
          });
  },

  parseStudyScopeKey(rawKey, { mode = 'group', lang = this.state.currentLangMode } = {}) {
      const targetLang = lang === 'en' ? 'en' : 'ja';
      const defaultFolder = this.folders.find(f => (this.folderLangs[f] || 'ja') === targetLang)
          || (targetLang === 'en' ? '四级词汇' : '默认词库');
      const defaultSource = defaultFolder === '默认词库' ? 'default' : defaultFolder;
      const raw = String(rawKey || '').trim();

      if (mode === 'filter') {
          if (!raw) {
              return { source: defaultSource, status: 'all' };
          }
          if (raw.startsWith('scope|')) {
              const [, src, st] = raw.split('|');
              return {
                  source: src || 'all',
                  status: st && VIRTUAL_STATUS_FILTERS.has(st) ? st : 'all'
              };
          }
          if (VIRTUAL_STATUS_FILTERS.has(raw)) {
              return { source: 'all', status: raw };
          }
          return {
              source: raw === '默认词库' ? 'default' : raw,
              status: 'all'
          };
      }

      // mode === 'group'
      if (raw.startsWith('group|')) {
          const parts = raw.split('|');
          if (parts.length === 4) {
              const [, src, st, idxText] = parts;
              const idx = Number.parseInt(idxText, 10);
              if (src && Number.isInteger(idx) && idx >= 0) {
                  return {
                      source: src === '默认词库' ? 'default' : src,
                      status: st && VIRTUAL_STATUS_FILTERS.has(st) ? st : 'all',
                      groupIndex: idx
                  };
              }
          } else if (parts.length === 3) {
              const [, cat, idxText] = parts;
              const idx = Number.parseInt(idxText, 10);
              if (cat && Number.isInteger(idx) && idx >= 0) {
                  if (VIRTUAL_STATUS_FILTERS.has(cat)) {
                      return { source: 'all', status: cat, groupIndex: idx };
                  }
                  return {
                      source: cat === '默认词库' ? 'default' : cat,
                      status: 'all',
                      groupIndex: idx
                  };
              }
          }
      }

      return { source: defaultSource, status: 'all', groupIndex: 0 };
  },

  buildStudyGroupKey(source = 'all', status = 'all', groupIndex = 0) {
      const normalizedSource = source === '默认词库' ? 'default' : (source || 'all');
      const idx = Number.isInteger(groupIndex) && groupIndex >= 0 ? groupIndex : 0;
      if (!status || status === 'all' || !VIRTUAL_STATUS_FILTERS.has(status)) {
          return `group|${normalizedSource}|${idx}`;
      }
      return `group|${normalizedSource}|${status}|${idx}`;
  },

  getGroupClearStorageKey(groupKey, lang = this.state.currentLangMode) {
      const key = String(groupKey || '').trim();
      if (!key) return '';
      const normalizedLang = lang === 'en' ? 'en' : 'ja';
      if (key.startsWith('group|all|')) {
          return `${normalizedLang}:${key}`;
      }
      return key;
  },

  getGroupClearCount(groupKey, lang = this.state.currentLangMode) {
      const key = String(groupKey || '').trim();
      if (!key) return 0;
      const scopedKey = this.getGroupClearStorageKey(key, lang);
      if (Object.prototype.hasOwnProperty.call(this.mtGroupClears, scopedKey)) {
          return Number(this.mtGroupClears[scopedKey]) || 0;
      }
      // 兼容旧版无语种前缀的 group|all|* 仅回退给默认日语，避免串线到英语
      if (scopedKey !== key && (lang !== 'en')) {
          return Number(this.mtGroupClears[key]) || 0;
      }
      return 0;
  },

  incrementGroupClear(groupKey, lang = this.state.currentLangMode) {
      const scopedKey = this.getGroupClearStorageKey(groupKey, lang);
      if (!scopedKey) return 0;
      const next = this.getGroupClearCount(groupKey, lang) + 1;
      this.mtGroupClears[scopedKey] = next;
      return next;
  },

  buildFilterScopeValue(source = 'all', status = 'all') {
      const normalizedSource = source === '默认词库' ? 'default' : (source || 'all');
      if (!status || status === 'all' || !VIRTUAL_STATUS_FILTERS.has(status)) {
          return normalizedSource;
      }
      if (normalizedSource === 'all') {
          return status;
      }
      return `scope|${normalizedSource}|${status}`;
  },

  formatScopeLabel(source = 'all', status = 'all', lang = this.state.currentLangMode) {
      const sourceLabel =
          source === 'all'
              ? '全部词汇'
              : source === 'default'
                  ? '默认词库'
                  : source;
      const parts = [sourceLabel];
      if (lang === 'en') {
          const activeIds = this.getSelectedWordSets('en');
          if (activeIds.length > 0) {
              const labelById = new Map(this.getAvailableWordSets().map(item => [item.id, item.label]));
              const wordSetLabel = activeIds.map(id => labelById.get(id) || id).join('+');
              if (wordSetLabel) parts.push(wordSetLabel);
          }
      }
      if (status && status !== 'all') {
          const statusOption = this.getStatusFilterOptions(lang, { includeKnown: true })
              .find(opt => opt.cat === status);
          parts.push(statusOption ? statusOption.shortText : status);
      }
      return parts.join(' · ');
  },

  saveClears() {
      return this.notifyDataChanged(Promise.all([
          this.writeStorageValue('mtGroupClears_v3', this.mtGroupClears),
          this.writeStorageValue('mtWordClears_v3', this.mtWordClears)
      ]));
  },
  
    updateFilteredDb(searchQuery, currentFilter) {
      this.state.filteredDb = this.db.map((w, idx) => ({w, idx})).filter(item => {
          if ((item.w.lang || 'ja') !== Model.state.currentLangMode) return false;
          let matchFolder = currentFilter === 'all' ? true : this.checkFilter(item.w, currentFilter);
          let matchSearch = !searchQuery ||
                            item.w.word.toLowerCase().includes(searchQuery) ||
                            (item.w.kana || '').toLowerCase().includes(searchQuery) ||
                            (item.w.phonetic || '').toLowerCase().includes(searchQuery) ||
                            item.w.meaning.toLowerCase().includes(searchQuery);
          return matchFolder && matchSearch;
      });
      ZhongriHooks.emit('wordbank:filtered', { searchQuery, currentFilter });
  },


  parseLocalDate(value) {
      if (value instanceof Date) {
          return Number.isNaN(value.getTime()) ? null : new Date(value.getFullYear(), value.getMonth(), value.getDate());
      }
      const text = String(value || '').trim();
      const match = text.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})(?:日)?$/);
      if (match) {
          return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      }
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  },

  formatLocalDateKey(date) {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  getStudiedDateSet() {
      const dates = new Set();
      (this.records || []).forEach(r => {
          if (!r || (r.type !== 'daily_punch' && r.type !== 'pendulum') || !r.date) return;
          const parsed = this.parseLocalDate(r.date);
          if (parsed) dates.add(this.formatLocalDateKey(parsed));
      });
      (this.fsrsReviewLogs || []).forEach(log => {
          if (!log?.review) return;
          const parsed = this.parseLocalDate(log.review);
          if (parsed) dates.add(this.formatLocalDateKey(parsed));
      });
      return dates;
  },

  calculateStats() {
      const studiedKeys = this.getStudiedDateSet();
      const uniqueDates = [...studiedKeys]
          .map(key => this.parseLocalDate(key))
          .filter(Boolean)
          .sort((a, b) => b.getTime() - a.getTime());
      const totalDays = uniqueDates.length;
      let streak = 0;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      for (let i = 0; i < uniqueDates.length; i++) {
          const d = uniqueDates[i];
          const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
          if (diff < 0) continue;
          if (streak === 0 && diff > 1) break;
          if (streak > 0) {
              const prevD = uniqueDates[i - 1];
              if (Math.round((prevD.getTime() - d.getTime()) / 86400000) > 1) break;
          }
          streak++;
      }
      return { totalDays, streak };
  }
};

const Hardware = {
  audioCtx: null, jaVoiceCache: null, enVoiceCache: null, chargeOsc: null, chargeGain: null, _currentAudio: null,
  init() {
    HAPTICS.install();
    try {
        if (window.speechSynthesis) {
          let loadVoice = () => { this.jaVoiceCache = window.speechSynthesis.getVoices().find(v => v.lang.includes('ja') || v.lang.includes('JP')); };
          loadVoice();
          if (speechSynthesis.onvoiceschanged !== undefined) speechSynthesis.onvoiceschanged = loadVoice;
        }
    } catch(e) {}
  },
  haptic(type, options) {
    return HAPTICS.trigger(type, options);
  },
  hapticChargeTick(progress) {
    return typeof HAPTICS.triggerChargeTick === 'function'
      ? HAPTICS.triggerChargeTick(progress)
      : HAPTICS.trigger('tap');
  },
  vibrate(pattern, options) {
    return HAPTICS.triggerLegacy(pattern, options);
  },
  playSound(type, { haptic = true } = {}) {
    if (haptic) {
        const scenario = typeof haptic === 'string'
            ? haptic
            : (type === 'success' || type === 'error' ? type : 'tap');
        this.haptic(scenario);
    }
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        if (!this.audioCtx) this.audioCtx = new AudioContext();
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        const osc = this.audioCtx.createOscillator(); const gain = this.audioCtx.createGain();
        osc.connect(gain); gain.connect(this.audioCtx.destination);
        const now = this.audioCtx.currentTime;
        if (type === 'click') {
          osc.type = 'sine'; osc.frequency.setValueAtTime(800, now); osc.frequency.exponentialRampToValueAtTime(100, now + 0.05);
          gain.gain.setValueAtTime(0.3, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
          osc.start(now); osc.stop(now + 0.05);
        } else if (type === 'success') {
          osc.type = 'triangle'; osc.frequency.setValueAtTime(523.25, now); osc.frequency.setValueAtTime(783.99, now + 0.2); osc.frequency.setValueAtTime(1046.50, now + 0.3);
          gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.2, now + 0.05); gain.gain.linearRampToValueAtTime(0, now + 0.6);   
          osc.start(now); osc.stop(now + 0.6);
        } else if (type === 'error') {
          osc.type = 'sawtooth'; osc.frequency.setValueAtTime(150, now); osc.frequency.exponentialRampToValueAtTime(80, now + 0.15);
          gain.gain.setValueAtTime(0.3, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
          osc.start(now); osc.stop(now + 0.15);
        } else if (type === 'key_type') {
          if (!SETTINGS_STORE.getBool('typingKeySound')) return;
          osc.type = 'triangle'; osc.frequency.setValueAtTime(1180, now); osc.frequency.exponentialRampToValueAtTime(320, now + 0.024);
          gain.gain.setValueAtTime(0.11, now); gain.gain.exponentialRampToValueAtTime(0.004, now + 0.024);
          osc.start(now); osc.stop(now + 0.024);
        } else if (type === 'key_wrong') {
          if (!SETTINGS_STORE.getBool('typingKeySound')) return;
          osc.type = 'sawtooth'; osc.frequency.setValueAtTime(185, now); osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
          gain.gain.setValueAtTime(0.18, now); gain.gain.exponentialRampToValueAtTime(0.008, now + 0.09);
          osc.start(now); osc.stop(now + 0.09);
        }
    } catch(e) {}
  },
  playChargeSound() {
      try {
          if (this.chargeOsc) this.stopChargeSound();
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!this.audioCtx) this.audioCtx = new AudioContext();
          if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
          this.chargeOsc = this.audioCtx.createOscillator();
          this.chargeGain = this.audioCtx.createGain();
          this.chargeOsc.connect(this.chargeGain);
          this.chargeGain.connect(this.audioCtx.destination);
          let now = this.audioCtx.currentTime;
          this.chargeOsc.type = 'sine';
          this.chargeOsc.frequency.setValueAtTime(100, now);
          this.chargeOsc.frequency.exponentialRampToValueAtTime(800, now + 1.5); 
          this.chargeGain.gain.setValueAtTime(0, now);
          this.chargeGain.gain.linearRampToValueAtTime(0.2, now + 0.2); 
          this.chargeGain.gain.linearRampToValueAtTime(0.5, now + 1.5); 
          this.chargeOsc.start(now);
      } catch(e) {}
  },
  stopChargeSound() {
      try {
          if(this.chargeOsc && this.chargeGain) {
              let now = this.audioCtx.currentTime;
              this.chargeGain.gain.cancelScheduledValues(now);
              this.chargeGain.gain.setValueAtTime(this.chargeGain.gain.value, now);
              this.chargeGain.gain.linearRampToValueAtTime(0, now + 0.1);
              this.chargeOsc.stop(now + 0.1);
              this.chargeOsc = null;
          }
      } catch(e) {}
  },
  playDingDong() {
      try {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!this.audioCtx) this.audioCtx = new AudioContext();
          if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
          let osc1 = this.audioCtx.createOscillator(); let gain1 = this.audioCtx.createGain();
          let osc2 = this.audioCtx.createOscillator(); let gain2 = this.audioCtx.createGain();
          osc1.connect(gain1); gain1.connect(this.audioCtx.destination);
          osc2.connect(gain2); gain2.connect(this.audioCtx.destination);
          
          let now = this.audioCtx.currentTime;
          osc1.type = 'sine'; osc1.frequency.setValueAtTime(880, now); 
          gain1.gain.setValueAtTime(0, now); gain1.gain.linearRampToValueAtTime(0.3, now + 0.02); gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
          osc1.start(now); osc1.stop(now + 0.3);
          
          osc2.type = 'sine'; osc2.frequency.setValueAtTime(659.25, now + 0.15); 
          gain2.gain.setValueAtTime(0, now + 0.15); gain2.gain.linearRampToValueAtTime(0.3, now + 0.17); gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
          osc2.start(now + 0.15); osc2.stop(now + 0.6);
      } catch(e) {}
  },
_audioEpoch: 0,
_chainTimer: null,
_localTtsTimer: null,
_currentAudioUrl: null,
_ttsAbortController: null,
clearCurrentAudio() {
        if (this._ttsAbortController) {
            try { this._ttsAbortController.abort(); } catch (_e) {}
            this._ttsAbortController = null;
        }
        if (this._localTtsTimer) {
            clearTimeout(this._localTtsTimer);
            this._localTtsTimer = null;
        }
        if (this._currentAudio) {
            const audio = this._currentAudio;
            this._currentAudio = null;
            audio.oncanplaythrough = null;
            audio.onended = null;
            audio.onerror = null;
            try { audio.pause(); } catch (_e) {}
            try { audio.removeAttribute?.('src'); } catch (_e) {}
        }
        if (this._currentAudioUrl) {
            try { URL.revokeObjectURL(this._currentAudioUrl); } catch (_e) {}
            this._currentAudioUrl = null;
        }
    },
stopAllAudio() {
        this._audioEpoch = (this._audioEpoch || 0) + 1;
        if (this._chainTimer) {
            clearTimeout(this._chainTimer);
            this._chainTimer = null;
        }
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        this.clearCurrentAudio();
    },
isSpeechUnlocked: false,
      unlockSpeech() {

    try { 
        if (!window.speechSynthesis) return;
        if (!this.jaVoiceCache) {
            let voices = window.speechSynthesis.getVoices();
            this.jaVoiceCache = voices.find(v => v.lang.includes('ja') || v.lang.includes('JP'));
        }
        if (this.isSpeechUnlocked) return;
        let unlock = new SpeechSynthesisUtterance(''); 
        unlock.volume = 0; 
        window.speechSynthesis.speak(unlock); 
        this.isSpeechUnlocked = true; 
    } catch(e) {}
},
getSpeechRate(isSentence = false, engine = 'azure') {
    const raw = Number.parseFloat(localStorage.getItem('ttsRate') || '1');
    const multiplier = Number.isFinite(raw) && raw >= 0.5 && raw <= 1.5 ? raw : 1;
    const base = engine === 'local'
        ? (isSentence ? 0.8 : 0.85)
        : (isSentence ? 0.82 : 0.9);
    return Math.min(1.5, Math.max(0.55, Number((base * multiplier).toFixed(2))));
},

fallbackLocalTTS(text, isSentence = false, onComplete = null, lang = 'ja-JP', expectedEpoch = null) {
    if (!window.speechSynthesis) {
        if (onComplete) onComplete();
        return;
    }
    if (this._localTtsTimer) {
        clearTimeout(this._localTtsTimer);
        this._localTtsTimer = null;
    }
    const targetEpoch = expectedEpoch ?? this._audioEpoch;

    this._localTtsTimer = setTimeout(() => {
        this._localTtsTimer = null;
        if (this._audioEpoch !== targetEpoch) return;
        let msg = new SpeechSynthesisUtterance(text);
        msg.lang = lang;
        msg.rate = this.getSpeechRate(isSentence, 'local');
        
        let voices = window.speechSynthesis.getVoices();
        if (lang === 'en-US') {
            if (!this.enVoiceCache) this.enVoiceCache = voices.find(v => v.lang.includes('en') && (v.lang.includes('US') || v.lang.includes('GB')));
            if (this.enVoiceCache) msg.voice = this.enVoiceCache;
        } else if (lang === 'zh-CN') {
            if (!this.zhVoiceCache) this.zhVoiceCache = voices.find(v => v.lang.includes('zh') || v.lang.includes('CN'));
            if (this.zhVoiceCache) msg.voice = this.zhVoiceCache;
        } else {
            if (!this.jaVoiceCache) this.jaVoiceCache = voices.find(v => v.lang.includes('ja') || v.lang.includes('JP'));
            if (this.jaVoiceCache) msg.voice = this.jaVoiceCache;
        }
        
        if (onComplete) {
            msg.onend = () => { if (this._audioEpoch === targetEpoch) onComplete(); };
            msg.onerror = () => { if (this._audioEpoch === targetEpoch) onComplete(); };
        }
        
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        window.speechSynthesis.speak(msg);
    }, 50);
},


// Helper: speak the appropriate text for a word based on its language
speakWord(w, btnEl, opts = {}) {
    if (!w) return;
    const isEnglish = w.lang === 'en';
    const text = isEnglish
        ? (w.word || '')
        : ((w.kana || w.word || '').replace(/[【】\[\]()]/g, '').split(/[\/／]/)[0]);
    this.speakText(text, btnEl, isEnglish ? 'en' : 'ja', opts);
},

speakWordWithChain(w, btnEl = null, { mode = '', isWordVisible = true } = {}) {
    if (!w) return;
    const shouldChain = Boolean(
        VISIBLE_TYPING &&
        VISIBLE_TYPING.shouldChainFirstSentence({
            autoPlayFirstSentence: SETTINGS_STORE.getBool('autoPlayFirstSentence'),
            mode,
            isWordVisible,
            exampleText: w.example || '',
            alreadyPlayed: false
        })
    );
    if (!shouldChain) {
        this.speakWord(w, btnEl);
        return;
    }
    const firstSentence = VISIBLE_TYPING.extractFirstExampleText(w.example || '');
    const startEpoch = (this._audioEpoch || 0) + 1;
    this._audioEpoch = startEpoch;
    this.speakWord(w, btnEl, {
        preserveEpoch: true,
        onEnd: () => {
            if (this._audioEpoch !== startEpoch || !firstSentence) return;
            this._chainTimer = setTimeout(() => {
                this._chainTimer = null;
                if (this._audioEpoch !== startEpoch) return;
                this.speakText(firstSentence, null, w.lang === 'en' ? 'en' : 'ja', { preserveEpoch: true });
            }, 220);
        }
    });
},

async speakText(text, btnEl = null, lang = 'ja', opts = {}) {
  let isSentence = false;
  let myEpoch = this._audioEpoch || 0;
  let ttsLang = lang === 'en' ? 'en-US' : (lang === 'zh' ? 'zh-CN' : 'ja-JP');
  let revertBtn = () => {};
  let finishAll = () => {};
  try {
      if (typeof text !== 'string' || text.trim() === '') return;
      if (!opts.preserveEpoch) {
          this._audioEpoch = (this._audioEpoch || 0) + 1;
          if (this._chainTimer) {
              clearTimeout(this._chainTimer);
              this._chainTimer = null;
          }
      }
      myEpoch = this._audioEpoch;
      const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this.clearCurrentAudio();
            
      let iconEl = null; let originalIcon = '';
      if (btnEl) {
          btnEl.classList.add('speaker-loading');
          iconEl = btnEl.classList.contains('material-symbols-rounded') ? btnEl : btnEl.querySelector('.material-symbols-rounded');
          if (iconEl) { originalIcon = iconEl.innerText; iconEl.innerText = 'spa'; }
      }

      revertBtn = () => { if (btnEl) { btnEl.classList.remove('speaker-loading'); if (iconEl) iconEl.innerText = originalIcon || 'volume_up'; } };
      finishAll = () => { revertBtn(); if (onEnd && this._audioEpoch === myEpoch) onEnd(); };

      isSentence = text.length > 12 || /[。？！，、]/.test(text);
      let engine = localStorage.getItem('ttsEngine') || 'azure';
      if (engine === 'microsoft') engine = 'azure';
      ttsLang = lang === 'en' ? 'en-US' : (lang === 'zh' ? 'zh-CN' : 'ja-JP');

      let fallbackTriggered = false;
      const triggerFallbackOnce = () => {
          if (fallbackTriggered) return;
          fallbackTriggered = true;
          revertBtn();
          if (this._audioEpoch !== myEpoch) return;
          this.fallbackLocalTTS(text, isSentence, finishAll, ttsLang, myEpoch);
      };

      if (
          engine === 'local' ||
          (engine === 'youdao' && isSentence) ||
          (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) {
          this.fallbackLocalTTS(text, isSentence, finishAll, ttsLang, myEpoch);
          return;
      }

      if (engine === 'youdao') {
          const langParam = lang === 'en' ? 'eng' : (lang === 'zh' ? 'zh' : 'jap');
          const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(text)}&le=${langParam}`;
          const audio = new Audio(url);
          audio.playbackRate = this.getSpeechRate(isSentence, 'youdao');
          audio.oncanplaythrough = revertBtn;
          audio.onended = () => { if (this._audioEpoch === myEpoch) finishAll(); };
          audio.onerror = triggerFallbackOnce;
          this._currentAudio = audio;
          audio.play().catch(triggerFallbackOnce);
          return;
      }

      if (engine === 'azure') {
          const workerUrl = "https://ibka.moyu54433.workers.dev/v1/audio/speech";
          let voice = 'ja-JP-NanamiNeural';
          if (lang === 'en') voice = 'en-US-AriaNeural';
          if (lang === 'zh') voice = 'zh-CN-XiaoxiaoNeural';

          const controller = typeof AbortController === 'function' ? new AbortController() : null;
          this._ttsAbortController = controller;
          const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
          let response;
          try {
              response = await fetch(workerUrl, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ model: "tts-1", input: text, voice: voice }),
                  ...(controller ? { signal: controller.signal } : {})
              });
          } finally {
              if (timeoutId) clearTimeout(timeoutId);
              if (this._ttsAbortController === controller) this._ttsAbortController = null;
          }

          if (!response.ok) throw new Error("Azure API 请求失败");
          const blob = await response.blob();
          if (this._audioEpoch !== myEpoch) {
              revertBtn();
              return;
          }

          this.clearCurrentAudio();
          const objectUrl = URL.createObjectURL(blob);
          const audio = new Audio(objectUrl);
          audio.playbackRate = this.getSpeechRate(isSentence, 'azure');
          audio.oncanplaythrough = revertBtn;
          audio.onended = () => {
              if (this._currentAudioUrl === objectUrl) {
                  URL.revokeObjectURL(objectUrl);
                  this._currentAudioUrl = null;
              }
              if (this._audioEpoch === myEpoch) finishAll();
          };
          audio.onerror = () => {
              if (this._currentAudioUrl === objectUrl) {
                  URL.revokeObjectURL(objectUrl);
                  this._currentAudioUrl = null;
              }
              triggerFallbackOnce();
          };
          this._currentAudio = audio;
          this._currentAudioUrl = objectUrl;
          audio.play().catch(() => {
              if (this._currentAudioUrl === objectUrl) {
                  URL.revokeObjectURL(objectUrl);
                  this._currentAudioUrl = null;
              }
              triggerFallbackOnce();
          });
          return;
      }

      this.fallbackLocalTTS(text, isSentence, finishAll, ttsLang, myEpoch);
  } catch(e) {
      revertBtn();
      if (this._audioEpoch !== myEpoch) return;
      console.warn("[TTS] 在线引擎失效，降级为本地发音", e);
      this.fallbackLocalTTS(text, isSentence, finishAll, ttsLang, myEpoch);
  }
}
};

/* TypeWords-Inspired Visible-Word Keyboard Typing & Single-Card Display Policy Controller */
const VisibleTypingUI = {
    session: null,
    word: null,
    targetElId: null,
    displayMode: 'all',
    rootAlignment: null,
    _lastCompletedSegCount: 0,
    _lastSegStates: [],
    _stampedSegIndices: new Set(),
    _inkSegState: new Map(),
    _enteringGlossIndices: new Set(),
    _stampTimers: [],
    _replayTimers: [],
    _replayActive: false,
    _replaySkipCleanup: null,
    _replayOnDone: null,
    _hasPlayedReplayForWord: false,
    _isRepeatRound: false,
    _wordCompleteAnimated: false,
    _lastCompletedSegIndex: -1,
    _rootsCollapsed: false,
    _savedRootsDisplay: null,
    _interlinearKey: '',
    _segColNodes: null,
    _lastStatusHtml: '',
    _resizeHandler: null,
    _resizeTimer: null,
    _lastViewportBucket: '',
    _lastInterlinearMode: '',
    autoTimer: null,
    displayPolicy: STUDY_CARD_VM.createDisplayPolicyController(),
    _peeking: false,

    getRootPref(key, defaultValue = false) {
        const raw = SETTINGS_STORE.get(key);
        if (raw === null || raw === undefined) return Boolean(defaultValue);
        return raw === true || raw === 'true';
    },

    hasValidRootAlignment() {
        return Boolean(
            this.rootAlignment &&
            Array.isArray(this.rootAlignment.segments) &&
            this.rootAlignment.segments.length >= 2 &&
            SETTINGS_STORE.getBool('showRoots')
        );
    },

    _isInterlinearActive() {
        return Boolean(
            this.targetElId === 'w-word' &&
            this.hasValidRootAlignment() &&
            this.getRootPref('typingRootStamp', true)
        );
    },

    _getViewportWidth() {
        return typeof window !== 'undefined' && Number.isFinite(window.innerWidth)
            ? window.innerWidth
            : 1280;
    },

    _getViewportBucket(width) {
        if (width < 390) return 'xs';
        if (width < 420) return 'sm';
        return 'lg';
    },

    _getInterlinearMode() {
        const segCount = this.rootAlignment?.segments?.length || 0;
        const viewportWidth = this._getViewportWidth();
        return VISIBLE_TYPING.resolveInterlinearMode({ segCount, viewportWidth });
    },

    _bindResizeListener() {
        if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
        this._unbindResizeListener();
        const width = this._getViewportWidth();
        this._lastViewportBucket = this._getViewportBucket(width);
        this._lastInterlinearMode = this._getInterlinearMode();
        this._resizeHandler = () => {
            if (this._resizeTimer) clearTimeout(this._resizeTimer);
            this._resizeTimer = setTimeout(() => {
                this._resizeTimer = null;
                if (!this.session || !this.targetElId) return;
                const nextWidth = this._getViewportWidth();
                const nextBucket = this._getViewportBucket(nextWidth);
                const nextMode = this._getInterlinearMode();
                if (nextBucket !== this._lastViewportBucket || nextMode !== this._lastInterlinearMode) {
                    this._lastViewportBucket = nextBucket;
                    this._lastInterlinearMode = nextMode;
                    this.render();
                }
            }, 120);
        };
        window.addEventListener('resize', this._resizeHandler);
    },

    _unbindResizeListener() {
        if (this._resizeTimer) {
            clearTimeout(this._resizeTimer);
            this._resizeTimer = null;
        }
        if (this._resizeHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', this._resizeHandler);
        }
        this._resizeHandler = null;
    },

    _setRootsCollapsed(collapsed) {
        const rootsEl = document.getElementById('w-roots');
        if (!rootsEl) {
            if (!collapsed) {
                this._rootsCollapsed = false;
                this._savedRootsDisplay = null;
            }
            return;
        }
        if (collapsed) {
            if (!this._rootsCollapsed) {
                this._savedRootsDisplay = rootsEl.style.display;
                this._rootsCollapsed = true;
            }
            rootsEl.classList.add('vt-roots-collapsed');
            rootsEl.hidden = true;
            rootsEl.style.display = 'none';
            return;
        }
        rootsEl.classList.remove('vt-roots-collapsed');
        rootsEl.hidden = false;
        if (this._rootsCollapsed) {
            rootsEl.style.display = this._savedRootsDisplay ?? '';
            this._rootsCollapsed = false;
            this._savedRootsDisplay = null;
        }
    },

    _clearStampTimers() {
        this._stampTimers.forEach(id => clearTimeout(id));
        this._stampTimers = [];
        this._replayTimers.forEach(id => clearTimeout(id));
        this._replayTimers = [];
        this._inkSegState.clear();
        this._enteringGlossIndices.clear();
        if (typeof this._replaySkipCleanup === 'function') {
            this._replaySkipCleanup();
            this._replaySkipCleanup = null;
        }
        this._replayActive = false;
        this._replayOnDone = null;
        const wordEl = this.targetElId ? document.getElementById(this.targetElId) : document.getElementById('w-word');
        if (wordEl) {
            wordEl.classList.remove('vt-replaying');
            wordEl.querySelectorAll('.vt-seg-col').forEach(node => {
                node.classList.remove('is-replay-lit', 'is-replay-done', 'is-ink-peak', 'is-ink-fade');
            });
        }
        const braceEl = document.getElementById('vt-brace-wrap');
        if (braceEl) braceEl.classList.remove('is-replay-sweep');
    },

    _cleanupInterlinearDom() {
        const braceEl = document.getElementById('vt-brace-wrap');
        if (braceEl) braceEl.remove();
        const focusEl = document.getElementById('vt-gloss-focus');
        if (focusEl) focusEl.remove();
        const wordEl = document.getElementById('w-word');
        if (wordEl) {
            wordEl.classList.remove('vt-interlinear', 'vt-interlinear-focus', 'vt-replaying');
        }
        const meaningEl = document.getElementById('w-meaning');
        if (meaningEl) meaningEl.classList.remove('vt-meaning-lift');
        const statusRow = document.getElementById('vt-status-row');
        if (statusRow) statusRow.classList.remove('vt-status-afterglow');
        this._interlinearKey = '';
        this._segColNodes = null;
    },

    isEnabled() {
        if (!VISIBLE_TYPING) return false;
        const pref = SETTINGS_STORE.get('studyVisibleTyping') || 'auto';
        if (pref === 'off') return false;
        if (pref === 'on') return true;
        if (typeof window === 'undefined') return false;
        const finePointer = typeof window.matchMedia === 'function'
            && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        return Boolean(finePointer || window.innerWidth >= 900);
    },

    clearTimers() {
        if (this.autoTimer) {
            clearTimeout(this.autoTimer);
            this.autoTimer = null;
        }
    },

    resetRoundState({ isRepeat = false } = {}) {
        if (!this.session) return false;
        this.clearTimers();
        this._clearStampTimers();
        const braceWrap = document.getElementById('vt-brace-wrap');
        if (braceWrap) braceWrap.classList.remove('is-complete', 'is-replay-sweep');
        const meaningEl = document.getElementById('w-meaning');
        if (meaningEl) meaningEl.classList.remove('vt-meaning-lift');
        const statusRow = document.getElementById('vt-status-row');
        if (statusRow) statusRow.classList.remove('vt-status-afterglow');
        this._isRepeatRound = Boolean(isRepeat);
        this._lastCompletedSegCount = 0;
        this._lastSegStates = [];
        this._stampedSegIndices = new Set();
        this._wordCompleteAnimated = false;
        this._lastCompletedSegIndex = -1;
        this.session.resetForNextRepeat();
        this.render();
        return true;
    },

    detach() {
        this.clearTimers();
        this._unbindResizeListener();
        this._clearStampTimers();
        this._cleanupInterlinearDom();
        this._setRootsCollapsed(false);
        this.session = null;
        this.word = null;
        this.targetElId = null;
        this.displayMode = 'all';
        this.rootAlignment = null;
        this._lastCompletedSegCount = 0;
        this._lastSegStates = [];
        this._stampedSegIndices = new Set();
        this._hasPlayedReplayForWord = false;
        this._isRepeatRound = false;
        this._wordCompleteAnimated = false;
        this._lastCompletedSegIndex = -1;
        const statusRow = document.getElementById('vt-status-row');
        if (statusRow) {
            statusRow.classList.add('hidden');
            statusRow.classList.remove('vt-status-afterglow');
            if (statusRow.innerHTML !== '') statusRow.innerHTML = '';
        }
        this._lastStatusHtml = '';
        const rootsEl = document.getElementById('w-roots');
        if (rootsEl) {
            rootsEl.querySelectorAll('.root-capsule').forEach(node => {
                node.classList.remove('is-typing-pending', 'is-typing-active', 'is-typing-done', 'is-typing-wrong');
            });
        }
        const card = document.getElementById('flash-card');
        if (card) card.removeAttribute('data-typing-active');
    },

    attach(w, { mode = '', displayMode = 'all', forceRoteFull = false } = {}) {
        this.detach();
        if (!w || !this.isEnabled()) return false;
        const supportedMode = mode === 'pendulum' || (mode === 'rote-learning' && (forceRoteFull || displayMode === 'all'));
        if (!supportedMode) return false;

        const isEnglish = w.lang === 'en';
        const targetVisible = displayMode === 'all' || (isEnglish ? displayMode === 'word' : displayMode === 'kana');
        if (!targetVisible) return false;

        const isMultiWord = isEnglish && typeof getEnglishPhraseMeta === 'function' && getEnglishPhraseMeta(w.word).isMultiWord;
        if (isEnglish && SETTINGS_STORE.getBool('skipPhraseSpell') && isMultiWord) {
            return false;
        }

        const targetText = VISIBLE_TYPING.resolveTargetText(w);
        if (!targetText) return false;

        this.word = w;
        this.targetElId = isEnglish ? 'w-word' : 'w-kana';
        this.displayMode = displayMode;
        const aligned = (isEnglish && !isMultiWord && w.roots && SETTINGS_STORE.getBool('showRoots'))
            ? VISIBLE_TYPING.alignWordToRoots(w.word, w.roots)
            : null;
        this.rootAlignment = (aligned && Array.isArray(aligned.segments) && aligned.segments.length >= 2) ? aligned : null;
        this._lastCompletedSegCount = 0;
        this._lastSegStates = [];
        this._stampedSegIndices = new Set();
        this._hasPlayedReplayForWord = false;
        this._isRepeatRound = false;
        this._wordCompleteAnimated = false;
        this._lastCompletedSegIndex = -1;
        this.session = VISIBLE_TYPING.createVisibleTypingSession({
            word: w,
            repeatTarget: SETTINGS_STORE.get('typingRepeatCount'),
            spaceCooldownTime: SETTINGS_STORE.get('spaceCooldownTime')
        });
        const card = document.getElementById('flash-card');
        if (card) card.setAttribute('data-typing-active', 'true');
        this._bindResizeListener();
        this.render();
        return true;
    },

    // 跟打路径专用：只认系统的「减弱动态效果」，不受 dataset.input 焦点策略影响
    // （全局 isMotionReduced() 在键盘输入时为 true，会让跟打动效完全失效）
    _isTypingMotionReduced() {
        return typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    },

    _playSegmentStamp(seg) {
        if (!seg) return;
        const reduced = this._isTypingMotionReduced();
        this._enteringGlossIndices.add(seg.index);

        const settleGlossTimer = setTimeout(() => {
            this._enteringGlossIndices.delete(seg.index);
            const entry = this._segColNodes?.find(item => item.seg.index === seg.index);
            const label = entry?.glossSlot?.querySelector('.vt-gloss-label');
            if (label) {
                label.classList.remove('is-entering');
                label.classList.add('is-settled');
            }
        }, 280);
        this._stampTimers.push(settleGlossTimer);

        if (reduced) return;

        // 60-260ms 段级渗墨 -> 680-1100ms 余韵退墨
        this._inkSegState.set(seg.index, 'peak');

        const fadeTimer = setTimeout(() => {
            if (this._inkSegState.get(seg.index) !== 'peak') return;
            this._inkSegState.set(seg.index, 'fade');
            const entry = this._segColNodes?.find(item => item.seg.index === seg.index);
            if (entry?.col) {
                entry.col.classList.remove('is-ink-peak');
                entry.col.classList.add('is-ink-fade');
            }
        }, 680);

        const clearInkTimer = setTimeout(() => {
            this._inkSegState.delete(seg.index);
            const entry = this._segColNodes?.find(item => item.seg.index === seg.index);
            if (entry?.col) {
                entry.col.classList.remove('is-ink-peak', 'is-ink-fade');
            }
        }, 1100);

        this._stampTimers.push(fadeTimer, clearInkTimer);
    },

    _ensureInterlinearNodes(el, snap, mode) {
        const wordKey = `${this.word?._id || this.word?.word || ''}:${snap.targetText}:${mode}`;
        let braceWrap = document.getElementById('vt-brace-wrap');
        if (!braceWrap) {
            braceWrap = document.createElement('div');
            braceWrap.id = 'vt-brace-wrap';
            braceWrap.className = 'vt-brace-wrap';
            braceWrap.setAttribute('aria-hidden', 'true');
            const rule = document.createElement('span');
            rule.className = 'vt-brace-rule';
            const node = document.createElement('span');
            node.className = 'vt-brace-node';
            node.textContent = '◆';
            braceWrap.appendChild(rule);
            braceWrap.appendChild(node);
            el.insertAdjacentElement('afterend', braceWrap);
        }

        let focusEl = document.getElementById('vt-gloss-focus');
        if (mode === 'compact-focus') {
            if (!focusEl) {
                focusEl = document.createElement('div');
                focusEl.id = 'vt-gloss-focus';
                focusEl.className = 'vt-gloss-focus';
                focusEl.setAttribute('aria-live', 'polite');
                el.insertAdjacentElement('afterend', focusEl);
            }
        } else if (focusEl) {
            focusEl.remove();
            focusEl = null;
        }

        if (this._interlinearKey === wordKey && Array.isArray(this._segColNodes)) {
            return { braceWrap, focusEl };
        }

        el.innerHTML = '';
        el.classList.add('vt-interlinear');
        el.classList.toggle('vt-interlinear-focus', mode === 'compact-focus');

        const segColNodes = this.rootAlignment.segments.map(seg => {
            const colorIdx = typeof seg.colorIdx === 'number' ? seg.colorIdx : (seg.index % 3);
            const segLen = Math.max(0, seg.end - seg.start);
            const col = document.createElement('span');
            col.className = `vt-seg-col vt-seg-${colorIdx}${segLen <= 2 ? ' is-short-seg' : ''}`;
            col.setAttribute('data-seg-index', String(seg.index));
            col.setAttribute('data-seg-color', String(colorIdx));

            const head = document.createElement('span');
            head.className = 'vt-seg-head';

            const charNodes = [];
            for (let i = seg.start; i < seg.end; i++) {
                const chSpan = document.createElement('span');
                chSpan.className = `vt-char vt-char-pending vt-seg-${colorIdx}`;
                chSpan.setAttribute('data-seg-color', String(colorIdx));
                chSpan.setAttribute('data-seg-index', String(seg.index));
                const ch = snap.charStates[i]?.char ?? '';
                chSpan.textContent = ch === ' ' ? '\u00A0' : ch;
                head.appendChild(chSpan);
                charNodes.push({ charIndex: i, node: chSpan });
            }

            const rule = document.createElement('span');
            rule.className = 'vt-seg-rule';
            rule.setAttribute('aria-hidden', 'true');
            const ruleFill = document.createElement('span');
            ruleFill.className = 'vt-seg-rule-fill';
            ruleFill.style.transform = 'scaleX(0)';
            rule.appendChild(ruleFill);

            const glossSlot = document.createElement('span');
            glossSlot.className = 'vt-gloss-slot';

            col.appendChild(head);
            col.appendChild(rule);
            col.appendChild(glossSlot);
            el.appendChild(col);

            return { seg, colorIdx, col, head, ruleFill, glossSlot, charNodes };
        });

        this._segColNodes = segColNodes;
        this._interlinearKey = wordKey;
        return { braceWrap, focusEl };
    },

    _updateGlossFocus(seg) {
        const focusEl = document.getElementById('vt-gloss-focus');
        if (!focusEl) return;
        if (!seg || this.displayMode !== 'all') {
            if (focusEl.className !== 'vt-gloss-focus') focusEl.className = 'vt-gloss-focus';
            if (focusEl.textContent !== '') focusEl.textContent = '';
            return;
        }
        const cIdx = typeof seg.colorIdx === 'number' ? seg.colorIdx : (seg.index % 3);
        const tokenText = String(seg.token || seg.text || '').trim();
        const meanText = String(seg.meaning || '').trim();
        const nextCls = `vt-gloss-focus vt-seg-${cIdx}`;
        const nextText = meanText ? `${tokenText} · ${meanText}` : tokenText;
        if (focusEl.className !== nextCls) focusEl.className = nextCls;
        if (focusEl.textContent !== nextText) focusEl.textContent = nextText;
    },

    _renderInterlinearWord(el, snap, segStates, segStatusMap, typedLen) {
        const mode = this._getInterlinearMode();
        const showGloss = this.displayMode === 'all';
        const { braceWrap, focusEl } = this._ensureInterlinearNodes(el, snap, mode);

        this._segColNodes.forEach(entry => {
            const { seg, colorIdx, col, ruleFill, glossSlot, charNodes } = entry;
            const status = segStatusMap.get(seg.index) || 'pending';
            if (status !== 'done') {
                this._enteringGlossIndices.delete(seg.index);
                this._inkSegState.delete(seg.index);
            }
            const inkState = this._inkSegState.get(seg.index);

            col.classList.toggle('is-pending', status === 'pending');
            col.classList.toggle('is-active', status === 'active');
            col.classList.toggle('is-done', status === 'done');
            col.classList.toggle('is-wrong', status === 'wrong');
            col.classList.toggle('is-ink-peak', inkState === 'peak');
            col.classList.toggle('is-ink-fade', inkState === 'fade');

            charNodes.forEach(({ charIndex, node }) => {
                const item = snap.charStates[charIndex];
                if (!item) return;
                let cls = item.status === 'correct'
                    ? 'vt-char vt-char-correct'
                    : (item.status === 'wrong' ? 'vt-char vt-char-wrong' : 'vt-char vt-char-pending');
                cls += ` vt-seg-${colorIdx}`;
                if (status === 'active' || status === 'wrong') cls += ' vt-seg-active';
                else if (status === 'done') cls += ' vt-seg-done';
                if (charIndex === typedLen && !snap.completed) cls += ' vt-char-current';
                if (node.className !== cls) node.className = cls;
                const txt = item.char === ' ' ? '\u00A0' : item.char;
                if (node.textContent !== txt) node.textContent = txt;
            });

            const ratio = VISIBLE_TYPING.getSegmentProgressRatio(seg, typedLen, { completed: snap.completed });
            ruleFill.style.transform = `scaleX(${Number(ratio.toFixed(4))})`;

            if (mode === 'compact-focus' || !showGloss) {
                if (glossSlot.children.length > 0 || glossSlot.textContent) {
                    glossSlot.innerHTML = '';
                }
            } else if (status === 'done') {
                const glossText = VISIBLE_TYPING.formatInterlinearGloss(seg.meaning, { compact: mode === 'compact' });
                if (glossText) {
                    const existingLabel = glossSlot.querySelector('.vt-gloss-label');
                    const isEntering = this._enteringGlossIndices.has(seg.index);
                    if (existingLabel && existingLabel.textContent === glossText) {
                        existingLabel.classList.toggle('is-entering', isEntering);
                        existingLabel.classList.toggle('is-settled', !isEntering);
                    } else {
                        glossSlot.innerHTML = '';
                        const label = document.createElement('span');
                        label.className = `vt-gloss-label${isEntering ? ' is-entering' : ' is-settled'}`;
                        label.textContent = glossText;
                        glossSlot.appendChild(label);
                    }
                } else if (glossSlot.children.length > 0 || glossSlot.textContent) {
                    glossSlot.innerHTML = '';
                }
            } else if (glossSlot.children.length > 0 || glossSlot.textContent) {
                glossSlot.innerHTML = '';
            }
        });

        if (mode === 'compact-focus' && focusEl) {
            if (!showGloss) {
                this._updateGlossFocus(null);
            } else {
                let activeFocusIdx = this._lastCompletedSegIndex;
                if (activeFocusIdx < 0 || segStatusMap.get(activeFocusIdx) !== 'done') {
                    activeFocusIdx = -1;
                    for (let i = this.rootAlignment.segments.length - 1; i >= 0; i--) {
                        const s = this.rootAlignment.segments[i];
                        if (segStatusMap.get(s.index) === 'done') {
                            activeFocusIdx = s.index;
                            break;
                        }
                    }
                }
                const focusSeg = activeFocusIdx >= 0
                    ? this.rootAlignment.segments.find(s => s.index === activeFocusIdx)
                    : null;
                this._updateGlossFocus(focusSeg);
            }
        }

        const allDone = Boolean(
            (snap && snap.completed) ||
            (segStates.length > 0 && segStates.every(s => s.status === 'done'))
        );
        if (allDone && !this._wordCompleteAnimated) {
            this._wordCompleteAnimated = true;
            if (braceWrap) braceWrap.classList.add('is-complete');
            const meaningEl = document.getElementById('w-meaning');
            if (meaningEl) meaningEl.classList.add('vt-meaning-lift');
            const statusRow = document.getElementById('vt-status-row');
            if (statusRow) statusRow.classList.add('vt-status-afterglow');
        }
    },

    _finishRootReplay({ skipped = false } = {}) {
        if (!this._replayActive) return;
        this._replayActive = false;
        this._replayTimers.forEach(id => clearTimeout(id));
        this._replayTimers = [];
        if (typeof this._replaySkipCleanup === 'function') {
            this._replaySkipCleanup();
            this._replaySkipCleanup = null;
        }
        const wordEl = document.getElementById('w-word');
        if (wordEl) {
            wordEl.classList.remove('vt-replaying');
            wordEl.querySelectorAll('.vt-seg-col').forEach(node => {
                node.classList.remove('is-replay-lit', 'is-replay-done');
            });
        }
        const braceWrap = document.getElementById('vt-brace-wrap');
        if (braceWrap) braceWrap.classList.remove('is-replay-sweep');
        const cb = this._replayOnDone;
        this._replayOnDone = null;
        if (typeof cb === 'function') cb({ skipped });
    },

    _playRootReplay(onDone) {
        if (
            this._hasPlayedReplayForWord ||
            !this._isInterlinearActive() ||
            !this.getRootPref('typingRootReplay', false)
        ) {
            return false;
        }

        const steps = VISIBLE_TYPING.buildRootReplaySteps(this.rootAlignment);
        if (!steps.length) return false;

        const wordEl = document.getElementById('w-word');
        if (!wordEl) return false;

        this._hasPlayedReplayForWord = true;
        this._replayActive = true;
        this._replayOnDone = typeof onDone === 'function' ? onDone : null;

        wordEl.classList.add('vt-replaying');
        wordEl.querySelectorAll('.vt-seg-col').forEach(node => {
            node.classList.remove('is-replay-lit', 'is-replay-done');
        });
        const braceWrap = document.getElementById('vt-brace-wrap');
        if (braceWrap) braceWrap.classList.remove('is-replay-sweep');

        const onSkip = (e) => {
            if (e && e.type === 'keydown' && (e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape')) {
                if (typeof e.preventDefault === 'function') e.preventDefault();
                if (typeof e.stopPropagation === 'function') e.stopPropagation();
                if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            }
            this._finishRootReplay({ skipped: true });
        };
        document.addEventListener('keydown', onSkip, true);
        document.addEventListener('pointerdown', onSkip, true);
        document.addEventListener('click', onSkip, true);
        this._replaySkipCleanup = () => {
            document.removeEventListener('keydown', onSkip, true);
            document.removeEventListener('pointerdown', onSkip, true);
            document.removeEventListener('click', onSkip, true);
        };

        const totalMs = Math.min(1800, steps[steps.length - 1]?.totalMs || 1800);
        steps.forEach(step => {
            const litTimer = setTimeout(() => {
                if (!this._replayActive) return;
                const col = wordEl.querySelector(`.vt-seg-col[data-seg-index="${step.index}"]`);
                if (col) col.classList.add('is-replay-lit');
                this._updateGlossFocus(step);
            }, step.delayMs);
            const settleTimer = setTimeout(() => {
                if (!this._replayActive) return;
                const col = wordEl.querySelector(`.vt-seg-col[data-seg-index="${step.index}"]`);
                if (col) {
                    col.classList.remove('is-replay-lit');
                    col.classList.add('is-replay-done');
                }
            }, step.delayMs + (step.holdMs || 300));
            this._replayTimers.push(litTimer, settleTimer);
        });

        const lastStep = steps[steps.length - 1];
        const sweepAt = Math.min(Math.max(0, totalMs - 400), lastStep.delayMs + (lastStep.holdMs || 300));
        const sweepTimer = setTimeout(() => {
            if (!this._replayActive) return;
            const brace = document.getElementById('vt-brace-wrap');
            if (brace) {
                brace.classList.remove('is-replay-sweep');
                void brace.offsetWidth;
                brace.classList.add('is-replay-sweep');
            }
        }, sweepAt);

        const endTimer = setTimeout(() => {
            this._finishRootReplay({ skipped: false });
        }, totalMs);
        this._replayTimers.push(sweepTimer, endTimer);
        return true;
    },

    render() {
        if (!this.session || !this.targetElId) return;
        const el = document.getElementById(this.targetElId);
        const statusRow = document.getElementById('vt-status-row');
        if (!el) return;

        const snap = this.session.getSnapshot();
        const typedLen = Array.from(snap.inputText).length;
        const alignment = this.rootAlignment;
        const segStates = alignment
            ? VISIBLE_TYPING.getMorphemeTypingStates(alignment, typedLen, { completed: snap.completed, hasWrong: snap.hasWrong })
            : [];
        const segStatusMap = new Map(segStates.map(s => [s.index, s.status]));

        const hasValidRoots = this.hasValidRootAlignment();
        const stampEnabled = this.getRootPref('typingRootStamp', true);
        const stampOnRepeat = this.getRootPref('typingRootStampOnRepeat', false);
        const interlinearActive = this._isInterlinearActive();

        // 跟打期间折叠 #w-roots；关闭开关或无有效词根时恢复显示
        this._setRootsCollapsed(interlinearActive);
        if (!interlinearActive && (this._interlinearKey || document.getElementById('vt-brace-wrap') || document.getElementById('vt-gloss-focus'))) {
            this._clearStampTimers();
            this._cleanupInterlinearDom();
        }

        const canStampNow = interlinearActive && VISIBLE_TYPING.shouldPlayRootStamp({
            isRepeat: this._isRepeatRound,
            stampEnabled,
            stampOnRepeat
        });
        const newlyDoneIndices = hasValidRoots
            ? VISIBLE_TYPING.getSegmentCompletionEvents(this._lastSegStates, segStates)
            : [];
        if (newlyDoneIndices.length > 0 && interlinearActive) {
            this._lastCompletedSegIndex = newlyDoneIndices[newlyDoneIndices.length - 1];
        }
        const freshCompleted = newlyDoneIndices.filter(segIdx => !this._stampedSegIndices.has(segIdx));

        if (freshCompleted.length > 0 && interlinearActive) {
            freshCompleted.forEach(segIdx => this._stampedSegIndices.add(segIdx));
            if (canStampNow) {
                if (!snap.completed) {
                    Hardware.haptic('selection');
                }
                freshCompleted.forEach(segIdx => {
                    const seg = alignment.segments.find(s => s.index === segIdx);
                    if (seg) this._playSegmentStamp(seg);
                });
            }
        }

        if (interlinearActive) {
            this._renderInterlinearWord(el, snap, segStates, segStatusMap, typedLen);
        } else {
            let html = '';
            snap.charStates.forEach((item, idx) => {
                if (alignment && idx > 0 && alignment.charToSegment[idx] !== alignment.charToSegment[idx - 1]) {
                    html += '<span class="vt-seg-gap" aria-hidden="true"></span>';
                }
                if (idx === typedLen && !snap.completed) {
                    if (snap.romajiBuffer) {
                        html += `<span class="vt-romaji-buffer">${escapeHTML(snap.romajiBuffer)}</span>`;
                    }
                    html += '<span class="vt-cursor" aria-hidden="true"></span>';
                }
                let cls = item.status === 'correct'
                    ? 'vt-char vt-char-correct'
                    : (item.status === 'wrong' ? 'vt-char vt-char-wrong' : 'vt-char vt-char-pending');
                let segAttr = '';
                if (alignment && alignment.charToSegment[idx] !== undefined) {
                    const segIdx = alignment.charToSegment[idx];
                    const colorIdx = segIdx % 3;
                    const segStatus = segStatusMap.get(segIdx) || 'pending';
                    cls += ` vt-seg-${colorIdx}`;
                    if (segStatus === 'active' || segStatus === 'wrong') cls += ' vt-seg-active';
                    else if (segStatus === 'done') cls += ' vt-seg-done';
                    segAttr = ` data-seg-color="${colorIdx}" data-seg-index="${segIdx}"`;
                }
                const text = item.char === ' ' ? '&nbsp;' : escapeHTML(item.char);
                html += `<span class="${cls}"${segAttr}>${text}</span>`;
            });
            if (typedLen >= snap.charStates.length && !snap.completed && snap.romajiBuffer) {
                html += `<span class="vt-romaji-buffer">${escapeHTML(snap.romajiBuffer)}</span>`;
            }
            el.innerHTML = html;
        }

        // 仅当 #w-roots 未折叠（如关闭 typingRootStamp）时同步胶囊态
        if (alignment && segStates.length) {
            let doneCount = 0;
            segStates.forEach(st => { if (st.status === 'done') doneCount++; });
            const rootsEl = document.getElementById('w-roots');
            if (!interlinearActive && rootsEl && rootsEl.style.display !== 'none') {
                const capsules = rootsEl.querySelectorAll('.root-capsule');
                segStates.forEach((st, idx) => {
                    const cap = capsules[idx];
                    if (!cap) return;
                    cap.classList.toggle('is-typing-pending', st.status === 'pending');
                    cap.classList.toggle('is-typing-active', st.status === 'active');
                    cap.classList.toggle('is-typing-done', st.status === 'done');
                    cap.classList.toggle('is-typing-wrong', st.status === 'wrong');
                });
            }
            this._lastCompletedSegCount = doneCount;
        } else {
            this._lastCompletedSegCount = 0;
        }
        this._lastSegStates = segStates.map(s => ({ index: s.index, status: s.status }));

        if (statusRow) {
            const pills = [];
            if (snap.repeatTarget > 1) {
                pills.push(`<span class="vt-status-pill${snap.completed ? ' is-done' : ''}">跟打 ${Math.min(snap.repeatDone + (snap.completed ? 0 : 1), snap.repeatTarget)}/${snap.repeatTarget}</span>`);
            }
            if (snap.hasWrong) {
                pills.push('<span class="vt-status-pill is-error">请重新输入当前字</span>');
            } else if (snap.completed) {
                const nextHint = SETTINGS_STORE.getBool('autoNextOnTyped') ? '' : ' · 按 Space / → 下一个';
                pills.push(`<span class="vt-status-pill is-done">✓ 拼写完成${nextHint}</span>`);
            } else if (typedLen === 0 && !snap.romajiBuffer) {
                pills.push(`<span class="vt-status-pill">${snap.lang === 'en' ? '直接敲键盘跟打' : '敲罗马音跟打假名'}</span>`);
            }
            const nextStatusHtml = pills.join('');
            if (this._lastStatusHtml !== nextStatusHtml) {
                statusRow.innerHTML = nextStatusHtml;
                this._lastStatusHtml = nextStatusHtml;
            }
            statusRow.classList.toggle('hidden', pills.length === 0);
        }
    },

    triggerShake() {
        const el = this.targetElId ? document.getElementById(this.targetElId) : null;
        if (!el || this._isTypingMotionReduced()) return;
        el.classList.remove('vt-shake');
        void el.offsetWidth;
        el.classList.add('vt-shake');
        setTimeout(() => el.classList.remove('vt-shake'), 360);
    },

    handleKeydown(e) {
        if (!this.session || !this.word) return false;
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        const res = this.session.inputKey({ key: e.key, code: e.code, shiftKey: e.shiftKey, isComposing: e.isComposing });
        if (!res.handled) return false;

        e.preventDefault();
        this.render();

        const waitMs = Math.max(80, Number.parseInt(SETTINGS_STORE.get('waitTimeForChangeWord') || '300', 10) || 300);
        if (res.event === 'typed' || res.event === 'backspace') {
            Hardware.playSound('key_type', { haptic: 'key' });
        } else if (res.event === 'wrong_char' || res.event === 'wrong_locked') {
            Hardware.playSound('key_wrong', { haptic: 'error' });
            this.triggerShake();
        } else if (res.event === 'completed_repeat') {
            Hardware.playSound('success', { haptic: 'correct' });
            this.clearTimers();
            const currentWord = this.word;
            this.autoTimer = setTimeout(() => {
                if (this.word !== currentWord || !this.session) return;
                this.resetRoundState({ isRepeat: true });
                Hardware.speakWord(currentWord);
            }, waitMs);
        } else if (res.event === 'completed_word') {
            Hardware.playSound('success', { haptic: 'correct' });
            View.playStudyFeedback('correct');
            document.querySelectorAll('#w-example-box .vt-example-target.is-cloze').forEach(node => {
                node.classList.remove('is-cloze');
                node.classList.add('is-cloze-solved');
            });
            if (globalThis.ZhongriFsrsScheduler && typeof globalThis.ZhongriFsrsScheduler.suggestRatingFromTyping === 'function') {
                const suggested = globalThis.ZhongriFsrsScheduler.suggestRatingFromTyping({
                    typoCount: res.snapshot.typoCount,
                    usedHint: false,
                    conservative: true
                });
                Model.state.lastTypingSuggestedRating = {
                    wordId: Model.getWordId(this.word),
                    rating: suggested
                };
                try {
                    Model.recordFsrsReview({
                        word: this.word,
                        dimension: this.word.lang === 'en' ? 'spelling' : 'reading',
                        rating: suggested,
                        source: 'visible-typing'
                    });
                } catch (error) {
                    console.warn('[FSRS] 跟打复习记录失败', error);
                }
            }
            const currentWord = this.word;
            const sessionId = Model.state.studySessionId || 0;
            const scheduleAutoNext = delayMs => {
                this.clearTimers();
                this.autoTimer = setTimeout(() => {
                    if (this.word !== currentWord) return;
                    if ((Model.state.studySessionId || 0) !== sessionId) return;
                    const btnNext = View.getEl('btn-next');
                    const btnFinish = View.getEl('btn-finish');
                    if (btnNext && window.getComputedStyle(btnNext).display !== 'none' && !btnNext.disabled) {
                        btnNext.click();
                    } else if (btnFinish && window.getComputedStyle(btnFinish).display !== 'none') {
                        btnFinish.click();
                    }
                }, delayMs);
            };
            const replayStarted = this._playRootReplay(({ skipped }) => {
                if (SETTINGS_STORE.getBool('autoNextOnTyped')) {
                    scheduleAutoNext(skipped ? Math.min(waitMs, 160) : Math.min(waitMs, 180));
                }
            });
            if (!replayStarted && SETTINGS_STORE.getBool('autoNextOnTyped')) {
                scheduleAutoNext(waitMs);
            }
        }
        return true;
    },

    handleSpace(e) {
        if (!this.session) return false;
        const snap = this.session.getSnapshot();
        if (!snap.completed) return false;
        e.preventDefault();
        if (!this.session.canSpaceAdvance()) {
            return true;
        }
        if (!SETTINGS_STORE.getBool('autoNextOnTyped')) {
            const btnNext = View.getEl('btn-next');
            const btnFinish = View.getEl('btn-finish');
            if (btnNext && window.getComputedStyle(btnNext).display !== 'none' && !btnNext.disabled) {
                btnNext.click();
            } else if (btnFinish && window.getComputedStyle(btnFinish).display !== 'none') {
                btnFinish.click();
            }
        }
        return true;
    },

    setTemporaryPeek(active) {
        const next = Boolean(active);
        if (this._peeking === next) return;
        this._peeking = next;
        this.displayPolicy.setPeekAll(next);
        const targets = document.querySelectorAll('#flash-card .blur-target');
        targets.forEach(node => {
            if (next) {
                if (node.classList.contains('blur-text')) {
                    node.dataset.vtWasBlurred = '1';
                    node.classList.remove('blur-text');
                }
            } else if (node.dataset.vtWasBlurred === '1') {
                node.classList.add('blur-text');
                delete node.dataset.vtWasBlurred;
            }
        });
    }
};

const View = {
  getEl: (id) => document.getElementById(id),

  playStudyFeedback(type) {
      const card = this.getEl('flash-card');
      if (!card) return;

      const correctClass = 'study-feedback-correct';
      const wrongClass = 'study-feedback-wrong';
      const activeClass = type === 'correct' ? correctClass : wrongClass;

      card.classList.remove(correctClass, wrongClass);
      void card.offsetWidth;
      card.classList.add(activeClass);

      window.setTimeout(() => {
          card.classList.remove(activeClass);
      }, type === 'correct' ? 360 : 300);
  },

  revealStudyElement(el) {
      if (!el) return;

      el.classList.remove('blur-text', 'answer-reveal');
      el.removeAttribute('aria-hidden');

      void el.offsetWidth;
      el.classList.add('answer-reveal');

      window.setTimeout(() => {
          el.classList.remove('answer-reveal');
      }, 460);
  },

  revealStudyAnswer() {
      const elements = [
          this.getEl('w-word'),
          this.getEl('w-kana'),
          this.getEl('w-type'),
          this.getEl('w-meaning'),
          this.getEl('w-roots'),
          this.getEl('w-example-box')
      ].filter(el => {
          return el && el.style.display !== 'none' && !el.classList.contains('hidden');
      });

      elements.forEach((el, index) => {
          window.setTimeout(() => {
              this.revealStudyElement(el);
          }, index * 40);
      });
  },
  
  showPage(pageId) {
      let studyArea = this.getEl('study-area');
      let bottomNav = this.getEl('bottom-nav');
      let globalHeader = this.getEl('global-header');

      if (pageId === 'study-area') {
          studyArea.classList.remove('hidden');
          if(bottomNav) bottomNav.style.transform = 'translateY(150%)';
          if(globalHeader) globalHeader.style.transform = 'translateY(-150%)';
      } else {
          VisibleTypingUI.detach();
          VisibleTypingUI.setTemporaryPeek(false);
          studyArea.classList.add('hidden');
          if(bottomNav) bottomNav.style.transform = 'translateY(0)';
          if(globalHeader) globalHeader.style.transform = 'translateY(0)';
      }
  },
  
  COLOR_PALETTES: Object.freeze({
    washi: Object.freeze({
      label: '和纸朱印',
      themeColor: { lightJa: '#1b3b5a', lightEn: '#1b4d3e', dark: '#151311' }
    }),
    terracotta: Object.freeze({
      label: '陶土日轮',
      themeColor: { lightJa: '#a63e26', lightEn: '#213a56', dark: '#171311' }
    }),
    swiss: Object.freeze({
      label: '瑞士印刷',
      themeColor: { lightJa: '#161616', lightEn: '#161616', dark: '#101010' }
    })
  }),

  normalizeColorPalette(value) {
    return Object.prototype.hasOwnProperty.call(this.COLOR_PALETTES, value)
      ? value
      : 'washi';
  },

  applyColorPalette(palette, { persist = true, toast = false } = {}) {
    const normalized = this.normalizeColorPalette(palette);
    if (document.body) {
      document.body.setAttribute('data-palette', normalized);
    }
    if (persist) {
      SETTINGS_STORE.set('colorPalette', normalized);
    }
    document.querySelectorAll('.palette-card[data-palette-option]').forEach(card => {
      const isSelected = card.dataset.paletteOption === normalized;
      card.classList.toggle('active', isSelected);
      card.setAttribute('aria-checked', String(isSelected));
    });
    const pill = this.getEl('settings-palette-pill');
    if (pill) {
      pill.textContent = this.COLOR_PALETTES[normalized].label;
    }
    this.syncThemeUI();
    if (toast) {
      showToast(`已切换配色：${this.COLOR_PALETTES[normalized].label}`);
    }
    return normalized;
  },

  syncThemeUI() {
    const isDark =
        document.body.getAttribute('data-theme') === 'dark';
    if (document.documentElement?.style) {
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    }
    const nextLabel = isDark
        ? '切换到日间模式'
        : '切换到夜间模式';

    document.querySelectorAll('.theme-toggle-btn').forEach(button => {
        button.setAttribute('aria-label', nextLabel);
        button.setAttribute('title', nextLabel);
        button.setAttribute('aria-pressed', String(isDark));
    });

    document.querySelectorAll('.theme-icon').forEach(icon => {
        icon.innerText = isDark ? 'light_mode' : 'dark_mode';
    });

    const themeColor = document.querySelector(
        'meta[name="theme-color"]'
    );
    if (themeColor) {
        const palette = this.normalizeColorPalette(
            document.body.getAttribute('data-palette')
        );
        const colors = this.COLOR_PALETTES[palette].themeColor;
        themeColor.content = isDark
            ? colors.dark
            : (document.body.getAttribute('data-lang') === 'en' ? colors.lightEn : colors.lightJa);
    }
  },

  toggleTheme(e) {
    const isDark =
        document.body.getAttribute('data-theme') === 'dark';
    const toggleAction = () => {
        if (isDark) {
            document.body.removeAttribute('data-theme');
            localStorage.setItem('theme', 'light');
        } else {
            document.body.setAttribute('data-theme', 'dark');
            localStorage.setItem('theme', 'dark');
        }

        this.syncThemeUI();
    };
    if (!document.startViewTransition || isMotionReduced()) {
        toggleAction();
        return;
    }
    const transition = document.startViewTransition(toggleAction);
    transition.ready?.catch(() => {});
    transition.updateCallbackDone?.catch(() => {});
    transition.finished?.catch(() => {});

  },
  
      renderRoots(rootsStr, maskText = false, maskMean = false, options = {}) {
      if (!rootsStr) return '';
      const interactive = Boolean(options && options.interactive && !maskText && !maskMean);
      let maskFixed = "■■■"; 
      return rootsStr.split('-').map((part, index) => {
          let match = part.match(/(.+?)\((.+?)\)/);
          const rawToken = match ? match[1] : part;
          const rootKey = String(rawToken || '').replace(/[^a-zA-Z/]/g, '').toLowerCase();
          const rootLabel = escapeHTML(part.trim());
          const tagOpen = interactive && rootKey
              ? `<button type="button" class="root-capsule capsule-${index % 3} is-clickable" data-root-key="${escapeHTML(rootKey)}" data-root-label="${rootLabel}" title="点击查看「${escapeHTML(rawToken.trim())}」同根词族">`
              : `<div class="root-capsule capsule-${index % 3}">`;
          const tagClose = interactive && rootKey ? '</button>' : '</div>';
          if (match) {
              let tReal = escapeHTML(match[1]);
              let mReal = escapeHTML(match[2]);
              let t = maskText ? maskFixed : tReal;
              let m = maskMean ? maskFixed : mReal;
              return `${tagOpen}<span class="r-text blur-target" data-real="${tReal}">${t}</span><span class="r-mean blur-target" data-real="${mReal}">${m}</span>${tagClose}`;
          }
          let tReal = escapeHTML(part);
          let t = maskText ? maskFixed : tReal;
          return `${tagOpen}<span class="r-text blur-target" data-real="${tReal}">${t}</span>${tagClose}`;
      }).join('<span class="root-plus">+</span>');
  },

  syncMaskedVisuals() {
      ['w-word', 'w-kana', 'w-meaning'].forEach(id => {
          const el = this.getEl(id);
          if (!el) return;
          const text = (el.innerText || el.textContent || '').trim();
          const masked = STUDY_CARD_VM.isMaskedText(text);
          el.classList.toggle('is-masked', masked);
          if (el.dataset) {
              el.dataset.masked = masked ? 'true' : 'false';
          }
      });
  },

  applyDeclarativeCardViewModel(vm, w, visuals) {
      const wordEl = this.getEl('w-word');
      const kanaEl = this.getEl('w-kana');
      const meaningEl = this.getEl('w-meaning');
      const typeEl = this.getEl('w-type');
      const rootsEl = this.getEl('w-roots');
      const exampleEl = this.getEl('w-example-box');
      const blindAudioUi = this.getEl('mt-blind-audio-ui');
      const hintBtn = this.getEl('btn-mt-show-hint');

      wordEl.innerText = vm.wordText;
      wordEl.style.fontSize = vm.wordFontSize;
      kanaEl.innerText = vm.readingText;
      meaningEl.innerText = vm.meaningText;

      typeEl.innerHTML = visuals.tagsHTML;
      typeEl.style.display = vm.showType ? 'flex' : 'none';

      if (rootsEl) {
          if (vm.showRoots) {
              rootsEl.innerHTML = this.renderRoots(w.roots, vm.maskRootText, vm.maskRootMeaning);
              rootsEl.style.display = 'flex';
          } else {
              rootsEl.style.display = 'none';
          }
          rootsEl.className = 'roots-row';
      }

      this.renderExampleBox(w.example, 'w-example-box', 'normal', w);
      exampleEl.className = 'dt-example-box';
      const hasExampleContent = Boolean(exampleEl.innerHTML.trim());
      exampleEl.style.display = (vm.showExample && hasExampleContent) ? '' : 'none';
      exampleEl.toggleAttribute('aria-hidden', !(vm.showExample && hasExampleContent));

      ['word', 'kana', 'type', 'meaning'].forEach(k => {
          const el = this.getEl(`w-${k}`);
          if (!el) return;
          el.className =
              k === 'word'
                  ? 'word-main'
                  : k === 'type'
                      ? 'type-row'
                      : `${k}-row`;
          el.removeAttribute('aria-hidden');
      });

      if (wordEl.dataset) wordEl.dataset.masked = vm.isMaskedWord ? 'true' : 'false';
      if (kanaEl.dataset) kanaEl.dataset.masked = vm.isMaskedReading ? 'true' : 'false';
      if (meaningEl.dataset) meaningEl.dataset.masked = vm.isMaskedMeaning ? 'true' : 'false';
      wordEl.classList.toggle('is-masked', vm.isMaskedWord);
      kanaEl.classList.toggle('is-masked', vm.isMaskedReading);
      meaningEl.classList.toggle('is-masked', vm.isMaskedMeaning);

      blindAudioUi.classList.toggle('hidden', !vm.showBlindAudio);
      if (hintBtn && !vm.showBlindHint) {
          hintBtn.style.display = 'none';
      }
      wordEl.style.display = vm.showWordRow ? 'block' : 'none';
      kanaEl.style.display = vm.showReadingRow ? 'block' : 'none';
      meaningEl.style.display = vm.showMeaningRow ? 'block' : 'none';
      this.getEl('btn-speaker').style.display = vm.showSpeaker ? 'inline-flex' : 'none';

      const isStarred = Model.isStarred(w);
      this.getEl('star-icon').style.fontVariationSettings =
          isStarred ? "'FILL' 1" : "'FILL' 0";
      this.getEl('star-btn').classList.toggle('active', isStarred);
      this.getEl('star-btn').setAttribute('aria-pressed', String(isStarred));
      this.getEl('star-btn').style.display = vm.showStar ? 'inline-flex' : 'none';
  },

  syncRootsDisplay() {
      this.syncMaskedVisuals();
      let rootsEl = this.getEl('w-roots');
      if (!rootsEl || rootsEl.style.display === 'none') return;
      
      let wWord = this.getEl('w-word');
      let wMean = this.getEl('w-meaning');
      
      let wordVis = wWord && wWord.style.display !== 'none' && !wWord.innerText.includes('■');
      let meanVis = wMean && wMean.style.display !== 'none' && !wMean.innerText.includes('■');

      rootsEl.querySelectorAll('.r-text').forEach(n => {
          n.textContent = wordVis ? (n.dataset.real || '■■■') : '■■■';
      });
      rootsEl.querySelectorAll('.r-mean').forEach(n => {
          n.textContent = meanVis ? (n.dataset.real || '■■■') : '■■■';
      });
  },



  getCardVisuals(typeStr, lang) {
    if (!typeStr) {
        return {
            bg: 'var(--surface-elevated)',
            strip: 'linear-gradient(90deg, var(--primary), var(--primary))',
            border: 'var(--outline-strong)',
            wm: '',
            tagsHTML: '',
            cats: [],
            isMulti: false
        };
    }

    const POS_PALETTE = {
        noun: { key: 'noun', bg: 'var(--pos-noun-bg)', accent: 'var(--pos-noun-accent)' },
        verb: { key: 'verb', bg: 'var(--pos-verb-bg)', accent: 'var(--pos-verb-accent)' },
        adj: { key: 'adj', bg: 'var(--pos-adj-bg)', accent: 'var(--pos-adj-accent)' },
        'adj-na': { key: 'adj-na', bg: 'var(--pos-adj-na-bg)', accent: 'var(--pos-adj-na-accent)' },
        adv: { key: 'adv', bg: 'var(--pos-adv-bg)', accent: 'var(--pos-adv-accent)' },
        pronoun: { key: 'pronoun', bg: 'var(--pos-pronoun-bg)', accent: 'var(--pos-pronoun-accent)' },
        func: { key: 'func', bg: 'var(--pos-func-bg)', accent: 'var(--pos-func-accent)' },
        other: { key: 'other', bg: 'var(--pos-other-bg)', accent: 'var(--pos-other-accent)' }
    };

    const resolvePosCat = (rawType) => {
        const t = String(rawType || '').trim();
        const lower = t.toLowerCase();
        if (t.includes('形容动词') || t.includes('形动') || t.includes('ナ形')) return POS_PALETTE['adj-na'];
        if (t.includes('形容词') || t.includes('形') || lower === 'adj' || lower === 'adjective') return POS_PALETTE.adj;
        if (
            t.includes('助动词') ||
            t.includes('助词') ||
            t.includes('介词') ||
            t.includes('前置词') ||
            t.includes('连词') ||
            t.includes('接续') ||
            t.includes('接続') ||
            lower === 'prep' ||
            lower === 'conj'
        ) {
            return POS_PALETTE.func;
        }
        if (t.includes('动词') || t === '动' || /[段変变動自他サ]/.test(t) || lower === 'v' || lower === 'verb') return POS_PALETTE.verb;
        if (t.includes('代词') || t.includes('代') || lower === 'pron' || lower === 'pronoun') return POS_PALETTE.pronoun;
        if (t.includes('名词') || t.includes('名') || lower === 'n' || lower === 'noun') return POS_PALETTE.noun;
        if (t.includes('副词') || t.includes('副') || lower === 'adv' || lower === 'adverb') return POS_PALETTE.adv;
        return POS_PALETTE.other;
    };

    const buildSplitBg = (colors) => {
        if (colors.length === 0) return 'var(--surface-container)';
        if (colors.length === 1) return colors[0];
        const count = colors.length;
        const feather = count >= 3 ? 0.65 : 0.8;
        const stops = [];
        for (let i = 0; i < count; i++) {
            const start = (i / count) * 100;
            const end = ((i + 1) / count) * 100;
            const sPct = i === 0 ? 0 : +(start + feather).toFixed(2);
            const ePct = i === count - 1 ? 100 : +(end - feather).toFixed(2);
            stops.push(`${colors[i]} ${sPct}%`, `${colors[i]} ${ePct}%`);
        }
        return `linear-gradient(132deg, ${stops.join(', ')})`;
    };

    const buildSegmentedStrip = (accents) => {
        if (accents.length === 0) return 'linear-gradient(90deg, var(--primary), var(--primary))';
        if (accents.length === 1) return `linear-gradient(90deg, ${accents[0]}, ${accents[0]})`;
        const count = accents.length;
        const stops = [];
        for (let i = 0; i < count; i++) {
            const start = +((i / count) * 100).toFixed(2);
            const end = +(((i + 1) / count) * 100).toFixed(2);
            stops.push(`${accents[i]} ${start}% ${end}%`);
        }
        return `linear-gradient(90deg, ${stops.join(', ')})`;
    };

    /*
     * 显示层统一兼容中日双语多种词性分隔符，
     * 单词性呈现独立和纸矿物色，多词性呈现斜切拼色与顶部拼色色带。
     */
    let tags = String(typeStr)
        .split(/[・/／、,，;；|＋+&＆]+/)
        .map(type => type.trim())
        .filter(Boolean);
    if (tags.length === 0) {
        tags = [String(typeStr).trim()];
    }

    let wm = '';
    if (lang === 'en') {
        const getEnglishWatermark = type => {
            if (type.includes('名词') || type === '名') return 'n.';
            if (type.includes('动词') || type === '动') return 'v.';
            if (type.includes('形容词') && !type.includes('形容动词')) return 'adj.';
            if (type.includes('副词')) return 'adv.';
            if (type.includes('介词')) return 'prep.';
            if (type.includes('连词') || type.includes('连接')) return 'conj.';
            if (type.includes('代词')) return 'pron.';
            return type.charAt(0);
        };
        const watermarkItems = [...new Set(tags.map(getEnglishWatermark).filter(Boolean))].slice(0, 2);
        wm = watermarkItems.length > 1
            ? `<span class="wm-multi">${escapeHTML(watermarkItems.join('・'))}</span>`
            : escapeHTML(watermarkItems[0] || '');
    } else {
        const wmSet = new Set();
        if (typeStr.includes('自他')) { wmSet.add('が'); wmSet.add('を'); }
        else {
            if (typeStr.includes('自')) wmSet.add('が');
            if (typeStr.includes('他')) wmSet.add('を');
        }
        if (typeStr.includes('形动') || typeStr.includes('形容动词') || typeStr.includes('ナ形')) wmSet.add('な');
        if (typeStr.includes('名')) wmSet.add('の');
        const wmArray = Array.from(wmSet).slice(0, 2);
        wm = wmArray.length > 1 ? `<span class="wm-multi">${wmArray.join('・')}</span>` : wmArray.join('');
    }

    const uniqueCats = [];
    const seenKeys = new Set();
    const tagsHTML = tags.map(tag => {
        const cat = resolvePosCat(tag);
        if (!seenKeys.has(cat.key)) {
            seenKeys.add(cat.key);
            uniqueCats.push(cat);
        }
        return (
            `<span class="type-capsule" ` +
            `style="background: ${cat.bg}; color: ${cat.accent}; border-color: color-mix(in srgb, ${cat.accent} 34%, transparent);">` +
            `${escapeHTML(tag)}` +
            `</span>`
        );
    }).join('');

    const bgColors = uniqueCats.map(c => c.bg);
    const accentColors = uniqueCats.map(c => c.accent);
    const bg = buildSplitBg(bgColors);
    const strip = buildSegmentedStrip(accentColors);
    const border = accentColors[0]
        ? `color-mix(in srgb, ${accentColors[0]} 26%, var(--outline))`
        : 'var(--outline)';

    return {
        bg,
        strip,
        border,
        wm,
        tagsHTML,
        cats: uniqueCats.map(c => c.key),
        isMulti: uniqueCats.length >= 2
    };
  },

  applyCardVisuals(cardEl, visuals) {
    if (!cardEl || !visuals) return;
    cardEl.style.background = visuals.bg;
    cardEl.style.setProperty('--card-pos-bg', visuals.bg);
    cardEl.style.setProperty('--card-pos-strip', visuals.strip);
    cardEl.style.setProperty('--card-pos-border', visuals.border);
    cardEl.classList.toggle('is-multi-pos', Boolean(visuals.isMulti));
  },

  updateComboBadge() {
      let badge = this.getEl('combo-badge');
      if (!badge) return;

      if (Model.state.mode !== 'rote-learning' && Model.state.mode !== 'dual-track' && Model.state.mode !== 'memory-test') {
          badge.classList.remove('active', 'tier-2', 'tier-3');
          return;
      }
      
      let count = Model.state.comboCount;
      if (count > 0) {
          badge.innerText = `Combo x${count}`;
          badge.className = 'combo-badge active';
          void badge.offsetWidth; 
          badge.classList.add('combo-pop');

          if (count >= 10) badge.classList.add('tier-3');
          else if (count >= 5) badge.classList.add('tier-2');
      } else {
          badge.className = 'combo-badge';
      }
  },
  
  updatePixelMatrix() {
    let c = this.getEl('pixel-matrix');
    let mode = Model.state.mode;
    
    let totalPixels = 10;
    let displayCurrent = 0;
    
    if (mode === 'memory-test') {
        let total = Model.state.mtBaseQueue.length;
        totalPixels = total;
        displayCurrent = total - Model.state.studyQueue.length;
    } else if (mode === 'filter-test') {
        let totalWords = Model.state.studyQueue.length;
        if (totalWords <= 100) {
            totalPixels = totalWords;
            displayCurrent = Model.state.currentIndex;
        } else {
            totalPixels = 10;
            displayCurrent = Math.floor((Model.state.currentIndex / totalWords) * 10);
        }
    } else if (mode === 'rote-learning') {
        totalPixels = 10;
        let ratio = Model.state.initialQueueLength ? (Model.state.currentIndex / Model.state.initialQueueLength) : 0;
        let currentProgress = Math.floor(ratio * 10);
        
        if (currentProgress > Model.state.maxProgressSeen) {
            Model.state.maxProgressSeen = currentProgress;
        }
        displayCurrent = Model.state.maxProgressSeen;
    } else if (mode === 'pendulum' || mode === 'dual-track') {
        totalPixels = Model.state.studyQueue.length;
        displayCurrent = Model.state.currentIndex;
    } else if (mode === 'fsrs-review') {
        const total = Model.state.fsrsReviewItems?.length || Model.state.studyQueue.length || 0;
        if (total <= 10) {
            totalPixels = total;
            displayCurrent = Model.state.currentIndex;
        } else {
            totalPixels = 10;
            displayCurrent = Math.floor((Model.state.currentIndex / total) * 10);
        }
    }
    
    if (displayCurrent > totalPixels) displayCurrent = totalPixels;

    let baseCount = Model.state.studyQueue.length;
    if (mode === 'memory-test') {
        baseCount = Model.state.mtBaseQueue.length;
    } else if (mode === 'rote-learning' || mode === 'pendulum' || mode === 'dual-track') {
        baseCount = Model.state.uniqueWordCount;
    }
    
    if (baseCount > 100 || mode === 'rote-learning' || mode === 'memory-test' || mode === 'fsrs-review') {
        c.classList.add('matrix-legacy');
    } else {
        c.classList.remove('matrix-legacy');
    }

    if (totalPixels <= 10) {
        c.classList.add('compact-mode');
    } else {
        c.classList.remove('compact-mode');
    }

    while (c.children.length < totalPixels) { let p = document.createElement('div'); p.className = 'pixel'; c.appendChild(p); }

    while (c.children.length > totalPixels) { c.removeChild(c.lastChild); }
    
    Array.from(c.children).forEach((p, i) => {
      p.className = (i < displayCurrent) ? 'pixel filled' : (i === displayCurrent ? 'pixel current' : 'pixel');
    });
  },



  renderGroupRangePicker({ mode = 'group' } = {}) {
      const container =
          this.getEl('group-list-container');

      if (!container) {
          return;
      }

      const isFilterMode = mode === 'filter';
      const sheetTitle = document.querySelector('#group-select-overlay .sheet-center-title');
      if (sheetTitle) {
          sheetTitle.textContent = isFilterMode ? '选择筛选检验范围' : '学习 / 复习范围';
      }

      HorizontalScrollAdapter.unobserveIn(container);
      container.innerHTML = '';
      container.className =
          'bs-scrollable-content group-range-sections';
      container.classList.remove('is-empty');

      try {
          const currentLang = Model.state.currentLangMode;
          const sourceEntries = Model.getAvailableSourceScopes(currentLang);
          const statusOptions = Model.getStatusFilterOptions(currentLang, {
              includeKnown: isFilterMode
          });

          if (sourceEntries.length === 0) {
              container.classList.add('is-empty');
              container.innerHTML = `
                  <div class="group-range-empty">
                      <span
                          class="material-symbols-rounded"
                          aria-hidden="true"
                      >
                          spa
                      </span>
                      <strong>
                          当前没有可选择的学习范围
                      </strong>
                  </div>
              `;
              return;
          }

          const GROUP_SIZE = ROTE_CORE.GROUP_SIZE;
          const GROUP_STEP = ROTE_CORE.GROUP_STEP;
          const CHUNK_GROUPS = 50;

          const selectedRaw = isFilterMode
              ? (this.getEl('test-range-select')?.value || localStorage.getItem('lastTestRange') || '')
              : (Model.state.currentGroupKey || localStorage.getItem('lastCustomGroupVal') || '');

          const parsed = Model.parseStudyScopeKey(selectedRaw, {
              mode: isFilterMode ? 'filter' : 'group',
              lang: currentLang
          });

          let activeSource = sourceEntries.some(e => e.cat === parsed.source)
              ? parsed.source
              : sourceEntries[0].cat;
          let activeStatus = statusOptions.some(s => s.cat === parsed.status)
              ? parsed.status
              : 'all';
          let activeChunk = !isFilterMode
              ? Math.floor((parsed.groupIndex || 0) / CHUNK_GROUPS)
              : 0;

          const selectedGroupKey = !isFilterMode
              ? Model.buildStudyGroupKey(parsed.source, parsed.status, parsed.groupIndex)
              : '';

          const sourceLabelEl = document.createElement('div');
          sourceLabelEl.className = 'group-range-layer-label';
          sourceLabelEl.textContent = '1. 选择词库范围';

          const tabsBar = document.createElement('div');
          tabsBar.className = 'group-range-tabs';
          tabsBar.setAttribute('role', 'tablist');
          tabsBar.setAttribute('aria-label', '选择词库范围');

          const wordSetOptions = currentLang === 'en' ? Model.getAvailableWordSets() : [];
          const showWordSets = currentLang === 'en' && wordSetOptions.length > 0;
          let activeWordSets = showWordSets ? Model.getSelectedWordSets(currentLang) : [];

          const wordSetLabelEl = showWordSets ? document.createElement('div') : null;
          const wordSetBar = showWordSets ? document.createElement('div') : null;
          if (wordSetLabelEl && wordSetBar) {
              wordSetLabelEl.className = 'group-range-layer-label';
              wordSetLabelEl.textContent = '2. 叠加词表筛选（可多选）';
              wordSetBar.className = 'group-range-status-bar';
              wordSetBar.dataset.layer = 'word-sets';
              wordSetBar.setAttribute('role', 'group');
              wordSetBar.setAttribute('aria-label', '叠加词表筛选（可多选）');
          }

          const statusLabelEl = document.createElement('div');
          statusLabelEl.className = 'group-range-layer-label';
          statusLabelEl.textContent = showWordSets ? '3. 叠加掌握状态筛选' : '2. 叠加掌握状态筛选';

          const statusBar = document.createElement('div');
          statusBar.className = 'group-range-status-bar';
          statusBar.setAttribute('role', 'group');
          statusBar.setAttribute('aria-label', '选择掌握状态筛选');

          const chunksBar = document.createElement('div');
          chunksBar.className = 'group-range-chunks';
          chunksBar.setAttribute('aria-label', '快捷区段跳转');

          HorizontalScrollAdapter.attach(tabsBar);
          HorizontalScrollAdapter.attach(chunksBar);

          const sectionHost = document.createElement('div');
          sectionHost.className = 'group-range-host';

          const applyFilterSelection = (sourceCat, statusCat) => {
              const compositeVal = Model.buildFilterScopeValue(sourceCat, statusCat);
              const displayLabel = Model.formatScopeLabel(sourceCat, statusCat, currentLang);
              const testSel = this.getEl('test-range-select');
              if (testSel) {
                  let opt = Array.from(testSel.options).find(o => o.value === compositeVal);
                  if (!opt) {
                      opt = new Option(displayLabel, compositeVal);
                      testSel.add(opt);
                  } else {
                      opt.text = displayLabel;
                  }
                  testSel.value = compositeVal;
                  testSel.dispatchEvent(new Event('facade-update'));
              }
              localStorage.setItem('lastTestRange', compositeVal);
              this.renderStudyScope();
              window.toggleModal('group-select-overlay', false);
          };

          const renderActiveView = () => {
              const sourceEntry =
                  sourceEntries.find(e => e.cat === activeSource) ||
                  sourceEntries[0];
              activeSource = sourceEntry.cat;

              tabsBar.querySelectorAll('.group-range-tab').forEach(btn => {
                  const isAct = btn.dataset.cat === sourceEntry.cat;
                  btn.classList.toggle('active', isAct);
                  btn.setAttribute('aria-selected', String(isAct));
              });

              let wordSetBaseWords = sourceEntry.words;
              if (showWordSets && wordSetBar) {
                  wordSetBar.innerHTML = '';
                  wordSetOptions.forEach(opt => {
                      let inSourceCount = 0;
                      for (const w of sourceEntry.words) {
                          const key = String(w.word || '').trim().toLowerCase();
                          if (opt.wordSet.has(key)) inSourceCount += 1;
                      }
                      const isAct = activeWordSets.includes(opt.id);
                      const chip = document.createElement('button');
                      chip.type = 'button';
                      chip.className = `group-range-status-chip is-library${isAct ? ' active' : ''}`;
                      chip.dataset.wordSet = opt.id;
                      chip.setAttribute('aria-pressed', String(isAct));
                      chip.innerHTML = `
                          <span class="material-symbols-rounded" aria-hidden="true">${opt.icon}</span>
                          <span>${escapeHTML(opt.label)}</span>
                          <small>${inSourceCount}</small>
                      `;
                      chip.addEventListener('click', () => {
                          Hardware.playSound('click');
                          Hardware.vibrate(10);
                          const next = isAct
                              ? activeWordSets.filter(id => id !== opt.id)
                              : [...activeWordSets, opt.id];
                          activeWordSets = Model.setSelectedWordSets(next);
                          activeChunk = 0;
                          this.renderStudyScope();
                          renderActiveView();
                      });
                      wordSetBar.appendChild(chip);
                  });

                  if (activeWordSets.length > 0) {
                      wordSetBaseWords = sourceEntry.words.filter(w => Model.matchesWordSets(w, activeWordSets));
                  }
              }

              // 计算当前词库（叠加词表后）下各掌握状态的交集词数
              const statusCounts = new Map();
              statusOptions.forEach(opt => {
                  if (opt.cat === 'all') {
                      statusCounts.set(opt.cat, wordSetBaseWords.length);
                  } else {
                      let cnt = 0;
                      for (const w of wordSetBaseWords) {
                          if (Model.checkFilter(w, opt.cat)) cnt += 1;
                      }
                      statusCounts.set(opt.cat, cnt);
                  }
              });

              if ((statusCounts.get(activeStatus) || 0) === 0) {
                  activeStatus = 'all';
              }

              statusBar.innerHTML = '';
              statusOptions.forEach(opt => {
                  const count = statusCounts.get(opt.cat) || 0;
                  const isAct = opt.cat === activeStatus;
                  const chip = document.createElement('button');
                  chip.type = 'button';
                  chip.className = `group-range-status-chip is-${opt.tone}${isAct ? ' active' : ''}`;
                  chip.dataset.status = opt.cat;
                  chip.disabled = count === 0;
                  chip.setAttribute('aria-pressed', String(isAct));
                  chip.innerHTML = `
                      <span class="material-symbols-rounded" aria-hidden="true">${opt.icon}</span>
                      <span>${escapeHTML(opt.text)}</span>
                      <small>${count}</small>
                  `;
                  chip.addEventListener('click', () => {
                      if (count === 0) return;
                      Hardware.playSound('click');
                      Hardware.vibrate(10);
                      activeStatus = opt.cat;
                      activeChunk = 0;
                      renderActiveView();
                  });
                  statusBar.appendChild(chip);
              });

              const activeStatusObj =
                  statusOptions.find(s => s.cat === activeStatus) || statusOptions[0];
              const words = activeStatus === 'all'
                  ? wordSetBaseWords
                  : wordSetBaseWords.filter(w => Model.checkFilter(w, activeStatus));
              const scopeLabel = Model.formatScopeLabel(sourceEntry.cat, activeStatus, currentLang);
              const emptyMsg = activeWordSets.length > 0
                  ? '所选词表在当前范围里没有词'
                  : '当前筛选范围内没有词';

              sectionHost.innerHTML = '';

              if (isFilterMode) {
                  chunksBar.hidden = true;
                  HorizontalScrollAdapter.refresh(tabsBar);

                  const isSkipEnabled = localStorage.getItem('skipMastered') === 'true';
                  const displayMode = this.getEl('test-display-select')?.value || 'kana';
                  let effectiveCount = words.length;
                  if (isSkipEnabled) {
                      effectiveCount = words.filter(w => {
                          const st = Model.getClearState(w);
                          if (displayMode === 'word' && st.kanji) return false;
                          if ((displayMode === 'kana' || displayMode === 'audio') && st.kana) return false;
                          if (displayMode === 'meaning' && st.meaning) return false;
                          return true;
                      }).length;
                  }

                  const previewSummary = words.length === 0
                      ? escapeHTML(emptyMsg)
                      : `范围内共 ${words.length.toLocaleString('zh-CN')} 词${isSkipEnabled ? `（跳过已掌握后剩余 ${effectiveCount.toLocaleString('zh-CN')} 词）` : ''}`;

                  const preview = document.createElement('div');
                  preview.className = 'filter-scope-preview';
                  preview.innerHTML = `
                      <div class="filter-scope-preview-copy">
                          <span class="filter-scope-preview-kicker">当前已选筛选范围</span>
                          <strong>${escapeHTML(scopeLabel)}</strong>
                          <small>${previewSummary}</small>
                      </div>
                      <button type="button" class="ui-primary-action filter-scope-confirm-btn"${words.length === 0 ? ' disabled' : ''}>
                          <span class="material-symbols-rounded" aria-hidden="true">check</span>
                          <span>确认使用此范围</span>
                      </button>
                  `;
                  preview.querySelector('.filter-scope-confirm-btn')?.addEventListener('click', () => {
                      Hardware.playSound('click');
                      Hardware.vibrate(15);
                      applyFilterSelection(sourceEntry.cat, activeStatus);
                  });
                  sectionHost.appendChild(preview);
                  return;
              }

              if (words.length === 0) {
                  chunksBar.hidden = true;
                  chunksBar.innerHTML = '';
                  HorizontalScrollAdapter.refresh(tabsBar);
                  HorizontalScrollAdapter.refresh(chunksBar);
                  sectionHost.innerHTML = `
                      <div class="group-range-empty" role="status">
                          <span class="material-symbols-rounded" aria-hidden="true">spa</span>
                          <strong>${escapeHTML(emptyMsg)}</strong>
                      </div>
                  `;
                  return;
              }

              const totalGroups = Math.min(
                  1001,
                  Math.ceil(words.length / GROUP_STEP)
              );
              const totalChunks = Math.ceil(totalGroups / CHUNK_GROUPS);
              if (activeChunk >= totalChunks) activeChunk = 0;

              chunksBar.innerHTML = '';
              if (totalChunks > 1) {
                  chunksBar.hidden = false;
                  for (let c = 0; c < totalChunks; c++) {
                      const firstGroup = c * CHUNK_GROUPS;
                      const lastGroup = Math.min(
                          totalGroups - 1,
                          (c + 1) * CHUNK_GROUPS - 1
                      );
                      const firstStart =
                          ROTE_CORE.getGroupRange(firstGroup, words.length).start + 1;
                      const lastEnd =
                          ROTE_CORE.getGroupRange(lastGroup, words.length).end;
                      const chip = document.createElement('button');
                      chip.type = 'button';
                      chip.className = `group-range-chunk${c === activeChunk ? ' active' : ''}`;
                      chip.textContent = `${firstStart}–${lastEnd}`;
                      chip.setAttribute('aria-pressed', String(c === activeChunk));
                      chip.addEventListener('click', () => {
                          Hardware.playSound('click');
                          Hardware.vibrate(10);
                          activeChunk = c;
                          renderActiveView();
                      });
                      chunksBar.appendChild(chip);
                  }
              } else {
                  chunksBar.hidden = true;
              }
              HorizontalScrollAdapter.refresh(tabsBar);
              HorizontalScrollAdapter.refresh(chunksBar);

              const section = document.createElement('section');
              section.className = `group-range-section is-${activeStatusObj.tone}`;

              const heading = document.createElement('div');
              heading.className = 'group-range-section-head';
              heading.innerHTML = `
                  <span
                      class="group-range-section-icon material-symbols-rounded"
                      aria-hidden="true"
                  >
                      ${activeStatus === 'all' ? sourceEntry.icon : activeStatusObj.icon}
                  </span>
                  <span class="group-range-section-title">
                      ${escapeHTML(scopeLabel)}
                  </span>
                  <span class="group-range-section-count">
                      ${words.length} 词
                  </span>
              `;

              const grid = document.createElement('div');
              grid.className = 'group-range-section-grid';

              const startGroup = activeChunk * CHUNK_GROUPS;
              const endGroup = Math.min(totalGroups, startGroup + CHUNK_GROUPS);

              for (let groupIndex = startGroup; groupIndex < endGroup; groupIndex++) {
                  const range = ROTE_CORE.getGroupRange(groupIndex, words.length);
                  const startIndex = range.start;
                  const endIndex = range.end;

                  const groupValue = Model.buildStudyGroupKey(sourceEntry.cat, activeStatus, groupIndex);
                  const selected = selectedGroupKey === groupValue;
                  const clearCount = Model.getGroupClearCount(groupValue, currentLang);

                  const button = document.createElement('div');
                  button.className =
                      `bs-option group-range-option ` +
                      `${selected ? 'selected' : ''}`;
                  button.setAttribute('tabindex', '0');
                  button.setAttribute('role', 'button');
                  button.setAttribute('aria-pressed', selected ? 'true' : 'false');

                  let badgeHTML = '';
                  if (
                      activeStatus !== 'virtual_uncleared' &&
                      (clearCount > 0 || activeStatus === 'virtual_cleared')
                  ) {
                      let badgeClass = 'hanko-bronze';
                      if (clearCount >= 10 || activeStatus === 'virtual_cleared') {
                          badgeClass = 'hanko-diamond';
                      } else if (clearCount >= 5) {
                          badgeClass = 'hanko-gold';
                      } else if (clearCount >= 3) {
                          badgeClass = 'hanko-silver';
                      }
                      badgeHTML = `<span class="hanko-badge ${badgeClass}" aria-hidden="true"></span>`;
                  }

                  const rangeTitle =
                      words.length <= GROUP_SIZE
                          ? `全部 ${words.length} 词`
                          : `第 ${startIndex + 1}–${endIndex} 词`;

                  button.innerHTML = `
                      <span class="group-range-icon material-symbols-rounded" aria-hidden="true">view_module</span>
                      <span class="group-range-copy">
                          <strong>${rangeTitle}</strong>
                          <small>${endIndex - startIndex} 个词</small>
                      </span>
                      ${badgeHTML}
                      <span class="group-range-check material-symbols-rounded" aria-hidden="true">check</span>
                  `;

                  const displayText = `${scopeLabel}（第 ${startIndex + 1}–${endIndex} 词）`;

                  const choose = () => {
                      Hardware.playSound('click');
                      Hardware.vibrate(15);

                      Model.state.currentGroupKey = groupValue;
                      Model.state.currentGroupLabel = displayText;

                      const textElement = this.getEl('custom-group-text');
                      if (textElement) {
                          textElement.innerText = displayText;
                      }

                      localStorage.setItem('lastCustomGroupVal', groupValue);
                      localStorage.setItem('lastCustomGroupTxt', displayText);

                      this.renderStudyScope();
                      window.toggleModal('group-select-overlay', false);
                  };

                  button.addEventListener('click', choose);
                  button.addEventListener('keydown', event => {
                      if (event.key !== 'Enter' && event.key !== ' ') {
                          return;
                      }
                      event.preventDefault();
                      choose();
                  });

                  grid.appendChild(button);
              }

              section.appendChild(heading);
              section.appendChild(grid);
              sectionHost.appendChild(section);
          };

          sourceEntries.forEach(entry => {
              const tab = document.createElement('button');
              tab.type = 'button';
              tab.className = 'group-range-tab';
              tab.dataset.cat = entry.cat;
              tab.setAttribute('role', 'tab');
              tab.innerHTML = `
                  <span class="material-symbols-rounded" aria-hidden="true">${entry.icon}</span>
                  <span>${escapeHTML(entry.text)}</span>
                  <small>${entry.words.length}</small>
              `;
              tab.addEventListener('click', () => {
                  Hardware.playSound('click');
                  Hardware.vibrate(10);
                  activeSource = entry.cat;
                  activeChunk = 0;
                  renderActiveView();
              });
              tabsBar.appendChild(tab);
          });

          container.appendChild(sourceLabelEl);
          container.appendChild(tabsBar);
          if (wordSetLabelEl && wordSetBar) {
              container.appendChild(wordSetLabelEl);
              container.appendChild(wordSetBar);
          }
          container.appendChild(statusLabelEl);
          container.appendChild(statusBar);
          container.appendChild(chunksBar);
          container.appendChild(sectionHost);
          renderActiveView();
      } catch (error) {
          console.error(
              '[Group Range Picker]',
              error
          );

          container.classList.add(
              'is-empty'
          );

          container.innerHTML = `
              <div
                  class="group-range-empty is-error"
              >
                  <span
                      class="material-symbols-rounded"
                      aria-hidden="true"
                  >
                      error
                  </span>

                  <strong>
                      加载出错，请重试
                  </strong>
              </div>
          `;
      }
  },

  updateWordbankManagementUI() {
    const isManaging = Model.state.batchMode;
    const selectedCount = Model.state.selectedSet.size;

    const batchBar = this.getEl('batch-bar');
    const countNum = this.getEl('batch-count-num');
    const manageBtn = this.getEl('wb-manage-toggle');
    const manageIcon = this.getEl('manage-icon');
    const manageLabel = this.getEl('manage-label');
    const moveBtn = this.getEl('btn-batch-move');
    const editBtn = this.getEl('btn-batch-edit');
    const deleteBtn = this.getEl('btn-batch-del');
    const grid = this.getEl('wb-grid');

    if (batchBar) {
        batchBar.style.display = isManaging ? 'flex' : 'none';
    }

    if (countNum) {
        countNum.innerText = selectedCount;
    }

    if (manageBtn) {
        manageBtn.classList.toggle('active', isManaging);
        manageBtn.setAttribute(
            'aria-pressed',
            String(isManaging)
        );
        manageBtn.title = isManaging
            ? '完成管理'
            : '管理词汇';
    }

    if (manageIcon) {
        manageIcon.innerText = isManaging
            ? 'done'
            : 'edit_note';
    }

    if (manageLabel) {
        manageLabel.innerText = isManaging
            ? '完成选择'
            : '选择词条';
    }

    if (grid) {
        grid.classList.toggle(
            'is-managing',
            isManaging
        );
    }

    const hasSelection = selectedCount > 0;

    if (moveBtn) {
        moveBtn.disabled = !hasSelection;
    }

    if (deleteBtn) {
        deleteBtn.disabled = !hasSelection;
    }

    if (editBtn) {
        editBtn.hidden = selectedCount !== 1;
    }
  },

  updateWordbankUI() {
    let searchInput = this.getEl('wb-search-input');
    if (searchInput) {
        searchInput.placeholder = Model.state.currentLangMode === 'en' ? '搜索英文、音标或释义...' : '搜索汉字、假名或释义...';
        const clearBtn = this.getEl('wb-search-clear');
        if (clearBtn) clearBtn.hidden = !searchInput.value.trim();
    }
    
    let modeSel = this.getEl('next-display-mode');
    if (modeSel) {
        const isEnglishBook = Model.state.currentLangMode === 'en';
        modeSel.options[0].text = '全显';
        modeSel.options[1].text = isEnglishBook ? '英文' : '汉字';
        modeSel.options[2].text = isEnglishBook ? '音标' : '假名';
        modeSel.options[3].text = '释义';
        modeSel.options[0].style.display = '';
    }

    this.updateWordbankManagementUI();

    let selFilter = this.getEl('wb-folder-filter'); 
    let currentVal = selFilter.value;
    selFilter.innerHTML = ''; 
    selFilter.add(new Option('查看所有词汇', 'all'));
    selFilter.add(new Option('收藏词汇', 'virtual_starred'));
    selFilter.add(new Option('完全通关词汇', 'virtual_cleared'));
        selFilter.add(new Option('所有未通关', 'virtual_uncleared'));
    selFilter.add(new Option(Model.state.currentLangMode === 'en' ? '专项图鉴: 拼写掌握(黄)' : '专项图鉴: 汉字了解(黄)', 'virtual_know_kanji'));
    selFilter.add(new Option(Model.state.currentLangMode === 'en' ? '专项图鉴: 听力掌握(红)' : '专项图鉴: 读音了解(红)', 'virtual_know_kana'));
    selFilter.add(new Option('专项图鉴: 释义了解(白)', 'virtual_know_meaning'));

    
    Model.folders.forEach(f => { 
      if ((Model.folderLangs[f] || 'ja') !== Model.state.currentLangMode) return;
      selFilter.add(new Option(f, f)); 
    });
    
    let lastFolder = localStorage.getItem('lastSelectedFolder') || currentVal;
    if(Array.from(selFilter.options).some(opt => opt.value === lastFolder)) {
        selFilter.value = lastFolder;
    } else {
        selFilter.value = 'all';
    }
    selFilter.dispatchEvent(new Event('facade-update'));

        // 以当前词书语种作为判断基准，而非筛选器值
    const selLang = Model.state.currentLangMode;
        document.querySelectorAll('.jp-only').forEach(el => {
        el.style.display = selLang === 'en' ? 'none' : '';
    });
    document.querySelectorAll('.en-only').forEach(el => {
        el.style.display = selLang === 'en' ? 'flex' : 'none';
        if(el.classList.contains('edit-input-group')) el.style.display = selLang === 'en' ? 'block' : 'none';
    });


    // 动态更新词库视图设置的按钮文本，赋予其英语模式下的新功能
    let blurWordBtn = document.querySelector('.vs-blur-btn[data-val="word"]');
    if (blurWordBtn) blurWordBtn.innerText = selLang === 'en' ? '仅显英文' : '仅显单词';

    let blurKanaBtn = document.querySelector('.vs-blur-btn[data-val="kana"]');
    if (blurKanaBtn) {
        blurKanaBtn.innerText = selLang === 'en' ? '仅显音标' : '仅显假名';
        blurKanaBtn.classList.remove('jp-only'); // 挣脱日语专属束缚，允许在英语模式下显示
    }

    ZhongriHooks.emit('wordbank:ui-updated');


    const groupOverlay =
        this.getEl('group-select-overlay');

    if (
        groupOverlay?.classList.contains('active')
    ) {
        this.renderGroupRangePicker();
    }
  },

  renderStudyScope() {
    const groupSummary = this.getEl('group-study-summary');
    if (groupSummary) {
        const { sourceWords, groupLabel } = Controller.getStudyGroup();
        this.getEl('custom-group-text').textContent = groupLabel;
        groupSummary.textContent = sourceWords.length
            ? `${sourceWords.length} 个词 · 浏览、往复和强记会重复呈现词条`
            : '此分组暂无词条';
    }

    const filterSummary = this.getEl('filter-study-summary');
    const range = this.getEl('test-range-select');
    if (filterSummary && range?.value) {
        const parsedFilter = Model.parseStudyScopeKey(range.value, {
            mode: 'filter',
            lang: Model.state.currentLangMode
        });
        const label = Model.formatScopeLabel(parsedFilter.source, parsedFilter.status, Model.state.currentLangMode);
        const count = Controller.getFilterTestWords().length;
        filterSummary.textContent = `${label} · ${count.toLocaleString('zh-CN')} 词`;
    }
  },

  renderDashboard() {
    // 英语模式下显示三杠（听力杠替代读音杠），标签文字动态切换
    const currentLang = Model.getCurrentLang();
    const kanaRow = this.getEl('prog-row-kana');
    if (kanaRow) {
        // 保持 CSS 的三列网格；此前写入 flex 会让中间的进度轨道被压缩掉。
        kanaRow.hidden = false;
        kanaRow.style.removeProperty('display');
    }
    const kanaBarLabel = document.getElementById('kana-bar-label');
    if (kanaBarLabel) kanaBarLabel.innerText = currentLang === 'en' ? '听力' : '读音';

    let stats = Model.calculateStats();
    const dueItems = Model.getDueFsrsCards ? Model.getDueFsrsCards(new Date(), Model.getCurrentLang()) : [];
    const dueCountEl = this.getEl('fsrs-due-count');
    const dueDetailEl = this.getEl('fsrs-due-detail');
    const streakTextEl = this.getEl('fsrs-streak-text');
    if (dueCountEl) dueCountEl.innerText = dueItems.length;
    if (streakTextEl) streakTextEl.innerText = `连续 ${stats.streak || 0} 天`;
    if (dueDetailEl) {
        const groups = dueItems.reduce((map, item) => {
            map[item.dimension] = (map[item.dimension] || 0) + 1;
            return map;
        }, {});
        const labels = { kanji: '拼写', spelling: '拼写', reading: '读音', listening: '听力', meaning: '释义' };
        const summary = Object.entries(groups).map(([dimension, count]) => `<span class="fsrs-due-chip">${escapeHTML(labels[dimension] || dimension)}<strong>${count}</strong></span>`).join('');
        dueDetailEl.innerHTML = summary || '<span class="fsrs-empty-copy"><span class="material-symbols-rounded">task_alt</span>今天没有到期项目，继续保持节奏</span>';
    }
    const fsrsStartButton = this.getEl('btn-start-fsrs-review');
    this.getEl('stats-panel')?.classList.toggle('has-due', dueItems.length > 0);
    if (fsrsStartButton) {
        fsrsStartButton.disabled = dueItems.length === 0;
        fsrsStartButton.innerHTML = dueItems.length
            ? '<span>开始复习</span>'
            : '<span>暂无到期复习</span>';
    }
    this.renderBookSelector();
    this.renderStudyScope();

    let clearedWordsCount = 0, kanjiCount = 0, kanaCount = 0, meaningCount = 0;
    
    // Build word → lang lookup for accurate counting
    const wordLangMap = {};
    Model.db.forEach(w => { wordLangMap[Model.getWordId(w)] = w.lang || 'ja'; });
    
Object.entries(Model.mtWordClears).forEach(([wordKey, st]) => {
        if (st && typeof st === 'object') {
            if (!Object.prototype.hasOwnProperty.call(wordLangMap, wordKey)) return;
            const lang = wordLangMap[wordKey];
            if (lang !== Model.state.currentLangMode) return;
            const norm = (lang === 'en' && st.word !== undefined)
                ? { kanji: Boolean(st.kanji ?? st.word), kana: Boolean(st.kana), meaning: Boolean(st.meaning) }
                : st;
            if (norm.kanji && norm.kana && norm.meaning) clearedWordsCount++;
            if (norm.kanji) kanjiCount++;
            if (norm.kana) kanaCount++;
            if (norm.meaning) meaningCount++;
        }
    });

    let totalWordsCount = Model.db.filter(w => (w.lang || 'ja') === Model.state.currentLangMode).length;
    let masteryPercent = totalWordsCount === 0 ? 0 : ((clearedWordsCount / totalWordsCount) * 100).toFixed(1);
    let pKanji = totalWordsCount === 0 ? 0 : ((kanjiCount / totalWordsCount) * 100).toFixed(1);
    let pKana = totalWordsCount === 0 ? 0 : ((kanaCount / totalWordsCount) * 100).toFixed(1);
    let pMeaning = totalWordsCount === 0 ? 0 : ((meaningCount / totalWordsCount) * 100).toFixed(1);

    if (this.getEl('mastery-count')) this.getEl('mastery-count').innerText = clearedWordsCount;
    if (this.getEl('mastery-total')) this.getEl('mastery-total').innerText = totalWordsCount;
    if (this.getEl('mastery-percent')) this.getEl('mastery-percent').innerText = `(${masteryPercent}%)`;

    // 首页简洁状态副标题（仅展示词书与实时学习数据，无装饰性文案）
    const greetSubEl = this.getEl('home-greeting-sub');
    if (greetSubEl) {
        const langName = currentLang === 'en' ? '英语词书' : '日语词书';
        if (dueItems.length > 0) {
            const streakPart = stats.streak > 0 ? ` · 连续 ${stats.streak} 天` : '';
            greetSubEl.innerText = `${langName} · ${dueItems.length} 项待复习${streakPart}`;
        } else if (clearedWordsCount > 0) {
            greetSubEl.innerText = `${langName} · 已掌握 ${clearedWordsCount} / ${totalWordsCount} 词`;
        } else {
            greetSubEl.innerText = `${langName} · ${totalWordsCount} 词`;
        }
    }
    
    setTimeout(() => {
        if (this.getEl('mastery-bar')) this.getEl('mastery-bar').style.width = `${masteryPercent}%`;

        const setSubProgress = (id, percent) => {
            const bar = this.getEl(id);
            if (!bar) return;

            bar.style.width = `${percent}%`;
            // 0.1% 在手机上不到 1px，保留一个最小可见长度提示已有进度。
            bar.classList.toggle('has-progress', Number(percent) > 0);
        };

        setSubProgress('prog-bar-kanji', pKanji);
        setSubProgress('prog-bar-kana', pKana);
        setSubProgress('prog-bar-meaning', pMeaning);
        
        if (this.getEl('prog-txt-kanji')) this.getEl('prog-txt-kanji').innerHTML = `${kanjiCount} <span style="font-size:0.85em; opacity:0.6;">(${pKanji}%)</span>`;
        if (this.getEl('prog-txt-kana')) this.getEl('prog-txt-kana').innerHTML = `${kanaCount} <span style="font-size:0.85em; opacity:0.6;">(${pKana}%)</span>`;
        if (this.getEl('prog-txt-meaning')) this.getEl('prog-txt-meaning').innerHTML = `${meaningCount} <span style="font-size:0.85em; opacity:0.6;">(${pMeaning}%)</span>`;
    }, 50);

    let lastTxt = localStorage.getItem('lastCustomGroupTxt');
    if (!lastTxt) {
        let defFolder = Model.folders.find(f => (Model.folderLangs[f] || 'ja') === Model.state.currentLangMode) || '默认词库';
        lastTxt = `${defFolder} (第 1-10 词)`;
    }
    this.getEl('custom-group-text').innerText = lastTxt;

    this.updateTestSelects();

        let displaySel = this.getEl('test-display-select');
    if (displaySel) {
        let isEn = Model.state.currentLangMode === 'en';
        displaySel.options[0].text = isEn ? '专攻英文拼写 (点亮黄杠)' : '专攻汉字辨认 (点亮黄杠)';
        displaySel.options[1].text = isEn ? '专攻假名辨认' : '专攻假名辨认 (点亮红杠)';
        displaySel.options[2].text = isEn ? '专攻听力辨音 (点亮红杠)' : '专攻听力辨音 (点亮红杠)';
        
        // 英语模式下直接隐藏用不到的“专攻假名”选项
        displaySel.options[1].style.display = isEn ? 'none' : '';
    }

    let lastTestDisplay = localStorage.getItem('lastTestDisplay') || (Model.state.currentLangMode === 'en' ? 'audio' : 'kana');
    if (Model.state.currentLangMode === 'en' && lastTestDisplay === 'kana') {
        lastTestDisplay = 'audio';
        localStorage.setItem('lastTestDisplay', 'audio');
    }
    if (displaySel && Array.from(displaySel.options).some(o => o.value === lastTestDisplay)) {
        displaySel.value = lastTestDisplay;
        displaySel.dispatchEvent(new Event('facade-update'));
    }

    const nowDate = new Date();
    const todayKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
    let btn = this.getEl('btn-long-press');
    if (btn) {
        let isPunched = Model.records.some(r => {
            if (!r || r.type !== 'daily_punch') return false;
            const parsed = Model.parseLocalDate(r.date);
            if (!parsed) return false;
            const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
            return key === todayKey;
        });
        if(isPunched) {
            btn.className = 'btn-long-press done';
            btn.innerHTML = `<span class="lp-text"><span class="material-symbols-rounded" style="font-size:1.6rem;">task_alt</span> 今日已完成</span>`;
        } else {
            btn.className = 'btn-long-press';
            btn.innerHTML = `<div class="lp-bg"></div><span class="lp-text"><span class="material-symbols-rounded" style="font-size:1.6rem;">fingerprint</span> 长按打卡</span>`;
        }
    }
    this.renderCheckinLedger();
  },

  renderCheckinLedger() {
    const grid = this.getEl('checkin-stamp-grid');
    const summaryEl = this.getEl('checkin-ledger-summary');
    if (!grid) return;

    const toKey = d => Model.formatLocalDateKey(d);
    const stampedDates = Model.getStudiedDateSet();

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayKey = toKey(today);
    // Align 28-day grid (4 full weeks) so columns match 日..六 cleanly
    const endDow = today.getDay();
    const totalCells = 28;
    const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (21 + endDow));

    let recentStamped = 0;
    const cells = [];
    for (let i = 0; i < totalCells; i++) {
        const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
        const key = toKey(d);
        const isFuture = d.getTime() > today.getTime();
        const isToday = key === todayKey;
        const isStamped = !isFuture && stampedDates.has(key);
        if (isStamped) recentStamped++;
        const dayNum = d.getDate();
        const label = `${d.getMonth() + 1}月${dayNum}日${isStamped ? ' · 已落印' : (isToday ? ' · 今日' : '')}`;
        cells.push(
            `<span class="checkin-stamp-cell${isStamped ? ' is-stamped' : ''}${isToday ? ' is-today' : ''}${isFuture ? ' is-future' : ''}" role="listitem" title="${label}" aria-label="${label}">${dayNum}</span>`
        );
    }
    grid.innerHTML = cells.join('');
    if (summaryEl) {
        summaryEl.textContent = `近 28 天 ${recentStamped} 印`;
    }
  },

  renderBookSelector() {
      document.querySelectorAll('.book-card[data-lang]').forEach(card => {
          const language = card.dataset.lang === 'en' ? 'en' : 'ja';
          const isActive = language === Model.state.currentLangMode;
          const isLoaded = Model.builtInLoadOrder.includes(language);
          const words = Model.db.filter(word => (word.lang || 'ja') === language);
          const wordIds = new Set(words.map(word => Model.getWordId(word)));
          let mastered = 0;
          Object.entries(Model.mtWordClears).forEach(([wordId, state]) => {
              if (wordIds.has(wordId) && state && typeof state === 'object' && state.kanji && state.kana && state.meaning) mastered++;
          });
          const percent = words.length ? Math.round(mastered / words.length * 100) : 0;
          const count = card.querySelector('[data-book-count]');
          const progress = card.querySelector('[data-book-progress]');
          const progressCopy = card.querySelector('[data-book-progress-copy]');
          const status = card.querySelector('[data-book-status]');

          card.classList.toggle('active', isActive);
          card.setAttribute('aria-pressed', String(isActive));
          if (count) count.textContent = isLoaded ? `${words.length} 词 · 已掌握 ${mastered}` : '点击后载入词书';
          if (progress) progress.style.width = `${isLoaded ? percent : 0}%`;
          if (progressCopy) progressCopy.textContent = isLoaded ? `学习进度 ${percent}%` : '学习记录会安全保留';
          if (status) status.textContent = isActive ? '当前使用' : '选择';
      });
      document.querySelectorAll('.lang-pill-btn[data-lang]').forEach(btn => {
          const isActive = btn.dataset.lang === Model.state.currentLangMode;
          btn.classList.toggle('active', isActive);
          btn.setAttribute('aria-pressed', String(isActive));
      });
      const shouldAnimateLangThumb = Boolean(this._bookSelectorRendered);
      this._bookSelectorRendered = true;
      document.querySelectorAll('.header-lang-switch').forEach(group => {
          SliderMotion.syncContainer(group, shouldAnimateLangThumb);
      });
  },

  updateTestSelects() {
      const testSel = this.getEl('test-range-select');
      if (!testSel) return;
      const currentLang = Model.state.currentLangMode;
      const sourceScopes = Model.getAvailableSourceScopes(currentLang);
      const defaultSource = sourceScopes[0]?.cat || (currentLang === 'en' ? '四级词汇' : 'default');
      const rawCurrent = testSel.value || localStorage.getItem('lastTestRange') || defaultSource;
      const parsed = Model.parseStudyScopeKey(rawCurrent, { mode: 'filter', lang: currentLang });
      const validSource = sourceScopes.some(s => s.cat === parsed.source)
          ? parsed.source
          : defaultSource;
      const normalizedVal = Model.buildFilterScopeValue(validSource, parsed.status);

      testSel.innerHTML = '';
      sourceScopes.forEach(scope => {
          testSel.add(new Option(scope.text, scope.cat));
      });
      Model.getStatusFilterOptions(currentLang, { includeKnown: true })
          .filter(opt => opt.cat !== 'all')
          .forEach(opt => {
              testSel.add(new Option(opt.text, opt.cat));
          });

      if (!Array.from(testSel.options).some(o => o.value === normalizedVal)) {
          testSel.add(new Option(Model.formatScopeLabel(validSource, parsed.status, currentLang), normalizedVal));
      }
      testSel.value = normalizedVal;
      testSel.dispatchEvent(new Event('facade-update'));
      this.renderStudyScope();
  },

    renderStudyCard(anim = 'none') {
    let idx = Model.state.studyQueue[Model.state.currentIndex];
    let w = Model.db[idx];

    if (!Number.isInteger(idx) || !w) {
        Model.state.isAnimating = false;
        showToast('当前学习词条无法读取，请重新选择词组');
        this.getEl('btn-exit-study')?.click();
        return;
    }

    const wordLanguage = w.lang === 'en' ? 'en' : 'ja';
    this.getEl('w-word').lang = wordLanguage;
    this.getEl('w-kana').lang = wordLanguage;

    let mode = this.getEl('next-display-mode').value;
    
    let isMemTest = (Model.state.mode === 'memory-test');
    let isRote = (Model.state.mode === 'rote-learning');
    let isFilterTest = (Model.state.mode === 'filter-test');
    let isFsrsReview = (Model.state.mode === 'fsrs-review');
    let forceRoteFull = false;
    if (isRote) {
    let isFirstAppearance = ROTE_CORE.isFirstAppearance(
        Model.state.studyQueue,
        Model.state.currentIndex
    );
    if (isFirstAppearance) { 
        forceRoteFull = true; 
        mode = 'all'; 
        Model.state.mtStep = 1; 
    }
}

    if (Model.state.mode === 'dual-track') {
        Model.state.dtWordAppearanceMap[idx] = (Model.state.dtWordAppearanceMap[idx] || 0) + 1;
        let count = Model.state.dtWordAppearanceMap[idx];
        const rawSubMode = ((count - 1) % 5 < 3) ? 'choice' : 'spell';
        const skipPhraseSpell = localStorage.getItem('skipPhraseSpell') === 'true';
        const isMultiWordEn = w.lang === 'en' && getEnglishPhraseMeta(w.word).isMultiWord;
        Model.state.dtSubMode = (rawSubMode === 'spell' && skipPhraseSpell && isMultiWordEn) ? 'choice' : rawSubMode;
        mode = 'all';
    }

    if (isMemTest) {
        let remain = Model.state.studyQueue.length;
        let total = Model.state.mtBaseQueue.length;
        this.getEl('progress-text').innerText = `Round ${Model.state.mtRound} : ${total - remain + 1} / ${total}`;
    } else {
        this.getEl('progress-text').innerText = `${Model.state.currentIndex + 1} / ${Model.state.studyQueue.length}`;
    }
    
    if (Model.state.mode === 'pendulum' || Model.state.mode === 'dual-track' || isMemTest || isRote || isFilterTest) {
        this.updatePixelMatrix(); 
    }

    let card = this.getEl('flash-card');
    let visuals = this.getCardVisuals(w.type, w.lang);
    this.applyCardVisuals(card, visuals);
    const flashWmLayer = card.querySelector('.watermark-layer');
    if (flashWmLayer) flashWmLayer.style.background = visuals.bg;
    this.getEl('flash-watermark').innerHTML = visuals.wm; 
    
    card.classList.remove(
    'anim-slide-next',
    'anim-slide-prev',
    'anim-slide-out-left',
    'anim-slide-out-right',
    'anim-slide-in-right',
    'anim-slide-in-left',
    'study-card-exit-next',
    'study-card-exit-prev',
    'study-card-enter-next',
    'study-card-enter-prev',
    'study-feedback-correct',
    'study-feedback-wrong',
    'shimmering'
);
void card.offsetWidth;
    
    // 提取公共无障碍播报逻辑，自动过滤掉非纯文本的假名修饰符
    const triggerSRAnnouncement = () => {
        let announcer = document.getElementById('sr-announcer');
        if (announcer && w && w.word && w.word !== 'HINT_CARD') {
            if (isFsrsReview && !Model.state.fsrsAnswerRevealed) {
                const item =
                    Model.state.fsrsReviewItems?.[Model.state.currentIndex];
                const labels = {
                    kanji: '拼写',
                    spelling: '拼写',
                    reading: '读音',
                    listening: '听力',
                    meaning: '释义'
                };
                announcer.innerText =
                    `请回忆${labels[item?.dimension] || '答案'}，按空格揭晓。`;
                return;
            }
            const isEn = w.lang === 'en';
            if (isEn) {
                announcer.innerText = `Current word: ${w.word}. Meaning: ${w.meaning}.`;
            } else {
                let cleanKana = (w.kana || '').replace(/[【】\[\]()]/g, '');
                announcer.innerText = `当前单词：${w.word}。假名：${cleanKana}。`;
            }
        }
    };

    if (anim !== 'none' && !isMotionReduced()) {
        Model.state.isAnimating = true;

        const exitClass = anim === 'next'
            ? 'study-card-exit-next'
            : 'study-card-exit-prev';

        const enterClass = anim === 'next'
            ? 'study-card-enter-next'
            : 'study-card-enter-prev';

        card.classList.add(exitClass);

        window.setTimeout(() => {
            this.updateCardContent(
                w,
                visuals,
                mode,
                forceRoteFull,
                isMemTest,
                isRote,
                isFilterTest,
                isFsrsReview
            );

            triggerSRAnnouncement();

            card.classList.remove(exitClass);
            void card.offsetWidth;
            card.classList.add(enterClass);

            window.setTimeout(() => {
                card.classList.remove(enterClass);
                Model.state.isAnimating = false;
            }, 140);
        }, 100);
    } else {
        this.updateCardContent(
            w,
            visuals,
            mode,
            forceRoteFull,
            isMemTest,
            isRote,
            isFilterTest,
            isFsrsReview
        );

        triggerSRAnnouncement();
        Model.state.isAnimating = false;
    }
  },


    updateCardContent(w, visuals, mode, forceRoteFull, isMemTest, isRote, isFilterTest, isFsrsReview) {
    VisibleTypingUI.detach();
    VisibleTypingUI.setTemporaryPeek(false);
    const isEnglish = w.lang === 'en';
    
    // 动态修改提示按钮的文案
    let hintBtn = this.getEl('btn-mt-show-hint');
    if (hintBtn) {
        hintBtn.innerText = isEnglish ? '听不清？点击朗读例句' : '听不清？显示假名';
        hintBtn.style.display = '';
    }

    this.getEl('mt-blind-audio-ui').classList.add('hidden');
    this.getEl('capsule-fsrs-review')?.classList.add('hidden');

    this.getEl('w-word').style.display = 'block';
    this.getEl('w-kana').style.display = 'block';
    this.getEl('w-meaning').style.display = 'block';
    this.getEl('w-type').style.display = 'flex';
    this.getEl('w-example-box').style.display = 'block';


    let mask = (str) => '■'.repeat(Array.from(str || '').length);
    let maskFixed = "■■■"; 

    if (isFsrsReview) {
        const item =
            Model.state.fsrsReviewItems?.[Model.state.currentIndex];
        const vm = STUDY_CARD_VM.buildFsrsCardViewModel({
            word: w,
            dimension: item?.dimension || 'meaning',
            isRevealed: Model.state.fsrsAnswerRevealed === true,
            isEnglish,
            showRootsPref: SETTINGS_STORE.getBool('showRoots')
        });

        this.applyDeclarativeCardViewModel(vm, w, visuals);
        this.getEl('capsule-pendulum').classList.add('hidden');
        this.getEl('capsule-filter-test').classList.add('hidden');
        this.getEl('capsule-filter-judge').classList.add('hidden');
        this.getEl('dual-track-ui').classList.add('hidden');
        this.getEl('memory-test-ui').classList.add('hidden');
        this.getEl('capsule-fsrs-review').classList.remove('hidden');
        this.getEl('btn-display-mode-trigger').style.display = 'none';
        this.syncRootsDisplay();
        this.updatePixelMatrix();
        if (vm.autoSpeakOnRender) {
            window.setTimeout(() => Hardware.speakWord(w), 80);
        }
        return;
    }

    if (isFilterTest) {
        const st = Model.state.ftState;
        const vm = STUDY_CARD_VM.buildFilterTestCardViewModel({
            word: w,
            displayMode: this.getEl('test-display-select').value || 'kana',
            ftState: st,
            ftHint: Model.state.ftHint,
            showKanaHint: Model.state.ftShowKanaHint,
            isEnglish,
            showRootsPref: SETTINGS_STORE.getBool('showRoots')
        });

        this.applyDeclarativeCardViewModel(vm, w, visuals);
        if (vm.autoSpeakOnRender) {
            Hardware.speakWord(w);
        }

        this.getEl('capsule-pendulum').classList.add('hidden');
        this.getEl('dual-track-ui').classList.add('hidden');
        this.getEl('memory-test-ui').classList.add('hidden');
        this.getEl('btn-display-mode-trigger').style.display = 'none';

        if (st === 'C') {
            this.getEl('capsule-filter-test').classList.add('hidden');
            this.getEl('capsule-filter-judge').classList.remove('hidden');
        } else {
            this.getEl('capsule-filter-judge').classList.add('hidden');
            this.getEl('capsule-filter-test').classList.remove('hidden');
            let blurBtn = this.getEl('ft-blur');
            if (st === 'B') blurBtn.style.display = 'none';
            else blurBtn.style.display = 'flex';
        }

        this.syncRootsDisplay();
        return;
    }

    let showWord = true, showKana = !isEnglish, showMeaning = true;

    let isDtSpell = (Model.state.mode === 'dual-track' && Model.state.dtSubMode === 'spell');
    let isDtChoice = (Model.state.mode === 'dual-track' && Model.state.dtSubMode === 'choice');

    // 🚀 针对英语模式的往复测验：拼写阶段隐藏英文单词（变马赛克），并确保释义可见
    if (isEnglish && isDtSpell) {
        showWord = false;
    }
    
        if (isRote && mode !== 'all' && !forceRoteFull) {
        if (mode === 'word') {
            if (isEnglish) {
                /*
                 * 英语“英文”模式：
                 * 先显示释义，让用户根据释义拼写英文。
                 */
                showWord = false;
                showKana = false;
                showMeaning = true;
            } else {
                showKana = Model.state.mtStep > 1;
                showMeaning = false;
            }
        } else if (mode === 'kana') {
            if (isEnglish) {
                showWord = false;
                showKana = true;
                showMeaning = false;
            } else {
                showWord = Model.state.mtStep > 1;
                showMeaning = false;
            }
        } else if (mode === 'meaning') {
            showWord = false;
            showKana = isEnglish ? false : Model.state.mtStep > 1;
            showMeaning = true;
        }
    }

    const wordIsMasked = !showWord && !isMemTest;

    /*
     * 英文单词隐藏时固定使用三个方块。
     * 不再按照单词字母数量生成方块，避免长单词冲出卡片。
     */
    let finalWord = wordIsMasked
        ? (isEnglish ? maskFixed : mask(w.word))
        : w.word;

    let wWordEl = this.getEl('w-word');
    wWordEl.innerText = finalWord;

    let wLen = Array.from(w.word || '').length;

    if (isEnglish) {
        if (wordIsMasked) {
            wWordEl.style.fontSize = '2.8rem';
        } else if (wLen >= 14) {
            wWordEl.style.fontSize = '1.8rem';
        } else if (wLen >= 11) {
            wWordEl.style.fontSize = '2.2rem';
        } else if (wLen >= 8) {
            wWordEl.style.fontSize = '2.8rem';
        } else if (wLen >= 5) {
            wWordEl.style.fontSize = '3.5rem';
        } else {
            wWordEl.style.fontSize = '4.2rem';
        }
    } else {
        if (wLen >= 10) {
            wWordEl.style.fontSize = '1.8rem';
        } else if (wLen >= 7) {
            wWordEl.style.fontSize = '2.2rem';
        } else if (wLen >= 5) {
            wWordEl.style.fontSize = '2.6rem';
        } else {
            wWordEl.style.fontSize = '';
        }
    }
 

    const isEnglishRoteSpell =
        isEnglish &&
        isRote &&
        !forceRoteFull &&
        Model.state.mtStep === 1 &&
        (mode === 'word' || mode === 'meaning');

    const isEnglishMemorySpell =
        isEnglish &&
        isMemTest &&
        Model.state.mtRound === 2;

    const hideEnglishPhonetic =
        isEnglish &&
        (
            isDtSpell ||
            isEnglishRoteSpell ||
            isEnglishMemorySpell
        );

    if (!isEnglish) {
        this.getEl('w-kana').innerText =
            (!showKana && !isMemTest)
                ? mask((w.kana || '').replace(/[【】\[\]()]/g, ''))
                : (w.kana || '');
    } else {
        this.getEl('w-kana').innerText = w.phonetic || '';
        this.getEl('w-kana').style.display =
            hideEnglishPhonetic ? 'none' : 'block';
    }
    this.getEl('w-meaning').innerText = (!showMeaning && !isMemTest) ? mask(w.meaning) : w.meaning;
    this.getEl('w-type').innerHTML = visuals.tagsHTML; 
    
    let rootsEl = this.getEl('w-roots');
    if (rootsEl) {
        let showRootsPref = localStorage.getItem('showRoots') !== 'false';
        if (isEnglish && w.roots && showRootsPref) {
            let maskW = (!showWord && !isMemTest);
            let maskM = (!showMeaning && !isMemTest);
            rootsEl.innerHTML = this.renderRoots(w.roots, maskW, maskM);
            rootsEl.style.display = 'flex';
        } else {
            rootsEl.style.display = 'none';
        }
    }

    let isStarred = Model.isStarred(w);
    let starBtn = this.getEl('star-btn');
    let starIcon = this.getEl('star-icon');
    if (starBtn && starIcon) {
        starIcon.style.fontVariationSettings = isStarred ? "'FILL' 1" : "'FILL' 0";
        if (isStarred) starBtn.classList.add('active');
        else starBtn.classList.remove('active');
        starBtn.setAttribute('aria-pressed', String(isStarred));
        starBtn.setAttribute(
            'aria-label',
            isStarred ? '取消收藏' : '收藏单词'
        );
        starBtn.style.display = 'block';
    }

    if (!isMemTest && !isRote) {
        this.getEl('w-kana').style.display =
            hideEnglishPhonetic ? 'none' : 'block';

        this.getEl('w-meaning').style.display =
            isDtChoice ? 'none' : 'block';
    } else if (!isMemTest) {
        this.getEl('w-kana').style.display =
            hideEnglishPhonetic ? 'none' : 'block';

        this.getEl('w-meaning').style.display = 'block';
    }
    
    const isEnglishRoteTraining = isEnglish && isRote && !forceRoteFull;
    let hideSpeaker =
        isDtSpell ||
        isMemTest ||
        isEnglishRoteTraining ||
        (isRote && !isEnglish && mode !== 'kana' && mode !== 'all' && !forceRoteFull);
    this.getEl('btn-speaker').style.display = hideSpeaker ? 'none' : 'inline-flex';
    
    let displayTrigger = this.getEl('btn-display-mode-trigger');
    if (displayTrigger) displayTrigger.style.display = (Model.state.mode === 'dual-track' || isMemTest) ? 'none' : 'inline-flex';

    this.renderExampleBox(w.example, 'w-example-box', Model.state.mode === 'dual-track' ? Model.state.dtSubMode : 'normal', w);

        if (!isMemTest && !isRote && Model.state.mode !== 'dual-track') {
            ['word','kana','type','meaning'].forEach(k => {
                let el = this.getEl(`w-${k}`);
                if(!el) return;
                el.className = (k === 'word') ? 'word-main blur-target' : (k === 'type' ? 'type-row blur-target' : `${k}-row blur-target`);
                if (mode !== 'all' && mode !== k && !(mode === 'meaning' && k === 'type')) {
                    el.classList.add('blur-text');
                    el.setAttribute('aria-hidden', 'true');
                } else {
                    el.removeAttribute('aria-hidden');
                }
            });
            
            let rEl = this.getEl('w-roots');
            if (rEl) {
                rEl.className = 'roots-row'; // 容器本身不模糊，针对内部精细模糊
                // 修复：补上变量声明，读取设置，防止 JS 崩溃
                let isShowRoots = localStorage.getItem('showRoots') !== 'false';
                if (isEnglish && w.roots && isShowRoots) {
                    let blurW = (mode !== 'all' && mode !== 'word');
                    let blurM = (mode !== 'all' && mode !== 'meaning');
                    rEl.querySelectorAll('.r-text').forEach(n => {
                        if (blurW) { n.classList.add('blur-text'); n.setAttribute('aria-hidden', 'true'); }
                    });
                    rEl.querySelectorAll('.r-mean').forEach(n => {
                        if (blurM) { n.classList.add('blur-text'); n.setAttribute('aria-hidden', 'true'); }
                    });
                }
            }

        let exBox = this.getEl('w-example-box'); exBox.className = 'dt-example-box blur-target';
        if (mode !== 'all' && mode !== 'meaning') {
            exBox.classList.add('blur-text');
            exBox.setAttribute('aria-hidden', 'true');
        } else {
            exBox.removeAttribute('aria-hidden');
        }
    } else if (isMemTest) {
        ['word','kana','type','meaning'].forEach(k => { let el = this.getEl(`w-${k}`); if(el) { el.className = (k === 'word') ? 'word-main' : (k === 'type' ? 'type-row' : `${k}-row`); el.removeAttribute('aria-hidden'); } });
        let rEl = this.getEl('w-roots'); if(rEl) rEl.className = 'roots-row';
        this.getEl('w-example-box').className = 'dt-example-box'; this.getEl('w-example-box').style.display = 'none'; this.getEl('w-example-box').removeAttribute('aria-hidden');
    } else if (forceRoteFull) {
        ['word','kana','type','meaning'].forEach(k => { let el = this.getEl(`w-${k}`); if(el) { el.className = (k === 'word') ? 'word-main' : (k === 'type' ? 'type-row' : `${k}-row`); el.removeAttribute('aria-hidden'); } });
        let rEl = this.getEl('w-roots'); if(rEl) rEl.className = 'roots-row';
        this.getEl('w-example-box').className = 'dt-example-box'; this.getEl('w-example-box').style.display = 'block'; this.getEl('w-example-box').removeAttribute('aria-hidden');
        } else {
        ['word','kana','type','meaning'].forEach(k => { let el = this.getEl(`w-${k}`); if(el) { el.className = (k === 'word') ? 'word-main' : (k === 'type' ? 'type-row' : `${k}-row`); el.removeAttribute('aria-hidden'); } });
        let rEl = this.getEl('w-roots'); if(rEl) rEl.className = 'roots-row';
        this.getEl('w-example-box').className = 'dt-example-box';
        // 🚀 修复：如果在往复测验的拼写阶段（isDtSpell），强制隐藏例句防作弊
        if ((isRote && mode !== 'all') || isDtSpell) this.getEl('w-example-box').style.display = 'none';
        this.getEl('w-example-box').removeAttribute('aria-hidden');
    }


    this.getEl('capsule-pendulum').classList.add('hidden');
    this.getEl('capsule-filter-test').classList.add('hidden');
    this.getEl('capsule-filter-judge').classList.add('hidden');
    this.getEl('dual-track-ui').classList.add('hidden');
    this.getEl('memory-test-ui').classList.add('hidden');
    this.getEl('dt-spell-area')?.classList.add('hidden');
    this.getEl('dt-choice-area')?.classList.add('hidden');
    this.getEl('mt-spell-area')?.classList.add('hidden');
    this.getEl('mt-choice-area')?.classList.add('hidden');
    
    if (Model.state.mode === 'pendulum' || (isRote && (forceRoteFull || mode === 'all'))) {
      this.getEl('capsule-pendulum').classList.remove('hidden');
      this.getEl('btn-prev').disabled = Model.state.currentIndex === 0;
      this.getEl('btn-next').style.display = (Model.state.currentIndex === Model.state.studyQueue.length - 1) ? 'none' : 'flex';
      this.getEl('btn-finish').style.display = (Model.state.currentIndex === Model.state.studyQueue.length - 1) ? 'flex' : 'none';
    } else if (Model.state.mode === 'dual-track') {
      this.getEl('dual-track-ui').classList.remove('hidden');
      this.renderDualTrackUI(w);
    } else if (isMemTest || (isRote && !forceRoteFull)) {
      this.getEl('memory-test-ui').classList.remove('hidden');
      if (isRote) {
          this.renderRoteLearningUI(w, mode);
      } else {
          this.renderMemoryTestUI(w, mode);
      }
    }
    
    VisibleTypingUI.displayPolicy.setPhase(`${Model.state.mode}:${Model.state.currentIndex}:${mode}`, Model.state.mode, mode, isEnglish);
    VisibleTypingUI._peeking = false;
    const vtAttached = VisibleTypingUI.attach(w, {
        mode: Model.state.mode,
        displayMode: mode,
        forceRoteFull
    });

    if (isMemTest && (Model.state.mtRound === 1 || Model.state.mtRound === 2)) {
        Hardware.speakWord(w);
    } else {
        let autoSpeak = localStorage.getItem('autoSpeak') !== 'false';
        if (autoSpeak && !hideSpeaker) {
            Hardware.speakWordWithChain(w, null, {
                mode: Model.state.mode,
                isWordVisible: vtAttached || mode === 'all'
            });
        }
    }

    this.syncRootsDisplay();
  },

    renderExampleBox(exString, boxId, mode = 'normal', targetWordObj = null) {
    let exBox = this.getEl(boxId);
    if (!exBox) return;
    
    if (!exString || typeof exString !== 'string') {
        exBox.style.display = 'none';
        exBox.innerHTML = '';
        return;
    }

    let processedStr = exString;
    // 🚀 终极修复：强制将英语例句的 || 替换为正确的翻译分隔符 /
    if (processedStr.includes('||') && !processedStr.includes('/')) {
        processedStr = processedStr.replace(/\|\|/g, '/');
    }

    if (mode === 'spell' && targetWordObj) {
        processedStr = processedStr.replace(/\\overset\{([^\}]+)\}\{([^\}]+)\}/g, (match, ruby, kanji) => {
            if (targetWordObj.word.includes(kanji) || targetWordObj.kana === ruby) return `\\overset{○}{${kanji}}`; return match;
        });
    }

    let htmlStr = processedStr.split('||').map(blk => {
        let parts = blk.split('/'); 
        let jpPart = parts[0] ? parts[0].trim() : "暂无例句"; 
        let cnPart = parts[1] ? parts[1].trim() : "";
        
        let pureJpText = jpPart.replace(/\$/g, '').replace(/\\overset\{[^\}]+\}\{([^\}]+)\}/g, '$1');
        let safeJpPart = escapeHTML(jpPart).replace(/\\＆/g, '\\&');
        
        safeJpPart = safeJpPart.replace(/\$\\overset\{([^\}]+)\}\{([^\}]+)\}\$/g, '<ruby>$2<rt>$1</rt></ruby>');

        if (mode === 'normal' && targetWordObj && targetWordObj.word && !safeJpPart.includes('<ruby>')) {
            const targetToken = String(targetWordObj.word).trim();
            if (targetToken.length >= 2) {
                const escapedToken = escapeRegExp(escapeHTML(targetToken));
                const re = targetWordObj.lang === 'en'
                    ? new RegExp(`\\b(${escapedToken})\\b`, 'i')
                    : new RegExp(`(${escapedToken})`);
                safeJpPart = safeJpPart.replace(re, '<span class="vt-example-target" title="点击挖空跟打">$1</span>');
            }
        }

        let safeCnPart = escapeHTML(cnPart);
        const wordLang = targetWordObj?.lang === 'en' ? 'en' : 'ja';
        let jpBoxHTML = `<div class="dt-ex-jp" role="button" tabindex="0" aria-label="朗读例句" data-speak="${escapeHTML(pureJpText)}"><span class="material-symbols-rounded ex-speaker" aria-hidden="true">volume_up</span><span class="example-text" lang="${wordLang}">${safeJpPart}</span></div>`;

        if (mode === 'choice' && cnPart) { 
            return `<div class="ex-item">${jpBoxHTML}<div class="dt-ex-cn hidden-translation" data-text="${safeCnPart}"><span class="material-symbols-rounded" style="font-size:1.1rem;">lock</span> 答对选项后解密</div></div>`; 
        }
        return `<div class="ex-item">${jpBoxHTML}<div class="dt-ex-cn revealed-translation">${safeCnPart}</div></div>`;

    }).join('');
    
    if (!htmlStr.replace(/<[^>]*>/g, '').trim()) { 
        exBox.style.display = 'none'; 
        exBox.innerHTML = ''; 
        return; 
    }

    exBox.innerHTML = htmlStr;
    exBox.style.display = '';
  },


  renderDualTrackUI(wObj) {
      if (Model.state.dtSubMode === 'spell') {
          this.getEl('dt-choice-area').classList.add('hidden'); this.getEl('dt-spell-area').classList.remove('hidden');
          RomajiEngine.reset(); EnglishInput.reset();
          let inputEl = this.getEl('dt-spell-input'); inputEl.innerHTML = ''; inputEl.classList.remove('error-state', 'shake-anim');
          View.renderQwertyKeyboard('dt-spell-keyboard', inputEl, wObj, null);
      }
 else if (Model.state.dtSubMode === 'choice') {
          this.getEl('dt-spell-area').classList.add('hidden'); this.getEl('dt-choice-area').classList.remove('hidden');
          let targetMeaning = wObj.meaning;
          const wordLang = wObj.lang || 'ja';
          let pool = Model.db.filter(x => (x.lang || 'ja') === wordLang && x.folder === wObj.folder && x.type === wObj.type && x.word !== wObj.word && x.meaning !== targetMeaning);
          if (pool.length < 3) pool = Model.db.filter(x => (x.lang || 'ja') === wordLang && x.word !== wObj.word && x.meaning !== targetMeaning);
          pool = pool.sort(() => Math.random() - 0.5);
          const seenChoices = new Set([String(targetMeaning || '').trim()]);
          let choices = [{ text: targetMeaning, correct: true }];
          for (const x of pool) {
              if (choices.length >= 4) break;
              const txt = String(x.meaning || '').trim();
              if (!txt || seenChoices.has(txt)) continue;
              seenChoices.add(txt);
              choices.push({ text: txt, correct: false });
          }
          choices.sort(() => Math.random() - 0.5);
          let cb = this.getEl('dt-choice-buttons'); cb.innerHTML = '';
          choices.forEach((c, idx) => { 
              let btn = document.createElement('div'); btn.className = 'dt-choice-btn'; 
              btn.setAttribute('tabindex', '0');
              btn.setAttribute('role', 'button');
              let label = String.fromCharCode(65 + idx); // 生成 A, B, C, D
              let labelSpan = document.createElement('span'); labelSpan.className = 'choice-label'; labelSpan.innerText = label + '.';
              let textSpan = document.createElement('span'); textSpan.innerText = c.text;
              btn.appendChild(labelSpan); btn.appendChild(textSpan);
              btn.onpointerdown = (e) => { e.preventDefault(); Controller.handleDtChoiceClick(btn, c.correct); }; 
              cb.appendChild(btn); 
          });
      }
  },
  
  setEnglishCardWord(wObj, masked = false, visible = true) {
      const wordEl = this.getEl('w-word');
      if (!wordEl) return;

      if (!visible) {
          wordEl.style.display = 'none';
          return;
      }

      wordEl.innerText = masked ? '■■■' : (wObj.word || '');
      wordEl.style.display = 'block';

      if (masked) {
          wordEl.style.fontSize = '2.8rem';
          return;
      }

      const wordLength = Array.from(wObj.word || '').length;
      if (wordLength >= 14) wordEl.style.fontSize = '1.8rem';
      else if (wordLength >= 11) wordEl.style.fontSize = '2.2rem';
      else if (wordLength >= 8) wordEl.style.fontSize = '2.8rem';
      else if (wordLength >= 5) wordEl.style.fontSize = '3.5rem';
      else wordEl.style.fontSize = '4.2rem';
  },

  showEnglishRoteFullCard(wObj) {
      const phoneticEl = this.getEl('w-kana');
      const meaningEl = this.getEl('w-meaning');
      const typeEl = this.getEl('w-type');
      const rootsEl = this.getEl('w-roots');
      const exampleEl = this.getEl('w-example-box');
      const blindAudioUi = this.getEl('mt-blind-audio-ui');

      if (blindAudioUi) blindAudioUi.classList.add('hidden');

      this.setEnglishCardWord(wObj, false, true);

      if (phoneticEl) {
          phoneticEl.innerText = wObj.phonetic || '';
          phoneticEl.style.display = 'block';
      }

      if (meaningEl) {
          meaningEl.innerText = wObj.meaning || '';
          meaningEl.style.display = 'block';
      }

      if (typeEl) typeEl.style.display = 'flex';

      if (rootsEl) {
          const showRoots = localStorage.getItem('showRoots') !== 'false';
          if (showRoots && wObj.roots) {
              rootsEl.innerHTML = this.renderRoots(wObj.roots, false, false);
              rootsEl.style.display = 'flex';
          } else {
              rootsEl.style.display = 'none';
          }
      }

      this.renderExampleBox(wObj.example, 'w-example-box', 'normal', wObj);
      if (exampleEl && wObj.example) exampleEl.style.display = 'block';

      this.syncRootsDisplay();
      this.revealStudyAnswer();
  },

  showJapaneseRoteFullCard(wObj) {
      const wordEl = this.getEl('w-word');
      const kanaEl = this.getEl('w-kana');
      const meaningEl = this.getEl('w-meaning');
      const typeEl = this.getEl('w-type');
      const rootsEl = this.getEl('w-roots');
      const exampleEl = this.getEl('w-example-box');
      const blindAudioUi = this.getEl('mt-blind-audio-ui');

      if (blindAudioUi) blindAudioUi.classList.add('hidden');

      if (wordEl) {
          wordEl.innerText = wObj.word || '';
          wordEl.style.display = 'block';
      }

      if (kanaEl) {
          kanaEl.innerText = (wObj.kana || '').replace(/[【】\[\]()]/g, '');
          kanaEl.style.display = 'block';
      }

      if (meaningEl) {
          meaningEl.innerText = wObj.meaning || '';
          meaningEl.style.display = 'block';
      }

      if (typeEl) typeEl.style.display = 'flex';
      if (rootsEl) rootsEl.style.display = 'none';

      this.renderExampleBox(wObj.example, 'w-example-box', 'normal', wObj);
      if (exampleEl) {
          exampleEl.style.display = wObj.example ? 'block' : 'none';
      }

      this.revealStudyAnswer();
  },

  showRoteFullCard(wObj) {
      if (wObj.lang === 'en') {
          this.showEnglishRoteFullCard(wObj);
      } else {
          this.showJapaneseRoteFullCard(wObj);
      }
  },

  renderRoteChoiceButtons(wObj, displayMode, answerField) {
      const choiceArea = this.getEl('mt-choice-area');
      const choiceButtons = this.getEl('mt-choice-buttons');

      if (!choiceArea || !choiceButtons) return;

      const targetText = String(wObj[answerField] || '').trim();

      if (!targetText) {
          choiceArea.classList.add('hidden');
          showToast('当前词条缺少训练所需字段，已跳过');
          window.setTimeout(() => Controller.mtAdvanceNext(), 300);
          return;
      }

      choiceArea.classList.remove('hidden');

      const language = wObj.lang === 'en' ? 'en' : 'ja';
      const candidates = Model.db
          .filter(candidate => {
              const candidateLanguage = candidate.lang === 'en' ? 'en' : 'ja';
              const candidateText = String(candidate[answerField] || '').trim();

              return (
                  candidateLanguage === language &&
                  candidate !== wObj &&
                  candidateText &&
                  candidateText !== targetText
              );
          })
          .sort(() => Math.random() - 0.5);

      const seen = new Set([targetText]);
      const choices = [{ text: targetText, correct: true }];

      for (const candidate of candidates) {
          const text = String(candidate[answerField] || '').trim();
          if (seen.has(text)) continue;

          seen.add(text);
          choices.push({ text, correct: false });

          if (choices.length === 4) break;
      }

      choices.sort(() => Math.random() - 0.5);
      choiceButtons.innerHTML = '';

      choices.forEach((choice, index) => {
          const button = document.createElement('div');
          button.className = 'dt-choice-btn choice-flip-anim';
          button.setAttribute('tabindex', '0');
          button.setAttribute('role', 'button');

          const label = document.createElement('span');
          label.className = 'choice-label';
          label.innerText = String.fromCharCode(65 + index) + '.';

          const text = document.createElement('span');
          text.innerText = choice.text;

          button.appendChild(label);
          button.appendChild(text);
          button.onpointerdown = event => {
              event.preventDefault();
              Controller.handleMtChoiceClick(
                  button,
                  choice.correct,
                  wObj,
                  displayMode
              );
          };
          choiceButtons.appendChild(button);
      });
  },

  renderJapaneseRoteUI(wObj, displayMode) {
      const mode = ROTE_CORE.normalizeMode('ja', displayMode);
      const step = ROTE_CORE.normalizeStep(Model.state.mtStep);
      const stepConfig = ROTE_CORE.getStep('ja', mode, step);
      const wordEl = this.getEl('w-word');
      const kanaEl = this.getEl('w-kana');
      const meaningEl = this.getEl('w-meaning');
      const typeEl = this.getEl('w-type');
      const rootsEl = this.getEl('w-roots');
      const exampleEl = this.getEl('w-example-box');
      const speakerEl = this.getEl('btn-speaker');
      const spellArea = this.getEl('mt-spell-area');
      const choiceArea = this.getEl('mt-choice-area');
      const blindAudioUi = this.getEl('mt-blind-audio-ui');

      if (spellArea) spellArea.classList.add('hidden');
      if (choiceArea) choiceArea.classList.add('hidden');
      if (blindAudioUi) blindAudioUi.classList.add('hidden');
      if (rootsEl) rootsEl.style.display = 'none';
      if (exampleEl) exampleEl.style.display = 'none';
      if (speakerEl) speakerEl.style.display = 'none';

      [wordEl, kanaEl, meaningEl, typeEl].forEach(element => {
          if (!element) return;
          element.style.display = 'none';
          element.classList.remove('blur-text');
          element.removeAttribute('aria-hidden');
      });

      if (stepConfig.prompt.includes('word') && wordEl) {
          wordEl.innerText = wObj.word || '';
          wordEl.style.display = 'block';
      }

      if (stepConfig.prompt.includes('kana') && kanaEl) {
          kanaEl.innerText = (wObj.kana || '').replace(/[【】\[\]()]/g, '');
          kanaEl.style.display = 'block';
      }

      if (stepConfig.prompt.includes('meaning') && meaningEl) {
          meaningEl.innerText = wObj.meaning || '';
          meaningEl.style.display = 'block';
      }

      if (stepConfig.test === 'spell') {
          spellArea.classList.remove('hidden');
          RomajiEngine.reset();
          EnglishInput.reset();

          const inputEl = this.getEl('mt-spell-input');
          inputEl.innerHTML = '';
          inputEl.classList.remove('error-state', 'shake-anim');
          this.renderQwertyKeyboard('mt-spell-keyboard', inputEl, wObj, mode);
          return;
      }

      this.renderRoteChoiceButtons(
          wObj,
          mode,
          stepConfig.answer
      );
  },

  renderRoteLearningUI(wObj, displayMode) {
      const language = wObj.lang === 'en' ? 'en' : 'ja';
      const mode = ROTE_CORE.normalizeMode(language, displayMode);

      if (mode !== displayMode) {
          const modeSelect = this.getEl('next-display-mode');
          if (modeSelect) {
              modeSelect.value = mode;
              modeSelect.dispatchEvent(new Event('facade-update'));
          }
          localStorage.setItem('displayMode', mode);
      }

      if (language === 'en') {
          this.renderEnglishRoteUI(wObj, mode);
      } else {
          this.renderJapaneseRoteUI(wObj, mode);
      }
  },

  renderEnglishRoteUI(wObj, displayMode) {
      const spellArea = this.getEl('mt-spell-area');
      const choiceArea = this.getEl('mt-choice-area');
      const blindAudioUi = this.getEl('mt-blind-audio-ui');
      const wordEl = this.getEl('w-word');
      const phoneticEl = this.getEl('w-kana');
      const meaningEl = this.getEl('w-meaning');
      const typeEl = this.getEl('w-type');
      const rootsEl = this.getEl('w-roots');
      const exampleEl = this.getEl('w-example-box');
      const speakerEl = this.getEl('btn-speaker');

      if (spellArea) spellArea.classList.add('hidden');
      if (choiceArea) choiceArea.classList.add('hidden');
      if (blindAudioUi) blindAudioUi.classList.add('hidden');

      let mode = ROTE_CORE.normalizeMode('en', displayMode);

      if (mode !== displayMode) {
          const modeSelect = this.getEl('next-display-mode');
          if (modeSelect) {
              modeSelect.value = mode;
              modeSelect.dispatchEvent(new Event('facade-update'));
          }
          localStorage.setItem('displayMode', mode);
      }

      const step = ROTE_CORE.normalizeStep(Model.state.mtStep);
      const stepConfig = ROTE_CORE.getStep('en', mode, step);
      let currentTestType = stepConfig.test;
      let isMeaning = false;
      let targetText = '';

      [wordEl, phoneticEl, meaningEl, typeEl].forEach(el => {
          if (!el) return;
          el.classList.remove('blur-text');
          el.removeAttribute('aria-hidden');
      });

      if (wordEl) wordEl.style.display = 'none';
      if (phoneticEl) phoneticEl.style.display = 'none';
      if (meaningEl) meaningEl.style.display = 'none';
      if (typeEl) typeEl.style.display = 'none';
      if (rootsEl) rootsEl.style.display = 'none';
      if (exampleEl) exampleEl.style.display = 'none';
      if (speakerEl) speakerEl.style.display = 'none';

      if (mode === 'word') {
          if (step === 1) {
              currentTestType = 'spell';
              this.setEnglishCardWord(wObj, true, true);

              if (meaningEl) {
                  meaningEl.innerText = wObj.meaning || '';
                  meaningEl.style.display = 'block';
              }
              if (typeEl) typeEl.style.display = 'flex';
          } else {
              currentTestType = 'choice-meaning';
              isMeaning = true;
              targetText = wObj.meaning || '';
              this.setEnglishCardWord(wObj, false, true);

              if (phoneticEl) {
                  phoneticEl.innerText = wObj.phonetic || '';
                  phoneticEl.style.display = 'block';
              }
              if (typeEl) typeEl.style.display = 'flex';
          }
      } else if (mode === 'kana') {
          if (step === 1) {
              currentTestType = 'choice-word';
              isMeaning = false;
              targetText = wObj.word || '';

              if (blindAudioUi) blindAudioUi.classList.remove('hidden');

              requestAnimationFrame(() => {
                  Hardware.unlockSpeech();
                  Hardware.speakWord(wObj);
              });
          } else {
              currentTestType = 'choice-meaning';
              isMeaning = true;
              targetText = wObj.meaning || '';
              this.setEnglishCardWord(wObj, false, true);

              if (phoneticEl) {
                  phoneticEl.innerText = wObj.phonetic || '';
                  phoneticEl.style.display = 'block';
              }
              if (typeEl) typeEl.style.display = 'flex';
          }
      } else {
          if (step === 1) {
              currentTestType = 'choice-meaning';
              isMeaning = true;
              targetText = wObj.meaning || '';
              this.setEnglishCardWord(wObj, false, true);

              if (phoneticEl) {
                  phoneticEl.innerText = wObj.phonetic || '';
                  phoneticEl.style.display = 'block';
              }
              if (typeEl) typeEl.style.display = 'flex';
          } else {
              currentTestType = 'choice-word';
              isMeaning = false;
              targetText = wObj.word || '';
              this.setEnglishCardWord(wObj, true, true);

              if (meaningEl) {
                  meaningEl.innerText = wObj.meaning || '';
                  meaningEl.style.display = 'block';
              }
              if (typeEl) typeEl.style.display = 'flex';
          }
      }

      if (currentTestType === 'spell') {
          if (spellArea) spellArea.classList.remove('hidden');
          RomajiEngine.reset();
          EnglishInput.reset();

          const inputEl = this.getEl('mt-spell-input');
          inputEl.innerHTML = '';
          inputEl.classList.remove('error-state', 'shake-anim');
          this.renderQwertyKeyboard('mt-spell-keyboard', inputEl, wObj, mode);
          return;
      }

      if (choiceArea) choiceArea.classList.remove('hidden');

      const wordLang = wObj.lang || 'en';
      let pool = Model.db.filter(x => {
          return (
              (x.lang || 'ja') === wordLang &&
              x.folder === wObj.folder &&
              x.type === wObj.type &&
              x.word !== wObj.word
          );
      });

      if (pool.length < 3) {
          pool = Model.db.filter(x => {
              return (
                  (x.lang || 'ja') === wordLang &&
                  x.word !== wObj.word
              );
          });
      }

      pool = pool.sort(() => Math.random() - 0.5);
      const seenTexts = new Set([String(targetText || '').trim()]);
      let choices = [{ text: targetText, correct: true }];
      for (const x of pool) {
          if (choices.length >= 4) break;
          const candidateText = String(isMeaning ? x.meaning : x.word || '').trim();
          if (!candidateText || seenTexts.has(candidateText)) continue;
          seenTexts.add(candidateText);
          choices.push({ text: candidateText, correct: false });
      }
      choices.sort(() => Math.random() - 0.5);

      const choiceButtons = this.getEl('mt-choice-buttons');
      choiceButtons.innerHTML = '';

      choices.forEach((choice, index) => {
          const btn = document.createElement('div');
          btn.className = 'dt-choice-btn choice-flip-anim';
          btn.setAttribute('tabindex', '0');
          btn.setAttribute('role', 'button');

          const labelSpan = document.createElement('span');
          labelSpan.className = 'choice-label';
          labelSpan.innerText = String.fromCharCode(65 + index) + '.';

          const textSpan = document.createElement('span');
          textSpan.innerText = choice.text;

          btn.appendChild(labelSpan);
          btn.appendChild(textSpan);
          btn.onpointerdown = e => {
              e.preventDefault();
              Controller.handleMtChoiceClick(
                  btn,
                  choice.correct,
                  wObj,
                  mode
              );
          };
          choiceButtons.appendChild(btn);
      });
  },

  renderMemoryTestUI(wObj, displayMode) {
      this.getEl('mt-spell-area').classList.add('hidden');
      this.getEl('mt-choice-area').classList.add('hidden');

      let blindAudioUi = this.getEl('mt-blind-audio-ui');
      if (blindAudioUi) blindAudioUi.classList.add('hidden');

      let isMemTest = Model.state.mode === 'memory-test';

      if (!isMemTest) {
          this.renderRoteLearningUI(wObj, displayMode);
          return;
      }

      let currentTestType = '';
      let isMeaning = false;
      let targetText = '';

      if (isMemTest) {
          this.getEl('w-word').style.display = 'none';
          this.getEl('w-kana').style.display = 'none';
          this.getEl('w-meaning').style.display = 'none';
          this.getEl('w-type').style.display = 'none';

          let round = Model.state.mtRound;
          let step = Model.state.mtStep;
          const isEnglishMt = wObj.lang === 'en';

          if (round === 1) {
              if (blindAudioUi) blindAudioUi.classList.remove('hidden');
              currentTestType = 'choice';
              isMeaning = true;
              targetText = wObj.meaning;
          } else if (round === 2) {
              if (isEnglishMt) {
                  if (blindAudioUi) blindAudioUi.classList.remove('hidden');
                  currentTestType = 'spell';
              } else if (step === 1) {
                  if (blindAudioUi) blindAudioUi.classList.remove('hidden');
                  currentTestType = 'choice';
                  isMeaning = false;
                  targetText = wObj.word;
              } else if (step === 2) {
                  this.getEl('w-word').style.display = 'block';
                  currentTestType = 'spell';
              }
          } else if (round === 3) {
              if (isEnglishMt) {
                  this.getEl('w-kana').style.display = 'block';
                  this.getEl('w-kana').innerText = wObj.phonetic || '';
                  currentTestType = 'choice';
                  isMeaning = true;
                  targetText = wObj.meaning;
              } else if (step === 1) {
                  this.getEl('w-kana').style.display = 'block';
                  currentTestType = 'choice';
                  isMeaning = true;
                  targetText = wObj.meaning;
              } else if (step === 2) {
                  this.getEl('w-kana').style.display = 'block';
                  this.getEl('w-meaning').style.display = 'block';
                  currentTestType = 'choice';
                  isMeaning = false;
                  targetText = wObj.word;
              }
          }
      }

      if (currentTestType === 'spell') {
          this.getEl('mt-spell-area').classList.remove('hidden');
          RomajiEngine.reset();
          EnglishInput.reset();

          let inputEl = this.getEl('mt-spell-input');
          inputEl.innerHTML = '';
          inputEl.classList.remove('error-state', 'shake-anim');
          this.renderQwertyKeyboard(
              'mt-spell-keyboard',
              inputEl,
              wObj,
              displayMode
          );
          return;
      }

      if (currentTestType.startsWith('choice')) {
          this.getEl('mt-choice-area').classList.remove('hidden');

          const wordLang = wObj.lang || 'ja';
          let pool = Model.db.filter(x => {
              return (
                  (x.lang || 'ja') === wordLang &&
                  x.folder === wObj.folder &&
                  x.type === wObj.type &&
                  x.word !== wObj.word
              );
          });

          if (pool.length < 3) {
              pool = Model.db.filter(x => {
                  return (
                      (x.lang || 'ja') === wordLang &&
                      x.word !== wObj.word
                  );
              });
          }

          pool = pool.sort(() => Math.random() - 0.5);
          const seenTexts = new Set([String(targetText || '').trim()]);
          let choices = [{ text: targetText, correct: true }];
          for (const x of pool) {
              if (choices.length >= 4) break;
              const candidateText = String(isMeaning ? x.meaning : x.word || '').trim();
              if (!candidateText || seenTexts.has(candidateText)) continue;
              seenTexts.add(candidateText);
              choices.push({ text: candidateText, correct: false });
          }
          choices.sort(() => Math.random() - 0.5);

          let cb = this.getEl('mt-choice-buttons');
          cb.innerHTML = '';

          choices.forEach((choice, index) => {
              let btn = document.createElement('div');
              btn.className = 'dt-choice-btn choice-flip-anim';
              btn.setAttribute('tabindex', '0');
              btn.setAttribute('role', 'button');

              let labelSpan = document.createElement('span');
              labelSpan.className = 'choice-label';
              labelSpan.innerText = String.fromCharCode(65 + index) + '.';

              let textSpan = document.createElement('span');
              textSpan.innerText = choice.text;

              btn.appendChild(labelSpan);
              btn.appendChild(textSpan);
              btn.onpointerdown = e => {
                  e.preventDefault();
                  Controller.handleMtChoiceClick(
                      btn,
                      choice.correct,
                      wObj,
                      displayMode
                  );
              };
              cb.appendChild(btn);
          });
      }
  },

    renderQwertyKeyboard(containerId, inputEl, wObj, displayMode) {
      let kb = this.getEl(containerId);
      kb.innerHTML = ''; 
      Model.state.spellFailCount = 0; 

      let hintWrap = document.createElement('div');
      hintWrap.id = containerId + '-hint-wrap';
      hintWrap.className = 'spell-hint-wrap';
      let hintBtn = document.createElement('div');
      hintBtn.className = 'spell-hint-btn';
      hintBtn.setAttribute('tabindex', '0');
      hintBtn.setAttribute('role', 'button');
      const isEnglishKb = wObj.lang === 'en';
      const hasRootScaffold = Boolean(
          isEnglishKb &&
          wObj.roots &&
          SETTINGS_STORE.getBool('showRoots') &&
          VISIBLE_TYPING &&
          typeof VISIBLE_TYPING.buildRootScaffoldState === 'function' &&
          VISIBLE_TYPING.buildRootScaffoldState(wObj.word, wObj.roots, 0)
      );
      let rootHintStage = 0;
      if (hasRootScaffold) {
          hintWrap.classList.add('show', 'is-root-scaffold');
          hintBtn.innerHTML = '<span class="material-symbols-rounded" style="font-size:1.1rem;">visibility</span> 词根结构提示';
      } else {
          hintBtn.innerHTML = isEnglishKb 
              ? '<span class="material-symbols-rounded" style="font-size:1.1rem;">visibility</span> 查看首字母提示'
              : '<span class="material-symbols-rounded" style="font-size:1.1rem;">visibility</span> 查看假名提示';
      }
      hintBtn.onpointerdown = (e) => {
          e.preventDefault();
          Hardware.haptic('hint');
          if (hasRootScaffold) {
              rootHintStage += 1;
              const scaffold = VISIBLE_TYPING.buildRootScaffoldState(wObj.word, wObj.roots, rootHintStage);
              const rootsEl = View.getEl('w-roots');
              if (rootsEl && scaffold) {
                  rootsEl.innerHTML = scaffold.items.map(item => {
                      const meanHtml = item.meaning ? `<span class="r-mean">${escapeHTML(item.meaning)}</span>` : '';
                      return `<div class="root-capsule capsule-${item.colorIdx}${item.revealedText ? ' is-typing-active' : ''}"><span class="r-text">${escapeHTML(item.text)}</span>${meanHtml}</div>`;
                  }).join('<span class="root-plus">+</span>');
                  rootsEl.style.display = 'flex';
                  rootsEl.classList.remove('blur-text');
                  rootsEl.classList.add('hint-pop-anim');
              }
              if (scaffold && !scaffold.isFullyRevealed) {
                  const revealedCount = Math.max(0, scaffold.stage - 1);
                  hintBtn.innerHTML = `<span class="material-symbols-rounded" style="font-size:1.1rem;">visibility</span> 揭晓下一词素 (${revealedCount}/${scaffold.items.length})`;
              } else {
                  hintWrap.classList.remove('show');
              }
              return;
          }
          if (isEnglishKb) {
              let wWord = View.getEl('w-word');
              if (wWord) {
                  const firstLetter = (wObj.word || '').charAt(0).toLowerCase();
                  wWord.innerText = firstLetter ? firstLetter + '···' : '···';
                  wWord.style.display = 'block';
                  wWord.style.fontSize = '2.8rem';
                  wWord.classList.remove('blur-text');
                  wWord.removeAttribute('aria-hidden');
                  wWord.classList.add('hint-pop-anim');
              }
          } else {
              let wKana = View.getEl('w-kana');
              if (wKana) {
                  wKana.innerText = wObj.kana;
                  wKana.style.display = 'block';
                  wKana.classList.remove('blur-text');
                  wKana.removeAttribute('aria-hidden');
                  wKana.classList.add('hint-pop-anim');
              }
          }
          hintWrap.classList.remove('show'); 
      };
      hintWrap.appendChild(hintBtn);
      kb.appendChild(hintWrap);

      const phraseMeta = isEnglishKb ? getEnglishPhraseMeta(wObj?.word) : null;
      if (isEnglishKb && phraseMeta?.isMultiWord) {
          const phraseHint = document.createElement('div');
          phraseHint.className = 'spell-phrase-hint';
          phraseHint.textContent = `短语 · 共 ${phraseMeta.wordCount} 词（${phraseMeta.letterCounts.join(' + ')} 字母），词间请按空格`;
          kb.appendChild(phraseHint);
      }

      // 日语键盘 vs 英语键盘：英语键盘含完整 QWERTY、撇号与空格键
      const rows = isEnglishKb ? [
          ['Q','W','E','R','T','Y','U','I','O','P'],
          ['A','S','D','F','G','H','J','K','L'],
          ['Z','X','C','V','B','N','M','-',"'",'Backspace'],
          ['Space','Enter']
      ] : [
          ['Q','W','E','R','T','Y','U','I','O','P'],
          ['A','S','D','F','G','H','J','K','L','-'],
          ['Kana','Z','X','C','V','B','N','M','Backspace'],
          ['Enter']
      ];

      rows.forEach(r => {
          let rowEl = document.createElement('div'); rowEl.className = 'qwerty-row';
          r.forEach(key => {
              let btn = document.createElement('div'); btn.className = 'qwerty-key';
              btn.dataset.key = key;
              if (key === 'Kana') { btn.innerText = 'あ/ア'; btn.classList.add('qwerty-key-wide'); }
              else if (key === 'Backspace') { btn.innerHTML = '<span class="material-symbols-rounded">backspace</span>'; btn.classList.add('qwerty-key-wide'); }
              else if (key === 'Space') { btn.innerHTML = '<span>空格</span><span class="kbd-hint">Space</span>'; btn.className = 'qwerty-key qwerty-key-space'; }
              else if (key === 'Enter') { btn.innerHTML = '<span>确认</span><span class="kbd-hint">Enter</span>'; btn.className = 'qwerty-key qwerty-key-confirm'; }
              else btn.innerText = key;
              
              btn.setAttribute('tabindex', '0');
              btn.setAttribute('role', 'button');
              
              btn.onpointerdown = (e) => { 
                  e.preventDefault(); 
                  inputEl.classList.remove('error-state', 'shake-anim');
                  if (key === 'Kana') { RomajiEngine.toggleMode(); btn.innerText = RomajiEngine.mode === 'hiragana' ? 'あ/ア' : 'ア/あ'; return; }
                  if (key === 'Enter') { Controller.handleSpellConfirm(inputEl, wObj, displayMode); return; }
                  if (isEnglishKb) {
                      Hardware.haptic('key');
                      EnglishInput.input(key === 'Space' ? ' ' : key);
                      inputEl.innerHTML = escapeHTML(EnglishInput.getDisplayText());
                  } else {
                      RomajiEngine.input(key);
                      inputEl.innerHTML = RomajiEngine.getDisplayText();
                  }
              };
              rowEl.appendChild(btn);
          });
          kb.appendChild(rowEl);
      });
  },

  invalidateWordbankLayout() {
      this._wordbankLayoutDirty = true;
  },

  resetWordbankRenderer() {
      this.invalidateWordbankLayout();
      let searchInputEl = this.getEl('wb-search-input');
      let searchQuery = searchInputEl ? searchInputEl.value.trim().toLowerCase() : '';
      let currentFilter = this.getEl('wb-folder-filter').value;
      
      Model.updateFilteredDb(searchQuery, currentFilter);
      const resultCount = Model.state.filteredDb.length;
      const countEl = this.getEl('wb-result-count');
      const contextEl = this.getEl('wb-result-context');
      if (countEl) countEl.innerText = resultCount.toLocaleString('zh-CN');
      if (contextEl) {
          contextEl.innerText = resultCount
              ? (Model.state.batchMode
                  ? '轻触卡片进行选择'
                  : '轻触卡片查看详情')
              : '没有符合条件的词条';
      }
      window.scrollTo({
          top: 0,
          behavior: 'auto'
      });

      Model.state.renderedStartIndex = -1;
      Model.state.renderedEndIndex = -1;

      this.renderVirtualGrid();
  },

  renderVirtualGrid() {
    const grid = this.getEl('wb-grid'); 
    const container = this.getEl('wb-grid-container');
    if(!grid || !container) return false;

        const colsStr = this.getEl('wb-col-select').value;
    const requestedCols =
        Number.parseInt(colsStr, 10) || 3;

    const requestedColsAttr = String(requestedCols);
    if (grid.getAttribute('data-cols') !== requestedColsAttr) {
        grid.setAttribute('data-cols', requestedColsAttr);
        this._wordbankLayoutDirty = true;
    }

    const needsLayoutRead =
        !this.wordbankLayout ||
        this._wordbankLayoutDirty ||
        this.wordbankLayout.requestedCols !== requestedCols ||
        !(this.wordbankLayout.width > 0);

    let cols;
    let rowHeight;
    let gridTop;

    if (needsLayoutRead) {
        const gridStyle = window.getComputedStyle(grid);
        const computedColumns = gridStyle.gridTemplateColumns;
        const actualCols =
            computedColumns &&
            computedColumns !== 'none'
                ? computedColumns
                    .split(/\s+/)
                    .filter(Boolean)
                    .length
                : 0;
        cols = actualCols || requestedCols;
        // Use the rendered track size: responsive CSS changes both rows and gaps.
        rowHeight =
            (Number.parseFloat(gridStyle.gridAutoRows) || 196) +
            (Number.parseFloat(gridStyle.rowGap) || 0);
        const rect = container.getBoundingClientRect();
        gridTop = window.scrollY + rect.top;
        this.wordbankLayout = {
            cols,
            rowHeight,
            gridTop,
            width: rect.width,
            requestedCols
        };
        this._wordbankLayoutDirty = false;
    } else {
        cols = this.wordbankLayout.cols;
        rowHeight = this.wordbankLayout.rowHeight;
        gridTop = this.wordbankLayout.gridTop;
    }

    const columnsStatus = this.getEl('wb-actual-columns');
    if (columnsStatus) {
        const nextColText = cols === requestedCols
            ? `当前显示 ${cols} 列`
            : `当前屏幕显示 ${cols} 列 · 偏好 ${requestedCols} 列`;
        if (columnsStatus.textContent !== nextColText) {
            columnsStatus.textContent = nextColText;
        }
    }

    const blurMode =
        this.getEl('wb-blur-select').value; 
    
    const filteredData = Model.state.filteredDb;

    if (filteredData.length === 0) {
        grid.innerHTML = `<div class="wordbank-empty">
            <strong>没有匹配的词条</strong>
            <span>试试其他关键词，或调整上方筛选。</span>
        </div>`;
        Model.state.renderedStartIndex = -1;
        Model.state.renderedEndIndex = -1;
        grid.style.paddingTop = '0px'; grid.style.paddingBottom = '0px';
        return true;
    }

    const totalRows = Math.ceil(filteredData.length / cols);
    let relativeScrollY = Math.max(0, window.scrollY - gridTop + 20);

    const viewportHeight = window.innerHeight;
    const bufferRows = 10;
    
    let startRow = Math.floor(relativeScrollY / rowHeight) - bufferRows;
    startRow = Math.max(0, startRow);
    
    let visibleRows = Math.ceil(viewportHeight / rowHeight) + (bufferRows * 2);
    let endRow = startRow + visibleRows;
    endRow = Math.min(totalRows, endRow);

    let startIndex = startRow * cols;
    let endIndex = endRow * cols;

    if (Model.state.renderedStartIndex === startIndex && Model.state.renderedEndIndex === endIndex) {
        return false;
    }
    Model.state.renderedStartIndex = startIndex;
    Model.state.renderedEndIndex = endIndex;

    const paddingTop = startRow * rowHeight;
    const paddingBottom = Math.max(0, (totalRows - endRow) * rowHeight);
    grid.style.paddingTop = `${paddingTop}px`;
    grid.style.paddingBottom = `${paddingBottom}px`;

    let slice = filteredData.slice(startIndex, endIndex);
    
    Array.from(grid.children).forEach(child => {
        if (!child.classList.contains('wb-card')) {
            grid.removeChild(child);
        }
    });

    const starSet = new Set(Model.stars);
    const neededIdxSet = new Set(slice.map(item => String(item.idx)));
    const reusableByIdx = new Map();
    const freePool = [];
    Array.from(grid.children).forEach(child => {
        const key = String(child.dataset?.idx ?? '');
        if (key && neededIdxSet.has(key) && !reusableByIdx.has(key)) {
            reusableByIdx.set(key, child);
        } else {
            freePool.push(child);
        }
    });
    let neededCount = slice.length;


    slice.forEach((item, index) => {
      let w = item.w, idx = item.idx; 
      let contentHTML = '';
      let renderFingerprint = '';
      let bgStyle = '';
      let isChecked = false;

      let visuals = this.getCardVisuals(w.type, w.lang);
      const isEnglishWord = w.lang === 'en';
      bgStyle = visuals.bg;
      let blurW = (blurMode !== 'all' && blurMode !== 'word') ? 'blur-text' : '';
      let blurK = (blurMode !== 'all' && blurMode !== 'kana') ? 'blur-text' : '';
      let blurM = (blurMode !== 'all' && blurMode !== 'meaning') ? 'blur-text' : '';
      isChecked = Model.state.selectedSet.has(idx);

      // 统一三杠体系：兼容旧英语 {word, meaning} 格式
      let st = Model.getClearState(w);
      if (typeof st === 'number') st = { kanji: false, kana: false, meaning: false };
      if (isEnglishWord && st.word !== undefined) {
        st = { kanji: Boolean(st.kanji ?? st.word), kana: Boolean(st.kana), meaning: Boolean(st.meaning) };
      }
      // 统一三杠缩略图
      let hankoHTML = `
        <div class="card-tri-bar">
          <div class="tri-bar-segment bar-y ${st.kanji ? 'active' : ''}"></div>
          <div class="tri-bar-segment bar-r ${st.kana ? 'active' : ''}"></div>
          <div class="tri-bar-segment bar-w ${st.meaning ? 'active' : ''}"></div>
        </div>`;

      const wordId = Model.getWordId(w);
      let starFilled = (wordId && starSet.has(wordId)) ? 1 : 0;
      let starClass = starFilled ? 'active' : '';

      let topRightHTML = '';
      if (Model.state.batchMode) {
          topRightHTML = `<div class="wb-checkbox ${isChecked ? 'checked' : ''}">${isChecked ? '✓' : ''}</div>`;
      } else {
          topRightHTML = `<button type="button" class="wb-c-star btn-wb-star ${starClass}" aria-label="${starFilled ? '取消收藏' : '收藏单词'}" aria-pressed="${Boolean(starFilled)}"><span class="material-symbols-rounded" aria-hidden="true" style="font-variation-settings: 'FILL' ${starFilled};">star</span></button>`;
      }

      let safeWord = escapeHTML(w.word);
      let safeKana = isEnglishWord ? '' : escapeHTML(w.kana || '');
      let safeMean = escapeHTML(w.meaning);
      const safePitch = !isEnglishWord
          ? escapeHTML(formatWordPitchDisplay(w.pitch))
          : '';
      const pitchHTML = safePitch
          ? `<span class="wb-c-pitch">${safePitch}</span>`
          : '';
      const posBadgeHTML = (!Model.state.batchMode && visuals.wm)
          ? `<span class="wb-c-pos-badge" aria-hidden="true">${visuals.wm}</span>`
          : '';
      const desktopWatermarkHTML = visuals.wm
          ? `<span class="wb-c-editorial-wm" aria-hidden="true">${visuals.wm}</span>`
          : '';
      const isDesktopWide = typeof window !== 'undefined' && window.innerWidth >= 900;
      const wordLength = Array.from(String(w.word || '')).length;
      const readingText = isEnglishWord ? w.phonetic : w.kana;
      const readingLength = Array.from(String(readingText || '')).length;
      const englishWordThresholds = isDesktopWide
          ? { long: 11, veryLong: 15 }
          : cols >= 4
              ? { long: 5, veryLong: 8 }
              : cols === 3
                  ? { long: 6, veryLong: 9 }
                  : { long: 10, veryLong: 15 };
      const isWordLong = wordLength > (isEnglishWord ? englishWordThresholds.long : (isDesktopWide ? 6 : 4));
      const isWordVeryLong = wordLength > (isEnglishWord ? englishWordThresholds.veryLong : (isDesktopWide ? 9 : 6));
      const isReadingLong = readingLength > (isEnglishWord ? 14 : 8);
      const metaHTML = getWordMetadataHTML(w, {
          compact: true,
          showUnassigned: false,
          specialTagLimit: cols === 2 ? 1 : 0
      });

      contentHTML = `
        ${hankoHTML}
        ${posBadgeHTML}
        <div class="watermark-layer"><div class="watermark">${visuals.wm}</div></div>
        ${desktopWatermarkHTML}
        ${topRightHTML}
        ${!Model.state.batchMode ? `<button type="button" class="wb-c-speaker btn-wb-speak" aria-label="朗读单词"><span class="material-symbols-rounded" aria-hidden="true">volume_up</span></button>` : ''}
        <div class="wb-c-word ${blurW}" lang="${isEnglishWord ? 'en' : 'ja'}"><span class="wb-blur-trigger">${safeWord}</span></div>
        ${isEnglishWord ? `<div class="wb-c-kana ${blurK}" lang="en"><span class="wb-blur-trigger">${escapeHTML(w.phonetic || '')}</span></div>` : `<div class="wb-c-kana ${blurK}" lang="ja"><span class="wb-blur-trigger">${safeKana}</span>${pitchHTML}</div>`}
        <div class="wb-c-mean ${blurM}"><span class="wb-blur-trigger">${safeMean}</span></div>
        <div class="wb-meta-row"${metaHTML ? '' : ' hidden'}>${metaHTML}</div>`;

      renderFingerprint = [
          idx,
          cols,
          isDesktopWide ? 1 : 0,
          blurMode,
          Model.state.batchMode,
          isChecked,
          starFilled,
          st.kanji,
          st.kana,
          st.meaning,
          w.word || '',
          w.kana || '',
          w.phonetic || '',
          w.type || '',
          w.meaning || '',
          w.pitch || '',
          w.level || '',
          w.frequency || '',
          w.difficulty || '',
          JSON.stringify(w.specialTags || [])
      ].join('|');


      let card = reusableByIdx.get(String(idx)) || freePool.pop() || null;

      if (card) {
          card.classList.toggle(
              'is-selected',
              isChecked
          );
          if (card.dataset.fingerprint !== renderFingerprint) {
              this.applyCardVisuals(card, visuals);
              card.dataset.idx = idx;
              card.dataset.fingerprint = renderFingerprint;
              card.innerHTML = contentHTML;
              card.classList.toggle('is-english-word', isEnglishWord);
              card.classList.toggle('is-word-long', isWordLong);
              card.classList.toggle('is-word-very-long', isWordVeryLong);
              card.classList.toggle('is-reading-long', isReadingLong);
          }
      } else {
          card = document.createElement('div');
          card.className =
              'wb-card' +
              (isChecked ? ' is-selected' : '') +
              (isEnglishWord ? ' is-english-word' : '') +
              (isWordLong ? ' is-word-long' : '') +
              (isWordVeryLong ? ' is-word-very-long' : '') +
              (isReadingLong ? ' is-reading-long' : '');
          this.applyCardVisuals(card, visuals);
          card.dataset.idx = idx;
          card.dataset.fingerprint = renderFingerprint;
          card.style.opacity = '1';
          card.innerHTML = contentHTML;
      }

      const currentAtPos = grid.children[index] || null;
      if (currentAtPos !== card) {
          if (typeof grid.insertBefore === 'function' && currentAtPos) {
              grid.insertBefore(card, currentAtPos);
          } else {
              grid.appendChild(card);
          }
      }

      card.removeAttribute('aria-pressed');
      card.removeAttribute('aria-checked');

      card.setAttribute('tabindex', '0');
      card.setAttribute(
          'role',
          Model.state.batchMode
              ? 'checkbox'
              : 'group'
      );
      card.setAttribute(
          'aria-label',
          Model.state.batchMode
              ? '选择单词卡片'
              : '单词卡片，点击或按回车查看详细释义'
      );

      if (Model.state.batchMode) {
          card.setAttribute(
              'aria-checked',
              String(isChecked)
          );
      }

    });

    while (grid.children.length > neededCount) {
        grid.removeChild(grid.lastChild);
    }


    let sentinel = this.getEl('wb-scroll-sentinel');
    if (sentinel) sentinel.style.display = 'none';
    return true;
  },

  simulateKeyPress(keyStr) {
      let keys = document.querySelectorAll('.qwerty-key');
      keys.forEach(k => {
          let text = k.innerText;
          let match = false;
          if (keyStr === 'Backspace' && k.querySelector('.material-symbols-rounded')) match = true;
          else if ((keyStr === ' ' || keyStr === 'Space') && k.dataset.key === 'Space') match = true;
          else if (keyStr === 'Enter' && text.includes('Enter')) match = true;
          else if (text === keyStr) match = true;
          
          if (match) {
              let isDark = document.body.getAttribute('data-theme') === 'dark';
              k.style.transition = 'none'; 
              k.style.transform = 'scale(0.92) translateY(2px)';
              k.style.background = isDark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(139, 121, 103, 0.15)';
              k.style.boxShadow = '0 0 0 transparent';
              
              if(keyStr === 'Enter') {
                  k.style.background = isDark ? 'rgba(164, 199, 182, 0.25)' : 'rgba(74, 99, 85, 0.9)';
              }
              
              setTimeout(() => {
                  k.style.transition = 'all 0.1s'; 
                  k.style.transform = '';
                  k.style.background = '';
                  k.style.boxShadow = '';
              }, 120);
          }
      });
  }
};

const Controller = {
  initExtensions: [],
  registerInitExtension(name, callback) {
      if (
          !name ||
          typeof callback !== 'function' ||
          this.initExtensions.some(extension => extension.name === name)
      ) {
          return;
      }

      this.initExtensions.push({ name, callback });
  },
  async runInitExtensions() {
      for (const extension of this.initExtensions) {
          await extension.callback.call(this);
      }
  },
  pendingWordDraft: null,
  async init() {
    BottomSheet.init(); 
    Nav.init();
    SliderMotion.init();
    EditorialWorkspace.init();
    await Model.init(); 
    Model.state.currentLangMode = localStorage.getItem('langMode') || 'ja';
    document.body.setAttribute('data-lang', Model.state.currentLangMode);
    
    // 渲染书架
    document.querySelectorAll('.book-card').forEach(b => b.classList.remove('active'));
    let activeBook = document.querySelector(`.book-card[data-lang="${Model.state.currentLangMode}"]`);
    if (activeBook) activeBook.classList.add('active');

    Hardware.init(); 
    View.renderDashboard(); 
    View.updateWordbankUI(); 
    this.bindEvents();
    this.initializeImportPanel();
    await this.updateRestorePointUI();
    this.setupVirtualScroll();
    this.setupHeaderScrollShadow();
    
    if(localStorage.getItem('theme') === 'dark') {
        document.body.setAttribute('data-theme', 'dark');
    }
    View.applyColorPalette(SETTINGS_STORE.get('colorPalette'), { persist: false });
    
    let autoSpeak = localStorage.getItem('autoSpeak') !== 'false'; 
    let autoSpeakCheck = View.getEl('setting-auto-speak');
    if(autoSpeakCheck) autoSpeakCheck.checked = autoSpeak;

    let hapticsCheck = View.getEl('setting-haptics-enabled');
    if (hapticsCheck) hapticsCheck.checked = HAPTICS.isEnabled();

    let hapticsIntensitySel = View.getEl('setting-haptics-intensity');
    if (hapticsIntensitySel) {
        hapticsIntensitySel.value = HAPTICS.getIntensity ? HAPTICS.getIntensity() : 'standard';
        hapticsIntensitySel.dispatchEvent(new Event('facade-update'));
    }

    let hapticsCompatCheck = View.getEl('setting-haptics-compat');
    let hapticsCompatRow = View.getEl('setting-haptics-compat-row');
    if (hapticsCompatCheck) hapticsCompatCheck.checked = HAPTICS.isCompatMode();
    if (hapticsCompatRow && HAPTICS.getDiagnostics?.().isNative) {
        hapticsCompatRow.hidden = true;
    }
    
    let showRoots = localStorage.getItem('showRoots') !== 'false'; 
    let showRootsCheckEl = View.getEl('setting-show-roots');
    if(showRootsCheckEl) showRootsCheckEl.checked = showRoots;

    

    let darkBtnStyle = localStorage.getItem('darkBtnStyle') === 'translucent';
    let darkBtnCheck = View.getEl('setting-dark-btn');
    if(darkBtnCheck) {
        darkBtnCheck.checked = darkBtnStyle;
        if(darkBtnStyle) document.body.setAttribute('data-dark-btn', 'translucent');
    }

    let savedWordOrderMode = localStorage.getItem('wordOrderMode');

    if (!['weak-first', 'new-first', 'original'].includes(savedWordOrderMode)) {
        const legacyPostponeTested =
            localStorage.getItem('postponeTested') === 'true';

        savedWordOrderMode =
            legacyPostponeTested
                ? 'new-first'
                : 'weak-first';

        localStorage.setItem(
            'wordOrderMode',
            savedWordOrderMode
        );
    }

    let wordOrderSelect =
        View.getEl('setting-word-order-mode');

    if (wordOrderSelect) {
        wordOrderSelect.value = savedWordOrderMode;
        wordOrderSelect.dispatchEvent(
            new Event('facade-update')
        );
    }

    let skipMastered = localStorage.getItem('skipMastered') === 'true';
    let skipCheck = View.getEl('setting-skip-mastered');
    if(skipCheck) skipCheck.checked = skipMastered;

    let skipPhraseSpell = localStorage.getItem('skipPhraseSpell') === 'true';
    let skipPhraseCheck = View.getEl('setting-skip-phrase-spell');
    if (skipPhraseCheck) skipPhraseCheck.checked = skipPhraseSpell;

    const vtModeSelect = View.getEl('setting-visible-typing');
    if (vtModeSelect) {
        vtModeSelect.value = SETTINGS_STORE.get('studyVisibleTyping') || 'auto';
        vtModeSelect.dispatchEvent(new Event('facade-update'));
    }
    const vtRepeatSelect = View.getEl('setting-typing-repeat');
    if (vtRepeatSelect) {
        vtRepeatSelect.value = SETTINGS_STORE.get('typingRepeatCount') || '1';
        vtRepeatSelect.dispatchEvent(new Event('facade-update'));
    }
    const vtAutoNextCheck = View.getEl('setting-auto-next-typed');
    if (vtAutoNextCheck) vtAutoNextCheck.checked = SETTINGS_STORE.getBool('autoNextOnTyped');
    const vtKeySoundCheck = View.getEl('setting-typing-key-sound');
    if (vtKeySoundCheck) vtKeySoundCheck.checked = SETTINGS_STORE.getBool('typingKeySound');
    const vtFirstSentenceCheck = View.getEl('setting-auto-play-first-sentence');
    if (vtFirstSentenceCheck) vtFirstSentenceCheck.checked = SETTINGS_STORE.getBool('autoPlayFirstSentence');
    const vtRootStampCheck = View.getEl('setting-typing-root-stamp');
    if (vtRootStampCheck) vtRootStampCheck.checked = VisibleTypingUI.getRootPref('typingRootStamp', true);
    const vtRootReplayCheck = View.getEl('setting-typing-root-replay');
    if (vtRootReplayCheck) vtRootReplayCheck.checked = VisibleTypingUI.getRootPref('typingRootReplay', false);
    const vtRootStampRepeatCheck = View.getEl('setting-typing-root-stamp-repeat');
    if (vtRootStampRepeatCheck) vtRootStampRepeatCheck.checked = VisibleTypingUI.getRootPref('typingRootStampOnRepeat', false);

    let showRootsCheck = View.getEl('setting-show-roots');
    if (showRootsCheck) {
        showRootsCheck.addEventListener('change', (e) => {
            Hardware.playSound('click'); Hardware.vibrate(15);
            localStorage.setItem('showRoots', e.target.checked);
            showToast(e.target.checked ? "已开启词根词缀展示" : "已关闭词根词缀展示");
            if (!document.getElementById('study-area').classList.contains('hidden')) { View.renderStudyCard('none'); }
        });
    }

    let savedTTS = localStorage.getItem('ttsEngine') || 'azure';
    let ttsSelect = View.getEl('setting-tts-engine');
    if(ttsSelect) {
        ttsSelect.value = savedTTS;
        ttsSelect.dispatchEvent(new Event('facade-update')); 
    }

    let savedTTSRate = localStorage.getItem('ttsRate') || '1';
    let ttsRateSelect = View.getEl('setting-tts-rate');
    if (ttsRateSelect) {
        ttsRateSelect.value = ['0.75', '1', '1.25'].includes(savedTTSRate) ? savedTTSRate : '1';
        ttsRateSelect.dispatchEvent(new Event('facade-update'));
    }


let savedMode = localStorage.getItem('displayMode') || 'all'; View.getEl('next-display-mode').value = savedMode;

  const appVersion = View.getEl('settings-app-version');
  const appPublished = View.getEl('settings-app-published');
  if (appVersion) {
      appVersion.textContent = `${RELEASE_INFO.version} · ${RELEASE_INFO.build}`;
  }
  if (appPublished) {
      const publishedAt = new Date(RELEASE_INFO.publishedAt);
      appPublished.textContent = Number.isNaN(publishedAt.getTime())
          ? '当前缓存版本'
          : new Intl.DateTimeFormat('zh-CN', {
              dateStyle: 'medium',
              timeStyle: 'short'
          }).format(publishedAt);
  }

  let updatePromptShown = false;
  const promptForUpdate = () => {
      if (updatePromptShown) return;
      updatePromptShown = true;
      showConfirm('版本更新', '应用已有新版本，是否立即刷新以体验最新功能？', async () => {
          const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
          const reg = window.__zhongriSwRegistration || await sw?.getRegistration?.().catch(() => null);
          if (reg?.waiting && typeof reg.waiting.postMessage === 'function') {
              let reloaded = false;
              const reloadOnce = () => {
                  if (reloaded) return;
                  reloaded = true;
                  window.location.reload();
              };
              sw?.addEventListener?.('controllerchange', reloadOnce, { once: true });
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              return;
          }
          window.location.reload();
      });
  };

  window.addEventListener('zhongri-update-ready', promptForUpdate);
  if (window.__zhongriUpdateReady) promptForUpdate();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'SW_UPDATED') {
        promptForUpdate();
      }
    });
  }

  await this.runInitExtensions();
},

setupVirtualScroll() {
    const container =
        View.getEl('wb-grid-container');

    const wordbankTab =
        document.getElementById('tab-wordbank');

    if (!container || !wordbankTab) {
        return;
    }

    let ticking = false;
    let resizeTimer = null;

    let lastLayoutWidth = Math.round(
        container.getBoundingClientRect().width ||
        window.innerWidth
    );

    window.addEventListener(
        'scroll',
        () => {
            if (
                !wordbankTab.classList.contains(
                    'active'
                )
            ) {
                return;
            }

            if (ticking) {
                return;
            }

            ticking = true;

            window.requestAnimationFrame(() => {
                // A rotation can emit scroll before the resize debounce finishes.
                // Keep the previous geometry until the resize handler restores its anchor.
                const layout = View.wordbankLayout;
                if (!layout || Math.abs(container.getBoundingClientRect().width - layout.width) < 1) {
                    View.renderVirtualGrid();
                }
                ticking = false;
            });
        },
        { passive: true }
    );

    window.addEventListener(
        'resize',
        () => {
            clearTimeout(resizeTimer);

            resizeTimer = setTimeout(() => {
                if (
                    !wordbankTab.classList.contains(
                        'active'
                    )
                ) {
                    return;
                }

                const nextLayoutWidth = Math.round(
                    container.getBoundingClientRect().width ||
                    window.innerWidth
                );

                const widthChanged =
                    Math.abs(
                        nextLayoutWidth -
                        lastLayoutWidth
                    ) >= 1;

                /*
                 * 手机浏览器收起或展开地址栏时，
                 * 通常只会改变可视高度。
                 * 这种变化不应重置词库。
                 */
                if (!widthChanged) {
                    return;
                }

                lastLayoutWidth =
                    nextLayoutWidth;

                const savedScrollY = window.scrollY;
                const previous = View.wordbankLayout;
                const relativeY = previous ? savedScrollY - previous.gridTop : -1;
                const anchorIndex = relativeY >= 0
                    ? Math.floor(relativeY / previous.rowHeight) * previous.cols
                    : null;
                const rowOffset = relativeY >= 0 ? relativeY % previous.rowHeight : 0;

                Model.state.renderedStartIndex =
                    -1;

                Model.state.renderedEndIndex =
                    -1;

                View.invalidateWordbankLayout?.();
                View.renderVirtualGrid();

                window.requestAnimationFrame(() => {
                    const next = View.wordbankLayout;
                    const targetY = anchorIndex !== null && next
                        ? next.gridTop + Math.floor(anchorIndex / next.cols) * next.rowHeight +
                            Math.min(rowOffset, next.rowHeight - 1)
                        : savedScrollY;
                    window.scrollTo({ top: targetY, behavior: 'instant' });
                    View.renderVirtualGrid();
                });
            }, 140);
        },
        { passive: true }
    );
},

  setupHeaderScrollShadow() {
      const header = View.getEl('global-header');
      if (!header) return;
      let ticking = false;

      const updateHeaderStatus = () => {
          header.classList.toggle('scrolled', window.scrollY > 10);
          ticking = false;
      };

      window.addEventListener('scroll', () => {
          if (ticking) return;
          ticking = true;
          window.requestAnimationFrame(updateHeaderStatus);
      }, { passive: true });
      updateHeaderStatus();
  },



  closeDetailIfOpen() {
      if (document.getElementById('detail-overlay').classList.contains('active')) {
          Hardware.vibrate(10);
          window.toggleModal('detail-overlay', false);
          if (document.getElementById('tab-wordbank').classList.contains('active')) {
              View.resetWordbankRenderer();
          }
      }
  },

  bindEvents() {
    document.querySelectorAll('.modal-overlay').forEach(ov => { 
        ov.addEventListener('click', (e) => { 
            if(e.target === ov) {
                Hardware.vibrate(10);
                window.toggleModal(ov.id, false); 
                if (ov.id === 'detail-overlay' && document.getElementById('tab-wordbank').classList.contains('active')) { View.resetWordbankRenderer(); }
            }
        }); 
    });
    
    document.querySelectorAll('.theme-toggle-btn').forEach(btn => { 
        btn.addEventListener('click', (e) => { Hardware.playSound('click', { haptic: 'toggle' }); View.toggleTheme(e); }); 
    });
    
    View.getEl('btn-exit-study').addEventListener('click', () => {
        Hardware.haptic('sheetClose');
        Hardware.stopAllAudio();
        Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
        Model.state.isAnimating = false;
        Model.state.isWrongBookPractice = false;
        Model.state.lastTypingSuggestedRating = null;
        Model.state.mode = 'none';
        if (typeof VisibleTypingUI?.detach === 'function') {
            VisibleTypingUI.detach();
        }
        View.showPage('tab-home');
        View.renderDashboard();
        if (document.getElementById('tab-wordbank')?.classList.contains('active')) {
            View.updateWordbankUI();
            View.resetWordbankRenderer();
        }
    });

    // 📚 词书切换核心事件（支持设置页书架与顶栏快速切换）
    this.switchLanguage = async (targetLang, activeTrigger = null) => {
        if (targetLang === Model.state.currentLangMode) {
            if (this._bookSwitchPromise) {
                await this._bookSwitchPromise;
            } else {
                Hardware.vibrate(10);
            }
            return;
        }
        if (this._bookSwitchPromise) {
            await this._bookSwitchPromise;
            if (targetLang === Model.state.currentLangMode) return;
        }

        const shelf = document.querySelector('.book-shelf');
        const cards = Array.from(document.querySelectorAll('.book-card[data-lang], .lang-pill-btn[data-lang]'));
        const bookCard = document.querySelector(`.book-card[data-lang="${targetLang}"]`);
        this._bookSwitching = true;
        Hardware.playSound('click');
        Hardware.vibrate(15);
        activeTrigger?.setAttribute('aria-busy', 'true');
        bookCard?.classList.add('is-loading');
        shelf?.classList.add('is-switching');
        const langGroup = activeTrigger?.closest?.('.header-lang-switch');
        if (langGroup) {
            SliderMotion.syncContainer(langGroup, true, { targetEl: activeTrigger });
        }
        cards.forEach(item => { item.disabled = true; });

        const runSwitch = async () => {
            try {
                const studyArea = View.getEl('study-area');
                if (studyArea && !studyArea.classList.contains('hidden')) {
                    View.getEl('btn-exit-study')?.click();
                }
                if (typeof VisibleTypingUI?.detach === 'function') {
                    VisibleTypingUI.detach();
                }
                if (document.getElementById('detail-overlay')?.classList.contains('active')) {
                    window.toggleModal('detail-overlay', false);
                }
                if (Model.state.batchMode) {
                    this.toggleBatchMode(false);
                } else {
                    Model.state.selectedSet.clear();
                }

                await Model.ensureBuiltInLanguage(targetLang);
                Model.state.currentLangMode = targetLang;
                localStorage.setItem('langMode', targetLang);
                document.body.setAttribute('data-lang', targetLang);
                View.syncThemeUI();

                // 切换后强制清空跨语言选择，防止数据串线
                const selFilter = View.getEl('wb-folder-filter');
                if (selFilter) selFilter.value = 'all';
                localStorage.setItem('lastSelectedFolder', 'all');
                localStorage.removeItem('lastCustomGroupVal');
                localStorage.removeItem('lastCustomGroupTxt');
                Model.state.currentGroupKey = '';
                Model.state.currentGroupLabel = '';

                View.updateWordbankUI();
                View.resetWordbankRenderer();
                View.renderDashboard();
                window.dispatchEvent(
                    new CustomEvent('zhongri-study-data-changed', {
                        detail: { reason: 'book-switch' }
                    })
                );
                Hardware.playSound('success');
                Hardware.vibrate(35);
                showToast(`已切换至${targetLang === 'en' ? '英语' : '日语'}词书`);
            } catch (error) {
                console.error('[Wordbank] 词库切换加载失败', error);
                Hardware.playSound('error');
                Hardware.vibrate(45);
                showToast('词书载入失败，请检查网络后重试');
            } finally {
                this._bookSwitching = false;
                this._bookSwitchPromise = null;
                activeTrigger?.removeAttribute('aria-busy');
                bookCard?.classList.remove('is-loading');
                shelf?.classList.remove('is-switching');
                cards.forEach(item => { item.disabled = false; });
                View.renderBookSelector();
            }
        };

        this._bookSwitchPromise = runSwitch();
        return this._bookSwitchPromise;
    };

    document.querySelectorAll('.book-card[data-lang], .lang-pill-btn[data-lang]').forEach(trigger => {
        trigger.addEventListener('click', () => {
            this.switchLanguage(trigger.getAttribute('data-lang'), trigger);
        });
    });

    View.getEl(
        'btn-custom-group-select'
    ).addEventListener(
        'click',
        () => {
            Hardware.playSound('click');
            Hardware.vibrate(15);

            View.renderGroupRangePicker();

            window.toggleModal(
                'group-select-overlay',
                true
            );
        }
    );

    View.getEl('btn-start-pendulum').addEventListener('click', () => { Hardware.unlockSpeech(); this.startPendulum('pendulum'); });
    View.getEl('btn-start-dual-track').addEventListener('click', () => { Hardware.unlockSpeech(); this.startPendulum('dual-track'); });
    View.getEl('btn-start-rote-learning').addEventListener('click', () => { Hardware.unlockSpeech(); this.startPendulum('rote-learning'); });
    View.getEl('btn-start-memory-test').addEventListener('click', () => { Hardware.unlockSpeech(); this.startPendulum('memory-test'); });
    
    View.getEl('btn-start-filter-test').addEventListener('click', () => { Hardware.unlockSpeech(); this.startFilterTest(); });
    View.getEl('btn-start-fsrs-review')?.addEventListener('click', () => { Hardware.unlockSpeech(); this.startFsrsReview(); });
    View.getEl('fsrs-reveal-answer')?.addEventListener('click', () => this.revealFsrsAnswer());
    for (const id of ['test-range-select', 'test-display-select']) {
        View.getEl(id)?.addEventListener('change', () => View.renderStudyScope());
    }
    View.getEl('btn-test-range-trigger').addEventListener('click', () => {
        Hardware.playSound('click');
        Hardware.haptic('sheetOpen');
        View.renderGroupRangePicker({ mode: 'filter' });
        window.toggleModal('group-select-overlay', true);
    });
    View.getEl('btn-test-display-trigger').addEventListener('click', () => { Hardware.haptic('sheetOpen'); BottomSheet.open(View.getEl('test-display-select'), document.createElement('span')); });

    View.getEl('ft-forget').addEventListener('click', () => { Hardware.playSound('error', { haptic: 'error' }); this.processFilterTestResult(false); });
    View.getEl('ft-blur').addEventListener('click', () => { 
        Hardware.playSound('click', { haptic: 'hint' });
        let currentDisplay = View.getEl('test-display-select').value || 'kana'; 
        
        let poolMap = {
            'word': ['kana', 'audio'],       
            'kana': ['word', 'meaning'],     
            'meaning': ['kana', 'audio'],    
            'audio': ['meaning']             
        };
        
        let pool = poolMap[currentDisplay] || ['word', 'kana', 'meaning', 'audio'].filter(x => x !== currentDisplay);
        Model.state.ftHint = pool[Math.floor(Math.random() * pool.length)]; 
        Model.state.ftState = 'B'; 
        View.renderStudyCard('none'); 
    });
    View.getEl('ft-know').addEventListener('click', () => {
        Hardware.playSound('click', { haptic: 'cardFlip' });

        Model.state.ftState = 'C';
        View.renderStudyCard('none');

        requestAnimationFrame(() => {
            View.revealStudyAnswer();
        });
    });
    View.getEl('ft-correct').addEventListener('click', () => { Hardware.playSound('success', { haptic: 'correct' }); this.processFilterTestResult(true); });
    View.getEl('ft-wrong').addEventListener('click', () => { Hardware.playSound('error', { haptic: 'error' }); this.processFilterTestResult(false); });

    View.getEl('btn-prev').addEventListener('click', () => { if(Model.state.isAnimating) return; Hardware.unlockSpeech(); if(Model.state.currentIndex > 0) { Model.state.currentIndex--; Hardware.playSound('click', { haptic: 'cardFlip' }); View.renderStudyCard('prev'); } });
    View.getEl('btn-next').addEventListener('click', () => { if(Model.state.isAnimating) return; Hardware.unlockSpeech(); if(Model.state.currentIndex < Model.state.studyQueue.length-1) { Model.state.currentIndex++; Hardware.playSound('click', { haptic: 'cardFlip' }); View.renderStudyCard('next'); } });
    View.getEl('btn-finish').addEventListener('click', () => this.finishPendulum());
    
    /* ---------- Unified Non-Modal Popover Manager (P0) ---------- */
    const PopoverManager = (() => {
        const entries = [];
        let outsideBound = false;

        const closeEntry = entry => {
            if (!entry) return false;
            if (entry.type === 'details') {
                if (!entry.el.open) return false;
                entry.el.open = false;
                return true;
            }
            if (entry.panel.hidden) return false;
            entry.panel.hidden = true;
            entry.trigger?.setAttribute('aria-expanded', 'false');
            entry.trigger?.classList.remove('popover-active');
            return true;
        };

        const closeAll = (exceptEl = null) => {
            let closedAny = false;
            entries.forEach(entry => {
                const key = entry.type === 'details' ? entry.el : entry.panel;
                if (exceptEl && key === exceptEl) return;
                if (closeEntry(entry)) closedAny = true;
            });
            return closedAny;
        };

        const bindOutside = () => {
            if (outsideBound) return;
            outsideBound = true;
            document.addEventListener('pointerdown', event => {
                const target = event.target;
                entries.forEach(entry => {
                    if (entry.type === 'details') {
                        if (entry.el.open && !entry.el.contains(target)) {
                            entry.el.open = false;
                        }
                        return;
                    }
                    if (
                        !entry.panel.hidden &&
                        !entry.panel.contains(target) &&
                        !entry.trigger?.contains(target)
                    ) {
                        closeEntry(entry);
                    }
                });
            });
        };

        return {
            registerPopover(trigger, panel, onBeforeOpen = null) {
                if (!trigger || !panel) return;
                bindOutside();
                const entry = { type: 'popover', trigger, panel };
                entries.push(entry);
                trigger.addEventListener('click', event => {
                    event.stopPropagation();
                    const willOpen = panel.hidden;
                    Hardware.playSound('click', { haptic: willOpen ? 'sheetOpen' : 'sheetClose' });
                    closeAll(panel);
                    if (willOpen) {
                        onBeforeOpen?.();
                        panel.hidden = false;
                        trigger.setAttribute('aria-expanded', 'true');
                        trigger.classList.add('popover-active');
                    } else {
                        closeEntry(entry);
                    }
                });
            },
            registerDetails(detailsEl) {
                if (!detailsEl) return;
                bindOutside();
                entries.push({ type: 'details', el: detailsEl });
                detailsEl.addEventListener('toggle', () => {
                    if (detailsEl.open) {
                        closeAll(detailsEl);
                    }
                });
            },
            closeAll
        };
    })();
    window.ZhongriPopovers = PopoverManager;

    PopoverManager.registerDetails(document.querySelector('.wordbank-management'));

    let displayTrigger = View.getEl('btn-display-mode-trigger');
    let displayPopover = View.getEl('display-mode-popover');
    if (displayTrigger && displayPopover) {
        const renderDisplayModeOptions = () => {
            const selectEl = View.getEl('next-display-mode');
            const listEl = View.getEl('display-mode-options');
            if (!selectEl || !listEl) return;
            listEl.innerHTML = '';
            const isEn = Model.state.currentLangMode === 'en';
            const labelMap = isEn
                ? { all: '全显', word: '仅显单词', kana: '仅显音标', meaning: '仅显释义' }
                : { all: '全显', word: '仅显汉字', kana: '仅显假名', meaning: '仅显释义' };
            Array.from(selectEl.options).forEach(opt => {
                if (isEn && opt.value === 'kana') return;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `popover-menu-item${selectEl.value === opt.value ? ' selected' : ''}`;
                btn.setAttribute('role', 'menuitemradio');
                btn.setAttribute('aria-checked', String(selectEl.value === opt.value));
                const itemLabel = Object.hasOwn(labelMap, opt.value) ? labelMap[opt.value] : opt.text;
                btn.innerHTML = `<span>${escapeHTML(itemLabel)}</span><span class="material-symbols-rounded popover-check" aria-hidden="true">check</span>`;
                btn.addEventListener('click', () => {
                    Hardware.playSound('click');
                    Hardware.vibrate(10);
                    selectEl.value = opt.value;
                    selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                    PopoverManager.closeAll();
                });
                listEl.appendChild(btn);
            });
        };
        PopoverManager.registerPopover(displayTrigger, displayPopover, renderDisplayModeOptions);
    }

    /* ---------- Inline Segmented Controls Bidirectional Sync (P1) ---------- */
    document.querySelectorAll('.segmented-control[data-segmented-for]').forEach(group => {
        const selectEl = View.getEl(group.dataset.segmentedFor);
        if (!selectEl) return;
        const buttons = Array.from(group.querySelectorAll('.segmented-option[data-value]'));
        const syncFromSelect = (animate = false) => {
            const val = selectEl.value;
            buttons.forEach(btn => {
                const isAct = btn.dataset.value === val;
                btn.classList.toggle('active', isAct);
                btn.setAttribute('aria-checked', String(isAct));
            });
            SliderMotion.syncContainer(group, animate);
        };
        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                if (selectEl.value === btn.dataset.value) return;
                selectEl.value = btn.dataset.value;
                selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                syncFromSelect(true);
            });
        });
        selectEl.addEventListener('change', () => syncFromSelect(true));
        selectEl.addEventListener('facade-update', () => syncFromSelect(false));
        syncFromSelect(false);
    });

    let btnMtReplay = View.getEl('btn-mt-replay');
    if (btnMtReplay) { btnMtReplay.addEventListener('click', () => { Hardware.playSound('click'); Hardware.vibrate(15); Hardware.unlockSpeech(); let w = Model.db[Model.state.studyQueue[Model.state.currentIndex]]; if(w) Hardware.speakWord(w); }); }

    let btnMtShowHint = View.getEl('btn-mt-show-hint');
    if (btnMtShowHint) {
        btnMtShowHint.addEventListener('click', () => {
            Hardware.vibrate(10);
            let w = Model.db[Model.state.studyQueue[Model.state.currentIndex]];
            const isEnglish = w && w.lang === 'en';
            
            if (isEnglish) {
                // 英语模式：提取纯英文例句部分并朗读
                if (w.example) {
                    // 兼容 || 和 / 两种分隔符，精准切出前半段的英文
                    let exampleEnPart = w.example.split('||')[0].split('/')[0].trim();
                    Hardware.unlockSpeech();
                    Hardware.speakText(exampleEnPart, null, 'en');
                } else {
                    window.showToast('暂无例句');
                }
            } else {
                // 日语模式：保持原有的显示假名逻辑
                if (Model.state.mode === 'filter-test') {
                    Model.state.ftShowKanaHint = true;
                    View.renderStudyCard('none');
                } else {
                    let wKana = View.getEl('w-kana');
                    if(wKana) {
                        wKana.style.display = 'block';
                        wKana.classList.remove('blur-text');
                        wKana.removeAttribute('aria-hidden');
                    }
                }
            }
        });
    }

    let autoSpeakCheck = View.getEl('setting-auto-speak');
    if (autoSpeakCheck) { autoSpeakCheck.addEventListener('change', (e) => { Hardware.playSound('click'); Hardware.vibrate(15); localStorage.setItem('autoSpeak', e.target.checked); showToast(e.target.checked ? "已开启自动朗读" : "已关闭自动朗读"); }); }

    View.getEl('setting-visible-typing')?.addEventListener('change', (e) => {
        SETTINGS_STORE.set('studyVisibleTyping', e.target.value);
        const labels = { auto: '桌面自动开启', on: '始终开启', off: '已关闭' };
        showToast(`学习模式键盘跟打：${labels[e.target.value] || e.target.value}`);
        if (!document.getElementById('study-area')?.classList.contains('hidden')) View.renderStudyCard('none');
    });
    View.getEl('setting-typing-repeat')?.addEventListener('change', (e) => {
        SETTINGS_STORE.set('typingRepeatCount', e.target.value);
        showToast(`跟打重复次数已设为 ${e.target.value} 遍`);
        if (!document.getElementById('study-area')?.classList.contains('hidden')) View.renderStudyCard('none');
    });
    View.getEl('setting-auto-next-typed')?.addEventListener('change', (e) => {
        Hardware.playSound('click');
        SETTINGS_STORE.set('autoNextOnTyped', e.target.checked);
        showToast(e.target.checked ? '跟打完成后将自动切词' : '跟打完成后将停留在当前卡');
    });
    View.getEl('setting-typing-key-sound')?.addEventListener('change', (e) => {
        SETTINGS_STORE.set('typingKeySound', e.target.checked);
        if (e.target.checked) Hardware.playSound('key_type');
        showToast(e.target.checked ? '已开启跟打按键音效' : '已关闭跟打按键音效');
    });
    View.getEl('setting-auto-play-first-sentence')?.addEventListener('change', (e) => {
        Hardware.playSound('click');
        SETTINGS_STORE.set('autoPlayFirstSentence', e.target.checked);
        showToast(e.target.checked ? '已开启首句例句自动串播' : '已关闭首句例句串播');
    });
    View.getEl('setting-typing-root-stamp')?.addEventListener('change', (e) => {
        Hardware.playSound('click');
        SETTINGS_STORE.set('typingRootStamp', e.target.checked);
        showToast(e.target.checked ? '已开启词根行间旁注' : '已关闭词根行间旁注');
        if (!document.getElementById('study-area')?.classList.contains('hidden')) View.renderStudyCard('none');
    });
    View.getEl('setting-typing-root-replay')?.addEventListener('change', (e) => {
        Hardware.playSound('click');
        SETTINGS_STORE.set('typingRootReplay', e.target.checked);
        showToast(e.target.checked ? '已开启整词词根原位回放' : '已关闭整词词根原位回放');
    });
    View.getEl('setting-typing-root-stamp-repeat')?.addEventListener('change', (e) => {
        Hardware.playSound('click');
        SETTINGS_STORE.set('typingRootStampOnRepeat', e.target.checked);
        showToast(e.target.checked ? '重复轮次也将播放旁注落印' : '重复轮次仅安静更新中线与旁注');
    });

    View.getEl('w-example-box')?.addEventListener('click', (e) => {
        const target = e.target.closest('.vt-example-target');
        if (!target) return;
        e.stopPropagation();
        target.classList.remove('is-cloze-solved');
        const nowCloze = target.classList.toggle('is-cloze');
        Hardware.haptic('key');
        if (nowCloze && VisibleTypingUI.session) {
            VisibleTypingUI.resetRoundState({ isRepeat: false });
        }
    });

    let hapticsCheck = View.getEl('setting-haptics-enabled');
    if (hapticsCheck) {
        hapticsCheck.addEventListener('change', event => {
            HAPTICS.setEnabled(event.target.checked);
            if (event.target.checked) {
                Hardware.haptic('toggle', { force: true });
            }
            showToast(
                event.target.checked
                    ? '已开启场景化触感反馈'
                    : '已关闭触感反馈'
            );
        });
    }

    let hapticsIntensityTrigger = View.getEl('setting-haptics-intensity');
    if (hapticsIntensityTrigger) {
        hapticsIntensityTrigger.addEventListener('change', event => {
            const level = HAPTICS.setIntensity ? HAPTICS.setIntensity(event.target.value) : event.target.value;
            if (HAPTICS.isEnabled()) {
                Hardware.haptic('selection', { force: true });
            }
            const names = { light: '轻柔', standard: '标准', strong: '强烈' };
            showToast(`触感强度已设为「${names[level] || '标准'}」`);
        });
    }

    document.querySelectorAll('[data-haptic-preview]').forEach(chip => {
        chip.addEventListener('click', () => {
            const scenario = chip.dataset.hapticPreview || 'tap';
            const accepted = Hardware.haptic(scenario, { force: true });
            chip.classList.remove('is-pulsing');
            void chip.offsetWidth;
            chip.classList.add('is-pulsing');
            setTimeout(() => chip.classList.remove('is-pulsing'), 260);
            if (!accepted) {
                showToast('当前浏览器不支持或拦截了震动请求');
            }
        });
    });

    let hapticsCompatCheck = View.getEl('setting-haptics-compat');
    if (hapticsCompatCheck) {
        hapticsCompatCheck.addEventListener('change', event => {
            HAPTICS.setCompatMode(event.target.checked);
            if (HAPTICS.isEnabled()) {
                Hardware.haptic('toggle', { force: true });
            }
            showToast(
                event.target.checked
                    ? '已开启浏览器短震动兼容模式'
                    : '已恢复标准震动模式'
            );
        });
    }


    document.querySelectorAll('.palette-card[data-palette-option]').forEach(card => {
        card.addEventListener('click', () => {
            const targetPalette = card.dataset.paletteOption;
            if (!targetPalette) return;
            Hardware.playSound('click', { haptic: 'selection' });
            const applyAction = () => View.applyColorPalette(targetPalette, { persist: true, toast: true });
            if (!document.startViewTransition || isMotionReduced()) {
                applyAction();
                return;
            }
            const transition = document.startViewTransition(applyAction);
            transition.ready?.catch(() => {});
            transition.updateCallbackDone?.catch(() => {});
            transition.finished?.catch(() => {});
        });
    });

    let darkBtnCheck = View.getEl('setting-dark-btn');
    if (darkBtnCheck) {
        darkBtnCheck.addEventListener('change', (e) => {
            Hardware.playSound('click'); Hardware.vibrate(15);
            localStorage.setItem('darkBtnStyle', e.target.checked ? 'translucent' : 'solid');
            if(e.target.checked) document.body.setAttribute('data-dark-btn', 'translucent');
            else document.body.removeAttribute('data-dark-btn');
            showToast(e.target.checked ? "已开启透明叠加质感" : "已恢复实色按钮质感");
        });
    }

    let wordOrderSelect =
        View.getEl('setting-word-order-mode');

    if (wordOrderSelect) {
        wordOrderSelect.addEventListener(
            'change',
            (e) => {
                Hardware.playSound('click');
                Hardware.vibrate(15);

                localStorage.setItem(
                    'wordOrderMode',
                    e.target.value
                );

                const modeNames = {
                    'weak-first': '薄弱词优先',
                    'new-first': '新词优先',
                    'original': '词库原顺序'
                };

                showToast(
                    `词汇排列已切换为${modeNames[e.target.value]}`
                );
            }
        );
    }

    let skipCheck = View.getEl('setting-skip-mastered');
    if (skipCheck) {
        skipCheck.addEventListener('change', (e) => {
            Hardware.playSound('click'); Hardware.vibrate(15);
            localStorage.setItem('skipMastered', e.target.checked);
            View.renderStudyScope();
            showToast(e.target.checked ? "已开启智能跳过已亮维度" : "已关闭智能跳过已亮维度");
        });
    }

    let skipPhraseCheck = View.getEl('setting-skip-phrase-spell');
    if (skipPhraseCheck) {
        skipPhraseCheck.addEventListener('change', (e) => {
            Hardware.playSound('click'); Hardware.vibrate(15);
            localStorage.setItem('skipPhraseSpell', e.target.checked);
            showToast(e.target.checked ? "拼写模式遇到多词短语将改用释义选择" : "已恢复多词短语拼写");
        });
    }

    const btnImportFile = View.getEl('btn-import-file');
    const importFileInput = View.getEl('import-file-input');
    if (btnImportFile && importFileInput) {
        btnImportFile.addEventListener('click', () => {
            Hardware.playSound('click');
            importFileInput.value = '';
            importFileInput.click();
        });
        importFileInput.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const content = await file.text();
                const inputArea = View.getEl('custom-input');
                if (inputArea) {
                    inputArea.value = content;
                    inputArea.scrollTop = 0;
                }
                if (/专升本|ZSB/i.test(file.name + '\n' + content.slice(0, 400))) {
                    const langSel = View.getEl('import-lang-select');
                    if (langSel && langSel.value !== 'en') {
                        langSel.value = 'en';
                        langSel.dispatchEvent(new Event('change'));
                    }
                    const lvlSel = View.getEl('import-level-select');
                    if (lvlSel && !lvlSel.value) {
                        lvlSel.value = '专升本';
                        lvlSel.dispatchEvent(new Event('facade-update'));
                    }
                }
                showToast(`已载入 ${file.name}，点击「检查并导入」预览`);
            } catch (err) {
                console.error('[Import] 读取文件失败', err);
                showToast('读取文件失败，请确认文件为 UTF-8 文本');
            }
        });
    }

    let ttsSelectTrigger = View.getEl('setting-tts-engine');
if (ttsSelectTrigger) {
    ttsSelectTrigger.addEventListener('change', (e) => {
        Hardware.playSound('click', { haptic: 'selection' });
        localStorage.setItem('ttsEngine', e.target.value);
        let names = { 'local': '系统自带', 'youdao': '网易有道', 'azure': '微软语音' };
        showToast(`已切换至 ${names[e.target.value]} 发音`);
    });
}

    let ttsRateTrigger = View.getEl('setting-tts-rate');
    if (ttsRateTrigger) {
        ttsRateTrigger.addEventListener('change', (e) => {
            Hardware.playSound('click', { haptic: 'selection' });
            localStorage.setItem('ttsRate', e.target.value);
            const rateNames = { '0.75': '0.75× 慢速', '1': '1.0× 标准语速', '1.25': '1.25× 较快' };
            showToast(`已设为 ${rateNames[e.target.value] || '1.0× 标准语速'}`);
        });
    }


let testVibrateBtn = View.getEl('btn-test-vibrate');
if (testVibrateBtn) {
    testVibrateBtn.addEventListener('click', () => {
        // 先同步触发震动，避免 AudioContext 初始化干扰手势上下文
        const accepted = Hardware.haptic(
            'diagnostic',
            { force: true }
        );
        Hardware.playSound('click', { haptic: false });
        const diag = HAPTICS.getDiagnostics ? HAPTICS.getDiagnostics() : { engine: 'web', compatMode: false };
        const statusEl = View.getEl('haptics-test-status');

        if (accepted) {
            if (diag.engine === 'native') {
                showToast('原生触感引擎已触发两次强震动');
                if (statusEl) {
                    statusEl.hidden = false;
                    statusEl.dataset.state = 'ok';
                    statusEl.textContent = '原生引擎已触发两次强震动。若无震感，请检查系统「声音与振动 → 触摸反馈」或是否处于省电/勿扰模式。';
                }
            } else if (diag.engine === 'ios-switch') {
                showToast('已尝试触发 iOS 触感反馈');
                if (statusEl) {
                    statusEl.hidden = false;
                    statusEl.dataset.state = 'ok';
                    statusEl.textContent = '已通过 Safari 触感开关通道触发。若无震感，请确认系统「设置 → 声音与触感 → 系统触感反馈」已开启。';
                }
            } else if (diag.compatMode) {
                showToast('已发送两次兼容强震动');
                if (statusEl) {
                    statusEl.hidden = false;
                    statusEl.dataset.state = 'ok';
                    statusEl.textContent = '已用 >1 秒脉冲截断（兼容模式）发送两次强震动，浏览器已接收。若仍完全无感，说明系统级静音、勿扰、省电模式或「触摸反馈」关闭屏蔽了浏览器震动。';
                }
            } else {
                showToast('浏览器已发送两次强震动请求');
                if (statusEl) {
                    statusEl.hidden = false;
                    statusEl.dataset.state = 'hint';
                    statusEl.textContent = '浏览器已接收震动请求。若手机未震动：① 请确认未处于静音 / 勿扰 / 省电模式，且系统「触摸反馈」已开；② 部分新版 Android Chrome / Edge 存在 ≤1 秒震动失效问题，可开启上方「浏览器短震动兼容」后再试。';
                }
            }
        } else {
            showToast('当前浏览器不支持或拦截了震动请求');
            if (statusEl) {
                statusEl.hidden = false;
                statusEl.dataset.state = 'warn';
                statusEl.textContent = diag.hasVibrateApi
                    ? '浏览器拦截了本次震动请求（可能未获得有效点击激活或被浏览器隐私策略屏蔽）。'
                    : '当前浏览器未提供 Vibration API（桌面端或部分内置浏览器不支持），请使用 Android Chrome / Edge 或安装安卓客户端。';
            }
        }
    });
}

    let searchInput = View.getEl('wb-search-input');
    let searchClearBtn = View.getEl('wb-search-clear');
    const syncSearchClear = () => {
        if (searchClearBtn && searchInput) {
            searchClearBtn.hidden = !searchInput.value.trim();
        }
    };
    if (searchInput) {
        syncSearchClear();
        searchInput.addEventListener('input', () => {
            syncSearchClear();
            if (Model.state.batchMode) Controller.toggleBatchMode();
            View.resetWordbankRenderer();
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                searchInput.blur();
            }
        });
    }
    if (searchClearBtn && searchInput) {
        searchClearBtn.addEventListener('click', () => {
            Hardware.playSound('click');
            Hardware.vibrate(10);
            searchInput.value = '';
            syncSearchClear();
            searchInput.dispatchEvent(new Event('input'));
            searchInput.focus();
        });
    }

    let wbGridContainer = View.getEl('wb-grid-container');
    if (wbGridContainer) {
        wbGridContainer.addEventListener('pointerdown', () => {
            if (document.activeElement && document.activeElement.id === 'wb-search-input') {
                document.activeElement.blur();
            }
        }, { passive: true });
    }

    const btnExport = View.getEl('btn-export-backup');

    if (btnExport) {
        btnExport.addEventListener('click', () => {
            this.exportBackup();
        });
    }

    const btnImport = View.getEl('btn-import-backup');
    const fileImport = View.getEl('file-import-backup');

    if (btnImport && fileImport) {
        btnImport.addEventListener('click', () => {
            Hardware.vibrate(15);
            fileImport.click();
        });

        fileImport.addEventListener('change', event => {
            const selectedFile = event.target.files?.[0];

            if (selectedFile) {
                this.importBackup(selectedFile);
            }

            event.target.value = '';
        });
    }

    const btnUndoImport = View.getEl('btn-undo-import');

    if (btnUndoImport) {
        btnUndoImport.addEventListener('click', () => {
            this.restorePreImportBackup();
        });
    }


    let lpBtn = View.getEl('btn-long-press');
    let punchTimer = null; let chargeTickTimer = null; let isLpPressing = false;
    const clearPunch = () => {
        if (punchTimer) clearTimeout(punchTimer);
        if (chargeTickTimer) clearTimeout(chargeTickTimer);
        punchTimer = null; chargeTickTimer = null; isLpPressing = false;
        if (lpBtn) lpBtn.classList.remove('pressing');
        Hardware.stopChargeSound();
    };
    if (lpBtn) {
        lpBtn.addEventListener('pointerdown', (e) => {
            if (lpBtn.classList.contains('done') || isLpPressing) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            isLpPressing = true;
            Hardware.unlockSpeech();
            try { lpBtn.setPointerCapture(e.pointerId); } catch (err) {}
            lpBtn.classList.add('pressing');
            Hardware.playChargeSound();

            // 渐进加速短促心跳蓄力：220ms -> 95ms，力度 8ms -> 20ms，至 1500ms 咚咚咚落印
            const startedAt = Date.now();
            const scheduleChargePulse = () => {
                if (!isLpPressing) return;
                const elapsed = Date.now() - startedAt;
                if (elapsed >= 1420) return;
                const progress = Math.min(1, elapsed / 1500);
                Hardware.hapticChargeTick(progress);
                const nextGap = Math.round(220 - progress * 125);
                chargeTickTimer = setTimeout(scheduleChargePulse, nextGap);
            };
            scheduleChargePulse();

            punchTimer = setTimeout(() => {
                clearPunch();
                Hardware.playDingDong();
                Hardware.haptic('celebration');
                let t = new Date().toLocaleDateString('zh-CN');
                Model.records.push({ date: t, type: 'daily_punch' });
                Model.saveRecords();
                View.renderDashboard();
                showToast('打卡成功！能量满点');
            }, 1500);
        });
        lpBtn.addEventListener('pointerup', clearPunch);
        lpBtn.addEventListener('pointercancel', clearPunch);
        lpBtn.addEventListener('pointerleave', clearPunch);
        lpBtn.addEventListener('contextmenu', (e) => { e.preventDefault(); });
    }

    ['next-display-mode', 'wb-col-select', 'wb-blur-select'].forEach(id => { 
        let el = View.getEl(id);
        if (el) {
            el.addEventListener('change', (e) => { 
                Hardware.playSound('click'); 
                Hardware.vibrate(10);
                if(id === 'next-display-mode') {
                    const storageKey = Model.state.mode === 'rote-learning' ? 'roteDisplayMode' : 'displayMode';
                    localStorage.setItem(storageKey, e.target.value);
                    Model.state.mtStep = 1;
                    View.renderStudyCard('none');
                } else if(id.includes('wb')) {
                    if (Model.state.batchMode) Controller.toggleBatchMode();
                    View.resetWordbankRenderer(); 
                } 
            });
        }
    });
    
    let folderFilter = View.getEl('wb-folder-filter');
    if (folderFilter) {
        folderFilter.addEventListener('change', () => { 
            Hardware.playSound('click'); 
            Hardware.vibrate(10);
            if (Model.state.batchMode) Controller.toggleBatchMode();
            View.resetWordbankRenderer(); 
        });
    }
    

    View.getEl('btn-speaker').addEventListener('click', (e) => { Hardware.vibrate(10); Hardware.unlockSpeech(); let w = Model.db[Model.state.studyQueue[Model.state.currentIndex]]; Hardware.speakWord(w, e.currentTarget); });
    View.getEl('star-btn').addEventListener('click', (e) => {
        const wordObj =
            Model.db[Model.state.studyQueue[Model.state.currentIndex]];
        const wordId = Model.getWordId(wordObj);
        const index = Model.stars.indexOf(wordId);
        const isStarred = index === -1;
        const button = e.currentTarget;
        const icon = View.getEl('star-icon');

        Hardware.playSound('click', { haptic: isStarred ? 'star' : 'selection' });

        if (!isStarred) {
            Model.stars.splice(index, 1);
            button.classList.remove('active');
            icon.style.fontVariationSettings = "'FILL' 0";
        } else {
            Model.stars.push(wordId);
            button.classList.add('active');
            icon.style.fontVariationSettings = "'FILL' 1";
            window.createStarParticles(button);
        }

        button.setAttribute('aria-pressed', String(isStarred));
        button.setAttribute(
            'aria-label',
            isStarred ? '取消收藏' : '收藏单词'
        );
        Model.saveStars();
    });

    let dtStarBtn = View.getEl('dt-star-btn');
    if (dtStarBtn) {
        dtStarBtn.addEventListener('click', (e) => {
            const realIdx =
                Model.state.detailArray[Model.state.activeDetailIdx];
            const word = Model.db[realIdx];
            const wordId = Model.getWordId(word);
            const starIndex = Model.stars.indexOf(wordId);
            const isStarred = starIndex === -1;
            const starButton = e.currentTarget;
            const icon = View.getEl('dt-star-icon');

            Hardware.playSound('click', { haptic: isStarred ? 'star' : 'selection' });

            if (!isStarred) {
                Model.stars.splice(starIndex, 1);
                starButton.classList.remove('active');
                icon.style.fontVariationSettings = "'FILL' 0";
            } else {
                Model.stars.push(wordId);
                starButton.classList.add('active');
                icon.style.fontVariationSettings = "'FILL' 1";
                window.createStarParticles(starButton);
            }

            starButton.setAttribute('aria-pressed', String(isStarred));
            starButton.setAttribute(
                'aria-label',
                isStarred ? '取消收藏' : '收藏单词'
            );
            Model.saveStars();
            Model.state.renderedStartIndex = -1;
        });
    }

        document.addEventListener('click', (e) => { 
        let target = e.target.closest('.blur-target, .wb-blur-trigger');

        if (
            target &&
            (
                target.classList.contains('blur-text') ||
                (
                    target.parentElement &&
                    target.parentElement.classList.contains('blur-text')
                )
            )
        ) {
            let el = target.classList.contains('blur-text')
                ? target
                : target.parentElement;

            View.revealStudyElement(el);

            if (el.id === 'w-word') {
                document.querySelectorAll('#w-roots .r-text').forEach(n => {
                    View.revealStudyElement(n);
                });
            } else if (el.id === 'w-meaning') {
                document.querySelectorAll('#w-roots .r-mean').forEach(n => {
                    View.revealStudyElement(n);
                });
            } else if (el.classList.contains('r-text')) {
                let wWord = document.getElementById('w-word');

                if (wWord) {
                    View.revealStudyElement(wWord);
                }

                document.querySelectorAll('#w-roots .r-text').forEach(n => {
                    View.revealStudyElement(n);
                });
            } else if (el.classList.contains('r-mean')) {
                let wMean = document.getElementById('w-meaning');

                if (wMean) {
                    View.revealStudyElement(wMean);
                }

                document.querySelectorAll('#w-roots .r-mean').forEach(n => {
                    View.revealStudyElement(n);
                });
            }

            Hardware.playSound('click', { haptic: 'cardFlip' });
        }

        let exJp = e.target.closest('.dt-ex-jp'); 
        if (exJp) { 
            let textToSpeak = exJp.getAttribute('data-speak'); 
            if (textToSpeak) { 
                Hardware.unlockSpeech(); 
                let currentIdx = -1;
                if (document.getElementById('detail-overlay').classList.contains('active')) {
                    currentIdx = Model.state.detailArray[Model.state.activeDetailIdx];
                } else if (Model.state.studyQueue && Model.state.studyQueue.length > 0) {
                    currentIdx = Model.state.studyQueue[Model.state.currentIndex];
                }
                const wEx = currentIdx > -1 ? Model.db[currentIdx] : null;
                let lang = (wEx && wEx.lang === 'en') ? 'en' : 'ja';
                Hardware.speakText(textToSpeak, exJp.querySelector('.ex-speaker') || exJp, lang); 
                Hardware.haptic('tap'); 
            } 
        }

        // 音标喇叭发音监听
        let phSpeaker = e.target.closest('.phonetic-speaker');
        if (phSpeaker) {
            Hardware.unlockSpeech();
            let currentIdx = -1;
            if (document.getElementById('detail-overlay').classList.contains('active')) {
                currentIdx = Model.state.detailArray[Model.state.activeDetailIdx];
            } else if (Model.state.studyQueue && Model.state.studyQueue.length > 0) {
                currentIdx = Model.state.studyQueue[Model.state.currentIndex];
            }
            const wObj = currentIdx > -1 ? Model.db[currentIdx] : null;
            if (wObj) {
                Hardware.speakWord(wObj, phSpeaker);
                Hardware.haptic('tap');
            }
        }
    });

    document.addEventListener('keydown', (e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || e.metaKey || e.ctrlKey || e.altKey) return;
        const exJp = e.target?.closest?.('.dt-ex-jp');
        if (!exJp || e.target.closest('button, a, input, textarea, select, .example-delete-btn')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        exJp.click();
    });


    let pressTimer = null; let isPressing = false; let startX = 0; let startY = 0; let startScrollY = 0; let suppressCardClickUntil = 0;
    const clearPressCard = (card) => { if(pressTimer) clearTimeout(pressTimer); pressTimer = null; isPressing = false; if(card) card.classList.remove('pressing'); };
    const onPointerDownCard = (e) => { if(e.pointerType === 'mouse' && e.button !== 0) return; let card = e.target.closest('.wb-card'); if (!card || e.target.closest('button, .wb-checkbox, .wb-c-speaker, .btn-wb-star')) return; if (Model.state.batchMode) return; startX = e.clientX; startY = e.clientY; startScrollY = window.scrollY; isPressing = true; card.classList.add('pressing'); pressTimer = setTimeout(() => { if(isPressing && Math.abs(window.scrollY - startScrollY) < 10) { suppressCardClickUntil = Date.now() + 700; Hardware.playSound('click', { haptic: 'longPress' }); Controller.openDetailModal(parseInt(card.dataset.idx)); clearPressCard(card); } }, 500); };
    const onPointerMoveCard = (e) => { if(!isPressing) return; if(Math.abs(e.clientX - startX) > 25 || Math.abs(e.clientY - startY) > 25) { let card = e.target.closest('.wb-card'); clearPressCard(card); } };
    const onPointerUpCard = (e) => { let card = e.target.closest('.wb-card'); clearPressCard(card); };
    let grid = View.getEl('wb-grid'); grid.addEventListener('pointerdown', onPointerDownCard); grid.addEventListener('pointermove', onPointerMoveCard); grid.addEventListener('pointerup', onPointerUpCard); grid.addEventListener('pointercancel', onPointerUpCard);
    grid.addEventListener('contextmenu', (e) => { if(e.target.closest('.wb-card') && !e.target.closest('.btn-wb-star')) e.preventDefault(); });
    grid.addEventListener('keydown', (e) => {
      const card = e.target.closest('.wb-card');
      if (!card || e.target !== card || !['Enter', ' '].includes(e.key)) return;

      const idx = parseInt(card.dataset.idx);

      e.preventDefault();

      if (Model.state.batchMode) {
          card.click();
          return;
      }

      Hardware.haptic('sheetOpen');
      Controller.openDetailModal(idx);
    });
    grid.addEventListener('click', (e) => {
      let card = e.target.closest('.wb-card'); if (!card) return; let idx = parseInt(card.dataset.idx);
      if (e.target.closest('.btn-wb-star')) {
          const word = Model.db[idx];
          const wordId = Model.getWordId(word);
          const starIndex = Model.stars.indexOf(wordId);
          const isStarred = starIndex === -1;
          const starButton = e.target.closest('.btn-wb-star');
          const icon = starButton.querySelector('.material-symbols-rounded');

          Hardware.playSound('click', { haptic: isStarred ? 'star' : 'selection' });

          if (!isStarred) {
              Model.stars.splice(starIndex, 1);
              starButton.classList.remove('active');
              icon.style.fontVariationSettings = "'FILL' 0";
          } else {
              Model.stars.push(wordId);
              starButton.classList.add('active');
              icon.style.fontVariationSettings = "'FILL' 1";
              window.createStarParticles(starButton);
          }

          starButton.setAttribute('aria-pressed', String(isStarred));
          starButton.setAttribute(
              'aria-label',
              isStarred ? '取消收藏' : '收藏单词'
          );
          Model.saveStars();
          if (View.getEl('wb-folder-filter')?.value === 'virtual_starred') {
              View.resetWordbankRenderer();
          }
          return;
      }
      if (e.target.closest('.btn-wb-speak') || e.target.closest('.wb-c-speaker')) { Hardware.unlockSpeech(); Hardware.speakWord(Model.db[idx], e.target.closest('.btn-wb-speak') || e.target.closest('.wb-c-speaker')); Hardware.haptic('tap'); return; }
      if (Model.state.batchMode) {
          e.stopPropagation();

          if (Model.state.selectedSet.has(idx)) {
              Model.state.selectedSet.delete(idx);
          } else {
              Model.state.selectedSet.add(idx);
          }

          const isSelected =
              Model.state.selectedSet.has(idx);

          Hardware.playSound('click', { haptic: 'selection' });

          card.classList.toggle(
              'is-selected',
              isSelected
          );
          card.setAttribute(
              'aria-checked',
              String(isSelected)
          );

          const checkEl =
              card.querySelector('.wb-checkbox');

          if (checkEl) {
              checkEl.classList.toggle(
                  'checked',
                  isSelected
              );
              checkEl.innerText =
                  isSelected ? '✓' : '';
          }

          View.updateWordbankManagementUI();
          return;
      }

      if (
          e.target.closest('.blur-text') ||
          Date.now() < suppressCardClickUntil
      ) {
          return;
      }

      Hardware.playSound('click', { haptic: 'sheetOpen' });
      Controller.openDetailModal(idx);
    });

    View.getEl('wb-manage-toggle').addEventListener('click', event => {
        const menu = event.currentTarget.closest('details');
        menu.open = false;
        menu.querySelector('summary').focus();
        this.toggleBatchMode();
    });
    View.getEl('btn-batch-cancel').addEventListener(
        'click',
        () => this.toggleBatchMode(false)
    );
    View.getEl('btn-new-word')?.addEventListener('click', event => {
        const menu = event.currentTarget.closest('details');
        if (menu) menu.open = false;
        this.openNewWordModal();
    });
    View.getEl('btn-new-folder').addEventListener('click', event => {
        const menu = event.currentTarget.closest('details');
        if (menu) menu.open = false;
        this.createFolder();
    });
    View.getEl('btn-del-folder').addEventListener('click', event => {
        const menu = event.currentTarget.closest('details');
        if (menu) menu.open = false;
        this.deleteFolder();
    });
    View.getEl('btn-batch-move').addEventListener(
        'click',
        () => {
            Hardware.vibrate(15);
            this.openMoveModal(-2);
        }
    );
    View.getEl('btn-batch-edit').addEventListener(
        'click',
        () => {
            if (Model.state.selectedSet.size !== 1) {
                return;
            }

            const [idx] = Model.state.selectedSet;
            Hardware.playSound('click');
            Hardware.vibrate(15);
            this.editWord(idx);
        }
    );
    View.getEl('btn-batch-del').addEventListener(
        'click',
        () => this.batchDelete()
    );
    View.getEl('btn-cancel-move').addEventListener('click', () => { Hardware.vibrate(10); window.toggleModal('move-overlay', false); });
    View.getEl('btn-import').addEventListener('click', () => this.importWords());
    View.getEl('import-folder-select')?.addEventListener('change', () => this.updateImportTargetSummary());
    let importLangSwitchSeq = 0;
    View.getEl('import-lang-select').addEventListener('change', async (e) => {
        const seq = ++importLangSwitchSeq;
        const targetLang = e.target?.value === 'en' ? 'en' : 'ja';
        try {
            await Model.ensureBuiltInLanguage(targetLang);
        } catch (_err) {}
        if (seq !== importLangSwitchSeq) return;
        this.updateImportFormatUI();
        this.updateImportFolderOptions();
        this.updateImportMetadataOptions();
    });
    const viewSettingsTrigger = View.getEl('btn-view-settings');
    const viewSettingsPopover = View.getEl('view-settings-popover');
    if (viewSettingsTrigger && viewSettingsPopover) {
        const syncViewSettingsPopover = () => {
            const colVal = View.getEl('wb-col-select')?.value || '3';
            const blurVal = View.getEl('wb-blur-select')?.value || 'all';
            viewSettingsPopover.querySelectorAll('.vs-col-btn').forEach(b => {
                b.classList.toggle('selected', b.dataset.val === colVal);
            });
            viewSettingsPopover.querySelectorAll('.vs-blur-btn').forEach(b => {
                b.classList.toggle('selected', b.dataset.val === blurVal);
            });
        };
        viewSettingsPopover.querySelectorAll('.vs-col-btn').forEach(b => {
            b.addEventListener('click', () => {
                Hardware.playSound('click');
                Hardware.vibrate(10);
                View.getEl('wb-col-select').value = b.dataset.val;
                syncViewSettingsPopover();
                View.resetWordbankRenderer();
            });
        });
        viewSettingsPopover.querySelectorAll('.vs-blur-btn').forEach(b => {
            b.addEventListener('click', () => {
                Hardware.playSound('click');
                Hardware.vibrate(10);
                View.getEl('wb-blur-select').value = b.dataset.val;
                syncViewSettingsPopover();
                View.resetWordbankRenderer();
            });
        });
        window.ZhongriPopovers?.registerPopover(
            viewSettingsTrigger,
            viewSettingsPopover,
            syncViewSettingsPopover
        );
    }
    View.getEl('btn-reset-progress').addEventListener('click', () => {
        Hardware.vibrate(20);
        showConfirm(
            '清空学习进度？',
            '词库、收藏和设置都会保留；掌握度、通关与学习记录将归零。',
            () => this.clearLearningProgress(),
            { confirmLabel: '清空进度', danger: true }
        );
    });
    View.getEl('btn-remove-imported').addEventListener('click', () => {
        Hardware.vibrate(20);
        showConfirm(
            '移除个人导入和自建词库？',
            '个人导入词汇和自建词库将被移除，内置日语与英语词库会重新载入。',
            () => this.restoreBuiltInLibrary(),
            { confirmLabel: '移除并恢复', danger: true }
        );
    });
    View.getEl('btn-reset').addEventListener('click', () => {
        Hardware.vibrate(30);
        showConfirm(
            '完全重置应用？',
            '<strong style="color: var(--accent-red);">此操作会删除词库改动、收藏、学习记录、错题和偏好设置。</strong><br><br>执行前会自动建立恢复点。',
            () => this.fullResetApp(),
            { confirmLabel: '完全重置', danger: true }
        );
    });
    View.getEl('detail-close').addEventListener('click', () => { Hardware.haptic('sheetClose'); window.toggleModal('detail-overlay', false); if (document.getElementById('tab-wordbank').classList.contains('active')) { View.resetWordbankRenderer(); } });
    View.getEl('detail-edit')?.addEventListener('click', () => {
        Hardware.playSound('click', { haptic: 'sheetOpen' });
        const realIdx = Model.state.detailArray[Model.state.activeDetailIdx];
        if (typeof realIdx === 'number' && Model.db[realIdx]) {
            this.editWord(realIdx);
        }
    });
    View.getEl('detail-prev').addEventListener('click', () => this.navDetail(-1)); View.getEl('detail-next').addEventListener('click', () => this.navDetail(1));
    this.bindDetailCardSwipe();

    View.getEl('btn-summary-home')?.addEventListener('click', () => {
        Hardware.playSound('click', { haptic: 'sheetClose' });
        window.toggleModal('study-summary-overlay', false);
    });
    View.getEl('study-summary-overlay')?.addEventListener('click', event => {
        if (event.target === event.currentTarget) {
            window.toggleModal('study-summary-overlay', false);
        }
    });
    View.getEl('btn-summary-practice-weak')?.addEventListener('click', () => {
        const indices = this._lastSummaryAction?.weakIndices || [];
        window.toggleModal('study-summary-overlay', false);
        if (indices.length) {
            Hardware.unlockSpeech();
            this.startWeakWordsPractice(indices);
        }
    });
    View.getEl('btn-summary-next-group')?.addEventListener('click', () => {
        const next = this._lastSummaryAction?.nextGroup;
        window.toggleModal('study-summary-overlay', false);
        if (next) {
            Hardware.unlockSpeech();
            Model.state.currentGroupKey = next.groupKey;
            Model.state.currentGroupLabel = next.groupLabel;
            localStorage.setItem('lastCustomGroupVal', next.groupKey);
            localStorage.setItem('lastCustomGroupTxt', next.groupLabel);
            const groupText = View.getEl('custom-group-text');
            if (groupText) groupText.innerText = next.groupLabel;
            this.startPendulum(next.launchMode || 'pendulum');
        }
    });
    View.getEl('study-summary-weak-list')?.addEventListener('click', event => {
        const chip = event.target.closest('[data-summary-word-idx]');
        if (!chip) return;
        const idx = Number.parseInt(chip.dataset.summaryWordIdx, 10);
        const w = Model.db[idx];
        if (!w) return;
        Hardware.vibrate(12);
        Hardware.speakWord(w);
    });
    View.getEl('btn-save-edit').addEventListener('click', () => {
        Hardware.haptic('confirm');

        const wordValue =
            View.getEl('edit-word').value.trim();

        const typeValue =
            View.getEl('edit-type').value.trim();

        const meaningValue =
            View.getEl('edit-meaning').value.trim();

        if (!wordValue || !typeValue || !meaningValue) {
            showToast('请填写单词、词性和释义');
            return;
        }

        const readingValue =
            View.getEl('edit-kana').value.trim();

        const exampleValue =
            View.getEl('edit-example').value.trim();

        const rootsInput =
            View.getEl('edit-roots');

        const rootsValue =
            rootsInput
                ? rootsInput.value.trim()
                : '';

        const editLang =
            Model.editingIdx > -1
                ? (Model.db[Model.editingIdx]?.lang || 'ja')
                : (Controller.pendingWordDraft?.lang || 'ja');

        const levelValue = normalizeWordLevel(
            View.getEl('edit-level')?.value || '',
            editLang
        );

        const difficultyValue = normalizeWordDifficulty(
            View.getEl('edit-difficulty')?.value || 0
        );

        const tagsValue = normalizeWordTags(
            View.getEl('edit-tags')?.value || ''
        );

        if (Model.editingIdx > -1) {
            const word =
                Model.db[Model.editingIdx];

            const normalizedEdit = normalizeWordEntry({
                ...word,
                word: wordValue,
                type: typeValue,
                meaning: meaningValue,
                example: exampleValue,
                phonetic:
                    word.lang === 'en'
                        ? readingValue
                        : (word.phonetic || ''),
                kana:
                    word.lang === 'en'
                        ? (word.kana || '')
                        : readingValue,
                roots:
                    word.lang === 'en'
                        ? rootsValue
                        : '',
                level: levelValue,
                difficulty: difficultyValue,
                tags: tagsValue
            });

            Object.assign(word, normalizedEdit);

            Model.saveDB();
            View.resetWordbankRenderer();

            const detailOverlay = document.getElementById('detail-overlay');
            if (detailOverlay?.classList.contains('active')) {
                const activeRealIdx = Model.state.detailArray[Model.state.activeDetailIdx];
                if (activeRealIdx === Model.editingIdx || Model.db[activeRealIdx] === word) {
                    this.updateDetailContent(word, false);
                }
            }

            window.toggleModal(
                'edit-overlay',
                false
            );

            showToast('修改已保存并整理格式');
            return;
        }

        const draft =
            Controller.pendingWordDraft;

        if (!draft) {
            return;
        }

        const newWord = normalizeWordEntry({
            word: wordValue,
            type: typeValue,
            meaning: meaningValue,
            example: exampleValue,
            folder: draft.folder,
            lang: draft.lang,
            phonetic:
                draft.lang === 'en'
                    ? readingValue
                    : '',
            kana:
                draft.lang === 'ja'
                    ? readingValue
                    : '',
            roots:
                draft.lang === 'en'
                    ? rootsValue
                    : '',
            level: levelValue,
            difficulty: difficultyValue,
            tags: tagsValue,
            builtIn: false,
            isImported: true,
            importedAt: new Date().toISOString(),
            srs: {
                ease: 2.5,
                interval: 0,
                nextReview: Date.now()
            }
        });

        Model.db.push(newWord);
        Model.saveDB();

        Controller.pendingWordDraft = null;

        View.updateWordbankUI();
        View.resetWordbankRenderer();

        window.toggleModal(
            'edit-overlay',
            false
        );

        showToast(`已加入「${wordValue}」`);
    });

    View.getEl('btn-cancel-edit').addEventListener('click', () => {
        Hardware.haptic('sheetClose');
        Controller.pendingWordDraft = null;
        window.toggleModal('edit-overlay', false);
    });

        // 🟢 WCAG 伪按钮 (role="button") 空格触发机制 (规范：Space 释放时触发)
    document.addEventListener('keyup', (e) => {
        let el = document.activeElement;
        if (el && el.getAttribute('role') === 'button' && e.key === ' ') {
            e.preventDefault();
            el.click(); // 兼容绑了 onclick 的元素（如底部菜单）
            el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0 })); // 兼容绑了 onpointerdown 的元素（如键盘、选择题）
        }
    });

    // 🚀 实体键盘盲操接管中枢 (Physical Keyboard Integration)
    document.addEventListener('keydown', (e) => {

        
        const pickTopOverlay = (selector) => [...document.querySelectorAll(selector)]
            .reduce((top, modal) => {
                const z = Number.parseInt(getComputedStyle(modal).zIndex, 10) || 0;
                const topZ = top ? Number.parseInt(getComputedStyle(top).zIndex, 10) || 0 : 0;
                return !top || z >= topZ ? modal : top;
            }, null);

        if (e.key === 'Escape') {
            const dismissTarget = pickTopOverlay('.modal-overlay.active, #root-review-overlay.active');
            if (dismissTarget) {
                if (dismissTarget.id === 'root-review-overlay') return;
                e.preventDefault();
                const close = dismissTarget.querySelector(
                    '[data-sheet-close], #prompt-cancel, #dialog-cancel, #btn-cancel-edit, #btn-cancel-move, #detail-close, #btn-summary-home'
                );
                if (close) close.click();
                else window.toggleModal(dismissTarget.id, false);
                return;
            }
        }

        // 🟢 WCAG 焦点陷阱 (Focus Trap) - 必须置于最顶层防线之前
        if (e.key === 'Tab') {
            const activeModal = pickTopOverlay('.modal-overlay.active:not(.is-split-pane), #root-review-overlay.active');
            if (activeModal) {
                // 筛选出弹窗内所有物理可见的、可聚焦的元素
                let focusable = Array.from(activeModal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                                     .filter(node => node.offsetParent !== null);

                if (focusable.length > 0) {
                    let firstEl = focusable[0];
                    let lastEl = focusable[focusable.length - 1];

                    if (e.shiftKey) { // Shift + Tab：反向切换
                        if (document.activeElement === firstEl || !activeModal.contains(document.activeElement)) {
                            e.preventDefault();
                            lastEl.focus();
                        }
                    } else { // Tab：正向切换
                        if (document.activeElement === lastEl || !activeModal.contains(document.activeElement)) {
                            e.preventDefault();
                            firstEl.focus();
                        }
                    }
                } else {
                    // 如果弹窗内没有任何可交互元素，彻底锁死 Tab 键
                    e.preventDefault(); 
                }
                return; // 阻断后续所有针对主界面的快捷键逻辑
            }
        }

        // 🔒 第一层防线：如果用户正在输入框里打字，静默所有快捷键 (放行 Escape)
        if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT' || document.activeElement.isContentEditable)) {
            if (e.key !== 'Escape') return; 
        }
        
        // 🟢 WCAG 伪按钮 (role="button") 回车触发与空格拦截机制
        let activeEl = document.activeElement;
        if (activeEl && activeEl.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault(); // 关键：阻止空格键引起页面默认向下滚动
            
            // 规范：Enter 键在按下时立即触发
            if (e.key === 'Enter') {
                activeEl.click(); 
                activeEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0 }));
            }
            return; // 拦截事件，防止触发下方的全局空格发音等快捷键
        }
        
        let key = e.key;
        let keyLower = key.toLowerCase();

        // 🟢 全局通用快捷键：Esc 优先关闭轻量非模态小窗，再退出学习区
        if (key === 'Escape') {
            if (window.ZhongriPopovers?.closeAll()) {
                return;
            }
            if (!View.getEl('study-area').classList.contains('hidden')) {
                View.getEl('btn-exit-study').click();
                return;
            }
        }

        // 🟡 底部下拉菜单（Bottom Sheet）的键盘接管
        let bsOverlay = View.getEl('bs-overlay');
        let groupOverlay = View.getEl('group-select-overlay');
        let moveOverlay = View.getEl('move-overlay');
        let activeOverlay = bsOverlay.classList.contains('active') ? bsOverlay : 
                            (groupOverlay.classList.contains('active') ? groupOverlay : 
                            (moveOverlay.classList.contains('active') ? moveOverlay : null));

        if (activeOverlay) {
            let options = Array.from(activeOverlay.querySelectorAll('.bs-option'));
            if (options.length === 0) return;
            let currentIdx = options.findIndex(o => o.classList.contains('selected'));
            
            // 上下键切换高亮项
            if (key === 'ArrowDown' || key === 'ArrowUp') {
                e.preventDefault();
                if (currentIdx === -1) currentIdx = 0;
                else {
                    options[currentIdx].classList.remove('selected');
                    if (key === 'ArrowDown') currentIdx = (currentIdx + 1) % options.length;
                    else currentIdx = (currentIdx - 1 + options.length) % options.length;
                }
                options[currentIdx].classList.add('selected');
                // 确保高亮项自动滚动到可视区域内
                options[currentIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                return;
            }
            // 空格或回车确认选中
            if (key === 'Enter' || key === ' ') {
                e.preventDefault();
                if (currentIdx !== -1) options[currentIdx].click();
                return;
            }
            return; // 在菜单里时，屏蔽其他字母键引发的乱跳转
        }

                // ⚪ 词库详情卡片翻页接管
        let detailOverlay = View.getEl('detail-overlay');
        if (detailOverlay && detailOverlay.classList.contains('active')) {
            if (key === 'ArrowLeft') { e.preventDefault(); View.getEl('detail-prev').click(); return; }
            if (key === 'ArrowRight') { e.preventDefault(); View.getEl('detail-next').click(); return; }
            // 顺手加个空格发音，体验更好
            if (key === ' ') { 
                e.preventDefault(); 
                let realIdx = Model.state.detailArray[Model.state.activeDetailIdx]; 
                let w = Model.db[realIdx]; 
                if (w) { Hardware.unlockSpeech(); Hardware.speakWord(w); Hardware.vibrate(10); } 
                return; 
            }
        }

        // 🔵 底部导航栏(Tab)的全局左右切换
        // 触发条件：没有任何弹窗处于打开状态，且不在学习区内
        let isAnyModalOpen = document.querySelectorAll('.modal-overlay.active, #root-review-overlay.active').length > 0;
        if (!isAnyModalOpen && View.getEl('study-area').classList.contains('hidden')) {
            if (key === 'ArrowLeft' || key === 'ArrowRight') {
                e.preventDefault();
                let navItems = Array.from(document.querySelectorAll('.nav-item'));
                let currentIdx = navItems.findIndex(item => item.classList.contains('active'));
                if (currentIdx !== -1) {
                    let nextIdx = key === 'ArrowRight' ? (currentIdx + 1) % navItems.length : (currentIdx - 1 + navItems.length) % navItems.length;
                    navItems[nextIdx].click();
                }
                return;
            }
        }

        // 🔵 首页（学习）特定快捷键
        if (!View.getEl('tab-home').classList.contains('hidden') && View.getEl('study-area').classList.contains('hidden') && !isAnyModalOpen) {
            if (keyLower === 'a') { e.preventDefault(); View.getEl('btn-start-pendulum').click(); return; }
            if (keyLower === 'b') { e.preventDefault(); View.getEl('btn-start-dual-track').click(); return; }
            if (keyLower === 'c') { e.preventDefault(); View.getEl('btn-start-rote-learning').click(); return; }
            if (keyLower === 'd') { e.preventDefault(); View.getEl('btn-start-memory-test').click(); return; }
            if (keyLower === 'e') { e.preventDefault(); View.getEl('btn-start-filter-test').click(); return; }
            if (keyLower === 'f') { e.preventDefault(); View.getEl('btn-test-range-trigger').click(); return; }
            if (keyLower === 'g') { e.preventDefault(); View.getEl('btn-test-display-trigger').click(); return; }
            if (keyLower === 't' || (e.ctrlKey && keyLower === 't')) { e.preventDefault(); View.toggleTheme(); return; }
            
            // 长按空格打卡 (通过捕获 keydown 并忽略系统的按键连击)
            if (key === ' ') {
                e.preventDefault();
                let lpBtn = View.getEl('btn-long-press');
                if (lpBtn && !e.repeat) { 
                    lpBtn.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: 0 }));
                }
                return;
            }
        }


        // 🟣 学习/复习/测试区域快捷键
        if (!View.getEl('study-area').classList.contains('hidden')) {
            let mode = Model.state.mode;
            if (mode === 'fsrs-review' && /^[1-4]$/.test(key)) {
                e.preventDefault();
                if (Model.state.fsrsAnswerRevealed) {
                    ['again', 'hard', 'good', 'easy'][Number(key) - 1] && Controller.applyFsrsRating(['again', 'hard', 'good', 'easy'][Number(key) - 1]);
                }
                return;
            }
            let dtUi = View.getEl('dual-track-ui');
            let mtUi = View.getEl('memory-test-ui');
            let dtSpellArea = View.getEl('dt-spell-area');
            let mtSpellArea = View.getEl('mt-spell-area');
            let dtChoiceArea = View.getEl('dt-choice-area');
            let mtChoiceArea = View.getEl('mt-choice-area');
            const dtVisible = dtUi && !dtUi.classList.contains('hidden');
            const mtVisible = mtUi && !mtUi.classList.contains('hidden');
            
            // 🔒 模式状态识别（必须同时校验父容器可见，防止残留状态误拦截）
            let isSpelling = (dtVisible && !dtSpellArea.classList.contains('hidden')) || (mtVisible && !mtSpellArea.classList.contains('hidden'));
            let isChoice = (dtVisible && !dtChoiceArea.classList.contains('hidden')) || (mtVisible && !mtChoiceArea.classList.contains('hidden'));

            let wObj = Model.db[Model.state.studyQueue[Model.state.currentIndex]];
            let displayMode = View.getEl('next-display-mode').value;

            // 0. 临时偷看快捷键（Alt 按住临时显露遮盖内容，松开或切词自动复位）
            if (key === 'Alt' && !isSpelling && !isChoice) {
                VisibleTypingUI.setTemporaryPeek(true);
                return;
            }

            // 1. 拼写输入隔离 (如果是打字阶段，把字母/空格/撇号全部交给对应输入引擎)
            if (isSpelling) {
                let activeInputEl = !dtSpellArea.classList.contains('hidden') ? View.getEl('dt-spell-input') : View.getEl('mt-spell-input');
                const isEnglishSpelling = wObj?.lang === 'en';
                const isAllowedEnglishKey = isEnglishSpelling && (key === ' ' || key === '’' || key === '‘');
                if (/^[a-zA-Z]$/.test(key) || key === '-' || key === "'" || key === 'Backspace' || key === 'Enter' || isAllowedEnglishKey) {
                    e.preventDefault(); 
                    activeInputEl.classList.remove('error-state', 'shake-anim');
                    
                    if (key === 'Enter') {
                        Controller.handleSpellConfirm(activeInputEl, wObj, displayMode);
                        View.simulateKeyPress('Enter');
                    } else if (isEnglishSpelling) {
                        EnglishInput.input(key);
                        activeInputEl.innerHTML = escapeHTML(
                            EnglishInput.getDisplayText()
                        );
                        View.simulateKeyPress(
                            key === 'Backspace'
                                ? 'Backspace'
                                : (key === ' ' ? 'Space' : (key === '’' || key === '‘' ? "'" : key.toUpperCase()))
                        );
                    } else {
                        RomajiEngine.input(key);
                        activeInputEl.innerHTML = RomajiEngine.getDisplayText();
                        View.simulateKeyPress(key.toUpperCase());
                    }
                    return;
                }
            }

            // 1.5 学习模式展示拼写实时跟打（自由浏览 & 循环强记初识）
            if (!isSpelling && !isChoice && VisibleTypingUI.session) {
                if (key === ' ' && VisibleTypingUI.handleSpace(e)) {
                    return;
                }
                if (VisibleTypingUI.handleKeydown(e)) {
                    return;
                }
            }

            // 2. 选择题快捷键 (A, B, C, D) 以及兼容数字 1, 2, 3, 4
            if (isChoice && ['a', 'b', 'c', 'd', '1', '2', '3', '4'].includes(keyLower)) {
                e.preventDefault();
                let choiceContainer = !dtChoiceArea.classList.contains('hidden') ? View.getEl('dt-choice-buttons') : View.getEl('mt-choice-buttons');
                if (choiceContainer) {
                    let buttons = choiceContainer.querySelectorAll('.dt-choice-btn');
                    let idx = -1;
                    if (['a', 'b', 'c', 'd'].includes(keyLower)) idx = ['a', 'b', 'c', 'd'].indexOf(keyLower);
                    else idx = parseInt(keyLower) - 1;

                    if (buttons[idx]) buttons[idx].dispatchEvent(new PointerEvent('pointerdown'));
                }
                return;
            }

            // 3. H键：显示假名提示 (防误触：打字阶段 H 属于发音，不可触发此功能)
            if (keyLower === 'h' && !isSpelling) {
                let btnMtShowHint = View.getEl('btn-mt-show-hint');
                if (btnMtShowHint && !View.getEl('mt-blind-audio-ui').classList.contains('hidden')) {
                    e.preventDefault(); btnMtShowHint.click(); return;
                }
                let hintWrap = document.querySelector('.spell-hint-wrap.show .spell-hint-btn');
                if (hintWrap) { e.preventDefault(); hintWrap.click(); return; }
            }

            // 4. 方向键及回车：主导流程前进后退 / 判定判断
            if (key === 'ArrowRight' || key === 'Enter') {
                let btnNext = View.getEl('btn-next');
                let btnFinish = View.getEl('btn-finish');
                let ftKnow = View.getEl('ft-know');
                let ftCorrect = View.getEl('ft-correct');
                
                if (!View.getEl('capsule-filter-test').classList.contains('hidden') && ftKnow) {
                    e.preventDefault(); ftKnow.click(); return;
                }
                if (!View.getEl('capsule-filter-judge').classList.contains('hidden') && ftCorrect) {
                    e.preventDefault(); ftCorrect.click(); return;
                }

                const pendulumCapsule = View.getEl('capsule-pendulum');
                const isPendulumVisible = Boolean(pendulumCapsule && !pendulumCapsule.classList.contains('hidden'));
                if (isPendulumVisible && btnNext && window.getComputedStyle(btnNext).display !== 'none' && !btnNext.disabled) {
                    e.preventDefault(); btnNext.click();
                } else if (isPendulumVisible && btnFinish && window.getComputedStyle(btnFinish).display !== 'none') {
                    e.preventDefault(); btnFinish.click();
                }
            } else if (key === 'ArrowLeft') {
                let btnPrev = View.getEl('btn-prev');
                let ftForget = View.getEl('ft-forget');
                let ftWrong = View.getEl('ft-wrong');
                
                if (!View.getEl('capsule-filter-test').classList.contains('hidden') && ftForget) {
                    e.preventDefault(); ftForget.click(); return;
                }
                if (!View.getEl('capsule-filter-judge').classList.contains('hidden') && ftWrong) {
                    e.preventDefault(); ftWrong.click(); return;
                }

                const pendulumCapsule = View.getEl('capsule-pendulum');
                const isPendulumVisible = Boolean(pendulumCapsule && !pendulumCapsule.classList.contains('hidden'));
                if (isPendulumVisible && btnPrev && window.getComputedStyle(btnPrev).display !== 'none' && !btnPrev.disabled) {
                    e.preventDefault(); btnPrev.click();
                }
            } else if (key === 'ArrowDown') {
                let ftBlur = View.getEl('ft-blur');
                if (!View.getEl('capsule-filter-test').classList.contains('hidden') && ftBlur && window.getComputedStyle(ftBlur).display !== 'none') {
                    e.preventDefault(); ftBlur.click(); return;
                }
            } 
            // 5. 空格键：万能揭晓/发音
            else if (key === ' ') {
                e.preventDefault();
                if (
                    mode === 'fsrs-review' &&
                    !Model.state.fsrsAnswerRevealed
                ) {
                    Controller.revealFsrsAnswer();
                    return;
                }
                let blurTarget = document.querySelector('.blur-text');
                if (blurTarget) {
                    blurTarget.click();
                } else {
                    let btnSpeaker = View.getEl('btn-speaker');
                    let btnMtReplay = View.getEl('btn-mt-replay');
                    if (!View.getEl('mt-blind-audio-ui').classList.contains('hidden') && btnMtReplay) {
                        btnMtReplay.click();
                    } else if (btnSpeaker && window.getComputedStyle(btnSpeaker).display !== 'none') {
                        btnSpeaker.click();
                    }
                }
            }
        }
    });

    // 🚀 松开空格键：停止打卡蓄力；松开 Alt 键：恢复单卡临时偷看
    document.addEventListener('keyup', (e) => {
        if (e.key === 'Alt') {
            VisibleTypingUI.setTemporaryPeek(false);
            return;
        }
        if (e.key === ' ') {
            if (!View.getEl('tab-home').classList.contains('hidden') && View.getEl('study-area').classList.contains('hidden')) {
                let lpBtn = View.getEl('btn-long-press');
                if (lpBtn) {
                    lpBtn.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', button: 0 }));
                }
            }
        }
    });

    // 🚀 智能呼出/隐藏键盘提示条 (感知键盘操作)
    let keyboardHintBar = View.getEl('keyboard-hint-bar');
    if (keyboardHintBar) {
        document.addEventListener('keydown', (e) => {
            // 只要检测到键盘敲击，且在复习界面内，就弹出提示条
            if (!View.getEl('study-area').classList.contains('hidden') && !['Meta', 'Alt', 'Control', 'Shift'].includes(e.key)) {
                keyboardHintBar.classList.remove('hidden');
            }
        });
        document.addEventListener('pointerdown', (e) => {
            // 如果用户使用手指触摸或鼠标点击，说明脱离了纯键盘盲操，自动隐藏提示条
            if (e.pointerType === 'mouse' || e.pointerType === 'touch') {
                keyboardHintBar.classList.add('hidden');
            }
        });
    }
  },

  collectBackupPreferences() {
      return SETTINGS_STORE.collectBackupPreferences();
  },

  applyBackupPreferences(preferences) {
      SETTINGS_STORE.applyBackupPreferences(preferences);
  },

  buildBackupPayload(kind = 'manual') {
      const cloneValue = value => {
          return JSON.parse(
              JSON.stringify(value)
          );
      };

      return {
          format: BACKUP_FORMAT_ID,
          backupVersion: BACKUP_FORMAT_VERSION,
          schemaVersion:
              typeof DATA_SCHEMA_VERSION === 'number'
                  ? DATA_SCHEMA_VERSION
                  : 1,

          appName: '钟日',
          kind,
          exportDate: new Date().toISOString(),

          data: {
              db: cloneValue(Model.db),
              userWords: cloneValue(Model.userWords),
              wordOverrides: cloneValue(Model.wordOverrides),
              wordStorageVersion: WORD_STORAGE_VERSION,
              folders: cloneValue(Model.folders),
              folderLangs: cloneValue(
                  Model.folderLangs
              ),
              stars: cloneValue(Model.stars),
              records: cloneValue(Model.records),
              mtGroupClears: cloneValue(
                  Model.mtGroupClears
              ),
              mtWordClears: cloneValue(
                  Model.mtWordClears
              ),
              fsrsCards: cloneValue(Model.fsrsCards),
              fsrsReviewLogs: cloneValue(Model.fsrsReviewLogs),
              rootFamilyNotes: (() => {
                  try { return JSON.parse(localStorage.getItem('rootFamilyNotes_v1') || '{}'); } catch (_) { return {}; }
              })()
          },

          preferences:
              this.collectBackupPreferences()
      };
  },

  normalizeBackupPayload(rawData) {
      if (
          rawData &&
          rawData.format === BACKUP_FORMAT_ID &&
          rawData.data
      ) {
          return {
              format: BACKUP_FORMAT_ID,
              backupVersion:
                  Number(rawData.backupVersion) || 5,
              schemaVersion:
                  Number(rawData.schemaVersion) || 1,
              appName: rawData.appName || '钟日',
              kind: rawData.kind || 'manual',
              exportDate:
                  rawData.exportDate || null,

              data: {
                  db: rawData.data.db,
                  userWords: Array.isArray(rawData.data.userWords)
                      ? rawData.data.userWords
                      : null,
                  wordOverrides:
                      rawData.data.wordOverrides &&
                      typeof rawData.data.wordOverrides === 'object' &&
                      !Array.isArray(rawData.data.wordOverrides)
                          ? rawData.data.wordOverrides
                          : null,
                  wordStorageVersion:
                      Number(rawData.data.wordStorageVersion) || 0,
                  folders: rawData.data.folders,
                  folderLangs:
                      rawData.data.folderLangs,
                  stars: rawData.data.stars,
                  records: rawData.data.records,
                  mtGroupClears:
                      rawData.data.mtGroupClears,
                  mtWordClears:
                      rawData.data.mtWordClears,
                  fsrsCards:
                      rawData.data.fsrsCards &&
                      typeof rawData.data.fsrsCards === 'object' &&
                      !Array.isArray(rawData.data.fsrsCards)
                          ? rawData.data.fsrsCards
                          : null,
                  fsrsReviewLogs:
                      Array.isArray(rawData.data.fsrsReviewLogs)
                          ? rawData.data.fsrsReviewLogs
                          : null,
                  rootFamilyNotes:
                      rawData.data.rootFamilyNotes &&
                      typeof rawData.data.rootFamilyNotes === 'object' &&
                      !Array.isArray(rawData.data.rootFamilyNotes)
                          ? rawData.data.rootFamilyNotes
                          : null
              },

              preferences:
                  rawData.preferences &&
                  typeof rawData.preferences ===
                      'object'
                      ? rawData.preferences
                      : {}
          };
      }

      /*
       * 兼容旧版 v4 备份。
       */
      if (
          rawData &&
          Array.isArray(rawData.db) &&
          Array.isArray(rawData.folders)
      ) {
          return {
              format: BACKUP_FORMAT_ID,
              backupVersion: 4,
              schemaVersion: 0,
              appName: '钟日',
              kind: 'legacy',
              exportDate:
                  rawData.exportDate || null,

              data: {
                  db: rawData.db,
                  userWords: null,
                  wordOverrides: null,
                  wordStorageVersion: 0,
                  folders: rawData.folders,
                  folderLangs:
                      rawData.folderLangs || {},
                  stars: rawData.stars || [],
                  records: rawData.records || [],
                  mtGroupClears:
                      rawData.mtGroupClears || {},
                  mtWordClears:
                      rawData.mtWordClears || {}
              },

              preferences:
                  rawData.preferences &&
                  typeof rawData.preferences ===
                      'object'
                      ? rawData.preferences
                      : {}
          };
      }

      throw new Error('无法识别此备份文件');
  },

  validateBackupPayload(payload) {
      if (
          !payload ||
          payload.format !== BACKUP_FORMAT_ID ||
          !payload.data
      ) {
          throw new Error('备份文件格式不正确');
      }

      if (!Array.isArray(payload.data.db)) {
          throw new Error('备份中缺少词库数据');
      }

      if (!Array.isArray(payload.data.folders)) {
          throw new Error('备份中缺少文件夹数据');
      }

      let invalidFolders = 0;
      const cleanFolders = [];
      payload.data.folders.forEach(folder => {
          if (isValidFolderName(folder)) {
              const normalized = normalizeFolderName(folder);
              if (!cleanFolders.includes(normalized)) {
                  cleanFolders.push(normalized);
              }
          } else {
              invalidFolders++;
          }
      });
      payload.data.folders = cleanFolders;

      if (payload.data.folderLangs && typeof payload.data.folderLangs === 'object' && !Array.isArray(payload.data.folderLangs)) {
          const cleanFolderLangs = {};
          Object.keys(payload.data.folderLangs).forEach(key => {
              if (isValidFolderName(key)) {
                  cleanFolderLangs[normalizeFolderName(key)] =
                      payload.data.folderLangs[key] === 'en' ? 'en' : 'ja';
              } else {
                  invalidFolders++;
              }
          });
          payload.data.folderLangs = cleanFolderLangs;
      }

      const invalidWord = payload.data.db.find(word => {
          return (
              !word ||
              typeof word !== 'object' ||
              typeof word.word !== 'string'
          );
      });

      if (invalidWord) {
          throw new Error('备份中的词汇数据不完整');
      }

      payload.data.db.forEach(word => {
          if (word.folder !== undefined && word.folder !== null && String(word.folder).trim() !== '' && !isValidFolderName(word.folder)) {
              word.folder = '默认词库';
              invalidFolders++;
          }
      });

      if (payload.data.userWords !== null && payload.data.userWords !== undefined) {
          if (!Array.isArray(payload.data.userWords)) {
              throw new Error('备份中的自定义词汇格式不正确');
          }
          const invalidUserWord = payload.data.userWords.find(word => {
              return (
                  !word ||
                  typeof word !== 'object' ||
                  typeof word.word !== 'string'
              );
          });
          if (invalidUserWord) {
              throw new Error('备份中的自定义词汇数据不完整或包含非法词库名');
          }
          payload.data.userWords.forEach(word => {
              if (word.folder !== undefined && word.folder !== null && String(word.folder).trim() !== '' && !isValidFolderName(word.folder)) {
                  word.folder = '默认词库';
                  invalidFolders++;
              }
          });
      }

      if (
          payload.data.wordOverrides !== null &&
          payload.data.wordOverrides !== undefined &&
          (typeof payload.data.wordOverrides !== 'object' || Array.isArray(payload.data.wordOverrides))
      ) {
          throw new Error('备份中的词条覆盖记录格式不正确');
      }

      if (payload.data.wordOverrides && typeof payload.data.wordOverrides === 'object') {
          const cleanOverrides = {};
          for (const wordId of Object.keys(payload.data.wordOverrides)) {
              if (RESERVED_FOLDER_NAMES.has(wordId.toLowerCase())) {
                  continue;
              }
              const ov = payload.data.wordOverrides[wordId];
              if (ov && typeof ov === 'object' && !Array.isArray(ov)) {
                  if (ov.folder !== undefined && ov.folder !== null && String(ov.folder).trim() !== '' && !isValidFolderName(ov.folder)) {
                      ov.folder = '默认词库';
                      invalidFolders++;
                  }
                  cleanOverrides[wordId] = ov;
              }
          }
          payload.data.wordOverrides = cleanOverrides;
      }

      let droppedRecycleItems = 0;
      if (payload.data.recycleBin !== undefined) {
          const sanitizedTrash = sanitizeRecycleBinList(payload.data.recycleBin);
          payload.data.recycleBin = sanitizedTrash.items;
          droppedRecycleItems = sanitizedTrash.dropped;
      }

      const prevReport = payload._importSanitizeReport || {
          invalidFolders: 0,
          droppedRecycleItems: 0
      };
      payload._importSanitizeReport = {
          invalidFolders: prevReport.invalidFolders + invalidFolders,
          droppedRecycleItems: prevReport.droppedRecycleItems + droppedRecycleItems
      };

      return true;
  },

  renderBackupSummary(payload) {
      const data = payload.data;

      let dateText = '未知时间';

      if (payload.exportDate) {
          const parsedDate =
              new Date(payload.exportDate);

          if (!Number.isNaN(parsedDate.getTime())) {
              dateText =
                  parsedDate.toLocaleString('zh-CN');
          }
      }

      const wordCount =
          Array.isArray(data.db)
              ? data.db.length
              : 0;

      const folderCount =
          Array.isArray(data.folders)
              ? data.folders.length
              : 0;

      const recordCount =
          Array.isArray(data.records)
              ? data.records.length
              : 0;

      const preferenceCount =
          payload.preferences &&
          typeof payload.preferences === 'object'
              ? Object.keys(
                    payload.preferences
                ).length
              : 0;

      return `
          <div style="
              margin-top: 12px;
              padding: 16px;
              border-radius: 18px;
              background: var(--surface);
              border: 1px solid var(--outline);
              text-align: left;
              line-height: 1.8;
          ">
              <div>
                  <strong>备份时间：</strong>
                  ${escapeHTML(dateText)}
              </div>

              <div>
                  <strong>词汇：</strong>
                  ${wordCount} 条
              </div>

              <div>
                  <strong>词库：</strong>
                  ${folderCount} 个
              </div>

              <div>
                  <strong>学习记录：</strong>
                  ${recordCount} 条
              </div>

              <div>
                  <strong>偏好设置：</strong>
                  ${
                      preferenceCount > 0
                          ? `${preferenceCount} 项`
                          : '未包含'
                  }
              </div>
          </div>
      `;
  },

  async storePreImportRestorePoint(kind = 'pre-import-restore') {
      const restorePoint =
          this.buildBackupPayload(kind);

      await Model.writeStorageValue(
          PRE_IMPORT_RESTORE_KEY,
          restorePoint
      );

      await this.updateRestorePointUI();

      return restorePoint;
  },

  async removePreImportRestorePoint() {
      // Persist the cleared state through the same fallback path so an older
      // restore point cannot reappear when IndexedDB becomes available again.
      await Model.writeStorageValue(PRE_IMPORT_RESTORE_KEY, null);

      await this.updateRestorePointUI();
  },

  async updateRestorePointUI() {
      const button =
          View.getEl('btn-undo-import');

      const note =
          View.getEl('backup-restore-note');

      if (!button && !note) {
          return;
      }

      let restorePoint = null;

      try {
          restorePoint =
              await Model.readStorageValue(
                  PRE_IMPORT_RESTORE_KEY
              );
      } catch (error) {
          console.warn(
              '[Backup] 读取导入恢复点失败',
              error
          );
      }

      const hasRestorePoint =
          Boolean(
              restorePoint &&
              restorePoint.data &&
              Array.isArray(
                  restorePoint.data.db
              )
          );

      if (button) {
          button.style.display =
              hasRestorePoint
                  ? 'flex'
                  : 'none';
      }

      if (note) {
          note.style.display =
              hasRestorePoint
                  ? 'block'
                  : 'none';
      }
  },

  async applyBackupPayload(payload) {
      this.validateBackupPayload(payload);

      const data = payload.data;

      const restoredDB =
          JSON.parse(
              JSON.stringify(data.db)
          );

      const restoredFolders =
          JSON.parse(
              JSON.stringify(data.folders)
          ).filter(folder => isValidFolderName(folder));

      const rawRestoredFolderLangs =
          data.folderLangs &&
          typeof data.folderLangs === 'object'
              ? JSON.parse(
                    JSON.stringify(
                        data.folderLangs
                    )
                )
              : {};
      const restoredFolderLangs = {};
      Object.keys(rawRestoredFolderLangs).forEach(key => {
          if (isValidFolderName(key)) {
              restoredFolderLangs[normalizeFolderName(key)] =
                  rawRestoredFolderLangs[key] === 'en' ? 'en' : 'ja';
          }
      });

      if (restoredFolders.length === 0) {
          restoredFolders.push('默认词库');
      }

      /*
       * 补齐词库语言。
       */
      for (const folder of restoredFolders) {
          if (!Object.hasOwn(restoredFolderLangs, folder)) {
              const containsEnglish =
                  restoredDB.some(word => {
                      return (
                          word.folder === folder &&
                          word.lang === 'en'
                      );
                  });

              restoredFolderLangs[folder] =
                  containsEnglish
                      ? 'en'
                      : 'ja';
          }
      }

      /*
       * 补齐旧备份中没有语言信息的词汇。
       */
      for (const word of restoredDB) {
          if (!word.lang) {
              word.lang =
                  restoredFolderLangs[
                      word.folder
                  ] || 'ja';
          }
      }

      await Model.ensureAllBuiltInLanguages();

      if (
          Array.isArray(data.userWords) &&
          data.wordOverrides &&
          typeof data.wordOverrides === 'object' &&
          !Array.isArray(data.wordOverrides)
      ) {
          Model.userWords = cloneDataValue(data.userWords);
          Model.wordOverrides = cloneDataValue(data.wordOverrides);
          Model.rebuildCombinedDB();
      } else {
          Model.migrateLegacyWordStorage(restoredDB, {
              markMissingBuiltInsAsDeleted: false
          });
      }

      Model.folders = restoredFolders;
      Model.folderLangs = restoredFolderLangs;

      Model.stars =
          Array.isArray(data.stars)
              ? JSON.parse(
                    JSON.stringify(data.stars)
                )
              : [];

      Model.records =
          Array.isArray(data.records)
              ? JSON.parse(
                    JSON.stringify(
                        data.records
                    )
                )
              : [];

      Model.mtGroupClears =
          data.mtGroupClears &&
          typeof data.mtGroupClears ===
              'object'
              ? JSON.parse(
                    JSON.stringify(
                        data.mtGroupClears
                    )
                )
              : {};

      Model.mtWordClears =
          data.mtWordClears &&
          typeof data.mtWordClears ===
              'object'
              ? JSON.parse(
                    JSON.stringify(
                        data.mtWordClears
                    )
                )
              : {};

      Model.fsrsCards = data.fsrsCards && typeof data.fsrsCards === 'object' && !Array.isArray(data.fsrsCards)
          ? JSON.parse(JSON.stringify(data.fsrsCards))
          : {};
      Model.fsrsReviewLogs = Array.isArray(data.fsrsReviewLogs)
          ? JSON.parse(JSON.stringify(data.fsrsReviewLogs)).slice(-500)
          : [];

      if (data.rootFamilyNotes && typeof data.rootFamilyNotes === 'object' && !Array.isArray(data.rootFamilyNotes)) {
          localStorage.setItem('rootFamilyNotes_v1', JSON.stringify(data.rootFamilyNotes));
      }

      this.applyBackupPreferences(
          payload.preferences
      );

      await Model.runDataMigrations();
      await Model.saveAllUserData();
  },

  async exportBackup() {
      await Model.ensureAllBuiltInLanguages();
      const payload =
          this.buildBackupPayload('manual');

      const dateStamp =
          new Date()
              .toISOString()
              .slice(0, 19)
              .replace(/[T:]/g, '-');

      const fileName =
          `钟日完整备份_${dateStamp}.json`;

      const blob = new Blob(
          [
              JSON.stringify(
                  payload,
                  null,
                  2
              )
          ],
          {
              type:
                  'application/json;charset=utf-8'
          }
      );

      Hardware.playSound('success');
      Hardware.vibrate(50);

      try {
          if (
              navigator.share &&
              navigator.canShare
          ) {
              const file = new File(
                  [blob],
                  fileName,
                  {
                      type:
                          'application/json'
                  }
              );

              if (
                  navigator.canShare({
                      files: [file]
                  })
              ) {
                  await navigator.share({
                      files: [file],
                      title: '钟日数据备份',
                      text:
                          '钟日完整学习数据备份'
                  });

                  showToast('备份文件已生成');
                  return;
              }
          }
      } catch (error) {
          if (error?.name === 'AbortError') {
              showToast('已取消导出');
              return;
          }

          console.warn(
              '[Backup] 系统分享失败，改用下载',
              error
          );
      }

      this.fallbackDownload(
          blob,
          fileName
      );
  },

  fallbackDownload(blob, fileName) {
      const url =
          URL.createObjectURL(blob);

      const anchor =
          document.createElement('a');

      anchor.style.display = 'none';
      anchor.href = url;
      anchor.download = fileName;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(() => {
          URL.revokeObjectURL(url);
      }, 1000);

      showToast('备份文件已生成');
  },

  async importBackup(file) {
      if (!file) {
          return;
      }

      if (file.size > 25 * 1024 * 1024) {
          Hardware.playSound('error');
          Hardware.vibrate(50);
          showToast('备份文件过大');
          return;
      }

      try {
          const fileText =
              await file.text();

          const rawData =
              JSON.parse(fileText);

          const payload =
              this.normalizeBackupPayload(
                  rawData
              );

          this.validateBackupPayload(
              payload
          );

          const summary =
              this.renderBackupSummary(
                  payload
              );

          showConfirm(
              '确认导入这份备份？',
              `
                  ${summary}

                  <div style="
                      margin-top: 14px;
                      color: var(--accent-red);
                      font-size: 0.86rem;
                      line-height: 1.65;
                  ">
                      当前词库和学习进度将被替换。
                      导入前会自动保存恢复点，
                      可以通过“撤销上次导入”恢复。
                  </div>
              `,
              async () => {
                  showToast('正在恢复数据…');

                  let restorePoint = null;

                  try {
                      restorePoint =
                          await this
                              .storePreImportRestorePoint();

                      await this.applyBackupPayload(
                          payload
                      );

                      Hardware.playSound(
                          'success'
                      );

                      Hardware.vibrate(100);

                      showToast('数据恢复成功');

                      window.setTimeout(() => {
                          location.reload();
                      }, 900);
                  } catch (error) {
                      console.error(
                          '[Backup] 导入失败',
                          error
                      );

                      if (restorePoint) {
                          try {
                              await this
                                  .applyBackupPayload(
                                      restorePoint
                                  );

                              showToast(
                                  '导入失败，已恢复原数据'
                              );
                          } catch (
                              restoreError
                          ) {
                              console.error(
                                  '[Backup] 自动恢复失败',
                                  restoreError
                              );

                              showToast(
                                  '导入和自动恢复均失败'
                              );
                          }
                      } else {
                          showToast(
                              '导入失败，未修改数据'
                          );
                      }

                      Hardware.playSound(
                          'error'
                      );

                      Hardware.vibrate(50);
                  }
              }
          );
      } catch (error) {
          console.error(
              '[Backup] 读取备份失败',
              error
          );

          Hardware.playSound('error');
          Hardware.vibrate(50);

          showToast(
              error?.message ||
              '无法读取备份文件'
          );
      }
  },

  async restorePreImportBackup() {
      let restorePoint = null;

      try {
          restorePoint =
              await Model.readStorageValue(
                  PRE_IMPORT_RESTORE_KEY
              );
      } catch (error) {
          console.error(
              '[Backup] 读取恢复点失败',
              error
          );
      }

      if (
          !restorePoint ||
          !restorePoint.data ||
          !Array.isArray(
              restorePoint.data.db
          )
      ) {
          showToast('没有可用的恢复点');
          await this.updateRestorePointUI();
          return;
      }

      const summary =
          this.renderBackupSummary(
              restorePoint
          );

      showConfirm(
          '撤销上次数据操作？',
          `
              ${summary}

              <div style="
                  margin-top: 14px;
                  color: var(--accent-red);
                  font-size: 0.86rem;
                  line-height: 1.65;
              ">
                  将恢复到上次导入或重置之前的状态。
              </div>
          `,
          async () => {
              /*
               * 先在内存中保存当前状态。
               * 如果撤销过程失败，仍能恢复回来。
               */
              const currentSafetyCopy =
                  this.buildBackupPayload(
                      'before-undo-data-operation'
                  );

              try {
                  showToast(
                      '正在恢复数据操作前的状态…'
                  );

                  await this.applyBackupPayload(
                      restorePoint
                  );

                  await this
                      .removePreImportRestorePoint();

                  Hardware.playSound(
                      'success'
                  );

                  Hardware.vibrate(100);

                  showToast(
                      '已撤销上次数据操作'
                  );

                  window.setTimeout(() => {
                      location.reload();
                  }, 900);
              } catch (error) {
                  console.error(
                      '[Backup] 撤销数据操作失败',
                      error
                  );

                  try {
                      await this.applyBackupPayload(
                          currentSafetyCopy
                      );

                      showToast(
                          '撤销失败，已保留当前数据'
                      );
                  } catch (
                      restoreError
                  ) {
                      console.error(
                          '[Backup] 保留当前数据失败',
                          restoreError
                      );

                      showToast(
                          '数据恢复出现严重错误'
                      );
                  }

                  Hardware.playSound('error');
                  Hardware.vibrate(50);
              }
          }
      );
  },

    getStudyGroup() {
    const currentLang = Model.state.currentLangMode;

    const defFolder =
        Model.folders.find(folder => {
            return (Model.folderLangs[folder] || 'ja') === currentLang;
        }) || '默认词库';

    const defCat =
        defFolder === '默认词库'
            ? 'default'
            : defFolder;

    const rawGroupKey =
        Model.state.currentGroupKey ||
        localStorage.getItem('lastCustomGroupVal') ||
        `group|${defCat}|0`;

    const parsed = Model.parseStudyScopeKey(rawGroupKey, {
        mode: 'group',
        lang: currentLang
    });
    const groupWords = Model.getScopedWords(
        currentLang,
        parsed.source,
        parsed.status
    );

    let activeGroupIndex = parsed.groupIndex;
    let groupRange = ROTE_CORE.getGroupRange(
        activeGroupIndex,
        groupWords.length
    );
    if (groupWords.length > 0 && !groupRange.hasWords && currentLang === 'en' && Model.getSelectedWordSets('en').length > 0) {
        activeGroupIndex = 0;
        groupRange = ROTE_CORE.getGroupRange(0, groupWords.length);
    }
    const groupKey = Model.buildStudyGroupKey(
        parsed.source,
        parsed.status,
        activeGroupIndex
    );
    const sourceWords = groupWords.slice(
        groupRange.start,
        groupRange.end
    );

    const categoryLabel = Model.formatScopeLabel(
        parsed.source,
        parsed.status,
        currentLang
    );

    const groupLabel = groupRange.hasWords
        ? `${categoryLabel}（第 ${groupRange.labelStart}–${groupRange.labelEnd} 词）`
        : categoryLabel;

    return { currentLang, groupKey, groupLabel, sourceWords };
    },

    beginStudySession({ mode, label = '', totalWords = 0, groupKey = '' } = {}) {
        Model.state.sessionMetrics = {
            mode,
            label,
            groupKey,
            startedAt: Date.now(),
            totalWords,
            attempts: 0,
            correctCount: 0,
            weakWordIndices: new Set()
        };
    },

    trackSessionOutcome(wordOrIdx, isCorrect) {
        const m = Model.state.sessionMetrics;
        if (!m) return;
        m.attempts++;
        if (isCorrect) {
            m.correctCount++;
        } else {
            const idx = typeof wordOrIdx === 'number'
                ? wordOrIdx
                : Model.db.indexOf(wordOrIdx);
            if (idx >= 0) m.weakWordIndices.add(idx);
        }
    },

    getNextGroupInfo(groupKey, launchMode = 'pendulum') {
        if (!groupKey || typeof groupKey !== 'string' || !groupKey.startsWith('group|')) return null;
        const currentLang = Model.state.currentLangMode;
        const parsed = Model.parseStudyScopeKey(groupKey, {
            mode: 'group',
            lang: currentLang
        });
        const groupWords = Model.getScopedWords(currentLang, parsed.source, parsed.status);
        const nextIndex = parsed.groupIndex + 1;
        const nextRange = ROTE_CORE.getGroupRange(nextIndex, groupWords.length);
        if (!nextRange.hasWords) return null;

        const categoryLabel = Model.formatScopeLabel(parsed.source, parsed.status, currentLang);
        return {
            groupKey: Model.buildStudyGroupKey(parsed.source, parsed.status, nextIndex),
            groupLabel: `${categoryLabel}（第 ${nextRange.labelStart}–${nextRange.labelEnd} 词）`,
            launchMode
        };
    },

    startWeakWordsPractice(indices) {
        const valid = [...new Set(indices)].filter(i => Number.isInteger(i) && Model.db[i]);
        if (!valid.length) {
            showToast('本轮没有需要强化的薄弱词');
            return;
        }
        Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
        Model.state.isAnimating = false;
        Model.state.mode = 'dual-track';
        Model.state.isWrongBookPractice = true;
        Model.state.currentIndex = 0;
        Model.state.dtWordAppearanceMap = {};
        Model.state.currentWordFailed = false;
        Model.state.comboCount = 0;
        Model.state.maxProgressSeen = 0;
        Model.state.uniqueWordCount = valid.length;
        Model.state.studyQueue = [];
        valid.forEach(idx => {
            Model.state.dtWordAppearanceMap[idx] = 2;
            Model.state.studyQueue.push(idx, idx);
        });
        Model.state.studyQueue.sort(() => Math.random() - 0.5);
        Model.state.initialQueueLength = Model.state.studyQueue.length;
        this.beginStudySession({
            mode: 'dual-track',
            label: '本轮薄弱词专项',
            totalWords: valid.length,
            groupKey: ''
        });
        View.updateComboBadge();
        View.showPage('study-area');
        const matrix = View.getEl('pixel-matrix');
        if (matrix) matrix.innerHTML = '';
        View.renderStudyCard('none');
        Hardware.vibrate(40);
    },

    showStudySummary({ mode = '', title = '本轮学习完成', subtitle = '', totalWords = 0, groupKey = '', allowNextGroup = false } = {}) {
        const overlay = View.getEl('study-summary-overlay');
        if (!overlay) return;
        const m = Model.state.sessionMetrics || { startedAt: Date.now(), attempts: 0, correctCount: 0, weakWordIndices: new Set() };
        const elapsedSec = Math.max(1, Math.round((Date.now() - (m.startedAt || Date.now())) / 1000));
        const durationText = elapsedSec >= 60
            ? `${Math.floor(elapsedSec / 60)}分${String(elapsedSec % 60).padStart(2, '0')}秒`
            : `${elapsedSec} 秒`;
        const count = totalWords || m.totalWords || 0;
        const accuracyText = m.attempts > 0
            ? `${Math.round((m.correctCount / m.attempts) * 100)}%`
            : '已通关';
        const accuracyLabel = m.attempts > 0 ? '本轮正确率' : '本轮状态';
        const weakIndices = [...(m.weakWordIndices || [])].filter(i => Model.db[i]);

        const titleEl = View.getEl('study-summary-title');
        const subtitleEl = View.getEl('study-summary-subtitle');
        const metricsEl = View.getEl('study-summary-metrics');
        const weakWrap = View.getEl('study-summary-weak-wrap');
        const weakList = View.getEl('study-summary-weak-list');
        const weakBtn = View.getEl('btn-summary-practice-weak');
        const nextBtn = View.getEl('btn-summary-next-group');

        if (titleEl) titleEl.textContent = title;
        if (subtitleEl) subtitleEl.textContent = subtitle || m.label || '已记录今日学习进度';
        if (metricsEl) {
            metricsEl.innerHTML = `
                <div class="study-summary-metric">
                    <span class="study-summary-metric-val">${count}</span>
                    <span class="study-summary-metric-label">本轮词汇</span>
                </div>
                <div class="study-summary-metric">
                    <span class="study-summary-metric-val">${accuracyText}</span>
                    <span class="study-summary-metric-label">${accuracyLabel}</span>
                </div>
                <div class="study-summary-metric">
                    <span class="study-summary-metric-val">${durationText}</span>
                    <span class="study-summary-metric-label">学习用时</span>
                </div>
            `;
        }

        if (weakWrap && weakList) {
            if (weakIndices.length > 0) {
                weakWrap.hidden = false;
                weakList.innerHTML = weakIndices.slice(0, 12).map(idx => {
                    const w = Model.db[idx];
                    const sub = w.lang === 'en' ? (w.phonetic || '') : (w.kana || '');
                    return `<button type="button" class="study-summary-weak-chip" data-summary-word-idx="${idx}" title="点击听发音"><strong>${escapeHTML(w.word || '')}</strong>${sub ? `<span>${escapeHTML(sub)}</span>` : ''}</button>`;
                }).join('');
            } else {
                weakWrap.hidden = true;
                weakList.innerHTML = '';
            }
        }

        const nextGroup = allowNextGroup ? this.getNextGroupInfo(groupKey || m.groupKey, mode || m.mode) : null;
        this._lastSummaryAction = { weakIndices, nextGroup };

        if (weakBtn) {
            weakBtn.hidden = weakIndices.length === 0;
            const span = weakBtn.querySelector('span:last-child');
            if (span) span.textContent = `只练薄弱词（${weakIndices.length}）`;
        }
        if (nextBtn) {
            nextBtn.hidden = !nextGroup;
            nextBtn.classList.toggle('ui-primary-action', weakIndices.length === 0);
            nextBtn.classList.toggle('btn-outline', weakIndices.length > 0);
        }

        window.toggleModal('study-summary-overlay', true);
    },

    startPendulum(launchMode = 'pendulum') {
    const { currentLang, groupKey, groupLabel, sourceWords } = this.getStudyGroup();
    if (!sourceWords.length) {
        return showToast('所选范围内暂无词汇哦');
    }

    Model.state.currentGroupKey = groupKey;
    Model.state.currentGroupLabel = groupLabel;

    const groupText = View.getEl('custom-group-text');
    if (groupText) {
        groupText.innerText = groupLabel;
    }

    localStorage.setItem('lastCustomGroupVal', groupKey);
    localStorage.setItem('lastCustomGroupTxt', groupLabel);
    Hardware.playSound('click'); 
    Model.state.mode = launchMode; Model.state.currentIndex = 0; Model.state.dtWordAppearanceMap = {}; Model.state.mtStep = 1; Model.state.currentWordFailed = false; Model.state.comboCount = 0; Model.state.maxProgressSeen = 0; Model.state.uniqueWordCount = sourceWords.length;
    this.beginStudySession({ mode: launchMode, label: groupLabel, totalWords: sourceWords.length, groupKey });
    if (launchMode === 'memory-test') {
        Model.state.mtRound = 1;
        Model.state.mtBaseQueue = sourceWords.map(x => x.i);
        Model.state.studyQueue = [...Model.state.mtBaseQueue]
            .sort(() => Math.random() - 0.5);
        Model.state.totalTestWords = Model.state.studyQueue.length;
    } else {
        Model.state.studyQueue = ROTE_CORE.buildInterleavedQueue(
            sourceWords.map(item => item.i)
        );
    }
    Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
    Model.state.isAnimating = false;
    Model.state.isWrongBookPractice = false;
    Model.state.initialQueueLength = (launchMode === 'memory-test') ? Model.state.mtBaseQueue.length : Model.state.studyQueue.length;
    View.updateComboBadge();
    const modeSelect = View.getEl('next-display-mode');
    const isRoteLaunch = launchMode === 'rote-learning';
    let savedMode = isRoteLaunch
        ? (localStorage.getItem('roteDisplayMode') || localStorage.getItem('displayMode') || 'word')
        : (localStorage.getItem('displayMode') || 'all');

    if (modeSelect) {
        if (isRoteLaunch) {
            modeSelect.options[0].text = '全显预览';
            modeSelect.options[0].style.display = 'none';
            modeSelect.options[1].text = currentLang === 'en'
                ? '拼写强化'
                : '汉字强化';
            modeSelect.options[2].text = currentLang === 'en'
                ? '听力强化'
                : '假名强化';
            modeSelect.options[3].text = '释义强化';
            savedMode = ROTE_CORE.normalizeMode(currentLang, savedMode);
            localStorage.setItem('roteDisplayMode', savedMode);
        } else {
            modeSelect.options[0].text = '全显';
            modeSelect.options[0].style.display = '';
            modeSelect.options[1].text = currentLang === 'en' ? '英文' : '汉字';
            modeSelect.options[2].text = currentLang === 'en' ? '音标' : '假名';
            modeSelect.options[3].text = '释义';
        }

        modeSelect.value = savedMode;
        modeSelect.dispatchEvent(new Event('facade-update'));
    }
    View.showPage('study-area'); let c = View.getEl('pixel-matrix'); c.innerHTML=''; View.renderStudyCard('none'); Hardware.haptic('confirm');
  },

  buildFilterTestQueue(rawQueue) {
      const savedMode =
          localStorage.getItem('wordOrderMode');

      const orderMode =
          ['weak-first', 'new-first', 'original']
              .includes(savedMode)
              ? savedMode
              : 'weak-first';

      const queue = [...rawQueue];

      if (orderMode === 'original') {
          return queue;
      }

      const newWords = [];
      const weakWords = [];
      const clearedWords = [];

      queue.forEach(idx => {
          const word = Model.db[idx];

          if (!word) {
              return;
          }

          const status =
              Model.getClearState(word);

          if (
              !status ||
              typeof status !== 'object'
          ) {
              newWords.push(idx);
              return;
          }

          const masteredCount = [
              status.kanji,
              status.kana,
              status.meaning
          ].filter(Boolean).length;

          if (status.needsReview === true) {
              weakWords.push(idx);
          } else if (masteredCount === 0) {
              newWords.push(idx);
          } else if (masteredCount === 3) {
              clearedWords.push(idx);
          } else {
              weakWords.push(idx);
          }
      });

      const shuffle = list => {
          return [...list].sort(
              () => Math.random() - 0.5
          );
      };

      if (orderMode === 'new-first') {
          return [
              ...shuffle(newWords),
              ...shuffle(weakWords),
              ...shuffle(clearedWords)
          ];
      }

      return [
          ...shuffle(weakWords),
          ...shuffle(newWords),
          ...shuffle(clearedWords)
      ];
  },

  getFilterTestWords() {
      const rawVal = View.getEl('test-range-select')?.value;
      if (!rawVal) return [];
      const currentLang = Model.state.currentLangMode;
      const parsed = Model.parseStudyScopeKey(rawVal, {
          mode: 'filter',
          lang: currentLang
      });
      const displayMode = View.getEl('test-display-select')?.value || 'kana';
      const isSkipEnabled = localStorage.getItem('skipMastered') === 'true';

      return Model.getScopedWords(currentLang, parsed.source, parsed.status).filter(item => {
          if (isSkipEnabled) {
              let st = Model.getClearState(item.w);
              if (typeof st === 'number') st = { kanji: false, kana: false, meaning: false };

              if (displayMode === 'word' && st.kanji) return false;
              if ((displayMode === 'kana' || displayMode === 'audio') && st.kana) return false;
              if (displayMode === 'meaning' && st.meaning) return false;
          }
          return true;
      });
  },

  startFilterTest() {
      const sourceWords = this.getFilterTestWords();
      if (sourceWords.length === 0) {
          if (Model.state.currentLangMode === 'en' && Model.getSelectedWordSets('en').length > 0) {
              const rawVal = View.getEl('test-range-select')?.value;
              const parsed = Model.parseStudyScopeKey(rawVal, { mode: 'filter', lang: 'en' });
              if (Model.getScopedWords('en', parsed.source, parsed.status).length === 0) {
                  return showToast('所选词表在当前范围里没有词');
              }
          }
          return showConfirm('此维度已圆满', '当前范围内该模式对应的「维度杠」已全部点亮。是否前往设置关闭「智能跳过」？', () => {
              Nav.switchTab('tab-settings', 'settings|应用设置', document.querySelector('[data-target="tab-settings"]'));
          });
      }
      Hardware.playSound('click'); 
      Model.state.studySessionId = (Model.state.studySessionId || 0) + 1; Model.state.isAnimating = false; Model.state.isWrongBookPractice = false; Model.state.mode = 'filter-test'; Model.state.currentIndex = 0; Model.state.ftState = 'A'; Model.state.ftHint = null; Model.state.ftShowKanaHint = false; Model.state.maxProgressSeen = 0;
      
      const rawQueue =
          sourceWords.map(x => x.i);

      Model.state.studyQueue =
          this.buildFilterTestQueue(rawQueue);
      this.beginStudySession({
          mode: 'filter-test',
          label: '靶向检验',
          totalWords: Model.state.studyQueue.length,
          groupKey: ''
      });
      
      View.updateComboBadge(); View.showPage('study-area'); let c = View.getEl('pixel-matrix'); c.innerHTML=''; View.renderStudyCard('none'); Hardware.haptic('confirm');
  },

    startFsrsReview() {
        const items = Model.getDueFsrsCards(new Date(), Model.getCurrentLang());
        if (!items.length) {
            showToast('今天没有到期复习，继续保持节奏');
            return;
        }
        Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
        Model.state.isAnimating = false;
        Model.state.isWrongBookPractice = false;
        Model.state.mode = 'fsrs-review';
        Model.state.studyQueue = items.map(item => Model.db.indexOf(item.word));
        Model.state.fsrsReviewItems = items;
        Model.state.fsrsAnswerRevealed = false;
        Model.state.lastTypingSuggestedRating = null;
        Model.state.currentIndex = 0;
        Model.state.initialQueueLength = items.length;
        this.beginStudySession({
            mode: 'fsrs-review',
            label: '到期间隔复习',
            totalWords: items.length,
            groupKey: ''
        });
        View.getEl('capsule-pendulum')?.classList.add('hidden');
        View.getEl('capsule-filter-test')?.classList.add('hidden');
        View.getEl('capsule-filter-judge')?.classList.add('hidden');
        View.getEl('capsule-fsrs-review')?.classList.remove('hidden');
        View.getEl('keyboard-hint-bar')?.classList.remove('hidden');
        const fsrsMatrix = View.getEl('pixel-matrix');
        if (fsrsMatrix) fsrsMatrix.innerHTML = '';
        View.showPage('study-area');
        View.renderStudyCard('none');
        this.renderFsrsReviewControls();
        Hardware.haptic('confirm');
    },

    renderFsrsReviewControls() {
        const item = Model.state.fsrsReviewItems?.[Model.state.currentIndex];
        const container = View.getEl('fsrs-rating-buttons');
        if (!item || !container) return;
        const card = Model.fsrsCards[item.key] || null;
        let preview;
        try {
            preview = ZhongriFsrsScheduler.preview(card, new Date());
        } catch (error) {
            console.warn('[FSRS] 预览复习间隔失败，回退空卡预览', error);
            try {
                preview = ZhongriFsrsScheduler.preview(null, new Date());
            } catch (_fallbackError) {
                preview = {
                    again: { label: '稍后' },
                    hard: { label: '稍后' },
                    good: { label: '稍后' },
                    easy: { label: '稍后' }
                };
            }
        }
        const options = [
            ['again', '再来', '完全想不起，或回答错误'],
            ['hard', '困难', '想起来了，但很费劲、不稳定'],
            ['good', '认识', '正确想起，难度适中'],
            ['easy', '太简单', '一看到就想起，几乎没有难度']
        ];
        const labels = { kanji: '拼写', spelling: '拼写', reading: '读音', listening: '听力', meaning: '释义' };
        View.getEl('fsrs-review-dimension').innerText = `复习${labels[item.dimension] || item.dimension}`;
        View.getEl('fsrs-review-progress').innerText = `${Model.state.currentIndex + 1} / ${Model.state.fsrsReviewItems.length}`;
        const isRevealed = Model.state.fsrsAnswerRevealed === true;
        const revealButton = View.getEl('fsrs-reveal-answer');
        const tip = View.getEl('fsrs-review-tip');
        revealButton?.classList.toggle('hidden', isRevealed);
        container.classList.toggle('hidden', !isRevealed);
        container.setAttribute('aria-hidden', String(!isRevealed));
        if (tip) {
            tip.innerText = isRevealed
                ? '按实际回忆难度评分，系统会安排下次复习。'
                : '先在心里作答，再揭晓答案。';
        }
        const suggestedState = Model.state.lastTypingSuggestedRating;
        const currentWordId = Model.getWordId(item.word);
        const suggestedRating = (
            suggestedState &&
            typeof suggestedState === 'object' &&
            suggestedState.wordId === currentWordId &&
            typeof suggestedState.rating === 'string'
        )
            ? suggestedState.rating
            : '';
        if (isRevealed || !suggestedRating) {
            Model.state.lastTypingSuggestedRating = null;
        }
        container.innerHTML = options.map(([rating, title, optionTip], index) => `<button type="button" class="fsrs-rating-btn${rating === suggestedRating ? ' is-suggested' : ''}" data-rating="${rating}"><strong>${title}</strong><small>${optionTip}</small><em>${preview[rating].label} · ${index + 1}</em></button>`).join('');
        container.onclick = event => {
            const button = event.target.closest('.fsrs-rating-btn');
            if (button) this.applyFsrsRating(button.dataset.rating);
        };
    },

    revealFsrsAnswer() {
        if (
            Model.state.mode !== 'fsrs-review' ||
            Model.state.fsrsAnswerRevealed
        ) {
            return;
        }
        Model.state.fsrsAnswerRevealed = true;
        Hardware.playSound('click', { haptic: 'cardFlip' });
        View.renderStudyCard('none');
        this.renderFsrsReviewControls();
        View.getEl('fsrs-rating-buttons')
            ?.querySelector('.fsrs-rating-btn')
            ?.focus({ preventScroll: true });
    },

    applyFsrsRating(rating) {
        if (
            Model.state.mode !== 'fsrs-review' ||
            Model.state.isAnimating ||
            !Model.state.fsrsAnswerRevealed
        ) return;
        const item = Model.state.fsrsReviewItems?.[Model.state.currentIndex];
        if (!item) return;
        Model.state.isAnimating = true;
        const sessionId = Model.state.studySessionId || 0;
        try {
            Model.recordFsrsReview({ word: item.word, dimension: item.dimension, rating, source: 'fsrs-review' });
        } catch (error) {
            console.error('[FSRS] 记录复习评分失败', error);
            Model.state.isAnimating = false;
            if (typeof showToast === 'function') {
                showToast('复习记录更新失败，请重试');
            }
            return;
        }
        this.trackSessionOutcome(item.word, rating !== 'again');
        const fsrsHapticMap = { again: 'error', hard: 'hint', good: 'correct', easy: 'easy' };
        Hardware.playSound(rating === 'again' ? 'error' : 'success', {
            haptic: fsrsHapticMap[rating] || 'correct'
        });
        window.setTimeout(() => {
            if ((Model.state.studySessionId || 0) !== sessionId || Model.state.mode !== 'fsrs-review') return;
            Model.state.isAnimating = false;
            Model.state.currentIndex++;
            if (Model.state.currentIndex >= Model.state.fsrsReviewItems.length) {
                const reviewedCount = Model.state.fsrsReviewItems.length;
                Hardware.playSound('success', { haptic: 'celebration' });
                View.getEl('btn-exit-study')?.click();
                this.showStudySummary({
                    mode: 'fsrs-review',
                    title: '今日复习完成',
                    subtitle: 'FSRS 记忆曲线已按本次回忆质量更新',
                    totalWords: reviewedCount
                });
            } else {
                Model.state.fsrsAnswerRevealed = false;
                View.renderStudyCard('next');
                this.renderFsrsReviewControls();
            }
        }, 220);
    },

    processFilterTestResult(isCorrect) {
      if (Model.state.isAnimating) return;
      Model.state.isAnimating = true;

      let w = Model.db[Model.state.studyQueue[Model.state.currentIndex]];
      const wordKey = Model.getWordId(w);
      const clearState = Model.ensureClearState(w);
      const isEnglish = w.lang === 'en';

      let mode = View.getEl('test-display-select').value || 'kana';

      if (isEnglish && mode === 'kana') {
          mode = 'word';
      }

      if (isCorrect) {
          if (mode === 'word') {
              clearState.kanji = true;
          } else if (mode === 'kana' || mode === 'audio') {
              clearState.kana = true;
          } else if (mode === 'meaning') {
              clearState.meaning = true;
          }

          if (
              clearState.kana &&
              clearState.meaning
          ) {
              clearState.kanji = true;
          }

          if (
              clearState.kanji &&
              clearState.meaning
          ) {
              clearState.kana = true;
          }

          if (
              clearState.kanji &&
              clearState.kana
          ) {
              clearState.meaning = true;
          }

          if (
              clearState.kanji &&
              clearState.kana &&
              clearState.meaning
          ) {
              clearState.needsReview =
                  false;
          }
      } else {
          clearState.needsReview =
              true;

          if (mode === 'word') {
              clearState.kanji = false;
          } else if (mode === 'kana' || mode === 'audio') {
              clearState.kana = false;
          } else if (mode === 'meaning') {
              clearState.meaning = false;
          }
      }

      Model.saveClears();
      View.playStudyFeedback(isCorrect ? 'correct' : 'wrong');

      const sessionId = Model.state.studySessionId || 0;
      window.setTimeout(() => {
          if ((Model.state.studySessionId || 0) !== sessionId || Model.state.mode !== 'filter-test') return;
          Model.state.currentIndex++;
          Model.state.ftState = 'A';
          Model.state.ftHint = null;
          Model.state.ftShowKanaHint = false;

          if (Model.state.currentIndex >= Model.state.studyQueue.length) {
              const testedCount = Model.state.studyQueue.length;
              Model.state.isAnimating = false;
              Hardware.playSound('success', { haptic: 'celebration' });
              View.getEl('btn-exit-study').click();
              this.showStudySummary({
                  mode: 'filter-test',
                  title: '靶向检验完成',
                  subtitle: '已同步更新三维掌握度与复习计划',
                  totalWords: testedCount
              });
          } else {
              View.renderStudyCard('next');
          }
      }, isCorrect ? 380 : 320);
  },

  handleSpellConfirm(inputEl, wObj, displayMode) {
      if (Model.state.isAnimating) return;

      const isEnglish = wObj.lang === 'en';
      const isRote = Model.state.mode === 'rote-learning';
      const isEnglishRote =
          isEnglish && isRote;

      let targetClean;
      let inputClean;

      let isSpellMatch = false;
      if (isEnglish) {
          targetClean = normalizeEnglishSpellText(wObj.word);
          inputClean = normalizeEnglishSpellText(EnglishInput.buffer);
          if (!inputClean) return;
          isSpellMatch = inputClean === targetClean;
      } else {
          const rawTarget = String(wObj.kana || wObj.word || '').replace(/[【】\[\]()（）\s]/g, '');
          inputClean = RomajiEngine.getFinalText().trim();
          if (!inputClean) return;
          const normInput = RomajiEngine.toHiragana(inputClean);
          const candidates = rawTarget
              .split(/[\/／・,，;；]/)
              .map(part => RomajiEngine.toHiragana(part.replace(/[\u4E00-\u9FFF々〆ヶ]/g, '')))
              .filter(Boolean);
          isSpellMatch = candidates.length > 0
              ? candidates.includes(normInput)
              : normInput === RomajiEngine.toHiragana(rawTarget);
      }

      const sessionId = Model.state.studySessionId || 0;

      if (isSpellMatch) {
          Model.state.isAnimating = true;
          Model.state.comboCount++;
          const isComboMilestone = Model.state.comboCount >= 3 && (Model.state.comboCount % 3 === 0 || Model.state.comboCount % 5 === 0);
          Hardware.playSound('success', { haptic: isComboMilestone ? 'combo' : 'correct' });
          View.playStudyFeedback('correct');
          View.updateComboBadge();

          if (isRote) {
              View.showRoteFullCard(wObj);
              if (isEnglish) EnglishInput.reset();
              else RomajiEngine.reset();

              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId || Model.state.mode !== 'rote-learning') return;
                  Model.state.mtStep = 2;
                  Model.state.isAnimating = false;
                  View.renderRoteLearningUI(wObj, displayMode);
              }, 700);
              return;
          }

          let wWord = View.getEl('w-word');
          let wKana = View.getEl('w-kana');
          let wMeaning = View.getEl('w-meaning');

          if (wWord) {
              wWord.innerText = wObj.word || '';
              wWord.style.display = 'block';
          }

          if (wKana) {
              wKana.innerText = isEnglish
                  ? (wObj.phonetic || '')
                  : (wObj.kana || '');
              wKana.style.display = 'block';
          }

          if (wMeaning) {
              wMeaning.innerText = wObj.meaning || '';
              wMeaning.style.display = 'block';
          }

          View.syncRootsDisplay();
          View.revealStudyAnswer();

          if (Model.state.mode === 'dual-track') {
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  this.dtAdvanceNext();
              }, 420);
          } else if (Model.state.mode === 'memory-test') {
              if (!isEnglish) {
                  View.getEl('w-kana').innerText = wObj.kana;
                  View.getEl('w-kana').style.display = 'block';
              }
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  this.mtAdvanceNext();
              }, 600);
          } else {
              if (
                  !isEnglish &&
                  (displayMode === 'word' || displayMode === 'meaning')
              ) {
                  View.getEl('w-kana').innerText = wObj.kana;
              }

              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  Model.state.mtStep = 2;
                  Model.state.isAnimating = false;
                  View.renderMemoryTestUI(wObj, displayMode);
              }, 500);
          }

          if (isEnglish) EnglishInput.reset();
          return;
      }

      Hardware.playSound('error', { haptic: 'error' });
      View.playStudyFeedback('wrong');

      inputEl.classList.remove('shake-anim');
      void inputEl.offsetWidth;
      inputEl.classList.add('shake-anim', 'error-state');

      Model.state.comboCount = Math.max(0, Model.state.comboCount - 3);
      View.updateComboBadge();
      Model.state.currentWordFailed = true;

      Model.state.spellFailCount =
          (Model.state.spellFailCount || 0) + 1;

      if (Model.state.spellFailCount >= 2) {
          let activeKbId = Model.state.mode === 'dual-track'
              ? 'dt-spell-keyboard'
              : 'mt-spell-keyboard';
          let hintWrap = View.getEl(activeKbId + '-hint-wrap');
          if (hintWrap) hintWrap.classList.add('show');
      }

      if (isEnglishRote && Model.state.spellFailCount >= 3) {
          Hardware.unlockSpeech();
          Hardware.speakWord(wObj);
      }
  },

  handleDtChoiceClick(btn, isCorrect) {
      if (Model.state.isAnimating) return;
      if (isCorrect) {
          Model.state.isAnimating = true;
          btn.classList.add('correct');
          Model.state.comboCount++;
          const isComboMilestone = Model.state.comboCount >= 3 && (Model.state.comboCount % 3 === 0 || Model.state.comboCount % 5 === 0);
          Hardware.playSound('success', { haptic: isComboMilestone ? 'combo' : 'correct' });
          View.playStudyFeedback('correct');
          View.updateComboBadge();
          
          let wMeaning = View.getEl('w-meaning');
          if(wMeaning) { wMeaning.style.display = 'block'; View.syncRootsDisplay(); }

          document.getElementById('w-example-box').querySelectorAll('.dt-ex-cn.hidden-translation').forEach(el => { 
    el.style.transform = 'rotateX(90deg)'; el.style.opacity = '0'; 
    setTimeout(() => { 
        el.innerText = el.dataset.text; 
        el.className = 'dt-ex-cn revealed-translation'; 
        el.style.transform = 'rotateX(-90deg)'; 
        void el.offsetWidth; 
        el.style.transform = 'rotateX(0)'; 
        el.style.opacity = '1'; 
    }, 150); 
});
          const sessionId = Model.state.studySessionId || 0;
          document.querySelectorAll('.dt-choice-btn').forEach(b => b.style.pointerEvents = 'none');
          setTimeout(() => {
              if ((Model.state.studySessionId || 0) !== sessionId) return;
              this.dtAdvanceNext();
          }, 600);
      } else { 
          Hardware.playSound('error');
          Hardware.vibrate(50);
          View.playStudyFeedback('wrong');

          btn.classList.remove('shake-anim', 'wrong');
          requestAnimationFrame(() => {
              void btn.offsetWidth; 
              btn.classList.add('shake-anim', 'wrong'); 
          });
          Model.state.comboCount = Math.max(0, Model.state.comboCount - 3); View.updateComboBadge(); 
      }
  },

  handleMtChoiceClick(btn, isCorrect, wObj, displayMode) {
      if (Model.state.isAnimating) return;

      if (!isCorrect) {
          Hardware.playSound('error');
          Hardware.vibrate(50);
          View.playStudyFeedback('wrong');

          btn.classList.remove('shake-anim', 'wrong');
          void btn.offsetWidth;
          btn.classList.add('shake-anim', 'wrong');

          Model.state.comboCount = Math.max(
              0,
              Model.state.comboCount - 3
          );
          View.updateComboBadge();
          Model.state.currentWordFailed = true;
          return;
      }

      Model.state.isAnimating = true;
      btn.classList.add('correct');
      Model.state.comboCount++;
      const isComboMilestone = Model.state.comboCount >= 3 && (Model.state.comboCount % 3 === 0 || Model.state.comboCount % 5 === 0);
      Hardware.playSound('success', { haptic: isComboMilestone ? 'combo' : 'correct' });
      View.playStudyFeedback('correct');
      View.updateComboBadge();

      const disableChoiceButtons = () => {
          document
              .querySelectorAll('#mt-choice-buttons .dt-choice-btn')
              .forEach(button => {
                  button.style.pointerEvents = 'none';
              });
      };

      const sessionId = Model.state.studySessionId || 0;

      if (Model.state.mode === 'memory-test') {
          let round = Model.state.mtRound;
          let step = Model.state.mtStep;
          const isEnglishMt = wObj?.lang === 'en';

          if (round === 1) {
              View.getEl('w-meaning').innerText = wObj.meaning;
              View.getEl('w-meaning').style.display = 'block';
              View.syncRootsDisplay();
              View.revealStudyElement(View.getEl('w-meaning'));
              disableChoiceButtons();
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  this.mtAdvanceNext();
              }, 800);
          } else if (round === 2 && step === 1) {
              View.getEl('w-word').innerText = wObj.word;
              View.getEl('w-word').style.display = 'block';
              View.syncRootsDisplay();
              View.revealStudyElement(View.getEl('w-word'));

              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  Model.state.mtStep = 2;
                  Model.state.isAnimating = false;
                  View.renderMemoryTestUI(wObj, displayMode);
              }, 600);
          } else if (round === 3 && step === 1) {
              View.getEl('w-meaning').innerText = wObj.meaning;
              View.getEl('w-meaning').style.display = 'block';
              View.syncRootsDisplay();
              View.revealStudyElement(View.getEl('w-meaning'));
              disableChoiceButtons();

              if (isEnglishMt) {
                  setTimeout(() => {
                      if ((Model.state.studySessionId || 0) !== sessionId) return;
                      this.mtAdvanceNext();
                  }, 700);
              } else {
                  setTimeout(() => {
                      if ((Model.state.studySessionId || 0) !== sessionId) return;
                      Model.state.mtStep = 2;
                      Model.state.isAnimating = false;
                      View.renderMemoryTestUI(wObj, displayMode);
                  }, 600);
              }
          } else if (round === 3 && step === 2) {
              View.getEl('w-word').innerText = wObj.word;
              View.getEl('w-word').style.display = 'block';
              View.syncRootsDisplay();
              View.revealStudyElement(View.getEl('w-word'));
              disableChoiceButtons();
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  this.mtAdvanceNext();
              }, 800);
          }
          return;
      }

      if (Model.state.mode === 'rote-learning') {
          disableChoiceButtons();
          View.showRoteFullCard(wObj);

          if (Model.state.mtStep === 1) {
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  Model.state.mtStep = 2;
                  Model.state.isAnimating = false;
                  View.renderRoteLearningUI(wObj, displayMode);
              }, 650);
          } else {
              setTimeout(() => {
                  if ((Model.state.studySessionId || 0) !== sessionId) return;
                  this.mtAdvanceNext();
              }, 850);
          }
      }
  },

  dtAdvanceNext() { Model.state.currentIndex++; if (Model.state.currentIndex >= Model.state.studyQueue.length) { this.finishPendulum(); } else { View.renderStudyCard('next'); } },
  mtAdvanceNext() { 
      if (Model.state.mode === 'memory-test') {
          if (Model.state.currentWordFailed) { let failedIdx = Model.state.studyQueue.shift(); Model.state.studyQueue.push(failedIdx); } else { Model.state.studyQueue.shift(); }
          Model.state.currentWordFailed = false; Model.state.mtStep = 1; Model.state.currentIndex = 0; 
          if (Model.state.studyQueue.length === 0) {
              // 日语 3 轮 / 英语 3 轮（听力杠替代读音杠）
              if (Model.state.mtRound < 3) { 
                  Model.state.mtRound++; 
                  Model.state.studyQueue = [...Model.state.mtBaseQueue].sort(() => Math.random() - 0.5); 
                  Hardware.playSound('success', { haptic: 'success' });
                  showToast(`第 ${Model.state.mtRound - 1} 轮清空！硬核进阶`); 
                  setTimeout(() => View.renderStudyCard('next'), 500); 
              } 
              else { 
    Model.state.mtBaseQueue.forEach(idx => {
        const word = Model.db[idx];
        const clearState = Model.ensureClearState(word);

        if (!clearState) {
            return;
        }

        clearState.kanji = true;
        clearState.kana = true;
        clearState.meaning = true;
    });
    Model.saveClears(); 
    this.finishPendulum(); 
}
          } else { View.renderStudyCard('next'); }
      } else { if (Model.state.currentWordFailed) { let failedIdx = Model.state.studyQueue[Model.state.currentIndex]; Model.state.studyQueue.push(failedIdx); Model.state.currentWordFailed = false; } Model.state.currentIndex++; Model.state.mtStep = 1; if (Model.state.currentIndex >= Model.state.studyQueue.length) this.finishPendulum(); else View.renderStudyCard('next'); }
  },

    finishPendulum() {
    Hardware.playSound('success', { haptic: 'celebration' });
    const finishedMode = Model.state.mode;
    const groupKey = Model.state.currentGroupKey;
    const groupLabel = Model.state.currentGroupLabel;

    if (Model.state.isWrongBookPractice) {
        const practicedCount = Model.state.uniqueWordCount || [...new Set(Model.state.studyQueue)].length;
        Model.state.isWrongBookPractice = false;
        View.getEl('btn-exit-study')?.click();
        this.showStudySummary({
            mode: finishedMode,
            title: '薄弱词强化完成',
            subtitle: '连续答对会逐步移出错题本',
            totalWords: practicedCount,
            allowNextGroup: false
        });
        return;
    }

    let t = new Date().toLocaleDateString('zh-CN');
    if (groupKey) {
        Model.incrementGroupClear(groupKey);
    }

    let uniqueIndices = finishedMode === 'memory-test' ? Model.state.mtBaseQueue : [...new Set(Model.state.studyQueue)];
    uniqueIndices.forEach(idx => {
        const word = Model.db[idx];
        const clearState = Model.ensureClearState(word);

        if (!clearState) {
            return;
        }

        clearState.kanji = true;
        clearState.kana = true;
        clearState.meaning = true;
        clearState.needsReview = false;
    });
    Model.saveClears();

    let exist = Model.records.findIndex(x => x.date === t && x.group === groupLabel && x.type === 'pendulum');
    if(exist === -1) { Model.records.unshift({date: t, group: groupLabel, type: 'pendulum'}); Model.saveRecords(); }
    View.getEl('btn-exit-study')?.click();
    this.showStudySummary({
        mode: finishedMode,
        title: '本组词汇已通关',
        subtitle: groupLabel || '已记录今日通关印章',
        totalWords: uniqueIndices.length,
        groupKey,
        allowNextGroup: Boolean(groupKey)
    });
  },


  toggleBatchMode(forceState) {
      Hardware.playSound('click');
      Hardware.vibrate(20);

      const nextState =
          typeof forceState === 'boolean'
              ? forceState
              : !Model.state.batchMode;

      if (nextState === Model.state.batchMode) {
          return;
      }

      Model.state.batchMode = nextState;
      Model.state.manageMode = false;
      Model.state.selectedSet.clear();

      View.updateWordbankUI();
      View.resetWordbankRenderer();
  },
  createFolder() { 
    Hardware.vibrate(20); 
    showPrompt("请输入新文件夹名称", "", (name) => { 
      const folderName = normalizeFolderName(name);
      if (!isValidFolderName(folderName)) {
          return showToast('文件夹名称不能包含 <、>、| 或控制字符，且最多 80 个字符');
      }
      if(Model.folders.includes(folderName)) return showToast("文件夹已存在");
      const lang = Model.state.currentLangMode; // 强绑定为当前所处语言
      Model.folders.push(folderName);
      Model.folderLangs[folderName] = lang;
      Model.saveFolders(); 
      Model.saveFolderLangs();
      View.updateWordbankUI(); 
    }); 
  },
  deleteFolder() {
      Hardware.vibrate(20);

      const folderFilter =
          View.getEl('wb-folder-filter');

      const filter = folderFilter.value;

      const builtInEnglishFolders =
          typeof DefaultEnglishWords !== 'undefined'
              ? [
                    ...new Set(
                        DefaultEnglishWords
                            .map(word => word.folder)
                            .filter(Boolean)
                    )
                ]
              : [];

      const builtInFolders = new Set([
          '默认词库',
          ...builtInEnglishFolders
      ]);

      if (
          filter === 'all' ||
          builtInFolders.has(filter) ||
          filter.startsWith('virtual_')
      ) {
          return showToast('内置分类不可删除');
      }

      const folderWords = Model.db.filter(word => {
          return word.folder === filter;
      });

      const folderLang =
          Model.folderLangs[filter] ||
          folderWords.find(word => word.lang)?.lang ||
          Model.state.currentLangMode ||
          'ja';

      const englishFallbackFolder =
          builtInEnglishFolders.find(folder => {
              return Model.folders.includes(folder);
          }) ||
          Model.folders.find(folder => {
              return (
                  folder !== filter &&
                  Model.folderLangs[folder] === 'en'
              );
          }) ||
          '英语词库';

      const mainFallbackFolder =
          folderLang === 'en'
              ? englishFallbackFolder
              : '默认词库';

      showConfirm(
          '删除文件夹',
          `确定要删除「${escapeHTML(filter)}」吗？里面的 ${folderWords.length} 个单词会自动移至同语言的默认词库「${escapeHTML(mainFallbackFolder)}」。`,
          () => {
              if (Model.state.batchMode) {
                  this.toggleBatchMode();
              }

              if (!Model.folders.includes('默认词库')) {
                  Model.folders.unshift('默认词库');
              }

              Model.folderLangs['默认词库'] = 'ja';

              const hasEnglishWord =
                  folderWords.some(word => {
                      return (
                          word.lang === 'en' ||
                          (
                              !word.lang &&
                              folderLang === 'en'
                          )
                      );
                  });

              if (hasEnglishWord) {
                  if (
                      !Model.folders.includes(
                          englishFallbackFolder
                      )
                  ) {
                      Model.folders.push(
                          englishFallbackFolder
                      );
                  }

                  Model.folderLangs[
                      englishFallbackFolder
                  ] = 'en';
              }

              Model.db.forEach(word => {
                  if (word.folder !== filter) {
                      return;
                  }

                  const wordLang =
                      word.lang || folderLang;

                  word.lang = wordLang;

                  word.folder =
                      wordLang === 'en'
                          ? englishFallbackFolder
                          : '默认词库';
              });

              Model.folders =
                  Model.folders.filter(folder => {
                      return folder !== filter;
                  });

              delete Model.folderLangs[filter];

              Model.saveFolders();
              Model.saveFolderLangs();
              Model.saveDB();

              folderFilter.value = 'all';

              localStorage.setItem(
                  'lastSelectedFolder',
                  'all'
              );

              folderFilter.dispatchEvent(
                  new Event('facade-update')
              );

              View.updateWordbankUI();
              View.resetWordbankRenderer();

              showToast(
                  '已删除，单词已按语言归档'
              );
          },
          { confirmLabel: '删除文件夹', danger: true }
      );
  },
    openMoveModal(idx) { 
      if (idx === -2 && Model.state.selectedSet.size === 0) return showToast("未选词"); 
      Model.state.moveTargetIdx = idx; 
      
      const container = View.getEl('move-folder-list');
      container.innerHTML = '';

      const sourceIndexes = idx === -2
          ? Array.from(Model.state.selectedSet)
          : [idx];
      const sourceLanguages = new Set(
          sourceIndexes
              .map(sourceIdx => Model.db[sourceIdx]?.lang || 'ja')
              .filter(Boolean)
      );

      if (sourceLanguages.size !== 1) {
          showToast('不能同时移动不同语言的词条');
          return;
      }

      const [sourceLanguage] = sourceLanguages;
      const targetFolders = Model.folders.filter(folderName => {
          return Model.getFolderLang(folderName) === sourceLanguage;
      });

      targetFolders.forEach(folderName => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'move-folder-item';

              const icon = document.createElement('span');
              icon.className =
                  'material-symbols-rounded folder-icon';
              icon.textContent = 'folder';

              const folderNameElement =
                  document.createElement('span');
              folderNameElement.className = 'folder-name';
              folderNameElement.textContent = folderName;

              item.append(icon, folderNameElement);
          
          item.onclick = () => {
              Hardware.playSound('success');
              Hardware.vibrate(40);
              this.executeMove(folderName);
          };
          container.appendChild(item);
      });

      if (targetFolders.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'move-folder-empty';
          empty.textContent = '当前词书还没有可用文件夹';
          container.appendChild(empty);
      }
      
      window.toggleModal('move-overlay', true); 
  },

  executeMove(destFolder) {
      const sourceIndexes = Model.state.moveTargetIdx === -2
          ? Array.from(Model.state.selectedSet)
          : [Model.state.moveTargetIdx];
      const destinationLanguage = Model.getFolderLang(destFolder);
      const isValidDestination =
          Model.folders.includes(destFolder) &&
          sourceIndexes.every(idx => {
              const word = Model.db[idx];
              return word && (word.lang || 'ja') === destinationLanguage;
          });

      if (!isValidDestination) {
          showToast('目标文件夹与词条语言不一致');
          return;
      }

      if (Model.state.moveTargetIdx === -2) { 
          Model.state.selectedSet.forEach(idx => Model.db[idx].folder = destFolder); 
          this.toggleBatchMode(); 
      } else { 
          Model.db[Model.state.moveTargetIdx].folder = destFolder; 
      }
      Model.saveDB(); 
      window.toggleModal('move-overlay', false); 
      View.resetWordbankRenderer(); 
      showToast(`已移至 ${destFolder}`);
  },

  openNewWordModal() {
    window.ZhongriPopovers?.closeAll();
    const lang = Model.state.currentLangMode === 'en' ? 'en' : 'ja';
    const isEnglish = lang === 'en';
    const currentFilter = View.getEl('wb-folder-filter')?.value || 'all';
    const defaultFolder =
        Model.folders.find(f => (Model.folderLangs[f] || 'ja') === lang) || '默认词库';
    const targetFolder =
        currentFilter !== 'all' &&
        !String(currentFilter).startsWith('virtual_') &&
        Model.folders.includes(currentFilter)
            ? currentFilter
            : defaultFolder;

    Model.editingIdx = -1;
    Controller.pendingWordDraft = { lang, folder: targetFolder };

    const titleEl = View.getEl('edit-dialog-title');
    const saveBtn = View.getEl('btn-save-edit');
    if (titleEl) {
        titleEl.innerHTML =
            '<span class="material-symbols-rounded">edit_square</span> 新建词条';
    }
    if (saveBtn) {
        saveBtn.textContent = '加入词库';
    }

    View.getEl('edit-word').value = '';
    View.getEl('edit-kana').value = '';
    View.getEl('edit-type').value = isEnglish ? 'n.' : '名';
    View.getEl('edit-meaning').value = '';
    View.getEl('edit-example').value = '';

    const levelSelect = View.getEl('edit-level');
    if (levelSelect) {
        this.populateWordLevelSelect(levelSelect, lang, '');
    }
    const difficultySelect = View.getEl('edit-difficulty');
    if (difficultySelect) {
        difficultySelect.value = '0';
        difficultySelect.dispatchEvent(new Event('facade-update'));
    }
    const tagsInput = View.getEl('edit-tags');
    if (tagsInput) tagsInput.value = '';
    const rootsInput = View.getEl('edit-roots');
    if (rootsInput) rootsInput.value = '';

    const readingLabel = View.getEl('edit-reading-label');
    if (readingLabel) {
        readingLabel.textContent = isEnglish ? '音标' : '假名';
    }
    const rootsGroup = View.getEl('edit-roots-group');
    if (rootsGroup) {
        rootsGroup.style.display = isEnglish ? 'block' : 'none';
    }

    Hardware.playSound('click');
    Hardware.vibrate(15);
    window.toggleModal('edit-overlay', true);
    setTimeout(() => {
        View.getEl('edit-word')?.focus({ preventScroll: true });
    }, 80);
  },

  editWord(idx) {
    Controller.pendingWordDraft = null;
    Model.editingIdx = idx;

    const word = Model.db[idx];
    const isEnglish = word.lang === 'en';

    const titleEl =
        View.getEl('edit-dialog-title');

    const saveBtn =
        View.getEl('btn-save-edit');

    if (titleEl) {
        titleEl.innerHTML =
            '<span class="material-symbols-rounded">edit_square</span> 编辑单词';
    }

    if (saveBtn) {
        saveBtn.textContent = '保存修改';
    }

    View.getEl('edit-word').value =
        word.word || '';

    View.getEl('edit-kana').value =
        isEnglish
            ? (word.phonetic || '')
            : (word.kana || '');

    View.getEl('edit-type').value =
        word.type || '';

    View.getEl('edit-meaning').value =
        word.meaning || '';

    View.getEl('edit-example').value =
        word.example || '';

    const levelSelect = View.getEl('edit-level');
    if (levelSelect) {
        this.populateWordLevelSelect(
            levelSelect,
            word.lang || 'ja',
            word.level || ''
        );
    }

    const difficultySelect = View.getEl('edit-difficulty');
    if (difficultySelect) {
        difficultySelect.value = String(
            normalizeWordDifficulty(word.difficulty)
        );
        difficultySelect.dispatchEvent(
            new Event('facade-update')
        );
    }

    const tagsInput = View.getEl('edit-tags');
    if (tagsInput) {
        tagsInput.value = normalizeWordTags(word.tags).join('、');
    }

    const rootsInput =
        View.getEl('edit-roots');

    if (rootsInput) {
        rootsInput.value =
            word.roots || '';
    }

    const readingLabel =
        View.getEl('edit-reading-label');

    if (readingLabel) {
        readingLabel.textContent =
            isEnglish
                ? '音标'
                : '假名';
    }

    const rootsGroup =
        View.getEl('edit-roots-group');

    if (rootsGroup) {
        rootsGroup.style.display =
            isEnglish
                ? 'block'
                : 'none';
    }

    window.toggleModal(
        'edit-overlay',
        true
    );
  },
    initializeImportPanel() {
      const langSelect = View.getEl('import-lang-select');
      if (!langSelect) return;

      langSelect.value = Model.state.currentLangMode === 'en' ? 'en' : 'ja';
      langSelect.dispatchEvent(new Event('facade-update'));
      this.updateImportFormatUI();
      this.updateImportFolderOptions();
      this.updateImportMetadataOptions();
  },

  updateImportFormatUI() {
      const lang = View.getEl('import-lang-select')?.value || 'ja';
      const formatText = View.getEl('import-format-text');
      const formatNote = View.getEl('import-format-note');
      const textarea = View.getEl('custom-input');

      if (lang === 'en') {
          if (formatText) formatText.textContent = '单词,音标,词性,释义,例句,词根';
          if (formatNote) formatNote.textContent = '前四项必填；级别、难度和标签使用下方导入选项设置，例句含逗号时建议使用 Tab 分隔。';
          if (textarea) textarea.placeholder = 'abandon,/əˈbændən/,动词,放弃,They abandoned the plan.,a(去)-bandon(控制)';
      } else {
          if (formatText) formatText.textContent = '单词,假名,词性,释义,例句';
          if (formatNote) formatNote.textContent = '前四项必填；级别、难度和标签使用下方导入选项设置，例句含逗号时建议使用 Tab 分隔。';
          if (textarea) textarea.placeholder = '勉強,べんきょう,名・サ变,学习,毎日日本語を勉強する。';
      }
  },

  populateWordLevelSelect(
      select,
      lang,
      selectedValue = ''
  ) {
      if (!select) return;

      const normalizedLang = lang === 'en' ? 'en' : 'ja';
      const options = WORD_LEVEL_OPTIONS[normalizedLang];
      const current = normalizeWordLevel(
          selectedValue,
          normalizedLang
      );

      select.innerHTML = '<option value="">未分级</option>' +
          options.map(level => {
              return `<option value="${level}">${level}</option>`;
          }).join('');

      select.value = current;
      select.dispatchEvent(new Event('facade-update'));
  },

  updateImportMetadataOptions() {
      const lang = View.getEl('import-lang-select')?.value || 'ja';
      const levelSelect = View.getEl('import-level-select');

      this.populateWordLevelSelect(
          levelSelect,
          lang,
          levelSelect?.value || ''
      );
  },

  updateImportTargetSummary() {
      const summary = View.getEl('import-target-summary');
      if (!summary) return;
      const language = View.getEl('import-lang-select')?.selectedOptions[0]?.text;
      const folder = View.getEl('import-folder-select')?.selectedOptions[0]?.text;
      summary.textContent = [language, folder].filter(Boolean).join(' · ');
  },

  updateImportFolderOptions() {
      const lang = View.getEl('import-lang-select')?.value || 'ja';
      const select = View.getEl('import-folder-select');
      if (!select) return;

      const oldValue = select.value;
      const folders = Model.folders.filter(folder => {
          return (Model.folderLangs[folder] || 'ja') === lang;
      });

      select.innerHTML = '';

      if (folders.length === 0) {
          const option = document.createElement('option');
          option.value = '';
          option.textContent = lang === 'en' ? '暂无英语词库' : '暂无日语词库';
          select.appendChild(option);
          select.disabled = true;
      } else {
          select.disabled = false;
          folders.forEach(folder => {
              const option = document.createElement('option');
              option.value = folder;
              option.textContent = folder;
              select.appendChild(option);
          });
          select.value = folders.includes(oldValue) ? oldValue : folders[0];
      }

      select.dispatchEvent(new Event('facade-update'));
      this.updateImportTargetSummary();
  },

  getImportIdentity(word) {
      const lang = word.lang || Model.folderLangs[word.folder] || 'ja';
      const name = lang === 'en'
          ? String(word.word || '').trim().toLowerCase()
          : String(word.word || '').trim();
      return `${lang}::${word.folder || ''}::${name}`;
  },

  parseMarkdownImportLine(rawLine, lang = 'en') {
      const match = rawLine.match(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?\*\*([^*]+?)\*\*\s*(.*)$/);
      if (!match) return null;

      let rawWord = match[1].trim();
      let rest = match[2].trim();
      if (!rawWord || !rest) return null;
      if (lang === 'en' && !/[A-Za-z]/.test(rawWord)) return null;

      let word = rawWord;
      let aliases = [];
      const irregMatch = rawWord.match(/^([A-Za-z][A-Za-z0-9'\-\s/]*?)\s+\(([A-Za-z][A-Za-z'\-\s,/]*)\)$/);
      if (irregMatch) {
          const base = irregMatch[1].trim();
          const parts = irregMatch[2].split(/[,，/]+/).map(p => p.trim()).filter(Boolean);
          const isPlaceholder = parts.some(p => /^(?:sth|sb|the|doing|to|of)$/i.test(p)) ||
              (parts.length < 2 && base.includes(' ')) ||
              parts.some(p => p.split(/\s+/).length > 2);
          if (parts.length > 0 && !isPlaceholder) {
              word = base;
              aliases = Array.from(new Set(parts));
          }
      }

      let reading = '';
      const phonMatch = rest.match(/^`(\[[^\]]+\]|\/[^/]+\/)`\s*(.*)$/);
      if (phonMatch) {
          reading = phonMatch[1].trim();
          rest = phonMatch[2].trim();
      }

      const posParts = [];
      const posMatch = rest.match(/^\*([^*]+?)\*\s*(.*)$/);
      if (posMatch) {
          const norm = normalizeWordType(posMatch[1]);
          if (norm) posParts.push(norm);
          rest = posMatch[2].trim();
      }

      const ampPosMatch = rest.match(/^&\s*([A-Za-z]+\.?)\s+(.*)$/);
      if (ampPosMatch) {
          const extra = normalizeWordType(ampPosMatch[1]);
          if (extra && !posParts.includes(extra)) posParts.push(extra);
          rest = ampPosMatch[2].trim();
      }

      const meaning = rest.replace(/\*([^*]+?)\*/g, '$1').replace(/\s+/g, ' ').trim();
      if (!meaning) return null;

      const type = posParts.length > 0
          ? Array.from(new Set(posParts.join('・').split('・').filter(Boolean))).join('・')
          : (word.includes(' ') ? '短语' : '其他');

      return { word, reading, type, meaning, example: '', roots: '', aliases };
  },

  parseBatchImportText(text, options = {}) {
      const lang = options.lang === 'en' ? 'en' : 'ja';
      const rawLines = String(text || '').split(/\r?\n/);

      // 检测并跳过 YAML Frontmatter（--- ... ---）
      let startIndex = 0;
      let frontmatterMeta = '';
      if (rawLines.length > 1 && rawLines[0].trim() === '---') {
          for (let i = 1; i < Math.min(rawLines.length, 40); i++) {
              if (rawLines[i].trim() === '---') {
                  frontmatterMeta = rawLines.slice(1, i).join('\n');
                  startIndex = i + 1;
                  break;
              }
          }
      }

      const bodyLines = rawLines.slice(startIndex)
          .map((line, idx) => ({ text: line.trim(), number: startIndex + idx + 1 }))
          .filter(item => item.text);

      const isMarkdownDoc = Boolean(frontmatterMeta) ||
          bodyLines.some(item => /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?\*\*[^*]+\*\*/.test(item.text));

      const inferredLevel = lang === 'en' && /专升本|ZSB/i.test(frontmatterMeta)
          ? '专升本'
          : '';

      const parsed = [];
      const errors = [];
      let scannedLines = 0;

      bodyLines.forEach(item => {
          const line = item.text;
          const mdEntry = this.parseMarkdownImportLine(line, lang);
          if (mdEntry) {
              scannedLines++;
              parsed.push({ ...mdEntry, inferredLevel, number: item.number });
              return;
          }

          if (isMarkdownDoc) {
              // 在 Markdown 清单模式下自动忽略标题、引用、分割线、序号说明与纯说明行
              if (
                  /^(?:#|>|---|===|\d+\.\s|\*\*|[A-Z]\s+`U\d|G\d+\s+`)/.test(line) ||
                  /^[-*+]\s+辨析[：:]/.test(line)
              ) {
                  return;
              }
              if (/^[-*+]\s+/.test(line) && !line.includes(',') && !line.includes('，') && !line.includes('\t')) {
                  return;
              }
          }

          scannedLines++;
          const parts = (line.includes('\t')
              ? line.split('\t')
              : line.split(/[,，]/)
          ).map(part => part.trim());

          if (parts.length < 4) {
              errors.push(`第 ${item.number} 行：只识别到 ${parts.length} 项，至少需要 4 项`);
              return;
          }

          const [word, reading, type, meaning] = parts;
          if (!word) return errors.push(`第 ${item.number} 行：缺少单词`);
          if (!type) return errors.push(`第 ${item.number} 行：缺少词性`);
          if (!meaning) return errors.push(`第 ${item.number} 行：缺少释义`);

          let example = '';
          let roots = '';
          if (lang === 'en') {
              if (parts.length === 5) example = parts[4];
              if (parts.length >= 6) {
                  example = parts.slice(4, -1).join(',');
                  roots = parts[parts.length - 1];
              }
          } else if (parts.length >= 5) {
              example = parts.slice(4).join(',');
          }

          parsed.push({ word, reading, type, meaning, example, roots, aliases: [], inferredLevel, number: item.number });
      });

      return { parsed, errors, scannedLines, isMarkdownDoc };
  },

  async importWords() {
      Hardware.playSound('click');
      Hardware.vibrate(15);

      const text = View.getEl('custom-input')?.value.trim() || '';
      const lang = View.getEl('import-lang-select')?.value || 'ja';
      const folder = View.getEl('import-folder-select')?.value || '';
      const duplicateMode = View.getEl('import-duplicate-mode')?.value || 'skip';
      const batchLevel = normalizeWordLevel(
          View.getEl('import-level-select')?.value || '',
          lang
      );
      const batchDifficulty = normalizeWordDifficulty(
          View.getEl('import-difficulty-select')?.value || 0
      );
      const batchTags = normalizeWordTags(
          View.getEl('import-tags-input')?.value || ''
      );

      if (!text) return showToast('请先粘贴词汇');
      try {
          await Model.ensureBuiltInLanguage(lang === 'en' ? 'en' : 'ja');
      } catch (_err) {}
      if (!folder) return showToast('当前语言没有可用词库');

      const { parsed, errors, scannedLines } = this.parseBatchImportText(text, { lang });

      const existingSet = new Set(Model.db.map(word => this.getImportIdentity(word)));
      const inputSet = new Set();
      const entries = [];
      let duplicateCount = 0;

      parsed.forEach(item => {
          const wordData = normalizeWordEntry({
              word: item.word,
              type: item.type,
              meaning: item.meaning,
              example: item.example,
              folder,
              lang,
              phonetic: lang === 'en' ? item.reading : '',
              kana: lang === 'ja' ? item.reading : '',
              roots: lang === 'en' ? item.roots : '',
              aliases: item.aliases || [],
              level: batchLevel || item.inferredLevel || '',
              difficulty: batchDifficulty,
              tags: batchTags,
              builtIn: false,
              isImported: true,
              importedAt: new Date().toISOString(),
              srs: {
                  ease: 2.5,
                  interval: 0,
                  nextReview: Date.now()
              }
          });

          const identity = this.getImportIdentity(wordData);
          const isDuplicate = existingSet.has(identity) || inputSet.has(identity);
          if (isDuplicate) duplicateCount++;
          inputSet.add(identity);
          entries.push({ wordData, identity, isDuplicate });
      });

      const actionableEntries = duplicateMode === 'skip'
          ? entries.filter(entry => !entry.isDuplicate)
          : entries;

      const previewRows = entries.slice(0, 5).map(entry => {
          const word = entry.wordData;
          const reading = lang === 'en' ? (word.phonetic || '无音标') : (word.kana || '无假名');
          const tag = entry.isDuplicate ? '<span style="color:#a86f31;">重复</span>' : '<span style="color:var(--tertiary);">可导入</span>';
          return `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--outline);"><span><strong>${escapeHTML(word.word)}</strong>　${escapeHTML(reading)}</span>${tag}</div>`;
      }).join('');

      const errorRows = errors.slice(0, 6).map(error => {
          return `<div style="margin-top:7px;color:var(--accent-red);font-size:.8rem;">${escapeHTML(error)}</div>`;
      }).join('');

      const modeText = {
          skip: '重复词会被跳过',
          update: '重复词仅补全缺失字段，保留原有内容与学习记录',
          overwrite: '重复词会覆盖原内容',
          keep: '重复词会被保留；每个词条拥有独立收藏与掌握进度'
      }[duplicateMode];

      const summary = `
          <div style="text-align:left;line-height:1.7;">
              <div style="padding:14px;border-radius:16px;background:var(--surface);border:1px solid var(--outline);">
                  <strong>共识别 ${scannedLines} 条</strong><br>
                  可处理 ${actionableEntries.length} 词 · 重复 ${duplicateCount} · 错误 ${errors.length}<br>
                  <span style="font-size:.82rem;opacity:.72;">${modeText}</span>
              </div>
              <div style="margin-top:12px;">${previewRows || '<span style="opacity:.65;">没有识别到有效词条</span>'}</div>
              ${entries.length > 5 ? `<div style="margin-top:8px;font-size:.78rem;opacity:.6;">另有 ${entries.length - 5} 个有效词条未展示</div>` : ''}
              ${errorRows}
              ${errors.length > 6 ? `<div style="margin-top:7px;color:var(--accent-red);font-size:.8rem;">另有 ${errors.length - 6} 行错误</div>` : ''}
          </div>
      `;

      if (actionableEntries.length === 0) {
          showConfirm('没有可导入的词汇', summary, () => {});
          return;
      }

      const isMergeMode = duplicateMode === 'overwrite' || duplicateMode === 'update';
      const newCount = isMergeMode
          ? new Set(entries.map(entry => entry.identity).filter(id => !existingSet.has(id))).size
          : actionableEntries.length;
      const updateCount = isMergeMode ? actionableEntries.length - newCount : 0;
      const mergeVerb = duplicateMode === 'update' ? '补全' : '覆盖';
      const importLabel = updateCount
          ? `导入 ${newCount} 词，${mergeVerb} ${updateCount} 项`
          : `导入 ${newCount} 词`;

      showConfirm('确认导入这些词汇？', summary, async () => {
          let restorePoint = null;

          try {
              restorePoint = await this.storePreImportRestorePoint('pre-import-restore');
              const liveMap = new Map();
              Model.db.forEach((word, index) => liveMap.set(this.getImportIdentity(word), index));

              let added = 0;
              let updated = 0;
              let skipped = 0;

              entries.forEach(entry => {
                  const existingIndex = liveMap.has(entry.identity) ? liveMap.get(entry.identity) : -1;

                  if (existingIndex >= 0 && duplicateMode === 'skip') {
                      skipped++;
                      return;
                  }

                  if (existingIndex >= 0 && duplicateMode === 'update') {
                      const oldWord = Model.db[existingIndex];
                      let changed = false;
                      const fillFields = lang === 'en'
                          ? ['phonetic', 'type', 'meaning', 'example', 'roots', 'level']
                          : ['kana', 'type', 'meaning', 'example', 'level'];
                      fillFields.forEach(field => {
                          if (!oldWord[field] && entry.wordData[field]) {
                              oldWord[field] = entry.wordData[field];
                              changed = true;
                          }
                      });
                      if (!oldWord.difficulty && entry.wordData.difficulty) {
                          oldWord.difficulty = entry.wordData.difficulty;
                          changed = true;
                      }
                      if (Array.isArray(entry.wordData.tags) && entry.wordData.tags.length) {
                          const mergedTags = Array.from(new Set([...(oldWord.tags || []), ...entry.wordData.tags]));
                          if (mergedTags.length !== (oldWord.tags || []).length) {
                              oldWord.tags = mergedTags;
                              changed = true;
                          }
                      }
                      if (Array.isArray(entry.wordData.aliases) && entry.wordData.aliases.length) {
                          const mergedAliases = Array.from(new Set([...(oldWord.aliases || []), ...entry.wordData.aliases]));
                          if (mergedAliases.length !== (oldWord.aliases || []).length) {
                              oldWord.aliases = mergedAliases;
                              changed = true;
                          }
                      }
                      if (changed) updated++;
                      else skipped++;
                      return;
                  }

                  if (existingIndex >= 0 && duplicateMode === 'overwrite') {
                      const oldWord = Model.db[existingIndex];
                      const originalId = Model.getWordId(oldWord);
                      const originalBuiltIn = oldWord.builtIn === true;
                      const { isImported, importedAt, ...fields } = entry.wordData;

                      Object.assign(oldWord, fields, {
                          _id: originalId,
                          builtIn: originalBuiltIn
                      });

                      if (oldWord.isImported === true) oldWord.importedAt = importedAt;
                      updated++;
                      return;
                  }

                  Model.db.push({ ...entry.wordData });
                  if (duplicateMode !== 'keep') liveMap.set(entry.identity, Model.db.length - 1);
                  added++;
              });

              await Model.saveDB();
              View.getEl('custom-input').value = '';
              View.updateWordbankUI();
              View.resetWordbankRenderer();
              await this.updateRestorePointUI();

              Hardware.playSound('success');
              Hardware.vibrate(100);

              const result = [];
              if (added) result.push(`新增 ${added} 词`);
              if (updated) result.push(`${mergeVerb} ${updated} 词`);
              if (skipped) result.push(`跳过 ${skipped} 词`);
              showToast(result.join('，') || '没有需要写入的词汇');
          } catch (error) {
              console.error('[Import] 导入失败', error);
              if (restorePoint) {
                  try {
                      await this.applyBackupPayload(restorePoint);
                      showToast('导入失败，已恢复原数据');
                  } catch (restoreError) {
                      console.error('[Import] 自动恢复失败', restoreError);
                      showToast('导入失败，自动恢复也失败');
                  }
              } else {
                  showToast('导入失败，未修改数据');
              }
              Hardware.playSound('error');
              Hardware.vibrate(50);
          }
      }, { confirmLabel: importLabel });
  },

  getDefaultLibraryState() {
      const db = Model.getDefaultBuiltInWords().map(word => {
          return cloneDataValue(word);
      });
      const folders = [];
      const folderLangs = {};

      db.forEach(word => {
          const folder = word.folder || (
              word.lang === 'en'
                  ? '四级词汇'
                  : '默认词库'
          );

          word.folder = folder;

          if (!folders.includes(folder)) {
              folders.push(folder);
          }

          folderLangs[folder] =
              word.lang === 'en' ? 'en' : 'ja';
      });

      if (!folders.includes('默认词库')) {
          folders.unshift('默认词库');
          folderLangs['默认词库'] = 'ja';
      }

      return { db, folders, folderLangs };
  },

  refreshAfterDataOperation() {
      Model.state.selectedSet.clear();
      Model.state.batchMode = false;
      Model.state.manageMode = false;
      Model.state.renderedStartIndex = -1;
      const folderFilter = View.getEl('wb-folder-filter');
      if (folderFilter) folderFilter.value = 'all';
      View.renderDashboard();
      View.updateWordbankUI();
      View.resetWordbankRenderer();
      this.updateImportFolderOptions();
  },

  async runSafeDataOperation(kind, action, successMessage, reload = false) {
      let restorePoint = null;

      try {
          restorePoint = await this.storePreImportRestorePoint(kind);
          await action();
          await this.updateRestorePointUI();

          Hardware.playSound('success');
          Hardware.vibrate(120);
          showToast(successMessage);

          if (reload) {
              window.setTimeout(() => location.reload(), 900);
          } else {
              this.refreshAfterDataOperation();
          }
      } catch (error) {
          console.error('[Reset] 数据操作失败', error);

          if (restorePoint) {
              try {
                  await this.applyBackupPayload(restorePoint);
                  showToast('操作失败，已恢复原数据');
              } catch (restoreError) {
                  console.error('[Reset] 自动恢复失败', restoreError);
                  showToast('操作失败，自动恢复也失败');
              }
          } else {
              showToast('操作失败，未修改数据');
          }

          Hardware.playSound('error');
          Hardware.vibrate(50);
      }
  },

  clearLearningProgress() {
      return this.runSafeDataOperation('pre-reset-progress', async () => {
          Model.records = [];
          Model.mtGroupClears = {};
          Model.mtWordClears = {};
          Model.fsrsCards = {};
          Model.fsrsReviewLogs = [];
          Model.wrongBook = {};
          localStorage.removeItem('confusablesMistakes_v1');
          await Promise.all([
              Model.saveRecords(),
              Model.saveClears(),
              Model.saveFsrs(),
              typeof Model.saveWrongBook === 'function' ? Model.saveWrongBook() : Promise.resolve()
          ]);
      }, '学习进度已清空');
  },

  restoreBuiltInLibrary() {
      return this.runSafeDataOperation('pre-remove-imported', async () => {
          await Model.ensureAllBuiltInLanguages();
          const defaults = this.getDefaultLibraryState();
          const wordIds = new Set(
              defaults.db.map(word => Model.getWordId(word))
          );

          Model.db = defaults.db;
          Model.folders = defaults.folders;
          Model.folderLangs = defaults.folderLangs;
          Model.stars = Model.stars.filter(wordId => {
              return wordIds.has(wordId);
          });
          Model.mtWordClears = Object.fromEntries(
              Object.entries(Model.mtWordClears).filter(([wordId]) => {
                  return wordIds.has(wordId);
              })
          );
          if (Model.wrongBook && typeof Model.wrongBook === 'object') {
              Model.wrongBook = Object.fromEntries(
                  Object.entries(Model.wrongBook).filter(([wordId]) => wordIds.has(wordId))
              );
          }
          if (Model.fsrsCards && typeof Model.fsrsCards === 'object') {
              Model.fsrsCards = Object.fromEntries(
                  Object.entries(Model.fsrsCards).filter(([key]) => {
                      const parts = String(key).split(':');
                      return parts.length >= 2 && wordIds.has(parts[1]);
                  })
              );
          }
          if (Array.isArray(Model.recycleBin)) {
              Model.recycleBin = Model.recycleBin.filter(item => item?.payload?.word?.builtIn === true);
          }

          await Model.saveAllUserData();
      }, '已恢复内置词库');
  },

  fullResetApp() {
      return this.runSafeDataOperation('pre-full-reset', async () => {
          await Model.ensureAllBuiltInLanguages();
          const defaults = this.getDefaultLibraryState();

          Model.db = defaults.db;
          Model.folders = defaults.folders;
          Model.folderLangs = defaults.folderLangs;
          Model.stars = [];
          Model.records = [];
          Model.mtGroupClears = {};
          Model.mtWordClears = {};
          Model.fsrsCards = {};
          Model.fsrsReviewLogs = [];
          Model.wrongBook = {};
          Model.recycleBin = [];

          new Set([
              ...BACKUP_PREFERENCE_KEYS,
              'wordOrderMode',
              'roteDisplayMode',
              'wrongBookEnabled',
              'wordbank_level_ja',
              'wordbank_level_en',
              'wordbank_difficulty_ja',
              'wordbank_difficulty_en',
              'nativeStudyReminderSettingsV2',
              'nativeStudyReminderEnabled',
              'nativeStudyReminderTime',
              'rootFamilyNotes_v1',
              'confusablesUserGroups_v1',
              'confusablesMistakes_v1',
              'railCollapsed'
          ]).forEach(key => {
              localStorage.removeItem(key);
          });

          Object.keys(localStorage)
              .filter(key => key.startsWith('zhongri-root-review-v1:'))
              .forEach(key => localStorage.removeItem(key));

          await Model.saveAllUserData();
      }, '应用已恢复初始状态', true);
  },
  
  openDetailModal(idx) { 
      Model.state.detailArray = Model.state.filteredDb.map(item => item.idx);
      Model.state.activeDetailIdx = Model.state.detailArray.indexOf(idx); 
      
      if (Model.state.activeDetailIdx === -1) {
          Model.state.detailArray = [idx];
          Model.state.activeDetailIdx = 0;
      }

      EditorialWorkspace.applyDetailSplitState(idx);
      window.toggleModal('detail-overlay', true); 
      this.renderDetailCard('none', true); 
  },

  bindDetailCardSwipe() {
      const card = View.getEl('detail-card-container');
      const wrapper = View.getEl('dt-anim-wrapper');
      if (!card || !wrapper || card.dataset.swipeBound === 'true') return;
      card.dataset.swipeBound = 'true';

      let pointerId = null;
      let startX = 0;
      let startY = 0;
      let lastX = 0;
      let lastTime = 0;
      let velocityX = 0;
      let locked = null; // 'h' | 'v' | null

      const resetWrapper = (animate = true) => {
          if (animate && !isMotionReduced()) {
              wrapper.style.transition = 'transform 0.22s cubic-bezier(0.23, 1, 0.32, 1), opacity 0.22s cubic-bezier(0.23, 1, 0.32, 1)';
          } else {
              wrapper.style.transition = 'none';
          }
          wrapper.style.transform = '';
          wrapper.style.opacity = '';
          if (animate) {
              setTimeout(() => { wrapper.style.transition = ''; }, 240);
          }
      };

      card.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if (Model.state.detailArray.length <= 1) return;
          if (e.target.closest('button, input, textarea, select, a, .ex-item, .dt-wrong-summary')) return;
          pointerId = e.pointerId;
          startX = lastX = e.clientX;
          startY = e.clientY;
          lastTime = performance.now();
          velocityX = 0;
          locked = null;
      });

      card.addEventListener('pointermove', (e) => {
          if (pointerId === null || e.pointerId !== pointerId) return;
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;

          if (!locked) {
              if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                  locked = 'h';
                  try { card.setPointerCapture(pointerId); } catch (_) {}
                  wrapper.style.transition = 'none';
              } else if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
                  locked = 'v';
                  pointerId = null;
                  return;
              } else {
                  return;
              }
          }

          if (locked === 'h') {
              const now = performance.now();
              const dt = Math.max(1, now - lastTime);
              velocityX = (e.clientX - lastX) / dt;
              lastX = e.clientX;
              lastTime = now;
              const clamped = Math.max(-140, Math.min(140, dx));
              wrapper.style.transform = `translate3d(${clamped}px, 0, 0)`;
              wrapper.style.opacity = String(Math.max(0.66, 1 - Math.abs(clamped) / 360));
          }
      });

      const finishSwipe = (e) => {
          if (pointerId === null || e.pointerId !== pointerId) return;
          const dx = e.clientX - startX;
          const wasHorizontal = locked === 'h';
          pointerId = null;
          locked = null;
          if (!wasHorizontal) return;

          const shouldNavigate =
              Math.abs(dx) > 56 ||
              (Math.abs(velocityX) > 0.35 && Math.abs(dx) > 20);

          if (shouldNavigate) {
              wrapper.style.transition = '';
              wrapper.style.transform = '';
              wrapper.style.opacity = '';
              this.navDetail(dx < 0 ? 1 : -1);
          } else {
              resetWrapper(true);
          }
      };

      card.addEventListener('pointerup', finishSwipe);
      card.addEventListener('pointercancel', (e) => {
          if (pointerId === null || e.pointerId !== pointerId) return;
          pointerId = null;
          const wasH = locked === 'h';
          locked = null;
          if (wasH) resetWrapper(true);
      });
  },
  
  navDetail(dir) { 
      Model.state.activeDetailIdx += dir; 
      let max = Model.state.detailArray.length; 
      if (Model.state.activeDetailIdx < 0) Model.state.activeDetailIdx = max - 1; 
      if (Model.state.activeDetailIdx >= max) Model.state.activeDetailIdx = 0; 
      
      let realIdx = Model.state.detailArray[Model.state.activeDetailIdx];
      let w = Model.db[realIdx];
      if (!w) {
          window.toggleModal('detail-overlay', false);
          if (document.getElementById('tab-wordbank').classList.contains('active')) {
              Model.state.renderedStartIndex = -1;
              View.renderVirtualGrid();
          }
          showToast("单词不存在，已关闭详情");
          return;
      }
      
      Hardware.playSound('click', { haptic: 'cardFlip' });
      this.renderDetailCard(dir > 0 ? 'next' : 'prev', true); 
  },
  
  renderDetailCard(anim, triggerTTS = false) { 
      let realIdx = Model.state.detailArray[Model.state.activeDetailIdx]; 
      let w = Model.db[realIdx]; 
      if (!w) {
          window.toggleModal('detail-overlay', false);
          return;
      }
      if (document.body?.classList?.contains('detail-split-open')) {
          EditorialWorkspace.highlightInspectedCard(realIdx);
      }
      const wrapper = View.getEl('dt-anim-wrapper');
      const current = window.getComputedStyle(wrapper);
      const start = { opacity: current.opacity, transform: current.transform };
      this.detailCardAnimation?.cancel();
      this.detailCardAnimation = null;
      wrapper.className = 'detail-anim-wrapper';

      if (anim !== 'none' && !isMotionReduced() && typeof wrapper.animate === 'function') {
          const direction = anim === 'next' ? -1 : 1;
          const options = { easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
          const exit = wrapper.animate([
              start,
              { opacity: 0, transform: `translateX(${direction * 8}px)` }
          ], { ...options, duration: 100 });
          this.detailCardAnimation = exit;
          exit.finished.then(() => {
              this.updateDetailContent(w, triggerTTS);
              this.detailCardAnimation = wrapper.animate([
                  { opacity: 0, transform: `translateX(${-direction * 8}px)` },
                  { opacity: 1, transform: 'translateX(0)' }
              ], { ...options, duration: 140 });
          }).catch(error => {
              if (error.name !== 'AbortError') console.error('更新详情内容失败', error);
          });
      } else {
          this.updateDetailContent(w, triggerTTS);
      }
  },

      updateDetailContent(w, triggerTTS = false) {  
      let visuals = View.getCardVisuals(w.type, w.lang); 
      const detailCard = View.getEl('detail-card-container');
      View.applyCardVisuals(detailCard, visuals);
      const dtWmLayer = detailCard?.querySelector('.watermark-layer');
      if (dtWmLayer) dtWmLayer.style.background = visuals.bg; 
 
      View.getEl('dt-watermark').innerHTML = visuals.wm; 
      
      let dtWordEl = View.getEl('dt-word');
      dtWordEl.innerText = w.word; 
      let dtLen = Array.from(w.word || '').length;
      const isEnDetail = w.lang === 'en';
      dtWordEl.lang = isEnDetail ? 'en' : 'ja';
      View.getEl('dt-kana').lang = dtWordEl.lang;
      
      if (isEnDetail) {
          if (dtLen >= 14) dtWordEl.style.fontSize = '1.8rem';
          else if (dtLen >= 11) dtWordEl.style.fontSize = '2.2rem';
          else if (dtLen >= 8) dtWordEl.style.fontSize = '2.8rem';
          else if (dtLen >= 5) dtWordEl.style.fontSize = '3.5rem';
          else dtWordEl.style.fontSize = '4.2rem';
      } else {
          if (dtLen >= 10) dtWordEl.style.fontSize = '1.8rem';
          else if (dtLen >= 7) dtWordEl.style.fontSize = '2.2rem';
          else if (dtLen >= 5) dtWordEl.style.fontSize = '2.6rem';
          else dtWordEl.style.fontSize = '';
      }
      if (isEnDetail) {
          let ph = w.phonetic || '';
          View.getEl('dt-kana').innerHTML = ph ? `<span class="material-symbols-rounded phonetic-speaker" style="font-size: 1.15rem; cursor: pointer;">volume_up</span><span style="display:inline-block; transform:translateY(1px);">${escapeHTML(ph)}</span>` : '';
          View.getEl('dt-kana').style.display = ph ? 'flex' : 'none';
      } else {
          const kana = escapeHTML(w.kana || '');
          const pitch = escapeHTML(
              formatWordPitchDisplay(w.pitch)
          );
          const kanaEl = View.getEl('dt-kana');

          kanaEl.innerHTML = `
              <span class="dt-kana-main">${kana}</span>
              ${pitch ? `<span class="dt-pitch">${pitch}</span>` : ''}
          `;
          kanaEl.style.display = (kana || pitch)
              ? 'flex'
              : 'none';
      }
      View.getEl('dt-type').innerHTML = visuals.tagsHTML; 
      let rootsEl = View.getEl('dt-roots');
      let showRootsPref = localStorage.getItem('showRoots') !== 'false';
      if (rootsEl) {
          rootsEl.innerHTML = (w.lang === 'en' && w.roots && showRootsPref)
              ? View.renderRoots(w.roots, false, false, { interactive: true })
              : '';
          rootsEl.style.display = (w.lang === 'en' && w.roots && showRootsPref) ? 'flex' : 'none';
      }
      if (Controller.rootFamily && typeof Controller.rootFamily.closePanel === 'function') {
          Controller.rootFamily.closePanel();
      }
            const detailMeaning = String(
          w.meaning || ''
      ).trim();

      const detailMeaningEl =
          View.getEl('dt-mean');

      if (detailMeaningEl) {
          detailMeaningEl.textContent =
              detailMeaning;

          detailMeaningEl.classList.remove(
              'is-long'
          );

          detailMeaningEl.style.removeProperty(
              'font-size'
          );

          detailMeaningEl.style.removeProperty(
              'line-height'
          );

          detailMeaningEl.style.removeProperty(
              'letter-spacing'
          );

          const detailMeaningLength =
              Array.from(detailMeaning)
                  .reduce((total, character) => {
                      const weight =
                          /[\x00-\x7F]/.test(character)
                              ? 0.55
                              : 1;

                      return total + weight;
                  }, 0);

          let detailMeaningSize = 1.5;

          if (detailMeaningLength > 46) {
              detailMeaningSize = 0.84;
          } else if (detailMeaningLength > 32) {
              detailMeaningSize = 0.92;
          } else if (detailMeaningLength > 22) {
              detailMeaningSize = 1.02;
          } else if (detailMeaningLength > 14) {
              detailMeaningSize = 1.16;
          } else if (detailMeaningLength > 8) {
              detailMeaningSize = 1.3;
          }

          detailMeaningEl.classList.toggle(
              'is-long',
              detailMeaningLength > 14
          );

          detailMeaningEl.style.setProperty(
              'font-size',
              `${detailMeaningSize}rem`,
              'important'
          );

          detailMeaningEl.style.setProperty(
              'line-height',
              detailMeaningLength > 22
                  ? '1.28'
                  : '1.34',
              'important'
          );

          detailMeaningEl.style.setProperty(
              'letter-spacing',
              detailMeaningLength > 32
                  ? '-0.02em'
                  : '0',
              'important'
          );
      }

      View.renderExampleBox(
          w.example,
          'dt-example-box',
          'normal',
          w
      ); 
      let st = Model.getClearState(w);
      if (typeof st === 'number') st = { kanji: false, kana: false, meaning: false };
      let badge = View.getEl('dt-hanko-badge'); 
      if (badge) { 
          badge.style.display = 'flex'; 
          badge.className = 'card-tri-bar'; 
          badge.style.transform = 'scale(1.5)';
          badge.style.transformOrigin = 'top left';
          badge.innerHTML = `
            <div class="tri-bar-segment bar-y ${st.kanji ? 'active' : ''}"></div>
            <div class="tri-bar-segment bar-r ${st.kana ? 'active' : ''}"></div>
            <div class="tri-bar-segment bar-w ${st.meaning ? 'active' : ''}"></div>
          `;
      } 
      let isStarred = Model.isStarred(w); 
      let starBtn = View.getEl('dt-star-btn'); let starIcon = View.getEl('dt-star-icon'); 
      if (starBtn && starIcon) { 
          if (isStarred) { starBtn.classList.add('active'); starIcon.style.fontVariationSettings = "'FILL' 1"; } 
          else { starBtn.classList.remove('active'); starIcon.style.fontVariationSettings = "'FILL' 0"; } 
          starBtn.setAttribute('aria-pressed', String(isStarred));
          starBtn.setAttribute(
              'aria-label',
              isStarred ? '取消收藏' : '收藏单词'
          );
      } 
      if (triggerTTS && localStorage.getItem('autoSpeak') !== 'false') { Hardware.speakWord(w); } 
      ZhongriHooks.emit('detail:updated', { word: w, triggerTTS });
  },

};

/* ==========================================
   第二、三轮增强：智能错题、
   可撤销删除、七天回收站与分组设置页
   ========================================== */
(() => {
    const WRONG_BOOK_KEY = 'wrongBook_v1';
    const RECYCLE_BIN_KEY = 'recycleBin_v1';
    const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

    const WRONG_DIMENSION_LABELS = Object.freeze({
        spell: '拼写',
        listening: '听力',
        reading: '读音',
        meaning: '释义',
        usage: '用法',
        grammar: '语法'
    });

    const deepClone = value => {
        if (typeof structuredClone === 'function') {
            try {
                return structuredClone(value);
            } catch (error) {}
        }

        return JSON.parse(JSON.stringify(value));
    };

    const makeId = prefix => {
        if (
            typeof crypto !== 'undefined' &&
            typeof crypto.randomUUID === 'function'
        ) {
            return `${prefix}_${crypto.randomUUID()}`;
        }

        return (
            `${prefix}_${Date.now().toString(36)}_` +
            Math.random().toString(36).slice(2, 10)
        );
    };

    const ensureWordId = word => {
        return ensureStableWordId(word, {
            builtInHint: word?.builtIn === true
        });
    };

    const formatRelativeDate = value => {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return '时间未知';
        }

        const elapsed = Date.now() - date.getTime();

        if (elapsed < 60 * 1000) {
            return '刚刚';
        }

        if (elapsed < 60 * 60 * 1000) {
            return `${Math.floor(elapsed / 60000)} 分钟前`;
        }

        if (elapsed < 24 * 60 * 60 * 1000) {
            return `${Math.floor(elapsed / 3600000)} 小时前`;
        }

        return `${Math.floor(elapsed / 86400000)} 天前`;
    };

    let actionToastTimer = null;
    let actionToastCallback = null;

    const setActionToastAccessibility = (toast, actionBtn, isOpen) => {
        if (!toast || !actionBtn) return;

        if (isOpen) {
            toast.removeAttribute('inert');
            toast.setAttribute('aria-hidden', 'false');
            return;
        }

        actionBtn.hidden = true;
        toast.setAttribute('inert', '');
        toast.setAttribute('aria-hidden', 'true');
    };

    window.showActionToast = (
        message,
        actionLabel = '',
        callback = null,
        duration = 5500
    ) => {
        const toast = document.getElementById('action-toast');
        const messageEl = document.getElementById(
            'action-toast-message'
        );
        const actionBtn = document.getElementById(
            'action-toast-action'
        );

        if (!toast || !messageEl || !actionBtn) {
            showToast(message);
            return;
        }

        if (actionToastTimer) {
            window.clearTimeout(actionToastTimer);
            actionToastTimer = null;
        }

        actionToastCallback =
            typeof callback === 'function'
                ? callback
                : null;

        messageEl.textContent = message;
        actionBtn.textContent = actionLabel;
        actionBtn.hidden = !actionLabel || !actionToastCallback;
        setActionToastAccessibility(toast, actionBtn, true);
        toast.classList.add('show');

        actionToastTimer = window.setTimeout(() => {
            toast.classList.remove('show');
            setActionToastAccessibility(toast, actionBtn, false);
            actionToastCallback = null;
            actionToastTimer = null;
        }, duration);
    };

    Model.wrongBook = Model.wrongBook || {};
    Model.recycleBin = Model.recycleBin || [];
    Model.state.isWrongBookPractice = false;

    Model.saveWrongBook = function() {
        return this.writeStorageValue(
            WRONG_BOOK_KEY,
            this.wrongBook
        );
    };

    Model.saveRecycleBin = function() {
        return this.writeStorageValue(
            RECYCLE_BIN_KEY,
            this.recycleBin
        );
    };

    Model.cleanupRecycleBin = function() {
        const now = Date.now();
        const oldLength = this.recycleBin.length;

        this.recycleBin = this.recycleBin.filter(item => {
            const expiresAt = Number(item.expiresAt) || 0;
            return !expiresAt || expiresAt > now;
        });

        if (this.recycleBin.length !== oldLength) {
            this.saveRecycleBin();
        }
    };

    Model.getWrongRecord = function(word, create = false) {
        if (!word) {
            return null;
        }

        const wordId = ensureWordId(word);

        if (!this.wrongBook[wordId] && create) {
            this.wrongBook[wordId] = {
                wordId,
                word: word.word || '',
                lang: word.lang || 'ja',
                folder: word.folder || '',
                totalWrong: 0,
                totalCorrect: 0,
                dimensions: {
                    spell: 0,
                    listening: 0,
                    reading: 0,
                    meaning: 0,
                    usage: 0,
                    grammar: 0
                },
                sourceCounts: {
                    study: 0,
                    filter: 0,
                    aiQuiz: 0
                },
                recentAnswers: [],
                correctStreak: 0,
                lastWrongAt: '',
                lastCorrectAt: '',
                status: 'new'
            };
        }

        const record = this.wrongBook[wordId] || null;

        if (!record) {
            return null;
        }

        record.wordId = wordId;
        record.word = word.word || record.word || '';
        record.lang = word.lang || record.lang || 'ja';
        record.folder = word.folder || record.folder || '';
        record.totalWrong = Number(record.totalWrong) || 0;
        record.totalCorrect = Number(record.totalCorrect) || 0;
        record.correctStreak = Number(record.correctStreak) || 0;
        record.status = record.status || 'new';
        record.dimensions = {
            spell: 0,
            listening: 0,
            reading: 0,
            meaning: 0,
            usage: 0,
            grammar: 0,
            ...(record.dimensions || {})
        };
        record.sourceCounts = {
            study: 0,
            filter: 0,
            aiQuiz: 0,
            ...(record.sourceCounts || {})
        };
        record.recentAnswers = Array.isArray(record.recentAnswers)
            ? record.recentAnswers
            : [];

        return record;
    };

    Model.recordStudyResult = function({
        word,
        dimension = 'meaning',
        correct = false,
        userAnswer = '',
        correctAnswer = '',
        source = 'study',
        question = ''
    }) {
        if (word && typeof Controller.trackSessionOutcome === 'function') {
            Controller.trackSessionOutcome(word, Boolean(correct));
        }
        if (
            !word ||
            localStorage.getItem('wrongBookEnabled') === 'false'
        ) {
            return;
        }

        const normalizedDimension =
            dimension === 'spelling' || dimension === 'kanji'
                ? 'spell'
                : dimension;
        const safeDimension = Object.prototype.hasOwnProperty.call(
            WRONG_DIMENSION_LABELS,
            normalizedDimension
        )
            ? normalizedDimension
            : 'meaning';

        const existing = this.getWrongRecord(word, false);

        if (correct && !existing) {
            return;
        }

        const record = existing || this.getWrongRecord(word, true);
        const now = new Date().toISOString();

        if (correct) {
            record.totalCorrect++;
            record.correctStreak++;
            record.lastCorrectAt = now;

            if (record.correctStreak >= 3) {
                record.status = 'resolved';
            } else {
                record.status = 'reinforcing';
            }
        } else {
            record.totalWrong++;
            record.correctStreak = 0;
            record.lastWrongAt = now;
            record.status =
                record.totalWrong >= 3
                    ? 'repeated'
                    : 'new';
            record.dimensions[safeDimension] =
                (record.dimensions[safeDimension] || 0) + 1;
            record.sourceCounts[source] =
                (record.sourceCounts[source] || 0) + 1;
        }

        record.recentAnswers.unshift({
            at: now,
            correct: Boolean(correct),
            dimension: safeDimension,
            userAnswer: String(userAnswer || ''),
            correctAnswer: String(correctAnswer || ''),
            source,
            question: String(question || '')
        });

        record.recentAnswers = record.recentAnswers.slice(0, 20);
        this.saveWrongBook();
    };

    Model.addRecycleItem = function(kind, payload, label, batchId = '', { save = true } = {}) {
        const now = Date.now();
        const item = {
            id: makeId('trash'),
            batchId,
            kind,
            label: String(label || '已删除项目'),
            deletedAt: new Date(now).toISOString(),
            expiresAt: now + TRASH_RETENTION_MS,
            payload: deepClone(payload)
        };

        this.recycleBin.unshift(item);
        this.recycleBin = this.recycleBin.slice(0, 300);
        if (save) {
            this.saveRecycleBin();
        }
        return item;
    };

    const originalModelInit = Model.init.bind(Model);
    Model.init = async function() {
        await originalModelInit();

        this.wrongBook =
            (await this.readStorageValue(WRONG_BOOK_KEY)) || {};
        this.recycleBin =
            (await this.readStorageValue(RECYCLE_BIN_KEY)) || [];

        if (!Array.isArray(this.recycleBin)) {
            this.recycleBin = [];
        }

        if (
            !this.wrongBook ||
            typeof this.wrongBook !== 'object' ||
            Array.isArray(this.wrongBook)
        ) {
            this.wrongBook = {};
        }

        let dbChanged = false;
        this.db.forEach(word => {
            if (!word._id) {
                ensureWordId(word);
                dbChanged = true;
            }
        });

        const validWordIds = new Set(
            this.db.map(word => ensureWordId(word))
        );

        let wrongBookChanged = false;

        Object.entries(this.wrongBook).forEach(([wordId, record]) => {
            if (validWordIds.has(wordId)) {
                return;
            }

            const matchedWord = this.db.find(word => {
                if (!record || typeof record !== 'object') {
                    return false;
                }

                return (
                    String(word.word || '') === String(record.word || '') &&
                    (word.lang || 'ja') === (record.lang || 'ja') &&
                    (
                        !record.folder ||
                        word.folder === record.folder
                    )
                );
            });

            if (matchedWord) {
                const nextId = this.getWordId(matchedWord);

                if (!this.wrongBook[nextId]) {
                    this.wrongBook[nextId] = {
                        ...record,
                        wordId: nextId
                    };
                }
            }

            // An unmatched word may belong to an unloaded language. Retain the
            // record unless it was actually remapped to a known word.
            if (matchedWord) {
                delete this.wrongBook[wordId];
                wrongBookChanged = true;
            }
        });

        this.cleanupRecycleBin();

        if (dbChanged) {
            await this.saveDB();
        }

        if (wrongBookChanged) {
            await this.saveWrongBook();
        }
    };

    const originalSaveDB = Model.saveDB.bind(Model);
    Model.saveDB = function() {
        this.db.forEach(word => ensureWordId(word));
        return originalSaveDB();
    };

    const originalSaveAllUserData =
        Model.saveAllUserData.bind(Model);
    Model.saveAllUserData = async function() {
        await originalSaveAllUserData();
        await Promise.all([
            this.saveWrongBook(),
            this.saveRecycleBin()
        ]);
    };

    const originalCheckFilter = Model.checkFilter.bind(Model);
    Model.checkFilter = function(word, filterName) {
        if (!String(filterName || '').startsWith('virtual_wrong_')) {
            return originalCheckFilter(word, filterName);
        }
        const record = this.getWrongRecord(word, false);
        const hasActiveWrong = Boolean(
            record &&
            record.totalWrong > 0 &&
            record.status !== 'resolved'
        );

        if (filterName === 'virtual_wrong_all') {
            return hasActiveWrong;
        }

        if (filterName === 'virtual_wrong_spell') {
            return hasActiveWrong && record.dimensions.spell > 0;
        }

        if (filterName === 'virtual_wrong_listening') {
            return hasActiveWrong && record.dimensions.listening > 0;
        }

        if (filterName === 'virtual_wrong_reading') {
            return hasActiveWrong && record.dimensions.reading > 0;
        }

        if (filterName === 'virtual_wrong_meaning') {
            return hasActiveWrong && record.dimensions.meaning > 0;
        }

        if (filterName === 'virtual_wrong_repeated') {
            return record?.status === 'repeated';
        }

        if (filterName === 'virtual_wrong_resolved') {
            return record?.status === 'resolved';
        }

        return originalCheckFilter(word, filterName);
    };

    ZhongriHooks.on('wordbank:filtered', ({ currentFilter } = {}) => {
        if (!String(currentFilter).startsWith('virtual_wrong_')) {
            return;
        }

        const words = Model.state.filteredDb;
        const weight = {
            repeated: 4,
            new: 3,
            reinforcing: 2,
            resolved: 1
        };

        words.sort((a, b) => {
            const aRecord = Model.getWrongRecord(a.w, false) || {};
            const bRecord = Model.getWrongRecord(b.w, false) || {};
            const statusDiff =
                (weight[bRecord.status] || 0) -
                (weight[aRecord.status] || 0);

            if (statusDiff) {
                return statusDiff;
            }

            return (
                (bRecord.totalWrong || 0) -
                (aRecord.totalWrong || 0)
            );
        });
    });

    const ensureWrongBookOptions = () => {
        const select = View.getEl('wb-folder-filter');

        if (!select) {
            return;
        }

        const options = [
            ['智能错题本', 'virtual_wrong_all'],
            ['错题 · 拼写', 'virtual_wrong_spell'],
            ['错题 · 听力', 'virtual_wrong_listening'],
            ['错题 · 读音', 'virtual_wrong_reading'],
            ['错题 · 释义', 'virtual_wrong_meaning'],
            ['错题 · 反复出错', 'virtual_wrong_repeated'],
            ['错题 · 已解决', 'virtual_wrong_resolved']
        ];

        const insertBefore = Array.from(select.options).find(option => {
            return option.value === 'virtual_cleared';
        });

        options.forEach(([label, value]) => {
            if (select.querySelector(`option[value="${value}"]`)) {
                return;
            }

            const option = new Option(label, value);

            if (insertBefore) {
                select.insertBefore(option, insertBefore);
            } else {
                select.add(option);
            }
        });
    };

    const updateWrongToolbar = () => {
        const select = View.getEl('wb-folder-filter');
        const toolbar = View.getEl('wrongbook-toolbar');
        const count = View.getEl('wrongbook-count');

        if (!select || !toolbar || !count) {
            return;
        }

        const isWrong = String(select.value).startsWith('virtual_wrong_');
        toolbar.hidden = !isWrong;

        if (!isWrong) {
            return;
        }

        const amount = Model.db.filter(word => {
            return (
                (word.lang || 'ja') === Model.state.currentLangMode &&
                Model.checkFilter(word, select.value)
            );
        }).length;

        count.textContent = `${amount} 词`;
    };

    ZhongriHooks.on('wordbank:ui-updated', () => {
        ensureWrongBookOptions();
        updateWrongToolbar();
    });

    const renderWrongSummary = word => {
        const container = View.getEl('dt-wrong-summary');

        if (!container) {
            return;
        }

        const record = Model.getWrongRecord(word, false);

        if (!record || record.totalWrong <= 0) {
            container.hidden = true;
            container.innerHTML = '';
            return;
        }

        const statusText = {
            new: '新错题',
            repeated: '反复出错',
            reinforcing: '正在巩固',
            resolved: '已解决'
        }[record.status] || '待巩固';

        const dimensionText = Object.entries(record.dimensions)
            .filter(([, amount]) => amount > 0)
            .map(([dimension, amount]) => {
                return `${WRONG_DIMENSION_LABELS[dimension] || dimension} ${amount}`;
            })
            .join(' · ');

        const latestWrong = record.recentAnswers.find(item => {
            return !item.correct;
        });

        container.hidden = false;
        container.innerHTML = `
            <div class="dt-wrong-summary-head">
                <span class="material-symbols-rounded">error_med</span>
                <strong>${escapeHTML(statusText)}</strong>
                <span>${record.totalWrong} 次错误</span>
            </div>
            <div class="dt-wrong-summary-body">
                <div>${escapeHTML(dimensionText || '暂无维度明细')}</div>
                ${
                    latestWrong?.userAnswer
                        ? `<small>最近错误答案：${escapeHTML(latestWrong.userAnswer)}</small>`
                        : ''
                }
            </div>
        `;
    };

    ZhongriHooks.on('detail:updated', ({ word } = {}) => {
        if (word) renderWrongSummary(word);
    });

    const resolveStudyDimension = (
        word,
        interaction,
        displayMode = ''
    ) => {
        const isEnglish = word?.lang === 'en';

        if (interaction === 'spell') {
            if (
                isEnglish &&
                Model.state.mode === 'memory-test' &&
                Model.state.mtRound === 2
            ) {
                return 'listening';
            }

            if (
                isEnglish &&
                Model.state.mode === 'rote-learning' &&
                displayMode === 'kana'
            ) {
                return 'listening';
            }

            return isEnglish ? 'spell' : 'reading';
        }

        if (Model.state.mode === 'dual-track') {
            return 'meaning';
        }

        if (Model.state.mode === 'memory-test') {
            const round = Model.state.mtRound;
            const step = Model.state.mtStep;
            if (round === 1) return 'meaning';
            if (round === 2) return isEnglish ? 'listening' : (step === 1 ? 'listening' : 'reading');
            if (round === 3) return step === 1 ? 'meaning' : (isEnglish ? 'spell' : 'reading');
        }

        if (Model.state.mode === 'rote-learning' && ROTE_CORE?.getStep) {
            const descriptor = ROTE_CORE.getStep(
                isEnglish ? 'en' : 'ja',
                displayMode || 'word',
                Model.state.mtStep || 1
            );
            if (descriptor?.dimension) {
                return descriptor.dimension;
            }
        }

        if (displayMode === 'meaning') {
            return interaction === 'choice'
                ? isEnglish
                    ? 'spell'
                    : 'reading'
                : 'meaning';
        }

        if (displayMode === 'kana') {
            return Model.state.mtStep === 1
                ? isEnglish
                    ? 'listening'
                    : 'reading'
                : 'meaning';
        }

        return interaction === 'choice'
            ? 'meaning'
            : isEnglish
                ? 'spell'
                : 'reading';
    };

    const correctAnswerFor = (word, dimension) => {
        if (!word) {
            return '';
        }

        if (dimension === 'meaning') {
            return word.meaning || '';
        }

        if (dimension === 'reading') {
            return word.kana || '';
        }

        return word.word || '';
    };

    const originalFilterResult =
        Controller.processFilterTestResult.bind(Controller);
    Controller.processFilterTestResult = function(isCorrect) {
        if (Model.state.isAnimating) {
            return;
        }
        const word = Model.db[
            Model.state.studyQueue[Model.state.currentIndex]
        ];
        let mode = View.getEl('test-display-select')?.value || 'kana';

        if (word?.lang === 'en' && mode === 'kana') {
            mode = 'word';
        }

        const dimension = {
            word: word?.lang === 'en' ? 'spelling' : 'kanji',
            kana: word?.lang === 'en' ? 'spelling' : 'reading',
            audio: word?.lang === 'en' ? 'listening' : 'reading',
            meaning: 'meaning'
        }[mode] || 'meaning';

        const result = originalFilterResult(isCorrect);

        Model.recordStudyResult({
            word,
            dimension,
            correct: isCorrect,
            userAnswer: isCorrect ? '自评正确' : '自评错误',
            correctAnswer: correctAnswerFor(word, dimension),
            source: 'filter',
            question: '筛选检验'
        });

        // FSRS 只在一次筛选检验完成后记录一次；“忘记/错误”=Again，
        // “认识/正确”=Good。“模糊”仍然只是当前题目的提示步骤，
        // 不在这里提前推进长期复习卡片。
        try {
            Model.recordFsrsReview({
                word,
                dimension,
                rating: isCorrect ? 'good' : 'again',
                source: 'filter'
            });
        } catch (error) {
            console.warn('[FSRS] 筛选复习记录失败', error);
        }

        return result;
    };

    const originalSpellConfirm =
        Controller.handleSpellConfirm.bind(Controller);
    Controller.handleSpellConfirm = function(inputEl, word, displayMode) {
        if (!word || Model.state.isAnimating) {
            return originalSpellConfirm(inputEl, word, displayMode);
        }

        const isEnglish = word.lang === 'en';
        const target = isEnglish
            ? normalizeEnglishSpellText(word.word)
            : String(word.kana || word.word || '').replace(/[【】\[\]()（）\s]/g, '');
        const answer = isEnglish
            ? normalizeEnglishSpellText(EnglishInput.buffer)
            : RomajiEngine.getFinalText().trim();

        let isCorrectSpell = false;
        if (answer) {
            if (isEnglish) {
                isCorrectSpell = answer === target;
            } else {
                const normAnswer = RomajiEngine.toHiragana(answer);
                const candidates = target
                    .split(/[\/／・,，;；]/)
                    .map(part => RomajiEngine.toHiragana(part.replace(/[\u4E00-\u9FFF々〆ヶ]/g, '')))
                    .filter(Boolean);
                isCorrectSpell = candidates.length > 0
                    ? candidates.includes(normAnswer)
                    : normAnswer === RomajiEngine.toHiragana(target);
            }
        }

        const result = originalSpellConfirm(inputEl, word, displayMode);

        if (answer) {
            const dimension = resolveStudyDimension(
                word,
                'spell',
                displayMode
            );

            Model.recordStudyResult({
                word,
                dimension,
                correct: isCorrectSpell,
                userAnswer: answer,
                correctAnswer: target,
                source: 'study',
                question: '键盘拼写'
            });
        }

        return result;
    };

    const originalDtChoice =
        Controller.handleDtChoiceClick.bind(Controller);
    Controller.handleDtChoiceClick = function(button, isCorrect) {
        if (Model.state.isAnimating) {
            return;
        }
        const word = Model.db[
            Model.state.studyQueue[Model.state.currentIndex]
        ];
        const answer =
            button?.querySelector('span:last-child')?.textContent ||
            button?.textContent ||
            '';
        const result = originalDtChoice(button, isCorrect);

        Model.recordStudyResult({
            word,
            dimension: 'meaning',
            correct: isCorrect,
            userAnswer: answer,
            correctAnswer: word?.meaning || '',
            source: 'study',
            question: '往复测验释义选择'
        });

        return result;
    };

    const originalMtChoice =
        Controller.handleMtChoiceClick.bind(Controller);
    Controller.handleMtChoiceClick = function(
        button,
        isCorrect,
        word,
        displayMode
    ) {
        if (Model.state.isAnimating) {
            return;
        }
        const dimension = resolveStudyDimension(
            word,
            'choice',
            displayMode
        );
        const answer =
            button?.querySelector('span:last-child')?.textContent ||
            button?.textContent ||
            '';
        const result = originalMtChoice(
            button,
            isCorrect,
            word,
            displayMode
        );

        Model.recordStudyResult({
            word,
            dimension,
            correct: isCorrect,
            userAnswer: answer,
            correctAnswer: correctAnswerFor(word, dimension),
            source: 'study',
            question: '循环强记或三轮通关选择题'
        });

        return result;
    };

    Controller.startWrongBookPractice = function() {
        const filter =
            View.getEl('wb-folder-filter')?.value ||
            'virtual_wrong_all';
        const words = Model.db
            .map((word, index) => ({ word, index }))
            .filter(item => {
                return (
                    (item.word.lang || 'ja') ===
                        Model.state.currentLangMode &&
                    Model.checkFilter(item.word, filter)
                );
            });

        if (words.length === 0) {
            showToast('当前错题分类里没有可练习的词');
            return;
        }

        words.sort((a, b) => {
            const aRecord = Model.getWrongRecord(a.word, false) || {};
            const bRecord = Model.getWrongRecord(b.word, false) || {};
            return (
                (bRecord.totalWrong || 0) -
                (aRecord.totalWrong || 0)
            );
        });

        const selected = words.slice(0, 20);
        Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
        Model.state.isAnimating = false;
        Model.state.mode = 'dual-track';
        Model.state.isWrongBookPractice = true;
        Model.state.currentIndex = 0;
        Model.state.dtWordAppearanceMap = {};
        Model.state.currentWordFailed = false;
        Model.state.comboCount = 0;
        Model.state.maxProgressSeen = 0;
        Model.state.uniqueWordCount = selected.length;
        Model.state.studyQueue = [];

        selected.forEach(item => {
            Model.state.dtWordAppearanceMap[item.index] = 2;
            Model.state.studyQueue.push(item.index, item.index);
        });

        Model.state.studyQueue.sort(() => Math.random() - 0.5);
        Model.state.initialQueueLength = Model.state.studyQueue.length;
        this.beginStudySession({
            mode: 'dual-track',
            label: '智能错题专项',
            totalWords: selected.length,
            groupKey: ''
        });
        View.updateComboBadge();
        View.showPage('study-area');

        const matrix = View.getEl('pixel-matrix');
        if (matrix) {
            matrix.innerHTML = '';
        }

        View.renderStudyCard('none');
        Hardware.vibrate(40);
    };

    /* ---------- 回收站 ---------- */
    const removeWordFromActiveData = (word, index) => {
        const wordId = ensureWordId(word);
        const removedFsrsCards = {};
        if (Model.fsrsCards && typeof Model.fsrsCards === 'object') {
            for (const key of Object.keys(Model.fsrsCards)) {
                if (key.split(':')[1] === wordId) {
                    removedFsrsCards[key] = deepClone(Model.fsrsCards[key]);
                    delete Model.fsrsCards[key];
                }
            }
        }
        const snapshot = {
            word: deepClone(word),
            originalIndex: index,
            starred: Model.stars.includes(wordId),
            clearState: deepClone(Model.mtWordClears[wordId] || null),
            wrongRecord: deepClone(Model.wrongBook[wordId] || null),
            fsrsCards: Object.keys(removedFsrsCards).length > 0 ? removedFsrsCards : null
        };

        Model.db.splice(index, 1);
        Model.stars = Model.stars.filter(item => item !== wordId);
        delete Model.mtWordClears[wordId];
        delete Model.wrongBook[wordId];
        return snapshot;
    };

    const persistAfterWordDelete = async () => {
        await Promise.all([
            Model.saveDB(),
            Model.saveStars(),
            Model.saveClears(),
            Model.saveWrongBook(),
            Model.saveFsrs(),
            Model.saveRecycleBin()
        ]);
        View.updateWordbankUI();
        View.resetWordbankRenderer();
        updateSettingsStats();
        Controller.renderRecycleBin();
    };

    const splitNormalizedExamples = (exampleStr) => {
        let str = String(exampleStr || '').trim();
        if (!str) return [];
        if (str.includes('||') && !str.includes('/')) {
            str = str.replace(/\|\|/g, '/');
        }
        return str
            .split('||')
            .map(example => example.trim())
            .filter(Boolean);
    };

    Controller.restoreTrashItem = async function(itemId, silent = false, options = {}) {
        const { skipPersist = false, restoredExamples = null } = options || {};
        const index = Model.recycleBin.findIndex(item => item.id === itemId);

        if (index < 0) {
            if (!silent) {
                showToast('这条内容已经不在回收站中');
            }
            return false;
        }

        const item = Model.recycleBin[index];
        let restoredExampleWord = null;
        const targetLang = item.kind === 'word'
            ? item.payload?.word?.lang
            : item.payload?.lang;

        if (item.kind === 'word') {
            if (
                item.payload?.word?.builtIn === true &&
                (targetLang === 'en' || targetLang === 'ja') &&
                !Model.builtInLoadOrder.includes(targetLang)
            ) {
                await Model.ensureBuiltInLanguage(targetLang);
            }
            const snapshot = item.payload;
            const word = deepClone(snapshot.word);

            if (word.builtIn === true) {
                const canonical = Model.builtInWords.find(entry => {
                    return (
                        Model.getWordIdentity(entry, true) ===
                        Model.getWordIdentity(word, true)
                    );
                });

                if (canonical) {
                    word._id = Model.getWordId(canonical);
                    word.builtIn = true;
                }
            }

            ensureWordId(word);

            if (Model.db.some(existing => existing._id === word._id)) {
                Model.recycleBin.splice(index, 1);
                if (!skipPersist) {
                    await Model.saveRecycleBin();
                }
                return false;
            }

            if (Model.state.batchMode) {
                Model.state.batchMode = false;
                Model.state.manageMode = false;
                Model.state.selectedSet.clear();
            }
            if (document.getElementById('edit-overlay')?.classList.contains('active')) {
                window.toggleModal('edit-overlay', false);
            }
            if (document.getElementById('detail-overlay')?.classList.contains('active')) {
                window.toggleModal('detail-overlay', false);
            }

            if (word.folder && !isValidFolderName(word.folder)) {
                word.folder = '默认词库';
            }

            if (word.folder && isValidFolderName(word.folder) && !Model.folders.includes(word.folder)) {
                Model.folders.push(word.folder);
                Model.folderLangs[word.folder] = word.lang === 'en' ? 'en' : 'ja';
            }

            const targetIndex = Math.min(
                Math.max(Number(snapshot.originalIndex) || 0, 0),
                Model.db.length
            );
            Model.db.splice(targetIndex, 0, word);

            const wordId = Model.getWordId(word);

            if (snapshot.starred && !Model.stars.includes(wordId)) {
                Model.stars.push(wordId);
            }

            if (snapshot.clearState) {
                Model.mtWordClears[wordId] = deepClone(snapshot.clearState);
            }

            if (snapshot.wrongRecord) {
                Model.wrongBook[word._id] = deepClone(snapshot.wrongRecord);
            }

            if (snapshot.fsrsCards && typeof snapshot.fsrsCards === 'object') {
                if (!Model.fsrsCards || typeof Model.fsrsCards !== 'object') {
                    Model.fsrsCards = {};
                }
                Object.entries(snapshot.fsrsCards).forEach(([cardKey, cardVal]) => {
                    if (cardVal && typeof cardVal === 'object') {
                        Model.fsrsCards[cardKey] = deepClone(cardVal);
                    }
                });
            }
        } else if (item.kind === 'example') {
            const payload = item.payload;
            const findTargetWord = () => (
                Model.db.find(entry => entry._id === payload.wordId) ||
                Model.db.find(entry => {
                    return (
                        entry.word === payload.word &&
                        (entry.lang || 'ja') === (payload.lang || 'ja')
                    );
                })
            );
            let word = findTargetWord();
            if (
                !word &&
                (targetLang === 'en' || targetLang === 'ja') &&
                !Model.builtInLoadOrder.includes(targetLang)
            ) {
                await Model.ensureBuiltInLanguage(targetLang);
                word = findTargetWord();
            }

            if (word) {
                const examples = splitNormalizedExamples(word.example);
                const targetIndex = Math.min(
                    Math.max(Number(payload.originalIndex) || 0, 0),
                    examples.length
                );
                examples.splice(targetIndex, 0, payload.example);
                word.example = examples.join(' || ');
                restoredExampleWord = word;
            } else {
                if (!silent) {
                    showToast('原词条已不存在，无法恢复该例句');
                }
                return false;
            }
        }

        Model.recycleBin.splice(index, 1);
        if (restoredExampleWord && Array.isArray(restoredExamples)) {
            restoredExamples.push(restoredExampleWord);
        }
        if (skipPersist) {
            return true;
        }
        await Model.saveAllUserData();
        View.updateWordbankUI();
        View.resetWordbankRenderer();
        this.renderRecycleBin();
        updateSettingsStats();

        if (restoredExampleWord) {
            const detailOverlay = document.getElementById('detail-overlay');
            if (detailOverlay?.classList.contains('active')) {
                const activeRealIdx = Model.state.detailArray[Model.state.activeDetailIdx];
                const activeDetailWord = Model.db[activeRealIdx];
                if (
                    activeDetailWord &&
                    (
                        activeDetailWord === restoredExampleWord ||
                        activeDetailWord._id === restoredExampleWord._id
                    )
                ) {
                    this.updateDetailContent(activeDetailWord, false);
                }
            }
        }

        if (!silent) {
            showToast('已恢复');
        }

        return true;
    };

    Controller.restoreTrashBatch = async function(itemIds) {
        const restoredExamples = [];
        for (const itemId of itemIds) {
            await this.restoreTrashItem(itemId, true, {
                skipPersist: true,
                restoredExamples
            });
        }

        await Model.saveAllUserData();
        View.updateWordbankUI();
        View.resetWordbankRenderer();
        this.renderRecycleBin();
        updateSettingsStats();

        if (restoredExamples.length > 0) {
            const detailOverlay = document.getElementById('detail-overlay');
            if (detailOverlay?.classList.contains('active')) {
                const activeRealIdx = Model.state.detailArray[Model.state.activeDetailIdx];
                const activeDetailWord = Model.db[activeRealIdx];
                if (
                    activeDetailWord &&
                    restoredExamples.some(
                        w => w === activeDetailWord || w._id === activeDetailWord._id
                    )
                ) {
                    this.updateDetailContent(activeDetailWord, false);
                }
            }
        }

        showToast('已撤销删除');
    };

    Controller.permanentlyDeleteTrashItem = async function(itemId) {
        Model.recycleBin = Model.recycleBin.filter(item => item.id !== itemId);
        await Model.saveRecycleBin();
        this.renderRecycleBin();
        updateSettingsStats();
        showToast('已永久删除');
    };

    Controller.deleteWord = async function(index) {
        const word = Model.db[index];

        if (!word) {
            return;
        }

        this.closeDetailIfOpen();
        const snapshot = removeWordFromActiveData(word, index);
        const trash = Model.addRecycleItem(
            'word',
            snapshot,
            word.word,
            '',
            { save: false }
        );
        await persistAfterWordDelete();
        showActionToast(
            `已移入回收站：${word.word}`,
            '撤销',
            () => this.restoreTrashBatch([trash.id])
        );
    };

    Controller.batchDelete = async function() {
        if (Model.state.selectedSet.size === 0) {
            showToast('请先选择单词');
            return;
        }

        this.closeDetailIfOpen();
        const batchId = makeId('trash_batch');
        const selected = [...Model.state.selectedSet]
            .sort((a, b) => b - a);
        const trashIds = [];

        selected.forEach(index => {
            const word = Model.db[index];
            if (!word) {
                return;
            }

            const snapshot = removeWordFromActiveData(word, index);
            const trash = Model.addRecycleItem(
                'word',
                snapshot,
                word.word,
                batchId,
                { save: false }
            );
            trashIds.push(trash.id);
        });

        Model.state.selectedSet.clear();
        Model.state.batchMode = false;
        Model.state.manageMode = false;
        document
            .querySelectorAll('.wb-manage-overlay')
            .forEach(element => element.classList.remove('active'));
        await Model.saveAllUserData();
        View.updateWordbankUI();
        View.resetWordbankRenderer();
        updateSettingsStats();
        Controller.renderRecycleBin();

        showActionToast(
            `已将 ${trashIds.length} 个词移入回收站`,
            '撤销',
            () => this.restoreTrashBatch([...trashIds].reverse())
        );
    };

    Controller.deleteExample = async function(word, exampleIndex) {
        if (!word) {
            return;
        }

        const examples = splitNormalizedExamples(word.example);
        const example = examples[exampleIndex];

        if (!example) {
            return;
        }

        examples.splice(exampleIndex, 1);
        word.example = examples.join(' || ');
        const trash = Model.addRecycleItem(
            'example',
            {
                wordId: ensureWordId(word),
                word: word.word,
                lang: word.lang || 'ja',
                example,
                originalIndex: exampleIndex
            },
            `${word.word} 的例句`
        );
        await Promise.all([
            Model.saveDB(),
            Model.saveRecycleBin()
        ]);
        this.updateDetailContent(word, false);
        this.renderRecycleBin();
        updateSettingsStats();
        showActionToast(
            '已删除一条例句',
            '撤销',
            () => this.restoreTrashBatch([trash.id])
        );
    };

    const originalRenderExampleBox =
        View.renderExampleBox.bind(View);
    View.renderExampleBox = function(
        exampleString,
        boxId,
        mode = 'normal',
        word = null
    ) {
        const result = originalRenderExampleBox(
            exampleString,
            boxId,
            mode,
            word
        );

        if (boxId !== 'dt-example-box' || !word) {
            return result;
        }

        const box = this.getEl(boxId);
        if (!box) {
            return result;
        }

        box
            .querySelectorAll('.ex-item')
            .forEach((item, index) => {
                if (
                    item.querySelector(
                        '.example-delete-btn'
                    )
                ) {
                    return;
                }

                const actionRow =
                    item.querySelector('.dt-ex-jp');

                if (!actionRow) {
                    return;
                }

                actionRow.classList.add(
                    'has-example-actions'
                );

                const button =
                    document.createElement('button');

                button.type = 'button';
                button.className = 'example-delete-btn';
                button.title = '删除这条例句';
                button.setAttribute(
                    'aria-label',
                    '删除这条例句'
                );
                button.innerHTML =
                    '<span class="material-symbols-rounded">delete_outline</span>';

                button.addEventListener('click', event => {
                    event.stopPropagation();
                    Hardware.vibrate(15);
                    Controller.deleteExample(word, index);
                });

                actionRow.appendChild(button);
            });

        return result;
    };

    Controller.renderRecycleBin = function() {
        Model.cleanupRecycleBin();

        const list = View.getEl('recycle-bin-list');
        const empty = View.getEl('recycle-bin-empty');
        const count = View.getEl('recycle-bin-count');
        const clearButton = View.getEl('btn-clear-recycle-bin');

        if (count) {
            count.textContent = `${Model.recycleBin.length} 项`;
        }

        if (clearButton) {
            clearButton.disabled = Model.recycleBin.length === 0;
        }

        if (!list || !empty) {
            return;
        }

        if (Model.recycleBin.length === 0) {
            list.innerHTML = '';
            empty.hidden = false;
            return;
        }

        empty.hidden = true;
        list.innerHTML = Model.recycleBin
            .map(item => {
                const kindLabelMap = {
                    word: '词汇',
                    example: '例句'
                };
                const kindLabel = Object.hasOwn(kindLabelMap, item.kind)
                    ? kindLabelMap[item.kind]
                    : '项目';
                const daysLeft = Math.max(
                    1,
                    Math.ceil((item.expiresAt - Date.now()) / 86400000)
                );

                return `
                    <article class="recycle-item" data-trash-id="${escapeHTML(item.id)}">
                        <div class="recycle-item-icon">
                            <span class="material-symbols-rounded">${
                                item.kind === 'example'
                                    ? 'format_quote'
                                    : 'dictionary'
                            }</span>
                        </div>
                        <div class="recycle-item-copy">
                            <div class="recycle-item-title">${escapeHTML(item.label)}</div>
                            <div class="recycle-item-meta">
                                ${escapeHTML(kindLabel)} · ${formatRelativeDate(item.deletedAt)} · ${daysLeft} 天后清理
                            </div>
                        </div>
                        <div class="recycle-item-actions">
                            <button type="button" data-trash-action="restore">恢复</button>
                            <button type="button" data-trash-action="delete" class="danger">永久删除</button>
                        </div>
                    </article>
                `;
            })
            .join('');
    };

    Controller.clearRecycleBin = function() {
        if (!Model.recycleBin.length) {
            showToast('回收站已经是空的');
            return;
        }

        showConfirm(
            '清空回收站？',
            '回收站中的词汇和例句将无法恢复。',
            async () => {
                Model.recycleBin = [];
                await Model.saveRecycleBin();
                this.renderRecycleBin();
                updateSettingsStats();
                showToast('回收站已清空');
            },
            { confirmLabel: '清空回收站', danger: true }
        );
    };

    /* ---------- 备份兼容 ---------- */
    const originalBuildBackup =
        Controller.buildBackupPayload.bind(Controller);
    Controller.buildBackupPayload = function(kind = 'manual') {
        const payload = originalBuildBackup(kind);
        payload.backupVersion = Math.max(Number(payload.backupVersion) || 0, 7);
        payload.data.wrongBook = deepClone(Model.wrongBook);
        payload.data.recycleBin = deepClone(Model.recycleBin);
        return payload;
    };

    const originalNormalizeBackup =
        Controller.normalizeBackupPayload.bind(Controller);
    Controller.normalizeBackupPayload = function(rawData) {
        const payload = originalNormalizeBackup(rawData);
        const source = rawData?.data || rawData || {};
        payload.data.wrongBook =
            source.wrongBook && typeof source.wrongBook === 'object'
                ? source.wrongBook
                : {};
        payload.data.recycleBin = Array.isArray(source.recycleBin)
            ? source.recycleBin
            : [];
        return payload;
    };

    const originalApplyBackup =
        Controller.applyBackupPayload.bind(Controller);
    Controller.applyBackupPayload = async function(payload) {
        await originalApplyBackup(payload);
        Model.wrongBook = deepClone(payload.data.wrongBook || {});
        const sanitizedTrash = sanitizeRecycleBinList(payload.data.recycleBin || []);
        Model.recycleBin = deepClone(sanitizedTrash.items);
        await Promise.all([
            Model.saveWrongBook(),
            Model.saveRecycleBin()
        ]);
        this.renderRecycleBin();
        updateSettingsStats();
        const report = {
            invalidFolders: payload._importSanitizeReport?.invalidFolders || 0,
            droppedRecycleItems:
                (payload._importSanitizeReport?.droppedRecycleItems || 0) +
                sanitizedTrash.dropped
        };
        this.lastBackupImportReport = report;
        return report;
    };

    /* ---------- 设置页分组 ---------- */
    const showSettingsSection = sectionName => {
        const home = View.getEl('settings-home');
        const sections = document.querySelectorAll('.settings-section');

        if (home) {
            home.hidden = Boolean(sectionName);
        }

        sections.forEach(section => {
            section.hidden = section.dataset.settingsSection !== sectionName;
        });

        if (sectionName === 'library') {
            Controller.renderRecycleBin();
        }

        updateSettingsStats();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const updateOnlineStatus = () => {
        const status = View.getEl('settings-online-status');
        const detail = View.getEl('settings-online-status-detail');
        const text = navigator.onLine ? '在线' : '离线';

        if (status) {
            status.textContent = text;
            status.dataset.state = navigator.onLine ? 'online' : 'offline';
        }

        if (detail) {
            detail.textContent = text;
        }
    };

    function updateSettingsStats() {
        const wrongCount = View.getEl('settings-wrong-count');
        const trashCount = View.getEl('settings-trash-count');

        if (wrongCount) {
            const currentLang = Model.state.currentLangMode || 'ja';
            wrongCount.textContent = Model.db.filter(word => {
                if ((word.lang || 'ja') !== currentLang) return false;
                const record = Model.getWrongRecord(word, false);
                return Boolean(record && record.totalWrong > 0 && record.status !== 'resolved');
            }).length;
        }

        if (trashCount) {
            trashCount.textContent = Model.recycleBin.length;
        }

        updateOnlineStatus();
    }

    ZhongriHooks.on('nav:switch', ({ targetId } = {}) => {
        if (targetId === 'tab-settings') {
            showSettingsSection('');
        }
    });

    Controller.registerInitExtension('wrongbook-and-settings', async function() {
        ensureWrongBookOptions();
        updateWrongToolbar();
        this.renderRecycleBin();
        updateSettingsStats();

        const actionButton = View.getEl('action-toast-action');
        if (actionButton) {
            actionButton.addEventListener('click', () => {
                const callback = actionToastCallback;
                actionToastCallback = null;
                const toast = View.getEl('action-toast');
                toast?.classList.remove('show');
                setActionToastAccessibility(
                    toast,
                    actionButton,
                    false
                );
                if (actionToastTimer) {
                    window.clearTimeout(actionToastTimer);
                    actionToastTimer = null;
                }
                callback?.();
            });
        }

        View.getEl('btn-start-wrongbook')?.addEventListener('click', () => {
            Hardware.unlockSpeech();
            this.startWrongBookPractice();
        });

        View.getEl('wb-folder-filter')?.addEventListener('change', () => {
            updateWrongToolbar();
        });

        document
            .querySelectorAll('[data-open-settings-section]')
            .forEach(button => {
                button.addEventListener('click', () => {
                    Hardware.playSound('click');
                    Hardware.vibrate(15);

                    showSettingsSection(
                        button.dataset.openSettingsSection
                    );
                });
            });

        document
            .querySelectorAll('[data-settings-back]')
            .forEach(button => {
                button.addEventListener('click', () => {
                    Hardware.playSound('click');
                    Hardware.vibrate(10);

                    showSettingsSection('');
                });
            });

        View.getEl('recycle-bin-list')?.addEventListener('click', event => {
            const button = event.target.closest('[data-trash-action]');
            const item = event.target.closest('[data-trash-id]');

            if (!button || !item) {
                return;
            }

            const itemId = item.dataset.trashId;
            if (button.dataset.trashAction === 'restore') {
                this.restoreTrashItem(itemId);
            } else {
                this.permanentlyDeleteTrashItem(itemId);
            }
        });

        View.getEl('btn-clear-recycle-bin')?.addEventListener('click', () => {
            this.clearRecycleBin();
        });

        const wrongBookToggle = View.getEl('setting-wrongbook-enabled');
        if (wrongBookToggle) {
            wrongBookToggle.checked =
                localStorage.getItem('wrongBookEnabled') !== 'false';
            wrongBookToggle.addEventListener('change', event => {
                localStorage.setItem(
                    'wrongBookEnabled',
                    event.target.checked
                );
                showToast(
                    event.target.checked
                        ? '已开启错题记录'
                        : '已暂停记录新错题'
                );
            });
        }

        window.addEventListener('online', updateOnlineStatus);
        window.addEventListener('offline', updateOnlineStatus);
    });
})();


/* ==========================================
   第五轮：词库级别、难度、标签与数据检查
   ========================================== */
(() => {
    const getFilterStorageKey = (name, lang) => {
        return `wordbank_${name}_${lang === 'en' ? 'en' : 'ja'}`;
    };

    const syncWordbankMetadataFilters = () => {
        const lang = Model.state.currentLangMode === 'en' ? 'en' : 'ja';
        const levelSelect = View.getEl('wb-level-filter');
        const difficultySelect = View.getEl('wb-difficulty-filter');

        if (levelSelect) {
            const saved = localStorage.getItem(
                getFilterStorageKey('level', lang)
            ) || '';

            levelSelect.innerHTML =
                '<option value="">全部级别</option>' +
                (WORD_LEVEL_OPTIONS[lang] || [])
                    .map(level => {
                        return `<option value="${level}">${level}</option>`;
                    })
                    .join('') +
                '<option value="__unassigned__">未分级</option>';

            levelSelect.value = Array.from(levelSelect.options)
                .some(option => option.value === saved)
                    ? saved
                    : '';

            levelSelect.dispatchEvent(
                new Event('facade-update')
            );
        }

        if (difficultySelect) {
            const saved = localStorage.getItem(
                getFilterStorageKey('difficulty', lang)
            ) || '';

            difficultySelect.value = Array.from(
                difficultySelect.options
            ).some(option => option.value === saved)
                ? saved
                : '';

            difficultySelect.dispatchEvent(
                new Event('facade-update')
            );
        }
    };

    ZhongriHooks.on('wordbank:ui-updated', () => {
        syncWordbankMetadataFilters();
    });

    ZhongriHooks.on('wordbank:filtered', () => {
        const levelFilter =
            View.getEl('wb-level-filter')?.value || '';
        const difficultyFilter =
            View.getEl('wb-difficulty-filter')?.value || '';

        Model.state.filteredDb = Model.state.filteredDb.filter(item => {
            const lang = item.w.lang === 'en' ? 'en' : 'ja';
            const level = normalizeWordLevel(item.w.level, lang);
            const difficulty = normalizeWordDifficulty(
                item.w.difficulty
            );

            const levelMatches =
                !levelFilter ||
                (levelFilter === '__unassigned__'
                    ? !level
                    : (level === levelFilter || (Array.isArray(item.w.tags) && item.w.tags.includes(levelFilter))));

            const difficultyMatches =
                !difficultyFilter ||
                (difficultyFilter === '__unassigned__'
                    ? difficulty === 0
                    : difficulty === Number(difficultyFilter));

            return levelMatches && difficultyMatches;
        });
    });

    ZhongriHooks.on('detail:updated', ({ word } = {}) => {
        const meta = View.getEl('dt-meta');
        if (meta && word) {
            meta.innerHTML = getWordMetadataHTML(word, {
                showUnassigned: true,
                includeTags: true,
                specialTagLimit: 2
            });
        }
    });

    Controller.renderVocabularyAudit = function(report) {
        const resultBox = View.getEl('library-audit-result');
        const summary = View.getEl('library-audit-summary');
        const issueList = View.getEl('library-audit-issues');

        if (!resultBox || !summary || !issueList) {
            return;
        }

        resultBox.hidden = false;
        resultBox.dataset.state = report.passed
            ? (report.warnings.length ? 'warning' : 'ok')
            : 'error';

        summary.innerHTML = `
            <div class="library-audit-score">
                <span class="material-symbols-rounded">
                    ${report.passed ? 'verified' : 'error_med'}
                </span>
                <div>
                    <strong>
                        ${report.passed ? '没有阻断问题' : `${report.errors.length} 个必须修复的问题`}
                    </strong>
                    <small>
                        共 ${report.total} 词 · 日语 ${report.japanese} · 英语 ${report.english} · 内置 ${report.builtIn} · 提醒 ${report.warnings.length}
                    </small>
                </div>
            </div>
        `;

        const visibleIssues = report.issues.slice(0, 100);

        issueList.innerHTML = visibleIssues.length
            ? visibleIssues.map(issue => {
                return `
                    <div class="library-audit-issue is-${issue.severity}">
                        <span class="material-symbols-rounded">
                            ${issue.severity === 'error' ? 'cancel' : 'error'}
                        </span>
                        <div>
                            <strong>${escapeHTML(issue.word)}</strong>
                            <small>第 ${issue.index + 1} 条 · ${escapeHTML(issue.message)}</small>
                        </div>
                    </div>
                `;
            }).join('')
            : `
                <div class="library-audit-perfect">
                    <span class="material-symbols-rounded">task_alt</span>
                    当前词库通过完整检查，可以继续扩充。
                </div>
            `;

        if (report.issues.length > 100) {
            issueList.insertAdjacentHTML(
                'beforeend',
                `<div class="library-audit-more">另有 ${report.issues.length - 100} 条问题，请在浏览器控制台查看完整报告。</div>`
            );
        }
    };

    Controller.runVocabularyAudit = async function() {
        try {
            await Model.ensureAllBuiltInLanguages();
        } catch (error) {
            console.warn('[词库检查] 未能载入全部语种，将检查当前已载入词汇', error);
        }
        const report = validateVocabularyData(Model.db);
        this.renderVocabularyAudit(report);

        console.groupCollapsed(
            `[词库检查] ${report.errors.length} 错误 / ${report.warnings.length} 提醒`
        );
        console.table(report.issues);
        console.groupEnd();

        showToast(
            report.passed
                ? (report.warnings.length
                    ? `检查完成：${report.warnings.length} 条提醒`
                    : '词库检查通过')
                : `发现 ${report.errors.length} 个必须修复的问题`
        );
    };

    Controller.registerInitExtension('wordbank-metadata', async function() {
        syncWordbankMetadataFilters();
        this.updateImportMetadataOptions();

        const bindFilter = (id, name) => {
            const select = View.getEl(id);

            if (!select || select.dataset.metaFilterReady === 'true') {
                return;
            }

            select.dataset.metaFilterReady = 'true';
            select.addEventListener('change', () => {
                const lang = Model.state.currentLangMode === 'en'
                    ? 'en'
                    : 'ja';

                localStorage.setItem(
                    getFilterStorageKey(name, lang),
                    select.value
                );

                View.resetWordbankRenderer();
            });
        };

        bindFilter('wb-level-filter', 'level');
        bindFilter('wb-difficulty-filter', 'difficulty');

        View.getEl('btn-run-library-audit')
            ?.addEventListener('click', () => {
                Hardware.vibrate(15);
                this.runVocabularyAudit();
            });

        View.getEl('edit-level')?.addEventListener('change', event => {
            event.target.dispatchEvent(new Event('facade-update'));
        });

        View.getEl('edit-difficulty')?.addEventListener('change', event => {
            event.target.dispatchEvent(new Event('facade-update'));
        });
    });
})();


/* ===== 原生智能学习提醒数据桥 ===== */
(() => {
    if (window.ZhongriReminderData) return;

    const dispatchReminderDataChanged = () => {
        window.dispatchEvent(
            new CustomEvent('zhongri-study-data-changed')
        );
    };

    ZhongriHooks.on('study:data-changed', dispatchReminderDataChanged);

    window.ZhongriReminderData = Object.freeze({
        getSnapshot() {
            const language = Model.getCurrentLang();
            const wordById = new Map();
            for (const word of (Model.db || [])) {
                wordById.set(Model.getWordId(word), word);
            }
            const loadedLangs = new Set(Model.builtInLoadOrder || []);
            const cards = Object.entries(Model.fsrsCards || {})
                .map(([key, card]) => {
                    if (!card?.due) return null;
                    const parts = key.split(':');
                    const cardLang = parts[0] === 'en' ? 'en' : 'ja';
                    const wordId = parts[1];
                    const word = wordById.get(wordId) || null;
                    if (!word) {
                        if (loadedLangs.has(cardLang)) {
                            return null;
                        }
                        if (Model.wordOverrides?.[wordId]?._deleted === true) {
                            return null;
                        }
                    }
                    return {
                        due: card.due,
                        dimension: parts.slice(2).join(':'),
                        lang: word ? (word.lang || cardLang) : cardLang
                    };
                })
                .filter(Boolean);

            const studyDates = Model.getStudiedDateSet
                ? [...Model.getStudiedDateSet()]
                : [];

            return {
                language,
                cards,
                studyDates,
                streak: Number(Model.calculateStats?.().streak || 0)
            };
        },
        startReview() {
            document
                .getElementById('btn-start-fsrs-review')
                ?.click();
        }
    });
})();



/* ==========================================
   P1-4：同根词族联动
   ========================================== */
(() => {
    const ROOT_NOTES_STORAGE_KEY = 'rootFamilyNotes_v1';

    const safeJsonParse = (raw, fallback) => {
        try {
            const parsed = JSON.parse(raw);
            return parsed ?? fallback;
        } catch (_) {
            return fallback;
        }
    };

    const extractRootKeys = rootsStr => {
        if (!rootsStr) return [];
        const keys = [];
        String(rootsStr).split('-').forEach(part => {
            const m = part.match(/(.+?)\((.+?)\)/);
            const rawToken = m ? m[1] : part;
            String(rawToken || '')
                .split('/')
                .map(s => s.replace(/[^a-zA-Z]/g, '').toLowerCase())
                .filter(s => s.length >= 2)
                .forEach(k => {
                    if (!keys.includes(k)) keys.push(k);
                });
        });
        return keys;
    };

    const getMergedRootFamilyNotes = () => {
        const builtIn = (typeof window !== 'undefined' && window.ZhongriRootFamilyNotes && typeof window.ZhongriRootFamilyNotes === 'object')
            ? window.ZhongriRootFamilyNotes
            : {};
        const userRaw = safeJsonParse(localStorage.getItem(ROOT_NOTES_STORAGE_KEY), {});
        const userNotes = userRaw && typeof userRaw === 'object' && !Array.isArray(userRaw) ? userRaw : {};
        return { ...builtIn, ...userNotes };
    };

    let activeRootFamilyIndices = [];
    let activeRootFamilyLabel = '';

    const rootFamilyApi = {
        extractRootKeys,
        getFamilyNote(rootKey) {
            const notes = getMergedRootFamilyNotes();
            const candidates = String(rootKey || '')
                .split('/')
                .map(s => s.replace(/[^a-zA-Z]/g, '').toLowerCase())
                .filter(Boolean);
            for (const key of candidates) {
                if (notes[key]) return notes[key];
            }
            return null;
        },
        saveUserFamilyNotes(notesMap) {
            if (!notesMap || typeof notesMap !== 'object' || Array.isArray(notesMap)) return 0;
            const prev = safeJsonParse(localStorage.getItem(ROOT_NOTES_STORAGE_KEY), {});
            const merged = { ...(prev && typeof prev === 'object' ? prev : {}), ...notesMap };
            localStorage.setItem(ROOT_NOTES_STORAGE_KEY, JSON.stringify(merged));
            return Object.keys(notesMap).length;
        },
        findFamilyWords(rootKey) {
            const targets = new Set(
                String(rootKey || '')
                    .split('/')
                    .map(s => s.replace(/[^a-zA-Z]/g, '').toLowerCase())
                    .filter(Boolean)
            );
            const familyMeta = this.getFamilyNote(rootKey);
            if (familyMeta && Array.isArray(familyMeta.rootKeys)) {
                familyMeta.rootKeys.forEach(k => {
                    const clean = String(k || '').replace(/[^a-zA-Z]/g, '').toLowerCase();
                    if (clean) targets.add(clean);
                });
            }
            if (targets.size === 0) return [];

            const results = [];
            Model.db.forEach((word, dbIdx) => {
                if (!word || word.lang !== 'en') return;
                const keys = extractRootKeys(word.roots);
                const tagMatched = Array.isArray(word.tags) && word.tags.some(tag => {
                    const cleaned = String(tag || '').replace(/^(?:词根|母词)[：:]\s*/, '').toLowerCase();
                    return targets.has(cleaned);
                });
                const rootMatched = keys.some(k => targets.has(k));
                if (rootMatched || tagMatched) {
                    results.push({ dbIdx, word });
                }
            });
            return results;
        },
        closePanel() {
            const panel = View.getEl('dt-root-family-panel');
            if (panel) panel.hidden = true;
            const rootsEl = View.getEl('dt-roots');
            if (rootsEl) {
                rootsEl.querySelectorAll('.root-capsule.is-selected').forEach(el => el.classList.remove('is-selected'));
            }
            activeRootFamilyIndices = [];
            activeRootFamilyLabel = '';
        },
        openPanel(rootKey, rootLabel = '') {
            const panel = View.getEl('dt-root-family-panel');
            const titleEl = View.getEl('dt-rf-title');
            const countEl = View.getEl('dt-rf-count');
            const noteEl = View.getEl('dt-rf-note');
            const listEl = View.getEl('dt-rf-list');
            const studyBtn = View.getEl('dt-rf-study-btn');
            if (!panel || !listEl) return;

            const matches = this.findFamilyWords(rootKey);
            const familyMeta = this.getFamilyNote(rootKey);
            const activeRealIdx = Model.state.detailArray[Model.state.activeDetailIdx];
            const currentWordObj = Number.isInteger(activeRealIdx)
                ? (Model.db[activeRealIdx] || null)
                : (Model.state.filteredDb[Model.state.activeDetailIdx]?.w || null);
            const currentId = currentWordObj ? Model.getWordId(currentWordObj) : '';

            activeRootFamilyIndices = matches.map(m => m.dbIdx);
            activeRootFamilyLabel = rootLabel || (familyMeta?.title) || rootKey;

            if (titleEl) {
                titleEl.textContent = `同根词族 · ${activeRootFamilyLabel}`;
            }
            if (countEl) {
                countEl.textContent = `${matches.length} 词`;
            }

            const noteText = (currentWordObj && currentWordObj.rootFamilyNote) || familyMeta?.note || '';
            if (noteEl) {
                if (noteText) {
                    noteEl.textContent = noteText;
                    noteEl.hidden = false;
                } else {
                    noteEl.textContent = '';
                    noteEl.hidden = true;
                }
            }

            if (matches.length === 0) {
                listEl.innerHTML = '<div class="dt-rf-empty-state">当前词库中暂无其他同根词条</div>';
            } else {
                listEl.innerHTML = matches.slice(0, 60).map(({ dbIdx, word }) => {
                    const isCurrent = Model.getWordId(word) === currentId;
                    return `<button type="button" class="dt-rf-item${isCurrent ? ' is-current' : ''}" data-db-idx="${dbIdx}">
                        <span class="dt-rf-item-word">${escapeHTML(word.word || '')}</span>
                        <span class="dt-rf-item-mean">${escapeHTML(word.meaning || '')}</span>
                    </button>`;
                }).join('');
            }

            if (studyBtn) {
                studyBtn.disabled = matches.length === 0;
            }

            panel.hidden = false;
            panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        },
        jumpToWord(dbIdx) {
            const word = Model.db[dbIdx];
            if (!word) return;
            Controller.openDetailModal(dbIdx);
        },
        startFamilyStudy(indices = activeRootFamilyIndices, label = activeRootFamilyLabel) {
            const valid = [...new Set(indices)].filter(i => Model.db[i]).slice(0, 20);
            if (!valid.length) return showToast('没有可练习的同根词条');
            if (typeof toggleModal === 'function') {
                toggleModal('detail-overlay', false);
            }
            Model.state.studySessionId = (Model.state.studySessionId || 0) + 1;
            Model.state.isAnimating = false;
            Model.state.mode = 'dual-track';
            Model.state.isWrongBookPractice = false;
            Model.state.currentGroupKey = '';
            Model.state.currentGroupLabel = `同根词族：${label || '英语词根'}`;
            Model.state.currentIndex = 0;
            Model.state.dtWordAppearanceMap = {};
            Model.state.currentWordFailed = false;
            Model.state.comboCount = 0;
            Model.state.maxProgressSeen = 0;
            Model.state.uniqueWordCount = valid.length;
            Model.state.studyQueue = [];
            valid.forEach(idx => {
                Model.state.dtWordAppearanceMap[idx] = 2;
                Model.state.studyQueue.push(idx, idx);
            });
            Model.state.studyQueue.sort(() => Math.random() - 0.5);
            Model.state.initialQueueLength = Model.state.studyQueue.length;
            Controller.beginStudySession({
                mode: 'dual-track',
                label: `同根词族：${label || '英语词根'}`,
                totalWords: valid.length,
                groupKey: ''
            });
            View.updateComboBadge();
            View.showPage('study-area');
            const matrix = View.getEl('pixel-matrix');
            if (matrix) matrix.innerHTML = '';
            View.renderStudyCard('none');
            Hardware.haptic('confirm');
        }
    };

    Controller.rootFamily = rootFamilyApi;

    const bindP1Interactions = () => {
        const dtRoots = View.getEl('dt-roots');
        if (dtRoots && !dtRoots.dataset.rfBound) {
            dtRoots.dataset.rfBound = 'true';
            dtRoots.addEventListener('click', e => {
                const capsule = e.target.closest('.root-capsule.is-clickable');
                if (!capsule) return;
                e.stopPropagation();
                Hardware.playSound('click', { haptic: 'selection' });
                const rootKey = capsule.dataset.rootKey || '';
                const rootLabel = capsule.dataset.rootLabel || rootKey;
                dtRoots.querySelectorAll('.root-capsule.is-selected').forEach(el => el.classList.remove('is-selected'));
                capsule.classList.add('is-selected');
                rootFamilyApi.openPanel(rootKey, rootLabel);
            });
        }

        const rfClose = View.getEl('dt-rf-close');
        if (rfClose && !rfClose.dataset.rfBound) {
            rfClose.dataset.rfBound = 'true';
            rfClose.addEventListener('click', () => rootFamilyApi.closePanel());
        }

        const rfList = View.getEl('dt-rf-list');
        if (rfList && !rfList.dataset.rfBound) {
            rfList.dataset.rfBound = 'true';
            rfList.addEventListener('click', e => {
                const item = e.target.closest('.dt-rf-item');
                if (!item) return;
                Hardware.playSound('click', { haptic: 'selection' });
                rootFamilyApi.jumpToWord(Number(item.dataset.dbIdx));
            });
        }

        const rfStudyBtn = View.getEl('dt-rf-study-btn');
        if (rfStudyBtn && !rfStudyBtn.dataset.rfBound) {
            rfStudyBtn.dataset.rfBound = 'true';
            rfStudyBtn.addEventListener('click', () => rootFamilyApi.startFamilyStudy());
        }

    };

    ZhongriHooks.on('wordbank:ui-updated', () => {
        bindP1Interactions();
    });
    if (typeof document !== 'undefined') {
        bindP1Interactions();
    }
})();

window.onload = () => {
    window.ZhongriAppReady = Promise.resolve(Controller.init());
};


/* Progressive disclosure accordions: interruptible height transitions. */
(() => {
    document.querySelectorAll('.home-progress-details, .checkin-ledger-details').forEach(details => {
        const summary = details.querySelector('summary');
        const content = details.querySelector('.home-sub-progress-group, .checkin-ledger-body');
        if (!summary || !content) return;
        let animation = null;
        let targetOpen = details.open;
        const clear = () => {
            content.style.removeProperty('overflow');
            animation = null;
        };
        summary.addEventListener('click', event => {
            if (isMotionReduced() || event.detail === 0 || typeof content.animate !== 'function') {
                if (animation) {
                    animation.onfinish = null;
                    animation.cancel();
                    clear();
                }
                targetOpen = !details.open;
                return;
            }
            event.preventDefault();
            const startHeight = details.open ? content.getBoundingClientRect().height : 0;
            targetOpen = !targetOpen;
            if (animation) {
                animation.onfinish = null;
                animation.cancel();
            }
            details.open = true;
            content.style.overflow = 'hidden';
            animation = content.animate([
                { height: startHeight + 'px', opacity: targetOpen ? 0.6 : 1 },
                { height: (targetOpen ? content.scrollHeight : 0) + 'px', opacity: targetOpen ? 1 : 0 }
            ], { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
            animation.onfinish = () => {
                details.open = targetOpen;
                clear();
            };
        });
    });
})();
