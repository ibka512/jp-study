'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function loadServiceWorker({ initialCacheKeys = [], fetchHandler = null, addAllImpl = null } = {}) {
    const listeners = {};
    const cachedByName = new Map();
    const deletedCaches = [];
    const addAllRequests = [];
    let skipWaitingCalls = 0;

    const getBucket = name => {
        if (!cachedByName.has(name)) {
            cachedByName.set(name, new Map());
        }
        return cachedByName.get(name);
    };

    const workerGlobal = {
        registration: {
            scope: 'https://example.test/app/'
        },
        location: {
            origin: 'https://example.test'
        },
        clients: {
            claim: async () => {},
            matchAll: async () => []
        },
        skipWaiting() {
            skipWaitingCalls++;
            return Promise.resolve();
        },
        addEventListener(type, listener) {
            listeners[type] = listener;
        }
    };

    const context = {
        URL,
        Request,
        Response,
        console,
        importScripts(asset) {
            vm.runInContext(fs.readFileSync(asset, 'utf8'), context, { filename: asset });
        },
        caches: {
            async open(name) {
                const bucket = getBucket(name);
                return {
                    async addAll(assets) {
                        addAllRequests.push(...assets);
                        if (addAllImpl) {
                            return addAllImpl(assets, bucket);
                        }
                        for (const asset of assets) {
                            const rawUrl = typeof asset === 'string' ? asset : asset.url;
                            const abs = new URL(rawUrl, workerGlobal.registration.scope).href;
                            bucket.set(abs, new Response(`cached:${rawUrl}`, { status: 200 }));
                        }
                    },
                    async add() {},
                    async put(req, res) {
                        const key = typeof req === 'string' ? req : req.url;
                        bucket.set(key, res);
                    },
                    async match(req) {
                        const key = typeof req === 'string' ? req : req.url;
                        const hit = bucket.get(key) || null;
                        return hit && typeof hit.clone === 'function' ? hit.clone() : hit;
                    }
                };
            },
            async keys() {
                return [...initialCacheKeys, ...cachedByName.keys()];
            },
            async delete(key) {
                deletedCaches.push(key);
                cachedByName.delete(key);
                return true;
            },
            async match(req) {
                const key = typeof req === 'string' ? req : req.url;
                for (const bucket of cachedByName.values()) {
                    if (bucket.has(key)) {
                        const hit = bucket.get(key);
                        return hit && typeof hit.clone === 'function' ? hit.clone() : hit;
                    }
                }
                return null;
            }
        },
        async fetch(req) {
            if (fetchHandler) return fetchHandler(req);
            throw new Error('install 测试不应访问网络');
        }
    };

    Object.assign(context, workerGlobal);
    context.self = context;
    vm.createContext(context);
    const swSource = fs.readFileSync('sw.js', 'utf8');
    vm.runInContext(swSource, context, { filename: 'sw.js' });

    return {
        swSource,
        listeners,
        cachedByName,
        deletedCaches,
        addAllRequests,
        getSkipWaitingCalls: () => skipWaitingCalls
    };
}

test('P1-1/P1-2: install 预缓存壳层资源与全部 wordbanks/ 清单分片，且不直接 skipWaiting', async () => {
    const sw = loadServiceWorker();

    let installPromise;
    sw.listeners.install({
        waitUntil(promise) {
            installPromise = promise;
        }
    });
    await installPromise;

    assert.equal(sw.getSkipWaitingCalls(), 0, 'install 不应无条件调用 self.skipWaiting()');

    const precacheBuckets = [...sw.cachedByName.values()];
    assert.ok(precacheBuckets.length >= 1);
    const cachedUrls = precacheBuckets.flatMap(bucket => [...bucket.keys()]);

    const { WORD_BANK_ASSETS, WORD_BANK_LANG_ASSETS } = require('../wordbanks/assets.js');
    assert.ok(WORD_BANK_LANG_ASSETS.ja.length > 0, '日语分片列表不应为空');
    assert.ok(WORD_BANK_LANG_ASSETS.en.length > 0, '英语分片列表不应为空');
    const requiredWordbanks = [
        './wordbanks/assets.js',
        './wordbanks/finalize.js',
        './wordbanks/ja-001.js',
        './wordbanks/en-001.js',
        './wordbanks/word-sets.js',
        ...WORD_BANK_ASSETS
    ];
    for (const resource of new Set(requiredWordbanks)) {
        const expectedUrl = new URL(resource, 'https://example.test/app/').href;
        assert.ok(cachedUrls.includes(expectedUrl), `预缓存应包含词库资源 ${resource}`);
    }
    for (const absUrl of cachedUrls) {
        if (!absUrl.startsWith('https://example.test/app/')) continue;
        const relPath = absUrl.slice('https://example.test/app/'.length).split('?')[0];
        if (!relPath) continue;
        assert.equal(fs.existsSync(relPath), true, `预缓存资源必须在磁盘上真实存在: ${relPath}`);
    }

    const html = fs.readFileSync('index.html', 'utf8');
    const shellResources = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)]
        .map(match => match[1])
        .filter(url => !url.startsWith('https:') && !url.includes('${'))
        .map(url => `./${url.replace(/^\.\//, '')}`);

    for (const resource of shellResources) {
        const expectedUrl = new URL(resource, 'https://example.test/app/').href;
        assert.ok(cachedUrls.includes(expectedUrl), `${resource} 应随首页壳层预缓存`);
    }
});

