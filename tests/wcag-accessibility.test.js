'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const uiCss = fs.readFileSync(path.join(ROOT, 'ui-system.css'), 'utf8');
const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const uiMotionJs = fs.readFileSync(path.join(ROOT, 'ui-motion.js'), 'utf8');

// ---------------------------------------------------------------------------
// CSS 令牌解析与 WCAG 2.1 / 2.2 相对亮度对比度计算
// ---------------------------------------------------------------------------

function extractRuleVars(cssText, selectorPattern) {
    const vars = {};
    const regex = new RegExp(`${selectorPattern}\\s*\\{([\\s\\S]*?)\\}`, 'g');
    let match;
    while ((match = regex.exec(cssText)) !== null) {
        const body = match[1];
        const declRe = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
        let decl;
        while ((decl = declRe.exec(body)) !== null) {
            vars[decl[1].trim()] = decl[2].trim();
        }
    }
    return vars;
}

function buildThemeTokens({ palette, theme, lang }) {
    const layers = [
        extractRuleVars(uiCss, ':root')
    ];

    if (lang === 'en') {
        layers.push(extractRuleVars(uiCss, 'body\\[data-lang="en"\\]'));
    }
    if (theme === 'dark') {
        layers.push(extractRuleVars(uiCss, 'body\\[data-theme="dark"\\]'));
        if (lang === 'en') {
            layers.push(extractRuleVars(uiCss, 'body\\[data-theme="dark"\\]\\[data-lang="en"\\]'));
        }
    }
    if (palette !== 'washi') {
        layers.push(extractRuleVars(uiCss, `body\\[data-palette="${palette}"\\]`));
        if (lang === 'en') {
            layers.push(extractRuleVars(uiCss, `body\\[data-palette="${palette}"\\]\\[data-lang="en"\\]`));
        }
        if (theme === 'dark') {
            layers.push(extractRuleVars(uiCss, `body\\[data-palette="${palette}"\\]\\[data-theme="dark"\\]`));
            if (lang === 'en') {
                layers.push(extractRuleVars(uiCss, `body\\[data-palette="${palette}"\\]\\[data-theme="dark"\\]\\[data-lang="en"\\]`));
            }
        }
    }

    return Object.assign({}, ...layers);
}

function parseColor(raw, bgRgb = [255, 255, 255]) {
    const value = String(raw || '').trim();
    const hexMatch = value.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (hexMatch) {
        let hex = hexMatch[1];
        if (hex.length === 3) {
            hex = hex.split('').map(c => c + c).join('');
        }
        return [
            parseInt(hex.slice(0, 2), 16),
            parseInt(hex.slice(2, 4), 16),
            parseInt(hex.slice(4, 6), 16)
        ];
    }
    const rgbaMatch = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
    if (rgbaMatch) {
        const r = Number(rgbaMatch[1]);
        const g = Number(rgbaMatch[2]);
        const b = Number(rgbaMatch[3]);
        const a = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
        return [
            r * a + bgRgb[0] * (1 - a),
            g * a + bgRgb[1] * (1 - a),
            b * a + bgRgb[2] * (1 - a)
        ];
    }
    return null;
}

function resolveColor(tokens, tokenName, bgRgb = [255, 255, 255], depth = 0) {
    if (depth > 5) return null;
    const raw = tokens[tokenName];
    if (!raw) return null;
    const varRef = raw.match(/^var\((--[a-zA-Z0-9-]+)\)$/);
    if (varRef) {
        return resolveColor(tokens, varRef[1], bgRgb, depth + 1);
    }
    return parseColor(raw, bgRgb);
}

