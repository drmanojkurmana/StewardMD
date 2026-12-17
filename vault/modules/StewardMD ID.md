---
tags: [module, identity, cross-cutting]
status: live (mint) / flag-gated (anchor email)
flag: smd_steward_id_mint (def ON) · smd_steward_id (def OFF)
---
# StewardMD ID

Every user's permanent, human-readable account handle: **`SMD-XXXXXX`** (base32, no ambiguous
0/O/1/I/L). It is the thing a colleague adds you to a unit **by**, a referral is addressed to, and a
support ticket is filed against — the app's equivalent of a national ID number, not a reward for
using a feature.

## Key files
- `steward-id.js` (`SMD_STEWARD_ID`) — mint/resolve. `ensure(deps, cb)` is the ONLY mint path worth
  using; all Firebase access is injected via `deps` so it unit-tests in node. `my([uid])` returns the
  resolved ID.
- `steward-id-flags.js` — `smd_steward_id_mint` (default **ON**, kill switch for the mint) and
  `smd_steward_id` (default **OFF**, the verified-email / Apple-proxy capture UI only).
- `steward-id-onboard.js` (`SMD_STEWARD_ONBOARD`) — the sign-in bootstrap. Waits for the lazily
  loaded Firebase SDK (`SMD_loadFirebase`), then on `onAuthStateChanged` ensures the ID for every
  signed-in user. The anchor-email prompt on top of it stays behind `smd_steward_id`.
- `anchor-email.js` (`SMD_ANCHOR`) — classifies real / Apple-proxy / empty email.
- `icu-collab.js` — `ensureIdentity` / `myDoctorId` for ICU's own call sites; delegates to the shared
  module, with a byte-identical inline fallback if it hasn't loaded.

## Firestore shape
- `users/{uid}/profile/self` → `{ smdId, name, at }` — private cache, owner-only.
- `doctorDirectory/{smdId}` → `{ uid, name, at }` — uniqueness + "add by ID" lookup.
- `doctorDirectory/e_{emailHash}` → `{ uid, name, smdId, at }` — "add by email"; the raw email is
  NEVER stored, only a hash. Both are **get-only, never listable**, so the directory can't be
  enumerated into a roster of every doctor.
- Mint and the email index are **transactions**: `{smdId}` aborts + regenerates on collision, and
  `e_{hash}` never overwrites a pointer owned by a different uid (one email, one account).

## Access tiers (2026-08-27)
Pro is an entitlement of a **verified** account, decided server-side in `functions/_entitlement.js`
`accessState()`/`isPro()` from CLAIMS ONLY (`verified`, `verifiedAt`, `provUntil`) - no KV read on
the hot path. Verified doctor: Pro free for 7 days, then paid. Signed up but unverified: free tier,
account removed at day 7 (sweep is built but OFF, see [[Flags]]). Guest: 300 s per session, 2 per day
(`app.js` + `account.js`, surfaced by `guest-timer.js`). Pending manual review counts as full access.
Client mirror is `account.js` `SMD_PRO`, seeded from `smd_pro_last:<uid>` rather than `true`.

**Never let a Pro gate fail silently.** Route every refusal through `pro-notice.js`
(`SMD_PRO_NOTICE.handle(body, feature)` for a 402, `.show(feature)` for a client-side gate,
`.gate(feature, fn)` instead of a no-op). The server's 402 carries `reason` via
`needsProBody()`, and the explainer picks verify-vs-subscribe from it: an unverified doctor
must never be shown a price, because verification unlocks it free. `openPaywall()` self-bounces
for the unverified/pending reasons, so no call site can open the wrong door.

## Gotchas
- **The OTP sheet follows the keyboard (2026-09-21).** Owner: "when keyboard is opened the dialog
  box doesnt go up". `phone-verify.js` is a bottom-anchored `position:fixed` sheet, and on iOS a
  fixed element is laid out against the LAYOUT viewport, which does not shrink for the keyboard, so
  the code slots and Verify sat behind the keys. `fitViewport()` resizes `#phvRoot` to
  `window.visualViewport` (top/height) on every viewport resize/scroll and on focus inside the
  sheet; the card is `max-height:100%` of the root and scrolls inside it; `.kb` tightens the layout.
  Android resizes the layout viewport itself, so the same code is a no-op there. Harness:
  `SMD_PHONE_VERIFY._fit({height,offsetTop})` injects a viewport (headless Chrome has no keyboard);
  `_fit(null)` clears it. Covered in `test/run-phone-verify-ui.mjs`.
