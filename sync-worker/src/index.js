const MAX_BODY_BYTES = 1572864; // 1.5 MiB
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const SYNC_CODE_REGEX = /^[A-Za-z0-9_-]{32,128}$/;
const LOCAL_ORIGIN_REGEX = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/;
const ALLOWED_EXACT_ORIGINS = new Set([
  'https://ibka512.github.io',
  'https://ibka4536.loc.cc',
  'https://localhost',
  'capacitor://localhost'
]);

const STORAGE_RECORD_KEY = 'record';
const SYNC_HASH_HEADER = 'X-Sync-Hash';
// Token bucket per sync code: 30 burst capacity, 30 req/min sustained (1 token / 2s).
// shortcut: in-memory DO bucket resets on DO eviction; acceptable for burst/abuse protection without extra storage writes.
const RATE_LIMIT_CAPACITY = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_REFILL_PER_MS = RATE_LIMIT_CAPACITY / RATE_LIMIT_WINDOW_MS;

function isAllowedOrigin(origin) {
  if (!origin) return false;
  return ALLOWED_EXACT_ORIGINS.has(origin) || LOCAL_ORIGIN_REGEX.test(origin);
}

function corsHeadersFor(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return {};
  if (!isAllowedOrigin(origin)) {
    return { Vary: 'Origin' };
  }
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Expose-Headers': 'X-Sync-Version',
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function withCorsHeaders(response, corsHeaders) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(corsHeaders)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function extractBearerToken(request) {
  const auth = request.headers.get('Authorization');
  if (!auth) return { ok: false, status: 401, error: 'unauthorized' };
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return { ok: false, status: 401, error: 'unauthorized' };
  const token = match[1].trim();
  if (!token) return { ok: false, status: 401, error: 'unauthorized' };
  if (!SYNC_CODE_REGEX.test(token)) {
    return { ok: false, status: 400, error: 'invalid_sync_code' };
  }
  return { ok: true, token };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function parsePutPayload(request) {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'payload_too_large' };
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'payload_too_large' };
  }

  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' };
  }

  if (!isPlainObject(body)) {
    return { ok: false, status: 400, error: 'invalid_json' };
  }

  const { data, updatedAt, deviceId, baseVersion } = body;
  if (!isPlainObject(data)) {
    return { ok: false, status: 400, error: 'invalid_data' };
  }
  const maxAllowedUpdatedAt = Date.now() + MAX_FUTURE_SKEW_MS;
  if (
    typeof updatedAt !== 'number' ||
    !Number.isInteger(updatedAt) ||
    !Number.isSafeInteger(updatedAt) ||
    updatedAt < 0 ||
    updatedAt > maxAllowedUpdatedAt
  ) {
    return { ok: false, status: 400, error: 'invalid_updated_at' };
  }
  if (deviceId !== undefined && typeof deviceId !== 'string') {
    return { ok: false, status: 400, error: 'invalid_device_id' };
  }
  if (
    baseVersion !== undefined &&
    (typeof baseVersion !== 'number' ||
      !Number.isInteger(baseVersion) ||
      !Number.isSafeInteger(baseVersion) ||
      baseVersion < 0)
  ) {
    return { ok: false, status: 400, error: 'invalid_base_version' };
  }
  const cleanDeviceId = typeof deviceId === 'string' ? deviceId.slice(0, 128) : '';
  return { ok: true, data, updatedAt, deviceId: cleanDeviceId, baseVersion };
}

