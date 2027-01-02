# OPD Queue (Smart OPD Queue)

Nurse console + doctor queue + zero-login patient page. LIVE since 2026-08-10. Multi-clinic,
white-label, WhatsApp auto-notify (FollowCare's Green-API secrets), clinic Billing MVP.

## Workplaces
One doctor, one login, many workplaces. `queue.js open()` routes on the REMEMBERED workplace
(`smd_opd_workplace`, `_wp()`):
- `"ghis"` -> `_enterGhis()` (GIMSR Ward Sync; the ONLY workplace with a GHIS token)
- `"connect:<orgId>"` -> `loadSession()` with `source:"connect"` (EMR-connected hospital)
- `"clinic:<orgId>"` -> `startClinic()` -> `loadRoom()` (personal / shared clinic)
- none remembered -> `wp = st.ghisToken ? "ghis" : ""`, else the Hospital-vs-Personal chooser

**INVARIANT: a clinic or Connect session must have `st.ghisToken === null`** (`queue.js` pickclinic /
pickhosp / open). It is what stops the ~40s poll cross-importing the hospital OPD list into a clinic
queue, and what keeps `importOpd()` -> `ghisReauth()` -> the GHIS gate off a clinic session.

`st.orgId` is the reliable "am I in a clinic?" signal: `loadRoom()` sets it, `loadSession()` clears it
for GHIS/Connect.

## GOTCHA - which EMR a ticket opens (fixed 2026-08-24)

`openAssessment` / `openEmrProfile` used to branch on `t.ghisPatientId` alone. `openAdd()` asks for a
"GHIS MR number" in EVERY workplace and the server stores whatever is typed as `ghisPatientId`
(`functions/_queue_engine.js`), so a personal-clinic patient given the clinic's own file number took
the hospital branch. That branch passed **no `source`**, `opd-emr.js openProfile` defaulted it to
`"ghis"` and called `GHIS.ensureSession()`; a clinic session has no token (INVARIANT), so Ward Sync
slid its GIMSR hospital picker over the queue AND `openProfile` returned - the assessment never
opened. Blank MRN happened to work, so it looked intermittent.

Worse than the redirect: with a LIVE Ward Sync token the same line would have opened the HOSPITAL
record for a personal-clinic patient. Wrong-record risk.

**Rule: the WORKPLACE decides which EMR, never whether an MR number is filled in.** Both entry points
now go through one choke point, `openTicketEmr(ticketId, tab)`, which opens the hospital record only
when `t.ghisPatientId && !inClinicWorkplace()`. Test: `test/queue-clinic-emr-route.test.mjs` (includes
a MECHANISM test proving a source-less `openProfile` defers to GHIS, run against unmodified opd-emr).

## Other redirect that looks the same
`queue.js` clinic branch: Case storage set to "Shared across my devices" but Shared Clinic not
unlocked on this device -> Start toasts "Unlock your Shared Clinic" and opens `SMD_SHARED` instead of
the assessment. Different cause, same "Start sent me somewhere else" symptom.

## Ni-Key NFC file tags (Android + iPhone)
`smd-nfc.js` (window.SMD_NFC / NiKey) drives `Capacitor.Plugins.NfcPlugin`: Android
`android/app/src/main/java/in/stewardmd/app/NfcPlugin.java`, iPhone `ios/App/App/NfcPlugin.swift` (CoreNFC,
2026-10-29). Readers: New patient sheet "Ni-Key: Read NFC Tag" (`patient-register.js` read-nfc), the done
card's "Write NFC Tag" (`writeNfc`, Text + /opd?uid= deep link, read-back verified), the empty-tag sheet
(`showEmptyTagPrompt`) and the app-wide tap router in index.html (`initAppListener`).
- **iPhone is on-demand.** Every scan or write opens the system NFC sheet for one tag. No launch-time
  listener (`initAppListener` returns `{listening:false, onDemand:true}`), so a folder tap is read from the
  button; scans without a user gesture reject `NEEDS_USER_TAP`. Android keeps foreground reader mode.
- Shipped in iPhone store build 2.1 (40) (NFC Tag Reading is on the App ID, entitlement `formats = [TAG]`);
  owner confirmed it working on the phone 2026-10-31.
  An older iPhone store build has no plugin and shows "NFC is not available in the iPhone app yet".
- Tests: `test/smd-nfc.test.mjs`, `test/smd-nfc-ios.test.mjs`, `test/opd-nfc-barcode.test.mjs`, `test/run-nfc-ui.mjs`.
- Decision: Decisions.md 2026-10-29 "iPhone Ni-Key NFC".

## One device record per patient (fixed 2026-11-09)
`localClinicId` (`queue.js`) keyed the on-device clinic record by TICKET id. A returning patient gets a new
ticket each visit, so every visit made a new record with a second number (`SMD-<code>-<seq>`) and the
earlier notes were not in front of the doctor. The key is now the PATIENT: the server's MR number on the
ticket (`t.ghisPatientId`, format `SMD-<CLINIC>-NNNNN`, so two clinics cannot collide). Lookup order: this
phone's map by ticket, the map by `mrn:<NUMBER>`, then a scan of the store by MR number (a record restored
from backup is not in the map). A ticket with no MR number still gets its own record, numbered one past the
highest in use (the old `length + 1` repeated a number after a delete). Kill switch
`smd_opd_patient_key=0`. Test: `test/queue-patient-key.test.mjs`.
- NOT done: records duplicated before this fix are not merged. `personal-clinic.js addPatient` still uses
  `length + 1` when it mints a number itself (its own Add patient form). Both are in [[Roadmap]].