- **The free Pro week is once per doctor (2026-09-26, flag `TRIAL_ONCE_ON`, default OFF).** Ledger in
  `functions/_trial_ledger.js`: reg no, verified phone and native device id that already had a week on
  another account give the new account `trialDenied` (verified, no week, reason `trial-used`). IP and the
  localStorage id are soft. "Skip for now" (free plan) is not gated. See [[One-Time-Trial]] and Decisions.
- **OTP send budget: 3 per account per day, 2 WhatsApp + 1 SMS (2026-09-26).** Owner: "max 3 otp
  (wtsapp 2 plus 1 sms) tries per head". `_phone_otp.js` `WA_MAX`/`SMS_MAX`/`SEND_WINDOW`, record
  `otp:phone:sends:<uid>`, counted on the channel that CARRIED the code (auto that fell back spends
  the SMS). `auto` narrows to whichever channel has budget; 4th ask -> `send-cap`, 2nd SMS -> `sms-used`.
  Replies carry `left:{whatsapp,sms}` and the sheet hides spent buttons and shows "Codes left today".
  Bugs fixed with it: a failed delivery used to start the 30 s throttle, so the "Try SMS instead" it
  suggested answered `too-soon`; a same-code resend reset the wrong-guess count to 0; the code-step
  SMS button was live during the countdown (server said `too-soon`). UI harness stub was stale
  (profile-setup now requires `name`, so the real profile form opened and the sheet waited behind it).
- **Phone verification is an ask, not a gate (2026-09-19).** `phone-verify.js` opens after the
  profile form saves (`smd:profile-saved`) and waits for `#verifyGate` to hide; the claim is
  `phoneVerified`, the record is `lifecycle:u:<uid>.phoneVerifiedAt`. Server routes live in
  `functions/api/auth/[[path]].js` BEFORE the `no-email-on-account` gate (Hide-My-Email accounts have
  a phone too). Delivery is the FollowCare WhatsApp/SMS senders; with neither configured the route
  soft-fails `no-channel` and the sheet says "cannot send codes right now". The sheet is the six-slot OTP
  design (marching ring, pop-in digits, shake/sweep, WebOTP + one-time-code autofill); it waits for
  `#verifyGate` AND the onboarding tour (`.smdt-wel`/`.smdt-card`). See Decisions 2026-09-19.
- **Asked while already verified (owner, 2026-09-28).** `needed()` read the claim from the CACHED token
  (`getIdTokenResult()` without force), which can predate `phoneVerified`; the fallback profile-doc read
  then failed (iOS WebView Firestore hang) and a failure counted as "not verified", so the sheet opened
  while Profile (on a refreshed token) said Verified. Now: no claim -> one `getIdTokenResult(true)`; a
  profile read that rejects or takes > 8 s (`PROFILE_WAIT_MS`) means "can't tell" -> do not ask.
  Covered in `test/run-phone-verify-ui.mjs` (fails on the old code).
- **Two client readers of "is this account Pro", and they can disagree.** `pro-badge.js` reads the
  `pro` CLAIM; `SMD_PRO_NOTICE.reason()` / the paywall's verify-bounce read the `/billing/status`
  payload `account.js` cached at sign-in. A verification landing mid-session must call
  `SMD_PRO.sync()` (verify.js `resyncPro()`, AFTER the forced token refresh) or the Subscription row
  tells a just-verified doctor to verify. `openPaywall()` also re-syncs once before bouncing, so a
  stale cache can no longer produce that screen on its own. Decisions 2026-09-02.
- **Owners are Pro, not verified.** `_entitlement.js` `isOwnerClaims()` grants Pro from the signed
  token's email (`_adminauth.js` owner list). `verified` stays false unless they really verified,
  because `verified` also unlocks the prescription pad. Do not "fix" an owner's `unverified` badge by
  writing a `verified` claim.
- **The manual-review email says who the account is (2026-09-28).** Owner, screenshot of a student
  review from an Apple Hide My Email account: "How can I know who is it? No name no details". The
  email only showed the token email and what Gemini read, and a student card was read with the
  registration-CERTIFICATE prompt (no name back). Now `verify-doctor.js` `toManual()` calls
  `functions/_review_contact.js` `gatherReviewContact()` (profile doc + lifecycle record, 2.5 s cap
  each, best effort) and the email gets a "Who is this" block: profile name, mobile (OTP-verified >
  profile-verified > typed) with WhatsApp/Call links, a real (anchored or Google) email, college,
  SMD ID, provider, and a note when the address is an Apple relay. Students/interns use the
  `trainee` Gemini prompt (name + college + course + years, no ID numbers). All email values are
  HTML-escaped. `test/verify-review-contact.test.mjs`.
