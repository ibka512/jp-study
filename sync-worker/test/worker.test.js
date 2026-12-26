'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import worker, * as workerModule from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WORKER_ROOT, '..');

const VALID_CODE = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345'; // 32 chars
const OTHER_CODE = 'ZyXwVuTsRqPoNmLkJiHgFeDcBa987654_-'; // 34 chars
const THIRD_CODE = 'MnOpQrStUvWxYz012345AbCdEfGhIjKl67'; // 34 chars

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function createFakeKV() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    }
  };
}

function createFakeDurableStorage(options = {}) {
  const store = new Map();
  const delayMs = options.delayMs || 0;
  const pause = () => (delayMs > 0 ? new Promise(resolve => setTimeout(resolve, delayMs)) : Promise.resolve());
  return {
    store,
    async get(key) {
      await pause();
      return store.has(key) ? structuredClone(store.get(key)) : undefined;
    },
    async put(key, value) {
      await pause();
      store.set(key, structuredClone(value));
    }
  };
}

function createFakeSyncRoomNamespace(getEnv, options = {}) {
  const rooms = new Map();
  return {
    rooms,
    idFromName(name) {
      return {
        name: String(name),
        toString() {
          return String(name);
        }
      };
    },
    get(id) {
      const name = typeof id === 'string' ? id : id.name;
      if (!rooms.has(name)) {
        const RoomClass = workerModule.SyncRoom;
        if (typeof RoomClass !== 'function') {
          throw new Error('SyncRoom class is not exported');
        }
        const storage = createFakeDurableStorage(options);
        const state = { id, storage };
        const instance = new RoomClass(state, getEnv());
        rooms.set(name, { id, storage, instance });
      }
      const entry = rooms.get(name);
      return {
        async fetch(request) {
          return entry.instance.fetch(request);
        }
      };
    }
  };
}

function makeEnv(kv = createFakeKV(), doOptions = {}) {
  const env = { ZHONGRI_SYNC: kv };
  env.SYNC_ROOM = createFakeSyncRoomNamespace(() => env, doOptions);
  return env;
}

function authedRequest(url, options = {}, code = VALID_CODE) {
  const headers = new Headers(options.headers || {});
  if (code !== null) {
    headers.set('Authorization', `Bearer ${code}`);
  }
  return new Request(url, { ...options, headers });
}

test('GET /health returns {ok:true} with no-store', async () => {
  const res = await worker.fetch(new Request('https://sync.example/health'), makeEnv());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.match(res.headers.get('Content-Type') || '', /application\/json/);
  assert.deepEqual(await res.json(), { ok: true });
});

test('CORS allows GitHub Pages, localhost, 127.0.0.1, Capacitor origins; rejects null and evil origins on OPTIONS/GET/PUT', async () => {
  const allowedOrigins = [
    'https://ibka512.github.io',
    'https://localhost',
    'capacitor://localhost',
    'http://127.0.0.1:8080',
    'http://127.0.0.1',
    'http://localhost:3000',
    'http://localhost'
  ];

  for (const origin of allowedOrigins) {
    const res = await worker.fetch(
      new Request('https://sync.example/v1/state', {
        method: 'OPTIONS',
        headers: { Origin: origin }
      }),
      makeEnv()
    );
    assert.equal(res.status, 200, `Origin ${origin} should pass OPTIONS`);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
    assert.equal(res.headers.get('Vary'), 'Origin');
    assert.equal(res.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type');
    assert.equal(res.headers.get('Access-Control-Allow-Methods'), 'GET, PUT, OPTIONS');
    assert.equal(res.headers.get('Access-Control-Max-Age'), '86400');
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  }

  for (const badOrigin of ['null', 'https://evil.example']) {
    for (const method of ['OPTIONS', 'GET', 'PUT']) {
      const denied = await worker.fetch(
        authedRequest('https://sync.example/v1/state', {
          method,
          headers: { Origin: badOrigin },
          ...(method === 'PUT' ? { body: JSON.stringify({ data: {}, updatedAt: 100, deviceId: 'd' }) } : {})
        }),
        makeEnv()
      );
      assert.equal(denied.status, 403, `Origin ${badOrigin} should be 403 on ${method}`);
      assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
      assert.equal(denied.headers.get('Vary'), 'Origin');
      assert.deepEqual(await denied.json(), { error: 'origin_not_allowed' });
    }
  }
});

test('Auth failures return 401 and invalid sync codes return 400', async () => {
  const env = makeEnv();

  // Missing Authorization
  const noAuth = await worker.fetch(new Request('https://sync.example/v1/state'), env);
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  // Wrong scheme
  const basicAuth = await worker.fetch(
    new Request('https://sync.example/v1/state', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' }
    }),
    env
  );
  assert.equal(basicAuth.status, 401);

  // Empty Bearer token
  const emptyBearer = await worker.fetch(
    new Request('https://sync.example/v1/state', {
      headers: { Authorization: 'Bearer   ' }
    }),
    env
  );
  assert.equal(emptyBearer.status, 401);

  // Invalid sync codes: too short, too long, bad chars
  const badCodes = [
    'short-code',
    'a'.repeat(129),
    'AbCdEfGhIjKlMnOpQrStUvWxYz01234!', // '!' disallowed
    'AbCdEfGhIjKlMnOpQrStUvWxYz01234 '  // trimmed -> 31 chars, too short
  ];
  for (const code of badCodes) {
    const res = await worker.fetch(
      new Request('https://sync.example/v1/state', {
        headers: { Authorization: `Bearer ${code}` }
      }),
      env
    );
    assert.equal(res.status, 400, `Expected 400 for code ${JSON.stringify(code)}`);
    assert.deepEqual(await res.json(), { error: 'invalid_sync_code' });
  }
});

