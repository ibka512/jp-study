'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

test('F-06: smoke-browser.mjs 使用真实的 data-settings-section="display" 返回按钮并断言返回首页', () => {
    const smokeSrc = fs.readFileSync(path.join(ROOT, 'scripts/smoke-browser.mjs'), 'utf8');
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    assert.match(htmlSrc, /data-settings-section="display"/);
    assert.doesNotMatch(
        smokeSrc,
        /#settings-section-display\b/,
        'smoke-browser.mjs 不应引用不存在的 #settings-section-display 选择器'
    );
    assert.match(
        smokeSrc,
        /\[data-settings-section="display"\]\s+\[data-settings-back\]/,
        'smoke-browser.mjs 应使用 [data-settings-section="display"] [data-settings-back]'
    );
    assert.match(
        smokeSrc,
        /settings-home/,
        'smoke-browser.mjs 点击返回后应验证 #settings-home 已恢复可见'
    );
});

test('F-07: 自动生成工作流在写入 GITHUB_ENV 前先完成参数白名单与格式校验（防止换行注入）', () => {
    const workflows = [
        '.github/workflows/generate-wordbank-examples.yml',
        '.github/workflows/generate-wordbank-roots.yml'
    ];

    for (const rel of workflows) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        const envWriteIdx = src.indexOf("os.environ['GITHUB_ENV']");
        assert.ok(envWriteIdx !== -1, `${rel} 应写入 GITHUB_ENV`);

        // 校验逻辑必须发生在写入 GITHUB_ENV 的同一个/前置位置，而非写在后面的独立 step 里
        const afterEnvWrite = src.slice(envWriteIdx);
        assert.doesNotMatch(
            afterEnvWrite,
            /- name:\s*校验运行参数/,
            `${rel} 不应把参数校验放在写入 GITHUB_ENV 之后`
        );

        const beforeEnvWrite = src.slice(0, envWriteIdx);
        assert.match(
            beforeEnvWrite,
            /raise SystemExit\(/,
            `${rel} 必须在写入 GITHUB_ENV 前执行白名单校验并拒绝非法值`
        );
    }

    const rootReviewWf = fs.readFileSync(
        path.join(ROOT, '.github/workflows/apply-wordbank-root-review.yml'),
        'utf8'
    );
    assert.match(
        rootReviewWf,
        /isinstance\(/,
        'apply-wordbank-root-review.yml 应校验 review 字段为非空字符串'
    );
});
