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
