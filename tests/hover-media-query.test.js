'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/**
 * 扫描 CSS 词法块，返回所有未处于 `@media (...hover...)` 块内的 `:hover` 规则。
 * 会跳过注释与字符串字面量，并正确追踪嵌套 `@media` / `@supports` 等 at-rule。
 */
function findUngatedHoverRules(cssText) {
    const violations = [];
    const stack = []; // { type: 'media-hover' | 'at-rule' | 'rule', header: string }
    let buf = '';
    let bufStartLine = 1;
    let line = 1;
    let inComment = false;
    let quote = null;

    const isInsideHoverMedia = () => stack.some(entry => entry.type === 'media-hover');

    for (let i = 0; i < cssText.length; i++) {
        const ch = cssText[i];
        const next = cssText[i + 1];

        if (inComment) {
            if (ch === '*' && next === '/') {
                inComment = false;
                i++;
            } else if (ch === '\n') {
                line++;
            }
            continue;
        }

        if (quote) {
            if (ch === '\\') {
                i++;
            } else if (ch === quote) {
                quote = null;
            } else if (ch === '\n') {
                line++;
            }
            buf += ch;
            continue;
        }

        if (ch === '/' && next === '*') {
            inComment = true;
            i++;
            continue;
        }

        if (ch === '"' || ch === "'") {
            quote = ch;
            buf += ch;
            continue;
        }

        if (ch === '\n') {
            line++;
            buf += ch;
            continue;
        }

        if (ch === '{') {
            const header = buf.trim().replace(/\s+/g, ' ');
            const isAtRule = header.startsWith('@');
            const isHoverMedia = /^@media\b/i.test(header) && /\(\s*hover\s*:\s*hover\s*\)/i.test(header);
            if (!isAtRule && /:hover\b/.test(header) && !isInsideHoverMedia()) {
                violations.push({ line: bufStartLine, selector: header });
            }
            stack.push({
                type: isHoverMedia ? 'media-hover' : (isAtRule ? 'at-rule' : 'rule'),
                header
            });
            buf = '';
            bufStartLine = line;
            continue;
        }

        if (ch === '}') {
            stack.pop();
            buf = '';
            bufStartLine = line;
            continue;
        }

        if (ch === ';') {
            buf = '';
            bufStartLine = line;
            continue;
        }

        if (!buf.trim()) {
            bufStartLine = line;
        }
        buf += ch;
    }

    return violations;
}

test('UI-2: style.css 中所有 :hover 规则必须包裹在 @media (hover: hover) 块内', () => {
    const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    const violations = findUngatedHoverRules(css);
    assert.equal(
        violations.length,
        0,
        `style.css 发现 ${violations.length} 条未隔离的 :hover 规则：\n` +
            violations.map(v => `  L${v.line}: ${v.selector}`).join('\n')
    );
});

test('UI-2: ui-system.css 中所有 :hover 规则必须包裹在 @media (hover: hover) 块内', () => {
    const css = fs.readFileSync(path.join(ROOT, 'ui-system.css'), 'utf8');
    const violations = findUngatedHoverRules(css);
    assert.equal(
        violations.length,
        0,
        `ui-system.css 发现 ${violations.length} 条未隔离的 :hover 规则：\n` +
            violations.map(v => `  L${v.line}: ${v.selector}`).join('\n')
    );
});
