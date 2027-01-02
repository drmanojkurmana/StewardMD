---
tags: [module, connect]
status: full stack implemented and tested locally; PHONE runner (Connect Hospital) live-proven on GHIS 2026-09-11/12 (doctor signs in, agent auto-builds a validated worklist+labs+meds adapter on the Pixel); explore-then-ask (exhaustive crawl, report blocks, guided asks, progress screen) built and tested 2026-09-12; never deployed to production, never activated
flag: smd_connect_agent (client launcher, def:ON since 2026-09-12, ?connect_agent=0 hides), smd_connect_guards (phone safety checks, def:ON since 2026-11-12, ?connect_guards=0 or localStorage "0" turns off), CONNECT_AGENT_FLAG (provisional, def:FALSE), CONNECT_BROWSER_SESSION_FLAG (provisional, def:FALSE), CONNECT_AGENT_AUTO_ACTIVATE_FLAG (provisional, def:FALSE)
---
# Connect Agent

Automated hospital EMR onboarding through a doctor-controlled browser session. The clinician
authenticates in a dedicated, isolated browser context (Camofox); Connect Agent observes approved
read workflows, compiles a sanitized adapter manifest, validates it against a synthetic fixture, and
activates it after human approval. Another doctor at the same hospital reuses the exact same activated
version with a fresh session - no rediscovery.

## Flag + default

- `smd_connect_agent` (client launcher in `connect-agent-boot.js`, default: OFF). Resolves via
  `?connect_agent=1` -> `localStorage.getItem("smd_connect_agent")` -> default OFF.
- `CONNECT_AGENT_FLAG` (broker + runner router master flag, provisional, default: OFF).
- `CONNECT_BROWSER_SESSION_FLAG` (live browser-session provisioning flag, provisional, default: OFF).
- `CONNECT_AGENT_AUTO_ACTIVATE_FLAG` (automatic activation policy flag, provisional, default: OFF).

## Key files

**Client (doctor-facing)**
- `connect-agent-boot.js`: flag-gated launcher, lazy-loads the onboarding UI.
- `connect-agent-onboarding.js`: the doctor-facing onboarding/session sheet (replaced the old test
  console) - hospital picker, consent, login viewport, live progress states, pause/resume, reconnect
  path for a returning doctor. Apple-fluid-interface motion (critically-damped spring, rubber-band
  drag-to-dismiss, translucent header) in plain CSS/JS, no library.

**Browser transport**
- `connect-agent/camofox-client.mjs`: REST client for `jo-inc/camofox-browser`.
- `connect-agent/camofox-plugins/main-world/`: required server-side plugin enabling the `mw:`
  evaluation prefix.
- `connect-agent/discovery.mjs`, `connect-agent/policy.mjs`: request/response observer, in-page action
  guard, origin allowlist, path identifier redaction (`{id}`), attach/detach lifecycle.
- `connect-agent/consent.mjs`: HMAC-SHA256 consent receipts (`CONNECT_CONSENT_SIGNING_KEY`).

**Manifest pipeline** (`connect-agent/manifest/`)
- `schema.mjs`, `compile.mjs`: discovery spec -> versioned candidate manifest, deterministic, never
  invents an unobserved endpoint.
- `interpret.mjs`: restricted interpreter executing only declared operations against an injected
  `exec` transport - no eval, no dynamic code.
- `normalize.mjs`: manifest results -> SCCM canonical bundle.
- `validate.mjs`: candidate-specific validation against a synthetic fixture (identity, dates/units,
  absent-vs-negative, partial-read reporting); identity checks derive the id from the operation's own
  declared mapping, not an assumed raw `.id`/`.identifier` key.

**Server broker** (`functions/_connect/agent/`, `functions/api/connect/agent/`)
- `store.js`, `state.js`: D1 access and the three distinct state machines (session / job / adapter
  lifecycle), each with an explicit authorization gate.
- `activation.js`: adapter version activation (exact evidence-hash binding), rollback (append-only
  activation ledger), drift (`NEEDS_REPAIR` on the affected version only, deployment pointer untouched).
- `consent.js`, `viewer-token.js`, `hmac.js`, `flags.js`.
- `functions/api/connect/agent/[[path]].js`: doctor-facing router (sessions, viewer-token, handoff,
  pause/resume, hospitals/resolve).