- **NMC moved its register (found 2026-10-08).** `POST nmc.org.in/MCIRest/open/getDataFromService?
  service=searchDoctor` now answers 301 -> 404, so EVERY live lookup "failed" and fell to the offline D1
  mirror; any doctor missing from it went to manual review (owner's case: Dr S N Sravani Yarrarapu, Delhi
  cert 100286, "no_offline_match"). The live register is now `GET nmc.org.in/indian-medical-register/search
  ?search_type=reg_no|name&reg_no=|name=&page=&per_page=` -> `{success, data:[{registration_no, name,
  state_medical_council, removed_status, ...}], pagination}`, wrapped once in `functions/api/_nmc.js`
  `nmcQuery()` (used by verify-doctor.js AND the in-app register search `nmc-search.js`, which was broken
  the same way). `removed_status` rows never match. Probe it before blaming the matcher:
  `curl -G https://nmc.org.in/indian-medical-register/search --data-urlencode search_type=reg_no --data-urlencode reg_no=100286`.
- **A state certificate number may not be the register's number.** Dr Sravani's Delhi 100286 is not on
  the IMR under that number; her name is, once (APMC/FMR/110431). When the number finds nobody with the
  name, the LIVE register is asked for the name and `_verify_match.js strictNameMatch()` accepts only
  exactly one non-removed row with the same full name (every word, any order, 3+ words or 2 words of 4+
  letters), never from the capped offline mirror or a truncated page. The register's number is the one
  recorded (one number, one account). Kill switch: env `VERIFY_NAME_FALLBACK=0`. Tests:
  `test/verify-nmc-live.test.mjs`.