function relativeLuminance([r, g, b]) {
    const [rl, gl, bl] = [r, g, b].map(channel => {
        const s = channel / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
}

function contrastRatio(rgb1, rgb2) {
    const l1 = relativeLuminance(rgb1);
    const l2 = relativeLuminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const PALETTES = ['washi', 'terracotta', 'swiss'];
const THEMES = ['light', 'dark'];
const LANGS = ['ja', 'en'];

// 核心文本与主操作按钮（所有 12 套配色组合均必须严格达到 WCAG AA >= 4.5:1）
const STRICT_AA_PAIRS = [
    ['主正文 / 卡片底', '--on-surface', '--surface-container', 4.5],
    ['主正文 / 画布底', '--on-surface', '--bg-canvas', 4.5],
    ['次正文 / 卡片底', '--on-surface-variant', '--surface-container', 4.5],
    ['次正文 / 画布底', '--on-surface-variant', '--bg-canvas', 4.5],
    ['辅助文 muted / 卡片底', '--text-muted', '--surface-container', 4.5],
    ['辅助文 muted / 画布底', '--text-muted', '--bg-canvas', 4.5],
    ['主按钮文字 / 主按钮底', '--on-primary', '--primary', 4.5],
    ['主学习卡标题 / 主学习卡底', '--hero-fg', '--hero-bg', 4.5],
    ['主学习卡副文 / 主学习卡底', '--hero-fg-muted', '--hero-bg', 4.5],
    ['正确语义按钮 / 绿底', '--on-accent-green', '--accent-green', 4.5],
    ['错误语义按钮 / 红底', '--on-accent-red', '--accent-red', 4.5],
    ['主色文字 / 卡片底', '--primary', '--surface-container', 4.5],
    ['主色文字 / 主色浅底', '--primary', '--primary-container', 4.5]
];

// 词性卡片与朱砂印组合（记录当前底线，逐步推进到全量 4.5:1）
const POS_AND_SEAL_PAIRS = [
    ['名词词性字 / 名词卡底', '--pos-noun-accent', '--pos-noun-bg'],
    ['动词词性字 / 动词卡底', '--pos-verb-accent', '--pos-verb-bg'],
    ['形容词字 / 形容词卡底', '--pos-adj-accent', '--pos-adj-bg'],
    ['形容动词字 / 形容动词卡底', '--pos-adj-na-accent', '--pos-adj-na-bg'],
    ['副词字 / 副词卡底', '--pos-adv-accent', '--pos-adv-bg'],
    ['代词字 / 代词卡底', '--pos-pronoun-accent', '--pos-pronoun-bg'],
    ['虚词字 / 虚词卡底', '--pos-func-accent', '--pos-func-bg'],
    ['其他词性字 / 其他卡底', '--pos-other-accent', '--pos-other-bg'],
    ['朱砂印文字 / 卡片底', '--seal', '--surface-container'],
    ['朱砂印按钮字 / 朱砂印底', '--on-seal', '--seal']
];

// 全量词性与朱砂印已达到 4.5:1，白名单保持为空，防止未来配色回退
const KNOWN_SUB_AA_DEBT = new Set();

test('WCAG 1.4.3: 全部 12 套配色组合（3 主题 × 日夜 × 日英）核心文字与按钮对比度均达到 4.5:1', () => {
    const failures = [];

    for (const palette of PALETTES) {
        for (const theme of THEMES) {
            for (const lang of LANGS) {
                const combo = `${palette}/${theme}/${lang}`;
                const tokens = buildThemeTokens({ palette, theme, lang });
                const canvasRgb = resolveColor(tokens, '--bg-canvas') || [255, 255, 255];

                for (const [label, fgToken, bgToken, minRatio] of STRICT_AA_PAIRS) {
                    const bgRgb = resolveColor(tokens, bgToken, canvasRgb);
                    const fgRgb = resolveColor(tokens, fgToken, bgRgb || canvasRgb);
                    assert.ok(bgRgb, `${combo} 缺少背景令牌 ${bgToken}`);
                    assert.ok(fgRgb, `${combo} 缺少前景令牌 ${fgToken}`);
                    const ratio = contrastRatio(fgRgb, bgRgb);
                    if (ratio < minRatio) {
                        failures.push(
                            `${combo} [${label}] (${fgToken}=${tokens[fgToken]} on ${bgToken}=${tokens[bgToken]}): ${ratio.toFixed(2)}:1 < ${minRatio}:1`
                        );
                    }
                }
            }
        }
    }

    assert.equal(
        failures.length,
        0,
        `以下核心配色未达到 WCAG AA 4.5:1：\n${failures.join('\n')}`
    );
});

test('WCAG 1.4.3: 全部 12 套配色组合词性卡片与朱砂印均严格达到 4.5:1（零白名单豁免）', () => {
    assert.equal(KNOWN_SUB_AA_DEBT.size, 0, 'KNOWN_SUB_AA_DEBT 白名单应保持为空');
    const failures = [];

    for (const palette of PALETTES) {
        for (const theme of THEMES) {
            for (const lang of LANGS) {
                const combo = `${palette}/${theme}/${lang}`;
                const tokens = buildThemeTokens({ palette, theme, lang });
                const canvasRgb = resolveColor(tokens, '--bg-canvas') || [255, 255, 255];

                for (const [label, fgToken, bgToken] of POS_AND_SEAL_PAIRS) {
                    const bgRgb = resolveColor(tokens, bgToken, canvasRgb);
                    const fgRgb = resolveColor(tokens, fgToken, bgRgb || canvasRgb);
                    assert.ok(bgRgb && fgRgb, `${combo} 无法解析 ${fgToken} / ${bgToken}`);
                    const ratio = contrastRatio(fgRgb, bgRgb);
                    const minRatio = 4.5;
                    if (ratio < minRatio) {
                        failures.push(
                            `${combo} [${label}] (${fgToken}=${tokens[fgToken]} on ${bgToken}=${tokens[bgToken]}): ${ratio.toFixed(2)}:1 < ${minRatio}:1`
                        );
                    }
                }
            }
        }
    }

    assert.equal(
        failures.length,
        0,
        `以下词性/朱砂印配色低于 4.5:1：\n${failures.join('\n')}`
    );
});

test('WCAG 1.4.4 & 3.1.1 / 3.1.2: 页面语种、局部双语 lang 标注与缩放能力合规', () => {
    assert.match(indexHtml, /<html\s+lang="zh-CN"/, 'html 根节点必须声明主语言 lang="zh-CN"');

    const viewportMatch = indexHtml.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i);
    assert.ok(viewportMatch, '必须存在 viewport meta 标签');
    const viewportContent = viewportMatch[1];
    assert.doesNotMatch(
        viewportContent,
        /user-scalable\s*=\s*(?:no|0)/i,
        '禁止禁用用户缩放（违反 WCAG 1.4.4）'
    );
    assert.doesNotMatch(
        viewportContent,
        /maximum-scale\s*=\s*1(?:\.0+)?\b/i,
        '禁止将最大缩放限制为 1.0（违反 WCAG 1.4.4）'
    );

    assert.match(appJs, /this\.getEl\('w-word'\)\.lang\s*=\s*wordLanguage/, '学习卡主词条应动态标注 lang 属性');
    assert.match(appJs, /this\.getEl\('w-kana'\)\.lang\s*=\s*wordLanguage/, '学习卡读音/音标应动态标注 lang 属性');
});

test('WCAG 1.3.1 & 4.1.2 / 4.1.3: 语义地标、实时播报区与纯图标按钮可访问名称完整', () => {
    assert.match(indexHtml, /<header\b[^>]*class="global-header"/, '缺少页面头部 <header> 地标');
    assert.match(indexHtml, /<main\b[^>]*class="app-container"/, '缺少主内容 <main> 地标');
    assert.match(indexHtml, /<nav\b[^>]*id="bottom-nav"[^>]*aria-label=/, '主导航 <nav> 必须具备 aria-label');
    assert.match(indexHtml, /id="sr-announcer"[^>]*aria-live="assertive"/, '缺少读屏实时播报区 #sr-announcer');
    assert.match(indexHtml, /id="toast"[^>]*role="status"/, 'Toast 提示必须声明 role="status"');

    // 检查 index.html 中所有纯图标按钮（内部仅有 material-symbols-rounded 且无可见文字）是否都有 aria-label
    const buttonRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
    const missingLabels = [];
    let match;
    while ((match = buttonRe.exec(indexHtml)) !== null) {
        const attrs = match[1];
        const inner = match[2];
        const visibleText = inner
            .replace(/<span[^>]*class="[^"]*material-symbols-rounded[^"]*"[^>]*>[\s\S]*?<\/span>/g, '')
            .replace(/<[^>]+>/g, '')
            .trim();
        if (!visibleText) {
            const hasAccessibleName = /\baria-label(?:ledby)?\s*=\s*"[^"]+"/i.test(attrs);
            if (!hasAccessibleName) {
                missingLabels.push(match[0].slice(0, 120));
            }
        }
    }

    assert.equal(
        missingLabels.length,
        0,
        `以下纯图标按钮缺少 aria-label（违反 WCAG 4.1.2）：\n${missingLabels.join('\n')}`
    );
});

test('WCAG 2.1.2 / 2.3.3 / 2.4.7 / 2.5.8: 焦点环、弹窗焦点隔离与减少动态效果降级完整', () => {
    // 2.4.7 Focus Visible
    assert.match(uiCss, /:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--primary\)/, '必须保留全局 2px :focus-visible 焦点环');

    // 2.1.2 No Keyboard Trap & modal inert isolation
    assert.match(appJs, /const syncModalAccessibility = \(overlay, isOpen\) =>/, '必须存在统一的弹窗无障碍状态同步函数');
    assert.match(appJs, /overlay\.setAttribute\('inert', ''\)/, '关闭弹窗时必须添加 inert 防止 Tab 穿透');
    assert.match(appJs, /if \(e\.key === 'Tab'\)/, '模态框必须实现 Tab 焦点循环控制');

    // 2.3.3 Animation from Interactions
    assert.match(uiCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'ui-system.css 必须支持 prefers-reduced-motion');
    assert.match(styleCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'style.css 必须支持 prefers-reduced-motion');

    // 2.5.8 Target Size (Minimum >= 24x24px; 核心按钮维持 36px-48px)
    assert.match(uiCss, /\.speaker-icon,\s*\.star-btn\s*\{[^}]*width:\s*48px;[^}]*height:\s*48px;/, '学习卡主图标按钮应维持 48x48px 触控热区');
    assert.match(styleCss, /\.wb-c-star,\s*\.wb-c-speaker\s*\{[^}]*width:\s*36px;[^}]*height:\s*36px;/, '触屏端词库卡片图标按钮应维持 36x36px 触控热区');
});

