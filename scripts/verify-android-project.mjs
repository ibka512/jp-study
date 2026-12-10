import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = path => readFile(resolve(root, path), 'utf8');
const [manifest, styles, gradle, html, uiSystemCss] = await Promise.all([
  read('android/app/src/main/AndroidManifest.xml'),
  read('android/app/src/main/res/values/styles.xml'),
  read('android/app/build.gradle'),
  read('android/app/src/main/assets/public/index.html'),
  read('android/app/src/main/assets/public/ui-system.css')
]);

const requireMatch = (source, pattern, message) => {
  if (!pattern.test(source)) throw new Error(message);
};

requireMatch(manifest, /android:allowBackup="false"/, 'Android 自动备份仍处于开启状态');
requireMatch(
  manifest,
  /android\.permission\.SCHEDULE_EXACT_ALARM/,
  '缺少精确提醒权限'
);
requireMatch(styles, /zhongri-system-bars-runtime/, '运行期系统栏主题未应用');
requireMatch(styles, /zhongri-system-bars-launch/, '启动期系统栏主题未应用');
requireMatch(gradle, /versionCode\s+(?!1\b)\d+/, 'Android versionCode 没有更新');
requireMatch(gradle, /versionName\s+"(?!1\.0")/, 'Android versionName 没有更新');
requireMatch(html, /vendor\/fonts\/fonts\.css/, 'Android 包未使用本地字体');
requireMatch(html, /vendor\/idb-keyval\.umd\.js/, 'Android 包未使用本地 idb-keyval');
requireMatch(html, /ui-system\.css/, 'Android 首页未引入 ui-system.css');
requireMatch(uiSystemCss, /:root/, 'Android 包中的 ui-system.css 内容异常');

if (/fonts\.googleapis\.com|cdn\.jsdelivr\.net\/npm\/idb-keyval/.test(html)) {
  throw new Error('Android 首页仍包含必须本地化的远程资源');
}

const publicDir = resolve(root, 'android/app/src/main/assets/public');
const localAssets = [
  ...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)
]
  .map(match => match[1].split(/[?#]/)[0])
  .filter(url => url && !/^https?:\/\//i.test(url) && !url.includes('${'));

for (const asset of new Set(localAssets)) {
  const assetPath = resolve(publicDir, asset.replace(/^\.\//, ''));
  try {
    await access(assetPath);
  } catch {
    throw new Error(`Android 资源包缺少首页引用的本地文件：${asset}`);
  }
}

if (process.env.REQUIRE_ANDROID_SIGNING === 'true') {
  requireMatch(gradle, /zhongri-release-signing/, '缺少持久 Android 签名配置');
  requireMatch(
    gradle,
    /buildTypes\s*\{[\s\S]*?release\s*\{[^}]*signingConfig\s+signingConfigs\.release/,
    'Release 没有使用持久签名'
  );
  requireMatch(
    gradle,
    /debug\s*\{[\s\S]*?applicationIdSuffix\s+"\.debug"/,
    'Debug 测试包缺少 .debug 包名后缀'
  );
  if (/debug\s*\{[^}]*signingConfig\s+signingConfigs\.release/.test(gradle)) {
    throw new Error('Debug 仍在使用发布签名，测试包可覆盖正式版');
  }
}

console.log('Android 工程安全、版本、离线资源与签名检查通过');
