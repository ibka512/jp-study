const CACHE_PREFIX = 'zhongri-';
const CACHE_NAME = 'zhongri-wordbank-tw-v24';
const WORDBANK_CACHE_NAME = 'zhongri-wordbanks-runtime-v1';
const LOCAL_ASSETS = [
  // @sync-shell-assets:local:start
  './',
  './index.html',
  './logo.png',
  './manifest.json',
  './vendor/material-symbols-rounded.woff2',
  './vendor/material-symbols.css',
  './vendor/zh-ming.css?v=2',
  './vendor/zh-ming-subset.woff2?v=2',
  './ui-system.css?v=modern-v22',
  './style.css?v=modern-v42',
  './vendor/idb-keyval.umd.js',
  './data.js',
  './english-data.js',
  './wordbanks/assets.js',
  './wordbank-loader.js',
  './release-info.js',
  './core-utils.js?v=sse-buffer-v1',
  './settings-store.js?v=tw-v5',
  './motivation-store.js?v=m1',
  './study-card-viewmodel.js?v=tw-v1',
  './visible-typing-core.js?v=tw-v6',
  './haptics.js?v=native-haptics-v4',
  './rote-learning-core.js',
  './vendor/ts-fsrs.umd.js',
  './fsrs-scheduler.js?v=tw-v1',
  './notification-planner.js?v=smart-reminder-v1',
  './root-family-notes-data.js?v=rf-v1',
  './wordbanks/word-sets.js',
  './sync-client.js?v=sync-v5',
  './app.js?v=modern-v43',
  './ui-motion.js',
  './wrongbook-trash.js',
  './native-app.js?v=smart-reminder-v1',
  './root-review.js',
  './wordbanks/ja-001.js',
  './wordbanks/ja-002.js',
  './wordbanks/ja-003.js',
  './wordbanks/ja-004.js',
  './wordbanks/ja-005.js',
  './wordbanks/ja-006.js',
  './wordbanks/ja-007.js',
  './wordbanks/en-001.js',
  './wordbanks/en-002.js',
  './wordbanks/en-003.js',
  './wordbanks/en-004.js',
  './wordbanks/en-005.js',
  './wordbanks/en-006.js',
  './wordbanks/en-007.js',
  './wordbanks/en-008.js',
  './wordbanks/root-bridges.js',
  './wordbanks/finalize.js'
  // @sync-shell-assets:local:end
];

const OPTIONAL_EXTERNAL_ASSETS = [
  'https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&family=Literata:opsz,wght@7..72,600;7..72,700&family=Noto+Serif+JP:wght@600;700&display=swap'
];

const toAbsoluteUrl = asset => new URL(asset, self.registration.scope).href;
const PRECACHE_URLS = new Set(LOCAL_ASSETS.map(toAbsoluteUrl));
const WORD_BANK_BASE_URL = toAbsoluteUrl('./wordbanks/');
const REPORTS_BASE_URL = toAbsoluteUrl('./reports/');
const NETWORK_FIRST_ASSETS = new Set([
  // @sync-shell-assets:network-first:start
  './index.html',
  './manifest.json',
  './vendor/material-symbols.css',
  './vendor/zh-ming.css?v=2',
  './ui-system.css?v=modern-v22',
  './style.css?v=modern-v42',
  './vendor/idb-keyval.umd.js',
  './wordbank-loader.js',
  './release-info.js',
  './core-utils.js?v=sse-buffer-v1',
  './settings-store.js?v=tw-v5',
  './motivation-store.js?v=m1',
  './study-card-viewmodel.js?v=tw-v1',
  './visible-typing-core.js?v=tw-v6',
  './haptics.js?v=native-haptics-v4',
  './rote-learning-core.js',
  './vendor/ts-fsrs.umd.js',
  './fsrs-scheduler.js?v=tw-v1',
  './notification-planner.js?v=smart-reminder-v1',
  './root-family-notes-data.js?v=rf-v1',
  './wordbanks/word-sets.js',
  './sync-client.js?v=sync-v5',
  './app.js?v=modern-v43',
  './ui-motion.js',
  './wrongbook-trash.js',
  './native-app.js?v=smart-reminder-v1',
  './root-review.js'
  // @sync-shell-assets:network-first:end
].map(toAbsoluteUrl));

