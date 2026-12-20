#!/usr/bin/env node
/**
 * Auto-synchronizes local shell assets from index.html (Single Source of Truth)
 * into sw.js LOCAL_ASSETS and NETWORK_FIRST_ASSETS.
 *
 * Eliminates manual dual-sync drift (DP8 reverse coupling A_{4,8}, A_{6,8}).
 *
 * Usage:
 *   node scripts/sync-shell-assets.mjs          # update sw.js in place
 *   node scripts/sync-shell-assets.mjs --check  # verify sync without editing
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { WORD_BANK_ASSETS = [] } = require('../wordbanks/assets.js');

const root = resolve(import.meta.dirname, '..');
const htmlPath = resolve(root, 'index.html');
const swPath = resolve(root, 'sw.js');
const checkOnly = process.argv.includes('--check');

const html = readFileSync(htmlPath, 'utf8');

const rawResources = [
  ...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)
]
  .map(match => match[1])
  .filter(url => !url.startsWith('https:') && !url.startsWith('http:') && !url.includes('${'));

const uniqueLocalResources = [];
const seen = new Set();
for (const res of rawResources) {
  const normalized = `./${res.replace(/^\.\//, '')}`;
  if (!seen.has(normalized)) {
    seen.add(normalized);
    uniqueLocalResources.push(normalized);
  }
}

// Resolve zh-ming woff2 path dynamically from vendor/zh-ming.css
let zhMingWoff2 = './vendor/zh-ming-subset.woff2?v=2';
try {
  const zhMingCss = readFileSync(resolve(root, 'vendor/zh-ming.css'), 'utf8');
  const fontMatch = zhMingCss.match(/url\(['"]?([^'")\s]+\.woff2(?:\?[^'")\s]*)?)['"]?\)/);
  if (fontMatch) {
    zhMingWoff2 = `./vendor/${fontMatch[1].replace(/^\.\//, '')}`;
  }
} catch (_error) {}

// Preserve order: core shell files + HTML resources + wordbank manifest/chunks for first-install offline support
const normalizedWordbankAssets = WORD_BANK_ASSETS.map(asset => `./${asset.replace(/^\.\//, '')}`);
const localAssets = ['./', './index.html'];
for (const asset of uniqueLocalResources) {
  if (!localAssets.includes(asset)) {
    localAssets.push(asset);
  }
  if (asset.startsWith('./vendor/zh-ming.css') && !localAssets.includes(zhMingWoff2)) {
    localAssets.push(zhMingWoff2);
  }
}
for (const asset of normalizedWordbankAssets) {
  if (!localAssets.includes(asset)) {
    localAssets.push(asset);
  }
}

// Network-first assets exclude static images, large immutable font binaries, stub data files, and precached wordbanks
const STATIC_CACHE_FIRST_SKIP = new Set([
  './',
  './logo.png',
  './vendor/material-symbols-rounded.woff2',
  zhMingWoff2,
  './data.js',
  './english-data.js',
  ...normalizedWordbankAssets
]);
const networkFirstAssets = localAssets.filter(asset => !STATIC_CACHE_FIRST_SKIP.has(asset));

const formatLocalBlock = () => {
  const lines = localAssets.map((asset, index) => {
    const comma = index < localAssets.length - 1 ? ',' : '';
    return `  '${asset}'${comma}`;
  });
  return `// @sync-shell-assets:local:start\n${lines.join('\n')}\n  // @sync-shell-assets:local:end`;
};

const formatNetworkFirstBlock = () => {
  const lines = networkFirstAssets.map((asset, index) => {
    const comma = index < networkFirstAssets.length - 1 ? ',' : '';
    return `  '${asset}'${comma}`;
  });
  return `// @sync-shell-assets:network-first:start\n${lines.join('\n')}\n  // @sync-shell-assets:network-first:end`;
};

const swContent = readFileSync(swPath, 'utf8');
const localPattern = /\/\/ @sync-shell-assets:local:start[\s\S]*?\/\/ @sync-shell-assets:local:end/;
const netPattern = /\/\/ @sync-shell-assets:network-first:start[\s\S]*?\/\/ @sync-shell-assets:network-first:end/;

if (!localPattern.test(swContent) || !netPattern.test(swContent)) {
  console.error('sw.js 缺少 @sync-shell-assets 标记块，无法自动同步。');
  process.exit(1);
}

const nextSwContent = swContent
  .replace(localPattern, formatLocalBlock())
  .replace(netPattern, formatNetworkFirstBlock());

if (checkOnly) {
  if (nextSwContent !== swContent) {
    console.error('sw.js 资产清单与 index.html 不同步，请运行: npm run sync:assets');
    process.exit(1);
  }
  console.log(`sw.js 资产清单校验通过：共 ${localAssets.length} 项本地资源与 index.html 完全一致`);
  process.exit(0);
}

if (nextSwContent !== swContent) {
  writeFileSync(swPath, nextSwContent, 'utf8');
  console.log(`已自动同步 sw.js 资产清单（共 ${localAssets.length} 项本地资源）`);
} else {
  console.log(`sw.js 资产清单已是最新（共 ${localAssets.length} 项本地资源）`);
}