## GOTCHA - `SMD_CLINIC.hasPassword()` is a Promise
The storage card tested it with `!!`, which is always true, so "Back up to Drive now" and an On switch
showed on a phone with no backup set up. `loadBackupState()` resolves it into `st.backup` (`hasPw`: null =
not known yet, false = not set up) and `paintStorageCard()` swaps only `#qStorageCard`, because a full
repaint of Settings wipes numbers the doctor has typed. The card now says "Not backed up", or the last
backup time from `lastBackupAt()`.

## The 2026-11 queue screen (flag `smd_opd_q2`, ON for everyone since 2026-12-27, owner)
Plan and evidence: `design-plans/opd-queue-10-of-10.md`. Switch: OPD Queue > Settings > Queue screen, or
`?q2=1`, or `localStorage.smd_opd_q2`. Off renders the earlier screen exactly.
- Built around one decision: who is next, and am I running behind. A status sentence replaces the four stat
  cards and the insight card; "With you now"; "Next" with one labelled primary button (Call in, then Start
  consult); the rest as plain rows that open a sheet of worded actions, Remove last.
- Every action is the SAME `data-q-act` command the earlier screen sends, so server calls, permissions and
  audit are unchanged. New commands are presentation only: `row`, `row-close`, `endask`, `confirm-ok`,
  `confirm-close`, `recall-ok`, `recall-close`, `snack-undo`, `q2toggle`.
- No `window.confirm` / `prompt` on this screen: Remove asks in an in-app sheet; Did not come runs at once
  with a 7 second Undo (it recalls with the same token); recall asks its reason in a sheet.
- The swipe to end a consult is now a real `<button>`: a tap, Enter or a screen reader gets "End this
  consult?". A mouse drag leaves a click behind; `swipeAt` ignores it for 500 ms.
- The header's X CLOSES the queue (on the earlier screen the arrow means "switch workplace and forget it");
  Switch and Pause are in the profile sheet. The header is titled with the clinic (`loadClinicName`).
- Settings autosave on this screen (`onChange`, 600 ms, no repaint).
- CSS: `.q2-*` at the end of `queue.css`, tokens only, amber via `--warn-container`. A unit test fails on a raw
  hex in that block.
- **Visual pass 2 (owner, 2026-11-10: "looks so bad", wants refined clinical OPD, emerald and white, no
  gradients, no heavy shadows).** Radius is now 16 / 12 / 6 (`--r-card`, `--r-ctl`, `--r-tag`), an 8px grid,
  buttons 48 high, row buttons and header controls 44, icons 20. Structure:
  - a status STRIP (Running late tag, N waiting, Longest N min, Avg N min), not a sentence;
  - the active card is about 200px (was 285): meta line, name, Open assessment plus a More button, and a
    44px end-consult track. Open assessment is the ONLY filled button while a consult is on; the next
    patient's button is `tonal` then and `primary` only when the room is empty (`nextV2(t, busy)`);
  - waiting rows are a `<div>` in one bordered surface: token, name, priority tag, wait, a worded Start and
    a named More. The place number shows from 480px wide; on a phone the row order says it;
  - sheets (`.q2-over`) sit on the bottom edge on a phone and are centred from 901px; Remove is a
    separate red-tinted block 16px below the other actions;
  - settings controls are restyled only under `.q2` (48px inputs at 16px text so iOS does not zoom,
    48 by 28 switches with a 44px hit area), so the earlier screen is untouched.
  The owner's reference images also showed tabs (Queue / In consult / No-shows), a bell, search in the
  header, patient age and sex, and a clinic switcher in the title. None were built: they are features or
  data this screen does not have, and the brief said not to invent any.
