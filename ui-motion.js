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
