---
tags: [module, identity, cross-cutting]
status: live after merge (not phone-tested yet)
flag: localStorage smd_sso = "0" (kill switch, default ON) · server MODULE_SUBSCRIPTIONS_LIVE (default off)
---
# One Sign-In (SMD_SSO)

One sign-in for the whole app: sign in once and every module opens; which modules an account may open is decided by
one rule, on the phone and on the server. Owner 2026-12-19: "After sign in AnatoMotion is again asking for sign in ...
same with CliniX and other modules ... one single sign-in ... based on subscription ... fix this forever."

## Root cause it fixes
"Signed in" meant two things. The saved account record (localStorage `stewardmd_account`, app.js) drove the gate, Home
and the account sheet; the live Firebase session (the only identity the server accepts) is restored from the phone a
moment AFTER launch (Firebase loads lazily at idle). About 100 files read `currentUser` / `getIdToken` on their own, so a
module that asked before the restore, or after the session was lost, got "no token" and showed its own "Sign in" while
the gate stayed closed (it read the record). prep-bank-client.js already carried a workaround message for this case
(2026-11-07: "sign out, sign in again").

## Key files
- `smd-sso.js` (`window.SMD_SSO`, loaded before app.js) — `state()` restoring/in/out, `ready(ms)`, `token({force, wait})`
  (waits for the restore, bounded), `signedIn()`, `sessionLost()`, `onChange(fn)` (+ window event `smd:auth`),
  `access(id)` / `open(id, fn)` (the one door), `signIn(reason)` / `showGate(reason)` (the one sheet, `#accountGate`),
  `MODULES` (ids = Home ACT keys). A "no user" answer is confirmed after 1.5 s before it counts as signed out. Last
  restore result in localStorage `smd_sso_diag` and the console (`[StewardMD] sign-in:`).
- `id-token.js` — `SMD_IDTOKEN_REFRESH` waits for the restore; `SMD_IDTOKEN_SET` / `SMD_IDTOKEN_CLEAR` fed by SSO.
- `prep-bank-client.js` — token from `SMD_SSO.token()`; the session remembers the uid it was minted for (`forUid`) and
  is dropped on every account change; a refused token (`login-required`) is fetched again once.
- `account-required.js` — signed in = SMD_SSO.signedIn(); a lost session brings the gate back with "Please sign in again".
- `account.js` — `SMD_ACCOUNT.profile().signedIn` = SMD_SSO.signedIn(); SSO changes reach every SMD_ACCOUNT listener.
- `home.js` `gateModules()` — every ACT entry whose key is in SMD_SSO MODULES opens through `SMD_SSO.open()`.
- `anatomotion.mjs` — no own sign-in text: a real sign-out raises the one sheet and the 3D reloads by itself after;
  one renewal of a refused session; bank bytes through `CapacitorWebFetch` (CapacitorHttp returns text and corrupts binary).
- Server: `functions/_module_access.js` (MODULES with their `app/<folder>/` bank prefixes, `moduleAccess`, `accessMap`),
  `functions/api/access.js` (GET /api/access), bank route step 5b (402 needsProBody for a module's files when live).

## Subscriptions
Off today: every signed-in account holds every module, nothing changes. To go live set `MODULE_SUBSCRIPTIONS_LIVE=1`
(KV `billing:cfg` flags, no redeploy). Then a `pro` module needs `requirePro()` (verified week, paid, owner); the app
reads `/api/access` per account (cached `smd_access:<uid>`) and shows the Pro explainer instead of opening. Signed
picture URLs (`?sig=`) carry no token, so pictures are not module-checked; JSON and binary module files are.

## Rules
- New code never reads `currentUser` / `getIdToken` itself: use `SMD_SSO.token()`, `signedIn()`, `open()`.
  `test/smd-sso.test.mjs` fails if a file outside the 2026-12-19 baseline does (the list may only shrink).
- Never show a module-specific "sign in" prompt; call `SMD_SSO.signIn('module')`.
- The tester / reviewer login (device-only, no Firebase) counts as signed in for opening screens, never as a lost session.

## Tests
`test/smd-sso.test.mjs` (restore race, bank session per account, lost session -> one gate, tester, one door, load
order, AnatoMotion wiring, ratchet), `test/module-access.test.mjs` (server rule off/live, /api/access).