test('GET /v1/state returns 404 when empty, and hashes sync code with SHA-256 on PUT/GET', async () => {
  const kv = createFakeKV();
  const env = makeEnv(kv);

  const emptyRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      headers: { Origin: 'https://ibka512.github.io' }
    }),
    env
  );
  assert.equal(emptyRes.status, 404);
  assert.equal(emptyRes.headers.get('Access-Control-Allow-Origin'), 'https://ibka512.github.io');
  assert.equal(emptyRes.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await emptyRes.json(), { error: 'empty' });

  const payload = {
    data: { stars: ['w1'], records: [{ date: '2026-12-12' }] },
    updatedAt: 1700000000000,
    deviceId: 'dev-1'
  };

  const putRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify(payload)
    }),
    env
  );
  assert.equal(putRes.status, 200);
  assert.equal(putRes.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
  assert.deepEqual(await putRes.json(), { ok: true, updatedAt: 1700000000000, deviceId: 'dev-1' });

  // Verify DO room id is SHA-256 hash and never stores plaintext sync code; new writes do not go to KV
  const roomNames = [...env.SYNC_ROOM.rooms.keys()];
  assert.equal(roomNames.length, 1);
  assert.match(roomNames[0], /^[0-9a-f]{64}$/);
  assert.equal(roomNames[0].includes(VALID_CODE), false);
  assert.equal(kv.store.size, 0);

  const getRes = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), payload);

  // Separate sync code sees empty store
  const otherRes = await worker.fetch(authedRequest('https://sync.example/v1/state', {}, OTHER_CODE), env);
  assert.equal(otherRes.status, 404);
});

test('PUT /v1/state returns 409 stale and does not overwrite when stored.updatedAt > incoming.updatedAt', async () => {
  const kv = createFakeKV();
  const env = makeEnv(kv);

  const newer = {
    data: { stars: ['keep-me'] },
    updatedAt: 2000,
    deviceId: 'dev-a'
  };
  await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newer)
    }),
    env
  );

  const staleAttempt = {
    data: { stars: ['overwrite-attempt'] },
    updatedAt: 1000,
    deviceId: 'dev-b'
  };
  const conflictRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(staleAttempt)
    }),
    env
  );
  assert.equal(conflictRes.status, 409);
  assert.deepEqual(await conflictRes.json(), {
    error: 'stale',
    updatedAt: 2000,
    deviceId: 'dev-a',
    data: { stars: ['keep-me'] }
  });

  // Stored state remains unchanged
  const getRes = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.deepEqual(await getRes.json(), newer);
});

