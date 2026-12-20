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
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(body, status = 200, corsHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders
    }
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

async function handleGetState(kv, key, corsHeaders) {
  const raw = await kv.get(key);
  if (raw === null || raw === undefined) {
    return jsonResponse({ error: 'empty' }, 404, corsHeaders);
  }
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return jsonResponse(
    {
      data: parsed.data,
      updatedAt: parsed.updatedAt,
      deviceId: parsed.deviceId ?? ''
    },
    200,
    corsHeaders
  );
}

async function handlePutState(request, kv, key, corsHeaders) {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'payload_too_large' }, 413, corsHeaders);
    }
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'payload_too_large' }, 413, corsHeaders);
  }

  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400, corsHeaders);
  }

  if (!isPlainObject(body)) {
    return jsonResponse({ error: 'invalid_json' }, 400, corsHeaders);
  }

  const { data, updatedAt, deviceId } = body;
  if (!isPlainObject(data)) {
    return jsonResponse({ error: 'invalid_data' }, 400, corsHeaders);
  }
  const maxAllowedUpdatedAt = Date.now() + MAX_FUTURE_SKEW_MS;
  if (
    typeof updatedAt !== 'number' ||
    !Number.isInteger(updatedAt) ||
    !Number.isSafeInteger(updatedAt) ||
    updatedAt < 0 ||
    updatedAt > maxAllowedUpdatedAt
  ) {
    return jsonResponse({ error: 'invalid_updated_at' }, 400, corsHeaders);
  }
  if (deviceId !== undefined && typeof deviceId !== 'string') {
    return jsonResponse({ error: 'invalid_device_id' }, 400, corsHeaders);
  }
  const cleanDeviceId = typeof deviceId === 'string' ? deviceId.slice(0, 128) : '';

  const existingRaw = await kv.get(key);
  if (existingRaw !== null && existingRaw !== undefined) {
    const stored = typeof existingRaw === 'string' ? JSON.parse(existingRaw) : existingRaw;
    if (typeof stored?.updatedAt === 'number' && stored.updatedAt > updatedAt) {
      return jsonResponse(
        {
          error: 'stale',
          updatedAt: stored.updatedAt,
          deviceId: stored.deviceId ?? '',
          data: stored.data
        },
        409,
        corsHeaders
      );
    }
  }

  const record = {
    data,
    updatedAt,
    deviceId: cleanDeviceId
  };
  await kv.put(key, JSON.stringify(record));
  return jsonResponse({ ok: true, updatedAt, deviceId: cleanDeviceId }, 200, corsHeaders);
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

      const kv = env?.ZHONGRI_SYNC;
      if (!kv) {
        return jsonResponse({ error: 'kv_not_configured' }, 500, corsHeaders);
      }

      const hash = await sha256Hex(auth.token);
      const kvKey = `state:${hash}`;

      if (request.method === 'GET') {
        return await handleGetState(kv, kvKey, corsHeaders);
      }
      return await handlePutState(request, kv, kvKey, corsHeaders);
    } catch {
      return jsonResponse({ error: 'internal_error' }, 500, corsHeaders);
    }
  }
};
