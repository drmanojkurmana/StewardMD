---
tags: [module, infra]
status: PHASE 1 + PHASE 2 built. **ARMED 2026-08-24** - the live channel now serves commit 484543bf (current main: SURGX + CliniX + logo) at version 3, so the stale-downgrade hazard that blocked arming is resolved. Plugin re-linked on BOTH platforms via `npx cap sync`; devices need a native rebuild + reinstall to get the Settings "App updates" section back. Posture stays safe: native `autoUpdate:"off"` + JS `isAuto()` defaults false, so nothing downloads without an explicit opt-in. See [[Decisions]].
flag: none — native-ota.js is a pure capability-check (isNative() && plugin() present), not a flag
---
# OTA Updates

Push a code change to GitHub, press "Push to devices" in the admin console
(`stewardmd.in/admin` → App updates), and every installed phone can be offered the new web
bundle — no Xcode, no Android Studio, no App Store/Play Store review. **This is the SECOND time
this system exists** — the first was built and torn down the same day, 1 Aug 2026, because a
stale bundle silently downgraded installs. See [[Decisions]] (2026-08-22) before touching any of
this; every design choice below traces back to that one incident.

## Key files
- `functions/_ota.js` — the actual rules, pure + deps-injectable (`r2` passed in, not read from
  `env`), so it unit-tests with an in-memory fake, no Workers runtime. `getCandidate`/`publish`/
  `rollback`/`setKill`/`checkForDevice`/`getFile`.
- `functions/api/ota/[[path]].js` — the HTTP surface. Device-facing (`check`, `file/:hash`) are
  PUBLIC, no auth. Admin (`candidate`, `channel`, `history`, `publish`, `rollback`, `kill`) are
  `ownerOK()`-gated, same as every other admin endpoint.
- `scripts/ota-stage.mjs` — runs in CI on every push to `main`. Hashes `www/`, uploads only NEW
  content-addressed files (`ota/known-hashes.json` index avoids re-uploading unchanged files),
  writes a manifest + the `candidate` pointer. **Never touches the live channel.**
- **Upload concurrency fix (2026-11-20):** `r2PutFile` used `execFileSync`, so `pool(…, 24)` actually ran ONE
  `wrangler r2 object put` at a time (measured with a fake wrangler: 48 files 25 s serial, max concurrency 1). A big
  merge (about 2,000 new files after the calculators and lessons bundles) sat in "Stage to R2" for 15+ minutes and every
  newer push to main cancelled it. Now `r2PutFile` is async (`promisify(execFile)`): same 48 files 1.7 s, 24 at once.
- `.github/workflows/ota-stage.yml` — the trigger. Builds `www/`, runs the stage script. Reuses
  the existing `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` repo secrets (already used by
  `deploy-worker.yml`) — no new secrets needed.
- `admin/index.html` pane `ota` — candidate/channel/history + Push/Rollback/Kill buttons. Same
  `api()`/`ownerOK` pattern as every other pane. **The whole admin script is one IIFE** — nothing
  it declares reaches `window`; see the gotcha below before writing another test against it.
- R2: reuses `stewardmd-offline` (already bound as `OFFLINE_BUCKET` in `worker/wrangler.jsonc` for
  the paid drug DB) under a dedicated `ota/` prefix — no new bucket. Bound as `OTA_R2` in
  `wrangler.toml` (top-level + `env.production`, both needed — Pages named envs don't inherit
  top-level bindings).
- Tests: `test/ota.test.mjs` (pure logic, fake R2, 12 cases — the kill-switch ones are the
  load-bearing ones) + `test/run-ota-admin-ui.mjs` (real headless Chrome against the real
  `admin/index.html`, 18 cases — proves the console calls the right endpoint with the right
  payload, which a server-only unit test can never catch).

