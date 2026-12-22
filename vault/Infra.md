---
tags: [infra]
---
# Infra

## Hosting / backend
- **Cloudflare Pages** — serves the repo root (static) + `functions/` (Pages Functions). Auto-deploys on push to `main`. Internal paths (`docs/`, `vault/`, `ios/`, `*.md`, `CLAUDE.md`…) are 404'd by `functions/_middleware.js` (see [[Decisions]]).
- **Worker `stewardmd-api`** (`worker/wrangler.jsonc`) — deploy via `wrangler deploy`.
- **Firebase** (`stewardmd-498ec`) — Auth (Google/Apple), Firestore, App Check. Compat JS SDK in the WebView + `@capacitor-firebase/*` native bridges.
- **KV** — `MAIK_KV` (via `usageKv()`): MaiK metering + the [[AI Control Center]] rollups + all the runtime-editable knobs (`ai:model:override`, `ai:limits`, `ai:budget:daily`, `ai:emergency`, `ai:abuse:threshold`).
- **D1** — drug gold data. **R2** — FollowCare media, KardiQ X models bucket (`stewardmd-kardiox-models`, public India weights), on-demand assets.

## Learning content on R2 (2026-11-12)
- Bucket `stewardmd-offline`, prefix `prep-bank/app/` mirrors the bundle paths of PrepNucleus lessons + diagrams, CliniX photos and the teaching animations (`media/anim/`: still WebP poster + `.av1.mp4` + HEVC `.mp4` per animation, served as video/mp4; 2026-11-24) (about 5,500 files, 99 MB). Upload: `node tools/upload-app-media.mjs --yes` from a normal `www/` build (from the cloud, no keys needed: run the manual GitHub workflow "App media upload", `app-media-upload.yml`, which uploads with the repo Cloudflare secrets and then runs `--check`; `--only <folders>` limits both); verify with `--check` (tool token). Served by `functions/api/prep/bank/[[path]].js`, always signed-in only. Flags: build `SMD_REMOTE_MEDIA=1` (app leaves them out: download 251 -> 175 MB); server `PREP_LESSONS_GATED=1` (bank lessons signed-in only).
- **Speed (2026-12-16, owner: pictures took ~10 s):** gated pictures and clips are kept in Cloudflare's edge cache by `functions/api/prep/bank/[[path]].js` (`serveGatedMedia`) AFTER the gate passes, key = bank path + `?edge=img1` (no signature), 7 days; the phone still gets `private, max-age=300`, header `X-SMD-Edge: hit|miss`. Bump `EDGE_IMG_VER` to drop every entry. The rate check reads its KV keys in parallel (`checkBankRateLimits`). Phone: `remote-media.js` 8 at a time and starts the bank session when a picture is first claimed; `prep-bank-client.js` refreshes a session with < 2 min left in the background.
- **Pictures missing or slow (2026-12-16, second pass).** `stewardmd.in` and `media.stewardmd.in` were answered from Paris/Madrid on the owner's Airtel line, `stewardmd.pages.dev` (same deployment) from Bangalore/Hyderabad: 20 pictures in 12 to 60 s against about 2 s. Signed pictures and KB figures therefore go to `stewardmd.pages.dev` first and to `stewardmd.in` when it fails (`mediaHosts` in `prep-bank-client.js`; off switch on the phone: localStorage `smd_media_host` = `"0"`). Do not block `/api/*` on the production pages.dev host. All other API calls still use `stewardmd.in`.
- **Bank sessions are sealed** (AES-GCM session id, key derived from `WATERMARK_SECRET`), so a new session works in every data centre without KV. Rotating `WATERMARK_SECRET` ends open sessions; the app makes new ones by itself. Limits are per kind of file (`LIMITS` in `functions/_prep_bank_gate.js`); the 24 h account lock (`pbf:*`) is gone.
- **Cost of a picture (owner: no big bills).** One Pages request, 2 KV reads and 0.1 KV writes (counted 1 in 20, `SAMPLE`), and an R2 read only on an edge-cache miss; the phone then keeps the file, so it is paid once per phone. Before it was 4 KV reads and 3 KV writes. A failing picture is tried at most 3 times, then 6 more rounds with growing waits.

