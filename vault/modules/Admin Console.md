# Admin Console

The owner dashboard is served at `/admin`. `admin/index.html` retains existing authenticated API calls. `admin/dashboard.css` and `admin/dashboard.js` provide the September 2026 redesign.

- Responsive navigation, black system dark mode, keyboard search (Cmd/Ctrl K), focus management, labeled controls, per-workspace jump lists, and pinned workspaces. Local storage contains workspace IDs only.
- Dashboard metrics use existing endpoints, with visible failure states and manual refresh. Costs are labeled estimates. Navigation to Medical sources no longer automatically triggers a crawl.
- Guided maintenance, minimum-build, and upgrade URL controls synchronize with the JSON editor and preserve banners and feature flags. Saves use the existing owner-gated config endpoint; errors are visible and duplicate clicks are blocked while saving.
- Admin activity reads `/api/ai/admin/audit`: latest 60 AI/fleet control changes, not a complete audit archive. Records render escaped; filtering is local. OTA history remains in App updates.
- EMR Connect is directly linked. Existing user, billing, AI, content, release, and institution controls remain available. No permissions or production settings were changed by the redesign.

Verification: `node test/run-admin-dashboard-ui.mjs` uses the real page with synthetic auth/API fixtures; covers search, pinning, configuration preservation, activity escaping/filtering, errors/recovery, sign-out gating, mobile navigation, 320/390/768/1440px layouts, and light/black appearances. Screenshots go to `/tmp/stewardmd-admin-dashboard`. Existing OTA and tenants browser harnesses plus `test/remoteconfig.test.mjs` also pass. Production owner operations are not exercised by these fixtures.

Recovery: `codex/admin-dashboard` isolates the redesign; revert its release commit to recover the preceding console.

## User control (2026-10-08)
Owner: "control users who just signed up, see their profile, activate or deactivate, give any subscription,
enable limits specific to that account and see usage by account." Pane `userctl` in `admin/index.html`.
- **List:** `GET /api/ai/admin/users-recent?days=&filter=all|pending|unverified|verified|pro|disabled&q=`.
  Newest first from `lifecycle:u:<uid>` metadata (`firstSeen`), joined with the Firebase account (batch
  `accounts:lookup`, 100 per call) and the verification record `icu:doctor:<uid>`. Counts: today, week, window.
  An exact email that is not in the window still opens via `user-detail?email=`.
- **Detail:** `GET /api/ai/admin/user-detail?uid=|email=`: account, claims (known keys only), profile/self
  (known fields only), verification (no storage keys), plan + features (`adminLookup`), per-account module
  limits, 7 days of usage (`doctorUsageSummary` on `em:<email>`).
- **Both are read only** (`functions/_admin_users.js`). Every button calls an endpoint that already existed:
  `ai/admin/user-action` (sign-in on/off, verify/unverify, revoke Pro), `verifications/approve|reject`,
  `entitlements/admin/set-plan` (Pro / Physician / Clinician Pro / Ultimate / Trainee, 7d-1y or no end),
  `set-flag`/`clear-flag` (per-account features), `ai/admin/user-limit` (per-account daily limit per module,
  enforced even when app-wide caps are off), `entitlements/admin/set-budget` (monthly tokens).
- Owner-gated like every admin route (`aiAdminAuthed`: owner Google sign-in or the admin token).
- Tests: `test/admin-users.test.mjs` (joins, filters, search), `test/run-userctl-admin-ui.mjs` (real page,
  every action sends the right request).

## Pro daily MaiK tokens (2026-10-10)
AI control has "Pro: MaiK tokens per day" (app-wide; blank = default 20,000; shows the cost per Pro account on the live
model). User control's AI limits section has "MaiK tokens per day (Pro)" for one account: a number, Unlimited, or Use
app-wide, with today's use. Endpoints `admin/pro-tokens`, `admin/user-tokens`; details in [[modules/MaiK]].
Test: `test/run-userctl-admin-ui.mjs`, `test/maik-pro-daily-tokens.test.mjs`.

