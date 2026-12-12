# zhongri-sync

Cloudflare Worker + KV backend for **jp-study** free cloud sync.

## Endpoints

All responses return JSON with `Cache-Control: no-store`.

- `GET /health` → `200 {"ok":true}`
- `GET /v1/state` → Requires `Authorization: Bearer <sync-code>`. Returns `404 {"error":"empty"}` if unset, or `200 {"data", "updatedAt", "deviceId"}`.
- `PUT /v1/state` → Requires `Authorization: Bearer <sync-code>`. Body `{data, updatedAt, deviceId}` (`data` object, `updatedAt` non-negative integer ms, body `<= 1.5 MiB` else `413`). Returns `409 {"error":"stale","updatedAt","deviceId","data"}` without overwriting if `stored.updatedAt > incoming.updatedAt`.
- `OPTIONS *` → CORS preflight allowing `https://ibka512.github.io`, `http://127.0.0.1:*`, `http://localhost:*`, and `null` (`file://`).

## Security & Privacy

- Sync codes must be 32–128 chars matching `[A-Za-z0-9_-]`.
- Sync codes are never stored or logged in plaintext; KV stores `state:<sha256-hex>`.

## Local Development & Test

```bash
node --test sync-worker/test/*.test.js
wrangler dev --local --config sync-worker/wrangler.jsonc
```

## Deploy

```bash
cd sync-worker && wrangler deploy
```