- `functions/api/connect/agent/runner/[[path]].js`: runner-facing router (job lease/renew, HMAC +
  nonce + timestamp-window replay-resistant report callback).

**Phone runner (Connect Hospital, the path that is live-proven)**
- `local-plugins/capacitor-connect-browser/` (iOS) + `android/.../ConnectBrowserPlugin.java`: native in-app
  browser the doctor signs into; modes `login` / `agent` (banner + Stop, touch overlay, origins enforced) /
  `guide` (banner carries a question, Done button, NO overlay, origins enforced).
- `connect-agent/phone/index.mjs`: one run = explore (JSON observer) -> deep crawl -> ask the doctor for
  gaps -> discovery -> probes -> evidence. `connect-agent/phone/deep-crawl.mjs`: exhaustive read-only crawl
  of one patient record capturing table + report-block STRUCTURE only. Contract: `connect-agent/phone/CONTRACT.md`.
- Broker route `POST /sessions/:id/discovery` runs `manifest/infer-html.mjs` server-side over the observed
  views and keeps them on the job's `phone_state` (replay pattern for the runtime).
- **Two modes** (2026-09-12, `docs/connect/agent-modes-plan.md`): `runPhoneDiscovery({ mode })`. `auto`
  explores and crawls, then asks the doctor only for gaps; `manual` asks for every resource in
  `ASK_ORDER` (worklist, patient, notes, labs, radiology, medications, discharge, history) and never taps.
  Every ask has "Not in my EMR" (sheet button and the native header button, event `guideSkip`).
- **The brain**: `functions/_connect/agent/brain.js` + routes `POST /brain/{classify,map-columns,next}`.
  Screen STRUCTURE only through a refusing PHI gate, cached per origin + structure hash in `MAIK_KV`,
  model from `CONNECT_AGENT_MODEL` via the MaiK gateway Google adapter. Phone side: `enrichView` /
  `scrubForBrain` in deep-crawl.mjs; the answer is advisory (`fieldHints` on the view, honored by
  infer-html only where its own rules found nothing; `brain.next` picks a control from the crawler's
  own candidate list).
- **Auto mode UI**: `setMode({ compact: true })` keeps the native browser to the top 52% while the agent
  drives so the sheet's progress bar and `connect-agent-snake.js` stay visible; guided asks are full size.
- **Runtime + self-repair**: `connect-agent/phone/runtime.mjs` replays an approved version's views for
  Ward Sync (`ghis-ward.js` `ghisOpenAdapterHospital`). Zero rows -> guide mode with `REPAIR_ASK` ->
  `captureWorklist` + `readView({ navigate: false })` -> `POST /versions/:id/repair` files a child
  candidate (parent untouched, three-draft rule).
- **The adapter answers the GHIS proxy** (`connect-agent/phone/ghis-shim.mjs`, wired in ghis-ward.js
  `installAdapterProxy`): while an adapter session is fresh (30 min after a ward read), fetches to
  `GHIS.getProxyBase()` are served on the phone in the hand-built proxy JSON shapes (patients, profile,
  lab, lab-detail, radiology, radiology-report, medications, history, status; writes 501), one browser
  read per patient cached per session. Assess, the drawers and medication review work on any hospital.
- **Remove an adapter**: `DELETE /api/connect/agent/connections/:deploymentId` (owner/admin), buttons on
  the sheet list and the admin Governance card.

**Runner and connector**
- `connect-agent/runner.mjs`: the actual long-lived process - leases a job, drives discovery through
  Camofox, compiles, validates, reports each stage. Never activates (human approval required).
- `functions/_connect/connectors/browser-session/connector.js`: the pull connector wiring the manifest
  interpreter into the existing Connect surface (worklist capability, SDK registry/catalog). Refuses to
  execute (fails closed) unless a caller injects a real `exec` transport - no fallback that would
  silently issue an unauthenticated request to the hospital's own origin.

**Tests**
- `test/connect-agent/synthetic-hospital.mjs`: 2-tenant, 2-doctor (one privilege-restricted) synthetic
  EMR fixture with MFA, session expiry, pagination, mutation traps, prompt-injection page, and a
  version-2 drift variant.