test('PUT /v1/state rejects invalid JSON, non-object data, and invalid updatedAt', async () => {
  const env = makeEnv();

  const badJson = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      body: '{not-json'
    }),
    env
  );
  assert.equal(badJson.status, 400);

  const badDataCases = [null, [], 'str', 123];
  for (const data of badDataCases) {
    const res = await worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        body: JSON.stringify({ data, updatedAt: 100, deviceId: 'd' })
      }),
      env
    );
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'invalid_data' });
  }

  const badTimestamps = [
    -1,
    1.5,
    '100',
    null,
    undefined,
    Date.now() + 6 * 60 * 1000,
    Number.MAX_SAFE_INTEGER
  ];
  for (const updatedAt of badTimestamps) {
    const res = await worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        body: JSON.stringify({ data: {}, updatedAt, deviceId: 'd' })
      }),
      env
    );
    assert.equal(res.status, 400, `Expected 400 for updatedAt=${updatedAt}`);
    assert.deepEqual(await res.json(), { error: 'invalid_updated_at' });
  }

  const withinSkew = Date.now() + 2 * 60 * 1000;
  const withinSkewRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      body: JSON.stringify({ data: { stars: [] }, updatedAt: withinSkew, deviceId: 'd' })
    }),
    env
  );
  assert.equal(withinSkewRes.status, 200);

  const badDeviceId = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      body: JSON.stringify({ data: {}, updatedAt: 100, deviceId: 123 })
    }),
    env
  );
  assert.equal(badDeviceId.status, 400);
  assert.deepEqual(await badDeviceId.json(), { error: 'invalid_device_id' });
});

test('PUT /v1/state returns 413 when body exceeds 1.5MB (by header or actual size)', async () => {
  const env = makeEnv();
  const limit = 1572864;

  // Reject via Content-Length early
  const headerOversize = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Length': String(limit + 1) },
      body: JSON.stringify({ data: {}, updatedAt: 100, deviceId: 'd' })
    }),
    env
  );
  assert.equal(headerOversize.status, 413);
  assert.deepEqual(await headerOversize.json(), { error: 'payload_too_large' });

  // Reject via actual byte length without Content-Length
  const bigStr = 'x'.repeat(limit);
  const actualOversize = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      body: JSON.stringify({ data: { big: bigStr }, updatedAt: 100, deviceId: 'd' })
    }),
    env
  );
  assert.equal(actualOversize.status, 413);
  assert.deepEqual(await actualOversize.json(), { error: 'payload_too_large' });
});

test('Unknown routes, wrong methods, and internal errors return JSON (never HTML)', async () => {
  const env = makeEnv();

  const notFound = await worker.fetch(new Request('https://sync.example/nope'), env);
  assert.equal(notFound.status, 404);
  assert.deepEqual(await notFound.json(), { error: 'not_found' });

  const methodNotAllowed = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { method: 'POST' }),
    env
  );
  assert.equal(methodNotAllowed.status, 405);
  assert.deepEqual(await methodNotAllowed.json(), { error: 'method_not_allowed' });

  const brokenEnv = {
    SYNC_ROOM: {
      idFromName(name) {
        return name;
      },
      get() {
        throw new Error('DO outage');
      }
    }
  };
  const errRes = await worker.fetch(authedRequest('https://sync.example/v1/state'), brokenEnv);
  assert.equal(errRes.status, 500);
  assert.equal(errRes.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await errRes.json(), { error: 'internal_error' });
});