test('WCAG 2.1.1 & 2.4.1: 跳至主内容链接与自定义可点击组件（bs-facade / dt-ex-jp）键盘操作完整', () => {
    // 2.4.1 Bypass Blocks
    assert.match(
        indexHtml,
        /<a\s+href="#main-container"\s+class="skip-to-content">跳至主内容<\/a>/,
        'index.html 顶部应提供指向 #main-container 的跳至主内容链接'
    );
    assert.match(
        indexHtml,
        /<main\s+class="app-container"\s+id="main-container"\s+tabindex="-1">/,
        '#main-container 应具备 tabindex="-1" 以确保锚点跳转后焦点正确落位'
    );
    assert.match(
        uiCss,
        /\.skip-to-content:focus(?:-visible)?[\s\S]*?opacity:\s*1;/,
        'ui-system.css 应定义 .skip-to-content 聚焦可见样式'
    );

    // 2.1.1 Keyboard: bs-facade
    assert.match(
        uiMotionJs,
        /facade\.addEventListener\('keydown',\s*\(e\)\s*=>\s*\{[\s\S]*?e\.key === 'Enter' \|\| e\.key === ' '[\s\S]*?openSheet\(\);/,
        '.bs-facade 必须支持 Enter / Space 键盘打开底部选择器'
    );

    // 2.1.1 Keyboard: dt-ex-jp
    assert.match(
        appJs,
        /<div class="dt-ex-jp" role="button" tabindex="0" aria-label="朗读例句"/,
        '.dt-ex-jp 必须具备 role="button"、tabindex="0" 与 aria-label'
    );
    assert.match(
        appJs,
        /const exJp = e\.target\?\.closest\?\.\('\.dt-ex-jp'\);[\s\S]*?exJp\.click\(\);/,
        '.dt-ex-jp 必须支持 Enter / Space 键盘触发朗读'
    );
});

test('UI-1 WCAG 2.1.2 & 4.1.2: 分栏详情 .is-split-pane 不声明模态对话框且不启用 Tab 焦点陷阱，Escape 仍可关闭', () => {
    const syncFnMatch = appJs.match(/const syncModalAccessibility = \(overlay, isOpen\) => \{[\s\S]*?\n\};/);
    assert.ok(syncFnMatch, '应存在 syncModalAccessibility 定义');
    const syncFnBody = syncFnMatch[0];

    assert.match(
        syncFnBody,
        /overlay\.classList\.contains\('is-split-pane'\)/,
        'syncModalAccessibility 必须区分 .is-split-pane 非模态分栏'
    );
    assert.match(
        syncFnBody,
        /setAttribute\('role',\s*isSplitPane\s*\?\s*'complementary'\s*:\s*'dialog'\)/,
        '分栏详情打开时 role 应为 complementary，常规弹窗保持 dialog'
    );
    assert.match(
        syncFnBody,
        /if\s*\(isSplitPane\)\s*\{[\s\S]*?overlay\.removeAttribute\('aria-modal'\)/,
        '分栏详情打开时必须移除 aria-modal，避免读屏屏蔽主栏内容'
    );
    assert.match(
        syncFnBody,
        /overlay\.setAttribute\('aria-modal',\s*'true'\)/,
        '非分栏真模态弹窗打开时仍必须设置 aria-modal="true"'
    );

    const keydownStart = appJs.indexOf('Physical Keyboard Integration');
    assert.notEqual(keydownStart, -1, '应存在全局 keydown 处理器');
    const keydownChunk = appJs.slice(keydownStart, keydownStart + 2600);

    assert.match(
        keydownChunk,
        /if\s*\(e\.key === 'Escape'\)[\s\S]*?\.modal-overlay\.active,\s*#root-review-overlay\.active/,
        'Escape 仍须能够关闭包含分栏在内的 .modal-overlay.active'
    );
    assert.match(
        keydownChunk,
        /if\s*\(e\.key === 'Tab'\)[\s\S]*?activeModal[\s\S]*?\.modal-overlay\.active:not\(\.is-split-pane\)/,
        'Tab 焦点陷阱的 activeModal 查询必须排除 .is-split-pane'
    );
});

test('P2-5 UI-4: ui-system.css 覆盖 input[type="url"] 及聚焦态，命令面板列表项具备可见 inset 焦点环', () => {
    assert.match(
        uiCss,
        /input\[type="text"\][\s\S]{0,200}input\[type="url"\][\s\S]{0,120}textarea,\s*select\s*\{/,
        'ui-system.css 全局输入选择器列表必须包含 input[type="url"]'
    );
    assert.match(
        uiCss,
        /input\[type="text"\]:focus[\s\S]{0,220}input\[type="url"\]:focus[\s\S]{0,120}textarea:focus,\s*select:focus\s*\{[^}]*box-shadow:\s*0\s+0\s+0\s+3px\s+var\(--primary-soft\)/,
        'ui-system.css 全局输入聚焦选择器列表必须包含 input[type="url"]:focus'
    );
    assert.match(
        styleCss,
        /\.cmd-palette-item\.is-active,\s*\.cmd-palette-item:focus-visible\s*\{[^}]*background:\s*var\(--surface-subtle\)/,
        '.cmd-palette-item:focus-visible 必须保留 background: var(--surface-subtle)'
    );
    assert.match(
        styleCss,
        /\.cmd-palette-item:focus-visible\s*\{[^}]*box-shadow:\s*inset\s+0\s+0\s+0\s+2px\s+var\(--primary\)/,
        '.cmd-palette-item:focus-visible 必须定义 box-shadow: inset 0 0 0 2px var(--primary)'
    );
});

test('P2-6 UI-5: prefers-reduced-motion 限制全局 transition-duration 且行间注完成反馈压至 250ms 内', () => {
    const rmBlocks = [...uiCss.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\n\}/g)].map(m => m[0]);
    const globalRm = rmBlocks.find(block => block.includes('*::after'));
    assert.ok(globalRm, 'ui-system.css 必须包含全局 prefers-reduced-motion: reduce 规则块');
    const starRule = globalRm.match(/\*,[\s\S]*?\*::after\s*\{([^}]*)\}/);
    assert.ok(starRule, '全局 reduced-motion 块应包含 *, *::before, *::after 规则');
    assert.match(
        starRule[1],
        /transition-duration:\s*0\.01ms\s*!important/,
        '全局 reduced-motion 块必须补齐 transition-duration: 0.01ms !important'
    );
    assert.match(
        globalRm,
        /\.modal-overlay[\s\S]*?transition:\s*opacity\s+120ms\s+ease[\s\S]*?!important/,
        '全局 reduced-motion 块必须保留显式 120ms 淡入放行规则'
    );

    const parseAnimTiming = (selectorRe, label) => {
        const match = styleCss.match(selectorRe);
        assert.ok(match, `style.css 缺少 ${label} 动画规则`);
        const body = match[1];
        const anim = body.match(/animation:\s*[a-zA-Z0-9_-]+\s+(\d+)ms\s+cubic-bezier\([^)]+\)\s+(?:(\d+)ms\s+)?both/);
        assert.ok(anim, `${label} 的 animation 声明格式异常: ${body.trim()}`);
        const duration = Number(anim[1]);
        const delay = anim[2] ? Number(anim[2]) : 0;
        return { duration, delay, total: duration + delay };
    };

    const brace = parseAnimTiming(
        /\.vt-brace-wrap\.is-complete\s+\.vt-brace-rule\s*\{([^}]*)\}/,
        '.vt-brace-wrap.is-complete .vt-brace-rule'
    );
    const lift = parseAnimTiming(
        /#w-meaning\.vt-meaning-lift\s*\{([^}]*)\}/,
        '#w-meaning.vt-meaning-lift'
    );
    const status = parseAnimTiming(
        /#vt-status-row\.vt-status-afterglow\s*\{([^}]*)\}/,
        '#vt-status-row.vt-status-afterglow'
    );

    assert.ok(brace.total <= 250, `vt 括线完成动效总时长应 <= 250ms，当前为 ${brace.duration}ms + ${brace.delay}ms = ${brace.total}ms`);
    assert.ok(lift.total <= 250, `释义轻托动效总时长应 <= 250ms，当前为 ${lift.duration}ms + ${lift.delay}ms = ${lift.total}ms`);
    assert.ok(status.total <= 250, `#vt-status-row 完成余韵总时长应 <= 250ms，当前为 ${status.duration}ms + ${status.delay}ms = ${status.total}ms`);

    // 跟打过程本身的字母级 / 段级动效保持不变
    assert.match(styleCss, /85ms\s+cubic-bezier\(\s*0\.23\s*,\s*1\s*,\s*0\.32\s*,\s*1\s*\)/);
    assert.match(styleCss, /200ms\s+cubic-bezier\(\s*0\.23\s*,\s*1\s*,\s*0\.32\s*,\s*1\s*\)\s+60ms/);
});