- `test/connect-agent/acceptance/matrix.test.mjs`: the Section-10 acceptance matrix, 12 real scenarios
  through the actual stack + 3 honestly-skipped (live Camofox / physical devices) - see
  `docs/connect/acceptance-matrix.md`.
- `test/run-connect-agent-onboarding-ui.mjs`, `test/run-connect-agent-boot-ui.mjs`: headless-Chrome CDP
  harnesses for the client UI.
- `test/run-connect-agent-camofox-continuity.mjs`: the original real-Camofox continuity spike.
- `docs/connect/agent-runbook.md`: operator/owner runbook (prerequisites, kill switch, rollback).

## Dependencies

- [[Infra]] (Camofox runner, VNC/noVNC on port 6080 - not yet exercised)
- [[Flags]]
- [[Decisions]] (browser continuity in same context; no credentials collected; Camofox chosen for
  bot-detection resistance)
- `functions/_connect/sdk/` (registry, catalog, descriptor, conformance)
- `functions/_connect/` (canonical SCCM model, enterprise RBAC, onboard worklist capability seam)

## Status

Full stack implemented and independently test-verified: broker (session/job/adapter state machines,
router), runner (job lease + HMAC-replay-resistant callback + the actual runner process), manifest
pipeline (compile/interpret/normalize/validate), activation (exact evidence binding, rollback, drift),
browser-session connector (worklist + patient read, SDK-registered), doctor onboarding UI (Apple-style
motion, 61/61 CDP-verified), and an acceptance matrix proving 12 of the Section-10 scenarios end to end
through the real stack.

**Not done, and not fakeable per the brief's own instruction:** never deployed to Cloudflare Pages;
never run against a real hospital or a real production Camofox runner; never activated in production;
the noVNC embedded viewer is documented as the answer to the embedded-login-viewport question but not
built or exercised; native iOS/Android viewer continuity untested (needs physical devices). These are
the only remaining line items, and every one of them requires infrastructure or authorization this
session does not have.

## Known gotchas

- **Camoufox isolated evaluate realm and the `mw:` prefix**: `evaluate()` runs in an isolated JS realm
  by default; page requests are invisible from it. The main-world plugin must be installed and enabled,
  and every observer/exec injection must use the `mw:` prefix.
- **No init-script primitive**: `navigate()` wipes whatever `evaluate()` just set. The observer can only
  ever see requests made after it installs; an inline onload fetch is a guaranteed miss, not a race.
- **Tracing records credentials**: never enable Camofox's `trace` option for a clinician session - it
  captures the login POST body, cookies, and screenshots for the whole session.
- **`/wait` takes `timeout`, not `ms`.**
- **`about:` URLs rejected**: initial tabs must target an allowed http(s) URL.
- **No server-side cookie extraction**: `connect_agent_session` stores no cookie field, by design -
  cookies never leave the browser process. The connector's `makeExec()` fails closed rather than
  falling back to an unauthenticated direct fetch; a real transport is injected explicitly
  (`execFromFetch()` is the opt-in adapter, not an automatic default).
- **Handoff stops at `AUTHENTICATED`, not `DISCOVERING`**: a job pushed straight to `DISCOVERING` by
  handoff could never be leased by a runner (`JOB_LEASABLE` is only `CREATED`/`AUTHENTICATED`). The
  runner's own progress/success report is what legally advances the job once it has actually leased and
  started work - a real cross-track bug the acceptance matrix caught on its first end-to-end run.
- **Unstable ids.** GHIS accordion ids embed a date and visit number (`#hospital_accordion_<date>_<visit>`).
  Any id/class with a run of 3+ digits is never a selector anchor and never leaves the phone (crawler
  `UNSTABLE`, server refuses digit runs in endpoints/tap paths).
- **Label/value grids are report blocks, not data tables.** A 2-column `<td>Label</td><td>Value</td>` table
  must be skipped by the table capture: header recovery would otherwise send the first row's VALUE as a
  column header (caught by the real-DOM test; fixed 2026-09-12).
- **One `list_notes` per manifest.** The schema forbids duplicate operation types, so radiology, discharge
  and history all compete for `documents`; the first equally-rich view wins and the rest are noted as
  duplicates. Extending the schema to several document operations is the runtime session's call.