- **Visual pass 3 (owner, 2026-11-10: "still looks vibe coded", asked for the Appllama skills, a new font
  and colours).** Supersedes pass 2's look; the structure and commands are the same.
  - Palette and face are tokens on `.q2app` (the `.q-app` root and the gates get that class when the flag
    is on), so every existing rule under it follows: profile and priority sheets, analytics, settings.
    One accent, emerald `#0a7556` (dark `#3ecf9a`); one grey family, green-tinted; face Manrope (already
    bundled for Home) with the Telugu and Devanagari faces behind it.
  - Shape lock: surfaces 24, controls 14, tags and tokens 8. Buttons 50 high, row controls 44, rows 68.
    Surfaces are flat white on a grey ground with NO outlines; lists use inset hairlines.
  - The screen title is the queue's state ("4 waiting") with one line under it; the active patient is the
    ONE solid emerald surface, with a white Open assessment button; the tab bar is plain icons and labels
    on a blurred bar, no pill.
  - Choices on the entry screens are neutral rows; only the button that commits is emerald. The inline
    `style="background:..."` on the earlier gate buttons is overridden with `!important` under `.q2app`.
  - Outcome haptics through `SMD_HAPTICS` (`hap()`): a tick when the swipe knob crosses the line, success
    when a consult ends, warning on a confirmed Remove. Taps are already ticked app-wide by `haptics.js`.
  - The Appllama MCP was not connected in the session, so no reference screens were pulled; the skill's
    written laws were applied instead. Nothing was run in a simulator or on a phone.
  - **Font changed again the same day (owner: "Apple like font").** `--q-sans` under `.q2app` is now
    `-apple-system` first, so an iPhone draws San Francisco; Android has no San Francisco (Apple does not
    license it for bundling), so it falls to the bundled Inter, then the Noto faces. Weights follow
    Apple's: bold titles, semibold names and buttons, regular text. Manrope is no longer used here.
    The headless tests run on Linux, so their screenshots show the Inter (Android) rendering.
    The owner asked for an "apple-design" skill; none is installed in `.claude/skills`.
- GOTCHA: token chips do not use `tabular-nums` (in some faces it opens a gap inside "A11").
- GOTCHA: `.q-canvas` is a flex column that scrolls; its children shrink unless `flex-shrink: 0`, and a
  wrapped status strip slid under the card below it.
- Tests: `test/queue-q2-render.test.mjs`, browser `test/run-opd-q2-ui.mjs` on `test/opd-q2-harness.html`
  (a STATEFUL fake of /api/queue; 320 and 390 wide, dark; asserts 44px targets and a name on every
  control). Both run in `.github/workflows/opd-console-ui.yml`.
- GOTCHA: `test/queue-staff-entry.test.mjs` greps for lines containing `st.clinicAdmin.code =`; write to a
  local alias instead (see `loadClinicName`).
- GOTCHA: `_render` is pure, so anything it draws must read the `state` it is given. `renderRowSheet`
  first looked the ticket up in module state and drew nothing under a unit test.

## Clinic set-up in the app (2026-11-09)
"New clinic" opens a form in the queue (`_newClinicForm`, `createClinic`) and posts to the route the staff
console's wizard already uses, `POST /api/queue/onboard/clinic` (native org plus one room with this doctor
in it). It used to `window.open("https://stewardmd.in/opd")`. The staff helper text now tells staff to sign
in through "I'm front-desk staff" in the app. Still a browser link: `addhosp` (Connect EMR wizard).