test('P1-1: 首次 install + activate 后直接完全离线，首页与词库清单/分片均命中缓存返回 200', async () => {
    const sw = loadServiceWorker({
        fetchHandler: async () => {
            throw new TypeError('Failed to fetch (offline)');
        }
    });

    let installPromise;
    sw.listeners.install({
        waitUntil(promise) {
            installPromise = promise;
        }
    });
    await installPromise;

    let activatePromise;
    sw.listeners.activate({
        waitUntil(promise) {
            activatePromise = promise;
        }
    });
    await activatePromise;

    const offlineCases = [
        { mode: 'navigate', path: './index.html' },
        { mode: 'cors', path: './index.html' },
        { mode: 'cors', path: './wordbanks/assets.js' },
        { mode: 'cors', path: './wordbanks/finalize.js' },
        { mode: 'cors', path: './wordbanks/ja-001.js' },
        { mode: 'cors', path: './wordbanks/en-001.js' }
    ];

    for (const item of offlineCases) {
        let fetchPromise = null;
        const backgroundTasks = [];
        const targetUrl = new URL(item.path, 'https://example.test/app/').href;
        sw.listeners.fetch({
            request: {
                method: 'GET',
                mode: item.mode,
                url: targetUrl
            },
            waitUntil(promise) {
                backgroundTasks.push(promise);
            },
            respondWith(promise) {
                fetchPromise = promise;
            }
        });
        assert.ok(fetchPromise, `离线请求 ${item.path} (${item.mode}) 应被 sw.js 拦截`);
        const res = await fetchPromise;
        await Promise.allSettled(backgroundTasks);
        assert.equal(res.status, 200, `首次安装后离线请求 ${item.path} (${item.mode}) 应命中缓存返回 200 而非 ${res.status}`);
    }
});