- **Touch overlay only in `agent` mode.** Never while waiting for the doctor (it blocked the login form
  once); the guided ask uses `guide` mode, which has no overlay.
- **Inline report lines extract whole.** `<p><b>Study:</b> CT BRAIN</p>` yields "Study: CT BRAIN" (the
  closed transforms cannot strip the label); acceptable for documents, note it when mapping.
- **Verification before approval** (2026-09-13): `connect-agent/phone/verify.mjs` runs after the crawl
  (and after manual asks): ward list through the adapter, real patients, every view with a call
  replayed and judged by brain op `verify` (columns, row count, kind only). Failed views are asked
  first. `view.verified` is stored and shown on the result screen and the admin card.
- **Discovery records request field names** (`bodyKeys`, `requestKind`, `xhr`, `contentType` on view
  endpoints; observer in discovery.mjs, merged in deep-crawl `mergeEndpointDetails`); credential
  requests are never endpoints; the worklist keeps its page-load call; first rows of lab, radiology,
  history, discharge and notes lists are opened once for `<kind>-detail` views (`detailOf`).
- **Endpoint replay** (2026-09-13): `runtime.readPatientDetails` reads a patient view from its own page with
  the patient filled in, then from the keyed GET data calls discovery recorded on that view
  (`endpoints`, e.g. `/Doctor/Home/GetMedicines/?id`), inside the doctor browser session; a view sharing
  the worklist page is not re-read there. Captured page URLs carry `{id}` (deep-crawl `redactPageUrl`);
  the server redacts stored/returned paths too (`redactPathValues`).
- **Proven endpoints only** (owner decision 2026-09-13; `connect-agent/phone/prove.mjs`): the page observer
  keeps a page-realm, never-drained replay buffer (`window.__SMD_REPLAY__`: exact url, body, response
  STRUCTURE; sign-in bodies skipped). Per captured screen: candidates = requests since the action's mark
  (`__smdProveMark`, set by CRAWL_ARM_OBSERVER; a new document means all of it) -> brain op
  `pick-endpoint` ranks them from structure (data | prerequisite | lookup | ping | shell) -> each is
  re-issued from inside the page in that order -> the first whose answer carries >= 50% (and >= 3) of the
  on-screen cell values is the data call. Patient-bound POSTs fired before it ride as `prerequisite`.
  Every field gets a source (`params`: worklist column, `{from, fields, join}` joined id, parent list
  column for `-detail` views, constant, token, page, today). Unproven views keep NO endpoints
  (`view.proof.status`). Runtime `executeProven` sends exactly that; patients carry their list row as
  non-enumerable `_row`; `readPatientDetails` follows `labs -> labs-detail` style chains (`_of` meta).
- **Brain reaches Vertex through ADC** (2026-09-13): org policy limits the project's API keys to the Gemini
  API and forbids service-account keys, so Vertex express mode answered PERMISSION_DENIED to every brain
  call and discovery ran without Gemini (`proof.brain:false`). Cloud Run service `connect-agent-brain`
  (asia-south1, `connect-agent/brain-proxy`, SA `connect-agent-brain@` with roles/aiplatform.user) calls
  gemini-3.8-flash on `locations/global` with its ADC token; Pages secrets
  `CONNECT_AGENT_BRAIN_PROXY_URL/SECRET` route brain.js to it (`/brain/model` says `vertex-adc`). Gotcha:
  a Pages secret change showed up only on the deploy AFTER the next one.
- **Gold audit** (`connect-agent/phone/gold-audit.mjs`, verification only, never imported by discovery):
  `GHIS.goldAudit()` in the app answers the same proxy paths from the hand-built `/api/ghis` and from the
  adapter (via ghis-shim) for the same patients; report = counts per endpoint and field. Browser test:
  `node test/run-connect-prove-browser.mjs`.

## Safety guards (2026-11-12, after goodnight000/api-anything)

Flag `smd_connect_guards`, default ON, resolved in `connect-agent/phone/guards.mjs` (`?connect_guards=0` or
localStorage `smd_connect_guards = "0"` turns them off; `setGuards()` is the test seam). Recovery tag
`connect-guards-pre-2026-11-12`. Each check fails closed: the doctor sees "not read" and why, never a guess.