## Apple Hide My Email (private relay) delivery
Mail to `@privaterelay.appleid.com` is rejected by Apple unless the sender is registered: Apple
Developer > Certificates, Identifiers & Profiles > Services > Sign in with Apple for Email
Communication. Register the domain `stewardmd.in` (DKIM from Resend signs as the From domain) and/or
the From addresses (`noreply@`, `verify@`). Until then every Apple-relay user misses the verified /
failed / welcome / promo emails, and `anchor-email.js` asks them for a real address instead.
Status as of 2026-09-28: not confirmed registered (anchor-email.js says relay mail "BOUNCES").

## Coming-soon gate
`functions/_middleware.js` 503s public browser page-views to a coming-soon page; `/api/*`, the native app (`X-SMD-App`, currently inert), cron (`X-Admin-Token`), and the `/realapp` cookie pass through. This is why "AI/etc not working in app" until a native rebuild+reinstall.

## Native
- Bundle `in.stewardmd.app`. Apple team `5QY4LUKX23`. iOS project `ios/App/App.xcodeproj` (SPM, no workspace). Android `applicationId in.stewardmd.app`, targetSdk 36.
- **iOS build gotcha**: `-derivedDataPath` products land in flat OR ECID-subfolder — always `find … -name App.app`, verify the `?v=` token + a code marker BEFORE installing.
- **Signing**: iOS distribution cert is created by Xcode at Archive (needs a RELEASE Xcode — the beta was removed). Android **upload keystore** at `~/StewardMD/keystore/Untitled.jks` (alias `stewardmd`), wired via gitignored `android/app/keystore.properties`.
- **Play upload**: `node scripts/play-upload.mjs` (needs a Play Developer API service-account key) — see [[Roadmap]].

## Secrets (NEVER commit / never in this vault)
Mac password, admin token, 2Factor, Green-API, GHIS creds, keystore password, the Firebase-admin JSON in ~/Downloads (should be moved+rotated). Advise rotation.

## iOS build toolchain (2026-08-25)
`xcode-select -p` points at **`/Library/Developer/CommandLineTools`**, which has no iOS SDK - that is
why device builds fail out of the box. The full Xcode is at
**`/Users/diwakarkumar/Downloads/Xcode-beta 2.app`** (Xcode 27.0, build 27A5237l).

Pass it per-command instead of switching the global toolchain (`xcode-select -s` needs sudo and
changes it for every other session/worktree):

```sh
export DEVELOPER_DIR="/Users/diwakarkumar/Downloads/Xcode-beta 2.app/Contents/Developer"
```

**There is NO `.xcworkspace`** - this project is Capacitor SPM, not CocoaPods. Build the
**`App` scheme of `ios/App/App.xcodeproj`**; `-workspace ios/App/App.xcworkspace` fails with
"does not exist". Signing is Automatic, team `5QY4LUKX23`.

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'id=<device-udid>' -derivedDataPath ios/DerivedData \
  -allowProvisioningUpdates build
