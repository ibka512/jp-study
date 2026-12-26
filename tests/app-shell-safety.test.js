'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('app.js', 'utf8');
const uiMotion = fs.readFileSync('ui-motion.js', 'utf8');
const wrongbookTrash = fs.readFileSync('wrongbook-trash.js', 'utf8');
const appSources = `${app}\n${uiMotion}\n${wrongbookTrash}`;
const index = fs.readFileSync('index.html', 'utf8');
const serviceWorker = fs.readFileSync('sw.js', 'utf8');
const styles = fs.readFileSync('style.css', 'utf8');
const uiStyles = fs.readFileSync('ui-system.css', 'utf8');
const logo = fs.readFileSync('logo.png');

assert.match(
    app,
    /document\.getElementById\('dialog-title'\)\.textContent\s*=/
);
assert.match(
    app,
    /window\.showConfirm\s*=\s*\([^)]*allowHTML\s*=\s*false/
);
assert.match(
    app,
    /确定要删除「\$\{filter\}」吗？[\s\S]*?默认词库「\$\{mainFallbackFolder\}」。/
);
assert.doesNotMatch(
    app,
    /删除「\$\{escapeHTML\(filter\)\}」/
);
assert.match(index, /updateViaCache:\s*['"]none['"]/);
assert.match(index, /registration\.update\(\)/);
assert.match(index, /zhongri-update-ready/);

// 前端 AI 与 MathJax 已彻底移除
assert.doesNotMatch(index, /mathjax/i);
assert.doesNotMatch(appSources, /mathjax/i);
assert.doesNotMatch(serviceWorker, /mathjax/i);
assert.doesNotMatch(index, /tab-ai-history|ai-sheet-overlay|ai-preset-overlay|ai-quiz-overlay|ai-word-collector-overlay|setting-ai-key/);
assert.doesNotMatch(appSources, /openAISheet|renderAIHistory|readDeepSeekTextStream|deepseekApiKey|AI_CHAT_PRESETS|_startAIQuiz/);

assert.match(app, /HAPTICS\.install\(\)/);
assert.match(app, /'diagnostic',[\s\S]*\{ force: true \}/);
assert.match(app, /Hardware\.playSound\('click', \{ haptic: false \}\)/);
assert.match(index, /id="setting-haptics-enabled"/);
assert.match(index, /data-haptic="none"/);
assert.match(index, /id="settings-app-version"/);
assert.match(index, /id="settings-app-published"/);
assert.match(index, /wordbank-loader\.js/);
assert.match(
    index,
    /智能跳过已亮维度[\s\S]*?<div class="setting-item"/
);

assert.match(serviceWorker, /request\.mode === ['"]navigate['"]/);
assert.match(serviceWorker, /NETWORK_FIRST_ASSETS/);
assert.match(serviceWorker, /staleWhileRevalidate/);
assert.match(serviceWorker, /WORD_BANK_BASE_URL/);
assert.match(serviceWorker, /event\.request\.method !== ['"]GET['"]/);
assert.doesNotMatch(
    app,
    /kanaRow\)\s*kanaRow\.style\.display\s*=\s*['"]flex['"]/,
    '读音行必须保留网格布局，不能压缩进度轨道'
);
assert.match(app, /classList\.toggle\('has-progress', Number\(percent\) > 0\)/);
assert.match(styles, /\.home-sub-progress-track > div\.has-progress\s*\{\s*min-width:\s*3px/);
assert.match(styles, /\.wb-card\.is-english-word\.is-word-long\s*\.wb-c-word/);
assert.match(index, /BIZ\+UDPGothic/);
assert.match(index, /family=Literata/);
assert.match(index, /Noto\+Serif\+JP/);
assert.match(uiStyles, /--font-phonetic:/);
assert.match(uiStyles, /--font-title:/);
assert.match(uiStyles, /--font-body:/);
assert.match(uiStyles, /--font-number:/);
assert.match(uiStyles, /--secondary:\s*#345f8c/);
assert.match(uiStyles, /prefers-reduced-motion:\s*reduce/);
assert.match(
    uiStyles,
    /#wb-grid \.wb-card\.is-english-word \.wb-c-word[\s\S]*?font-family:\s*var\(--font-word-en\)\s*!important/
);
assert.match(app, /const syncModalAccessibility = \(overlay, isOpen\) =>/);
assert.match(app, /overlay\.removeAttribute\('inert'\)/);
assert.match(app, /overlay\.setAttribute\('inert', ''\)/);
assert.match(app, /overlay\.setAttribute\('aria-hidden', 'true'\)/);
assert.match(app, /role',\s*Model\.state\.batchMode[\s\S]*?'checkbox'[\s\S]*?'group'/);
assert.match(app, /card\.setAttribute\([\s\S]*?'aria-checked'/);
assert.match(app, /grid\.addEventListener\('keydown'/);
assert.match(app, /<button type="button" class="wb-c-star btn-wb-star/);
assert.match(app, /<button type="button" class="wb-c-speaker btn-wb-speak/);
assert.match(index, /<button type="button" class="nav-item active"/);
assert.equal(
    (index.match(/class="nav-item(?: active)?"/g) || []).length,
    3,
    '非学习界面应常驻三个主导航入口（学习、词库、设置）'
);
assert.doesNotMatch(index, /id="prompt-visibility"/);
assert.doesNotMatch(appSources, /prompt-visibility/);
assert.doesNotMatch(styles, /prompt-visibility-btn/);
assert.doesNotMatch(index, /分阶段重复强化记忆|连续三轮检验掌握程度|自由翻看，不记录答题结果|正反方向交替检验记忆|先找出已认识的词/);
assert.match(
    index,
    /id="btn-start-filter-test"[\s\S]*?material-symbols-rounded">content_cut</
);
assert.match(index, /<strong>往复检验<\/strong>/);
assert.doesNotMatch(index, /道場|語彙|対話|設定|環境設定|全景語彙|AI対話|道场/);
assert.match(index, /<span class="nav-label">学习<\/span>/);
assert.match(index, /<span class="nav-label">词库<\/span>/);
assert.match(index, /<span class="nav-label">设置<\/span>/);
assert.equal(
    (index.match(/class="kbd-hint home-shortcut-hint">[A-G]</g) || []).length,
    7,
    '首页 A-G 快捷键提示应按输入设备显示'
);
assert.match(uiStyles, /\.home-shortcut-hint\s*\{\s*display:\s*none\s*!important/);
assert.match(
    uiStyles,
    /@media \(hover:\s*hover\) and \(pointer:\s*fine\)[\s\S]*?\.home-shortcut-hint\s*\{[\s\S]*?display:\s*inline-flex\s*!important/
);
assert.doesNotMatch(styles, /content:\s*["']済["']/);
assert.match(styles, /@keyframes checkin-hold-shake/);
assert.match(styles, /\.btn-long-press\.pressing\s*\{[\s\S]*?animation:\s*checkin-hold-shake/);
assert.match(uiStyles, /#dt-star-btn\s*\{[\s\S]*?top:\s*auto\s*!important[\s\S]*?bottom:\s*14px\s*!important/);
assert.match(
    uiStyles,
    /\.speaker-icon,\s*\.star-btn\s*\{[\s\S]*?width:\s*48px/,
    '答题卡的发音与收藏按钮必须保持固定触控宽度'
);
assert.match(
    styles,
    /button:not\(\.glass-icon-btn\):not\(\.speaker-icon\):not\(\.star-btn\)/,
    '全局按钮规则不能覆盖答题卡的图标按钮'
);
assert.doesNotMatch(
    styles,
    /button:not\(\.glass-icon-btn\)(?!:not\(\.speaker-icon\):not\(\.star-btn\))/
);
assert.doesNotMatch(
    uiStyles,
    /button:not\(\.glass-icon-btn\)(?!:not\(\.speaker-icon\):not\(\.star-btn\))/
);
assert.equal(
    (appSources.match(/Controller\.registerInitExtension\(/g) || []).length,
    2,
    '附加功能应通过初始化扩展注册，不能反复覆盖 Controller.init'
);
assert.doesNotMatch(appSources, /Controller\.init\s*=\s*async function/);
assert.doesNotMatch(app, /getEl\(['"]mt-warning['"]\)/);
assert.doesNotMatch(app, /fsrs-rating-\$\{rating\}/);
assert.doesNotMatch(app, /study-feedback-mark/);
assert.doesNotMatch(styles, /study-feedback-mark|@keyframes study-stamp/);
assert.doesNotMatch(uiStyles, /study-feedback-mark/);
assert.doesNotMatch(
    app,
    /getEl\(['"](?:db-total-count|total-days|streak-days)['"]\)/
);
assert.match(uiStyles, /#detail-prev\s*\{\s*left:\s*-8px\s*!important/);
assert.match(uiStyles, /#detail-next\s*\{\s*right:\s*-8px\s*!important/);
assert.match(
    uiStyles,
    /@media \(max-width:\s*760px\), \(pointer:\s*coarse\)[\s\S]*?backdrop-filter:\s*none\s*!important/
);
assert.match(app, /class="wb-meta-row"/);
assert.doesNotMatch(app, /if \(didRender !== false\)\s*\{\s*decorateWordbankCards\(\)/);
assert.match(index, /id="root-review-overlay"[\s\S]*?aria-hidden="true" inert/);
assert.match(
    fs.readFileSync('root-review.js', 'utf8'),
    /root-review-overlay'\)\.setAttribute\('inert', ''\)/
);
assert.ok(
    index.indexOf('notification-planner.js') < index.indexOf('native-app.js'),
    '提醒规划器必须先于原生提醒桥加载'
);
assert.match(index, /id="setting-study-reminder-mode"/);
assert.match(index, /id="setting-study-reminder-exact"/);
assert.match(index, /name="study-reminder-weekday"/);
assert.match(serviceWorker, /SKIP_WAITING/);
const localAssetsBlock = serviceWorker.match(/\/\/ @sync-shell-assets:local:start[\s\S]*?\/\/ @sync-shell-assets:local:end/)[0];
assert.match(localAssetsBlock, /'\.\/wordbanks\/assets\.js'/);
assert.match(localAssetsBlock, /'\.\/wordbanks\/finalize\.js'/);
assert.match(localAssetsBlock, /'\.\/wordbanks\/ja-001\.js'/);
assert.match(localAssetsBlock, /'\.\/wordbanks\/en-001\.js'/);
assert.match(localAssetsBlock, /'\.\/wordbanks\/word-sets\.js'/);
assert.match(index, /<script src="vendor\/idb-keyval\.umd\.js"><\/script>/);
assert.doesNotMatch(index, /idb-keyval@6\/dist\/umd\.js/);
{
    const { createHash } = require('node:crypto');
    const localIdb = fs.readFileSync('vendor/idb-keyval.umd.js');
    assert.equal(
        createHash('sha384').update(localIdb).digest('base64'),
        'WotV0hDwz0BelkTLz9FqRezk+eN54lVOKmyOw6HIcWwvJIu8unb2UFl4mE2Ssfxw',
        '本地 vendor/idb-keyval.umd.js 应通过 SHA-384 校验'
    );
}
assert.match(
    fs.readFileSync('scripts/adapt-android-dist.mjs', 'utf8'),
    /createHash\('sha384'\)[\s\S]*?digest\('base64'\)[\s\S]*?IDB_KEYVAL_SHA384/
);
assert.match(
    app,
    /fsrsCards:\s*rawData\.data\.fsrsCards[\s\S]*?fsrsReviewLogs:\s*Array\.isArray\(rawData\.data\.fsrsReviewLogs\)/
);
assert.match(index, /id="fsrs-reveal-answer"/);
assert.match(app, /fsrsAnswerRevealed:\s*false/);
assert.match(appSources, /word:\s*word\?\.lang === 'en' \? 'spelling' : 'kanji'/);
assert.match(appSources, /dtWordAppearanceMap\[item\.index\]\s*=\s*2/);
assert.match(index, /id="wb-result-count"/);
assert.match(app, /点击或按回车查看详细释义/);
assert.match(app, /folderNameElement\.textContent = folderName/);
assert.doesNotMatch(
    app,
    /<span class="folder-name">\$\{folderName\}<\/span>/
);
assert.match(index, /id="action-toast"[\s\S]*?aria-hidden="true" inert/);
assert.match(appSources, /const setActionToastAccessibility = \(toast, actionBtn, isOpen\) =>/);
assert.match(appSources, /setActionToastAccessibility\(toast, actionBtn, false\)/);
assert.equal(logo.subarray(1, 4).toString('ascii'), 'PNG');
assert.equal(logo.readUInt32BE(16), 512);
assert.equal(logo.readUInt32BE(20), 512);
assert.ok(logo.length < 40 * 1024, 'PWA 图标应保持在 40KB 以内');
assert.match(
    index,
    /id="flash-card"[\s\S]*?class="flash-card-header"[\s\S]*?id="combo-badge"[\s\S]*?class="flash-card-body"[\s\S]*?id="w-word"/,
    '答题卡必须将发音/Combo/收藏放在独立流式顶栏，避免与主词条重叠'
);
assert.doesNotMatch(
    styles,
    /\.combo-badge\s*\{[^}]*position:\s*absolute/,
    'Combo 徽章禁止使用绝对定位，防止在矮屏或横屏比例下遮挡单词'
);

console.log('应用外壳安全检查通过');