test('P1-1/P1-2: message SKIP_WAITING 触发 skipWaiting，预缓存词库统一走主缓存且未预缓存词库走运行时缓存，activate 均不误删', async () => {
    const sw = loadServiceWorker({
        initialCacheKeys: ['zhongri-old-v1'],
        fetchHandler: async req => {
            const body = `wordbank:${req.url}`;
            return {
                status: 200,
                type: 'basic',
                clone() { return this; },
                async text() { return body; }
            };
        }
    });

    assert.equal(typeof sw.listeners.message, 'function', 'sw.js 应注册 message 监听器');
    let msgWaitPromise = null;
    sw.listeners.message({
        data: { type: 'SKIP_WAITING' },
        waitUntil(promise) {
            msgWaitPromise = promise;
        }
    });
    if (msgWaitPromise) await msgWaitPromise;
    assert.equal(sw.getSkipWaitingCalls(), 1, '收到 SKIP_WAITING 消息后应调用 skipWaiting()');

    // 已预缓存词库走主缓存 stale-while-revalidate，不再分裂写进两份缓存
    let precachedFetchPromise = null;
    sw.listeners.fetch({
        request: {
            method: 'GET',
            mode: 'cors',
            url: 'https://example.test/app/wordbanks/ja-001.js'
        },
        waitUntil() {},
        respondWith(promise) {
            precachedFetchPromise = promise;
        }
    });
    assert.ok(precachedFetchPromise, '预缓存词库请求应被 sw.js 拦截处理');
    const res = await precachedFetchPromise;
    assert.equal(await res.text(), 'wordbank:https://example.test/app/wordbanks/ja-001.js');
    assert.equal(
        sw.cachedByName.get('zhongri-wordbanks-runtime-v1')?.has('https://example.test/app/wordbanks/ja-001.js') || false,
        false,
        '已纳入主预缓存的词库分片不应重复写入运行时缓存桶'
    );

    // 未在预缓存清单中的词库路径仍回退到运行时缓存桶
    let runtimeFetchPromise = null;
    sw.listeners.fetch({
        request: {
            method: 'GET',
            mode: 'cors',
            url: 'https://example.test/app/wordbanks/extra-runtime.js'
        },
        waitUntil() {},
        respondWith(promise) {
            runtimeFetchPromise = promise;
        }
    });
    assert.ok(runtimeFetchPromise, '未预缓存 wordbanks 请求应走运行时缓存兜底');
    await runtimeFetchPromise;

    // activate 只清理旧版本缓存，保留当前主缓存与运行时词库缓存
    let installPromise;
    sw.listeners.install({ waitUntil(p) { installPromise = p; } });
    await installPromise;

    let activatePromise;
    sw.listeners.activate({ waitUntil(p) { activatePromise = p; } });
    await activatePromise;

    assert.ok(sw.deletedCaches.includes('zhongri-old-v1'), '旧版本缓存应被清理');
    const remainingUrls = [...sw.cachedByName.values()].flatMap(b => [...b.keys()]);
    assert.ok(
        remainingUrls.includes('https://example.test/app/wordbanks/ja-001.js'),
        'activate 不应误删已预缓存的词库分片'
    );
    assert.ok(
        remainingUrls.includes('https://example.test/app/wordbanks/extra-runtime.js'),
        'activate 不应误删运行时缓存桶中的词库资源'
    );

    const appJs = fs.readFileSync('app.js', 'utf8');
    assert.match(appJs, /postMessage\(\s*\{\s*type:\s*['"]SKIP_WAITING['"]\s*\}/, '页面确认更新按钮应发送 SKIP_WAITING');
});

test('P1-3: install 对 LOCAL_ASSETS 全部使用 cache: reload 绝对 Request 且保留 addAll 整批失败语义，缓存版本已升至 v13', async () => {
    const sw = loadServiceWorker();

    let installPromise;
    sw.listeners.install({
        waitUntil(promise) {
            installPromise = promise;
        }
    });
    await installPromise;

    const openedCacheNames = [...sw.cachedByName.keys()];
    assert.equal(
        openedCacheNames.includes('zhongri-wordbank-tw-v12'),
        false,
        'CACHE_NAME 不应停留在旧版 zhongri-wordbank-tw-v12'
    );
    assert.ok(
        openedCacheNames.some(name => /^zhongri-wordbank-(?:tw-v(?:1[3-9]|[2-9]\d)|[0-9a-f]{8,})$/.test(name)),
        `CACHE_NAME 应升至 v13+（或词库编译器生成的哈希版本），实际缓存桶: ${openedCacheNames.join(', ')}`
    );
    assert.ok(sw.addAllRequests.length > 0, 'install 应通过 cache.addAll 预缓存资源');
    for (const req of sw.addAllRequests) {
        assert.ok(
            req instanceof Request,
            `cache.addAll 的每一项都应为 Request 实例，实际收到: ${typeof req} (${req})`
        );
        assert.equal(req.cache, 'reload', `预缓存请求 ${req.url} 应设置 cache: "reload" 绕过 HTTP 磁盘缓存`);
        assert.ok(
            req.url.startsWith('https://example.test/app/'),
            `预缓存请求应使用基于 scope 的绝对 URL，实际收到: ${req.url}`
        );
    }

    // 确认保留 cache.addAll 的原子失败语义（不吞错）
    const failingSw = loadServiceWorker({
        addAllImpl: async () => {
            throw new Error('simulated addAll failure');
        }
    });
    let failingInstallPromise;
    failingSw.listeners.install({
        waitUntil(promise) {
            failingInstallPromise = promise;
        }
    });
    await assert.rejects(failingInstallPromise, /simulated addAll failure/);
});

test('P1-3: index.html 中 4 个核心脚本与样式引用均带 ?v= 版本号', () => {
    const html = fs.readFileSync('index.html', 'utf8');
    const expectedVersionedAssets = [
        { file: 'style.css', attr: 'href', pattern: /href="style\.css\?v=([^"]+)"/, stale: 'modern-v34' },
        { file: 'visible-typing-core.js', attr: 'src', pattern: /src="visible-typing-core\.js\?v=([^"]+)"/, stale: 'tw-v4' },
        { file: 'sync-client.js', attr: 'src', pattern: /src="sync-client\.js\?v=([^"]+)"/, stale: null },
        { file: 'app.js', attr: 'src', pattern: /src="app\.js\?v=([^"]+)"/, stale: 'modern-v33' }
    ];

    for (const item of expectedVersionedAssets) {
        const match = html.match(item.pattern);
        assert.ok(match && match[1], `index.html 中 ${item.file} 应带 ?v= 查询版本号`);
        if (item.stale) {
            assert.notEqual(
                match[1],
                item.stale,
                `index.html 中 ${item.file} 版本号应已高于旧版 ${item.stale}`
            );
        }
    }
});
