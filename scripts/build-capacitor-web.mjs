import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');

const runtimeEntries = [
  'index.html',
  'manifest.json',
  'logo.png',
  'style.css',
  'ui-system.css',
  'native-app.css',
  'sw.js',
  'data.js',
  'english-data.js',
  'wordbank-loader.js',
  'release-info.js',
  'core-utils.js',
  'settings-store.js',
  'motivation-store.js',
  'study-card-viewmodel.js',
  'visible-typing-core.js',
  'haptics.js',
  'rote-learning-core.js',
  'fsrs-scheduler.js',
  'notification-planner.js',
  'root-family-notes-data.js',
  'sync-client.js',
  'app.js',
  'ui-motion.js',
  'wrongbook-trash.js',
  'native-app.js',
  'root-review.js',
  'vendor',
  'wordbanks',
  'reports/root-generation-latest.json'
];

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const entry of runtimeEntries) {
  const targetPath = resolve(dist, entry);
  await mkdir(resolve(targetPath, '..'), { recursive: true });
  await cp(resolve(root, entry), targetPath, {
    recursive: true,
    filter: src => !src.endsWith('material-symbols-icons.json')
  });
}

console.log('Capacitor Web 资源已生成到 dist/');
