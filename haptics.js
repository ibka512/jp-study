(function (root, factory) {
    const api = factory(root);

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }

    root.ZhongriHaptics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
    'use strict';

    const STORAGE_KEY = 'hapticsEnabled';
    const COMPAT_STORAGE_KEY = 'hapticsCompatMode';
    const INTENSITY_STORAGE_KEY = 'hapticsIntensity';
    const DEDUPE_WINDOW_MS = 140;
    const FAST_DEDUPE_WINDOW_MS = 45;
    const COMPAT_GATE_MS = 1050;
    const MAX_DURATION_MS = 2000;

    const INTENSITY_SCALES = Object.freeze({
        light: 0.72,
        standard: 1,
        strong: 1.3
    });
    const TACTILE_PULSE_CAP_MS = 42;

    // X-axis LRA tuned profiles: crisp 8-32ms pulses with 36-56ms clean brake gaps
    // for punchy mechanical "咚咚" knocks without muddy long-buzz tails.
    const PROFILES = Object.freeze({
        key: Object.freeze([8]),
        focus: Object.freeze([10]),
        tap: Object.freeze([12]),
        selection: Object.freeze([15]),
        sheetClose: Object.freeze([14, 38, 8]),
        sheetOpen: Object.freeze([10, 38, 16]),
        cardFlip: Object.freeze([10, 36, 15]),
        navigation: Object.freeze([14, 42, 14]),
        toggle: Object.freeze([12, 42, 18]),
        star: Object.freeze([12, 44, 22]),
        hint: Object.freeze([12, 48, 12]),
        easy: Object.freeze([10, 36, 16]),
        confirm: Object.freeze([16, 44, 24]),
        correct: Object.freeze([14, 44, 24]),
        combo: Object.freeze([14, 40, 18, 40, 26]),
        success: Object.freeze([16, 44, 24]),
        celebration: Object.freeze([16, 44, 20, 44, 30]),
        warning: Object.freeze([22, 52, 22]),
        error: Object.freeze([28, 56, 28]),
        delete: Object.freeze([26, 54, 32]),
        chargeTick: Object.freeze([10]),
        longPress: Object.freeze([18, 46, 28]),
        diagnostic: Object.freeze([36, 75, 36])
    });

    const PRIORITIES = Object.freeze({
        key: 1,
        tap: 1,
        focus: 1,
        chargeTick: 1,
        selection: 2,
        cardFlip: 2,
        navigation: 2,
        sheetOpen: 2,
        sheetClose: 2,
        toggle: 3,
        star: 3,
        confirm: 3,
        hint: 3,
        easy: 4,
        longPress: 4,
        warning: 4,
        correct: 5,
        delete: 5,
        success: 5,
        combo: 6,
        error: 6,
        celebration: 7,
        diagnostic: 8
    });

    const FAST_DEDUPE_TYPES = new Set(['key', 'chargeTick']);

    let installedDocument = null;
    let lastTriggerAt = -Infinity;
    let lastPriority = 0;
    let iosSwitchLabel = null;
    const pendingTimers = new Set();

    const scheduleTimer = (fn, delay) => {
        const setTimer = root.setTimeout || setTimeout;
        const id = setTimer(() => {
            pendingTimers.delete(id);
            try {
                fn();
            } catch (error) {
                console.warn('[Haptics] 定时器回调执行失败', error);
            }
        }, delay);
        pendingTimers.add(id);
        return id;
    };

    const cancelPending = () => {
        const clearTimer = root.clearTimeout || clearTimeout;
        pendingTimers.forEach(id => clearTimer(id));
        pendingTimers.clear();
    };

    const getNativeHaptics = () => {
        try {
            const capacitor = root.Capacitor;
            const plugin = capacitor?.Plugins?.Haptics;

            if (!plugin) {
                return null;
            }

            if (
                typeof capacitor.isNativePlatform === 'function' &&
                !capacitor.isNativePlatform()
            ) {
                return null;
            }

            return plugin;
        } catch (error) {
            console.warn('[Haptics] 读取原生插件失败', error);
            return null;
        }
    };

    const invokeNativeMethod = (plugin, method, arg, onReject) => {
        if (!plugin || typeof plugin[method] !== 'function') {
            return false;
        }
        try {
            const task = plugin[method](arg);
            Promise.resolve(task).catch(error => {
                console.warn(`[Haptics] 原生调用 ${method} 失败`, error);
                if (typeof onReject === 'function') {
                    onReject();
                }
            });
            return true;
        } catch (error) {
            console.warn(`[Haptics] 原生调用 ${method} 异常`, error);
            return false;
        }
    };

    const hasWebVibrateApi = () => {
        return Boolean(
            root.navigator &&
            typeof root.navigator.vibrate === 'function'
        );
    };

    const isIosSafariSwitchSupported = () => {
        if (getNativeHaptics() || hasWebVibrateApi()) {
            return false;
        }
        const nav = root.navigator;
        const doc = root.document;
        if (!nav || !doc || typeof doc.createElement !== 'function') {
            return false;
        }
        const ua = String(nav.userAgent || '');
        const isAppleTouch =
            /iPhone|iPad|iPod/i.test(ua) ||
            (nav.platform === 'MacIntel' && Number(nav.maxTouchPoints || 0) > 1);
        return Boolean(isAppleTouch);
    };

    const triggerIosSwitchHaptic = () => {
        if (!isIosSafariSwitchSupported() || !root.document?.body) {
            return false;
        }
        try {
            if (!iosSwitchLabel || !iosSwitchLabel.isConnected) {
                const label = root.document.createElement('label');
                label.setAttribute('aria-hidden', 'true');
                label.dataset.haptic = 'none';
                label.style.cssText =
                    'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;';
                const input = root.document.createElement('input');
                input.type = 'checkbox';
                input.setAttribute('switch', '');
                input.tabIndex = -1;
                input.dataset.haptic = 'none';
                label.appendChild(input);
                root.document.body.appendChild(label);
                iosSwitchLabel = label;
            }
            iosSwitchLabel.click();
            return true;
        } catch (_error) {
            return false;
        }
    };

    const isSupported = () => {
        return Boolean(
            getNativeHaptics() ||
            hasWebVibrateApi() ||
            isIosSafariSwitchSupported()
        );
    };

    const isEnabled = () => {
        try {
            return root.localStorage?.getItem(STORAGE_KEY) !== 'false';
        } catch (_error) {
            return true;
        }
    };

    const isCompatMode = () => {
        try {
            return root.localStorage?.getItem(COMPAT_STORAGE_KEY) === 'true';
        } catch (_error) {
            return false;
        }
    };

    const setCompatMode = enabled => {
        try {
            root.localStorage?.setItem(
                COMPAT_STORAGE_KEY,
                enabled ? 'true' : 'false'
            );
        } catch (_error) {}
    };

    const getIntensity = () => {
        try {
            const raw = root.localStorage?.getItem(INTENSITY_STORAGE_KEY);
            return Object.prototype.hasOwnProperty.call(INTENSITY_SCALES, raw)
                ? raw
                : 'standard';
        } catch (_error) {
            return 'standard';
        }
    };

    const setIntensity = level => {
        const normalized = Object.prototype.hasOwnProperty.call(INTENSITY_SCALES, level)
            ? level
            : 'standard';
        try {
            root.localStorage?.setItem(INTENSITY_STORAGE_KEY, normalized);
        } catch (_error) {}
        return normalized;
    };

    const scalePatternForIntensity = (normalized, { unscaled = false, capMs = TACTILE_PULSE_CAP_MS } = {}) => {
        if (unscaled) return normalized;
        const scale = INTENSITY_SCALES[getIntensity()] || 1;
        if (scale === 1) return normalized;
        return normalized.map((value, index) => {
            if (index % 2 === 1 || value <= 0) return value;
            return Math.max(6, Math.min(capMs, Math.round(value * scale)));
        });
    };

    const rawBrowserVibrate = arg => {
        if (!hasWebVibrateApi()) {
            return false;
        }
        try {
            const result = root.navigator.vibrate(arg);
            return result !== false;
        } catch (_error) {
            return false;
        }
    };

    const setEnabled = enabled => {
        try {
            root.localStorage?.setItem(
                STORAGE_KEY,
                enabled ? 'true' : 'false'
            );
        } catch (_error) {}

        lastTriggerAt = -Infinity;
        lastPriority = 0;

        if (!enabled) {
            cancelPending();
            if (hasWebVibrateApi()) {
                rawBrowserVibrate(0);
            }
        }
    };

    const normalizePattern = pattern => {
        const source = Array.isArray(pattern) ? pattern : [pattern];
        const normalized = source
            .map(value => Math.max(0, Math.min(MAX_DURATION_MS, Number(value) || 0)))
            .slice(0, 15);

        return normalized.length ? normalized : [0];
    };

    const shouldTrigger = ({ force = false, priority = 1, windowMs = DEDUPE_WINDOW_MS } = {}) => {
        if (!force && !isEnabled()) {
            return false;
        }

        const now = Date.now();
        if (
            !force &&
            now - lastTriggerAt < windowMs &&
            priority <= lastPriority
        ) {
            return false;
        }

        return true;
    };

    const recordTrigger = (priority = 1) => {
        lastTriggerAt = Date.now();
        lastPriority = priority;
    };

    const vibrateInBrowserCompat = normalized => {
        cancelPending();
        const isStopOnly = normalized.every(value => value === 0);
        if (isStopOnly) {
            return rawBrowserVibrate(0);
        }

        const firstDuration = normalized[0];
        if (!firstDuration) {
            return rawBrowserVibrate(0);
        }

        const firstGate = firstDuration <= 1000 ? COMPAT_GATE_MS : firstDuration;
        const accepted = rawBrowserVibrate(firstGate);
        if (!accepted) {
            return false;
        }

        let offset = 0;
        for (let i = 0; i < normalized.length; i += 2) {
            const pulse = normalized[i] || 0;
            const pause = normalized[i + 1] || 0;

            if (i > 0 && pulse > 0) {
                const startAt = offset;
                const gate = pulse <= 1000 ? COMPAT_GATE_MS : pulse;
                scheduleTimer(() => {
                    rawBrowserVibrate(gate);
                }, startAt);
            }

            if (pulse > 0 && pulse <= 1000) {
                const stopAt = offset + pulse;
                scheduleTimer(() => {
                    rawBrowserVibrate(0);
                }, stopAt);
            }

            offset += pulse + pause;
        }

        return true;
    };

    const vibrateInBrowser = (normalized, { compat = isCompatMode() } = {}) => {
        if (!hasWebVibrateApi()) {
            return false;
        }

        const isStopOnly = normalized.every(value => value === 0);
        if (isStopOnly) {
            cancelPending();
            return rawBrowserVibrate(0);
        }

        if (compat && normalized.some((value, idx) => idx % 2 === 0 && value > 0 && value <= 1000)) {
            return vibrateInBrowserCompat(normalized);
        }

        cancelPending();
        return rawBrowserVibrate(
            normalized.length === 1
                ? normalized[0]
                : normalized
        );
    };

    const mapImpactStyle = baseStyle => {
        const intensity = getIntensity();
        if (intensity === 'light') {
            return baseStyle === 'HEAVY' ? 'MEDIUM' : 'LIGHT';
        }
        if (intensity === 'strong') {
            return baseStyle === 'LIGHT' ? 'MEDIUM' : 'HEAVY';
        }
        return baseStyle;
    };

    const runNativeProfile = (type, normalized) => {
        const nativeHaptics = getNativeHaptics();
        if (!nativeHaptics) {
            return false;
        }

        const onReject = () => vibrateInBrowser(normalized);
        if (type === 'celebration') {
            cancelPending();
            const ok = invokeNativeMethod(
                nativeHaptics,
                'impact',
                { style: mapImpactStyle('MEDIUM') },
                onReject
            );
            if (!ok) return false;
            scheduleTimer(() => {
                invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('MEDIUM') });
            }, 64);
            scheduleTimer(() => {
                invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('HEAVY') });
            }, 130);
            return true;
        }
        if (type === 'combo') {
            cancelPending();
            const ok = invokeNativeMethod(
                nativeHaptics,
                'impact',
                { style: mapImpactStyle('LIGHT') },
                onReject
            );
            if (!ok) return false;
            scheduleTimer(() => {
                invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('MEDIUM') });
            }, 56);
            scheduleTimer(() => {
                invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('HEAVY') });
            }, 116);
            return true;
        }
        if (type === 'success' || type === 'correct') {
            return invokeNativeMethod(nativeHaptics, 'notification', { type: 'SUCCESS' }, onReject);
        }
        if (type === 'warning') {
            return invokeNativeMethod(nativeHaptics, 'notification', { type: 'WARNING' }, onReject);
        }
        if (type === 'error' || type === 'delete') {
            return invokeNativeMethod(nativeHaptics, 'notification', { type: 'ERROR' }, onReject);
        }
        if (type === 'diagnostic') {
            cancelPending();
            const ok = invokeNativeMethod(nativeHaptics, 'impact', { style: 'HEAVY' }, onReject);
            if (!ok) return false;
            scheduleTimer(() => {
                invokeNativeMethod(nativeHaptics, 'impact', { style: 'HEAVY' });
            }, 110);
            return true;
        }

        const baseStyle =
            type === 'key' ||
            type === 'tap' ||
            type === 'focus' ||
            type === 'sheetClose' ||
            type === 'easy' ||
            type === 'hint' ||
            type === 'chargeTick'
                ? 'LIGHT'
                : type === 'confirm' || type === 'longPress'
                    ? 'HEAVY'
                    : 'MEDIUM';
        return invokeNativeMethod(
            nativeHaptics,
            'impact',
            { style: mapImpactStyle(baseStyle) },
            onReject
        );
    };

    const vibratePattern = (
        pattern,
        { force = false, priority = 1, compat, windowMs = DEDUPE_WINDOW_MS, unscaled = false } = {}
    ) => {
        const normalized = normalizePattern(pattern);
        const isStopOnly = normalized.every(value => value === 0);
        if (isStopOnly) {
            cancelPending();
            return hasWebVibrateApi() ? rawBrowserVibrate(0) : false;
        }

        if (!isSupported() || !shouldTrigger({ force, priority, windowMs })) {
            return false;
        }

        const scaled = scalePatternForIntensity(normalized, { unscaled });
        const nativeHaptics = getNativeHaptics();
        if (nativeHaptics) {
            const activePulses = scaled.filter(
                (_value, index) => index % 2 === 0
            );
            const peak = Math.max(...activePulses);
            const onReject = () => vibrateInBrowser(scaled, { compat });
            let ok = false;
            if (peak <= 18 && typeof nativeHaptics.impact === 'function') {
                ok = invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('LIGHT') }, onReject);
            } else if (peak <= 35 && typeof nativeHaptics.impact === 'function') {
                ok = invokeNativeMethod(nativeHaptics, 'impact', { style: mapImpactStyle('MEDIUM') }, onReject);
            } else {
                const duration = Math.max(40, Math.min(300, peak));
                ok = invokeNativeMethod(nativeHaptics, 'vibrate', { duration }, onReject);
            }
            if (ok) {
                recordTrigger(priority);
            }
            return ok;
        }

        const accepted = hasWebVibrateApi()
            ? vibrateInBrowser(scaled, { compat })
            : triggerIosSwitchHaptic();

        if (accepted) {
            recordTrigger(priority);
        }
        return accepted;
    };

    const getPattern = type => {
        const profile = PROFILES[type] || PROFILES.tap;
        return [...profile];
    };

    const trigger = (type = 'tap', options = {}) => {
        const safeType = PROFILES[type] ? type : 'tap';
        const priority = options.priority ?? PRIORITIES[safeType];
        const windowMs = options.windowMs ?? (
            FAST_DEDUPE_TYPES.has(safeType)
                ? FAST_DEDUPE_WINDOW_MS
                : DEDUPE_WINDOW_MS
        );
        const triggerOptions = {
            ...options,
            priority,
            windowMs
        };

        if (!isSupported() || !shouldTrigger(triggerOptions)) {
            return false;
        }

        const rawNormalized = normalizePattern(PROFILES[safeType]);
        const scaled = scalePatternForIntensity(rawNormalized, {
            unscaled: safeType === 'diagnostic'
        });

        if (runNativeProfile(safeType, scaled)) {
            recordTrigger(priority);
            return true;
        }

        const accepted = hasWebVibrateApi()
            ? vibrateInBrowser(scaled, { compat: options.compat })
            : triggerIosSwitchHaptic();

        if (accepted) {
            recordTrigger(priority);
        }
        return accepted;
    };

    const triggerChargeTick = (progress = 0) => {
        const ratio = Math.max(0, Math.min(1, Number(progress) || 0));
        const duration = Math.round(8 + ratio * 12); // 8ms -> 20ms crisp LRA crescendo
        return vibratePattern([duration], {
            priority: PRIORITIES.chargeTick,
            windowMs: FAST_DEDUPE_WINDOW_MS
        });
    };

    const triggerLegacy = (pattern, options = {}) => {
        return vibratePattern(pattern, {
            ...options,
            priority: options.priority ?? 1
        });
    };

    const getDiagnostics = () => {
        const isNative = Boolean(getNativeHaptics());
        const hasVibrateApi = hasWebVibrateApi();
        const iosSwitch = isIosSafariSwitchSupported();
        const ua = root.navigator?.userActivation;
        return Object.freeze({
            engine: isNative
                ? 'native'
                : (hasVibrateApi ? 'web' : (iosSwitch ? 'ios-switch' : 'none')),
            isNative,
            hasVibrateApi,
            supported: isSupported(),
            enabled: isEnabled(),
            intensity: getIntensity(),
            compatMode: isCompatMode(),
            userActive: ua ? Boolean(ua.isActive) : null,
            hasBeenActive: ua ? Boolean(ua.hasBeenActive) : null
        });
    };

    const classify = element => {
        if (!element || typeof element.closest !== 'function') {
            return 'tap';
        }

        const explicit = element.closest('[data-haptic]');
        if (explicit?.dataset?.haptic) {
            return explicit.dataset.haptic;
        }

        const control = element.closest(
            'button, a[href], summary, input, select, textarea, label, ' +
            '[role="button"], [tabindex], .nav-item, .book-card, ' +
            '.wb-card, .move-folder-item'
        );

        if (!control) {
            return 'none';
        }

        if (
            control.disabled ||
            control.getAttribute?.('aria-disabled') === 'true'
        ) {
            return 'none';
        }

        if (control.matches?.('.qwerty-key')) {
            return 'key';
        }
        if (control.matches?.('input[type="checkbox"], input[type="radio"]')) {
            return 'toggle';
        }
        if (control.matches?.('summary')) {
            return 'selection';
        }
        if (control.matches?.('select, option')) {
            return 'selection';
        }
        if (control.matches?.('input, textarea, [contenteditable="true"]')) {
            return 'focus';
        }
        if (control.matches?.('.sheet-collapse-btn, [data-sheet-close], #detail-close, #btn-cancel-edit, #btn-cancel-move, #dialog-cancel, #prompt-cancel')) {
            return 'sheetClose';
        }
        if (control.matches?.('.bs-facade')) {
            return 'sheetOpen';
        }
        if (control.matches?.('#btn-prev, #btn-next, #detail-prev, #detail-next')) {
            return 'cardFlip';
        }
        if (
            control.matches?.(
                '.nav-item, [data-settings-back], .settings-back-btn'
            )
        ) {
            return 'navigation';
        }
        if (
            control.matches?.(
                '.danger, .batch-action-danger, ' +
                '[data-trash-action="delete"]'
            )
        ) {
            return 'delete';
        }

        const identity = [
            control.id,
            control.className,
            control.getAttribute?.('aria-label'),
            control.getAttribute?.('title')
        ].filter(Boolean).join(' ').toLowerCase();

        if (/delete|remove|clear|reset|danger|wrong|forget|删除|清空|重置/.test(identity)) {
            return 'warning';
        }
        if (/save|confirm|finish|start|submit|accept|correct|保存|确认|完成|开始/.test(identity)) {
            return 'confirm';
        }
        if (/star|bookmark|收藏/.test(identity)) {
            return 'star';
        }
        if (/select|option|chip|choice|segmented|palette|book-card/.test(identity)) {
            return 'selection';
        }

        return 'tap';
    };

    const install = (documentRef = root.document) => {
        if (!documentRef || installedDocument === documentRef) {
            return false;
        }

        installedDocument = documentRef;

        // Bubble phase so explicit semantic handlers run first without being cancelled
        // or swallowed by generic delegated click/change fallbacks.
        documentRef.addEventListener('click', event => {
            const target = event.target;
            if (!target || target.closest?.('input, select, textarea')) {
                return;
            }
            const label = target.closest?.('label');
            if (label && label.control) {
                return;
            }

            const type = classify(target);
            if (type !== 'none') {
                trigger(type);
            }
        }, false);

        documentRef.addEventListener('change', event => {
            const type = classify(event.target);
            if (type !== 'none') {
                trigger(type);
            }
        }, false);

        documentRef.addEventListener('focusin', event => {
            if (event.target?.matches?.(
                'input:not([type="checkbox"]):not([type="radio"]), ' +
                'textarea, [contenteditable="true"]'
            )) {
                trigger('focus');
            }
        }, true);

        const stopOnHide = () => {
            if (pendingTimers.size > 0) {
                cancelPending();
                if (hasWebVibrateApi()) {
                    rawBrowserVibrate(0);
                }
            }
        };

        documentRef.addEventListener('visibilitychange', () => {
            if (documentRef.hidden) {
                stopOnHide();
            }
        });
        root.addEventListener?.('pagehide', stopOnHide);

        return true;
    };

    return Object.freeze({
        INTENSITY_SCALES,
        PROFILES,
        classify,
        getDiagnostics,
        getIntensity,
        getPattern,
        install,
        isCompatMode,
        isEnabled,
        isSupported,
        setCompatMode,
        setEnabled,
        setIntensity,
        trigger,
        triggerChargeTick,
        triggerLegacy
    });
});
