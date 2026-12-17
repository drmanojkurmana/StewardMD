---
tags: [module, prepnucleus]
status: built 2026-12-09 behind flags (client + server default OFF)
flag: smd_prep_cohort (client, default OFF; ?cohort=1 or localStorage smd_prep_cohort = "1" turns on), PREP_COHORT_ON (server env var === "1", default OFF -> 404)
---
# PrepNucleus Cohort

Opt-in weekly college batch leaderboards inside [[PrepNucleus]] for medical students and interns. Members join via their verified profile college or a batch invite code shared by a batch admin, and compare weekly IST questions answered, accuracy %, and daily streak.

## Flags and defaults
- **Client flag:** `smd_prep_cohort` in `prep-cohort-flags.js` (default `false`; `?cohort=1` or `localStorage.smd_prep_cohort = "1"`). When off, `prep-loader.js` does not load `prep-cohort.js` or `prep-cohort.css`, PrepNucleus Home and Menu show no Cohort UI, and zero `/api/prep/cohort` calls are made.
- **Server flag:** `PREP_COHORT_ON` read via `String(env.PREP_COHORT_ON) === "1"` (default off -> 404). Intentionally omitted from `wrangler.toml` `[vars]` due to the 128 text-binding limit; set via Pages environment variables / secrets when ready to enable.

## Files
- Client flags: `prep-cohort-flags.js` (loaded by `index.html`).
- Client loader/wiring: `prep-loader.js` (lazy-loads `prep-cohort.js` and `prep-cohort.css` when `smd_prep_cohort` is on), `prep.js` (Home Batch card `#pnCohortHome`, Menu row, `record()` `noteAnswer` hook, `ch-*` action forwarding, `back()` / `leave()`), `sw.js` (`CACHE` bumped).
- Client UI & state: `prep-cohort.js` (`window.PREP_COHORT`, ES5 IIFE), `prep-cohort.css` (scoped `.pn-root`, `--pn-*` tokens for light and dark).
- Server routes & helpers: `functions/api/prep/cohort/[[path]].js`, `functions/_prep-cohort.js`.
- D1 schema: `prep-arena-worker/migrations/0011_prep_cohort.sql` and `prep-arena-worker/schema.sql` (`cohort_batches`, `cohort_members`, `cohort_daily` on `PREP_ARENA_DB`, plus lazy `ensureCohortTables`).

## Privacy and anti-cheat invariants
- Keys use `uidh = sha256(uid)` (24-hex prefix); no emails, raw UIDs, or PHI are stored in D1 or returned in API responses.
- Display names use first name plus last initial (`shortDisplayName`), stripping `"Dr."` and falling back to `"Student <4hex>"` if the claim is an email.
- Members can toggle visibility (`POST /api/prep/cohort/visibility`) to hide/show themselves on the board, or leave anytime (`POST /api/prep/cohort/leave` or `DELETE /api/prep/cohort`) which wipes membership and daily counts and reassigns admin or cleans up empty batches.
- Anti-cheat: daily counts are clamped to `[0, 500]`, `correct <= answered`, only days in `[today - 14d, today]` IST are accepted, and routes are rate-limited via `usageKv`.

## How to test
- Unit + server + client pure logic tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/prep-cohort.test.mjs`
- Headless Chrome CDP UI test (dark + light at 390px, flag off/on, join by verified college & code, weekly board, hide/unhide, leave, 44px targets, 16px inputs):
  `node test/run-prep-cohort-ui.mjs`
- Manual in-app check: pass `?prep=1&cohort=1` (with server `PREP_COHORT_ON=1` and `PREP_ARENA_DB` migrated with `0011_prep_cohort.sql`).

## Open owner decisions
1. **Enablement timing:** Set `PREP_COHORT_ON=1` on Cloudflare Pages and flip `smd_prep_cohort` default to `true` in `prep-cohort-flags.js` when ready for launch.
2. **D1 migration:** Apply `prep-arena-worker/migrations/0011_prep_cohort.sql` to remote `prep-arena-db` (also auto-created lazily via `ensureCohortTables`).
3. **Daily cap tuning:** `MAX_DAILY_ANSWERED` is currently `500` per IST day (`functions/_prep-cohort.js` and `prep-cohort.js`); adjust if marathon mock days need a higher ceiling.