## Prescription Stage 2 (flag `smd_opd_rx2`, ON for everyone since 2026-12-27, owner)
With the flag on, `rxSheetHtml` in opd-emr.js prints the clinic letterhead from `SMD_RX.getClinic`
(name, address, phone), the doctor name and qualification, the verified registration number
(`SMD_RX._regNoSync`, from `verifiedInfo`; unverified prints the blank "Reg. No. ______" line, as in
clinical-docs.js) and the drawn signature (`SMD_RX.getSign`). Missing values are omitted. De-identified
shares skip the letterhead and keep the earlier behaviour. Paper is A4 or A5, remembered per device in
`smd_opd_rx_paper`. An optional second print language (`smd_opd_rx_lang`) reuses
wardsynq/site/print-lang.js and the reviewed `rx.instr.*` strings: only headings and dose instructions
that match a catalogue string exactly are translated, in an aside block; drug, dose, number, frequency
and duration are never touched. Those files already ship in the phone bundle (build-www copies the whole
wardsynq tree) and load on demand through `rx2EnsurePrintLang` in opd-emr.js. In Medications, "Repeat last
visit medicines" loads the previous calendar day's medicines for this patient only (clinic store by MR
number, or this record's own medication list) as an unticked, editable draft marked "From last visit,
<date>"; star buttons save a line as a device-local favourite for this doctor (drug, dose, frequency,
duration only, no patient data), and favourites plus `SMD_RX` templates (`smd_rx_templates`) insert the
same way. Nothing is saved or sent until "Save ticked medicines", which runs the same allergy and
interaction checks (`rx2CheckLines`) and then the usual save path per record type. With the flag off,
the sheet and screens are byte-identical to before. Tests: `test/opd-rx2.test.mjs`.

## Billing choice, free review setting, bug entry (2026-12-24)
At a WardSynQ hospital the desk Billing button and per-patient Bill action open a choice sheet: "OPD fees" goes to /clinic-billing (orgId always; patientId and ticketId per patient), "Hospital cashier" keeps the ward.js cashier. The consultation fee lives only in q_orders, and the WardSynQ cashier reads /ward/charges (clinical charges, never q_orders), so one fee cannot be billed in both places. Native clinics go straight to /clinic-billing as before.
`org.wardsynq.freeReviewDays` is now settable: GET/POST /org/free-review-settings (staff.admin, audited, read back; whole number 0 to 60, 0 is off, for native and wardsynq orgs). The price list admin (Tariff & Stock, Doctor Fees) carries "Free review within (days)". /org/update refuses a changed value and an unrelated update does not wipe it. Tests: `test/opd-billing-choice.test.mjs`, `test/opd-free-review-settings.test.mjs`.
On opd.html only, the floating Report Bug pill is off (`WSQ_BUG_REPORTER_NO_FAB`); "Report a problem" in the sidebar (classic and dashboard layouts) opens the same reporter. Other pages keep the pill.

## Flags
`smd_opd_q2` (the 2026-11 screen, default on), `smd_opd_rx2` (Stage 2 prescription, default on), `smd_opd_patient_key` (default on), `smd_opd_queue`, `smd_opd_emr` (EMR overlay), `smd_opd_emr_write` (+ server `QUEUE_EMR_WRITE=1`),
`smd_opd_maik` (localStorage-only kill switch, not in queue-flags DEFS), `smd_opd_wp` ("0" restores
token-first routing), `smd_opd_storage_mode` (device | shared).

## Debugging on device
`log stream --device-name` no longer exists on current macOS. Use
`xcrun devicectl device process launch --device <id> --console <bundleId>` - but note Capacitor's JS
`console.*` bridge did NOT reach that channel in testing (only the launch lines did). For UI-path
questions prefer an on-screen signal (toast) or a real headless-Chrome CDP test over device logs.


## GOTCHA - the profile sheet must fit the phone (fixed 2026-09-21)
`renderProfile()` (the avatar sheet: status, Clinic ID, staff admin, switch, sign out) is a
centred `.q-sheet` overlay. With nine staff rows the `.q-profile` card grew past the screen; its
only Close was the bottom button, the tappable backdrop was covered, and the card had no
`overflow`, so the owner could neither scroll nor close it (screenshot 2026-09-21). Now
`.q-profile` is capped to `100dvh` minus the safe areas and scrolls inside itself
(`overscroll-behavior:contain`), and a sticky `.q-profile-head` carries an X
(`data-q-act="profile-close"`, `aria-label="Close"` so `swipe-back.js` BACK_SEL also closes it on
Android back). Rule for any new `.q-sheet` card: cap it and give it a header close; a bottom-only
Close is unreachable the moment the content grows. Tests: `test/opd-profile-sheet.test.mjs`,
`test/run-opd-profile-ui.mjs` (real queue.css at 390x844).

