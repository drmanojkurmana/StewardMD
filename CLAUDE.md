# StewardMD — Claude Code guide

Clinician-only medical decision-support app, mobile only: Capacitor 8 (iOS + Android render the
local `www/` bundle; only `stewardmd.in/api/*` is called). Buildless, ES5 IIFEs, `?v=goldNNN`
cache-bust tokens, `scripts/build-www.sh` assembles `www/`, `sw.js` stale-while-revalidate.
`stewardmd.in` is API/deploy host and marketing only. Say "the app" or "the phone", not web app:
there is no web product or web users. A headless browser is only a test harness for the bundle.
If a fix works in the repo but the owner cannot see it, suspect the `www/` bundle
(`build-www.sh` must copy every file the app reads), native rebuild, or OTA first.

## How to work (goal, why, done)

- Start from the owner's goal and why it matters; choose the route yourself. Keep a prescribed
  step only where order matters for safety (backup before migration, flag before risky change).
- Define "done" as 3-5 checkable points before starting, then check the finished work against
  that list once at the end and report against it. No per-step double-check or reviewer ritual.
- If output feels shallow, raise effort (`/effort high`, `xhigh` for hard problems) instead of
  adding more rules or emphasis.
- Use sub-agents only for genuinely parallel work across 5+ sources or independent modules;
  otherwise do it directly.
- Respect a stated time/token budget by pacing to it; if none is stated, finish the job properly
  without gold-plating. A budget too small to do the job safely gets flagged, not obeyed blindly.
- Report plainly: what changed, what was verified and how, what is still pending or blocked.
  "Done" means verified where the owner will use it (phone/simulator screen, live endpoint),
  not merely built, pushed, or version-bumped.

## Owner gates (safety, keep as-is)

- Shipping to phones (OTA/store), deleting data or files, paying or spending beyond an approved
  cap, and merging to `main` need the owner's explicit yes for that step. Approvals and
  permission checks stay; never route around them.
- Never commit secrets or PHI. Keys live in gitignored files outside the repo. No PHI in
  URLs/SMS/logs. Security fixes keep rate limiters and existing functions; the API answers the
  app only, and nothing beyond public stewardmd.in content leaks.
- FollowCare never changes prescriptions, diagnoses definitively, or stops meds.
- Never train on exam or frozen evaluation sets.
- ResearchMD: a non-researcher doctor using only it must reach real publication without
  embarrassment or misconduct. Never invent ethics/authors/consent or other user-only facts;
  numbers are regenerated from data, not edited to agree; refuse export when required facts are
  missing. Guardrails guide the user to fix the input, not only block.
- UI: polish the existing design, no AI-slop. Symmetrical, aligned, compact, form first, one
  collapsible warning. Small icon/symbol action buttons; navigation tabs icon + text (floating
  capsule tabs icons-only with accessible labels). Never show raw errors/codes to users: plain
  message + next step (offline = "Check your connection" + Retry). ResearchMD keeps its original
  blue/cream gradient theme; the app gradient is never flattened or removed. UI claims need
  screenshot proof from the actual screen.
- No em-dash in app-facing text (MaiK AI output exempt). Stage files explicitly; parallel
  sessions edit this repo, so do not sweep up other sessions' work.
- Big/risky changes go behind a feature flag + git recovery point (tag/branch) until the owner
  approves making them permanent.

## Before touching a module

Architecture knowledge lives in `vault/` (git-tracked, 404'd from the web): read
`vault/modules/<Module>.md` (flag + default, key files, dependencies, status, gotchas), start
from `vault/Home.md`, log decisions in `vault/decisions/Decisions.md` instead of re-litigating
them, deferred work in `vault/Roadmap.md`, infra in `vault/Infra.md`. Vault notes and memory
are a map, not ground truth: verify specifics against the code and fix drift you find.

## Verification

Done for a fix means: unit suite passes (`npm test`, i.e.
`node --test --import ./test/_appcheck-standin.mjs --experimental-test-module-mocks --experimental-sqlite test/*.test.mjs`; bare
`node --test` fails files on `mock.module` and fakes ~200 broken tests), plus a real
headless-browser harness run for UI/logic (`test/run-abx-ui.mjs` / CDP harness). Check once at
the end against the done list; re-check only what a failure points at.

## Native build gotchas (iOS)

- Needle plugin removed 2026-11-22; native builds need no gitignored engine binaries.
- `xcodebuild -derivedDataPath` products land flat or in an ECID subfolder: `find ios/DerivedData
  -name App.app`, verify built `public/index.html` `?v=` token + a code marker before installing,
  then `devicectl uninstall` before install (drops stale service worker).
- Installing wipes app data: each install creates a new container, destroying device-local
  GHIS session, Firebase sign-in, and SURGX notes (encrypted device-local, no server copy,
  `vault/modules/SURGX.md`). Stage the whole flow first; a mid-test reinstall costs the setup.
  Owner yes required before any install that wipes data.
- Verify the running bundle, not the install message: read the `?v=` token from the live
  WebView after installing.
- No `.xcworkspace`: Capacitor SPM. Build `App` scheme of `ios/App/App.xcodeproj`. Pass
  `export DEVELOPER_DIR="/Applications/Xcode.app/Contents/Developer"` per command (check
  `ls -d ~/Downloads/Xcode*.app /Applications/Xcode*.app` if it fails); do not `xcode-select -s`.
- Plugin symbols live in `App.app/App.debug.dylib` (Xcode 16+ Debug), not `App.app/App`.

## Debugging the iOS WebView (no CDP)

Use `ios_webkit_debug_proxy` (underscores; client `test/ios-webkit-cdp.mjs`):
`ios_webkit_debug_proxy -c null:9221,:9222-9250`, then `curl localhost:9222/json`.
USB only (`idevice_id -l` must list it), device unlocked with Auto-Lock off and app foregrounded.
iOS 26/27 rejects plain CDP: wrap commands in `Target.sendMessageToTarget({targetId, message})`,
unwrap `Target.dispatchMessageFromTarget`; `targetId` arrives in `Target.targetCreated` on a
fresh page, so relaunch before each attach. `awaitPromise` is ignored: assign to `window.__x`
and poll.

## Deploy

Push to `main` auto-deploys Cloudflare Pages (repo root + `functions/`); Worker `stewardmd-api`
via `wrangler deploy`. Server changes are live on push; client changes reach phones only after
`build-www` then `cap sync` then native rebuild/reinstall or OTA. Session-spanning facts are in
the owner's auto-loaded memory (`MEMORY.md`).

## Output style

Concise, result first, short sentences, no filler or pleasantries, no emojis, no em-dashes
outside code. Skip files over 100KB unless required. Do not guess APIs, versions, flags, commit
SHAs, or package names; verify in code or docs before asserting.