test('P0-1: CORS allows custom CNAME domain https://ibka4536.loc.cc on OPTIONS/GET/PUT and still rejects unknown origins', async () => {
  const customOrigin = 'https://ibka4536.loc.cc';
  const kv = createFakeKV();
  const env = makeEnv(kv);

  const preflightRes = await worker.fetch(
    new Request('https://sync.example/v1/state', {
      method: 'OPTIONS',
      headers: { Origin: customOrigin }
    }),
    env
  );
  assert.equal(preflightRes.status, 200);
  assert.equal(preflightRes.headers.get('Access-Control-Allow-Origin'), customOrigin);
  assert.equal(preflightRes.headers.get('Vary'), 'Origin');
  assert.equal(preflightRes.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type');
  assert.equal(preflightRes.headers.get('Access-Control-Allow-Methods'), 'GET, PUT, OPTIONS');
  assert.equal(preflightRes.headers.get('Access-Control-Max-Age'), '86400');

  const payload = {
    data: { stars: ['cname-star'] },
    updatedAt: 1700000000000,
    deviceId: 'dev-cname'
  };
  const putRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: customOrigin },
      body: JSON.stringify(payload)
    }),
    env
  );
  assert.equal(putRes.status, 200);
  assert.equal(putRes.headers.get('Access-Control-Allow-Origin'), customOrigin);
  assert.deepEqual(await putRes.json(), { ok: true, updatedAt: 1700000000000, deviceId: 'dev-cname' });

  const getRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'GET',
      headers: { Origin: customOrigin }
    }),
    env
  );
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('Access-Control-Allow-Origin'), customOrigin);
  assert.deepEqual(await getRes.json(), payload);

  for (const badOrigin of ['http://ibka4536.loc.cc', 'https://ibka4536.loc.cc.evil.example', 'https://untrusted.example']) {
    for (const method of ['OPTIONS', 'GET', 'PUT']) {
      const denied = await worker.fetch(
        authedRequest('https://sync.example/v1/state', {
          method,
          headers: { Origin: badOrigin },
          ...(method === 'PUT' ? { body: JSON.stringify(payload) } : {})
        }),
        env
      );
      assert.equal(denied.status, 403, `Origin ${badOrigin} should be 403 on ${method}`);
      assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
      assert.equal(denied.headers.get('Vary'), 'Origin');
      assert.deepEqual(await denied.json(), { error: 'origin_not_allowed' });
    }
  }
});

test('P0-3: SyncRoom DO increments monotonic version on each successful PUT and keeps wire format compatible', async () => {
  assert.equal(typeof workerModule.SyncRoom, 'function', 'SyncRoom class must be exported');
  const env = makeEnv();
  const hash = await sha256Hex(VALID_CODE);

  const put1 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { step: 1 }, updatedAt: 1000, deviceId: 'dev-1' })
    }),
    env
  );
  assert.equal(put1.status, 200);
  assert.deepEqual(await put1.json(), { ok: true, updatedAt: 1000, deviceId: 'dev-1' });
  const room = env.SYNC_ROOM.rooms.get(hash);
  assert.ok(room, 'DO room should exist under sha256(code)');
  assert.equal(room.storage.store.get('record')?.version, 1);

  const put2 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { step: 2 }, updatedAt: 2000, deviceId: 'dev-2' })
    }),
    env
  );
  assert.equal(put2.status, 200);
  assert.equal(room.storage.store.get('record')?.version, 2);

  // Stale PUT must not increment version or overwrite record
  const stale = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { step: 99 }, updatedAt: 1500, deviceId: 'dev-old' })
    }),
    env
  );
  assert.equal(stale.status, 409);
  assert.equal(room.storage.store.get('record')?.version, 2);
  assert.deepEqual(room.storage.store.get('record')?.data, { step: 2 });

  // Equal timestamp succeeds and increments version monotonically
  const put3 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { step: 3 }, updatedAt: 2000, deviceId: 'dev-3' })
    }),
    env
  );
  assert.equal(put3.status, 200);
  assert.equal(room.storage.store.get('record')?.version, 3);

  const getRes = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), { data: { step: 3 }, updatedAt: 2000, deviceId: 'dev-3' });
});