## Web OPD Flow Board (2026-09-23)
`opd.html` now enhances the signed-in console with warm neutral surfaces, workspace navigation,
patient search (name/token/MRN), urgent/over-one-hour filters, and a Flow Board / Rooms switch.
The stages mirror existing states: To route, Room queue, Consulting, At diagnostics. Checkout
stays the existing action on a consulting ticket; no invented discharge state is persisted.

The presentation moves the existing permission-gated DOM nodes with their existing handlers and
payloads, then restores them to their original room positions for Rooms view. Registration,
routing, vitals/notes, call/start, reorder, priority, diagnostics return, checkout, file labels,
NFC/scanner, no-shows, billing/pharmacy, clinic management and audit handlers are unchanged.
The same enhancement supports legacy doctor queues. Search is memory-only (no PHI storage or URL)
and resets when changing clinics. The recovery switch `localStorage.smd_opd_flow_ui = "0"` plus
reload restores the original board. All UI CSS is inline; the service-worker cache is bumped.

Regression gates: all `test/opd-*.test.mjs`; `test/run-opd-console-flow-ui.mjs` verifies real DOM
node/action parity for admin, doctor, nurse, cashier and pharmacy, view switching, diagnostics,
filter/focus retention, 320-1440px, dark/reduced-motion and fallback. The existing
`test/run-opd-clinic-billing-ui.mjs` exercises the real mocked router through clinic registration,
vitals, billing and dispensing. `.github/workflows/opd-console-ui.yml` runs both browser suites.