## R2 object layout
```
ota/files/<sha256>            content-addressed file, immutable-cacheable
ota/manifests/<commit>.json   { commit, message, builtAt, files:[{path,hash,size}] }
ota/candidate.json            latest CI-staged build — NOT live
ota/channels/stable.json      the LIVE pointer { version, commit, manifestKey, minNativeBuild }
ota/history.json              audit trail, newest first, capped at 200
ota/kill.json                 { on, at, by } — checked FIRST on every device check
ota/known-hashes.json         internal — ota-stage.mjs's own dedup index
```

## Design decisions worth knowing
- **Staging and going live are two different acts by two different systems.** CI (on push) can
  only ever write `candidate.json`. Only `POST /api/ota/publish` (a human, owner-gated) moves the
  channel pointer. This is the direct fix for the incident: nothing a device would ever see
  changes just because someone pushed code.
- **Rollback publishes the OLD manifest under a NEW, higher version number** — it never moves the
  version counter backward. A device that only trusts "is this newer than what I have" must still
  take the rollback; reverting the counter would let a device on the bad release ignore it.
- **The kill switch is one R2 JSON object, checked first, needing no redeploy to flip.** This is
  the literal fix for "the retire mechanism itself needed a redeploy to re-arm" from the 1 Aug
  incident. It has ZERO dependency on candidate/channel/history state (test: "the load-bearing
  one" in `ota.test.mjs`).
- **A missing manifest fails the device check CLOSED** (`{ota:false, reason:"manifest-missing"}`),
  never a half-answer — see `checkForDevice`.

## Gotcha: testing admin/index.html
The entire script is `(function(){ ... })()`. `auth`, `PANES`, `goPane` etc. are closure-local —
`window.auth = {...}` from outside does NOTHING (it doesn't shadow the closure variable). To test
it: inject a fake `window.firebase` via CDP `Page.addScriptToEvaluateOnNewDocument` (must run
BEFORE the page's own script), and know that **this environment has real outbound internet** — the
genuine Firebase SDK loads from `www.gstatic.com` and will clobber your fake `window.firebase` the
instant it does, unless you also block those two URLs at the network layer (CDP `Fetch.enable` +
`Fetch.failRequest`). Drive everything after that via real DOM clicks (`document.querySelector(...).click()`),
never by calling an internal function name directly — there isn't one to call.

## Default ON (2026-12-05)
Automatic updates are ON by default on every phone (`isAuto()` true unless `smd_ota_auto` = "0"; a one-time `smd_ota_auto_mig1` switches older "0" phones on). Every cold open checks and downloads quietly; since 2026-12-18 the app then ASKS (see the section at the end); `next()` is no longer used by the automatic path. Statements below that say "opt-in" describe the earlier posture. See [[Decisions]].

## Phase 2 — the native client (built)
- `native-ota.js` (`window.SMD_OTA`) — implements the contract `home.js`'s Settings page has
  carried DORMANT since before the 1 Aug teardown: `{available, isAuto, setAuto, currentVersion,
  check, install}`. `available()` is a pure capability check (`isNative() && plugin-present`), not
  a flag — so wiring is inert until the plugin actually exists on a device, no flag flip needed
  later. Loaded in `index.html` right after `native-auth.js` (needs `window.SMD_IS_NATIVE`).
- **The wire contract, verified against the real `@capgo/capacitor-updater` docs** (not guessed):
  `download({url, version, checksum})` wants ONE zip URL — self-hosted delta-via-manifest is
  ambiguous in the OSS docs, so Phase 2 doesn't depend on it; `scripts/ota-stage.mjs` now also
  zips `www/` per release (content-addressed, same `ota/files/<hash>` store) and `_ota.js`
  `checkForDevice` returns `zipHash`/`zipSize`; the ROUTER (not `_ota.js`, which has no notion of
  its own origin) builds the absolute `zipUrl` — the plugin downloads outside the WebView, so a
  relative path would fail silently on-device. `capacitor.config.json` sets `autoUpdate:"off"`
  (a STRING enum, not the boolean the pre-2026 docs imply) — our own JS drives everything, the
  plugin never polls on its own.
- **notifyAppReady() fires on every launch**, first thing, fire-and-forget — skipping it makes the
  plugin auto-rollback (its own footgun, separate from but easy to confuse with the 1 Aug one).
- **The kill switch is enforced ON-DEVICE, not just displayed**: when `/api/ota/check` returns
  `{reason:"disabled"}` and the device is on a non-zero OTA version, `check()` itself calls
  `reset()` and clears the local version — a device that already took a bad release doesn't wait
  for anyone to reopen it.
- **Two install paths, deliberately different plugin calls**: an explicit tap (banner "Update now"
  or the Settings "Download & install" button) calls `set()` — reloads immediately. The opt-in
  "Automatic updates" toggle (`isAuto()`/`setAuto()` — already modeled in the pre-existing home.js
  UI) calls `next()` — queues for a future natural restart, never interrupting an open session.
  Nothing calls the updater silently outside these two paths.
- The banner (`#smdOtaBanner`) is new: a persistent, dismissible bar, shown only in manual mode
  when a real update is ready — never for "checking"/"up to date".
- Tests: `test/run-native-ota-ui.mjs` (24 cases, real headless Chrome, a fake CapacitorUpdater +
  App plugin) covers notifyAppReady-on-load, both check() outcomes, both install() paths (set vs
  next), kill-switch enforcement (and that it's a no-op when already on the builtin), and the
  banner end to end including the tap. Verified inert (zero exceptions) in all three real device
  states: plain web, native-without-the-plugin-yet (today's actual state), native-with-plugin.

## Phase 3 — the one native release
- **DRIFT FIXED 2026-08-27:** this section used to say the plugin was "NOT yet in
  `node_modules`/the native Xcode/Android projects". It IS, verified against the tree:
  `node_modules/@capgo/capacitor-updater` exists, `android/capacitor.settings.gradle:20` includes
  `:capgo-capacitor-updater`, and `ios/App/CapApp-SPM/Package.swift:20,54` declares + links
  `CapgoCapacitorUpdater`. `npm install && npx cap sync` has been run.
- `@capgo/capacitor-updater` `^8.51.14` (verified npm-resolvable, MPL-2.0, zero new transitive deps).
- **Still true and still the gate:** a phone only gains OTA once it has taken a native release
  BUILT SINCE that wiring. Whether the build currently installed on a given device has the plugin
  cannot be read from this repo — check the running app, not the project (see the CLAUDE.md rule
  about verifying the RUNNING bundle rather than the install message).
- **Merging to `main` does NOT reach devices by itself.** `.github/workflows/ota-stage.yml` runs
  `scripts/ota-stage.mjs`, which writes `ota/candidate.json` ONLY (`ota-stage.mjs:155`) and never
  `ota/channels/stable.json`. Going live is a separate, owner-gated human act:
  **stewardmd.in/admin → App updates → Push to devices** (`POST /api/ota/publish`). That two-step
  split is the direct fix for the 1 Aug incident and is deliberate, not a missing feature.
- So a client change reaches phones as: merge to `main` → CI stages a candidate → owner presses
  Push to devices → devices offered the bundle (auto-install only for users who opted in; everyone
  else sees the banner).
- Staged rollout (10/50/100%) and the native-version gate are already modeled in `_ota.js`
  (`minNativeBuild`, `rollout` field on the channel) but the admin UI doesn't expose the rollout
  slider yet — every publish defaults to 100%.

## Gotcha: the plugin cancels a big download at 25 seconds (fixed 2026-09-18)
Every "Download & install" on the owner's iPhone failed with **"Install failed — download-failed"**.
It was not the network and not the bundle (sha256 matched, `unzip -t` clean, 1328 files).

`CapgoUpdater.swift performDownloadRequest()` waits on ONE semaphore for the whole transfer:
`let waitTimeout = max(self.timeout + 5, 10)`, and `self.timeout` is
`getConfig().getInt("responseTimeout", 20)` — so the default cap on a *complete* bundle download is
**25 seconds**. Our bundle is 48MB and measures ~77s from production. It was cancelled every time.

Two things follow, both worth remembering:
1. **`responseTimeout` is a `capacitor.config.json` key, so it is NATIVE.** There is no JS setter.
   Changing it costs a rebuild + reinstall (which wipes app data — see CLAUDE.md). It is now `900`.
2. The cancel rejects with `"Timed out downloading bundle from <url>"` — **"timed out", two words**.
   `otaCode()` in `native-ota.js` matched only `timeout`, so the most common real-world failure fell
   through to the generic fallback and the raw code reached the doctor's screen. Now matches both.

Also set `"statsUrl": ""` in the same block: the plugin otherwise POSTs device stats to
`plugin.capgo.app` on every update event (`statsUrlDefault`, `CapacitorUpdaterPlugin.swift:102`).
An empty string short-circuits `sendStatsWithMetadata` (`guard !statsUrl.isEmpty`). A clinical app
should not phone a third party, and it also keeps the 900s timeout off any external call.

**Bundle size is the standing risk here.** 48MB zip / 123MB unpacked / 1328 files, of which ~66MB is
rarely-changing ML/wasm (`kb.enrichment*.js`, onnxruntime, mediapipe, `face_landmarker.task`,
`offline-clinical.json.gz`). capgo supports a delta path (see "Delta install" below), now wired up.

## Version numbering the doctor reads (2026-09-18)
The server counts releases as a monotonic integer because a rollback republishes an old bundle under
a NEW number. Nobody says "I'm on 94" out loud, so `SMD_OTA.versionLabel()` maps it to a decimal
ladder: one tenth per release, rolling over at `.9` — 1.2, 1.3 … 1.9, 2.0, 2.1. `LADDER_BASE = 94`
is the server version labelled `LADDER_BASE_TENTHS = 12`; the built-in bundle is the rung below.
**Moving the base re-labels every past release at once** — don't, unless renumbering is the point.
Shown pinned at the top of the sidebar (`sidebar-redesign.js verHTML()`) with the exact bundle
number beside it, and in Settings as `Version 1.2 (bundle 94)`.

`SMD_OTA.purgeOld()` runs 8s after launch: a failed 48MB download unpacks to ~123MB of loose files
and `autoDeletePrevious` only drops the bundle just replaced, so repeated failures accumulated
copies nothing would ever load.

Deps: [[Native app delivery]]. See [[Decisions]] for the full incident history and reasoning.

- **2026-09-12 gotcha:** an `adb install` can look like it did nothing: the phone keeps running the downloaded OTA bundle (`CapacitorUpdater.current()` over CDP shows it), not `assets/public`. `CapacitorUpdater.reset({toLastSuccessful:false})` puts the APK bundle back. After a client merge, press Push to devices or the next OTA pull restores the old UI.

## Gotcha: bundle grew to 137 MB and the download sat at 0 s (2026-10-14)
The iPad's "Downloading update (137.2 MB)" never finished. The OTA zip had grown from 48 MB to 137 MB, almost all of it 28 anatomy
PNGs (about 1.7 MB each, 40 MB, incompressible) added to `prep/lessons/media` by the 100% diagram-coverage commit. A cold edge cache
streams the zip from R2 at ~210 KB/s, so 137 MB is ~11 minutes against the plugin's 900 s cap, and nothing shows progress meanwhile.
Fix: the 28 PNGs are now WebP (40 MB to 4 MB, same look), references updated in the lesson and overlay JSON and the generators;
zip is ~102 MB. **Before adding large media to `prep/`, check the zip size** (`bash scripts/build-www.sh && cd www && zip -qr /tmp/x.zip .`).
Still large: `kb` 78 MB raw, `assets/vendor` 22 MB (ML/wasm), `prep/lessons/v1` JSON, `tokos` 22 MB.

## Download card (2026-10-14)
`SMD_OTA.progressUI(el)` draws the Settings > Software Update download card (bar, "about N of M MB", live speed with ETA, speed graph); the
update banner uses the compact form. `install(pending, onProgress)` now passes a third argument `info` ({bytes,total,pct,speed,eta,est,phase,history}).
The plugin reports no bytes during a single-zip download, so the figures are ESTIMATES: a small ranged GET (384 KB, 1.5 MB on fast links) to the
bundle URL every ~1.5 s measures the link, and the speed summed over time (capped at 97%) is the shown MB. The card says "about". If the plugin sends
percentages in the 1 to 69 band the meter uses them (exact, no "about"); the 70% event stops the probes and shows Installing; 20 s without a probe answer
shows "Waiting for the network" and freezes the bar. The silent auto-update path passes no onProgress and spends no probe traffic. It cannot tell a stalled
native transfer from a slow one while the network itself is fine. Test: `test/run-ota-progress-ui.mjs`.

## Delta install (2026-10-27)
Owner: "OTA never shows download status ... why is it 170 MB, it must only contain what is missing". Both complaints had one root cause: the
install was a single whole-app zip. Read from `@capgo/capacitor-updater` 8.54 source: iOS `downloadZip` emits 0%, nothing during the
transfer, then 70% (the estimate/probe card in "Download card" was a workaround). Manifest mode (`download({url, version, manifest})`) is the
plugin's own delta: per file it reuses the copy inside the app's `public/` or the delta cache (earlier OTA bundles) when the sha256 matches,
downloads only the rest (32 at a time), and emits a real event per finished file (iOS 10..70 over ALL files, reused ones included).
- `native-ota.js planDelta()`: `GET /api/ota/check?...&files=1` (router strips `files[]` from plain checks, ~150KB), builds
  `{file_name, file_hash, download_url: <origin>/api/ota/file/<hash>}`, asks `getMissingBundleFiles({manifest})`, sums the missing sizes.
  Used when at least one file is reusable; otherwise (or on any error, or a plugin without the API) the old zip path runs.
- Card: heading "Downloading changes", exact "x of y MB" for the MISSING bytes, a note naming the saving ("10.0 MB instead of the full 100.0 MB"),
  speed derived from how fast the per-file events advance. No probe traffic in delta mode. The "waiting for the network" stall is off in delta
  mode (events are per file, so one big file is a long silence).
- A failed delta falls back to the zip once (`download()` then `useZip()`), so it can only help.
- Android: manifest percent is `clamp(completedFiles/total*100, 10, 70)`, so 70 arrives early; only the `download()` promise ends the phase there.
  Not verified on a device.
- Granularity is the file: a changed 20 MB wasm file is downloaded whole. Savings depend on the phone's built-in bundle and earlier OTA bundles
  matching the new one; a phone on an old native build with a very different `www/` reuses little and uses the zip.
- NOT verified on a real device yet. Tests: `test/run-ota-delta-ui.mjs` (fake plugin), `test/ota.test.mjs` (files=1 router case).

## Update card: compact, live, honest (2026-11-14)
Owner, iPad: a full-width slab over the tools reading "Starting...", then "0.0 of 132.5 MB, working it out".
- **Why it sat at 0**: in delta mode the bar is the share of MISSING bytes that landed, derived from the
  plugin's per-file events (iOS `downloadManifest` emits 10..70 per finished file, reused and downloaded
  alike, from a concurrent queue). While the plugin is still copying files the device already has, that
  derivation stays at 0. The meter now also keeps `fileFrac` (exact share of ALL files done) and the card
  says "reusing N of M files on this device" with a moving stripe until 0.05 MB of missing data has landed,
  then the normal "X of Y MB", speed and ETA. The bar stays on bytes on purpose: 90% of files can be half
  the data (`run-ota-delta-ui.mjs` pins 50%). "working it out" is gone ("downloading" when no ETA yet).
- **Motion**: the bar glides (`width 1s linear`, matching the 1 s tick) with a shine while bytes flow.
- **Banner**: floating card, max 440px, centred, lifted above the tab bar when one is on screen; the icon
  is a progress ring (`--otp-p`, registered with @property so it animates); title "Updating StewardMD"
  with the percent; "Later" becomes "Hide" (the download continues). The background check now passes
  `zipSize`, so the zip path has a total and its speed probe runs from the banner too.
- `run-native-ota-ui.mjs` has 5 failures that predate this (same on main without the change).

## Single download by default (2026-11-14)
Owner: "update download takes hours to start ... 235 MB from R2 takes 5 s on my network, here 10 min".
The delta path cost minutes before a byte moved: `getMissingBundleFiles` sha256-hashes every installed file
(~11,900 files, 574 MB in www/) serially at `.utility` QoS (CapacitorUpdaterPlugin.swift), the files=1 check
signs one URL per file on the server, and `downloadManifest` re-hashes each installed file again before
fetching each missing file as its own request (8-16 at a time). `install()` now goes straight to the zip:
one request from the edge-cached R2 object, then one unzip. Delta is opt-in (`localStorage smd_ota_delta =
"1"`) and `run-ota-delta-ui.mjs` opts in, plus a check that the default asks for no scan and no file list.
Trade-off: iOS reports no bytes during a zip download, so the card's MB figure is the speed-probe estimate.

## Gotcha: "97%, about 3 s left" for 30+ minutes (2026-12-17)
Owner's iPhone, 294.6 MB zip (bundle 999 to 1008). The card's MB and ETA come from the speed probe (`/api/ota/probe`
on the API host), not from the download (iOS zip sends nothing until 70%), and the estimate stops at 97%. So once
it reached 97% it showed "about 3 s left" for as long as the real file took. Two more things made the real file slow:
- **Two downloads at once.** Automatic updates start a silent download on every open; a tap on "Download and install"
  started a second full download of the same bundle beside it. `install()` now keeps one job per version
  (`_job`); a second caller joins it (own card and meter), the silent caller still `next()`s, the tap `set()`s.
- **A retry starts from zero.** `CapgoUpdater.download()` gives each try a new random bundle id, and the partial file
  is keyed by that id, so the JS retry after the 905 s per-try cap (`responseTimeout` 900 + 5) re-downloads the whole
  zip. At 295 MB a try needs about 330 KB/s or better to finish inside the cap.
Card now: once the estimate hits its ceiling it says "Still downloading" with the time so far and a moving bar (no
percent, no countdown); the retry is named ("second try", "Downloading again"); a failure in Settings turns the card
into "Download didn't finish" with Try again (`progressUI().fail(msg, retry)`). CI: `.github/workflows/ota-progress-ui.yml`.
Root size problem untouched: every OTA is the whole app as one zip; delta is still opt-in.

## Ask before restarting (2026-12-18)
Owner: "When automatic updates are on they should be automatically downloaded in background once app is open and ask can
we restart to use new version before restart". His phone sat on "Installing 100%, verifying and unpacking" (bundle 1027).
- **Why `next()` had to go:** @capgo/capacitor-updater applies a `next()` bundle on ANY move to the background
  (`appMovedToBackground` -> `installNext()` -> `set` + reload), so the "silent" path restarted the app without asking.
  `setMultiDelay` "kill" still applies on a background event, so it is not a fix either.
- **Now:** `maybeAutoApply` -> `install(pending, null, "ready")` downloads only (no `next`, no `set`, no `setMyVersion`)
  and stores `smd_ota_ready` = `{id, version, at, tries}`, then `askRestart()` shows `#smdOtaAsk` (Apple-style alert,
  "Later" / "Restart now"), gated by `SMD_PROMPT` like the banner. Restart now -> `applyNow()` -> `set({id})`.
  Later -> `smd_ota_later_at`, not asked again for 24 h; the update is applied at the next app start by
  `applyReadyAtLaunch()` (after `reconcileVersion`, from `callAppReady`), at most 2 tries, so a bad bundle cannot loop.
- A Settings tap for the same version uses the stored bundle (no second download); Settings shows "Restart to update"
  while one waits (`SMD_OTA.ready()`, `SMD_OTA.restartNow()`). A stored bundle that has gone from `list()` is dropped
  and downloaded again.
- Tests: `test/native-ota-progress.test.mjs` (ready mode, fast path, launch apply, two-try limit), browser check
  `test/run-ota-progress-ui.mjs` (question on phone + iPad, light + dark; Later; Restart now).


### Three looks, each where it fits (2026-12-18)
Owner on the first look (blue download tile, Apple alert): "This looks vibe coded". Three looks were made (real app icon
`apple-touch-icon.png`, system font, glass surface, light and dark). Shown all three he said "Use as per situation", so
`askSituation()` in `native-ota.js` picks one each time:
- **wait, show nothing** while he types in a field, dictates (`.smdv-sheet[data-state=recording|listening|transcribing]`), a
  scribe session listens (`SMD_AMBIENT.live()`, added in `voice-ambient.js`) or a video/audio plays;
- **card** (centred) when he asks himself (`askRestart(true)`) or on Home after he has said Later once (`smd_ota_later_n`);
- **sheet** (bottom) for the first ask on Home with nothing open (`#homeV2.on`, no `.v3-screen.on`, centre of screen is Home);
- **banner** (top, no dim, `pointer-events:none` outside the box) inside any other screen; slides away by itself after 10 s
  (not a Later) and comes once per app session, then the question waits for Home.
All still take their turn through `SMD_PROMPT`. `localStorage smd_ota_ask_style` forces one look (tests and pictures only).
`readyClear()` also clears the Later time and count. Pictures: `test/run-ota-progress-ui.mjs` writes
`otp-sit-<home-first|home-after-later|in-screen>-<size>-<mode>.jpg`.

## Leaving the page or the app while it downloads (2026-12-19)
Owner's Android: "Once I switch app or go back to app home page it stops downloading". The download never depended on
the page (it runs in @capgo/capacitor-updater), but each Software update card kept its own meter: leaving the page threw
it away and coming back showed "Check for updates", then a new card from 0%, which looks like a stopped download.
- The meter, phase and the plugin's `download` events now live on the job (`ensureMeter`, `jobEvent`, `job.views` in
  native-ota.js). `SMD_OTA.downloading()` returns the running download; the Software update page reattaches its card to
  it on open. The speed probe runs only while a card is on screen.
- A tapped download that lands after the card left the screen is kept (`smd_ota_ready`) and asked about (askRestart),
  not applied with set(): `install(pending, cb, fn)` takes a function as `immediate`, read when the download lands.
- iPhone: the plugin's request is a plain one (ephemeral URLSession data task, no background session), so iOS kills it a
  few seconds after the app leaves the screen. tryDownload now treats a failure that happened while the app was away as
  "wait until back on screen, then download again" (up to 20 times), not as a network error. It restarts from zero:
  the plugin names each try's partial file with a new random bundle id, so a later download() cannot resume it.
- Android: the plugin downloads in a WorkManager job (DownloadService), which keeps running in the background and
  resumes its own partial file with a Range request if the system stops it. Progress events come every 10%.
- Needs a native (store) build, not an OTA: true background download on iPhone (a background URLSession, or resuming
  across tries) and an Android foreground download with a notification (survives battery saver). Both mean patching the
  plugin's native code.
- Checks: test/native-ota-progress.test.mjs ("leaving the page", "switching apps") and test/run-ota-progress-ui.mjs
  (reopened page shows the same download at the same point; landing while elsewhere asks; iPhone background retry).

## Background download (native, needs a store build) - 2026-12-19
Owner: "Background download that never stops" (answer 4 A). `patches/@capgo+capacitor-updater+8.51.14.patch`
(patch-package, applied on `npm install`) changes the plugin itself, so it reaches phones only with a new App Store /
Play build, never by OTA. If `@capgo/capacitor-updater` is upgraded, the patch must be re-made for the new version.
- **iOS:** new `SmdOtaDownloader.swift` in the plugin. A fresh bundle download goes through one background
  URLSession (`in.stewardmd.ota.download`) instead of the ephemeral Alamofire request, split into 32 MB ranged parts
  (iOS throttles a background transfer per task; same lesson as `ModelDownloader` in capacitor-llama), at most 4 at a
  time, each written into `Application Support/smd-ota/<version>.bin` with a `.parts` sidecar. It keeps going while
  the app is in the background or closed by the system, and a later try asks only for missing parts. A user
  force-quit still cancels it (iOS rule); parts already written are kept. Progress now reaches the app (0-70%).
  `AppDelegate.handleEventsForBackgroundURLSession` wakes it by ObjC name `SmdOtaDownloader`. Parts are kept per
  URL without its query, because the server re-signs the file link (expiry in the query) on every check.
- **Server:** `functions/api/ota/[[path]].js` answers ranged requests from the edge copy when it is there (Cache API
  gives 206 from a cached full response), and a ranged request at offset 0 (the size probe) puts one full copy at the
  edge, so the iPhone's ranged parts keep edge speed. Live on push, unlike the native part.
- **Android:** `DownloadService` (WorkManager) promotes itself to foreground work of type dataSync with a quiet
  "Downloading StewardMD update" progress notification, so battery saver and app standby do not pause it. Manifest:
  `FOREGROUND_SERVICE_DATA_SYNC` and `SystemForegroundService` with `foregroundServiceType="dataSync"`. Play Console
  asks for a foreground-service declaration (type dataSync) on the next release.
- JS side (`native-ota.js` `leaveNote`) still tells iPhone users that switching apps stops the download; change it
  once the store build with this patch is what people run.
- Check: `test/ota-background-native.test.mjs` (the patch applies to the files it names and carries each piece).
  Not compiled in CI (no Xcode / Android SDK there): the first native build is the compile check.

## Updates from the owner's Mac, without GitHub Actions (2026-12-25)
GitHub refused every job ("an Actions budget is preventing further use") and the owner cannot pay for more. `scripts/ota-mac.sh`
does what `ota-stage.yml` and `ota-publish.yml` do, on his Mac, for free. Nothing to install and nothing left running: it uses
Node, git, zip and two key files the other content tools already expect there (`~/.stewardmd-secrets/r2-s3.env`,
`~/.config/stewardmd/tool-token`). Keys are never printed; do not open, copy or paste them.

| Command | What it does | Who may run it |
|---|---|---|
| `bash scripts/ota-mac.sh check` | reads what is live and staged, changes nothing | anyone |
| `bash scripts/ota-mac.sh stage` | builds `origin/main` in `~/.stewardmd-ota/build` and stages it; no phone gets it; lists what is new | anyone, when asked for an update build |
| `bash scripts/ota-mac.sh publish <commit>` | runs the two checks from `ota-publish.yml`, then sends the staged build to EVERY phone | only after the owner has said, in his own words, to send that build |

- **What `publish` sends is everything merged since the live version**, not one feature. Show the owner the list `stage` prints.
- The admin console's "Push to devices" also needs no Actions and sends whatever is staged, but skips the two checks.
- A build with new pictures or clips needs them in R2 first. While Actions is off: `npm run build:www`, then
  `node tools/upload-app-media.mjs --yes --only <folders>` and the same with `--check` (what `app-media-upload.yml` does).
- **Way back:** the GitHub workflows are untouched. When Actions has budget again, use them as before. Do not stage in both places
  at once: the later one becomes the candidate. `publish <commit>` refuses if that happened.
- Old builds are not pruned from the Mac (`ota-prune.mjs` needs a Cloudflare API token). `ota-prune.yml` catches up on the next
  publish through GitHub; never run it while the Mac is staging.
- Direct mode is chosen by the absence of `CLOUDFLARE_API_TOKEN`, so CI still goes through wrangler. In direct mode a failed read
  is an error, never "nothing there": otherwise a dropped connection could restart the version count at 1 and phones would
  ignore every later update. The zip goes up in 16 MB parts with retries. Tests: `test/ota-mac.test.mjs`.