```

Device list: `xcrun devicectl list devices` (needs the same DEVELOPER_DIR).


## PGLOG_SIGNING_KEY — the NMC Logbook verification key (set 2026-08-27)

The HMAC key behind every logbook verification code / QR. **Pages secret, never a var** — anyone
holding it can forge a digest and make the public verification page show "valid" over a fabricated
certificate, and `wrangler.toml` is tracked in git.

- Set with `wrangler pages secret put PGLOG_SIGNING_KEY --project-name stewardmd` for **production**
  and (with a **different** value) `--env preview`. Different keys mean a code issued by a branch
  deploy can never validate against production — the isolation the digest design already assumed.
- Generated as 32 random bytes into `~/.stewardmd-secrets/pglog-signing.env` (0600, outside the
  repo), piped from the file so the value never reached a command line or a process list.
- `PGLOG_VERIFY_BASE` (the domain printed on the PDFs) IS public config and lives in `wrangler.toml`
  — top-level `[vars]` **and** `[env.production.vars]`, because named envs do not inherit the top level.

**ROTATION IS EFFECTIVELY PERMANENT.** The digest is derived from the key, so changing it makes every
code ever issued read TAMPERED. Rotate only on an actual compromise, and expect to re-issue every
certificate.

**Pages snapshots bindings at DEPLOY time.** Adding the secret does not affect deployments that
already exist — `/api/pglog/ready` kept reporting `"signing":false` until the next build. Push a
commit (or re-deploy) after adding any Pages secret, and confirm with the readiness probe.

## Native push — APNs and FCM (updated 2026-09-05)

APNs and FCM are LIVE in production and have been for some time: `/api/push/status` returns
`native:true`, which is exactly `pushKv(env) && (apnsConfigured(env) || fcmConfigured(env))`. Recorded
because a WardSynQ note previously claimed the blocker on escalation delivery was "a vendor,
credentials and a contract", and that was wrong.

Secrets (Cloudflare Pages, values encrypted and not readable via wrangler): `APNS_KEY_P8`,
`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_ENV`, plus `FCM_SERVICE_ACCOUNT` and
`FIREBASE_SERVICE_ACCOUNT`. Token store is `pushKv` → the `stewardmd-updates` KV namespace
(`48a600ae…`), prefix `push:native:`.

**`wrangler kv key list` needs `--remote`.** Without it wrangler 4 reads LOCAL state and reports zero
keys for a namespace that is not empty, which reads exactly like a wrong namespace.

**APNs environment is resolved PER TOKEN, not per deployment.** A token is only valid against the
environment its BUILD was signed for, so a Debug or TestFlight-debug handset registers a SANDBOX
token. `APNS_ENV` still picks the deployment default and is still tried first — production sending is
unchanged — but a token Apple rejects as not-valid-here now retries once against the other host and
the answer is remembered on the token. Before this, such a token was PRUNED: the device silently
stopped receiving anything and the symptom looked like a broken push system rather than a build
mismatch. A `410 Unregistered` still prunes immediately, on both hosts, because that means uninstalled.

**Custom data must be copied explicitly.** `sendApns()` built a fixed payload and dropped every
caller key; `sendFcm()` did the same. Found only by sending a real push to a real handset and reading
what arrived. APNs carries custom keys as TOP-LEVEL keys alongside `aps` (which is where Capacitor
reads them back into `notification.data`); FCM requires every data value to be a STRING and rejects
anything else with an opaque 400.

Device identity is captured at registration (`installId`, optional `label`, best-effort model/OS/app
version, `firstSeen` written once). `GET /api/push/devices` lists the caller's own registrations,
read-only, returning an 8-character fingerprint and never the token itself.

## WardSynQ Clinical Record Service — D1 (added 2026-09-06, NOT yet applied to production)

Lives in the existing `stewardmd-connect` D1 (binding `CONNECT_DB`) because tenancy and the PHI-free
audit already live there. Two additive tables, `wardsynq_record` and `wardsynq_idempotency`; no
UPDATE or DELETE anywhere in `functions/_wardsynq/repository-d1.js`.

Apply (additive, `CREATE TABLE IF NOT EXISTS`):
```
wrangler d1 execute stewardmd-connect --remote --file functions/db/wardsynq_schema.sql
```
Enable: Pages env var `WARDSYNQ_RECORD=1` (default unset → every `/api/wardsynq/*` is 404). A tenant
needs `connect_membership` rows with role `clinician` for each doctor, and optionally
`settings.wardsynq.recordMode = "integration"` on `connect_tenant`. `CONNECT_HMAC_SALT`, if set, gives
the audit rows a per-patient pseudonym; absent, the hash column is null and nothing fails.

Verified locally on 2026-09-06 with `wrangler pages dev . --binding WARDSYNQ_RECORD=1` against the
miniflare D1 (schemas + a seed applied with `--local`): the full route surface, atomic batch writes,
409 on a lost race, idempotent replay, PHI-free audit. Remember `--remote` for the real database; the
same wrangler-4 trap as the KV list.

## WardSynQ FHIR / SMART — optional bindings and the id_token signing key (added 2026-09-08)

All OFF by default; each is read only when bound, and the code says which store or key it used.

- `WSQ_RL` — a Workers **rate-limit binding** (exact, cross-isolate). Preferred by `functions/_wardsynq/rate-limit.js`
  when present; the caller's limit/window then document intent and the binding's own configuration counts.
  For a Pages project this is bound in the dashboard (Functions > Bindings), not in `wrangler.toml`.
- `WSQ_RL_KV` — a KV namespace for the rate limiter when no binding exists. KV is eventually consistent, so a
  concurrent burst can under-count inside one window (windows are keyed by index, so nothing sticks or runs away).
  Absent both, the limiter is per isolate and says so (`store: "memory"`).
- `WSQ_TX_KV` — a KV namespace caching terminology-server answers (`CodeSystem/$validate-code`, 24 h; outages
  are never cached) and registered SMART `jwksUri` key sets (1 h). Absent, both caches are per isolate.
- `WSQ_SMART_SIGNING_JWK` — a **secret**: the hospital's ES256 private key as a JWK JSON string (`kty: "EC"`,
  `crv: "P-256"`, `d`, and a `kid`). Signs SMART `id_token`s; the public half is served at
  `/api/fhir/{orgId}/.well-known/jwks.json`. Without it `openid`/`fhirUser` are not offered and are dropped from
  any request that asks, and the consent screen says so. Set with
  `wrangler pages secret put WSQ_SMART_SIGNING_JWK --project-name stewardmd`. Generate with WebCrypto
  (`generateKey ECDSA P-256`, `exportKey("jwk", privateKey)`), add a `kid`, never commit it.

## WardSynQ measured RPO/RTO (2026-09-10) — the number docs/BACKUP_DR.md asked for

`docs/BACKUP_DR.md` step 4 of the restore drill says "Record RTO (time to restore) + RPO (data-loss
window) and file them in vault/Infra.md". Until now this file held neither, so both objectives were
targets nobody had measured. `test/run-wardsynq-rto.mjs` measures them by destroying a real SQLite
database and rebuilding it — not by estimating.

| Record versions | Patients | Export | Verify | **Measured RTO** | Restored rows |
|---|---|---|---|---|---|
| 1,800 | 200 | 9 ms | 8 ms | **0.05 s** | 1,800 ✓ |
| 18,000 | 2,000 | 84 ms | 77 ms | **0.45 s** | 18,000 ✓ |
| 90,000 | 10,000 | 387 ms | 349 ms | **2.19 s** | 90,000 ✓ |

Roughly linear, ~24 µs per record version. Every run verifies the restore by a real clinical read
(patient identity, a three-version amended observation resolving to its latest value, and the right
number of medication orders) and by counting rows against the export.

**WHAT THIS NUMBER IS NOT.** It is the time from "the database is gone" to "a clinical read is right
again", on one machine, from an export already in hand. It excludes detection, the human decision to
start, provisioning, network, credentials and DNS — every one of which is part of a real recovery.
**Treat it as a floor.** The operational RTO is larger by whatever those cost, and nothing here
measures them.

**RPO is demonstrated, not asserted:** the drill writes clinical records *after* the export and then
counts what the restore does not have. All of them are missing, every run. So the recovery-point
window is exactly the age of the last export — which makes "nothing schedules an export" a data-loss
gap rather than a paperwork one. `GET /api/queue/ward/backup-status` reports achieved RPO against
`wardsynq.rpoMinutes`, and reports "NO BACKUP HAS EVER BEEN RECORDED" rather than a green tick when
there has never been one.

**Still unmeasured:** RTO against production Cloudflare D1 (this drill is local SQLite only), and any
failover time — there is no standby, so an availability objective does not exist to be measured.


## Firebase Auth authorised domains (wardsynq.com added 2026-09-11)

Google sign-in (`signInWithPopup`) fails with `auth/unauthorized-domain` on any origin not in the
Firebase project's authorised list. `wardsynq.com` was missing, so "Continue with Google" was dead
on the live site while **email and password worked normally** (that path does not consult the list).

Project `stewardmd-498ec` now authorises:
`localhost`, `stewardmd-498ec.firebaseapp.com`, `stewardmd-498ec.web.app`, `stewardmd.in`,
`www.stewardmd.in`, `stewardmd.pages.dev`, `wardsynq.com`, `www.wardsynq.com`, `wardsynq.pages.dev`.

Read or change it without the console (gcloud must be the project owner):

```bash
TOKEN=$(gcloud auth print-access-token)
curl -sS -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: stewardmd-498ec" \
  https://identitytoolkit.googleapis.com/admin/v2/projects/stewardmd-498ec/config
# PATCH the same URL with ?updateMask=authorizedDomains and {"authorizedDomains":[...]} to change it.
```

The `x-goog-user-project` header is required: without it the admin API answers 403 "requires a quota
project". ALWAYS re-read the list and append; the field is replaced wholesale, so a hand-typed array
silently drops every domain omitted from it.

A NEW HOST NEEDS THIS TOO. Anything served on a fresh domain that offers Google sign-in must be
added here, or its Google button is dead while every other sign-in method looks fine.

## Pages production builds after secrets (2026-09-12)
Three of five `main` builds on 2026-09-12 showed Failure in `wrangler pages deployment list` while
`wrangler pages functions build` compiled the same tree cleanly: rapid pushes from parallel sessions.
The wrangler OAuth token is NOT accepted by the Pages `deployments/:id/retry` API (10000 auth error);
the cheap retry is any commit merged to main. Confirm the agent flags with
`GET /api/connect/agent/connections` (401 = bound, 404 = not).

Re-uploaded CONNECT_AGENT_FLAG and CONNECT_BROWSER_SESSION_FLAG with value `1` via stdin on 2026-09-12; a value typed interactively had not gated the route open.

## MaiK AI provider credentials (2026-09-24)

Vertex is the main provider and the Gemini (AI Studio) key the fallback: `AI_PROVIDER = "vertex"` in
wrangler.toml (both envs), failover to `developer` on any Vertex error. Vertex authenticates with ONE of:

- `VERTEX_API_KEY` (Pages secret): Vertex AI express mode, publisher path on aiplatform.googleapis.com,
  key sent in the `x-goog-api-key` header. This is the current credential. Read by functions/api/ai,
  functions/_fundx_ai.js and functions/_wardsynq/maik-gateway.js.
- the project path (`GCP_PROJECT`, `GCP_SA_EMAIL`, WIF or SA key): used only when no VERTEX_API_KEY is set.
  These belonged to the retired owner-account project and are to be deleted once the key is verified.

Rotate the key without it touching a terminal history or a chat:

```
npx wrangler pages secret put VERTEX_API_KEY --project-name stewardmd      # prompts; paste the key
```

then any commit to main redeploys Pages; verify with `GET /api/ai/health` (`vertex_mode: "api-key (express mode)"`).
The gcloud CLI on the owner's Mac was logged out of the old account the same day; nothing in the app or
this repo uses gcloud.

Patient data (WardSynQ MaiK gateway): the S7 rule stands. PHI goes to Vertex ONLY through the project's
regional endpoint under a service account; express mode never carries PHI. With only an API key
configured, PHI-carrying MaiK requests in WardSynQ refuse Vertex rather than use the key.

Pages env `AI_PROVIDER` was set to `vertex` on 2026-09-24 (it had been `developer` in the project settings,
which overrides wrangler.toml); a Pages variable change applies only to the NEXT deployment, hence this commit.

Retry after removing the AI_PROVIDER Pages secret that collided with the wrangler.toml var (2026-09-24).

Pages caps variables plus secrets at 128 bindings; adding VERTEX_API_KEY made 129 and every deployment failed with
"Too many text bindings". GCP_WIF_ISSUER and GCP_WIF_SUBJECT (code defaults exist) were deleted on 2026-09-24 to get back
under it; delete the rest of the GCP_* set once the key is verified, and count before adding any new secret.

## Cloudflare Access identity (2026-09-25)
The API trusts a Cloudflare Access user ONLY via a verified `Cf-Access-Jwt-Assertion`
(`functions/_fbauth.js cfAccessEmail`). To put any hostname/path behind Access and have the API
recognise those users, set both Pages env vars: `CF_ACCESS_TEAM_DOMAIN` (`<team>.cloudflareaccess.com`)
and `CF_ACCESS_AUD` (the Access application's AUD tag; comma-separate several). Unset = Access
identity off; callers fall through to Firebase / staff sessions. The bare email header is never read.

## KITS_SHARE_ON (wave 2 kits sharing, 2026-09-25)
Kill switch for `/api/kits/*` ([[Colleagues]]). **Unset = ON** (owner turned it on 2026-09-25); `"0"` = every
route answers 404 `{error:"disabled"}`. Deliberately NOT a wrangler.toml var: production is at the 128
text-binding cap, so the default lives in code and setting the switch needs a free binding. Uses the
existing `FOLLOWCARE_PHI_KEY` (sealing) and `FIREBASE_SERVICE_ACCOUNT` (Firestore REST, recipient claims);
rate limits use `CASES_KV` / `GHIS_KV` / `MAIK_KV` (first present). Collections `kx_*` are server-only.

## WhatsApp: Meta Cloud API (built 2026-12-22)
`FOLLOWCARE_WA_PROVIDER=meta` + the `META_WA_TOKEN` secret (permanent system-user token) send every WhatsApp message (sign-in
codes, OPD queue, FollowCare, day close, ABDM codes) from "StewardMD by MaiKnowledge". Meta accepts approved templates only:
the list, wording and phone number id are in `functions/_followcare_whatsapp.js` (`WA_TEMPLATES`).
- Submit or check templates: `META_WA_TOKEN=... WABA_ID=... node scripts/wa-templates.mjs --submit` (or `--status`).
- Delete `FOLLOWCARE_WA_URL` and `FOLLOWCARE_WA_BODY` before adding the token: Pages allows 128 bindings.
- Secrets set in production 2026-12-22 (owner, via wrangler): `FOLLOWCARE_WA_URL`/`FOLLOWCARE_WA_BODY` deleted, `META_WA_TOKEN` uploaded, `FOLLOWCARE_WA_PROVIDER=meta`. Provider is Meta from the next Pages deployment after that change. Display name "StewardMD by MaiKnowledge" is PENDING_REVIEW in Meta, so the virtual sender is capped at ~5 WhatsApp messages/day until approval; SMS fallback covers overflow/refusals.
- Until a template is approved its message fails and goes by SMS where an SMS template exists.
- Templates are English only. "Sent" means Meta accepted it; delivery webhooks are not read.
- Sign-in/ABDM codes use `smd_otp`, APPROVED in Meta 2026-12-22 (Authentication, copy-code, en); `scripts/wa-templates.mjs --submit` skips it. Template status 2026-12-22: smd_otp, smd_fc_update, smd_fc_medicine APPROVED, other smd_* PENDING, smd_staff_ambulance deleted in Meta (PHI); generic version submitted as smd_staff_ambulance_alert (deleted-name cooldown), PENDING. No patient data on WhatsApp: staff ambulance/day-close templates carry only a case reference / date, details stay in the app.