- **Three tests, any one passes (owner, 2026-10-09).** `verify-doctor.js`: (1) register number + name
  (`pickMatch`), (2) any register row with the exact full name read off the certificate or photo ID
  (`nameMatches`, all rows not just a unique one), (3) the certificate reading itself, confidence > 0.7
  (`docReadAccepts`, certificate mode only, a reg number must have been read). One account per number on
  every path (`icu:reg:<reg>`). A less certain pass (several namesakes, the document alone, a number that is
  not the register's) still verifies and emails the owner "Auto-verified, please check" with a one-click
  Revoke (`/api/verifications/action?do=reject`). Revoke now frees the number (`doReject`). Students and
  interns: a clearly read ID (> 0.7) is accepted at once as a reviewed trainee (never prescribes), owner
  emailed. Kill switches: `VERIFY_NAME_FALLBACK=0`, `VERIFY_DOC_ACCEPT=0`. Tests: `test/verify-nmc-live.test.mjs`.
  The "exactly one row" rule above is superseded.
- **The manual-review path must refresh the token.** The free week is the `provUntil` claim the server
  writes on `pending_review`; verify.js refreshed the token only on `verified`, so a doctor under review
  saw Free until the token renewed itself (up to an hour). Both paths now `getIdToken(true)` + `resyncPro()`.
- **Verification screen redesign (2026-10-08).** `#verifyGate` (index.html) + verify.js: role-true promise
  line (`#verifyPerks`), "Certificate | Reg. number + photo ID" switch (`#verifyMethod`, verify.js `_method`;
  ID mode is the switch now, not "a number was typed"), thumbnail preview, live steps (`runSteps`), result
  cards (`resultHtml`/`settle`), account table hidden on a first visit. All old element IDs kept.
  Browser test: `test/run-verify-ux-ui.mjs`.
- **Auto-verification asks the register for the digit CORE first** (`_verify_match.js`
  `nmcQueriesFor`), falls through to the D1 mirror on an EMPTY answer, and treats Gemini's confidence
  as a 0.5 floor once number and name matched. The matching rules are pure and tested there; keep
  I/O in verify-doctor.js and decisions in `_verify_match.js`. `VERIFY_NAME_ONLY_MATCH=1` (default
  OFF) enables the name-only single-row fallback.
- **A FAILED profile read is not "no ID" — never mint on it.** `ensure()` used to call `mint()` from
  the `.get()` rejection handler, so one unreachable-Firestore moment (native cold start, ward wifi)
  reissued the "permanent" ID and the new value overwrote `profile/self.smdId` and the `e_{hash}`
  pointer. Reported as *"my StewardMD ID keeps changing"* — two different IDs on one Google account,
  days apart, with the profile card showing "Offline" on the same screen.
  Both paths now fail closed and retry on the next `ensure()`: `steward-id.js` AND the inline
  fallback in `icu-collab.js`. Old directory rows survive, so an ID a colleague already saved still
  resolves to the same uid. Pinned by the PERMANENCE block in `test/steward-id.test.js`.
- **A profile doc with no `smdId` adopts from `e_{emailHash}` before minting** (same uid only), so a
  lost/unreadable private doc recovers the account's own ID instead of issuing a new one. Adopting a
  pointer owned by a DIFFERENT uid is never allowed — one smdId maps to one uid in the directory.
- **The profile write is a transaction (`claimProfile`).** Two devices signing in at once both mint;
  the loser adopts the winner's ID rather than renaming the account. Its directory row is an
  unreferenced orphan, which costs nothing.
- **Never cache the ID without its uid.** Now that it is minted for everyone, sign-out → sign-in as
  another user happens in one page lifetime; a uid-less cache hands account B account A's ID, and it
  then travels into referrals, invites and the directory. Both `steward-id.js` `_cache` and
  `icu-collab.js` `_identity` are keyed on uid; `my(uid)` refuses a mismatch.
- **Don't bootstrap on `if (window.firebase)` at parse time** — index.html loads the SDK lazily on
  idle, so it is essentially never there yet. Use `SMD_loadFirebase`.
- The ID card (`.icu-v2-idcard`) renders on BOTH ICU Team screens, solo and shared — a resident needs
  to read their ID out *before* they are in any unit.

## Where a doctor sees it
The **profile page** — `openAccount()` in `home.js`, exported as `window.SMD_openProfile` so every
entry point opens the same sheet: the sidebar identity block (`#smdSbProfile` — your own photo/name),
More → Profile, and Settings → Account → "Profile & StewardMD ID" (`sidebar-redesign.js` ACT
`profile`). The page shows identity → StewardMD ID (copyable) → professional details (reg no,
hospital/college, **degree**, **speciality**, city, phone, edited in place) → account → danger zone.
Also on both ICU Team screens. Note "Account & Verification" (verify.js) is a DIFFERENT sheet — the
registration certificate flow — and is reached from the same Settings section.

## Professional details (`users/{uid}/profile/self`)
One Firestore doc, two writers — keep them in step:
- **The Profile card** (`acctFillProfessional` in `home.js`) reads and edits it in place.
- **`profile-setup.js`** asks for the four required fields (phone · college/hospital · degree ·
  speciality) on every app start while any is missing. "Later" postpones for that app-open only.
  It owns the shared `DEGREES` / `SPECIALITIES` lists (`window.SMD_PROFILE_SETUP`), which the
  Profile card's chooser also reads, so the two surfaces can never offer different options.
- Institutions come from `hospitals-in.js` (`window.SMD_HOSPITALS`, ~2,400 entries) with a
  request-to-add flow via `functions/api/hospital-add-requests` (bare `/api/hospital-request`
  is the Ward Sync EMR email handler; see Home Tools.md).

**Gotcha, and it bit us:** this card broke exactly the way the bullet above warns. It read
`window.SMD_DB` once at open, found it absent (lazy SDK), and showed every row as "Offline" with a
Retry that was the only escape. Boot via `SMD_loadFirebase` and re-fill the sheet that is on screen
*then* — a re-render detaches the card you captured. Pinned by `test/run-profile-details-ui.mjs`.

**It then broke a second way (fixed 2026-08-27), also pinned by that test:**
- `pref.get()` **can hang forever** on a half-open connection — Firestore waits on the server with no
  timeout — so every row sat on "Loading…" with no Retry. The read is now bounded (7s) and falls back
  to `get({source:"cache"})` before it will say a word about being offline.
- `SMD_loadFirebase` fires its callback **synchronously** once the SDK is loaded. The old `_booting`
  flag was cleared before the re-entry, so a boot that left `SMD_DB` null recursed until the stack
  blew. `_bootTried` now caps it at one boot per app-open; the Retry button re-arms it.
- A successful read **clears a stale offline notice**, and the verification badge is written
  idempotently (`data-verifbadge`) — two in-flight reads used to render "Verified doctor" twice.

## History
Built as Phase 1 of the 4-phase identity/entitlement initiative (PR #545, all phases merged
flag-OFF). Until 2026-08-22 the mint was reachable only through ICU's group-mode subscription, so an
ID existed only after a user turned Group mode on and a unit resolved — see [[Decisions]].
Consumers: [[ICU]] (units, invites, Team), referrals, the entitlement record + admin console.