export class SyncRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this._queue = Promise.resolve();
    this._tokens = RATE_LIMIT_CAPACITY;
    this._lastRefillAt = null;
  }

  _enqueue(task) {
    const next = this._queue.then(task, task);
    this._queue = next.catch(() => {});
    return next;
  }

  _consumeRateLimit(now) {
    if (this._lastRefillAt === null) {
      this._lastRefillAt = now;
    } else if (now > this._lastRefillAt) {
      const elapsed = now - this._lastRefillAt;
      this._tokens = Math.min(
        RATE_LIMIT_CAPACITY,
        this._tokens + elapsed * RATE_LIMIT_REFILL_PER_MS
      );
      this._lastRefillAt = now;
    }
    if (this._tokens < 1) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((1 - this._tokens) / RATE_LIMIT_REFILL_PER_MS / 1000)
      );
      return { allowed: false, retryAfterSec };
    }
    this._tokens -= 1;
    return { allowed: true, retryAfterSec: 0 };
  }

  async _loadRecord(kvKey) {
    const stored = await this.state.storage.get(STORAGE_RECORD_KEY);
    if (stored !== undefined && stored !== null) {
      return typeof stored === 'string' ? JSON.parse(stored) : stored;
    }

    const kv = this.env?.ZHONGRI_SYNC;
    if (!kv || !kvKey) return null;

    const legacyRaw = await kv.get(kvKey);
    if (legacyRaw === null || legacyRaw === undefined) return null;

    const parsed = typeof legacyRaw === 'string' ? JSON.parse(legacyRaw) : legacyRaw;
    const migrated = {
      data: parsed.data,
      updatedAt: parsed.updatedAt,
      deviceId: parsed.deviceId ?? '',
      version: Number.isInteger(parsed.version) && parsed.version >= 1 ? parsed.version : 1
    };
    await this.state.storage.put(STORAGE_RECORD_KEY, migrated);
    return migrated;
  }

  async _handleGet(kvKey) {
    const record = await this._loadRecord(kvKey);
    if (!record) {
      return jsonResponse({ error: 'empty' }, 404);
    }
    const version = Number.isInteger(record.version) && record.version >= 1 ? record.version : 1;
    return jsonResponse(
      {
        data: record.data,
        updatedAt: record.updatedAt,
        deviceId: record.deviceId ?? ''
      },
      200,
      { 'X-Sync-Version': String(version) }
    );
  }

  async _handlePut(request, kvKey) {
    const parsedPayload = await parsePutPayload(request);
    if (!parsedPayload.ok) {
      return jsonResponse({ error: parsedPayload.error }, parsedPayload.status);
    }

    const { data, updatedAt, deviceId, baseVersion } = parsedPayload;
    return this._enqueue(async () => {
      const existing = await this._loadRecord(kvKey);
      const existingVersion = existing
        ? (Number.isInteger(existing.version) && existing.version >= 1 ? existing.version : 1)
        : 0;
      if (baseVersion !== undefined && existing && existingVersion !== baseVersion) {
        return jsonResponse(
          {
            error: 'stale',
            updatedAt: existing.updatedAt,
            deviceId: existing.deviceId ?? '',
            data: existing.data
          },
          409,
          { 'X-Sync-Version': String(existingVersion) }
        );
      }
      if (existing && typeof existing.updatedAt === 'number' && existing.updatedAt > updatedAt) {
        return jsonResponse(
          {
            error: 'stale',
            updatedAt: existing.updatedAt,
            deviceId: existing.deviceId ?? '',
            data: existing.data
          },
          409,
          { 'X-Sync-Version': String(existingVersion) }
        );
      }

      const record = {
        data,
        updatedAt,
        deviceId,
        version: existingVersion + 1
      };
      await this.state.storage.put(STORAGE_RECORD_KEY, record);
      return jsonResponse(
        { ok: true, updatedAt, deviceId },
        200,
        { 'X-Sync-Version': String(record.version) }
      );
    });
  }

  async fetch(request) {
    try {
      const rate = this._consumeRateLimit(Date.now());
      if (!rate.allowed) {
        return jsonResponse({ error: 'rate_limited' }, 429, {
          'Retry-After': String(rate.retryAfterSec)
        });
      }

      const hash = request.headers.get(SYNC_HASH_HEADER);
      const kvKey = hash ? `state:${hash}` : null;

      if (request.method === 'GET') {
        return await this._enqueue(() => this._handleGet(kvKey));
      }
      if (request.method === 'PUT') {
        return await this._handlePut(request, kvKey);
      }
      return jsonResponse({ error: 'method_not_allowed' }, 405);
    } catch {
      return jsonResponse({ error: 'internal_error' }, 500);
    }
  }
}

export default {
  async fetch(request, env) {
    const corsHeaders = corsHeadersFor(request);
    try {
      const origin = request.headers.get('Origin');
      if (origin && !isAllowedOrigin(origin)) {
        return jsonResponse({ error: 'origin_not_allowed' }, 403, corsHeaders);
      }
      if (request.method === 'OPTIONS') {
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/health') {
        return jsonResponse({ ok: true }, 200, corsHeaders);
      }

      if (url.pathname !== '/v1/state') {
        return jsonResponse({ error: 'not_found' }, 404, corsHeaders);
      }

      if (request.method !== 'GET' && request.method !== 'PUT') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, corsHeaders);
      }

      const auth = extractBearerToken(request);
      if (!auth.ok) {
        return jsonResponse({ error: auth.error }, auth.status, corsHeaders);
      }

      const syncRoom = env?.SYNC_ROOM;
      if (
        !syncRoom ||
        typeof syncRoom.idFromName !== 'function' ||
        typeof syncRoom.get !== 'function'
      ) {
        return jsonResponse({ error: 'sync_room_not_configured' }, 500, corsHeaders);
      }

      const hash = await sha256Hex(auth.token);
      const stub = syncRoom.get(syncRoom.idFromName(hash));

      const forwardHeaders = new Headers(request.headers);
      forwardHeaders.delete('Authorization');
      forwardHeaders.set(SYNC_HASH_HEADER, hash);
      const doInit = {
        method: request.method,
        headers: forwardHeaders
      };
      if (request.method === 'PUT' && request.body) {
        doInit.body = request.body;
        doInit.duplex = 'half';
      }
      const doRequest = new Request(request.url, doInit);
      const doResponse = await stub.fetch(doRequest);
      return withCorsHeaders(doResponse, corsHeaders);
    } catch {
      return jsonResponse({ error: 'internal_error' }, 500, corsHeaders);
    }
  }
};