test('P0-3: Concurrent and out-of-order PUTs on the same sync code serialize cleanly without losing updates', async () => {
  const env = makeEnv(createFakeKV(), { delayMs: 5 });
  const hash = await sha256Hex(VALID_CODE);

  // Seed initial state at updatedAt: 3000
  const seedRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { tag: 't3000' }, updatedAt: 3000, deviceId: 'dev-seed' })
    }),
    env
  );
  assert.equal(seedRes.status, 200);

  // Out-of-order stale PUTs concurrent with a newer PUT against committed state:
  // stale requests deterministically get 409; newer request wins and is never overwritten.
  const [resNewest, resStaleA, resStaleB] = await Promise.all([
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't5000' }, updatedAt: 5000, deviceId: 'dev-c' })
      }),
      env
    ),
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't1000' }, updatedAt: 1000, deviceId: 'dev-b' })
      }),
      env
    ),
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't2500' }, updatedAt: 2500, deviceId: 'dev-old' })
      }),
      env
    )
  ]);

  assert.equal(resNewest.status, 200);
  assert.equal(resStaleA.status, 409);
  assert.equal((await resStaleA.json()).error, 'stale');
  assert.equal(resStaleB.status, 409);
  assert.equal((await resStaleB.json()).error, 'stale');

  const getRes = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.equal(getRes.status, 200);
  assert.deepEqual(await getRes.json(), {
    data: { tag: 't5000' },
    updatedAt: 5000,
    deviceId: 'dev-c'
  });

  const room = env.SYNC_ROOM.rooms.get(hash);
  assert.equal(room.storage.store.get('record')?.version, 2);

  // Concurrent burst of multiple newer timestamps: regardless of arrival order,
  // highest timestamp (9000) always wins, every rejected write returns 409, and version matches exact 200 count.
  const burst = await Promise.all([
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't7000' }, updatedAt: 7000, deviceId: 'dev-d' })
      }),
      env
    ),
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't9000' }, updatedAt: 9000, deviceId: 'dev-e' })
      }),
      env
    ),
    worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { tag: 't8000' }, updatedAt: 8000, deviceId: 'dev-f' })
      }),
      env
    )
  ]);

  assert.equal(burst[1].status, 200, 'Highest timestamp (9000) must succeed');
  let okCount = 0;
  for (const res of burst) {
    assert.ok(res.status === 200 || res.status === 409, `Expected 200 or 409, got ${res.status}`);
    if (res.status === 200) okCount += 1;
  }

  const finalGet = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.deepEqual(await finalGet.json(), {
    data: { tag: 't9000' },
    updatedAt: 9000,
    deviceId: 'dev-e'
  });
  assert.equal(room.storage.store.get('record')?.version, 2 + okCount);
});

test('P0-3: Legacy KV migration on GET imports old record into DO storage and serves from DO thereafter', async () => {
  const kv = createFakeKV();
  const env = makeEnv(kv);
  const hash = await sha256Hex(VALID_CODE);
  const legacyRecord = {
    data: { stars: ['legacy-word'], records: [{ date: '2026-11-01' }] },
    updatedAt: 1700000001000,
    deviceId: 'legacy-device'
  };
  await kv.put(`state:${hash}`, JSON.stringify(legacyRecord));

  const getRes1 = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.equal(getRes1.status, 200);
  assert.deepEqual(await getRes1.json(), legacyRecord);

  // Verify imported into DO storage with version 1
  const room = env.SYNC_ROOM.rooms.get(hash);
  assert.ok(room, 'DO room should be created on migration');
  assert.deepEqual(room.storage.store.get('record'), {
    ...legacyRecord,
    version: 1
  });

  // Clearing legacy KV proves subsequent reads come from DO storage
  kv.store.clear();
  const getRes2 = await worker.fetch(authedRequest('https://sync.example/v1/state'), env);
  assert.equal(getRes2.status, 200);
  assert.deepEqual(await getRes2.json(), legacyRecord);
});

