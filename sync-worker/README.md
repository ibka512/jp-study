# zhongri-sync

Cloudflare Worker + Durable Object (`SyncRoom`, SQLite-backed) backend for **jp-study** free cloud sync, with transparent lazy migration from legacy KV (`ZHONGRI_SYNC`).

## Architecture & Migration

- Each sync code maps to a dedicated `SyncRoom` Durable Object keyed by `sha256(syncCode)` (`SYNC_ROOM` binding), serializing read-compare-write operations and maintaining a monotonic internal `version` counter per write.
- Legacy KV fallback: when a `SyncRoom` has no stored record yet, it checks `ZHONGRI_SYNC` (`state:<sha256-hex>`), imports the legacy record into Durable Object storage (`version: 1`), and then proceeds with normal `GET` or `PUT` (including `updatedAt` staleness comparison so an older `PUT` returns `409 stale` without overwriting).
- Durable Objects migration uses `new_sqlite_classes` so it runs on Cloudflare Workers Free plan.

## Endpoints

All responses return JSON with `Cache-Control: no-store`.

- `GET /health` → `200 {"ok":true}`
- `GET /v1/state` → Requires `Authorization: Bearer <sync-code>`. Returns `404 {"error":"empty"}` if unset, or `200 {"data", "updatedAt", "deviceId"}`.
- `PUT /v1/state` → Requires `Authorization: Bearer <sync-code>`. Body `{data, updatedAt, deviceId}` (`data` object, `updatedAt` non-negative integer ms within +5m skew, body `<= 1.5 MiB` else `413`). Returns `200 {"ok":true,"updatedAt","deviceId"}` or `409 {"error":"stale","updatedAt","deviceId","data"}` without overwriting if `stored.updatedAt > incoming.updatedAt`.
- Rate limit (`/v1/state`) → Per sync code token bucket inside `SyncRoom` (capacity `30`, sustained `30 req/min` / 1 token per 2s). Returns `429 {"error":"rate_limited"}` with `Retry-After` and CORS headers.
- `OPTIONS *` → CORS preflight allowing `https://ibka512.github.io`, `https://ibka4536.loc.cc`, `https://localhost`, `capacitor://localhost`, `http://127.0.0.1:*`, and `http://localhost:*`.

## Security & Privacy

- Sync codes must be 32–128 chars matching `[A-Za-z0-9_-]`.
- Sync codes are never stored or logged in plaintext; DO room names use `<sha256-hex>` and legacy KV reads use `state:<sha256-hex>`.
- `wrangler.jsonc` in git is a **placeholder template only** — never commit real `account_id` or KV namespace `id`.

## Local Development & Test

```bash
node --check sync-worker/src/index.js && node --check sync-worker/test/worker.test.js
node --test sync-worker/test/worker.test.js
```

## Deploy (with local credentials)

1. Copy the template to `sync-worker/wrangler.local.jsonc` (ignored by `.gitignore`):

```bash
cp sync-worker/wrangler.jsonc sync-worker/wrangler.local.jsonc
```

2. Edit `sync-worker/wrangler.local.jsonc` and replace the placeholders with your real Cloudflare values:
   - `account_id`: replace `<YOUR_CLOUDFLARE_ACCOUNT_ID>`
   - `kv_namespaces[0].id`: replace `<YOUR_KV_NAMESPACE_ID>` (keep the legacy `ZHONGRI_SYNC` binding so existing users migrate seamlessly)

3. Deploy using the local config file:

```bash
cd sync-worker && wrangler deploy -c wrangler.local.jsonc
```
