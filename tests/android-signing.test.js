'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');

test('P0-3: configure-android-signing 为 debug 隔离包名与默认签名，且不污染 release 签名与仓库目录', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zhongri-signing-'));
    try {
        const tmpScripts = path.join(tmpDir, 'scripts');
        const tmpAppDir = path.join(tmpDir, 'android', 'app');
        fs.mkdirSync(tmpScripts, { recursive: true });
        fs.mkdirSync(tmpAppDir, { recursive: true });

        const scriptSource = fs.readFileSync(
            path.join(ROOT, 'scripts', 'configure-android-signing.mjs'),
            'utf8'
        );
        const tmpScriptPath = path.join(tmpScripts, 'configure-android-signing.mjs');
        fs.writeFileSync(tmpScriptPath, scriptSource);

        const gradlePath = path.join(tmpAppDir, 'build.gradle');
        fs.writeFileSync(
            gradlePath,
            `android {
    defaultConfig {
        applicationId "com.ibka.zhongri"
    }
    buildTypes {
        debug {
        }
        release {
            minifyEnabled false
        }
    }
}
`
        );

        const env = {
            ...process.env,
            ANDROID_KEYSTORE_PATH: 'release.keystore',
            ANDROID_KEYSTORE_PASSWORD: 'fake-store-password',
            ANDROID_KEY_ALIAS: 'fake-alias',
            ANDROID_KEY_PASSWORD: 'fake-key-password'
        };

        const output = execFileSync(process.execPath, [tmpScriptPath], {
            cwd: tmpDir,
            env,
            encoding: 'utf8'
        });
        assert.match(output, /测试版|独立包名/);

        const updatedGradle = fs.readFileSync(gradlePath, 'utf8');
        const markerIndex = updatedGradle.indexOf('zhongri-release-signing');
        assert.ok(markerIndex !== -1, '应追加 zhongri-release-signing 标记块');

        const appendedBlock = updatedGradle.slice(markerIndex);
        assert.match(appendedBlock, /signingConfigs\s*\{[\s\S]*?release\s*\{/);

        const buildTypesIndex = appendedBlock.indexOf('buildTypes');
        assert.ok(buildTypesIndex !== -1, '追加块中应包含 buildTypes');
        const buildTypesBlock = appendedBlock.slice(buildTypesIndex);

        const debugMatch = buildTypesBlock.match(/debug\s*\{([\s\S]*?)\}/);
        assert.ok(debugMatch, '追加块中应包含 debug buildType');
        assert.doesNotMatch(debugMatch[1], /signingConfigs\.release/, 'debug 不得共用 release 签名');
        assert.match(debugMatch[1], /applicationIdSuffix\s+["']\.debug["']/, 'debug 必须配置 .debug 后缀');

        const releaseMatch = buildTypesBlock.match(/release\s*\{([\s\S]*?)\}/);
        assert.ok(releaseMatch, '追加块中应包含 release buildType');
        assert.match(releaseMatch[1], /signingConfig\s+signingConfigs\.release/, 'release 必须保留 release 签名');

        assert.doesNotMatch(scriptSource, /Debug 与 Release 使用同一个持久密钥/);

        // 二次运行幂等跳过
        const secondOutput = execFileSync(process.execPath, [tmpScriptPath], {
            cwd: tmpDir,
            env,
            encoding: 'utf8'
        });
        assert.match(secondOutput, /跳过/);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    assert.equal(fs.existsSync(path.join(ROOT, 'android')), false, '仓库内不能残留 android/ 目录');
});

test('P0-3: 工作流上传的 debug APK 使用明确测试包名且声明不可覆盖正式版', () => {
    const workflow = fs.readFileSync(
        path.join(ROOT, '.github', 'workflows', 'build-android-app.yml'),
        'utf8'
    );
    assert.match(workflow, /name:\s*zhongri-android-debug-signed-test/);
    assert.doesNotMatch(workflow, /name:\s*zhongri-android-debug\s*$/m);
    assert.match(workflow, /测试版，独立包名，不可覆盖正式版/);
});