test('P0-3: Legacy KV migration on PUT checks legacy updatedAt first (409 on older PUT, migrates and updates on newer PUT)', async () => {
  const kv = createFakeKV();
  const env = makeEnv(kv);

  // Case A: older PUT against legacy KV record -> 409 stale, must not overwrite, legacy imported into DO
  const hashA = await sha256Hex(OTHER_CODE);
  const legacyA = {
    data: { stars: ['keep-legacy-a'] },
    updatedAt: 5000,
    deviceId: 'old-a'
  };
  await kv.put(`state:${hashA}`, JSON.stringify(legacyA));

  const stalePut = await worker.fetch(
    authedRequest(
      'https://sync.example/v1/state',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { stars: ['stale-overwrite'] }, updatedAt: 3000, deviceId: 'new-b' })
      },
      OTHER_CODE
    ),
    env
  );
  assert.equal(stalePut.status, 409);
  assert.deepEqual(await stalePut.json(), {
    error: 'stale',
    updatedAt: 5000,
    deviceId: 'old-a',
    data: { stars: ['keep-legacy-a'] }
  });
  assert.equal(env.SYNC_ROOM.rooms.get(hashA)?.storage.store.get('record')?.version, 1);

  kv.store.delete(`state:${hashA}`);
  const getA = await worker.fetch(authedRequest('https://sync.example/v1/state', {}, OTHER_CODE), env);
  assert.equal(getA.status, 200);
  assert.deepEqual(await getA.json(), legacyA);

  // Case B: newer PUT against legacy KV record -> 200, migrates into DO with incremented version
  const hashB = await sha256Hex(THIRD_CODE);
  const legacyB = {
    data: { stars: ['old-b'] },
    updatedAt: 5000,
    deviceId: 'old-b'
  };
  await kv.put(`state:${hashB}`, JSON.stringify(legacyB));

  const newerPut = await worker.fetch(
    authedRequest(
      'https://sync.example/v1/state',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { stars: ['fresh-b'] }, updatedAt: 6000, deviceId: 'new-b' })
      },
      THIRD_CODE
    ),
    env
  );
  assert.equal(newerPut.status, 200);
  assert.deepEqual(await newerPut.json(), { ok: true, updatedAt: 6000, deviceId: 'new-b' });

  const storedB = env.SYNC_ROOM.rooms.get(hashB)?.storage.store.get('record');
  assert.equal(storedB?.updatedAt, 6000);
  assert.equal(storedB?.version, 2);

  kv.store.delete(`state:${hashB}`);
  const getB = await worker.fetch(authedRequest('https://sync.example/v1/state', {}, THIRD_CODE), env);
  assert.equal(getB.status, 200);
  assert.deepEqual(await getB.json(), {
    data: { stars: ['fresh-b'] },
    updatedAt: 6000,
    deviceId: 'new-b'
  });
});

test('P0-3: Rate limit returns 429 with Retry-After and CORS headers, isolates sync codes, and recovers after cooldown', async (t) => {
  let fakeNow = 1700000000000;
  t.mock.method(Date, 'now', () => fakeNow);

  const env = makeEnv();
  const origin = 'https://ibka4536.loc.cc';

  // Burst up to limit (30 requests) should not return 429
  for (let i = 0; i < 30; i += 1) {
    const res = await worker.fetch(
      authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }, VALID_CODE),
      env
    );
    assert.equal(res.status, 404, `Request #${i + 1} within burst should pass rate limit`);
  }

  // 31st request exceeds limit -> 429 + Retry-After + CORS headers
  const limited = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }, VALID_CODE),
    env
  );
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(limited.headers.get('Vary'), 'Origin');
  assert.equal(limited.headers.get('Cache-Control'), 'no-store');
  const retryAfterRaw = limited.headers.get('Retry-After');
  assert.match(retryAfterRaw || '', /^[1-9]\d*$/, `Retry-After must be a positive integer, got ${retryAfterRaw}`);
  assert.deepEqual(await limited.json(), { error: 'rate_limited' });

  // Different sync code has its own independent rate limit bucket
  const otherCodeRes = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }, OTHER_CODE),
    env
  );
  assert.equal(otherCodeRes.status, 404);

  // Advance clock by Retry-After seconds -> request succeeds again
  fakeNow += Number(retryAfterRaw) * 1000;
  const recovered = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }, VALID_CODE),
    env
  );
  assert.equal(recovered.status, 404);
  assert.equal(recovered.headers.get('Access-Control-Allow-Origin'), origin);
});

test('P0-3: Missing SYNC_ROOM binding returns 500 sync_room_not_configured with CORS headers', async () => {
  const origin = 'https://ibka4536.loc.cc';
  const res = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }),
    { ZHONGRI_SYNC: createFakeKV() }
  );
  assert.equal(res.status, 500);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await res.json(), { error: 'sync_room_not_configured' });
});

