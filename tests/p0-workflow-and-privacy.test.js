'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

test('P0-4: 工作流移除 issues:write 与 gh issue create，使用 -storepass:env、Step Summary 和短期失败日志 artifact', (t) => {
    const workflowPath = path.join(ROOT, '.github', 'workflows', 'build-android-app.yml');
    const workflow = fs.readFileSync(workflowPath, 'utf8');

    assert.doesNotMatch(workflow, /issues:\s*write/);
    assert.doesNotMatch(workflow, /gh\s+issue\s+create/);
    assert.doesNotMatch(workflow, /-storepass\s+"?\$/);
    assert.match(workflow, /-storepass:env\s+ANDROID_KEYSTORE_PASSWORD/);
    assert.match(workflow, /GITHUB_STEP_SUMMARY/);
    assert.match(workflow, /retention-days:\s*3/);

    let hasPyYaml = true;
    try {
        execFileSync('python3', ['-c', 'import yaml'], { stdio: 'ignore' });
    } catch (_) {
        hasPyYaml = false;
    }
    if (!hasPyYaml) {
        t.skip('本机 python3 缺少 PyYAML，跳过 YAML 解析（CI 会安装 pyyaml）');
        return;
    }

    execFileSync(
        'python3',
        [
            '-c',
            'import yaml, sys; data = yaml.safe_load(open(sys.argv[1], encoding="utf-8")); assert isinstance(data, dict) and "jobs" in data',
            workflowPath
        ],
        { cwd: ROOT, encoding: 'utf8' }
    );
});

test('P0-3: 校验脚本不再要求 Debug 使用发布签名，并要求 .debug 隔离包名', () => {
    const verify = fs.readFileSync(
        path.join(ROOT, 'scripts', 'verify-android-project.mjs'),
        'utf8'
    );
    assert.doesNotMatch(verify, /Debug APK 没有使用持久签名/);
    assert.match(verify, /applicationIdSuffix/);
    assert.match(verify, /Debug 仍在使用发布签名/);
});

test('P0-5: docs/ANDROID_BUILD.md 如实披露在线朗读外发并移除过时 DeepSeek 说明', () => {
    const doc = fs.readFileSync(path.join(ROOT, 'docs', 'ANDROID_BUILD.md'), 'utf8');
    assert.doesNotMatch(doc, /DeepSeek/i);
    assert.match(doc, /学习数据只保存在用户本机/);
    assert.match(doc, /Azure/);
    assert.match(doc, /Cloudflare Worker/);
    assert.match(doc, /有道/);
});

test('P0-5: index.html 在语音引擎选项下展示隐私联网提示且保留默认 azure 引擎', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const ttsBlockMatch = html.match(/id="setting-tts-engine"[\s\S]{0,600}/);
    assert.ok(ttsBlockMatch, '应存在 setting-tts-engine 区块');
    const surrounding = html.slice(
        Math.max(0, html.indexOf('data-segmented-for="setting-tts-engine"') - 150),
        html.indexOf('id="setting-tts-engine"') + 400
    );
    assert.match(
        surrounding,
        /在线语音会把当前单词\/例句文本发送到对应服务商；不想联网可切换到本地语音。/
    );

    const SettingsStore = require('../settings-store.js');
    assert.equal(SettingsStore.getSchema().ttsEngine.defaultValue, 'azure');
});
