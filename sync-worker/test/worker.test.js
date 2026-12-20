'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/index.js';

const VALID_CODE = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345'; // 32 chars
const OTHER_CODE = 'ZyXwVuTsRqPoNmLkJiHgFeDcBa987654_-'; // 34 chars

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

function makeEnv(kv = createFakeKV()) {
  return { ZHONGRI_SYNC: kv };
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

  // Verify KV key is hashed and never stores plaintext sync code
  const keys = [...kv.store.keys()];
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^state:[0-9a-f]{64}$/);
  assert.equal(keys[0].includes(VALID_CODE), false);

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
    ZHONGRI_SYNC: {
      async get() {
        throw new Error('KV outage');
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
