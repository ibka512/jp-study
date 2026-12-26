## Project

钟日 (`jp-study` / `com.ibka.zhongri`) is an offline-first bilingual (Japanese JLPT N5–N1 + English CET-4/CET-6/专升本) vocabulary learning PWA and Capacitor 8 Android app, built with pure native HTML/CSS/JS and an optional Cloudflare Worker / Durable Object cloud sync backend (`sync-worker/`), currently in production release stage (`V9.2`).

## Commands

Safe-to-run commands verified in this repository:

- `npm test` — runs 234+ Node.js unit/integration tests across `tests/*.test.js` and `sync-worker/test/worker.test.js`
- `python3 -m unittest discover -s tests -p "test_*.py" -v` — runs Python wordbank compiler, root, and semantic-bridge unit tests
- `npm run check:assets` — verifies `sw.js` precache manifest matches `index.html` with zero drift
- `npm run sync:assets` — regenerates `@sync-shell-assets` blocks in `sw.js` from `index.html`
- `npm run test:smoke` — runs Chromium end-to-end smoke test via `ego-browser`
- `~/.gemini/config/bin/agy-evals` — runs project regression evals under `evals/*.json`
- `python3 -m http.server 8080` — starts local static preview server on port 8080

Unlisted or destructive commands (`rm -rf`, `git reset --hard`, `wrangler deploy`, `npm run android:debug` / keystore operations, destructive git pushes) require explicit user approval before running.

## Ownership

- **Frontend runtime**: root `*.js`, `*.css`, `index.html`, `sw.js`
- **Cloud sync backend**: `sync-worker/` (never commit `sync-worker/wrangler.local.jsonc`)
- **Offline tooling & build scripts**: `tools/`, `scripts/`
- **Tests & evals**: `tests/`, `evals/` (eval cases are append-only unless explicitly deprecated with reason)
- **Verifier role**: strictly read-only; never modifies repository files

## Done means

- `npm run check:assets`, `npm test`, `python3 -m unittest discover -s tests -p "test_*.py" -v`, and `~/.gemini/config/bin/agy-evals` are all green.
- Any edit to cached JS/CSS assets bumps `?v=` in `index.html`, increments `CACHE_NAME` in `sw.js`, and runs `npm run sync:assets && npm run check:assets`.
- Zero untracked secrets (`*.keystore`, `wrangler.local.jsonc`).

## Never

- Never commit real Cloudflare `account_id`, KV IDs, API keys, `wrangler.local.jsonc`, or `*.keystore`.
- Never hand-edit `@sync-shell-assets` blocks in `sw.js` without `npm run sync:assets`.
- Never introduce frontend frameworks/bundlers, skip `escapeHTML` on user-controlled HTML, or break bilingual storage isolation / lazy-loaded wordbank retention.
- Never deploy (`wrangler deploy`), modify GitHub Actions release secrets, or force-push `main` without explicit user authorization.