test('P1-6: wrangler.jsonc templates credentials, declares SQLite DO migration + KV fallback, and .gitignore ignores wrangler.local.jsonc', () => {
  const wranglerPath = path.join(WORKER_ROOT, 'wrangler.jsonc');
  const wrangler = JSON.parse(fs.readFileSync(wranglerPath, 'utf8'));

  assert.equal(typeof wrangler.account_id, 'string');
  assert.doesNotMatch(
    wrangler.account_id,
    /^[0-9a-f]{32}$/i,
    'wrangler.jsonc account_id must be a placeholder, not a real 32-hex account id'
  );

  assert.ok(Array.isArray(wrangler.kv_namespaces), 'kv_namespaces must remain configured for legacy KV fallback');
  const kvBinding = wrangler.kv_namespaces.find(ns => ns.binding === 'ZHONGRI_SYNC');
  assert.ok(kvBinding, 'ZHONGRI_SYNC KV binding must be retained');
  assert.doesNotMatch(
    kvBinding.id,
    /^[0-9a-f]{32}$/i,
    'wrangler.jsonc KV namespace id must be a placeholder, not a real 32-hex id'
  );

  const doBindings = wrangler.durable_objects?.bindings;
  assert.ok(Array.isArray(doBindings), 'durable_objects.bindings must be configured');
  assert.ok(
    doBindings.some(b => b.name === 'SYNC_ROOM' && b.class_name === 'SyncRoom'),
    'durable_objects.bindings must bind SYNC_ROOM to SyncRoom'
  );

  assert.ok(Array.isArray(wrangler.migrations), 'migrations must be configured for Durable Object');
  assert.ok(
    wrangler.migrations.some(
      m => Array.isArray(m.new_sqlite_classes) && m.new_sqlite_classes.includes('SyncRoom')
    ),
    'migrations must use new_sqlite_classes containing SyncRoom for free plan'
  );

  const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
  assert.match(gitignore, /^wrangler\.local\.jsonc$/m, '.gitignore must ignore wrangler.local.jsonc');
});

test('F-01: X-Sync-Version headers, Access-Control-Expose-Headers, baseVersion CAS, and invalid_base_version', async () => {
  const env = makeEnv();
  const origin = 'https://ibka512.github.io';

  const preflight = await worker.fetch(
    new Request('https://sync.example/v1/state', {
      method: 'OPTIONS',
      headers: { Origin: origin }
    }),
    env
  );
  assert.equal(preflight.status, 200);
  assert.equal(preflight.headers.get('Access-Control-Allow-Headers'), 'Authorization, Content-Type');
  assert.equal(preflight.headers.get('Access-Control-Expose-Headers'), 'X-Sync-Version');

  for (const badBaseVersion of [-1, 1.5, '1', null, Number.MAX_SAFE_INTEGER + 1]) {
    const badRes = await worker.fetch(
      authedRequest('https://sync.example/v1/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ data: {}, updatedAt: 1000, deviceId: 'd', baseVersion: badBaseVersion })
      }),
      env
    );
    assert.equal(badRes.status, 400, `Expected 400 for baseVersion=${JSON.stringify(badBaseVersion)}`);
    assert.deepEqual(await badRes.json(), { error: 'invalid_base_version' });
  }

  const put1 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ data: { v: 1 }, updatedAt: 1000, deviceId: 'dev-1' })
    }),
    env
  );
  assert.equal(put1.status, 200);
  assert.equal(put1.headers.get('X-Sync-Version'), '1');
  assert.equal(put1.headers.get('Access-Control-Expose-Headers'), 'X-Sync-Version');

  const get1 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', { headers: { Origin: origin } }),
    env
  );
  assert.equal(get1.status, 200);
  assert.equal(get1.headers.get('X-Sync-Version'), '1');
  assert.equal(get1.headers.get('Access-Control-Expose-Headers'), 'X-Sync-Version');

  const put2 = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ data: { v: 2 }, updatedAt: 2000, deviceId: 'dev-2', baseVersion: 1 })
    }),
    env
  );
  assert.equal(put2.status, 200);
  assert.equal(put2.headers.get('X-Sync-Version'), '2');

  // CAS rejection even when incoming updatedAt (9999) is newer than stored (2000)
  const casConflict = await worker.fetch(
    authedRequest('https://sync.example/v1/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ data: { v: 99 }, updatedAt: 9999, deviceId: 'dev-1', baseVersion: 1 })
    }),
    env
  );
  assert.equal(casConflict.status, 409);
  assert.equal(casConflict.headers.get('X-Sync-Version'), '2');
  assert.equal(casConflict.headers.get('Access-Control-Expose-Headers'), 'X-Sync-Version');
  assert.deepEqual(await casConflict.json(), {
    error: 'stale',
    updatedAt: 2000,
    deviceId: 'dev-2',
    data: { v: 2 }
  });
});
