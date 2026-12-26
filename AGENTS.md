# StewardMD — agent guide

Clinician-only medical decision-support app, mobile only: Capacitor 8 wraps the buildless
ES5-IIFE bundle (no bundler/TS) for iOS + Android; native shells render local `www/` and call
`stewardmd.in/api/*`. `stewardmd.in` is API/deploy host and marketing only, so say "the app" or
"the phone", not web app; a headless browser is only a test harness. If a fix works in the repo
but the owner cannot see it, suspect `www/` bundle, native rebuild, or OTA first.
Backend: Cloudflare Pages Functions (`functions/`) + Worker `stewardmd-api` (`worker/`,
api.stewardmd.in, D1 drug DB), Firebase auth (project `stewardmd-498ec`), Firestore, KV, R2.

## How to work

Goal and why first, route is yours; keep a prescribed step only where order matters for safety.
Define done as 3-5 checkable points, check once at the end against them, report against the
list. No per-step double-check/reviewer ritual, no forced delegation (sub-agents only for
genuinely parallel work), raise effort instead of adding emphasis. Owner gates stay: shipping
to phones, deleting, paying beyond an approved cap, and merging need the owner's explicit yes.
Full safety/UI/ResearchMD rules: `CLAUDE.md`.

## Read before touching a module

- `vault/modules/<Module>.md` first (flag + default, key files, status, gotchas); map `vault/Home.md`.
- Decisions (do not re-litigate): `vault/decisions/Decisions.md`. Deferred: `vault/Roadmap.md`.
- Session state incl. temp production values to revert: latest `vault/handoff/`.
- Infra/signing/toolchain: `vault/Infra.md`; runbooks `docs/*.md`.
- Vault is a map, not ground truth: verify against code, fix drift you find.

## Commands

- `npm test`: `node --test --experimental-test-module-mocks test/*.test.mjs test/connect/** rx-build` (Node 22+).
- UI/logic done also needs a headless-browser harness run, `test/run-<area>-ui.mjs`.
- `npm run eval:maik` offline MaiK regression eval (real KB, 4 GB heap).
- `npm run build:www` assembles `www/`; `npm run sync` = build:www + `cap sync`.
- `scripts/preflight.sh` before native builds (`RUN_TESTS=0` skips tests).
- Worker in `worker/`: `npm run check|dev|deploy` (wrangler 4 pinned; wrangler 3 breaks on wrangler.jsonc).
- No linter/formatter: `node --check <file>`, match surrounding style.
- CI: unit-tests, atlas-pipeline Python, maik-eval, merge-marker preflight; `deploy-worker.yml`
  path-filtered env-approved; `ota-stage.yml` stages to R2 candidate, never live.

## Architecture

- Flat per-feature JS/CSS at repo root (`icu.js`, `maik-*`, `surgx-*`, `clinix-*`) loaded by
  `index.html` (~2k lines, inline CSS). Feature = `<feature>.js` + `-model.js` pure logic +
  `-flags.js` registry + `-store.js` persistence where applicable.
- `window.SMD_AI` defined only in `reasoning.js` (~line 3771), decorated by `maik-engine.js`
  (KB-only / Cloud / On-device). Server `functions/api/ai/[[path]].js`: `/refine` Vertex router,
  `/explain` Gemini SSE, `/research`, per-feature kinds.
- MaiK flow: Intent Firewall (`kb/ai/maik-scope.js`, one shared allow-list predicate) then local
  KB (`kb/ai/maik-kb.js`) then `/refine` then Gemini `/explain`. Model `GEMINI_MODEL`
  (gemini-2.5-flash) or KV `ai:model:override`; Vertex primary, Developer API failover.
- Metering: `functions/_usage.js` (global rupee breaker, quotas, fail-open) +
  `functions/_ai_usage.js` (per-module caps, KV knobs). Identity server-derived from Firebase
  token or Cf-Access email; guests by hashed `X-SMD-Device`, fallback IP. Browser userId untrusted.
- App gate `authorise()`: Cf-Access email, bearer, X-App-Token, X-SMD-App, or allowlisted Origin;
  `APP_GATE_KEY` set means empty-Origin anonymous rejected.
- Pages middleware `functions/_middleware.js`: public browsers get marketing; app JS/vault/docs
  404; `/realapp` cookie unlocks. Keep its pass-through list intact.
- Persistence: KV `MAIK_KV` (non-gating writes in `waitUntil`), D1 drug/update/connect data,
  R2 (FollowCare photos 7-day, OTA bundles, models), Firestore (ICU collab, steward IDs, cases),
  device-local AES-GCM SURGX notes (no server copy).
- Deploy: push to `main` deploys Pages; Worker via GH action; phones get client changes via
  build-www, cap sync, store rebuild/reinstall, or OTA push.

## Invariants

- Claim a fix only after unit + headless-browser verification for UI/logic, checked once at end.
- Big/risky work behind a feature flag + git recovery point until owner approves.
- No secrets or PHI committed; keys outside repo; no PHI in URLs/logs/SMS; metering counters only.
- FollowCare never changes prescriptions, diagnoses definitively, or stops meds;
  DiagnosisMapper deterministic, no LLM.
- Safety gates fail closed at the loader seam (SURGX review/licence; unapproved content does not
  render). Enforce in server code; a prompt is a request, not a mechanism.
- No em-dash in app-facing text (MaiK output exempt). Brand "SURGˣ" in user strings only;
  keys/filenames ASCII `surgx`. Stage files explicitly; parallel sessions edit concurrently.
- ICU/GHIS styling inside `icu.js injectCSS()`; redesign layers additive/scoped (`.rds-*`).

## Cache-busting

Bump `?v=<token>` on every edited JS/CSS reference in `index.html` and the `sw.js` `CACHE` name
with deploy, or users keep stale files. `/surgx/` fetches use `?v=<contentVersion>`
(clinix-content.js unversioned, known gap). Service worker disabled on native. Verify the
running bundle's `?v=` via WebView inspector, not install messages.

## Fragile areas

- `index.html` boot scripts (auth gate, theme pre-paint, SW registration): order-sensitive.
- Native fetch = CapacitorHttp (buffers); streams use pristine XHR
  (`CapacitorWebXMLHttpRequest.fullObject`). iOS WebView debug: `ios_webkit_debug_proxy` USB +
  Target envelope (see CLAUDE.md).
- OTA: staging is not live; rollback raises version; kill switch first. Read
  `vault/modules/OTA Updates.md` + Decisions before touching.
- OPD: clinic/Connect sessions have `ghisToken === null`; workplace decides which EMR opens.
- Steward ID caches keyed by uid. `aiHeaders()` uses cached id token; reinstall wipes it and
  signed-in users degrade to guest until re-login.
- Open items (handoff 2026-08-25): prod `MAIK_GUEST_DAILY_LIMIT=300` reverts to 15;
  KV `ai:limits={"maik":500}` intentional; answer cache writes nothing (cause unknown);
  2 pre-existing failures in `test/functions/_research.test.mjs`.

## Env / secrets

Plaintext config in `wrangler.toml` [vars] and `[env.production.vars]` (named envs do not
inherit; duplicate bindings). Secrets via `wrangler pages secret put <NAME>`; `.dev.vars`
gitignored, template `.dev.vars.example`; never in vault/docs/code. Feature flags in
`<feature>-flags.js`; release-gated flags carry FLIP-BEFORE-RELEASE comments enforced by tests.