- **Two-patient proof** (`prove.mjs crossCheck`). After a patient-scoped view is proven on patient one, the
  data call (and the page's prerequisites before it, or the adapter's remembered activation when the view
  has none of its own) is sent again with a SECOND row's values in every field traced to that row's list
  (another ward patient; another order for a `-detail`). Same answer, or rows that name patient one again,
  is `proof.status = "same-answer"` and nothing is saved. `proof.crossCheck` is `differs | same-answer |
  carries-first-patient | inconclusive | skipped`; the server accepts it and the admin approval card shows
  "second patient checked". The ward list is never cross-checked. The first row's prerequisites are re-sent
  at the end, BY REQUEST, not by buffer seq (gotcha: the page observer records our own replays and moves
  the entry to a new seq, so `PROVE_EXEC(seq)` finds nothing).
- **Never another patient's rows** (`guards.mjs guardSections`, applied at the end of `readPatientDetails`).
  A section whose rows carry an identity column (patient id, MRN, UHID, reg no; NOT visit/episode, NOT a
  row id) naming someone else becomes `unreadable: 'other-patient'`.
- **One patient at a time per browser** (`runtime.mjs withReadLock`). GHIS keeps the current patient in the
  server session; two interleaved patient reads in one browser could cross charts. Reads queue.
- **Activation must land.** If the activation POST fails and this browser last activated a DIFFERENT
  patient, every section is `unreadable: 'not-activated'` (the session still holds the other patient).
- **Empty vs changed** (`adapter-runtime.mjs answerShape`, `errorEnvelope`). An empty JSON list, a table
  with the view's header row and no rows, or a "no records" line is "none". A JSON object with no list, a
  JSON error object, a page without the view's table, a 404 is `unreadable: 'changed'`. A 5xx is
  `ReadFailed`; 429/503 is `HospitalBusy`. The WARD LIST keeps the 2026-09-16 rule (empty -> repair),
  because GHIS answers `[]` to a session that has not landed.
- **No live value as a constant** (`guards.mjs scrubConstants`, `LIVE_VALUES_SRC`). Before a view is
  saved, a `{constant}` equal to (or holding) a cookie, storage or hidden-token value of the page, or one
  that looks like a key (16+ chars, letters with 2+ digits, 3.5+ bits/char), becomes `{token}` or
  `{unmapped}`. The server applies the same shape rule (`keyShaped`) and stores such a constant as
  `{unmapped}`.
- **Pacing** (`adapter-runtime.mjs PACE`). In-page requests per browser start >= 100 ms apart (x0.7-1.3),
  at most 4 in flight; a 429/503 pauses that browser for its Retry-After (5 s to 2 min, 30 s default)
  and calls in the pause throw `HospitalBusy` without sending.
- **Readable repair** (`describeRepair` in the doctor router). A self-repair stores `repairChanges` (page,
  data call, each field's source KIND never its value, activation count, columns; max 12 lines) on the
  candidate; `GET /versions/:id` returns `repair: { from, changes }` and the approval card lists them.
- Tests: `test/connect-agent/guards.test.mjs`; the real-browser harness `test/run-connect-prove-browser.mjs`
  now has a session-patient hospital (allergies answer for the ACTIVATED patient: passes because the check
  activates patient two first; vitals answer for the patient last OPENED and ignore the id: refused).
  Run it here with `CHROME=/opt/pw-browsers/chromium` (it adds `--no-sandbox` only when run as root).
- **Edge dispatcher `/run/*` SSRF and token hardening (2026-12-12).** `POST /run/:deploymentId/login`
  (`functions/api/connect/agent/[[path]].js`, `dispatcher.js`, `session.js`, `http.js`) prefers the
  deployment's stored recipe (`loadRecipeForDeployment` from `connect_deployment.recipe` or the active
  version's `phone_state`), enforces `assertPublicHttpsUrl` plus the deployment's stored `origins`
  allow-list on `recipe.origin`, every step URL (before and after template expansion), redirects in
  `follow()`, and `adapterReq()` (returning 400 `bad-url` before any fetch). `/run/:deploymentId/*`
  reads the session token from headers only (`X-SMD-Run-Token` or `Authorization: Bearer`), never
  `?token=`.