const isCacheableResponse = response => {
  return Boolean(
    response &&
    response.status === 200 &&
    (response.type === 'basic' || response.type === 'cors')
  );
};

async function networkFirst(request, cacheKey = request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await cache.put(cacheKey, response.clone());
      return response;
    }
    const cachedFallback = await cache.match(cacheKey);
    if (cachedFallback) {
      return cachedFallback;
    }
    return response;
  } catch (_error) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
    return new Response('离线模式无法获取此资源', {
      status: 503,
      statusText: 'Service Unavailable'
    });
  }
}

async function staleWhileRevalidate(request, event, cacheName = CACHE_NAME) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(request);

  const refresh = fetch(request).then(async response => {
    if (isCacheableResponse(response)) {
      await cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);

  if (cachedResponse) {
    event.waitUntil(refresh);
    return cachedResponse;
  }

  const response = await refresh;
  if (response) {
    return response;
  }

  return new Response('离线模式无法获取此资源', {
    status: 503,
    statusText: 'Service Unavailable'
  });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(
      LOCAL_ASSETS.map(asset => new Request(toAbsoluteUrl(asset), { cache: 'reload' }))
    );
    await Promise.allSettled(
      OPTIONAL_EXTERNAL_ASSETS.map(asset => cache.add(asset))
    );
  })());
});

self.addEventListener('message', event => {
  if (event?.data?.type === 'SKIP_WAITING') {
    const task = self.skipWaiting();
    if (typeof event.waitUntil === 'function') {
      event.waitUntil(task);
    }
  }
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cacheKeys = await caches.keys();
    const staleZhongriCaches = cacheKeys.filter(key => {
      return (
        key.startsWith(CACHE_PREFIX) &&
        key !== CACHE_NAME &&
        key !== WORDBANK_CACHE_NAME
      );
    });
    const hadPreviousVersion = staleZhongriCaches.length > 0;

    await Promise.all(
      staleZhongriCaches.map(key => caches.delete(key))
    );
    await self.clients.claim();

    if (hadPreviousVersion) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach(client => {
        client.postMessage({ type: 'SW_UPDATED' });
      });
    }
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(event.request.url);
  const isSameOrigin = requestUrl.origin === self.location.origin;
  const isAllowedCDN =
    requestUrl.hostname === 'cdn.jsdelivr.net' ||
    requestUrl.hostname === 'fonts.googleapis.com' ||
    requestUrl.hostname === 'fonts.gstatic.com';

  if (event.request.mode === 'navigate') {
    const indexUrl = toAbsoluteUrl('./index.html');
    event.respondWith(networkFirst(event.request, indexUrl));
    return;
  }

  if (isSameOrigin && NETWORK_FIRST_ASSETS.has(requestUrl.href)) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  if (isSameOrigin && PRECACHE_URLS.has(requestUrl.href)) {
    event.respondWith(staleWhileRevalidate(event.request, event));
    return;
  }

  // Precached wordbank assets are served above from CACHE_NAME; keep runtime bucket for any unprecached /wordbanks/* fallback
  if (isSameOrigin && requestUrl.href.startsWith(WORD_BANK_BASE_URL)) {
    event.respondWith(staleWhileRevalidate(event.request, event, WORDBANK_CACHE_NAME));
    return;
  }

  if (isSameOrigin && requestUrl.href.startsWith(REPORTS_BASE_URL)) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  if (isAllowedCDN) {
    event.respondWith(staleWhileRevalidate(event.request, event));
  }
});