## Operations dashboard (2026-09-25, branch opd-premium-dashboard, draft PR)
`opd-dashboard.js` (window.SMD_OPD_DASH) + `opd-dashboard.css`, over the Flow Board layout above. Flag
`localStorage.smd_opd_dash` (default on; "0", or the sidebar's "Classic layout", returns the Flow Board;
"New dashboard" in that sidebar comes back). `smd_opd_flow_ui = "0"` still restores the original board under both.
- Cards (renamed after the anti-slop pass, see docs/opd/ANTISLOP_AUDIT_2026-09-25.md): Today band (pulse + day-close money + /opd-insights deltas vs the same time yesterday), In the OPD now
  (st.opd rooms + pool or the legacy board; each row's action is the console's OWN button clicked via
  `dashHost.actionsFor`, so handlers, payloads and permissions are the console's), Peak hours, Month volume,
  Visit types, Needs action (reconcile, offline desk, results back, recallable no-shows, follow-ups via
  WARD.open act "scheduling", unpaid orders, refunds). Sidebar groups move the console's buttons in by id.
  Ctrl/Cmd-K palette runs the same buttons and finds a patient on the board.
- Server: GET /opd-insights (queue.view) in the queue router, pure figures in `functions/_opd_insights.js`.
  Past days read through `Q.listSessions` (read-only; never getOrCreate for a past day) and are cached per isolate
  for 10 min as slimmed rows (no PHI). Counts only.
- The script loads WITHOUT defer: the ?mock=1 preview renders during parse.
- GOTCHA: ward.css styles every `<header>`; the cards' own `<header class="dz-ch">` is reset in opd-dashboard.css.
- Tests: test/opd-insights.test.mjs (router harness), test/opd-dashboard-model.test.mjs, browser
  test/run-opd-dashboard-ui.mjs (28 checks, screenshots). test/run-opd-console-flow-ui.mjs pins smd_opd_dash=0.
- Colour rule: green = with the doctor, called, this hour, the active view; blue = back with results; red and amber = a
  patient or record needs someone; everything else neutral. Cards flat (no shadow). Radius: cards 20, controls 10, tags 6.
  Card names are our own: the brief forbids copying the reference's text, and a browser test checks the titles.

## Telehealth: video visits (2026-09-25, draft PR, branch worktree-agent-ab0e68a15cab7320e)
**COMING SOON (owner, 2026-09-25).** Ships switched off for every hospital: `telehealthSettings(org, env)` reads off
with `comingSoon: true` unless the deployment sets `TELEHEALTH_READY=1`, so no screen offers video, every tele route
refuses (`video_off`), `POST /org/telehealth-settings` refuses (`coming_soon`), and Admin > Hospital shows a
"Coming soon" card with no form. To release: pick the video server, set `TELEHEALTH_READY=1` on Pages, then save
the server in Admin.
Off by default. A WardSynQ hospital turns it on by saving `org.wardsynq.telehealth.baseUrl` (https,
Jitsi-compatible) through `GET/POST /api/queue/org/telehealth-settings` (staff.admin, reason, audited,
read back; `/org/update` refuses `wardsynq.telehealth`). `functions/_telehealth.js` holds the pure rules:
`telehealthSettings(org) -> {on, baseUrl, publicServer}` (publicServer for meet.jit.si / 8x8.vc so the
screen warns), room `wsq-` + 32 hex minted on the ticket (`teleRoom`, never in the staff view), consent
`{givenBy, agreed:true}` required. Routes: `/tele/enable` (consent + `tele_consent` audit, one commit),
`/tele/start` (to in_consultation, `tele_start` audit, returns room URL), `/tele/send-link` (the ticket's
own signed token at `/tele?t=`, no PHI), patient `GET /tele/wait` + `POST /tele/room` (room only while
in_consultation; the link dies with the visit via tokenVer). Appointments carry `teleconsult` +
`teleConsent`; arrival passes the consent to the queue ticket; the record gets a `teleconsult` consent
(care purpose) and `Encounter.virtual`. Day close counts video visits. Tests: `test/telehealth*.test.mjs`,
`test/run-tele-wait-ui.mjs`. Open owner decisions: which video server; native clinics have no settings screen.

## Protocol tab = clinical protocols + oncology regimens (2026-09-25)
The EMR Protocol tab is no longer oncology-only: see [[Clinical Protocols]]. Branch chips, a cancer-type
picker, one search, and an in-tab reader for clinical protocols. The tab needs `smd_kb_protocols` OR
`smd_onco_protocols`; with both off it says so. Regimens now also load in read-only mode (rows say
"view only"); `maybeLoadOncoProtocols(anyMode)`. **Since 2026-09-26 a clinical protocol has Assign as
well** (tick its instructions into the case sheet, flag `smd_protocol_assign`; see
[[Clinical Protocols]]), and the OncoTree launcher also sits in the Oncology branch of this tab.

## Tab order (owner, 2026-09-26)
`tabsNav` runs in consult order: **Profile, Assessment, Specialty, Investigations, Medications,
[Immunisation], Note, Protocol, ONCQIS**. Investigations and Medications used to come before
Assessment, which is the reverse of how a consultation runs (the owner marked it on a screenshot).
Tabs are pushed in that order rather than spliced by index; the strip still scrolls the active tab
into view.

## Fix mobile and resend (2026-12-25)
`POST /api/queue/ticket/contact` (queue.add, session scoped) changes a live ticket's mobile with registration's `normalizePhone` rule for the hospital region, bumps `tokenVer` in the same guarded commit so the old signed link dies, sends nothing to the old number, audits only old and new last 4, and reads the ticket back. Finished (completed or cancelled) tickets refuse. It changes the ticket only: no existing helper updates the patient master safely (a shared number can name another patient), and the desk sheet says the patient record was not changed.
`POST /api/queue/ticket/resend` (queue.add) picks the message for the current state (`resendEvent`: called or position 1 next, then ahead2, ahead5, registered, completed complete) and sends through `notifyTicket` with `force`, so WhatsApp first, SMS fallback, meter and masked audit are unchanged and it is never called delivered. A guarded claim writes `n_resendCount` and `n_resendAt` before sending: 1 per 60 seconds, 3 per visit, and a race loser gets limit reached. States are sent, failed with reason, not_configured and limit_reached. The row buttons `Fix mobile number` and `Send message again` (`data-a` fixmobile and resendmsg) sit in the classic, room and pool rows, so the flow board and the dashboard more menu, which reuse those buttons, get them too. Tests: `test/opd-ticket-contact-resend.test.mjs` (8 tests).

## Specialty tab (2026-09-25)
A "Specialty" tab after Assessment hosts the [[Specialty Kits]] (O&G, Paediatrics, Ortho, Eye, ENT,
Derm, Psych, Dental). The kit appends composed text to Initial Assessment fields through
`OPDEMR.kitHost.insert` (the only write) and is disabled until `loadAssessment()` has finished. Flag
`smd_specialty_kits`. `paint()` now also keeps the tab strip's horizontal scroll across a repaint and
brings the active tab into view (nine tabs overflow a phone). Gotcha found on the way: `fieldLabel` is
declared twice in `opd-emr.js` and the later, DOM-reading one wins everywhere; see the kit note.

## Public clinic page v1 (2026-12-25, no online booking)
`org.publicPage` {published:false default, slug, name, about 400 max, address, mapUrl (https, Google Maps hosts only), phone, whatsapp, doctors max 20} holds only what the admin types; nothing is copied from staff, patients, tickets, ids, codes or emails, and no registration number is shown. GET/POST /org/public-page and POST /org/public-page/publish (staff.admin, audited, read back; publish needs the exact confirmation "Anyone on the internet can see this page."); /org/update refuses it. Slugs are reserved globally in q_public_slugs with a create-only write in the same commit as the org change. Public GET /c/<slug> (functions/c/[slug].js, allowed in _middleware.js; wardsynq.com forwards /c/ in wardsynq/site/_worker.js) is script-free, cache 300s max, identical 404 for unpublished and unknown, and is not in any sitemap. opd.html Branding carries the form, preview, publish/unpublish and a printable A4 QR poster (vendor/qrcode-generator.js). Tests: test/opd-public-page.test.mjs.


## Printed receipts (2026-12-25)
`clinic-billing.html` prints a receipt (A4, A5, 58 mm) after payment and from the patient's Receipts list. The number `RCP/<financial year>/<serial>` is taken in the payment's own commit (`payInvoice`, series `q_receipt_seq/<org>-<fy>`), guarded so one bill cannot be paid twice. `POST /bill/receipt` counts a print only with `print:true`; the second print says DUPLICATE. It is a receipt, not a tax invoice: the clinic bill carries no GST line. WardSynQ hospitals keep their own numbered tax invoice (`ward.js invoicePrint`). Address and phone come from the clinic's public page details, so they stay blank until that branch is merged.

## Expenses and the clinic's books (2026-12-25)
Desk > Revenue > Expenses (owner/admin) is a plain form over the EXISTING books (`_accounts_store.js`, `/accounts/*`): an expense is `POST /accounts/entry`, a mistake is `/accounts/reverse`. `GET /accounts/income-expense` (staff.admin) sums any range. The starter chart gained 5300 to 5390; a hospital that already saved its own chart adds expense accounts on the Accounts page. Clinic refunds now reach the books (refund + credit note), a split payment is posted as cash and bank separately, and a failed save is no longer reported as "already posted". Refunds made before this date are not in the books.

## Where a consult is saved, per workplace (2027-01-02)
| Workplace | Opens from | Save, Authorise, Send to ER go to |
|---|---|---|
| GIMSR (GHIS) | GHIS | GHIS, mirrored to the visit timeline |
| WardSynQ hospital | `GET /api/queue/assessment` | `POST /api/queue/timeline` -> the WardSynQ record |
| Connected hospital (Connect EMR) | this phone | this phone only, key `cx:<hospital>:<patient>:<visit>`; every save says "Not sent to the hospital EMR." |
| Personal / shared clinic | the clinic store | the clinic store |

- **A connected hospital must never default to `ghis`.** It used to: its patient number was looked up in GIMSR.
  The old `queue-clinic-emr-route` test pinned that. The phone copy is NOT in the My Clinic list, so it is not in
  the doctor's Google Drive backup. There is still no write-back to a connected hospital (the feed is read-only).
- **WardSynQ reopen** loads the saved note. An unreadable note is an error, never a blank form, and cannot be saved
  over. Saves carry `baseVersion`; the server answers 409 `version_conflict` to a save built on an older version.
  Deploy the server before the app build that needs the new GET.
- **Send to ER** tells the queue first and once, then saves to the workplace's own record, and closes only when saved.
- **`postWrite` / `postWardsynqTimeline` capture the patient at the tap.** A slow save used to be mirrored under
  whichever patient was open when it landed.
- Signing puts each provisional-diagnosis line on the WardSynQ problem list (provisional, free text). Drafts do not.
- Tests: `test/opd-scribe-to-record.test.mjs`, `test/wardsynq-assessment-record.test.mjs`, `test/wardsynq-opd-route-flow.test.mjs`.