## Colleague reports (2026-12-12)
Pane `colreports` in `admin/index.html` ("Colleague reports", under Users): reports doctors sent from
Colleagues about another doctor, newest first, from the owner-only `GET /api/kits/reports/all`. Reported and
reporter names, the reported doctor's specialty and the reason render escaped; no registration numbers are
stored or shown. Reporting does not block anyone; use Block in the app for that. See [[Colleagues]].
Tests: the owner gate and storage shape in `test/kits-share.test.mjs`; the pane (endpoint call, escaped
rendering) in `test/run-admin-dashboard-ui.mjs`.

## Gotcha: one Google token per scope (2026-10-10)
`functions/_fbadmin.js serviceAccountToken` cached a single token for every scope, so after the User control
account lookup minted an `identitytoolkit` token, the Firestore profile read and the budget write reused it and got
403 "insufficient authentication scopes" (shown as `fs_get 403` / `fs_commit (403)`). It now caches per scope.
Test: `test/fbadmin-token-scope.test.mjs`.

## Verification email action links confirm before acting (2026-12-12, secvlink Finding 1)
The approve/reject links in the manual-review email (`functions/api/verify-doctor.js`) are signed by
`functions/_verify_action.js`: HMAC-SHA256 over `uid|action|reg|exp` with `VERIFY_ADMIN_TOKEN`, 7-day
expiry. Opening the link (`GET /api/verifications/action`) only shows a confirm page and changes nothing,
so inbox link scanners and prefetchers cannot approve or block anyone; the page's POST is what acts.
Expired, altered (including a swapped reg number or action) and old-format links (no `exp`, the previous
`uid|action` signature) are refused and show "open the admin console". Every value interpolated into the
confirm and result pages is HTML-escaped. Ships on with no flag (owner-approved security fix).
Tests: `test/verifications-action.test.mjs` (GET never changes state, tamper/expiry/old-format refused,
valid POST approves and rejects, escaping). Existing `verify-roles`, `trial-once-routes` and
`verify-nmc-live` suites still pass.

## PrepNucleus free access (2026-12-04)
User control gains a "PrepNucleus Pro" section (give for a period or with no end date, remove). The coupon card
is now "Coupons: Pro and PrepNucleus": choose what a code unlocks, and for PrepNucleus whether only verified
students and interns may redeem it. Details in [[modules/PrepNucleus]]. Test: `test/run-userctl-admin-ui.mjs`
(needs `CHROME=<chromium> CHROME_FLAGS=--no-sandbox` on Linux).

## ResearchMD (2027-01-01)
Pane `researchmd` in `admin/index.html` (under Users). Owner: "give full admin controls of research md for maik
tokens, plans activation".
- **Plans switch and plan table:** On / Off / Default for `RMD_PLANS_ON`, and for every plan (Starter, Researcher,
  Publisher, Thesis pass) and included tier (Resident Pro, Clinician Pro, Ultimate) the Razorpay price, paper credits
  per month and MaiK Tokens per period. Saved as `billing:cfg` overrides through `POST /api/billing/admin/config`
  (flags `RMD_PLANS_ON`, `RMD_CREDITS_<PLAN>`, `RMD_MT_<PLAN>`; prices `RMD_*_MONTHLY`, `RMD_THESIS_ONCE`); live in
  about 30 s with no redeploy. Blank = the code default. Store prices are set in each store, not here.
- **One account:** `GET/POST /api/ai/admin/rmd-user` (`functions/_rmd_admin.js`): plan, credits left, papers,
  MaiK Token wallet, free preview; give a plan for 1-730 days, add MaiK Tokens, reset used credits, give the
  preview again, end the monthly plan or thesis pass. Every change is in Admin activity (`rmd-user`).
- The admin flag beats the env var, so `RMD_PLANS_ON` no longer needs a Pages secret (the project is near the
  128-binding cap).
Tests: `test/rmd-admin.test.mjs`, `test/run-rmd-admin-ui.mjs`.
