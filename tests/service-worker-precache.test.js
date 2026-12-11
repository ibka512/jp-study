'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function loadServiceWorker({ initialCacheKeys = [], fetchHandler = null } = {}) {
    const listeners = {};
    const cachedByName = new Map();
    const deletedCaches = [];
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
                        for (const asset of assets) {
                            const abs = new URL(asset, workerGlobal.registration.scope).href;
                            bucket.set(abs, new Response(`cached:${asset}`, { status: 200 }));
                        }
                    },
                    async add() {},
                    async put(req, res) {
                        const key = typeof req === 'string' ? req : req.url;
                        bucket.set(key, res);
                    },
                    async match(req) {
                        const key = typeof req === 'string' ? req : req.url;
                        return bucket.get(key) || null;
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
                    if (bucket.has(key)) return bucket.get(key);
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
        getSkipWaitingCalls: () => skipWaitingCalls
    };
}

test('P1-2: install 仅预缓存壳层资源，不预缓存 wordbanks/ 且不直接 skipWaiting', async () => {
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

    assert.equal(
        cachedUrls.some(url => /\/wordbanks\/(?:assets\.js|finalize\.js|(?:ja|en)-\d+\.js)/.test(url)),
        false,
        `预缓存不应包含 wordbanks/ 分片或清单，实际包含: ${cachedUrls.filter(u => u.includes('/wordbanks/')).join(', ')}`
    );

    const html = fs.readFileSync('index.html', 'utf8');
    const shellResources = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)]
        .map(match => match[1])
        .filter(url => !url.startsWith('https:') && !url.includes('${'))
        .map(url => `./${url.replace(/^\.\//, '')}`)
        .filter(url => !url.startsWith('./wordbanks/') || url === './wordbanks/word-sets.js');

    for (const resource of shellResources) {
        const expectedUrl = new URL(resource, 'https://example.test/app/').href;
        assert.ok(cachedUrls.includes(expectedUrl), `${resource} 应随首页壳层预缓存`);
    }
});

test('P1-2: message SKIP_WAITING 触发 skipWaiting，wordbanks 走运行时缓存且 activate 不误删', async () => {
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

    // wordbanks 走 stale-while-revalidate 并写入运行时缓存
    let fetchPromise = null;
    sw.listeners.fetch({
        request: {
            method: 'GET',
            mode: 'cors',
            url: 'https://example.test/app/wordbanks/ja-001.js'
        },
        waitUntil() {},
        respondWith(promise) {
            fetchPromise = promise;
        }
    });
    assert.ok(fetchPromise, 'wordbanks 请求应被 sw.js 拦截处理');
    const res = await fetchPromise;
    assert.equal(await res.text(), 'wordbank:https://example.test/app/wordbanks/ja-001.js');

    // activate 只清理旧版本缓存，保留当前壳层缓存与已缓存词库分片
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
        'activate 不应误删已缓存的词库分片'
    );

    const appJs = fs.readFileSync('app.js', 'utf8');
    assert.match(appJs, /postMessage\(\s*\{\s*type:\s*['"]SKIP_WAITING['"]\s*\}/, '页面确认更新按钮应发送 SKIP_WAITING');
});
