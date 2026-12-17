---
tags: [module, growth, referral, entitlements]
status: built (flag OFF)
flag: smd_referral2 (def OFF, ?referral2=1) · env REFERRAL2_ON (def OFF, "1")
---
# Two-Sided Referral & Unit Invites

A doctor invites colleagues using a personal 8-character invite code. When the invitee signs up and completes BOTH mobile phone verification (`phoneVerified === true`) AND clinician/trainee verification (`verified === true || traineeVerified === true`), both the referrer and the referee receive 30 days of StewardMD Pro (`grantPro`), or 30 extra days of PrepNucleus Pro (`grantPrep`) for PrepNucleus-only accounts.

PrepNucleus referrals (`functions/_prep_pro.js` and `prep-pro.js`) are also extended behind the same flags: `recordReferral` resolves personal `ref:code:<CODE>` codes in addition to `SMD-XXXXXX` IDs, and `fulfilPrep` awards 30 extra PrepNucleus Pro days to the referee too on their first paid purchase.

## Flags & Defaults
- Client flag: `smd_referral2` in `referral-flags.js` (`window.SMD_REFERRAL_FLAGS`), **default OFF** (`?referral2=1` or `localStorage.smd_referral2="1"` enables).
- Server switch: env `REFERRAL2_ON === "1"`, **default OFF** (`/api/referral/*` returns `404` when off; PrepNucleus remains one-sided when off).
- Monthly cap: env `REFERRAL_MAX_PER_MONTH` (default `10`).
- Reward duration: env `REFERRAL_REWARD_DAYS` (default `30`).

## Key Files
- `functions/_referral.js` — KV code minting (`ref:uid:<uid>`, `ref:code:<CODE>`), status/stats, pending pre-verification save, and `claimReferral` (phone + clinician gate, idempotent `ref:ledger:<uid>`, self-referral phone/uid checks, same-device `X-SMD-HW`/`X-SMD-Device`/`_devices.js` checks, canonical email alias checks, monthly cap, `grantPro`/`grantPrep` rewards).
- `functions/api/referral/[[path]].js` — Authenticated Pages Functions router (`GET /`, `/code`, `/status`; `POST /claim`, `POST /pending`).
- `functions/_prep_pro.js` — Extended `recordReferral` and `fulfilPrep` for two-sided PrepNucleus bonus when `REFERRAL2_ON === "1"`.
- `referral-flags.js` — `SMD_REFERRAL_FLAGS` registry (`smd_referral2`).
- `referral.js` — `SMD_REFERRAL` ES5 client module: pure helpers, authenticated `/api/referral/*` client with `X-SMD-HW` + `X-SMD-Device` headers, Capacitor `Share` plugin / clipboard fallback, auto-claim on `smd:phone-verified` / `smd:clinician-verified`, Profile card & Settings sheet UI.
- `home.js` — Invite colleagues card in Profile (`openAccountPage`) + dedicated `SMD_openInviteSheet` pushed sheet.
- `sidebar-redesign.js` & `settings-ui.js` — Settings > Account > "Invite colleagues" row (`PUSH.invite = 1`).
- `profile-setup.js` & `onboard-v2.js` — Optional invite code input during onboarding (Step 3 in `onboard-v2.js`, optional field in `profile-setup.js`).
- `verify.js` — Dispatches `smd:clinician-verified` when `verified` or `trainee_verified` completes.
- `prep-pro.js` — Two-sided referral copy and personal code placeholder behind `smd_referral2`.

## How to Test
- Unit tests (server + route + PrepNucleus + client pure helpers + flags):
  ```sh
  node --test --experimental-test-module-mocks test/referral-server.test.mjs test/referral-route.test.mjs test/prep-pro-server.test.mjs test/referral-client.test.mjs test/prep-pro.test.mjs test/onboard-v2.test.mjs
  ```
- Headless browser UI verification (flag OFF no-op, flag ON Profile card, Share/copy, Settings push sheet, onboarding code entry, claim/unverified/self-referral/cap states, PrepNucleus copy, 390px light & dark):
  ```sh
  node test/run-referral-ui.mjs
  ```

## Open Owner Decisions
1. Flip `REFERRAL2_ON=1` in Pages environment variables and `smd_referral2` default in `referral-flags.js` when ready for production rollout.
2. Confirm `REFERRAL_MAX_PER_MONTH` (currently `10`) and `REFERRAL_REWARD_DAYS` (currently `30`).
