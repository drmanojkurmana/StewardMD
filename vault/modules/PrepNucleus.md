# PrepNucleus

Exam question bank for NEET-PG / INI-CET, NEET-SS, USMLE and FMGE (FMGE = the MBBS bank as is). About 1,750 modules across 19 MBBS subjects and 14
SS Medicine groups, laid out as exam tabs, a subject grid, sections with numbered modules, practice with
explanations, timed tests with a question grid, bookmarks, a custom module, subject search and offline downloads.
FSRS-6 spaced review through `specialty-core.js`. Students can also turn their own PDF or notes into a deck
(Layer C). Plan: [[plans/PrepNucleus]] (revision 8) and [[plans/PrepNucleus-LayerC]]. Competitor audit and 10x plan:
[[plans/prep-competitor-audit-2026-12-12]].

- **Entry points:** Home tile `prep` (flag-gated) · `PREP.open()` · `PREP.open({ subject })`
- **Flag + default:** `smd_prep`, default **ON** (owner 2026-10-06; `prep-loader.js` `enabled`). `"0"` or `?prep=0`
  turns it off; `?prep=1` on. The same rule lives in `prep-loader.js` (`enabled`) and `home.js` (`eligible`).
- **Arena flag:** `smd_prep_arena`, default **ON** (needs `smd_prep` too; joining still needs consent,
  `smd_prep_arena_in`). `?arena=1` shows the Compete section; `"0"` or `?arena=0` hides it. Rule in `prep-arena.js` (`enabled`).
- **Study Studio flag:** `smd_study`, default **OFF** (needs `smd_prep`), `?study=1`; PDF library, viewer and pen. See [[Study Studio]].
- **Status (2026-10-06):** bank v1 (147,310 questions, Gemini-mapped, key-screened: about 16.6k disputed keys flagged)
  uploaded to R2 `stewardmd-offline/prep-bank/`; Phase 0 passed (98% seeded-key catch, temperatures set; billing
  reconciliation pending); Layer B pilot run; full fill and phone tests pending. Doctor grading deferred by the owner
  (D7): automatic checks are the gate.

## Files
- Boot: `prep-loader.js` (the only file at boot; loads `prep.css`, `specialty-core.js`, `specialty-bank.js`,
  `prep.js` on first open at one `?v=` token; skips engine files already on the page).
- App: `prep.js` (screens, store, IndexedDB cache, runner; pure helpers under node), `prep.css` (`.pn-*`, `body.dark`).
- Plan: `prep-plan.js` + `prep-plan.css` (`window.PREP_PLAN`, loaded after `prep-pyq.js`; onboarding, readiness, Today's
  plan; `prep.js` forwards `data-act` `p-*`, asks `back()` first). See "Plan, readiness, onboarding, FMGE".
- Arena client and My stats: `prep-arena.js` (`window.PREP_ARENA`, loaded after `prep.js`, draws through `PREP._host`;
  `prep.js` forwards every `data-act` starting `a-` to it and asks `PREP_ARENA.back()` first on back). See "Arena client".
- Layer C client: `prep-create.js` and friends draw through `PREP._host`; `prep.js` forwards every `data-act`
  starting `c-` to `window.PREP_C.act`. See [[plans/PrepNucleus-LayerC]].
- Data shipped: `prep/taxonomy.json` (tree, no scope text) and `prep/bank/v1/<subject>/index.json` (counts), copied
  by `scripts/build-www.sh`. Module files and `search.json` (about 180 MB) live in R2 bucket `stewardmd-offline`
  under `prep-bank/`, served by `functions/api/prep/bank/[[path]].js` (whitelisted paths, immutable cache), and
  cached in IndexedDB `prep-bank` after first open.
- Server: `functions/api/prep/bank/[[path]].js`, `functions/api/prep/flag.js` (reports, auto-hide, owner list and
  restore), `functions/api/ai/_prep-generate.js` + `functions/_prep-core.js` (Layer C ops and shared gates).
- Adapt and exam (in `prep.js`): Today card (due reviews, daily goal; replaced on home by Today's plan from `prep-plan.js`,
  "Weak areas" is now a Practise row),
  adaptive difficulty for new questions (`targetDifficulty`), My mistakes with tags (`mt`), mock exams per
  pattern (`MOCKS`: NEET-PG +4/-1, INI-CET +1/-1/3, NEET-SS +4/-1, USMLE block, FMGE +1/0 in parts of 150) with per-subject analysis.
- Offline teacher: `prep-teacher.js` ("Why is B wrong? Ask MaiK offline", native with a downloaded pack only;
  answers checked for numbers and drug names against the grounding, else the stored explanation).
- Edge: `start_mcq` in `edge-router.js` opens `PREP.open({ query, n, mode })` ([[StewardMD Edge]]). MaiK closes its sheet
  first (it sits above PrepNucleus), and "create 10 MCQs" with no topic uses the chat's topic. `findModule` (2026-12-19) reads
  US and UK spelling alike, knows short forms (`FM_SHORT`), needs the rarest word to match, and opens a whole subject by name.
  Test: `test/run-maik-mcq-prep-ui.mjs`.
- Review Desk: "PrepNucleus reports" tab (owners and signers see the tab; the list is owner-only).
- Build tools (dev only, `tools/` is 404 on the web): `prep-embed.py` (local bge-small classifier, $0),
  `prep-build-bank.mjs` (Layer A from MedMCQA, $0; `--upload`; writes `vault/plans/prep-bank-<date>.md`),
  `prep-upload-bank.mjs` (wrangler R2 upload), and owner-run Vertex tools that cost money:
  `prep-measure.mjs` (Phase 0), `prep-screen-keys.mjs` (blind-solve key screen, about $3.4 at 7 items a request),
  `prep-fill.mjs` (Layer B four Batch stages, `--merge` to `v2`, estimate about $19 for the whole fill), all on
  `prep-vertex.mjs`. Every `--dry-run` makes no call. Batch format checked against a real job 2026-10-06: Batch for
  `gemini-3.1-flash-lite` runs only in location `global` (us-central1 refuses it, MODEL_NOT_SUPPORTED_FOR_BATCH), now
  the default; `key` is echoed on each output line; user (non-ADC) gcloud logins need the `x-goog-user-project` header.
- Layer B source packs: `tools/prep-packs.mjs` ($0, no model call) builds a pack for every shortfall module without
  a hand-made one. Repo KB first (`kb/clinical-protocols`, `kb/diseases` + `kb/treatments`, `kb/reference`,
  `kb/protocols`, `kb/onco/staging`, flattened without ids, sources, references, review, provenance or source names;
  BM25 match, threshold 0.30), then up to 3 StatPearls chapters for modules short of their word target (E-utilities
  esearch/esummary for the chapter ids, text from one streamed pass over the NCBI Literature Archive bundle, because
  the Bookshelf pages answer bots with a reCAPTCHA and efetch has no book text). Cap 6,000 words a pack.
  **Two pack roots:** KB-only packs in `prep/fill/packs/<module>/` (committed); any pack with StatPearls text in
  `~/prep-data/packs-statpearls/<module>/` (outside the repo: the repo is public, StatPearls is CC BY-NC-ND; copy in
  `gs://project-6074a703-e86c-40a5-848-prep-batch/packs-statpearls`). `prep-fill.mjs` reads both: `--packs-extra
  <dir>` or env `PREP_PACKS_EXTRA` (the `--packs` root wins on a tie). Raw StatPearls cache:
  `~/prep-data/statpearls-cache/`. Generated packs carry `"gen": "prep-packs"` in `pack.json`; a pack without it is
  hand-made and never overwritten. Coverage report: `vault/plans/prep-packs-<date>.md`. Run 2026-10-06: 194 KB-only
  packs, 697 with StatPearls, 7 modules uncovered; fill dry run over the 891 covered modules $28.57 (not run).
  Test: `test/prep-packs.test.mjs`.
- Taxonomy source: `prep/taxonomy/*.json` (one per subject; `validateSubject` in the builder).
- Share IDs: `prep-ids.js` + `prep-ids.css` (optional), `tools/prep-ids.mjs` (fetch, build, verify, publish the
  `v1/ids/` index). See "Share IDs".

## First open v2: the owner's mobile prototype, in PrepNucleus colours (2026-12-05, `prep-ob2.js`, loader `prep236`)
Owner: the "prepnucleus-onboarding-mobile" prototype "100% similar", PrepNucleus logo, the first question "as per speciality
and grade they chose", "not oncology question for all", PrepNucleus theme colours "rather than green", for everyone who opens
PrepNucleus for the first time (not the app's intro storyboard).
- **Flow** (`window.PREP_OB2`), the prototype screen for screen, header back + track + "n / 9" + Skip:
  1 hook (PrepNucleus logo + "NEET PG · NEET SS · USMLE · PLAB · MRCP", mascot `prep/art/ob-mascot-336.webp`, quote) and
  who are you; 2 specialty (13 chips, Still exploring before PG); 3 group (PG: NEET SS, INI-SS, Both, DrNB/FNB, staying
  updated; UG: NEET PG, INI-CET, Both, International) + SS target chips (required on an SS group); 4 pains; 5 minutes
  5/10/20 (10 "Most popular"); 6 why PrepNucleus (owner addition: `WHY`, 13 rows, each a shipped module: Nucleus360,
  IQoach, Focus timer that locks apps, Boss battles, We remind you (nudges), ReWise, PYQs, spaced cards, lessons read aloud,
  Ask MaiK, PrepReels, Arena, Spot diagnosis; add a row only for a feature that exists); 7 plan (18% bar); 8 a real bank
  question; 9 habit time; 10 finish (Start Day 1, confetti, Restart). Skip moves on with the field empty (no group: NEET-SS for PG, NEET-PG otherwise).
- **Copy** is the prototype's, with its em-dashes as ":" or "·" (house rule). The quote is the prototype's sample.
- **Colours** (`prep-ob2.css`): the prototype layout on prep.css tokens: `--pn-pri` accents, `--pn-fill` amber buttons,
  prussian plan card with an amber bar; follows light/dark. Avatars and confetti in prussian/amber.
- **Saved** on 7 -> 8 (before the question) and again at Start Day 1 through `PREP_PLAN.applyPlan` (exam, NEET-SS group
  from the target, INI-SS subject, minutes, reminder) plus `pl.ob2, stream, spec, grp, target, pain`. prep-plan keeps
  5/10/20 (`OB_MINUTES`); Settings lists the current one beside its own scale.
- **The question** (`questionSubjects`): MBBS-level groups use the specialty's MBBS subject (Still exploring: Medicine);
  SS groups the target's subject (`TARGET_ID`; GI Surgery and Fetal Medicine have none), else the degree's general SS
  subject, else the group's. The oncology plan line only for an oncology target. Offline: "needs a connection".
- **Shown when** `PREP_OB2.needs(store)`: no `pl.ob2` and nothing answered. **Flag** `smd_prep_ob2`, default ON; `"0"` or
  `?prepob2=0` = the old four-step onboarding (tested by `test/run-prep-plan-ui.mjs`).
- **Gotcha:** `paint()` patches the same screen in place and matches untagged nodes by tag name, so the loading screen
  turning into the question dropped the options. The question's blocks carry `data-key` (`o2-qopts`, `o2-explain`,
  `o2-streak`, `o2-cta`).
- **Tests:** `test/prep-ob2.test.mjs`, `test/run-prep-ob2-ui.mjs` (PG Medicine -> NEET SS -> Cardiology through finish;
  MBBS Paediatrics with Skip and no file; flag off), light and dark. Not seen on a phone yet.

## Progress belongs to the account, not the phone (2026-12-04, `prep-acct.js`, loader `prep235`)
Owner: three accounts on one phone showed the same score (60/100); "link all the progress to the concerned id only,
wherever they sign in they should show that progress". Cause: one device-wide store `smd_prep_v1`, no owner, and sync
was opt-in.
- **Scope:** `prep-acct.js` (first in the loader list, runs before prep.js reads the store). `smd_prep_v1` always holds the
  ACTIVE account's store; the outgoing one is stashed under `smd_prep_v1:<uid>`; owner in `smd_prep_owner`. The key is the
  Firebase uid, one-to-one with the StewardMD ID (`steward-id.js` mints it per uid). Sign-out stashes and clears.
  Auth callback is authoritative (null = sign-out); at load only a resolved user is acted on.
- **One-time claim:** the pre-existing unowned store goes to the first account that signs in (`smd_prep_claimed`); a copy
  stays in `smd_prep_v1:legacy`. Later accounts start empty and get their progress from the server.
- **Sync on by default** for a signed-in account (`PREP_SYNC.auto()`), unless the user switched it off for that uid on this
  phone (`smd_prep_sync_v1.optout`). The D1 `prep_sync` table exists on production (checked 2026-12-05).
- **Flag:** `smd_prep_acct`, default ON, `"0"` = old behaviour (also stops auto sync). Reset: delete `smd_prep_owner`.
- **Not scoped:** IndexedDB decks (already per uid via /api/prep/decks), device prefs (buddy, flags), Focus/Play data inside
  the store are scoped because they live in it. `onboard-v2.js` still writes the active store before PrepNucleus opens.
- **Tests:** `test/prep-acct.test.mjs`, `test/prep-sync-route.test.mjs` (auto sync, second phone, other account, opt-out),
  `test/run-prep-acct-ui.mjs`. Not seen on a phone yet.

## Study buddy looks, energy, redeem cheer, daily nudge (2026-11-28, `?v=prep210`)
Owner (for a friend): "more active and motile, engaging; encouraging when right or when old ones which were wrong are
now right; 5 more variants, very active, funny; small settings; remind once a day until used, then never".
- **Looks** (`prep-mascot.js LOOKS`, `PREP_MASCOT.looks/lookOf/thumb`): Nucleo (nucleus, cap), Pulse (heart, ENT head
  mirror), Neura (brain, specs pushed up, idea spark), Capsy (capsule, propeller beanie that spins), Mito (mitochondrion,
  sweatband with a bolt), Ruby (red cell, O2 balloon, bow). One rig: only `.pnm-body` and `.pnm-cap` change, so every
  face, pose, tension flush and cue works for all. Colours per look in CSS `[data-look]` (before `.t1/.t2`, which win).
  **Gotcha:** inside `mount()` the eye function is `look()`; the look id is `lookId` (shadowing it broke idle and taps).
- **Energy** `smd_prep_energy` 0 calm / 1 lively (default) / 2 hyper: idle gap 4.2-7.4 s / 1.8-3.8 s / 1.1-2.4 s, roam
  48 / 64 / 120 px, tricks (flip, twirl, zoomies, wiggle) 0 / 10% / 34% of idle acts.
- **Redeem:** `prep.js answer()` keeps `r.wasWrong[i]` = the My-mistakes timestamp before `record()` drops it;
  `decide(..., { was })` -> kind `redeem` (always speaks, with the miss date "12 Nov"; every 3rd says the count); the end
  line adds "N old mistakes fixed this set". Mascot cue `redeem` = backflip + stars + check. Signature lines per look
  (`L.sig`) on some 5+ streaks.
- **Settings:** "Study buddy" section in the plan settings sheet (`PREP_BUDDY.settingsHtml`, acts `p-pal` / `p-en` /
  `p-buddy` via `PREP_PLAN.act` -> `settingsAct`): On/Off, 6 looks, energy. The Study buddy sheet (Menu) has the
  same switch as its first row, **Off** (owner 2026-11-29); picking any buddy there turns it back on (`smd_prep_buddy`). Applied at once (localStorage, this phone).
- **Nudge:** practice only, before the first answer, at most once a day (`smd_prep_pal_day`) until any change in the bubble
  or Settings sets `smd_prep_pal_used=1` (`nudgeDue`), then never. The bubble is the picker itself; "Not now" closes it.
- **Tests:** `test/prep-buddy.test.mjs` (redeem, count, nudgeDue, no dash), `test/run-prep-buddy-ui.mjs` (redeem date,
  nudge picker swaps to Mito, Hyper, never again once used, Settings picks Capsy). Not seen on a phone yet.

## Done ticks and Mark in Learning Mode (2026-11-28, `?v=prep203`)
Owner: "anything once read must have a tick"; old PYQ sets and daily sets show done once all MCQs are done, redo allowed;
Mark for review in tests and practice.
- **Store `dn`** (`{ key: ms }`, synced as a last-writer-wins map in `prep-sync.js` MAPS). `HOST.run(items, mode, title,
  { doneKey, onDone })`; `finish()` stamps `s.dn[doneKey]` when `doneRun(r)` (pure): a test once submitted, practice only
  when every question (bar `_gone`) was answered or timed out. A redo stamps it again.
- **Keys:** `y:<paper>` (PYQ paper, timed or practice), `y:<paper>/<subject>` (setup sheet, only when every question of
  the subject was chosen), `ym:<module>` (module PYQs), `ys:<paper>` (NEET-SS oncology papers). 30-day plan days use
  `onDone` to set `store.ys.done[n]` (the manual "Mark day done" stays).
- **Drawn:** `HOST.doneTick(on)` (`.pn-donetk`, green filled check before the chevron) and `HOST.row(..., done)`; lesson
  rows (`prep-lessons.js rowHtml`, "Read · read again or take the questions"), Learn subject rows (all read), Find lesson
  rows, PYQ papers list and subject rows, paper panel line `.pn-donel` "Done on <d Mon>. You can redo it any time.", the
  module PYQ chip, NEET-SS papers and plan days. Daily 10 ("Done today") and fixed papers already had theirs.
- **Mark in Learning Mode:** a Mark button beside Next once the answer shows (not in Arena runs); marks from practice go to
  My notebook too (`prep-tools.js finished` no longer exam-only); notebook tab and setup filter renamed "Marked for review".
  Result review gains a "Marked" filter when any question was marked.
- **Tests:** `test/prep-done.test.mjs`; `test/run-prep-pyq-ui.mjs` (Mark beside Next, Marked filter, Done on line, list
  tick). The pyq/tools/lessons UI runners had 5/3/41 failures before this change in this container (same list after).

## Focus (2026-11-28, `prep-focus.js`, loader `prep203`, branch `feat/prep-focus`)
Owner: Regain-like focus timer with app blocking. Flag `smd_prep_focus` default ON since 2026-11-28 (loader `prep204`; `"0"` off). Own amber tile in the Practise grid (prep205; full-width bar when alone on its row). Replaces the Play Focus room row when
on. Timer / Pomodoro / Stopwatch, goal ring, answers during a session counted and tagged by subject, Leave early? sheet,
summary, timeline, week, recent. App blocking through the native `SmdFocus` plugin (iOS built in a Mac session; JS fails
open without it). Strict mode is a Pro extra once `smd_prep_pro_enforce` is on. Brief and plugin contract:
[[plans/PrepNucleus-Focus]]. Tests: `test/prep-focus.test.mjs`, `test/run-prep-focus-ui.mjs`. Not seen on a phone yet.
iOS native (2026-11-28, branch `feat/prep-focus-ios`): `ios/App/App/SmdFocusPlugin.swift` (+ `SmdFocusShared.swift`) and
extensions `ios/App/FocusMonitor`, `FocusShield`, `FocusShieldAction` (bundle IDs `in.stewardmd.app.Focus*`). Extensions
build signed for device with the app (all checks in the plan); the on-phone acceptance is still open.

## Startup clip (2026-11-26, `prep-startup.js?v=pnstart3`, loader `prep199`)
Owner supplied two silent intro clips (cosmos to cell to logo on cream). `prep/startup/prep-startup-v.mp4` (1512x2688,
7.8 s) plays in portrait, `-h.mp4` (2688x1512, 6.35 s) in landscape; HEVC (`hvc1`) CRF 22, 60 fps, no audio, VMAF about 96
against the originals (native resolution: the sources are not 4K, an upscale adds bytes and no detail).
- Full screen `object-fit: cover`; the logo sits in the middle third so tall phones and 4:3 iPads only lose starfield.
  No glow, blur or feather layers. The last frame (logo) holds until PrepNucleus is ready, then fades (0.5 s).
- `prep-loader.js` opens PrepNucleus under the clip (`PREP.opened()` = the taxonomy load and first screen), so the home
  is painted before the fade. Orientation change swaps clip at the same fraction. Reduced motion: end still for 0.95 s.
- A WebView that cannot decode HEVC fires `error`: the clip closes at once and the app opens normally.
- Test: `test/prep-startup.test.mjs`, `test/run-prep-startup-ui.mjs` (7 iPhone/iPad sizes, `SHOTS=<dir>`).

## Search type bar (2026-11-24, `?v=prep197`)
Owner screenshot of a QBank search with All / QBank / Videos / Tests / Pearls tabs: "need this type of division filter".
- `renderFind` (Home's search) has a `.pn-seg.pn-fkind` bar under the box: All, Questions, Lessons, Modules (`fnd.kind`,
  reset to All on each open). `setFindKind` patches the bar in place (thumb slides, box keeps text and focus) and reruns
  `runFind`, which skips the sections not chosen; a single type lifts its cap (lessons 15 -> 60, modules 8 -> 60).
- No Pearls tab: the lessons index has no pearl flag (`PREP_PEARL.isPearl` needs the full lesson), and every lesson has
  a PN- ID, so pearls live under Lessons.
- CSS `.pn-fkind` drops the side inset of `.pn-seg` (it sits inside `.pn-body`). Test: `test/run-prep-subject-ui.mjs`.

## MaiK buddy (2026-11-20, `prep-buddy.js`, `?v=prep189`)
Owner: "mascot to celebrate user if gets correct mcq or three in a row correct, motivate user, feel sad if wrong mcqs,
more wrongs asking to prepare topic again"; tap = "mini quick-ask bubble".
- **What:** the MaiK companion (`maik-companion.js`, style from `smd_maik_doc_style`, "classic" maps to attending) stands
  bottom-right in a **practice** set only (`mode === "study"`; never in a timed test or mock, it would give answers away).
  Reacts per answer through the new `cue("quiz", { kind, n })`: right (thumbs, speaks about 1 in 3), streak 3/5/10/every
  10 (hop + hearts; the existing confetti still fires), back (right after 2+ misses), wrong (shrug + frown, mood forced to
  -0.3), slump (3 wrong in a row or 3 wrong in one module this set, once per module: "Revise topic" / "Keep going"),
  end of set (5+ answered; perfect = bow, quiet under "You are the boss"). One late-hours line (23:00-04:00) per open.
- **Words** live in `prep-buddy.js` (`L`), drawn in its own bubble on `document.body` (z 887; `#smdPrep` is 885), not
  the companion's `say()`, so it can carry buttons. The companion is body language only.
- **Revise topic** calls `HOST.buddyRevise` -> `openModule` (back returns to the set). Only when `buddyCanRevise`: the
  subject index must be loaded, because `renderModule` paints nothing for an unknown topic (a blank pushed screen).
  Otherwise the line says "worth revising after this set" with no button.
- **Tap him:** quick-ask bubble (2-3 chips + a 16 px box) -> `HOST.buddyAsk` -> `PREP_ASK.open({ kind: "mcq", prefill })`;
  the Ask sheet does the asking (device/online/tokens). No answer is generated inside the bubble.
- **Placement:** stands on the sticky Next bar when it is on the bottom edge (`--pnb-lift`, `place()` on paint, scroll,
  resize), else the bottom edge. Hidden while `#pnAsk` or `.pn-zoom` is open (CSS `:has`).
- **Flags:** `smd_prep_buddy` default ON, "0" off. Swipe left hides him, kept in `smd_prep_buddy_off` (new companion
  `opts.hideKey`, so it does not hide the MaiK sheet's buddy). Companion also got `opts.onTap`.
- **Hooks in prep.js:** `paint()` end -> `PREP_BUDDY.sync(top === renderRun ? st.run : null, HOST)`; `answer()` ->
  `answered(r)`; `finish()` -> `finished(r)`; `close()` -> `leave()`.
- **Tests:** `test/prep-buddy.test.mjs` (decide/doneLine), `test/run-prep-buddy-ui.mjs` (headless, SHOTS=<dir>).
  Not seen on a phone yet.

- **After the set (2026-11-20, `?v=prep195`, owner screenshot: the question chips showed on "Set finished"):** a tap on
  the result screen opens a what-next bubble from `HOST.buddyEnd(r)` (practise the missed, ask MaiK what I keep missing
  via `PREP_ASK.open({kind:"card"})` with the missed stems, revise the topic most misses came from, show my mistakes /
  practise all again); `buddyEndDo` clicks the result screen's own buttons where one exists. The result body now keeps
  room for him (`> .pn-body` padding, not only `.pn-run`). After a low score a fist pump ("pep"), then a beckon wave.
  Livelier: idle every 2-4.4 s, he wanders up to 64 px along the bottom edge and back (`walkTo`, `--pnm-x`), bounces,
  tilts; `hold(true)` keeps him still while a bubble's tail points at him.
- **Lively + clock tension (2026-11-20, `?v=prep191`, owner: "very lively ... get tensed turn red when time is almost
  up"):** Nucleo has an idle life (`idle()` every 3-6 s: glance, read the question, peek, stretch, sway, tassel flick,
  hop, wave, a dance when mood is high), eyes follow taps and scrolling (`.pnm-look`), drowsy at 45 s and asleep at 60 s
  without input (z's; a tap startles him awake). Clock: `prep-buddy.js` reads `HOST.buddyClock(r)` twice a second
  (per-question clock via `qcLeft`, whole-test via `r.limit`; sections not covered) and `tension()` maps it to 0/1/2:
  per question tense at 30% (5-15 s), panic at 12% (3-5 s); whole test tense in the last 10% (30 s-5 min), panic in the
  last 3% (10 s-1 min). Tense = flushed body (`--pnm-*` registered with `@property` so the colour fades), sweat, gritted
  teeth, tremble, glances at the clock; panic = red, steam, scream, flailing arms; 0 left = mind blown (cap shoots off),
  then sad; back to calm = relief (brow wipe). **He now also appears in timed tests**, clock only: no answer reactions
  (they would leak answers) and no quick ask (no help in a test). Untimed tests: still no buddy. The per-question clock
  ignores jumps over `QC_GAP` (3 s), so the UI test steps `SMD_PREP_NOW` in 2.5 s steps.
- **Bubble look (2026-11-20, owner: "premium non ai slop"):** the bubble copies PrepNucleus tokens from `#smdPrep`
  (`tokens()`, re-read when body's class changes) so it is the screen's own card in light and dark; slump = one tonal
  primary (`--pn-pri-soft` / `--pn-pri-ink`) + a text "Keep going"; topic named alone and bold (`buddyTopic` drops the
  "Subject · " prefix); tail aimed at the mascot from layout sizes (`aim()`; rects are scaled mid-entrance); quick ask =
  title, one hairline list with chevrons, one field with an inline send (disabled until typed). Entrance 280 ms
  `--pn-ease` from the tail, 140 ms exit. Impeccable detector clean.
- **Nucleo, PrepNucleus's own mascot (2026-11-20, `prep-mascot.js`, `?v=prep190`; 5 more looks 2026-11-28, see above, owner: "create new mascot to suit
  prepnucleus"):** default character of the buddy. A cell nucleus in hematoxylin blue-violet (membrane with pores,
  nucleolus, chromatin curl) in a graduation cap with a PrepNucleus-amber tassel. One inline SVG; faces (`data-face`:
  normal, proud, happy, sad, cry, think, wow) and arm poses (`data-pose`: rest, thumbs, cheer, wave, droop, hug) are CSS
  states, motion is CSS keyframes (bob, jump, nod, sink, squish, cap toss on 80%+ and perfect). No rAF loop. Reduced
  motion: faces only. `window.PREP_MASCOT.mount(host, opts)` has the companion's shape (`cue("quiz")`, `state()`,
  `destroy()`), so `prep-buddy.js` drives either. `smd_prep_mascot = "maik"` brings back the MaiK companion.
  Face sheet: `SHOTS=<dir> node test/run-prep-buddy-ui.mjs` writes `nucleo-faces.png` / `-dark.png`.
- **Downloadable buddies: Gojo (2026-11-29, `prep-mascot-pack.js`, loader `prep200`, owner: "best quality possible
  compression, no compromise in quality of character", "downloadable on click selection (will stay in R2)"):**
  Menu > You > **Study buddy** opens a sheet: Nucleo (built in) or Gojo (Download 8.2 MB). Tapping Gojo downloads his
  whole pack into Cache Storage `smd-mascot-v1` with progress, then selects him; Remove download deletes it and goes back
  to Nucleo. Ready mark: `smd_mascot_gojo` (version-checked); choice: `smd_prep_mascot = "gojo"`. `prep-buddy.js`
  `charOf()` mounts him only when picked AND on the phone, else Nucleo (box `#pnBuddy.pnb-pack` 72x112, body
  `pnb-packed`). He is drawn on a canvas at device pixel ratio from one WebP atlas per action, each frame placed on the
  same shoe spot at the same shoe width (manifest `feet`); at most 5 atlases decoded besides idle (LRU).
  **Motion (2026-11-29, owner: "transitioning is so fake, looks sluggish", rated 4/10):** the player blends each frame
  into the next at display rate (canvas `lighter` = true premultiplied mix), eases a new action in over 150 ms, one-shots
  run at 0.8x the sheet time with the peak held only 1.25x (was 1.8x), a squash-and-stretch pop from the shoes on each
  beat, right/wrong decoded ahead, an action waits for its atlas. No repack. The real fix is a per-action VIDEO source
  (coherent 24 fps): prompts at `~/Desktop/Mascot-Video-Prompts.md`. Review motion with `FILM=<dir>` on
  `test/run-prep-mascot-pack-ui.mjs` (canvas every 33 ms).
  **Preview (2026-12-01, owner: "preview at study buddy to see and select each model in settings"):** every character
  row in the Study buddy sheet has Preview: his idle, a right answer and his power move (`preview.webp` in the pack's
  version folder, `tools/mascot/preview.py`, 0.4 to 1 MB, fetched only when opened; reduced motion: `thumb.webp`), with
  the size and the same Download and use / Use button. Settings > Study buddy has a Character row that opens the same
  sheet (`p-char`). Android back leaves the preview first. A new pack needs `preview.py` then
  `upload.mjs <dir> --only preview.webp` (or a full upload: it includes preview.webp when present).
  **Sideways screens and Gojo's film (2026-12-01):** a fixed film can have versions of different shapes; `pickFilm(films,
  n, wide)` gives a sideways screen (an iPad in landscape, `innerWidth > innerHeight`) the landscape one. Zenitsu v7
  adds `fiveL` (landscape 5-streak, with sound). Gojo v4 has one film (Hollow Purple, landscape), so it plays at every
  5 in a row (owner: "every 5, any streak, same video").
  **The 5-streak film (2026-12-01, owner: "only for first 5 correct, or five correct after breaking streak; with sound
  and high vibration"):** a manifest film with `at: 5` plays at exactly 5 in a row, every time (a broken streak counts
  from 0 again); the other films take turns at 10, 15, 20... (`pickFilm`). `sound: true` plays its own AAC track
  (`cinema.py --audio`; Capacitor sets no user-gesture rule for media on iOS or Android; refused -> silent replay), and
  its hits are three heavy pulses (`thud`). Zenitsu v6. Never with another celebration (`otherCele`); a 100% set gets
  the card, the boss clip only after a boss fight.
  **Films are stacked H.264 (2026-12-01):** the VP9/HEVC-with-alpha films drew an opaque white wall with blocky edges
  over the question on the owner's iPad (HEVC alpha in WKWebView). Now each film is ONE plain H.264 MP4 twice the
  height, premultiplied colour on top and alpha as grey below (`tools/mascot/cinema.py`), recombined by WebGL in
  `stackGL` (hidden `<video>` -> texture -> canvas). Same file on every phone, 5.8 to 8.9 MB each (was 11 to 33 MB),
  SSIM 0.986 to 0.990. Checked in real WebKit with `node test/webkit-stack-check.mjs <film> [w=1280&h=720]` (opens
  Safari, reads the pixels back: corners alpha 0, no white). Older installs' alpha films never play on Apple; no WebGL:
  confetti. Zenitsu v5.
  **Celebrations, every MCQ screen (2026-12-01, owner: "with all 5 achievements, in every module", "for every 5 one
  video, for every 10 one video", "haptics when he arrives"):** `PREP_MASCOT_PACK.celebrate(n)` is the one entry point,
  called at 5, 10, 15... in a row by practice sets (`prep.js` streakCele, study mode only: a test never shows
  correctness), lessons (`prep-lessons.js` score) and PrepReels (`prep-medigram.js`, `S.run`); the buddy's own power cue
  goes through it too and a second call while one plays is a no-op (one streak, one film). Plays only the SELECTED
  buddy's films, only when the buddy is on, never with reduced motion, only from the phone's copy (never fetched
  mid-set); false = the caller's confetti. Manifest `cinemas: [{tier 5|10, ms, beats, webm, mp4}]`; `pickFilm`: every 5
  the next film in manifest order, round and round (owner: "all four alternately"; tiers are ignored). A haptic on arrival, then on `beats` read off the
  video's own play position. Installing a new version reuses same-named cached files and deletes the old version's.
  Zenitsu v4: dash (tier 5) + three dragons (tier 10).
  **Celebrations (2026-11-29, owner: "power move when 5 are correct", "remove green screen, play on the MCQ screen"):**
  5 in a row (every streak milestone from 5) and a perfect set play the power move. A pack with `manifest.cinema`
  (Zenitsu v3, `tools/mascot/cinema.py`) plays it as a full-screen transparent video over the question (`.pmp-cine`,
  HEVC+alpha on iOS, VP9+alpha elsewhere; only that one is downloaded), haptics on `cinema.beats`, tap skips, cues
  ignored while it plays, reduced motion or a failed play falls back to the power atlas.
  Cue map (`cueAction`): right/back/pep > right, streak, wrong, slump, perfect > power (Hollow Purple, never cut
  short), done by % (80+ streak, 50+ right, else wrong), timeout > timeup, newq, beckon/calm/tap > hello; tense 1/2 =
  tense/panic loops (answers do not interrupt them); 60 s untouched = sleep (doze frames, then the z loop; a touch
  anywhere plays the wake frames). Reduced motion: his first idle frame, still.
  Pack: R2 `stewardmd-public-media` key `mascots/<id>/2/` = `https://media.stewardmd.in/mascots/<id>/2/` (manifest,
  thumb, 12 content-addressed atlases, immutable; bucket CORS already allows the app's origins). Built by
  `tools/mascot/pack.py` from `tools/mascot/gojo.json` + the owner's sheets (kept OUTSIDE the repo at
  `~/Desktop/Gojo-Mascot-Assets/source/`), uploaded by `tools/mascot/upload.mjs`. Quality numbers: `tools/mascot/README.md`.
  Override host for tests: `window.SMD_MASCOT_MEDIA`. Tests: `test/prep-mascot-pack.test.mjs`,
  `PACK=<dir> node test/run-prep-mascot-pack-ui.mjs` (61 checks Gojo, 59 Tanjiro). Licensing: Gojo and Tanjiro are
  licensed characters (Jujutsu Kaisen, Demon Slayer); owner informed.
  **Tanjiro (2026-11-29, `tools/mascot/tanjiro.json`, R2 `mascots/tanjiro/2/`, ~4.8 MB, 11 actions x 25 frames, no sleep
  sheet so he never sleeps):** the owner's sheets are 204 px cells, so he is softer than Gojo on a 3x screen
  (about 1.8x up-scale); a sharper set is a new pack `version` (one more download for those who have him).
  **Nine more (2026-11-29, Gemini shares, 6x6 of 512 px cells, 36 frames, 12 fps, no sleep sheet):** Zenitsu,
  Inosuke, Giyu, Rengoku, Mitsuri, Muzan, Sukuna, Luffy, Pikachu. Specs written by `tools/mascot/spec-from-sheets.py`
  (hold "auto": pack.py finds each action's peak). At native 512 px near-lossless they are 16 to 36 MB each: the
  owner's no-compromise call; lossy q95 would be about a third. Pack v2 (all 11): pack.py unmixes the sheet's navy
  from see-through pixels (glows looked muddy on the light theme in v1). v1 keys in R2 are orphans, never shipped.
  Player keeps decoded atlases under 24 MP (DECODE_PX) besides idle.
  **One-time download (owner: "one time download, not every time from R2"):** after the install nothing of a pack is
  fetched again: atlases, manifest AND thumbnail are read from Cache Storage (the picker shows the cached thumb as a
  blob), `navigator.storage.persist()` is asked once. Only an evicted cache (mount finds a file missing: the ready mark
  is dropped, Nucleo stands in) brings the Download offer back.
  **Haptics for every buddy action (owner: "add haptics to all mascots actions, previous, this and coming up"):**
  `prep-buddy.js` `BEAT` maps an action to its feel (tap light, hello/wrong/newq selection, right light, streak medium
  then light, slump medium, timeup and tense warning, panic warning then heavy, power celebrate, wake light). The
  answer already buzzes in `prep-motion.js`, so the buddy's feel lands on HIS peak: characters with `beats: true`
  call `opts.onBeat(name)` there (Nucleo: timed to his CSS moves; packs: the manifest `beat` frame, else `hold[0]`);
  any other character (MaiK, a future one without beats) gets the same feel from `cue()` after `BEAT_MS`. Loops buzz
  once on entering, never per frame. `SMD_HAPTICS` keeps the haptics setting and is a no-op off the phone.

## Arena server (2026-10-06, merged into `feat/prepnucleus`, not deployed)
Plan: [[plans/PrepNucleus-Arena]] (deviations listed there). Flags `smd_prep` + `smd_prep_arena` stay OFF.
- **Pages:** `functions/api/prep/arena/[[path]].js` (consent, events, start, submit, event board, rating board,
  me/stats; Bearer Firebase token, uid stored only as `sha256(uid)` first 24 hex, name from the token `name` claim).
  Pure helpers in `functions/_prep-arena.js`: subjects per exam (copied from `prep/taxonomy.json`, keep in step),
  marking `SCHEMES` (= `MOCKS`), Elo K=24, IST schedule (`eventFromId`, `scheduleFor`), seeded `drawItems` over R2.
- **Worker `prep-arena`:** `prep-arena-worker/` (`src/index.js` Worker + `Matchmaker` + `BattleRoom`, `src/core.js`
  pure battle logic, `schema.sql`, own `wrangler.toml`). WS `wss://prep-arena.<account>.workers.dev/battle?exam=` with
  `Sec-WebSocket-Protocol: smd-arena, <id token>`; consent checked in D1. Extra server messages beyond the plan:
  `busy` (already in a battle), `slow` (queue rate limit), `match` with `resume:true` + `score` on reconnect, `end`
  with `forfeit: you|opp|both`.
- **Bindings:** D1 `PREP_ARENA_DB` (database `prep-arena-db`) on Pages (root `wrangler.toml`, default and production)
  and on the Worker; R2 `PREP_BANK_R2` (`stewardmd-offline`) on both; DOs `MATCHMAKER`, `BATTLE_ROOM` on the Worker.
  D1 `prep-arena-db` (45bc1834-baa0-4f75-890e-cc0d81fdff08, APAC) created and schema applied 2026-10-06; Worker deployed at `https://prep-arena.drmanojkurmana.workers.dev` (version 5cbaec0c). Pages gets the binding on the next deploy of this branch.
- **Deploy (owner, in order):** `npx wrangler d1 create prep-arena-db`, paste the id into `wrangler.toml` (both
  `PREP_ARENA_DB` blocks) and `prep-arena-worker/wrangler.toml`; `npx wrangler d1 execute prep-arena-db --remote
  --file prep-arena-worker/schema.sql`; `cd prep-arena-worker && npx wrangler deploy`; then merge for Pages. Do not
  merge with the placeholder id: the Pages deploy is expected to reject an unknown database id (not tested).
- **Tests:** `test/prep-arena-server.test.mjs` (route on node:sqlite D1), `test/prep-arena-battle.test.mjs` (core with
  a fake clock). Local battle smoke in workerd: `prep-arena-worker/smoke/run.sh` (real DOs, alarms, RPC, D1; auth
  replaced by `?u=`; never deploy `smoke/`).
- **Gotchas:** NEET-SS has no bank items yet, so its events answer 503 `bank-empty` and battles answer `nobody`.
  One active battle per uid holds per exam (one Matchmaker each), not across exams.

## Arena battles from the QBank, 50 s rounds (2026-12-16, `?v=prep272`)
Owner: "Use qbank questions in 1vs1 battle and give 50secs time each 20sec is too less." Decision: [[decisions/Decisions]] 2026-12-16.
- Worker `drawFor`: `drawItems(bank, exam, 7, id, { qbank: true, ovc, fixes })` (bank file + overlay files per module, Review
  Desk fixes, text-only), then bank files only, then the prebuilt pool. `ovc` = bundled `prep/bank/overlay-counts.json` sets +
  R2 MaiK manifest counts (`bankFrom().maikCounts()`, pointer re-read every 5 min). Fixes from `PREP_FIX_URL` (default
  `https://stewardmd.in/api/prep/fix`). Both players get the same 7 (one draw per match, as before).
- `ROUND_SECS` 50; bot pauses scale by `secs / 20`. Client default `secs` 50; home row "7 QBank questions, 50 seconds each, live".
- Gotcha: overlay-counts.json is bundled at deploy, so a new non-MaiK overlay set reaches battles on the next `wrangler deploy`.
- Tests: `test/prep-arena-qbank.test.mjs`; battle/bot tests updated for 50 s.

## Arena client (2026-10-06, merged into `feat/prepnucleus`)
Plan: [[plans/PrepNucleus-Arena]] (client half; the server half and its deviations are on `feat/prep-arena-server`).
- **Home** (refined redesign): sections Today (plan card), Compete (only with `smd_prep_arena`), Practise (Solve next,
  Bookmarks, Custom module, My mistakes, Mock exam, Your decks, My stats as one grouped list), Subjects (list cards with
  an authored 24px SVG icon per subject, `SUBJ` in `prep.js`, "done/total modules", MCQ count, progress). No text
  monograms. Exam tabs are a segmented control. Subject screen opens with a completion summary.
- **Compete:** guest -> "Sign in to compete"; offline -> "Needs a connection"; NEET-SS -> "coming soon" (`SOON` in
  `prep-arena.js`; the server answers 503 bank-empty until its bank exists). Otherwise Daily sprint and Weekly grand
  test rows with a live countdown (one 1 s interval for every `[data-cd]` on screen), 1v1 battle, Leaderboard.
- **Consent:** first Arena entry checks `GET consent`; if not joined, a bottom sheet names the account (`displayName`,
  never the email): "Join Arena" (POST) / "Not now". "Leave the Arena" (DELETE, confirm) on the leaderboard and My stats.
- **Events:** lobby (window, countdown, count, minutes, the exam's marking from `MOCKS`, Start/Resume, inline errors for
  425 not-open, 409, 410 closed/too-late, 503 coming soon) -> the timed runner with `opts.custom` (`runQuestions` neither
  marks nor records: items have no key; no FSRS cards, no mistakes) -> submit `{ ans, ms }` -> result with the server's
  score, rank of N, time (server ms), leaderboard and the missed list (keys known only now). Network failure keeps the
  answers with "Send again".
- **Battle:** WebSocket `SMD_PREP_ARENA_WS` (default `wss://prep-arena.drmanojkurmana.workers.dev`) `+ /battle?exam=`, protocols
  `["smd-arena", <ID token>]`. Pure state machine `battleStep` (queue, match, q, r, end; nobody, busy, slow; resume after
  a drop; forfeit you/opp/both). A drop mid-battle reconnects once after 1 s without queueing (the server resumes it in
  its 10 s grace); a second drop shows "Connection lost". Timer bar is a CSS scaleX animation offset by the time already
  gone; a server deadline further than the round length is clamped (clock skew).
- **Leaderboards:** Today's sprint (event board), This week and All time (battle rating); the caller's row (`me: true` or
  `me`) is marked and appended when outside the top rows.
- **My stats** (works without the Arena flag): 30-day answered bars from `store.days`, accuracy by subject from
  `store.mod`, mock history `store.mh` (last 20 finished mocks); with the flag on and joined, `me/stats` adds rating,
  won/lost/drawn (lost and drawn from the listed battles), recent battles and events.
- **Token:** `SMD_AUTH.currentUser.getIdToken()` per call, same as the report call in `prep.js`.
- **Tests:** `test/prep-app.test.mjs` (flag, events, countdown, error words, local stats, battle state machine) and the
  headless `test/run-prep-arena-ui.mjs` (mocked `/api/prep/arena/*` by Fetch interception, `window.WebSocket` stub;
  `SHOTS=<dir>` saves dark and light screenshots of every Arena screen).

## Lessons (2026-10-06, branch `feat/prepnucleus`)
- **Lessons and pictures load from R2 on first view, signed-in only (2026-11-12).** `remote-media.js` (window.SMD_REMOTE_MEDIA) watches every `<img>`: a gated bank picture (`/api/prep/bank/v<n>/lessons/media/*`) or, when `window.SMD_REMOTE_MEDIA_ON === 1`, a picture that used to ship (`/prep/lessons/media/*`, `/clinix/media/practicals|skills/*`, served from R2 at `app/<same path>`) is fetched once through a short-lived signed URL with the WebView's own fetch (`CapacitorWebFetch`: the CapacitorHttp bridge turns bodies into text and corrupts images), kept in Cache Storage `smd-media-v1`, and shown as a blob; signed out it shows "Sign in to see this picture" and retries on sign-in or reconnect. `prep-lessons.js` reads lessons that used to ship from `app/prep/lessons/v1/<key>.json` through `PREP_BANK_CLIENT.fetchBankJSON` and keeps them in IndexedDB. Server: `app/...` is always enforced (no older build needs it); `v<n>/lessons/<key>.json` and `v<n>/lessons/media/*` become signed-in only only when `PREP_LESSONS_GATED=1`, because builds already on phones fetch them without proof (the lesson list stays public). Turn on in this order: `npm run build:www` -> `node tools/upload-app-media.mjs --yes` -> `--check` -> `SMD_REMOTE_MEDIA=1 npm run build:www` -> native release -> once old builds are gone, `PREP_LESSONS_GATED=1`. Tests: `test/remote-media.test.mjs`, `test/prep-app-media-gate.test.mjs`, `test/run-remote-media-ui.mjs`.
Short chapter lessons (Revisable's "Path", done our way): text on top, one visual below, read aloud, then 3 quick
questions. No flag of its own: a module screen shows a **Lesson** row only when `prep/lessons/v1/index.json` lists the
module. Decision: [[decisions/Decisions]] 2026-10-06 "PrepNucleus Lessons".
- **Format** `prep/lessons/v1/<module>.json`: `{ v: 1, module, subject, title, minutes, steps: [{ tx, say, vis }], quiz:
  [3 bank item ids], src: [neutral ids], gen: "AI" | "hand", checks }`. `tx` 40-90 words with `**bold**` key terms;
  `say` plain narration under 120 words; `vis` null or `{kind:"table", cols, rows}` (2-5 x 2-8),
  `{kind:"flow", nodes:[{id,label,sub?}], edges:[[from,to,label?]]}` (3-8 nodes, acyclic, at most 3 a level),
  `{kind:"compare", left:{title,points}, right:{...}}` (1-6 points) or `{kind:"image", src, alt, caption}` (in-app
  path only). Validators: `PREP_LESSONS._pure.checkLesson / checkStep / checkVis` (shared by the generator).
- **Client** `prep-lessons.js` (`window.PREP_LESSONS`, loaded by `prep-loader.js` after `prep-arena.js`; `prep.js`
  forwards `data-act` `l-*`, asks `back()` first and calls `leave()` on close). Reader: segmented progress bar, 19px
  text with bold terms, the visual as real HTML/SVG (theme tokens; flow drawn in levels with connector lines,
  arrowheads and edge labels plus a screen-reader list), bottom bar: Ask MaiK (only with an on-device model:
  `PREP_TEACHER.explainStep`, same number/drug check as the question teacher), Previous, Play/Pause, speed
  0.75/1/1.25/1.5, Next/Finish; swipe left/right; "Auto" in the top bar advances when a step's narration ends. Image:
  tap to enlarge (opaque overlay, tap again for 2.2x, back/Escape closes it first). Finish: +10 XP a step on the first
  finish only, then "3 quick questions" through the normal runner (`study` mode: FSRS cards, mistakes), "Read again".
- **What is read (2026-11-11, `prep135`):** the voice reads what the step shows, not the stored `say`: the displayed `tx`
  through `sayText`, then the visual (`visSay`: table row by row with column names, flow nodes then labelled links, both
  sides of a compare, a figure's caption, a spot question, a pair's tags and why). Not read: buttons, the quick check,
  mark labels and the spot answer (hidden until tapped). Reason: about 15,400 of 34,700 shipped steps carried a `say`
  under 60% of the text's length (worst about 17%, a one-line summary), so the owner heard the voice skip most of the
  page. `say` stays in the format and the gates but is no longer spoken. While the visual is read it is lit
  (`.pn-vis.say`) and kept in view. Tests: `test/prep-lessons.test.mjs` (every bundled step: at least 90% of displayed
  words spoken), `test/run-prep-lessons-ui.mjs`.
- **Narration:** `Capacitor.Plugins.TextToSpeech` on native (`lang en-IN`, `rate` = speed), `speechSynthesis` on the
  web; nothing leaves the phone.
  Text goes through `sayText` first (mg, %, >, markdown spoken as words) and is read a sentence at a time (`sayChunks`,
  160 ms rest between them). The voice is `bestVoice`: an installed on-device English voice whose identifier says
  premium, enhanced, neural or Siri (iOS `voiceURI` is the AVSpeechSynthesisVoice identifier; the plugin's `voice` is an
  index into that list); compact, Eloquence, novelty and network voices (`localService:false`) are never chosen, and
  with none installed the en-IN system default stays. The better voices are a user download (iOS Settings,
  Accessibility, Spoken Content, Voices), so a phone with only compact voices sounds as before. Pause stops and Play restarts the current step (the plugin has no pause). Leaving the
  reader, closing PrepNucleus or Ask MaiK stops it. No voice available: the play and speed controls are not drawn.
  **Natural voice (`prep-voice.js`, optional):** Phonon 31M (Gradium phonon-31m-en, Apache-2.0, 64.5 MB at 8 bits, pinned
  commit), its one default voice, run by the vendored `phonon-tts` 0.6.0 WebAssembly runtime (`vendor/phonon-tts/`, MIT or
  Apache-2.0; single-thread builds only, because the threaded one needs a cross-origin isolated page the app does not
  have) in a module worker. It reads the text itself: no phonemizer, no lexicon. The first tap of Play starts the
  download (Hugging Face, kept in the Cache API `phonon-tts-v1`) and reading waits for it, so the lesson is read by Phonon from the first word (owner's call: no phone voice meanwhile); a card above the bar shows the one-time download (fill updated in place, then "Natural voice ready"
  for 1.8 s). Once downloaded it is never fetched again: `prep_voice_have_phonon` in localStorage marks it (no card on
  later loads), and `navigator.storage.persist()` asks the phone not to evict the Cache API copy. A voice downloaded
  before loads when a lesson opens and is released when it closes. No model name or voice switch is shown anywhere.
  Read-along: the sentence being spoken is highlighted (`.pn-sent.on`), mapped from spoken pieces to displayed sentences
  by `alignSay` (word overlap, monotonic).
  **Start without the wait (owner 2026-11-13, "takes 5 sec"):** each page's first spoken piece is rendered as soon as the
  page shows (`primeVoice` -> `PREP_VOICE.prefetch`, also once `init()` resolves on open), every render has its own
  AbortController so the Play tap's `stop()` cancels only the sentence being spoken (it used to abort the ahead-render),
  and `leave()` calls `idle(120000)`: the model stays loaded 2 minutes, then is released (`release()` still frees it at
  once). **Tap to read:** each `.pn-sent` and a table / flow / figure `.pn-vis` carry `data-act="l-say"` (`data-k`, -2 =
  the visual); `readFrom(k)` starts reading at the first spoken piece mapped to it (`narrate(from)`), playing or not.
  A tap on a text highlight opens its palette only (`text-highlight.js` stops that click). Tests:
  `test/run-prep-lessons-voice-ui.mjs`, `test/run-prep-voice-ui.mjs`. Not timed on a phone.
  **Loads as PrepNucleus / Learn opens (owner 2026-11-14):** `PREP_LESSONS.warmVoice()` runs in `PREP.open`, the Learn tab
  (`prep-nav.js learnView`) and `openSubject`: a voice saved on the phone starts loading then, not when a lesson opens.
  The first 65 MB download still waits for the first Play (never started unasked). Unused, it is released after 10 minutes
  (`idle(600000, true)`: soft, never cuts speech playing in voice mode); a lesson's `init()` or any `say()` disarms it.
  **Next page without the wait (owner 2026-11-19, "5 secs to start on next page"):** `speak()` calls `say(part)` BEFORE
  `prefetch(next)`. The old order let the prefetch cancel the current sentence while it was still rendering (prefetch drops
  an unclaimed older render), so a page's first sentence started over. On a page's last sentence the NEXT page's first
  piece (`firstOf(L.i + 1)`) is rendered ahead, so auto-advance and Next speak at once. A Next tapped mid-page still
  renders on demand (the worker renders one sentence at a time).
- **Lesson quiz errors say the cause (owner 2026-11-19):** "The questions need a connection the first time" showed on the
  finish screen with the network on: `startQuiz` mapped only 401/429/flagged and sent every other refusal (403 origin,
  404 file, 503, clock/signature codes, script errors) to that text. `quizErr(e)` now names the cause and the fix, and
  an unknown one shows its status and code ("code 403 ...") so a screenshot identifies it; the error is also logged to
  the console. Root cause of the owner's failure on `ss-general-medicine/sgm-genomic-testing` (v5 index lists 15
  items) is NOT known yet: the bank needs the app's device binding, so it could not be fetched from the sandbox.
- **Ask MaiK is medical study only (owner 2026-11-19, it answered "Who is indias pm"):** three layers, the same predicate
  as the MaiK assistant (`kb/ai/maik-scope.js isRefusable`): `prep-ask.js send()` refuses a positively non-medical message
  in the app (both modes; no request, no model run, no token, no chat count); `functions/api/ai/_prep-teach.js` refuses
  it on the server before quota, tokens or the model (`outOfScope`, 200 `{ text, outOfScope: true }`); `CHAT_SYSTEM` (and
  its word-for-word copy in `prep-teacher.js`) carries a SCOPE block for what the classifier cannot place, which also
  forbids refusing short medical follow-ups. Tests: `test/prep-teach-scope.test.mjs`, `test/run-prep-ask-scope-ui.mjs`. After loading, a short phrase is timed once (`prep_voice_rtf_phonon` in localStorage): slower than 1.3 times
  real time and `usable()` is false, so the lesson uses the system voice rather than stall between sentences; the system voice is otherwise only the fallback when Phonon cannot load. Each
  sentence (`sayChunks`) is rendered, the next one rendered ahead, and played through one `<audio>` element unlocked in
  the Play tap (WebAudio is muted by the iOS silent switch); the lesson's speed is its `playbackRate`.
  `window.SMD_PREP_VOICE = false` turns it off (the UI tests do). Tests use a stub of the module
  (`test/run-prep-voice-ui.mjs`). **The real Phonon runtime has not been run by us** (the sandbox blocked executing the
  npm package): its speed, sound and behaviour in the iOS and Android WebViews (module worker on the app's scheme,
  Cache API writes from a worker) are unverified, and so is whether phones keep up. History: Kokoro-82M (92 MB,
  onnxruntime-web, CMU lexicon phonemizer) was built and merged in #1966 beside Phonon for a comparison, rendered 2.3
  times real time on a 4-core VM, and was removed on the owner's call; the system-voice work (voice choice, units as
  words, sentence by sentence) stays as the fallback.
- **Data and offline:** lessons, the index and `prep/lessons/media/*` ship in www (`scripts/build-www.sh`); each lesson
  is also kept in IndexedDB `prep-bank` under `lessons/v1/<module>.json`. **Generated lessons are served from R2**
  (2026-10-06, branch `feat/prep-native`): `prep-bank/v1/lessons/index.json` + `<module>.json` (1,082 modules, uploaded
  with `tools/prep-upload-bank.mjs --dir <gen dir> --as v1/lessons --yes`), read through `/api/prep/bank/v1/lessons/...`
  (`host.bankApi`, so tests point it at `test/fixtures/prep-lessons/api/`). `index()` merges the bundled index with the
  bank index (`mergeIx`: bank wins, a bundled `gen:"hand"` lesson always wins; each entry carries `from: app|bank`).
  Bank lessons are kept in IndexedDB under `v1/lessons/<module>.json`, cache first (immutable); a bank 404 or offline
  first open falls back to the bundled file. The route also whitelists `v<n>/lessons/media/<file>.(svg|webp)` (CSP on
  SVG), but no generated lesson uses bank media yet and the upload tool only uploads `.json`/`.webp`.
- **Store:** `ls: { <module>: { i, n, done, xp } }`, `lsp: { r: speed, au: 0|1 }` in `smd_prep_v1`.
- **Generator** `tools/prep-lessons.mjs` (owner-run, costs money; `--dry-run` and `--check` are $0): grounding = the
  KB-only fill pack in `prep/fill/packs/<module>/` when it has 300+ words, else a lexical match of title + scope over
  `kb/reference`, `kb/diseases`, `kb/clinical-protocols`, `kb/protocols`, `kb/oncotree`, `kb/treatments` (docs named by
  the title or two scope phrases, or 5+ body hits; sentences ranked by scope words; citations and metadata stripped;
  4,000 words). Never the StatPearls packs. Stages (one Batch job each, resumable in `prep/lessons/work/`): 01-gen ->
  code gates -> 02-check (blind "is anything unsupported" per step) -> 03-redo (failed steps once) -> 04-check -> write.
  Gates: shape, every number and drug name in the grounding, no 12-word copy, no em/en dash, cleared images only.
  Quiz: 3 unflagged items from `prep/bank/v1` (else `v2`) matching the bold terms. `--index` rebuilds the index.
- **Pilot dry run (2026-10-06, 13 modules):** breast benign + cancer, AF, acute HF, oncologic emergencies,
  myelosuppression, diabetic emergencies, heart failure, acid-base (Medicine), anticoagulants, HF drugs, acid-base
  (Physiology), cardiac cycle: in 324k tokens, out 39k, **$0.07** (Rs 6.7), about $0.0054 a lesson. Weak grounding:
  physiology and pharmacology modules match clinical KB docs only (cardiac cycle took heart failure protocols); they
  want a physiology pack before a paid run. SS modules' quiz items come from bank v2 (not served to the app yet).
- **Sample:** `sur-breast-cancer` written by hand (`gen: "hand"`) from `kb/reference/breast_cancer.json` and
  `kb/oncotree/breast.json`, original wording, 8 steps (every visual kind; the T-size diagram
  `prep/lessons/media/breast-t-size.svg` is a StewardMD original). Passes every code gate (`--check`). Needs a
  clinician read before it ships.
- **Tests:** `test/prep-lessons.test.mjs` (validators, gates, citations, quiz pick, schema keys, dry run with no call,
  the 4-stage pipeline on a fake Vertex, `teachStep`) and headless `test/run-prep-lessons-ui.mjs` (sample lesson end to
  end with a stubbed `speechSynthesis`; `SHOTS=<dir>`, `PN_LIGHT=1`; fixture quiz bank `test/fixtures/prep-lessons/`).

## Previous year papers / PYQ (2026-10-06, branch `feat/prepnucleus`)
Plan: [[plans/PrepNucleus-Plan2]] section 3. Decision: [[decisions/Decisions]] 2026-10-06 "PrepNucleus PYQ". No flag of its
own (inside `smd_prep`): the home row shows on the NEET-PG tab; data comes from R2, so nothing shows until it is uploaded.
- **Copyright (public repo):** recall question text, options and images NEVER enter git. `prep/pyq/` is gitignored; the
  data lives in R2 `stewardmd-offline/prep-bank/v2/pyq/` (owner uploads) and the private bucket
  `gs://project-6074a703-e86c-40a5-848-prep-batch/pyq/`. Publisher names, URLs, watermarks and explanations are never
  kept; even the watermark text and publisher names live only in the private config `~/prep-data/pyq/papers.json`
  (`mark`, `brand`). Committed: code, tests, the synthetic fixtures (`test/fixtures/prep-pyq/`,
  `test/fixtures/prep/api/v2/pyq/`, made-up questions and a generated test-pattern image).
- **Honesty:** every paper is `kind: "recall"` (memory-based, compiled after the exam; NBEMS does not publish NEET-PG
  papers). The app says so on the papers screen, the paper panel, every run title, every chip ("Asked in NEET-PG 2025
  (recall)") and the source line. "official" exists in the code only for a source that really is official.
- **Tool** `tools/prep-pyq.mjs` ($0 steps): parse three layouts (`blog`: subject headers, `Q<n>.`, `A.-D.`, `Answer:
  <letter>`, page headers/footers; `topic`: bare subject lines, `Topic:`, `Q.<n>.`, `1.-4.`, `Correct Answer: <text>`
  matched to an option, else `key-unclear`; `ques`: `Ques <n>.`, `a.-d.`/Cyrillic look-alikes, `Ans. <letter>`). The
  options are the LAST A-D run before the answer line, so numbered statements stay in the stem; a short later stem
  paragraph without "?" is an image caption and is dropped; watermark shreds = pieces of 4 or fewer characters that are
  substrings of the mark (after 2+ spaces, or a dotted piece after one). Images: `pdftohtml -xml`, an image belongs to
  the question whose Q line came before it and whose answer line has not come yet; logos (same bytes twice or more) and
  icons (< 64 px) dropped; `cwebp -q 78`, at most 900 px wide. Stems that point at a picture with none attached:
  `img-missing` (hidden). Then merge repeats across papers (one item, both sources in `pyq`, `dup-key` when keys
  differ) and dedupe against bank v1: same normalised stem (6+ words, 2+ shared options), or char 5-gram Jaccard >= 0.8
  on stem + options, or (recalls reword stems) same key + 3 shared options + stem content-word Jaccard >= 0.3. A bank
  match is a tag `index.tags[bankId] = [module, [[exam, year, kind]]]`, not a copy. Paid stages (`--map` = subject for
  unsorted items then prep-classify's module prompt; `--screen` = prep-screen-keys blind solve, image and unclear-key
  items skipped; `--explain` = our own reasons per option + pearl, grounded on the nearest bank explanation, code gates
  (every reason, numbers grounded, no 12-word copy, no dash, no URL or publisher) then `buildReviewPrompt` gates) all
  `--dry-run` first; results in `prep/pyq/work/results.json`, applied by re-running the build. `--explain-redo` (one
  retry, resumable, Batch stages `explain-redo` + `review-redo`): every item whose first explanation failed a code gate
  or the review is regenerated once with the reason fed back (g9b names the ungrounded numbers; a review failure names
  the failed gates in words plus the reviewer's note) and a stricter stay-in-the-notes instruction, then the same gates
  and review. Rejections are rebuilt from the saved first-pass requests and replies, so nothing is re-sent. Disputed and
  key-unclear items are never explained. Still failing: `pending` -> flag `exp-pending`, which (alone of all flags) does
  not hide the question; the app shows "Explanation coming soon".
- **Output** `prep/pyq/out/index.json` (papers with item ids, `file`, `tags`, `mods`; no question text; short cache) and
  `items-<sha8>.json` (immutable) and `img/*.webp`. Upload: `node tools/prep-upload-bank.mjs --dir prep/pyq/out --as
  v2/pyq` (dry run; `--yes` uploads, index last). Route whitelist: `v<n>/pyq/(index.json|items-<8 hex>.json|img/<name>.webp)`.
- **Client** `prep-pyq.js` (`window.PREP_PYQ`, loaded by `prep-loader.js` after `prep-lessons.js`; `prep.js` forwards
  `data-act` `y-*`, asks `back()` first, calls `chips()`, `figure()`, `prov()` while drawing a question, `mount()` on the
  module screen). Screens: Previous year papers (honesty note, years newest first, Recall label, counts without flagged
  items) -> a paper (questions, held back, timed test in the NEET-PG pattern from `MOCKS` scaled to the paper (210 min
  per 200, +4/-1), practice in paper order, by-subject list). Module screen: "All questions / PYQ n" chips; PYQ runs
  the recall items mapped to the module (not bank copies) plus bank items tagged as asked. Images: lesson figure style,
  tap to enlarge (`.pn-zoom`, tap again 2.2x, back/Escape closes first). Recall items have no bookmark and stay out of
  My mistakes (both reload module files); FSRS cards go under the mapped module (`p:pyq` until mapped). Index and items
  cached in IndexedDB `prep-bank` (`pyq/index.json`, `pyq/items-*.json`); images rely on the HTTP cache (immutable).
- **First run (2026-10-06, 4 owner papers, all recall):** 2025 compilation 198/200 parsed, 2024 topic-wise 39/40,
  2024 shift 1 80/92, 2024 shift 2 12/27 (the shift papers' failures are the source: questions recalled with 2 or 3
  options, or answers with no letter). 327 items after 2 repeats merged; 102 images attached; 11 held back for a
  missing image, 1 for an unclear key; 3 bank matches (0 key conflicts); 90 items without a subject until `--map`.
  Paid run (owner's yes): subject + map + screen + explain + review about $0.12; explanations 315 sent, 209 accepted
  (rejected: g9b 24, review 82), 32 disputed keys. Retry (`--explain-redo`, $0.025): 91 sent (the 15 disputed rejects
  skipped), 28 accepted, 63 `exp-pending` (g9b 4, review 59). Now 237 items carry our explanation; 283 of 327 usable,
  220 of those explained. Uploaded to R2 `prep-bank/v2/pyq/` (verified by hash) and to the private bucket. The live
  `/api/prep/bank/v2/pyq/` route answers only after this branch's bank route deploys (main's whitelist lacks it).
- **Second batch (2026-10-06, owner's zip of 13 compilations, 2012-2023):** three more layouts (`num`: "N." + "a)" +
  "Correct Answer - X" with the publisher's explanation and its numbered lists, read by answer ordinal; `aipg17`: "Question
  N" with mixed answer styles; `qno`: "Ques No:" bank export with Subject/Topic lines). Image-only pages OCRed with
  macOS Vision (`conf.ocr`, 200 dpi, a page at a time; about 15 s a page; some pages failed and were left out). 2012-2016
  are tagged `aipgmee` (pre-2017) but hold 1,450 to 2,100 questions each, so they are year-wise compilations, not single
  papers: the app times any paper over 200 questions as 200 random ones. 2017 is tagged `neet-pg` (owner's rule) though
  the file says AIPGMEE. Totals after merging all 17 papers: 10,485 items (587 repeats merged), 5,410 bank matches
  (213 with a different key, hidden), 460 images. Paid run $3.50 (map, screen 1,243 disputed, explain 7,173 + 504 on
  the retry); now 7,914 explained, 1,227 `exp-pending`, 8,975 usable. Uploaded to R2 and the private bucket.
- **Frozen papers:** the owner deletes inputs after use, so a paper whose txt and pdf are gone is kept from the last
  build (its items, merges, images) instead of re-parsed; a rebuild without the inputs reproduced the same 10,485 items.
  `index.json` is now about 800 KB and the items file about 11 MB (split per paper if phones struggle).
- **Gotcha:** `emoji-icons.js` removes page locators ("pg 45") from rendered text, which also ate "PG 2025" out of
  "NEET-PG 2025"; `scrubBooks` now protects "NEET-PG" (test in `test/emoji-icons.test.mjs`).
- **Tests:** `test/prep-pyq.test.mjs` (three parsers on synthetic fixtures incl. watermark shreds, option matching,
  image attachment, merge and bank dedupe, stage requests and gates, dry run with no call, app pure helpers),
  `test/prep-server.test.mjs` (PYQ route whitelist), headless `test/run-prep-pyq-ui.mjs` (`SHOTS=<dir>`, `PN_LIGHT=1`).

## Plan, readiness, onboarding, FMGE (2026-10-06, branch `feat/prep-plan`)
Plan: [[plans/PrepNucleus-Plan2]] sections 1, 4, 5 phase 1. Decision: [[decisions/Decisions]] 2026-10-06 "PrepNucleus plan".
No flag of its own (inside `smd_prep`).
- **Onboarding** (`onboard()`): first plain `PREP.open()` while `pl.ob` is not 1. Exam (NEET-PG, INI-CET, NEET-SS, USMLE,
  FMGE; INI-CET maps to the NEET-PG tab), exam date (native date input, "Not decided yet"), minutes a day (15/30/60/90/120),
  reminder time (native time input or none; stored only, the native reminder needs a store build). Skip stores defaults
  (30 min, no date). "Change plan" on home opens the same fields in a settings sheet; saving re-plans the day.
- **Store:** `pl { ob, exam, date, min, rem }`; `pt { d, ex, min, items, total }` today's plan per exam tab (rebuilt on a
  new local day, a tab change or new minutes); `ra` answer log `[module, 1|0]`, newest last, 600 kept (written by
  `record()` in `prep.js` through `PREP_PLAN.noteAnswer`).
- **Readiness** (`readiness()`, pure): geometric mean of coverage, retention, accuracy, x 100. Coverage = modules with
  any answer or card / modules with questions for the exam (taxonomy modules until the subject index loads), weighted
  per subject by `BLUEPRINT[exam]` (FMGE only: NBEMS bulletin marks; radiotherapy 5 has no bank subject, so 295) else by
  module count. Retention = mean `SPECIALTY_CORE.retrievability(today - last, s)` of the exam's seen cards. Accuracy =
  last 200 logged answers in the exam's modules, module totals when the log is empty. Home: one line (score /100, exam,
  days to the exam when a date is set and the tab matches the chosen exam). Tap: sheet with the three factors, what each
  counts, the three weakest subjects (score asc, heavier first) and one action each (`subjectAction`: most due ->
  "Review N due", weakest module under 60% -> "Practise", first untouched -> "Start").
- **Today's plan** (`planDay()`, pure): reviews 30 s each up to the minutes; a mini mock (50 questions, the chosen exam's
  pattern) on Saturday/Sunday, or any day within 14 days of the exam, when it fits; a lesson (`pickLesson`: the weakest
  subject with an unfinished lesson in `prep/lessons/v1/index.json`) when it fits and the exam is more than 14 days away;
  new questions (exam sec/60 min each, at least 5) in `weakModules`, else where "solve next" points. Rows tick from the
  store (`itemProgress`: due count dropped since planning, new cards made today since planning, lesson finished today,
  a mock finished today). Starting: reviews and new questions run here through `HOST.run`; the lesson row is `l-open`;
  the mock row is `HOST.startMock(id, "mini")`. PYQ papers are not planned yet (data not in R2).
- **FMGE:** `EXAMS` entry `fmge` with `all: true` (every MBBS subject regardless of its `ex` tags). `MOCKS.fmge`: 300
  questions, 300 min, 2 parts, +1/0, pass 150; the mock screen offers "One part: 150 questions, 2 h 30 min" and a mini
  mock; the result names the pass mark. Source: NBEMS "FMGE October 2026 information bulletin" v2.2
  (https://nbe.edu.in/IB/FMGE%20october%202026%20information%20bulletin%20v2.2.pdf), section 5 (scheme, no negative
  marking, pass 150/300) and section 12.2 (blueprint), fetched 2026-10-06. The bulletin gives each part as 150+3 min;
  the mock uses 150. Arena: `SOON.fmge` in `prep-arena.js` ("coming soon"), no server scheme.
- **Tests:** `test/prep-plan.test.mjs` (readiness factors, blueprint, last-200 window, empty and all-wrong, daysLeft,
  planner order and budget over every minutes/due/weekend/pace/days combination, lessons, progress, actions, FMGE pattern
  and blueprint) and headless `test/run-prep-plan-ui.mjs` (onboarding, hero, sheet, plan ticking, settings re-plan, skip,
  FMGE tab, mock and Arena; `SHOTS=<dir>`, `PN_LIGHT=1`).
- **Gotcha:** every other headless PrepNucleus test sets `window.SMD_PREP_ONBOARD=false` in its init script, or the first
  open stops at onboarding. A new UI test needs the same line.

## Cards (2026-10-06, branch `feat/prep-cards`)
Module flashcards (Plan 2 phase 2). No flag of its own (inside `smd_prep`): a module screen shows **Cards · n** when
`prep/cards/v1/index.json` lists the module; home shows **Cards due** once any card was studied. Decision:
[[decisions/Decisions]] 2026-10-06 "PrepNucleus Cards".
- **Format** `prep/cards/v1/<module>.json`: `{ v: 1, module, subject, cards: [{ id, kind: "basic"|"cloze"|"occl", fr, bk,
  src: { item? | kb? }, gen: "AI"|"hand" }] }`. `fr` at most 25 words (basic: a question ending "?"; cloze: exactly one
  `{{term}}`), `bk` at most 40. Occlusion adds `img` (cleared `prep/lessons/media/*` only) and `boxes: [{ x, y, w, h,
  label }]` in fractions of the image. Validators `PREP_FLASH._pure.checkCard / checkDeck` (shared by the generator).
- **Client** `prep-flash.js` (`window.PREP_FLASH`, loaded after `prep-pyq.js`; `prep.js` forwards `data-act` `k-*`, mounts
  `#pnCardSlot`, adds the home row, calls `leave()` on close) and `prep-flash.css`. Tap turns a basic card (260 ms 3D turn;
  cross-fade under reduced motion; no motion for keys); cloze fills in place (the hidden term is `aria-hidden` with a
  screen-reader "blank"); occlusion masks are buttons, each opens alone, grades appear once all are open ("Reveal all"
  opens every one). Grades Again/Hard/Good/Easy show the FSRS interval each gives (`intervalFor` = what `review` writes);
  swipe right Good, left Again (touch only, not from the left 28 px edge); keys Space/Enter reveal, 1 to 4 grade;
  `SMD_HAPTICS.selection()` on every grade. Session: due first (least remembered first), then new cards in deck order up
  to today's allowance; an Again comes back once at the end. End screen: count, tally, when the next cards are due,
  "Learn 10 more" when new cards remain, new cards a day 10/20/30/50 (`fc.cap`, default 20).
- **Memory:** deck key `p:<module>:c` in the shared store; `progressByModule` skips card keys (MCQ counts unchanged),
  `recall(store, "p:<module>")` counts both. Store `fc: { cap, day, n, more }`. Decks are kept in IndexedDB `prep-bank`
  under `cards/v1/<module>.json`; `scripts/build-www.sh` ships `prep/cards/v1`. **Generated decks come from R2**
  (2026-10-06): `prep-bank/v1/cards/index.json` + `<module>.json` (864 decks, 39,963 cards, from `~/prep-data/cards-gen`),
  through `/api/prep/bank/v1/cards/...`, merged and cached exactly like lessons (`mergeIx`, IndexedDB
  `v1/cards/<module>.json`, bundled hand deck wins, bundled fallback). SS modules have no decks (no SS bank).
- **Generator** `tools/prep-cards.mjs` (owner-run, costs money; `--dry-run`, `--check`, `--index` are $0; `--bank <dir>`
  for a worktree without the gitignored bank). Sources: unflagged items with a 12+ word explanation (negative stems last),
  at most 120 (two per card), 12 per request asking 7 cards; plus one request per KB-only fill pack (8 cards). Stages
  `01-gen`, `02-check` (blind self-check), resumable through `prep-lessons.mjs` `stage()` (exported, `ctx.jobPrefix`).
  Gates per card against its own source: shape, numbers and drugs (`prep-teacher.js` check), 12-word verbatim, book /
  page / edition / site names (`emoji-icons.js` `hasBooks` plus a short list), dashes, duplicate fronts (Jaccard 0.7).
  Keeps at most `min(60, ceil(usable / 2))`. A deck with a hand card is never overwritten. `--pilot` = sur-breast-cancer
  plus the largest other module of each MBBS subject (20).
- **Dry runs (2026-10-06, not run):** pilot 20 modules, 199 requests, $0.26 (Rs 25); all 864 MBBS modules, 6,915
  requests, about 40k cards kept at most, $8.61 (Rs 826). SS modules have no v1 bank yet.
- **Sample:** `sur-breast-cancer` by hand (10 cards: 7 basic, 2 cloze, 1 occlusion on `breast-t-size.svg`), cited to
  `kb-reference-breast-cancer`; passes every gate (`--check`). Needs a clinician read before it ships.
- **Open:** "answered today" on the home plan counts card reviews too (`store.days` is shared); the plan/readiness work
  should decide whether the daily question goal counts cards. `?v=prep5` was not bumped (merge with the parallel branch
  first). Not tested on a phone.
- **Tests:** `test/prep-flash.test.mjs` (validators, gates, dedupe, scheduling hook, interval previews, dry run with no
  call, the 2-stage pipeline on a fake Vertex, sample deck) and headless `test/run-prep-flash-ui.mjs` (flip, grades, key,
  swipe, cloze, occlusion, end screen, FSRS rows, home Cards due; `SHOTS=<dir>`, `PN_LIGHT=1`).

## Phase 4 native: sync, reminders, widgets, Live Activity (2026-10-06, branch `feat/prep-native`, not deployed)
Owner checklist: [[plans/PrepNucleus-Phase4-OwnerChecklist]]. Cache token `prep8`.
- **Sync (opt-in, off by default, needs sign-in):** `prep-sync.js` (`window.PREP_SYNC`: `status/enable/disable({wipe})/sync/onChange`),
  route `functions/api/prep/sync/[[path]].js` (GET/PUT/DELETE, base64 body because native `/api/*` goes through
  CapacitorHttp string bodies; 256 KB cap; `If-Match` + salt compare-and-set; DELETE returns 200 `{deleted}`), table
  `prep_sync` in `PREP_ARENA_DB` (`prep-arena-worker/migrations/0001_prep_sync.sql`, applied on production, checked 2026-12-05). Row key
  sha256("prep-sync|"+uid); the uid is never stored.
  Crypto: HKDF-SHA256(uid, per-user random server salt) -> AES-GCM-256, gzip (CompressionStream; raw-JSON flag fallback).
  Merge: `specialty-core.js review()` appends `[key, day, g, ts]` to `store.rl` only when the store has `rl` (sync on);
  cards = server base + union of review events by id, replayed in time order; events older than 30 days are compacted into
  the base. `days` and `mod.t/ok` are per-device G-counters (max per slot, sum); `mod.last` max; `exam/goal/last/pl/pt/lsp/ra`
  and map keys `bm/mt/rep/ls` are LWW with tombstones (hybrid clock, 120-day tombstone prune); `mh` union, newest 20.
  Device-local, never synced: `conf`, `dl`, `hid`, `fc`, sims. Local sync state: localStorage `smd_prep_sync_v1`.
  Triggers: PrepNucleus open, a finished set, app visibility change, "Sync now".
- **Threat model:** protects against a database/backup leak and anyone without the uid. Does NOT protect against the
  server operator running modified code (sees the uid on each request, holds the salt); closing that needs a
  user-held secret + recovery code. Server sees blob size, update times, uid hash.
- **Known approximations:** events from a device offline over 30 days replay on top of the compacted base; over 120 days
  offline can resurrect a deleted map key; Layer C deck deletion (`purgeStore`) is not synced and counters never decrease;
  `store.rl` grows while sync is on but offline.
- **Reminders:** `prep-native.js` (`window.PREP_NATIVE`), `@capacitor/local-notifications` (already installed). One daily
  notification (id 2147483100) at `pl.rem`, re-scheduled on each open/plan change for the next occurrence only;
  permission only from the reminder switch ("Study reminders" since the nudges); on/off per device in localStorage `smd_prep_rem`; tap
  `extra.route = "prep"` -> `native-push.js` -> `SMD_openRoute("prep")` (home.js).
- **Widgets + Live Activity:** plugin `@stewardmd/capacitor-prep-widgets` (`local-plugins/capacitor-prep-widgets`, JS
  `PrepWidgets`: `setData/activityStatus/startActivity/updateActivity/endActivity`). Data JSON `{v, score, exam, daysLeft,
  done, total, next, day, updated}` in App Group `group.in.stewardmd.app` key `prep.widget` / Android SharedPreferences
  `prep_widget`/`data`. iOS widget kind `StewardMDPrep` (small + medium) and `PrepLiveActivity` in the existing
  `ios/App/StewardMDWidget` bundle (`PrepWidgets.swift`); attributes in `Packages/StewardMDWatchCore/.../PrepActivity.swift`.
  Android `PrepWidgetProvider` (hourly refresh). Taps open `stewardmd://prep`. Live Activity starts on tapping a plan item
  (only if enabled in system settings), updates as items complete, ends when all done or on the next day's first open.
  No Android ongoing notification (owner).
- **Smart nudges (2026-10-06, branch `feat/prep-nudges`, not deployed):** the reminder switch is now "Study reminders"
  with two modes, Smart nudges (default) and Daily reminder only (`smd_prep_ndg_mode`). `prep-nudges.js`
  (`window.PREP_NUDGES`) schedules up to about 12 personal, true local notifications (ids 2147483001 to 2147483060): plan,
  due reviews, weak subject, streak, wins, exam countdown, comeback, weekly recap, Arena sprint; 2 a day, 4 h apart,
  quiet hours, back-off. Social pushes (challenge, passed you on the college board, friends studied today) from
  `functions/_prep-nudge-push.js` (D1 `social_push`, migration 0003, NOT applied; Worker cron + `PREP_CRON_TOKEN`, NOT
  set). Taps open the exact screen through `SMD_openRoute("prep", opts)`. Full catalogue and rules:
  [[plans/PrepNucleus-Nudges]]. Token `prep12`.
- **Feeds update only after PrepNucleus was opened in that app session** (prep-native.js loads with PrepNucleus). The
  same holds for nudges: they are computed when PrepNucleus is open and scheduled ahead (up to day 21).
- **Tests:** `test/prep-sync.test.mjs` (11), `test/prep-sync-route.test.mjs` (4), `test/prep-native.test.mjs` (5), headless
  `test/run-prep-native.mjs`; Swift `PrepSnapshotTests` in StewardMDWatchCore.
- **Not verified:** full iOS app build and `assembleDebug` (disk ran out), anything on a device, real D1 BLOB binding.

## Pro, free tier, social, accuracy page (2026-10-06, branch `feat/prep-social`, not deployed)
Owner decisions: [[decisions/Decisions]] "PrepNucleus pricing, free tier and social" plus the two price-ladder updates the same day.

**Pricing (server is the only source of prices):** list Rs 5,999/year, charged on renewal. First year: launch Rs 1,499 until `PREP_LAUNCH_ENDS` (2027-03-31 23:59 IST), then `PREP_INTRO_AFTER_LAUNCH` (default Rs 5,999, no intro). Student (existing `traineeVerified` claim): 20% off list. One-time win-back Rs 999: eligible on a visit at least 60 min after an unpaid prep Razorpay order, 48 h from first shown, one per account ever, dismiss ends it. Best single price, never stacked; `offPct`/`saveRupees` computed from config. Anyone who paid before gets `priceReason:"renewal"` (list). Referral: code = referrer's StewardMD ID, recorded before purchase; referrer gets 30 days on the referee's first paid purchase, in the same atomic write, once. 3-month plan dropped.
- Server: `functions/_prep_pro.js` (config, quote, offer, referral, fulfilment); `functions/api/entitlements/[[path]].js` (GET `prepPro`, `prep-quote`, `prep-offer`, `prep-offer/dismiss`, `prep-referral`; Firebase user auth, not owner-only); `functions/api/billing/[[path]].js` (Razorpay order amount from the quote with `{prepPlan:"year"}`, store receipt verify for the prep product, `/api/billing/status` carries `prepPro`, PhonePe refuses prep). State on `entitlements/{uid}` (`prepProExp`, `prepPaidRefs`, `prepCheckoutAt`, `prepOfferShownAt`, `prepOfferEnded`, `prepReferrer`...). Config via KV `billing:cfg` or env `PREP_*` (a numeric 0 cannot be set: falls back to default).
- Cancel anytime: Razorpay purchases are one-time orders (`autoRenews:false`, nothing to cancel). Store purchases return `manageUrl` (App Store / Play subscriptions page). Refund: 7-day full refund for Razorpay purchases (`refunds.html#prepnucleus`), requested in app via `POST /api/support` (subject "Refund request (PrepNucleus)") or email; the owner revokes access by hand. Store purchases are refunded by Apple/Google.
- Client: `prep-pro.js` + `prep-pro.css`; `window.PrepPro.can(feature)` holds every gate. Flag `smd_prep_pro_enforce` default **OFF** (localStorage `"1"` or `?prepenforce=1`). On and not Pro: 50 questions, 1 lesson, 10 cards a day (localStorage `smd_prep_pro_day`), first 2 modules per subject open, own decks and the daily sprint free; checks only at the start of a set, never mid-question. Hooks in `prep.js` (runQuestions, record, onClick, home rows), `prep-flash.js` (card grade count), `prep-loader.js` (loads prep-pro/prep-social, token prep8), `pro-paywall.js` (`SMD_PRO.buy`, `productIdFor` passes `productId`).
- Gotcha: iOS IAP cannot apply the win-back or student price (`SMD_IAP.purchase(productId)` only; promotional offers need server signing that does not exist), so the client must not show those prices on the store path.

**Social (Arena D1, consent-first):** `functions/api/prep/social/[[path]].js` + `functions/_prep-social.js`; migration `prep-arena-worker/migrations/0002_social.sql` (also appended to `schema.sql`, a test keeps them equal). Friends by StewardMD ID (Firestore `doctorDirectory` lookup cached in `social_ids`), challenges (16-char room, 10 min, friends only, carries `exam`), college tag (normalised) with college/state boards (sum of Arena event scores over 30 days, ties by battle rating), study groups (code, max 30, daily target, weekly board from client-reported `POST /progress`). Leave Arena deletes all social rows. Worker: `/battle?exam=&room=` checks the room against `social_challenges`, rooms pair only with the same room, 3 min wait then `{t:"nobody"}`. Client `prep-social.js` (`PrepSocial.open/openAccuracy`), `prep-arena.js` (`PREP_ARENA.startBattle({room, exam})`).

**Accuracy page:** `node tools/prep-accuracy.mjs` writes `prep/accuracy.json` (disputed key rate per subject from the newest `prep/bank/v1/screen-*.json`, AI question/lesson/card gate pass rates from the fill/lesson/card reports). Report counts and median fix time are null ("Not yet published") because flag reports live only in server storage. Web page `prep/accuracy.html`; in app via `PrepSocial.openAccuracy()`. A test fails if the committed JSON drifts from the script output; rerun the script after new reports. Current headline: 12.0% of screened keys disputed (hidden), which the page publishes as is.

**Tests:** `test/prep-pro-server.test.mjs`, `prep-pro.test.mjs`, `prep-social-server.test.mjs`, `prep-arena-room.test.mjs`, `prep-accuracy.test.mjs`; headless `run-prep-pro-ui.mjs`, `run-prep-social-ui.mjs`.

### Owner checklist (in order)
1. Review the legal text: `refunds.html#prepnucleus` (7-day refund, Razorpay only) and that Terms mention PrepNucleus Pro, renewal at Rs 5,999 and the launch end date.
2. Decide whether to publish the accuracy page now (it shows 12.0% disputed keys, hidden from students). Plan 2 lists this as an open decision.
3. App Store Connect: auto-renewable subscription `in.stewardmd.prep.annual` (placeholder id; set `PREP_IAP_PRODUCT` if you choose another) at Rs 5,999/year with an introductory offer Rs 1,499 for 1 year (pay up front) ending with the launch date; a promotional offer or offer code `prep_winback_999` at Rs 999 for the first year (`PREP_IOS_WINBACK_OFFER`). Promotional offers need a server-signed offer (subscription key from App Store Connect + signing code, not built); until then iOS does not show the win-back.
4. Play Console: subscription with base plan `prep-annual` Rs 5,999/year auto-renewing, intro offer `prep-launch-1499` (new customers, 1 year at Rs 1,499), developer-determined offer `prep-winback-999` (1 year at Rs 999). Set `PREP_PLAY_*` if ids differ. Note the Android app currently checks out with Razorpay; Play billing ids are placeholders for when that changes.
5. Store server notifications (App Store Server Notifications v2, Play RTDN) for renewals are still placeholders: auto-renewals extend access only when the app re-posts a receipt. Wire before relying on store renewals.
6. D1: `npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0002_social.sql` (check the DB name in `prep-arena-worker/wrangler.toml`).
7. Redeploy the battle Worker (`prep-arena-worker`, adds `room`), then run its smoke (`prep-arena-worker/smoke/run.sh`) with two accounts doing a friend challenge.
8. Merge `feat/prep-social` and let Pages deploy; then build-www, cap sync and store builds for the native apps.
9. Real payment test on web/Android (Razorpay live, Rs 1,499 launch, then refund it via the support flow), plus a sandbox iOS purchase. Check: `prepPro.active`, expiry 365 days, referral credit on a second account, win-back appears after an abandoned order on a later visit and never again after dismiss.
10. Only after step 9: set `smd_prep_pro_enforce` on (it is a client flag today: localStorage / `?prepenforce=1`; a remote default needs a remote-config entry).
11. Optional config: `PREP_STUDENT_DISCOUNT_PCT`, `PREP_REFERRAL_DAYS`, `PREP_LAUNCH_ENDS`, `PREP_INTRO_AFTER_LAUNCH`, `PREP_WINBACK_*` in KV `billing:cfg`.

## Premium UI (2026-10-07, branch `feat/prep-premium-ui`, `?v=prep14`)
- World: night-teal room lit from the top (`--pn-aura` on `.pn-root`), one deep teal hero surface (`--pn-hero`) for readiness,
  finish screens (`.pn-score`, `.pn-lsn-fin`, `.pk-end`) and the Arena lobby; tokens are re-scoped inside the hero so children
  read on teal. Rounded numerals (`--pn-num`: ui-rounded, system fallback). Gradient icon squircles hued by `--h`
  (`subjHue()` in prep.js for subjects, `[data-act]` rules in prep.css for actions). Light cards: shadow, no border; dark
  cards: hairline `--pn-edge`.
- Home hero (`heroHtml` in prep-plan.js): readiness ring, exam countdown, chips for streak (`CORE.streak`), answers today
  (`days[today]`) and lesson XP (sum of `ls[*].xp`). Practise and Compete rows render as two-column tiles (CSS only).
- `prep-motion.js` (optional in the loader): MutationObserver on the overlay; ring draw and count-up, ease-out entrances,
  spring pop on finish screens and sheets, answer lift or shake with `SMD_HAPTICS` success/error, mouse-only tile tilt.
  Uses a modern Motion build (`/vendor/motion/motion.js`, evaluated privately because index.html keeps an older Motion One
  on `window.Motion` for OncoTree). Off under reduced motion; CSS shows the final state without it. CSS-only effects:
  aurora drift and meteors on hero surfaces (paused off screen), rotating light border on Solve next and the Daily sprint
  tile, shimmer on the plan placeholder.
- Owner rule (2026-10-07): no "AI-generated" labels and no per-item source or credit lines anywhere in PrepNucleus (runner,
  lessons, cards, decks, accuracy page). Credits and how content is made live in terms.html section 31 and privacy.html
  section 26. Data fields (`gen`, `prov`, deck `label`) stay in the JSON; only the PYQ paper type line still shows.
- Headless suites finish finite animations before each screenshot (`shotCall`), so shots show final frames.

## Premium UI round 2 (2026-10-07, same branch, `?v=prep15`)
- Art: 14 WebP illustrations in `prep/art/` (about 300 KB; `scripts/build-www.sh` copies them): `hero-dark`/`hero-light`
  (home and onboarding sky), `ob-exam|date|min|rem`, `fin-mock` (set, test and event results), `fin-lesson` (lesson and
  cards finish), `fin-win`/`fin-loss` (battle end; draw uses loss), `arena` (lobby banner, battle card), `empty-bm|sc`.
  Made with Vertex `gemini-3.1-flash-image` at 1K ($0.067 an image; Imagen 4 ids were discontinued 2026-06-30 and 404),
  15 billed calls, $1.01. No text, people or logos in them.
- Home scene: `.pn-sky` is the first child of the root on home and onboarding (CSS picks the theme's image); bar, tabs and
  body sit above it (z-index 1). prep-motion.js moves it with the body scroll (0.42x, 1x under reduced motion) and fades
  it; without prep-motion.js it stays put. Readiness card is frosted glass over it.
- Level: `xpOf(store)` = answers + right answers + lesson XP; `levelOf(xp)`: level n starts at 50n(n-1) XP, ranks Fresher
  (1), Intern (3), Resident (5), Registrar (8), Consultant (12). Shown in the hero and explained in the readiness sheet.
  The lesson XP chip is gone (it is inside the XP now).
- Section heads have a `.pn-eb` line above (outside `.pn-h`, so tests reading `.pn-h` text are unchanged). Compete with
  more than one row is a snap carousel; the battle card shows the arena art.
- Finish art is a `::after` on `.pn-score`, `.pn-lsn-fin`, `.pk-end`, `.pn-lobby`; empty states use `.pn-empty.pn-art-*`.
- Motion: sparkles replaced round 1's meteors (a meteor crossing the ring read as a stray line); confetti on a battle win,
  a lesson's first XP and a set at 70% or better; lesson XP counts up; the level bar fills; spotlight and tilt on tiles
  for mouse or trackpad only. Children of hero surfaces are `position: relative`, so the confetti layer is excluded.

## Premium UI round 3 (2026-10-07, same branch, `?v=prep16`)
- Runner focus mode (prep.js `renderRun`): `.pn-qprog` strip under the bar (one segment a question up to 30: right,
  wrong, answered, marked, current; a plain fill beyond), `runStreak` chip "N in a row" (3 or more, practice only, from
  this set's answers), a pace ring around the test clock (empties over limit / questions; `.over` turns it amber),
  bookmark and report as labelled icon buttons in the bar (`.pn-acts`), larger stem, options press to 0.97.
  The reveal plays once per answer: `r.fresh` puts `.pn-new` on the feedback card only on the paint right after a tap
  (a bookmark or tag repaint keeps still; a key answer sets `st.kb` and skips it). prep-motion.js: chosen option lifts
  or shakes once, the right option glows (CSS `pn-glow` via `:has(.pn-new)`), the card springs up 36 px.
- Runner swipe (`bindRunSwipe`, touch and pen only): left = next once answered (any time in a test), right = previous in
  a test; rubber band where it cannot go; commit past 80 px or 0.5 px/ms; the next question enters from that side
  (`.pn-qw.in-r/in-l`). A drag that settles back sets `st.dragAt` so its trailing click is not an answer (cleared on the
  next press). Keys (`onRunKey`): A to D or 1 to 4 answer, Enter or right arrow next, left arrow back in a test.
- Cards: `swipeGrade` adds up = Easy (4); drag tint and stamp per grade (`.pk-tint.l/r/u`, stamp is a tab above the
  card), next two cards peek (`.pk-stack .pk-peek`, blank backs) and the first rises with the throw; a thrown card
  carries on from the finger; a short throw settles on a spring (`PREP_MOTION.settle`); one haptic when the commit line
  is crossed. Progress is a ring in the bar (`.pk-ring`, cards left inside, animated from `K.ringAt`).
- Lessons: step dots (current a lit pill, `i.on` semantics unchanged), 21 px reading type with key terms on a
  highlighter stroke, image visuals edge to edge under 752 px, Play pill with a waveform that moves only while speaking,
  32 px shared-axis step slide, pinch zoom on the enlarged image (`bindPinch`, 1x to 4x around the midpoint, pan when
  zoomed, tap toggles 2.2x; transform only).
- Arena: initials avatars in gradient rings (`hueOf(name)`); the match screen is a VS moment over `prep/art/vs.webp`
  (`vsIntroHtml`, `.pn-vs.pn-vsi`, prep-motion.js `vsIntro`); scores roll when they change (`.tick`), a round's points
  float up once (`.pn-pts`, CSS only); the end counts the rating to its new value (`.pn-rtick`) with a delta chip.
- My stats is a profile: level card (`levelOf`/`xpOf` from prep-plan.js, `prep/art/level.webp`), day streak, best
  streak (`bestStreak`), answered, share right, a 12-week study calendar (`heatWeeks`, Monday first, `heatLevel` 0 to 4 at
  1/10/25/50 answers), "Subject mastery" bars (the accuracy list, fill by transform). "Share my progress" draws a
  1080 x 1350 PNG on a canvas (`drawCard`: hero-dark and streak art, level, streak, calendar, totals; no name or ID) and
  opens the native share sheet through Filesystem + Share (as atlas3d.js), else Web Share with a file, else a download.
- Art: `streak.webp`, `level.webp`, `vs.webp` (51 KB), 3 calls, $0.20 (log in the job's imagen/log.tsv).
- Headless suites wait 150 ms before each screenshot (Motion starts its animations on the next frame). `STRIP=<dir>`
  on run-prep-ui, run-prep-flash-ui and run-prep-arena-ui writes motion frames (paused animations stepped in ms).

## Premium UI round 4 (2026-10-07, same branch, `?v=prep17`)
- Navigation motion: prep.js `nav(dir)` marks the next `paint()` (push 1, back -1, tab or filter 0; the mark lapses after
  1.5 s; Escape never marks). prep-motion.js `nav(root, d)` runs WAAPI on `:scope > .pn-body` (28 px shared-axis slide plus
  fade, 240 ms) and the title and tabs (12 px, 200 ms); a tab cross-fades the body (180 ms); reduced motion is a 160 ms fade.
  The first 450 ms after the overlay opens are not animated. Marked: push, back, runner start, done, exam tab, subject
  filter, mistakes filter, onboarding steps (prep-plan.js), social tabs (prep-social.js), Arena board tabs (prep-arena.js).
  `HOST.nav` exposes it to the other files.
- Loading: every `.pn-load` is a CSS skeleton (four card shapes from one pseudo-element's box-shadows, a shimmer that moves
  by transform, `contain: paint`); the status text stays as a small label. Exempt: `.pn-sheet .pn-load` and
  `#pcCreateView .pn-load`. No JS change, so every module's loading state got it.
- Screens: subject hero (`.pn-subhead`, hue-tinted deep surface, icon, ring via `mring()`, reviews due), module panel
  `.pn-modp` (answered ring, hue glow; also the PYQ panels), mistakes filters on one scrolling line (`.pn-wrap.pn-scroll`)
  with a tag-hued mark per row, search field glyph and a prompt state (`.pn-hint`), bookmarks and downloads with subject
  tiles, downloads art (`empty-dl.webp`), custom module in two panels with a summary line, mock banner (`mock.webp`),
  per-subject meters in the mock analysis, question grid key, PYQ papers banner (`#pnYq::before`, `papers.webp`),
  pricing plan art (`pro.webp`), accuracy hero figure (`.ps-hero`, share of keys that matched the independent check).
- Perf: the readiness card lost its 22 px backdrop blur (it scrolls over the moving sky) and gained `contain: paint`;
  `.pn-qw` has `will-change` only while dragging; the Layer C progress bar fills by `scaleX`; `.pl-num` is solid white (no
  gradient text). Art: 4 calls, $0.27 (job imagen/log.tsv).
- A11y: chips, tabs and small buttons are 44 px tall; the custom-module rows reflow at 130% zoom.
- Headless: run-prep-ui.mjs checks the push and back slides, the tab cross-fade, Escape without animation, the reduced
  motion fade, the skeleton and the search prompt.

## Premium UI round 5 (2026-10-08, same branch, `?v=prep18`)
- Sheets (prep.js `bindSheetDrag`): every `.pn-sheet-wrap > .pn-sheet` follows a touch or pen drag down 1:1 (rubber band
  up), the scrim dims with it; release past 30% of the height (max 160 px) or faster than 0.5 px/ms (measured over the
  last 100 ms of movement, else the whole drag) slides it out from the finger and taps the sheet's own `.pn-scrim`, so
  each module closes it its own way; anything less springs back (`PREP_MOTION.settle`). A sheet scrolled into its
  content scrolls first unless the drag starts on `.pn-grab`; form fields never drag; a non-passive `touchmove` stops
  the top-of-sheet overscroll from stealing the gesture; the trusted click that ends a drag is swallowed (350 ms).
  Actions are a row (primary right); scrolling sheets keep them sticky at the bottom.
- Settings sheet (prep-plan.js `drawSettings`): header with `plan.webp` and the plan in one line, sections
  `.pl-grp.pl-g-<k>` with hued icon tiles (`.pl-sic`), exam and minutes as grouped rows (hairlines, check on the chosen,
  minutes detail only on the chosen row), date, time, reminder and sync (`prep-native.js syncHtml`) as cells.
- Readiness sheet (`whySheet`): `ready.webp` band with the score (`.pl-rnum`, the h2 text stays "X readiness: N"),
  three rings coverage x retention x accuracy (`.pl-meters .pl-m`, drawn by CSS `pn-draw`, staggered), the three
  factor rows with meters filling by scaleX (`.pl-fbar`, colour per factor), a level card (`.pl-rlv`, level.webp), the
  weakest subjects with subject icon tiles, a score pill and one action each.
- Limit sheet (prep-pro.js): `limit.webp`, used/limit meter, three icon rows.
- Teacher (prep-teacher.js `explain`, `explainStep`): a chat. `.pt-ctx` pins the stem (3-line clamp) with "You chose X"
  and "Answer Y" pills; the ask is the student's bubble; MaiK (`maik.webp` avatar) types (`.pt-dots`) while the phone
  works, then the checked reply (`.pt-ans-b`, "MaiK explains" sender line) with the check note under it; chips "Back to
  the question" and, after a good reply, "Show the stored explanation" (a native `details`). Nothing is streamed.
- List screens: `hband(art, figure, label, line)` in prep.js (`HOST.hband`) is a painted band with one big figure:
  bookmarks, mistakes (most common reason), custom module (live count), downloads (n of m offline), question grid
  (answered, marked), Your decks (prep-create.js, after the list loads), Friends (prep-social.js). The figure rolls up
  (prep-motion.js `rollNum`, WAAPI-clocked). Rows of `.pn-mods`, `.pc-decks`, `.ps-list` stagger in (35 ms) only on the
  first paint after a push (or a list arriving within 1.5 s of it), and the readiness rows when that sheet opens.
  The module hero carries the subject's icon tile above its figure (`.pn-modi`; a large glyph watermark was tried and
  dropped: the anatomy figure read as a stick man over the text); the PYQ paper panel the papers art;
  the accuracy hero the balance art; search hits a hued icon tile; mistakes and decks empty states have art.
- Owner rule: the student no longer sees "Cost so far: Rs ... (N tokens)" on the Layer C progress or saved screens
  (`costLine` stays for internal accounting and its tests). Every loading or busy label ends with the single
  character ellipsis.
- Art: 11 calls, $0.74 (job imagen/log.tsv): `accuracy custom decks friends grid limit maik mistakes empty-mt plan ready`.
- Headless: run-prep-plan-ui.mjs checks the readiness rings and bars against the factors and drag-to-dismiss (a 50 px
  pull springs back, a flick dismisses); run-prep-ui.mjs checks the teacher chat (stubbed native runtime).
- Screenshots in dark need the OS in dark mode or Chrome started with `--force-dark-mode` (the app follows
  prefers-color-scheme at boot).

## Premium UI round 6 (2026-10-08, same branch, `?v=prep19`)
- Plan sheet pickers (prep-plan.js `fieldsHtml`): in the settings sheet the exam and minutes are segmented controls
  (`.pl-seg`, radios with roving tabindex and arrow keys) with the choice's line under them; onboarding keeps the rows.
  The exam date is a calendar (`calHtml`, Monday first, past days disabled, today dotted, arrow keys by day or week,
  Page Up/Down by month, `P.cal` is the shown month); in settings it sits under a cell with the date and the count
  (`p-f-calopen`, `P.calOpen`). The reminder is two spin wheels (`spin`, role spinbutton, Up/Down keys; hours 1, minutes
  5, `timeStep`). The native `#plDate` / `#plRem` stay inside "Type a date" / "Type a time" details (exact entry; the
  headless tests drive them). A picker redraw puts the focus back on the same control (`refocus`). Stored data unchanged.
- Art (5 calls, $0.34): `subject` (subject hero, tinted to the subject's hue by a luminosity blend), `module` (module
  head band), `offline` (downloads band), `bookmarks` (bookmarks band). `empty-dl.webp` and `empty-nb.webp` deleted
  (nothing used them). `banner-dark|light.webp` had "AI-powered medical prep" painted under the wordmark: painted
  out (owner rule); the unused `banner.webp` (same tagline) deleted; the 4K/PNG masters were painted out in round 7.
  The Arena consent sheet uses `arena.webp` as its head and two icon rows (never shown; leave any time).
- Screens: the subject hero carries a module map (`.pn-subbar`: completed, in progress, not started, with a key); the
  module panel head is a band over the art; downloads show the date and a progress bar while downloading; bookmark rows
  a count and the last saved date; search hits mark the matched words (`hl`, on escaped text, never inside an entity);
  PYQ paper subjects get icon tiles and share bars; friends keep one hue each (`hueOf`), a challenge's time left is an
  amber chip; decks lead with a hued tile. The list skeleton opens with a band shape.
- Motion: `.pn-fills` (prep-motion.js) fills meters from empty only on the first paint after a push (subject map,
  paper subjects, accuracy bars).
- System: tokens on `.pn-root`: radius `--pn-r-xs|sm|md|lg|xl|pill` (4/10/14/20/26/999; square tiles, avatars and art
  keep proportional radii), motion `--pn-d-press|quick|base|enter|draw` (140/180/240/280/700), `--pn-sh-hero`. Every
  literal radius and duration in the six prep stylesheets maps onto them (`tmp/r6/radius.py`, `motion.py` in the job).
  `.pl-sic` is the `.pn-ic.xs` tile. Dead CSS removed: unused classes (`deadcss.py`) and declarations overridden by a
  later rule with the same selector (`dedupe.py`).

## Premium UI round 7 (2026-10-08, same branch, `?v=prep20`)
- Runner (prep.js `renderRun`): once answered, options that are neither the key nor the pick dim (CSS on
  `[aria-disabled=true]:not(.right):not(.wrong)`); a timed test's pick carries `.pn-mark.pn-pick` (check). Feedback order:
  `.pn-verdict` (Correct / Incorrect with "You chose X"), `.pn-ans` (the right answer on its own line), then "Why X is
  right" + `.pn-exp` when the item has per-option reasons `r` (PYQ and Layer C deck items; `exp` first, else `r[a]`) or
  "Explanation" otherwise, then "Why the others are wrong" `.pn-why` (one row per other option with a reason, the
  student's pick first, `li.mine`), pearl, outdated note, teacher, and the miss tags under a hairline. The study Next row
  is sticky at the bottom of `.pn-run` (buttons inside the feedback have `scroll-margin-bottom` to clear it).
- Motion: a pointer-tapped Next/Previous (`click` with `detail` > 0) sets `st.swipeIn` so the question slides in like a
  swipe; keys and synthetic clicks stay still. `finish()` marks `nav(1)` (not for key finishes).
- Result: `recapHtml` draws `.pn-recap` under the score (one mark a question up to 30: ok, no, skip).
- Banners: every master (`prep/art/banner-4k|dark-4k|light-4k|16x9-4k` png+webp, `banner.png`, repo-root
  `prepnucleus-banner.png|.webp`, `prepnucleus-banner-dark|light.webp`) had the tagline painted out (job `tmp/r7/paintout.py`,
  vertical blend of the rows above and below). No asset carries "AI-powered" now. $0 image spend.
- Headless: run-prep-ui.mjs checks the answer line, the dimmed options, the sticky row, the tapped-Next slide, the timed
  pick check and the result recap; run-prep-pyq-ui.mjs checks the right / others headings and the three reasons.

## Structured explanations (2026-10-08, branch `feat/prep-explain`, `?v=prep22`, bank v5)
- Owner (iPad, 2026-10-08): "How is explanation missing ... more details related to topic ... in easy readable way"
  (Marrow screenshots). Bank v1: 24,497 items with empty `exp`, 29,436 under 200 chars.
- Data: an item may carry `x = { key, notes, others: { letter: reason }, pearl }`; `exp` is never touched; `r` is
  filled from x when the item has none (`r[a] = key`). Written by `tools/prep-explain.mjs` (Batch, resumable,
  `--dry-run` per scope, `--pilot n`, `--apply --run <id> --to <dir>`). Work files and results live in the gitignored
  `prep/explain/<run>/` (prompts carry source-pack text, StatPearls included).
- Grounding: the item's exp + BM25 passages of its module pack (`prep/fill/packs`, `~/prep-data/packs-statpearls`) and
  of the KB (`kb/`, boilerplate index lines dropped; a KB passage must share a stem word and, unless the stem asks for
  the exception, a key word). Most MBBS modules have no pack, so the KB and exp carry most items.
- Gates (code): g1 fields, `key` (key line names the stored answer: squashed text, or 60% of words with prefix and
  2-letter slip tolerance, or the declared letter `ka` when the option has no nameable words), `align` (a reason under
  the wrong letter), g9b numbers grounded, verbatim 12 words, `markup` (subset only, tables well formed), `source`,
  `ai`, `dash`, `long`. Review: `buildReviewPrompt` + notes + gate `nt`; pass needs g7 g8 g9 g10 nt (g4 g6 g11 judge
  the question's writing, recorded as `rv.qf`). One retry with the reason; still failing -> `pending`, old exp stays.
- Pilot 1 lesson: asking for wrong-option reasons only (key = "") made the model pack reasons into A to C and leave D
  empty, i.e. reasons under the wrong letter. Now every option gets a reason in order (ra..rd) and `align` checks it.
- Client (prep.js pure part, unit-tested): `mdLite` (escape first, then `##`, `**`, `-`/`*` bullets, `1.` steps, pipe
  tables in a focusable `.pn-xt` region that scrolls inside the card with the first column pinned), `legacyExp` (old
  "*a *b" bullets -> list), `explainOf`. Runner and review screens: key line `.pn-xkey`, `.pn-xnotes`, why the others
  are wrong (from r or x), `.pn-kp` "Remember". Headless: `test/run-prep-explain-ui.mjs` (synthetic fixture
  `test/fixtures/prep-explain/items.json`, or `ITEMS=<pilot applied.json>` for real screenshots).
- Grounding rule (owner, 2026-10-08): a pack or KB passage is sent only when on topic (a strong stem word plus a strong
  key word; any option's word for "All of the above" or an EXCEPT stem; two stem words when no option has a word), else
  none and the model works from the item's exp and the stem. Names with digits (CD20, CD 20, IL-2, I-131, 50S) are
  exempt from the number gate. These cleared the 3 pilot pendings: pilot 60/60.
- Scope (b) run (owner approved: empty + short exp, 46,173 items after the pilot): `--scope short --run scope-b
  --skip-runs pilot,pilot-fix --parts 10 --conc 5 --max-usd 32` (a job that would pass the cap is never submitted).
- Bank v5 = v4 + x/r: `node tools/prep-explain.mjs --apply --runs pilot,pilot-fix,pilot-fix2,scope-b --bank <v4>
  --pyq <prep/pyq/out> --to <v5>` (refuses an existing folder). PYQ items matching a bank item with x (same key,
  options one to one) and a thinner explanation take the bank's x; the PYQ files go to v5/pyq/ and the client reads
  PYQ from `SMD_PREP_PYQ_VER` (default v5). A later PYQ build must be written under the version the client reads.
- Images in explanations: an item may carry `img` (webp names) and `imgPlace` "stem" | "exp"; bank item images are
  served at `/api/prep/bank/<VER>/img/<file>.webp` (route `IMG_RE`); `PREP_PYQ.figure(it, host, where)` draws both.

## Practice setup and image questions (2026-10-08, branch `feat/prep-practice-setup`, `?v=prep23`)
- `prep-setup.js` (`window.PREP_SETUP`, optional in the loader, after `prep-pyq.js`) + `prep-setup.css`. A sheet before a
  set from a module (Practice and Timed test; "Review N due" stays direct), a subject (new "Practise <subject>" under the
  hero), the custom module (its difficulty, count and mode panels moved into the sheet), My mistakes (no repeat row),
  bookmarks, a PYQ paper ("Choose questions", and each "By subject" row), a module's PYQs, and a Layer C deck.
  `prep.js` forwards `su-*` acts and asks `PREP_SETUP.back()` first. `window.SMD_PREP_SETUP = false` skips the sheet
  (older headless suites set it).
- Rows (each chip shows the pool it leaves, live): type All / Image-based / Clinical scenario / One-liner / Mix; count
  10/20/30/50 or a stepper, capped by the pool; New / Incorrect before / Bookmarked / Due for review / All / Mix;
  difficulty Easy/Moderate/Hard/Mix (`d` 1/2/3); mode Practice / Timed test; timer Off / Per question (30, 45, 60, 90 s,
  stepper) / Whole set (exam pace 1 min a question, or minutes). A timed test has no Off. Per question: a timed test
  moves on when time is up (unanswered), practice shows the ring only (`runQuestions` opts `qsec`, `limit`, `untimed`;
  `qtick` in prep.js).
- Image-based = `img` with `imgPlace` "stem", or a PYQ item with `img`. Clinical vs one-liner: `stemScore` (age +2, a
  person +1, strong vignette cue +2/+3, weak cue +1, vitals +1, 35+ words +2 / 22+ +1; 3 or more = scenario; a USMLE
  `ex` tag always a scenario), cached on the item as `_k`. Incorrect before = in `mt`, a lapse, or the card's
  `due - last == 1` (a miss is rescheduled for the next day).
- Draw: `customDraw` (prep.js) is the only picker; a Mix splits the count first (type thirds; repeat 50% new, 30% due,
  20% incorrect, short groups refilled; difficulty in proportion to the pool). Empty pool: `relaxHint` names the row.
- Multi-select filter rows (2026-11-13, `?v=prep143`): Question type, New or repeat and Difficulty each take All or Mix
  alone, or any set of specific chips (saved as `"img,case"`, `"new,wrong"`, `"1,3"` in row order; `normSel` ->
  `pickMulti`). A question passes a row when it matches any chosen chip. Chips are `aria-pressed` toggles (a radio
  group stays for count, mode and timer). Tapping the last chip off returns the row to the All/Mix it had before.
  Two or more types are drawn in equal shares (as Mix). Old single-value saves read unchanged.
- Remembered per scope in localStorage `smd_prep_setup` (`kind:id`, then `kind`, 40 kept). "Start with last settings"
  (`su-last`, `PREP_SETUP.quick`) starts a module, subject, bookmarks or mistakes set in one tap; decks and PYQ open the
  sheet already set to the last choice.
- Subject pool: every module when the subject is downloaded, else modules with progress first, 16 files at most.
- Layer C images: after a PDF's text is read, `PREP_SRC.extractImages` reads each page's operator list (`imageBoxes`:
  CTM through save/restore/transform/form XObjects), `pickImages` keeps images of 200 x 200 px or more, at least 12% of
  the page each way, no more than 4:1, not repeated on 2 pages (id or place), top to bottom, 20 at most; each is
  rendered from its page area at its own size (1280 px at most), WebP else JPEG. The "Images in your PDF" screen
  (`#pcImgView`) is a strip of toggles. After the text round, one `imcq` op per kept image with `nearSents` (caption
  first, page text, neighbours when thin, 12 sentences, 1,500 chars). Server (`_prep-generate.js`, `_prep-core.js`
  `buildImageMcqPrompt`): the image is an `inline_data` part of the same Vertex call; gates: `sure`, cited `sn` among
  those sent, code gates on the cited text, `gateImgSupport` (60% of the key's words in it), `imageStemOk`; else
  `skipped`. Same caps, metering and deck-not-started rule as the other ops; image base64 at most 360,000 chars (the
  phone re-encodes smaller). Kept images live in IndexedDB `prep-gen` store `prep-imgs` (db version 2), only for
  images that got a question; items carry `imgId`, `attachImages` puts the data URL in `img` at practice time and
  `PREP_PYQ.figure` shows `data:` URLs as they are.
- Gotcha: `emoji-icons.js` rewrites any on-screen "Page 3" text as a textbook citation line; the image strip shows the
  page number by a glyph instead.
- Tests: `test/prep-setup.test.mjs` (classifier, filters, draw, timer, synthetic 2-image PDF through vendored pdf.js,
  deck image step), `test/prep-imcq.test.mjs` (request shape, gates), headless `test/run-prep-setup-ui.mjs`. Out of
  scope: CT or MRI cine and video.

## Radiology notes, set "radnotes" (2026-10-09, branch `feat/prep-radnotes-app`, `?v=prep25`)
- Source: the owner's two radiology notes books (owner 2026-10-08: his own work, he holds the rights and authorises use;
  third-party logos, exam-question screenshots, watermarks and citations are kept and listed for him, his call).
  Built by `tools/prep-radnotes.mjs` (+ `tools/prep-radnotes-extract.py`, `test/prep-radnotes.test.mjs`). The PDFs, their
  text and figures never enter git; work and outputs live in `~/prep-data/radnotes` (manifest with SHA-256:
  `out/manifest.json`).
- R2 (`stewardmd-offline/prep-bank/`): 50 lessons `v1/lessons/radnotes-<sid>.json`, the lessons index `v1/lessons/index.json`
  (1,132 entries: the 1,082 generated + 50 radnotes; a radnotes entry carries `module` and `set: "radnotes"`), 54 figures
  `img/radnotes/rn-<figid>.webp`, 12 MCQ overlays `overlay/radnotes/radiology/<module>.json` ({topic, set, v, items}; 256
  items, 27 with a figure).
- Route: `RADNOTES_RE` in `functions/api/prep/bank/[[path]].js` serves `img/radnotes/rn-<id>.webp` and
  `overlay/radnotes/<subject>/<module>.json`, immutable.
- Lessons: an index key is no longer always a module id. `lessonsFor(ix, mid)` lists the module's own lesson (key = mid)
  first, then entries whose `module` is mid; one row reads "Lesson", several read by title (3, then "Show all N lessons",
  `l-more`). Rows carry `data-l` (key); `open(sid, mid, h, key)`; progress `store.ls` is per key. Image steps
  (`api/prep/bank/...`) resolve through the bank API base (`imgUrl`; tests point it at fixtures) and get
  `SMD_API_BASE` (https://stewardmd.in) on native. Plan (`prep-plan.js`): lesson list entries carry `k` (key), the plan
  item carries `l` when the key is not the module.
- MCQs: `loadModule` = bank file + overlay items (`OVERLAYS`, default `{ radiology: ["radnotes"] }`, `mergeOverlay`: bank
  first, then overlay items by new id; items untouched). Overlay files are cached in IndexedDB like module files; a 404
  adds nothing; an offline miss is asked again later. Overlay items carry `_ov` (set); `PREP_PYQ.figure` draws them from
  `img/<set>/` (prefixed with `SMD_API_BASE` on native, which also fixes PYQ and bank item figures on native). Lesson quick
  questions, practice, setup, bookmarks and mistakes all see overlay items through `loadModule`.
- Module MCQ counts on screens still come from the bank index (overlay items are not counted).
- Tests: `test/prep-server.test.mjs` (route), `test/prep-lessons.test.mjs` / `test/prep-app.test.mjs` / `test/prep-plan.test.mjs`
  (lessonsFor, imgUrl, mergeOverlay, plan by key), headless `test/run-prep-radnotes-ui.mjs` (synthetic fixture
  `test/fixtures/prep-radnotes/api/`, no content from the notes).

## Ask MaiK everywhere, MaiK lines, balloons, iPad (2026-10-09, branch `feat/prep-ipad-maik`, `?v=prep27`)
Plan: `vault/plans/PrepNucleus-iPad-Confetti-MaikLines.md` (on branch `feat/prep-ipad-plan`), owner decisions 2026-10-09.
- **Ask MaiK** (`prep-ask.js`, `window.PREP_ASK`, data-act `ak-`, CSS `prep-ask.css`): one sheet, on every MCQ answer
  (right or wrong), review, lesson step and flashcard back, web included. First use asks "On this phone" or "Online" with
  "Don't ask again"; store key `ask` `{ m: "local" | "online", q: 1 }` (synced register); Your plan settings has an "Ask
  MaiK" row (each time / on this phone / online). A web browser, an incapable phone and an unknown phone are told at once
  and offered Online. Both paths run `prep-teacher.js` `teach()` / `teachStep()` (same grounding, prompt and check). With
  the MaiK engine on Local, an online ask asks first; the engine setting is never changed. iPad landscape (>= 900 px) runner
  and review: a 420 px right side panel (`pa-side`); >= 700 px a centred panel; phones a bottom sheet.
- **Online route** `POST /api/ai/prep-teach` (`functions/api/ai/_prep-teach.js`): sign-in (401), `checkQuota` type
  "prep" (breaker, rate), `gateAndCount("prep_tutor")` = the existing MaiK Token rules (free daily MT allowance, then the
  prepaid balance, only while `AI_COST_CAP_ON` = 1; `prep_tutor` daily count 0 = unlimited by owner decision), one
  Gemini call (`PREP_TEACH_MODEL`, default `MODEL_HARD_DEFAULT`), one usage record `prep:teach`. 429 `ai-cost-cap` opens
  the app's "MaiK Tokens are used up" sheet (pro-paywall.js). Response carries `usage.mt` and `wallet`; the sheet shows
  "Used about N MaiK Tokens" (and the balance when the cap is on). About 70 MT a typical ask, under 200 worst case.
- **Device check** (`deviceVerdict`): today the llama plugin's total memory (7 GB or more = capable; iOS and Android) and
  the Android version from the user agent (12+); with the next store build `@capacitor/device` 8.0.3 (package.json) adds
  the model identifier, matched against `prep/device-capability.json` (52 Apple rows, ids UNVERIFIED, conservative), else
  the rule "iPhone major id >= 16". Feature-checked: without the native plugin the memory rule decides.
- **MaiK lines** `prep/maik-lines.json` (108 approved lines, 3 per subject + 3 per branch): one per app session after a
  set of 5+ answered (`st.mlShown` + sessionStorage) and on the lesson finish card, never in mocks or battles; rotation
  `store.ml[subject]` (synced). `pickLine` / `setSubject` in prep.js PURE.
- **Balloons** (`prep-motion.js` `balloons()`, WAAPI, transform and opacity): milestones only (level-up, new rank +2,
  streak 7/30/100/every 100 from 200, question milestones, first mock, first finished day plan), at most one a day except a
  level-up; `store.cel { day, keys }` (synced) so none fires twice. 7 balloons, 9 on cards wider than 600 px; none under
  reduced motion (the chip says it). Confetti stays for wins, sets at 70%+ and only the first lesson of the day (`data-cf`).
- Retired: the "AI-generated educational content" deck label (prep-decks.js) and the old supported-phones text
  (maik-models.js DEVICE_SUPPORTED now states the owner's cut-off, no "AI").
- Tests: `test/prep-ask.test.mjs`, `test/prep-teach-server.test.mjs`, headless `test/run-prep-ask-ui.mjs` and
  `test/run-prep-ipad.mjs`.

## Store
localStorage `smd_prep_v1`: `{v, cards, conf, days, mod:{t,ok,last}, bm, rep, exam, last, dl, hid, mt, goal, mh, ls, lsp, pl, pt, ra, fc, ask, cel, ml}` (`ask`/`cel`/`ml`: Ask MaiK choice, celebrated milestones, MaiK line rotation) (`ls`/`lsp`: Lessons;
`pl`/`pt`/`ra`: Plan; `fc`: Cards). FSRS deck key
`p:<module>` (module cards `p:<module>:c`, Layer C decks `p:deck-<id>`). `hid` is the auto-hidden list, refreshed at most every 6 hours.
Today's plan counts questions only: its "due reviews" and "new questions" skip card keys `p:<module>:c:<cardId>`
(`isQ` in `prep-plan.js`); cards due show on the home "Cards due" row, not as a plan item (yet). Readiness retention
still reads cards and questions together (`recall()` over `p:<module>`).

## Tests
`test/prep-app.test.mjs`, `test/prep-build-bank.test.mjs`, `test/prep-server.test.mjs`, `test/prep-core.test.mjs`,
`test/prep-generate.test.mjs`, `test/prep-layerc-e2e.test.mjs`, `test/prep-create.test.mjs`, `test/prep-teacher.test.mjs`,
`test/prep-tools.test.mjs`, `test/prep-explain.test.mjs`, headless `test/run-prep-explain-ui.mjs`, `test/prep-lessons.test.mjs`, `test/prep-plan.test.mjs`, headless `test/run-prep-plan-ui.mjs`, `test/prep-flash.test.mjs`, headless `test/run-prep-flash-ui.mjs`, `test/edge-start-mcq.test.mjs`, headless `test/run-prep-lessons-ui.mjs`, headless `test/run-prep-create-ui.mjs`, `test/run-prep-arena-ui.mjs`, `test/prep-nudges.test.mjs`, headless `test/run-prep-nudges.mjs` and `test/run-prep-ui.mjs` (real app + fixture bank in `test/fixtures/prep/`;
Chromium at `/opt/pw-browsers/chromium` by default, `CHROME=` to override).

## Bank v1 mapping (2026-10-06)
Gemini mapping (`prep-classify.mjs --per 10`, all 19 MBBS subjects, $16.11 estimate) scored 96.7% on the 120-item
Anatomy sample (--per 25 scored 93.3%, so 10 was kept); the built bank agrees 92.5% (plan target 90%). The builder
prefers confident Gemini answers; embeddings are only the fallback, so bge-small (default pin) is used for them.
`prep/build/embed-*.json` and `llm-*.json` are committed (owner rule after a worktree cleanup deleted them); the
`vec-*.npy` caches are not.

## Gotchas
- **"Learn this module" must open the module's own lesson** (owner bug 2026-11-12, `?v=prep140`). The links index
  (`tools/prep-links.mjs` `subjectLesson`) can give a module that HAS its own lesson the subject rapid-review lesson
  (`med-mixed`) as its `lt ev 0` fallback, so Q-SYY-89K-M86 (son-natural-products, Anthracyclines) opened "Mixed
  practice: high-yield medicine review". `prep-reason.js` `routeFallbackLessons` now re-points every fallback lesson
  at the module's own lesson from the live lesson index (`ownLessonIn`: key === mid, else first `module === mid`);
  item pipeline lessons and lessons already in the module are kept; with no own lesson the row is subtitled with the
  real lesson title instead of the module name. Test: `test/prep-reason-module-lesson.test.mjs`. The builder already
  prefers an own lesson (`own: k === mid`), so the published shard likely predates the module's lesson: a links
  rebuild + publish (owner's Mac, needs the bank and Cloudflare token) refreshes the data side.
- **MedMCQA "rt" repair needs guards.** Building the repair vocabulary over every subject attests rare words
  ("RTIs", "tort", "arts"), and the unguarded Tokós repair turned "is" into "rtis" in about half the questions.
  `REPAIR` in `prep-build-bank.mjs` (ratio guards + keep list) fixes it; Tokós calls `buildRepair` without options
  and is unchanged.
- **MedMCQA subject labels are noisy.** About a fifth of "Anatomy" items are pathology or medicine. `planMoves`
  moves an item to another subject's module when its own best cosine is under 0.62 and another subject's beats it
  by 0.03 (needs `prep-embed.py` output with `x`).
- **Auto-hide is 3 separate reporters**, not the plan's "3% of attempts": the server never sees attempts.
- **`/api/` in UI tests:** `test/serve.mjs` proxies `/api/*` to a live host. The UI test points the bank and the
  hidden list at fixtures (`SMD_PREP_BANK_API`, `SMD_PREP_FLAG_API`) and answers the report API inside the browser.
- Practice uses FSRS (due, then new); once everything is seen and nothing is due it becomes a random set. A timed
  test is always a random draw.

## Radiology NEET-SS pilot (2026-10-08, branch `feat/prep-radiology-ss`)
Plan and results: [[plans/PrepNucleus-RadiologySS]]. Subject `ss-radiology` (code `srd`, 12 sections, 19 modules) in the
NEET-SS tab (branch `ss-medicine`, behind `smd_prep`). New taxonomy field `bank` (app `bv`): this subject reads
`prep/bank/v6/ss-radiology/index.json` and `/api/prep/bank/v6/ss-radiology/...` while every other subject stays on the
global version (`prep.js` `bvOf`). 29 questions in R2 `prep-bank/v6/ss-radiology/` (26 image items, 3 scroll stacks).
- **Client:** `prep-rad.js` (`window.PREP_RAD`, optional in `prep-loader.js`, data-act `rd-`): scroll-stack viewer for
  `stack: { id, n, base, w, wl, ar, lbl }` (slices `<base><window>/<NNN>.webp`), drag, wheel, keys, scrubber, window
  switch, enlarge with pinch zoom, preload outward, cine only on request. Item images with a "/" in the name are bank
  paths (`prep-pyq.js` `imgUrl`).
- **Route:** `functions/api/prep/bank/[[path]].js` `RAD_RE` (img and stack files, immutable).
- **Tools (dev only):** `tools/prep-rad.mjs` (Open-i search, Europe PMC licence check and case text, fetch, Batch gen +
  review, Haiku vote inputs, finalize with credits), `tools/prep-rad-stack.py` (TCIA CC BY series to windowed WebP
  stacks), metadata in `tools/prep-rad/` (targets, stacks with licences and DOIs, verifier votes). Data outside git in
  `~/prep-data/rad/`. Credits in terms.html section 31 only.
- **Tests:** `test/prep-rad.test.mjs`, `test/prep-rad-viewer.test.mjs`, `test/run-prep-rad-ui.mjs` (fixture
  `test/fixtures/prep-rad/`; `REAL=~/prep-data/rad/out` runs on the real pilot output; `SHOTS`, `PN_LIGHT`).
- **Gotchas:** Arena's `NEET_SS_SUBJECTS` does not include `ss-radiology`. Files under v6 are add-only like any bank
  version; a changed module file needs a new name or version once the subject is live.

## Subject screen, Learn, exam once (2026-10-09, prep33)
- **Exam asked once.** Onboarding's exam step has no Skip; the choice lives in `pl.exam` (synced) with `exam` as the tab.
  Home has no exam tabs any more (they stay only if prep-plan.js is missing); it shows a Settings row ("Exam: X ·
  plan and reminder", `data-act=p-settings`) that opens the Your plan sheet, the only place to change it. Exams: NEET-PG,
  INI-CET, NEET-SS, INI-SS (tab neet-ss, no own mock pattern), USMLE, FMGE. Tests switch with `PREP._host.setExam(id)`.
- **Subject actions** are one block `.pn-subacts` (a direct child of `#pnSub`, so the column's width and auto margins):
  Practise, Learn, Start with last settings. The old `.pn-subgo { margin: 4px 0 2px }` overrode the auto margins and
  left-aligned the button in a column wider than the content (owner iPad screenshot 2026-10-09).
- **Learn.** `PREP_LESSONS.subjectButton` adds Learn when a module of the subject has a lesson (`subjectLessons`);
  `l-subject` opens the subject's lessons grouped by module. The module screen's slot is headed "Learn".
- **Overlay counts.** `prep/bank/overlay-counts.json` (tools/prep-overlay-counts.mjs, rerun after an overlay upload) gives
  `t.ov`; `countFor` = bank count + overlay items, so Radiology and Medicine counts match what practice draws.
- **ss-radiology v8 counts are real:** radmax items went mostly to cardiac, abdomen, MSK and anatomy; neuro, head and neck,
  chest, breast, IR, nuclear and physics hold 2 to 10 items each (targets 40 to 80). Content gap, not a cache bug.
- Test: `test/run-prep-subject-ui.mjs` (390, 820, 1180; alignment within 1 px, Learn, exam once), `test/prep-subject.test.mjs`.

## Strict per-question clock, review filters, saved practice sets (2026-10-09, branch `fix/prep-q-timer`, prep36)
- Owner bug: with 30 s a question, going to the next question and back restarted the clock at 30 s. Now (prep.js
  `qcNew`/`qcShow`/`qcPause`/`qcLeft`/`qcTick`/`qcNext`, `r.qc` on the run) each question has one budget, spent only while
  it is on screen (the question grid, a screen pushed over the runner and an answered practice question stop it), never
  reset. Counting is by timestamps, so background time counts on return (`visibilitychange` runs a tick at once). At 0 the
  question locks for the rest of the set (practice and timed test alike): options disabled, "Time up" note, grid cell
  dashed + "time up" label, a practice question is recorded unanswered (-1, like a timed test at the end), and the set
  moves to the next open question (else the first open earlier one, else it finishes). Whole-set timers unchanged.
- Result review: filters All / Wrong / Correct / Skipped (or Time up) / Bookmarked with counts, Wrong by default when any
  (`reviewSplit`, `reviewDefault`); "Practise the missed (n)" and "Practise all again (n)".
- Saved practice sets: every set started from the practice setup sheet (module, subject, custom, mistakes, bookmarks) or
  the old custom module screen is saved on finish in `s.ps` (synced map in prep-sync MAPS) as ids + answers only
  (`psPack`; PYQ and own-deck items are left out because they cannot be reloaded by module), at most 20 sets / 200
  items, expiring 7 days after creation (`psPurge` on load). Home lists "Your practice sets" (`psopen`): reopens on the
  result (`psUnpack` from the module files); "Practise all again" updates the same set and keeps its expiry.
- Tests: `test/prep-qclock.test.mjs`, `test/prep-review.test.mjs`, `test/run-prep-setup-ui.mjs` (fake Date.now clock:
  no reset on revisit, grid pause, lock + auto-advance, locked revisit, background catch-up; review filters, saved set
  reopen, re-practise, expiry purge).
## Radiology lessons from the owner's four PDFs, set "radbook" (2026-10-09, branch `feat/prep-radlessons`, prep35)
- Owner: "Learn lessons don't have X-rays; make the whole notebook into chapter-wise lessons with images." Built by
  `tools/prep-radbook.mjs` (+ `tools/prep-radbook-blur.py`, `test/prep-radbook.test.mjs`). Private data and every
  output live in `~/prep-data/radnotes/book` (backup `gs://<prep-batch bucket>/private/radlessons/`); no PDF text in git.
- Spine: the long-case book (RDN11, printed, data tables and figures); the two notes books and the anatomy true/false
  book are merged into the same system order (`CHAPTERS`). NEET-SS passes over the notes chapters cover the srd-*
  modules the long-case excerpt does not reach (brain, head and neck, chest, kidney, breast).
- Pipeline: F1 figure check (Gemini, image attached: kind, clear, what it shows, identifiers, third-party marks) ->
  O1 outline per chapter window (topics as page ranges + module + figure ids) -> L1-L4 (gen with figures, code gates,
  blind self-check, one redo, re-check) -> Q1 quiz pick (up to 3 live item ids of the lesson's module; radmax items
  excluded since the set moved to radmax2) -> two Haiku votes per figure use (doubt drops the figure, not the step) ->
  identifier blur (hand boxes, checked by eye before/after) -> assemble -> upload.
- R2: lessons `v1/lessons/radbook-<order><seq>-<slug>.json` (the key order keeps chapter order inside a module),
  figures `v1/lessons/media/rb-<figid>.webp` (existing STUDY_RE route, no route change), index `v1/lessons/index.json`
  rebuilt from the live copy: the 50 `set: "radnotes"` entries are superseded (their files stay in R2), radbook
  entries carry `module` and `set: "radbook"`.
- Client: `prep-lessons.js` `warm()` fetches every figure of a lesson when it opens (lessons opened once keep their
  X-rays offline through the one-year immutable cache); `lessonImages()` pure helper.
- Not covered (no source pages): rad-radiation-protection, rad-interventional, rad-nm-scans, rad-nm-principles and the
  radiotherapy modules (teletherapy, brachytherapy, toxicity, clinical-rt); srd-physics keeps its own lesson.

## Create deck overhaul: 50 a deck, page picker, decks that last (2026-10-09, branch `feat/prep-create-v2`, prep37)
Owner request 2026-10-09 (with his answers). Layer C contract otherwise as [[plans/PrepNucleus-LayerC]].
- **Caps:** 5 new decks a day, 30 a month (server `prepCaps`: `PREP_DECKS_PER_DAY` 5, `PREP_DECKS_PER_MONTH` 30; client
  `DAY_CAP`/`MONTH_CAP`, every message and the settings line). Month 30 is the lead's default, the owner may change it
  (env vars, no code change). Calls a day `AI_MODULES.prep.daily` 95 -> 300 (= `MAIK_DEVICE_DAILY_CAP`). Per-deck token
  cap 200k -> 600k (`PREP_DECK_TOKEN_CAP`). New server guard: 60 accepted questions a deck (`PREP_DECK_Q_CAP`, review
  passes plus image questions, KV deck record `q`) -> 429 `deck-full` on mcq/imcq.
- **50 a deck, 10 at a time:** `roundTarget(count)` = min(10, 50 - count). A round now asks for as many facts as it
  still wants (10, not 14), split into batches of at most 7 under the same ceiling `ceil(target x 1.4 / 7)`; failed facts
  get their one regeneration. So a round makes at most its 10 and a deck never passes 50. With images waiting, up to 5 of
  the 10 are image questions (`IMG_PER_ROUND`); the other chosen images wait in `prep-imgs` with `pend: 1` and
  `m.imgPend` for the next round.
- **Deck screen (a module):** Your decks rows open `renderDeck`: questions "N of 50", answered, accuracy (`store.mod
  ["deck-<id>"]`), due; rows Questions (setup sheet, timer, review, Ask MaiK through the shared runner), Timed test,
  Flashcards; "Make 10 more" with "N of 50" and the MaiK Token estimate; Continue when a round was cut off; Delete.
- **Create steps:** Source (paste or PDF) -> Pages (PDF only) -> Settings (exam NEET-PG / INI-CET / NEET-SS / USMLE,
  FMGE decks use the NEET-PG profile; difficulty Exam mix / Easy / Moderate / Hard sent as `mix.dl`; name; own-material
  check; MaiK Token line; caps line) -> scrub check -> progress. Progress shows the real count "N of 10 questions ready"
  and a live stage list (no percentage).
- **Page picker:** after a PDF opens. A PDF of 60 pages or fewer starts with every page picked, a longer one with none
  (never a silent "first 60"). Virtual grid (`gridWindow`: only rows in view plus 2 either side; ResizeObserver relays
  out on rotation or the app's text zoom), thumbnails rendered one at a time on demand (`renderThumb`, at most 240 kept),
  tap to pick, "Select a range" (first tap, last tap), typed ranges ("120-160, 175"), Clear, "N of 60 selected", and a
  refusal in words for anything past 60 (`selToggle`/`selRange`/`selFromSpec` refuse the whole change). Cell labels
  read "Page 3 of 500" (emoji-icons strips a bare "Page 3").
- **MaiK Tokens:** `usage.mt` (inrToMt of the call) and `wallet { balanceMt, costCapOn }` on every prep-generate reply,
  like Ask MaiK; module stays `prep` in `gateAndCount` (feature `prep:<op>`), so with `AI_COST_CAP_ON` a spent allowance
  is 429 `ai-cost-cap` (was mislabelled daily-calls). Owner: the cap stays OFF until 2026-11-01, so MT is recorded and
  shown, never blocking. The estimate before "Make 10" is the deck's own average per round (`m.cost.mt / m.rounds`),
  else 4,500 MT; the result says what the round used.
- **Resumable:** the running round lives in the manifest (`m.run`, saved after every step); a round cut off (offline,
  timeout, app closed) shows Continue and resumes at the op that failed (same idem, so a lost answer is a free replay).
  Coming back to the foreground resumes offline/timeout stops by itself.
- **Why decks were erased (root cause) and the fix:** `prep-decks.js` header. (1) A failed IndexedDB open (iOS WebKit
  drops its storage process in the background; the next open can fail once) switched the file to an in-memory store
  for the session, silently: the list came up empty and decks made then were lost on close. Now a failed open retries
  once, a dropped connection (onclose, InvalidStateError) reopens, memory is used only where IndexedDB does not exist
  (`durable()` false, said on screen). (2) Storage was best effort: `navigator.storage.persist()` is asked now. (3) A
  reinstall or new phone starts empty and nothing was kept elsewhere: every deck is mirrored to the app's files on native
  (`@capacitor/filesystem`, already in package.json, Directory DATA, `prep-decks/<id>.json`, whole deck with images and
  source) and backed up encrypted to the account (`/api/prep/decks`, D1 `prep_decks` + `prep_deck_keys`, migration
  `prep-arena-worker/migrations/0004_prep_decks.sql`; AES-GCM under HKDF(uid, per-user salt, "prepnucleus-decks-v1");
  payload = manifest, questions, cards and unused facts with only their cited sentences; no file, no images, no other
  page text; title scrubbed; 512 KB a deck, 120 decks). `restore()` on Your decks brings back missing decks: files first,
  then the account; deleted ids are remembered (`smd_prep_deck_del`) and deleted on the server too. A restored deck has
  no source on the phone (`noSrc`): its unused facts send `quote` instead of `sents`; image questions without their
  picture are left out of practice. Not causes (checked): OTA (capacitor-updater keeps the origin), sign-out (no wipe
  listener for prep).
- **Tests:** `test/prep-create-rounds.test.mjs` (caps agree, 10 at a time to 50, images per round, resume, MT, page
  cap, virtual grid), `test/prep-decks.test.mjs` (route on node:sqlite, payload, storage in a vm window with
  `test/fake-idb.mjs`: retry, reopen, mirror, backup, new-phone restore, evicted-store restore, delete),
  `test/prep-generate.test.mjs` (5/30, 300 calls, deck-full, MT, ai-cost-cap), headless `test/run-prep-create-ui.mjs`
  (steps, 500-page picker, cap, 10 at a time to 50, deck screen, restore after IndexedDB is cleared; SHOTS at 390, 820,
  1180 dark and light; deletes its Chrome profile).

## Native feel, one image viewer, real figures only (2026-10-09, branch `fix/prep-native-feel`, prep38)
Owner bug report (iPad screenshot): a deck question showed a whole page of notes as its "image" ("Based on the table
provided in the image..."), tap to enlarge was stuck, and screens jumped up on every tap.

**Shared image viewer: `prep-viewer.js` (`window.PREP_VIEWER`).** The one full-screen viewer for every enlarged image.
Use it for any new image surface (interactive lessons included); do not write another zoom.
- `PREP_VIEWER.open({ src, alt, caption, from, onClose })` opens it (mounted in `.pn-root`, else `document.body`).
  `from` gets focus back on close; `onClose` runs once however it closes.
- `PREP_VIEWER.close()` -> true when one was open. `prep.js back()` calls it first, so Escape and Android back close it.
- `PREP_VIEWER.isOpen()`; `_state()` -> `{ s, x, y, dy }` and `_pure` (gesture maths) for tests.
- Gestures: pinch 1x to 5x around the pinch point, pan with edge limits (rubber band past them), double tap 2.5x at the
  tap / back to fit, swipe down at fit to close, trackpad pinch (ctrl + wheel), keys (Escape, + - 0, arrows), and 44 px
  zoom out / level (fit) / zoom in buttons. All transform on the image; pointer coordinates are divided by the app's
  html zoom (home.js text size), so maths is in the stage's CSS px. CSS: the `.pv-*` block at the end of `prep.css`.
- Wired: PYQ / deck / explanation images (`prep-pyq.js zoomOpen`), lesson figures (prep.js `lessonZoomToViewer`: the
  lesson's own `#pnZoom` paint is hidden and shown in the viewer; closing it presses the lesson's `l-unzoom`, so
  `prep-lessons.js` needed no change). The radiology slice stack keeps its own enlarged mode (drag = slices).

**App shell (prep.js `paint`).** Root cause of "pages go up on clicking": every paint replaced the overlay, so the body
was new (scrollTop 0) and then `focus()` scrolled to the focused element. Now a repaint of the same screen keeps the
scroll position (set before the frame), a push starts at the top, back restores the position kept per stack depth, a
new question starts at the top, focus uses `preventScroll`, and a push or pop keeps the leaving body as `.pn-ghost` for
a 200 ms cross-fade (no empty frame; ids stripped; prep-motion ignores it). A fresh answer glides just enough to show the
verdict when it starts below the fold. `html.pn-open` (set on open) stops the document scrolling under the overlay;
`.pn-body` is `overflow-x: hidden` (overflow-y auto alone made x scrollable too), bars are `touch-action: none`.

**Deck images are figures only (`prep-source.js`).** An image covering 55% or more of its page is a page scan and never a
candidate; `scanPages` + `figureRegions` look inside a scan for a picture-like region (dense blocks, then
`classifyPixels` = picture) and find none on a page of text. Embedded images under more than 40 characters of the page's
text layer (OCR'd scans) are out. Every cut is classified from its pixels (`classifyPixels`: picture / diagram / text /
blank; text = lines in bands, a flat fill is text on a box) and only pictures and diagrams (scan regions: pictures) are
kept. Server (`functions/_prep-core.js`): imcq schema now says `kind` first (`IMG_KINDS`); text, table, chart, other ->
no question (`skipped: "not-figure"`); `imageStemReads` drops any stem or key that asks to read the image
(`"reads-image"`); the prompt forbids it. Old deck items whose stem reads the image are left out when practised
(`prep-create.js readsImage`). Fixtures: `test/fixtures/prep-figures/make-pdf.mjs`.
Tests: `test/prep-figures.test.mjs`, `test/prep-viewer.test.mjs`, `test/prep-imcq.test.mjs`, headless
`test/run-prep-feel-ui.mjs` (navigation scroll per frame, sideways overflow at 390/820/1180, viewer touch gestures via
CDP `Input.dispatchTouchEvent`, deck crops on the six fixture pages).
Real-device checks left: pinch and swipe-down feel in iOS WKWebView and Android WebView, rubber band of the overlay on
iOS, keyboard over inputs.

## Native feel pass 2: patch, never rebuild (2026-10-09, branch `fix/prep-native-feel2`, prep39)
Owner iPhone screen recording after OTA v244: in the "Set up practice" sheet every chip tap jumped the sheet to the top,
a scroll bar showed on its edge, scrolling stuttered, and it opened on "Incorrect before (0)" with Start disabled.
Headless Chrome never showed it. **Verify feel in WebKit**: `test/run-prep-webkit-ui.mjs` (Playwright WebKit, iPhone 15
profile, real touch taps; serves the repo through a route on `https://prep.test` because index.html's CSP upgrades
`http://localhost` in WebKit; service workers blocked so routes apply; `FRAMES=<dir>` saves a frame strip).
Root causes and fixes:
- **Rebuilds.** `prep-setup.js draw_()` set the whole sheet's innerHTML, so `.su-body` (the scroller) was a new node at
  scrollTop 0. Same class of bug in `paint()` for every inner scroller (a subject's filter row lost its sideways
  scroll). Now `PREP_DOM` (prep.js): `patch(el, html)` morphs the live tree (same tag + id + `data-key` at the same
  place = same node; attributes/text updated; a focused input keeps its value; nodes with `__pnKeep` such as motion
  sparkles, confetti and the lessons' Learn button are left alone). `paint()` patches when the screen key and view are
  the same and nothing navigates; the setup sheet, the plan settings sheet, the Ask sheet (same view) and the sync box
  patch too. Code that wires a node after a paint must use `PREP_DOM.on(el, site, type, fn)` (binds once, swaps the
  handler) or guard itself (`bindRunSwipe` uses `body.__pnSwipe`), else a surviving node gets a second listener.
- **The tapped chip stays under the finger** (`prep-setup.js anchored`): the scroller moves by however far the chip
  moved. The three timer panels share one grid cell (`.su-tstack`, hidden ones `inert`), so switching the timer never
  changes the sheet's height (at the bottom a shorter panel clamped the scroll).
- **Stutter.** The sheet scroller had a CSS mask (WebKit paints masked scrollers on the main thread): now a sticky fade.
  The sheet drag's non-passive `touchmove` sat on the whole overlay (iOS then waits for JS before every scroll): now on
  each `.pn-sheet-wrap` (armed by a MutationObserver), marker `wrap.__pnTouch`.
- **Scroll bars.** `scrollbar-width: none` + `::-webkit-scrollbar { display: none }` for everything in `.pn-root`/`.pv`.
- **Page behind.** Scrim and the setup sheet's head and action bar are `touch-action: none` (a drag there pans nothing).
- **Defaults.** `PURE.fit(lists, sel, ctx, rows)` after the pool loads: a chosen option with 0 questions opens its row
  (All; Mix for difficulty), row by row. Options with 0 questions are `disabled` (faded, no press); arrow keys skip them.
Not verifiable here: real finger scrolling and momentum (Playwright mobile WebKit has no wheel or touch drag; the suite
scrolls in steps), the WKWebView rubber band, and the iOS scroll indicator itself. No iOS simulator runtime is installed.
## Interactive lessons + image-rich radiology lessons (2026-10-09, branch `feat/prep-interactive-lessons`, prep41)
Owner 2026-10-09: radiology lessons "don't have images as much as needed ... make it interesting, interactive and the
best way of learning."
- **Reader (`prep-lessons.js` + `prep-lx.css`, loader CSS list):** new optional parts, all drawn from data:
  spot the sign (`vis.spot { q, box [x,y,w,h] 0..1, label, why }`: tap on the image, hit = in the box or within 4%,
  miss ring, second miss or "Show me" reveals), labelled figure (`vis.marks [{x,y,label}]`: numbered points, tap a
  number or Show all, a key list under it), compare (`vis.pair { src, alt, tag, tagA, why, ar }`: a clip-path slider
  when both shapes are within 12% (`sliderPair`), drag with pointer capture, range input for keys, Show buttons as the
  single-tap alternative; else side by side, each enlarges), quick check (`step.qc { q, o, a, why }`, true/false when
  o is ["True","False"]; one tap, in-place feedback), classic signs deck (`lesson.cards [{f,b}]`, flip cards, a page
  after the steps) and key points (`lesson.keys`, the last page, with the score and best streak). `vis.ar` reserves the
  figure's shape (and sizes the stage on landscape iPad so overlays stay aligned: never object-fit an overlaid img).
  XP: 10 a step + 5 a right answer (first finish only). Pages = steps + cards + keys (`pages()`).
- **Fallback:** a file with every new part still passes the old `checkLesson` (figures stay kind "image"), and
  `tidyLesson()` drops any malformed optional part instead of failing the lesson. Revised lessons ship at
  `v2/lessons/<key>.json` and their v1 index entry gets `"r": 2` (same key, progress kept); older readers ignore `r`
  and keep their v1 copy (files are cached forever per path).
- **Viewer:** `l-zoom` calls `window.PREP_VIEWER.open({ src, alt, caption, from })` when the shared viewer is loaded,
  else the reader's own enlarge (now for any figure, the second image of a compare included).
- **Data (`tools/prep-radlx.mjs`, private data `~/prep-data/radnotes/lx`):** pool (the book's figures for the topic,
  the strict vote's dropped uses back in as candidates, licensed Open-i / Commons figures when the book has fewer than
  4 spare; licence from the article's own <permissions> or Commons extmetadata) -> plan (gemini-2.5-flash, images
  attached, one request a lesson) -> code gates -> two Haiku votes per element with a lesson rubric (labels and arrows
  on a figure are fine; refuse only wrong for the step, unreadable, identifiers or third-party marks; overlays checked
  on the figure with the box or numbered dots drawn) -> assemble -> upload (SHA-verified over the route).
- Tests: `test/prep-radlx.test.mjs`, `test/run-prep-lessons-ix-ui.mjs` (fixture `test/fixtures/prep-lx`, synthetic
  shapes; W=390|820|1180, PN_LIGHT=1). `test/serve.mjs` serves fixture lesson media immutable like the bank route so
  the offline check sees the real HTTP cache.
- **Run 2026-10-09 (results):** 340 radbook lessons revised (v2 files, `r: 2`). Images 350 -> 982 (lessons with 3+
  images 39 -> 207; with none 144 -> 46, mostly anatomy lessons from the true/false book, which has no figures);
  interactive elements 0 -> 1,234 (222 spot, 118 label sets, 15 compares, 577 quick checks, 302 sign decks; 325 lessons
  with 2+); 163 figure steps added; 306 figure uses the strict vote had dropped came back under the lesson rubric.
  Licensed figures: 12 Open-i case-report figures (11 CC BY 4.0, 1 CC BY 3.0), credited in terms.html; Commons gave
  none that passed. Animal and veterinary study figures are excluded in code (`ANIMAL`), hand vetoes in
  `<dir>/veto.json`. Spend $4.83 (plan gemini-2.5-flash $2.21, locate $2.62). Lesson: the plan request's own boxes
  were wrong (laterality, guessed round numbers); a detection-only request per image (`locate`) fixed them, so keep
  the two stages separate.

## Interactive + image pass on the 334 Crack the Core lessons (2026-10-09, branch `feat/prep-ctc-interactive`, prep42)
- Same pipeline as the radbook run: `node tools/prep-radlx.mjs <stage> --ctc` (book dir `~/prep-data/radnotes/ctc/book`,
  work dir `~/prep-data/radnotes/ctclx`). New in the tool: `--ctc`, a both-voters-say-wrong drop of a kept book figure
  (`no`), `PREP_PLAN_MODEL` / `PREP_LOC_MODEL` overrides, `--reverse` plan runner that skips planned lessons, and
  more brand words in `BAN` (prometheus, lionhart, crack the core, gamesmanship). `ANIMAL` now also catches calf,
  calves, heifer, goat, caprine, lamb (a calf case report had slipped through).
- **Results:** 334 lessons revised (all `r: 2`). Images 265 -> 713 (lessons with 3+ images 19 -> 132; with none
  168 -> 64); interactive elements 0 -> 1,046 (138 spot, 45 label sets, 14 compares, 545 quick checks, 304 sign
  decks, 333 key point pages); 317 lessons with 2+ interactive parts. Licensed figures: 34 Open-i (CC BY 4.0,
  3.0, 2.0) and 2 Commons (CC BY 4.0), merged into the terms.html "Radiology lesson figure credits" list.
- Hand fixes: `ctclx/veto.json` drops a teratoma image reused in the hydrometrocolpos lesson and a clinic stock photo
  from Commons; lesson 650692 step text corrected (tardus parvus is seen downstream of a stenosis). Veto keys are the
  full lesson id with its slug.
- Spend $4.04 (plan $2.58 across gemini-2.5-flash and gemini-3.6-flash, locate $1.46); votes by Haiku subagents.

## Ask MaiK is a short chat + the MaiK AI mark (2026-10-09 evening, branch `feat/prep-maik-chat`, prep43)
- After the first answer the Ask MaiK sheet has a follow-up box. Each doubt goes the same place (on this phone via
  `PREP_TEACHER.localGenerate`, or online `POST /api/ai/prep-teach` kind `chat`) with the same grounding, the newest 6
  turns (4 on the phone) and an extractive summary of older ones (`prep-teacher.js chatContext`, caps `CHAT_LIM`),
  and the same check against the grounding only. MaiK Tokens show under every online answer.
- 10 student messages per thread (the first ask counts); then "Continue this in MaiK Assistant" opens the main MaiK
  (home.js `SMD_askMaikHandoff`) with the set title as topic and a short summary + "My next doubt: " typed in.
  "Not covered" answers offer the same hand-off at once; a failed answer offers Try again (not a new message).
- Threads: per item (`threadKey`: MCQ id, step/card text), in memory and localStorage `smd_prep_ask_v1`
  (`pruneThreads`: 12 threads, 24 turns, 1,200 chars, 7 days). A started thread reopens (no new call); the place
  choice rule is unchanged ("Don't ask again" still skips the question).
- Server `functions/api/ai/_prep-teach.js`: kind `chat` { base, ground, turn 1..10, messages [{r:u|m,t}] (<= 8, user
  <= 400, MaiK <= 1,200, total <= 4,000, last is the student's), summary <= 800, idem }; every string `prepScrub`bed;
  turn > 10 = 400 `turns`; size = 413; `CHAT_SYSTEM` (same text as the client); one usage record per call, feature
  `prep:teach-chat`, counter `prep.teach.chat`.
- Tests: `test/prep-ask-chat.test.mjs`, `test/prep-teach-server.test.mjs` (chat part), `test/run-prep-ask-chat-ui.mjs`.
- Icon: see vault/modules/MaiK.md "MaiK AI mark".

## Release-readiness QA (2026-10-10, branch `fix/prep-ready`, prep44)
- **Ask MaiK reads structured explanations.** Items with bank v5 `x` (key, notes, others, pearl) and an empty `exp` were
  grounded on the stem alone and the fallback said "No explanation is stored" under a question that showed one (live
  sur-wound-healing: 40 of 245 items). `prep-teacher.js` `expOf` / `kpOf` / `reasons` now read `x` exactly as the
  question screen does (markdown made plain); old `*` bullets become lines and stray asterisks go.
- **Search in ss-radiology.** Bank v6 to v10 shipped no `search.json`, so search showed "needs a connection". On a 404
  `prep.js loadSearch` builds the same index from the subject's module files (`buildSearch`, flagged items out).
- **Bank route.** A failed R2 read is a 503 `bank-unavailable` (no-store), never a 404 (a 404 overlay is remembered as
  empty for the session); HEAD is answered like GET (it fell through to index.html with a 200).
- **Tests.** Lesson KB gate: `kbGrounding` puts a named doc's first (summary) sentence first and keeps repeated sentences
  once (KB v2 #1414 grew breast_cancer.json past the 1,400-word cut). Node 22 (CI): server mocks in
  prep-nudges.test.mjs moved above the first test (a mock.module made while a test runs is undone with it); the sprint
  assertion only applies in IST. run-prep-ask-ui waits for the sheet's open animation before measuring.

## Release-readiness round 2 (2026-10-10, branch `fix/prep-ready2`, prep46)
- **Image items no longer give the answer away.** All 137 live image items (ss-radiology bank, overlay sets radnotes and
  radmax3) were read with their images (OCR plus a visual pass). 47 stems were rewritten so they keep the clinical
  context but no longer name or describe the answer finding (answer keys, options and explanations untouched; reviewed
  stems kept privately in `~/prep-data/rad/ready2/stem-edits.json`, not in git). Two radnotes figures had the answer
  burned in ("Acute SDH", "Target sign"): cleaned copies `img/radnotes/rn-n2-p090-3-nl.webp`, `rn-n2-p057-2-nl.webp`.
  Image file names carried the diagnosis (`rad-moyamoya-pmc...webp`): ss-radiology **bank v11** = v10 with stems
  edited and every image and scroll stack copied to neutral names (`v11/ss-radiology/img/i-<sha1 12>.webp`,
  `stack/s-<sha1 8>/`). Radiology overlays move to **radnotes2** and **radmax4** (bare image names written out in full,
  because the app resolves a bare name against `img/<set folder>/`). Tool: `tools/prep-item-edits.mjs`.
- **Search covers overlay items.** Subject `search.json` files were built from the bank only, so radnotes, radmax and
  medcov questions never matched. Rebuilt with overlay items (Radiology 3,963 -> 5,218 entries, Medicine +381,
  ss-pulmonology +5) and published as `v5/<subject>/search-<sha256 8>.json`; the bundled subject `index.json` names it
  (`search`), `prep.js searchFile` reads it (no name: `search.json`), the route accepts the name, and the old cached
  copy is dropped. ss-radiology v11 ships its own `search.json`; no app path reads a v10/v11 manifest (a v11
  manifest is on R2 anyway).
- **Run-together words.** `tools/prep-spacing.mjs` (spaces only, both halves must be known words; brands, eponyms,
  prefixes, ratios and units left alone; run-in statement lists "colourc) Gas" get their label space back). Applied to
  bank v5 `exp`, `q` and `o`: 26,548 items in 887 module files (24,255 explanations, 2,372 stems, 88 option sets),
  republished in place; `manifest.json` bytes changed for every touched subject so phones refetch cached modules.
- **Flip cards.** WebKit painted the turned-away face mirrored through `backface-visibility`; faces now also go
  transparent at the half-way point (opacity, so the back can take focus at once). Not yet seen on a real iPhone.
- **Harness note.** The round-1 "app.js:19 TypeError" is the helper removing `#accountGate` before DOMContentLoaded,
  not an app bug (the journey harness, which waits for load, sees no error).
- **Lesson figures cut at the source.** Crack the Core (620 live figures) and radbook (581) lesson media checked for ink
  or text touching the crop edge. 163 re-cropped from the private PDFs with a margin and shipped under new names
  (`rb-ctc-<id>-m1.webp`, 4 at `-m2`, 10 radbook `-m1`), e.g. `rb-ctc-p0127-1-m1.webp` now reads "Pars Nervosa" and
  "Jugular Spine". 133 changed lessons moved to a new revision path (`r` 3 or 4 in `v1/lessons/index.json`, files at
  `v<r>/lessons/<key>.json`; a lesson file is cached for good under its path), spot-the-sign boxes remapped into the
  new crops. Left: 142 drawings whose strokes run into the next drawing, 20 where the label sits under the scan's OCR
  text, 9 still partly cut, notes 1 not checked (its PDF is not on this Mac). In 6 interactions the full printed label
  the student must find is now visible (ctcbook-100001 s3, -150101 s1, -450501 s4, -600650 s0, radbook-141315 s2): owner
  to decide. `tools/prep-ctc-figs.py grow_box` adds the margin on future runs; `tools/prep-radlx.mjs indexWith` keeps a
  later revision. The radnotes and radmax cutters were not changed.

## Quiet redesign (2026-10-10, branch `feat/prep-quiet-ui`, prep47)
- Owner (iPhone screenshot, circled the glowing logo banner): "I don't want this glowing green, use dark green", plus the
  full anti-AI-slop brief. Supersedes the look of Premium UI rounds 1 to 7 above (their behaviour notes still hold).
- Tokens (prep.css `.pn-root` / `body.dark .pn-root`): dark bg `#071318`, card `#0D1D23`, s1 (elevated) `#12262D`,
  s2 `#1B333B`, edge `#233840`, text `#F0F5F5`, mut `#9AAEB4`, accent `--pn-pri` `#42CDB5` (data, links, focus, meters
  only); light bg `#F3F6F6`, card `#FFF`, s1 `#EDF2F2`, edge `#D8E1E3`, text `#0B1A1F`, mut `#4B5F66`, accent `#0E7C6B`.
  One filled colour in both themes: `--pn-fill` `#0F5C52` (deep green, text `--pn-on-fill`), used by `.pn-btn.pri`, the
  plan's Up next row, chosen chips, a selected option's letter. `--pn-pri-grad` is kept as an alias (solid), `--pn-glow`,
  `--pn-aura`, `--pn-sh-hero` are `none`, `--pn-hero*` alias the card palette. Radii 4/8/10/12/16. `color-scheme` set.
- Removed: painted sky (`.pn-sky`), brand banner (home), aurora, meteors/sparkles (`.pn-fx`), rotating light borders,
  glass/backdrop blur, tile tilt and spotlight, gradient icon squircles (icons are neutral `--pn-s1` tiles), art on finish
  cards, lobby, subject/module heads, hero bands (`hband` is a plain figure card), empty states, Pro, limit, plan and
  readiness sheets, accuracy hero, battle VS (bolt flash hidden). Confetti and balloons are retired: `PREP_MOTION.confetti`
  and `.balloons` are no-ops, `data-cele` stays as a marker and the milestone chip says it in words.
- Header: `bar("PrepNucleus")` shows the mark at 24 px beside the name: `logo-icon-96.webp` (dark green) on light,
  `logo-mark-dark-96.webp` (new, flat `#3DB8A4` recolour of the white mark) on dark (`.pn-lg-l` / `.pn-lg-d`).
- Home order: readiness card (`heroHtml`: score/100 and days to the exam as figures, one accent bar, one line; no ring,
  no chips), Today's plan with the first open task as the filled `.pl-upnext` row ("Up next"), Practise (Solve next, then
  one grouped list; two columns inside the card from 700 px), Subjects (rows with a 3 px progress line; row cards from
  700 px), Your progress (`PREP_PLAN.progressHtml`: streak, today, level + XP bar), the You group (My stats, Friends,
  Accuracy, Settings), Compete, Pro. Section eyebrows (`.pn-eb`) are hidden except the date over Today's plan.
- Scroll restore: home draws Solve next and the subject rows complete in the first paint when every index is cached
  (`known` in `renderHome`), so a back to home lands where it was left (run-prep-feel-ui).
- Motion left: screen slides, sheet spring, an 8 px rise of the feedback card with the haptic, meters filling once, the
  readiness bar fill. No lift or shake on options, no counting numbers, no home stagger.
- Tests changed on purpose: prep-app (no banner, the dark mark exists), run-prep-arena-ui (section order),
  run-prep-ask-ui (no balloon layer), run-prep-ipad (list columns), run-prep-plan-ui ("Exam in 10 days").
- Not changed: the "Share my progress" PNG (`drawCard` in prep-arena.js) still paints hero-dark and streak art.

## Owner answer-key fixes (2026-10-10, branch `fix/prep-keyfix`, prep48)
- The owner returned a corrected key for the 244 held/questioned items (radmax 57, depth 53, 3 live, medicine 46, Crack the
  Core 85). His PDF's item labels were scrambled; entries were mapped by position and each mapping checked against the stem
  (no mismatches). 211 applied, 33 held (image-dependent items, verdicts conditional on "verify before reuse", and keys that
  contradict standard teaching). Per-item changelog, held list and edits: `~/prep-data/keyfix/` and
  `gs://...-prep-batch/private/keyfix/2026-10-10/` (item text stays out of git).
- Shipped under new paths: ss-radiology **bank v12** (v11 + 121 fixed items, 2 live items patched), overlay **radmax5**
  (radmax4 + 42) and **medcov4** (medcov3 + 46); radiology and medicine `search-<hash>.json` rebuilt, overlay counts rerun.
  Staging scripts: `$CLAUDE_JOB_DIR/tmp/keyfix/scripts/` (build, patch-repo, upload, verify), built from the live R2 copies.
- `tools/prep-medcov.mjs` OUT_SET is medcov4, but its `assemble` does not rebuild the key-fix items: never re-upload medcov4
  from an assemble run; a later medcov release starts from the live medcov4 files.

## Owner answer-key fixes, round 2 (2026-10-10, branch `fix/prep-keyfix-r2`, prep51)
- The owner answered the 33 items held in round 1 ("33 verified answers", his own evidence-checked PDF). Mapped by item
  number and checked against each stem: no mismatches. 9 applied (key, option or stem per his verdict), 9 rebuilt from his
  repair notes (match items with overlapping rows turned into unique matches or single best answer), 1 dropped (104,
  duplicate of 62 by his note), 14 still held (10 image items, which his PDF keeps provisional until he sees the restored
  figure, and 4 rebuilds that need content he did not give). Per-item changelog, edits, held review PDF with the restored
  figures: `~/prep-data/keyfix/round2/` and `gs://...-prep-batch/private/keyfix/round2/` (item text stays out of git).
- Shipped under new paths: ss-radiology **bank v14** = live v13 (another agent's drop of rss-o-tgdc, published to R2 as
  v13) + 11 items, live item rm-58a3df33975a patched; overlay **radmax6** = radmax5 + 6; radiology `search-<hash>.json`
  rebuilt; overlay counts rerun. Build scripts: `~/prep-data/keyfix/round2/scripts/` (dl, build, patch-repo, upload,
  verify), built from the live R2 copies.
- The bundled v5 radiology index is the source of truth for its `search` name (round 1 did not upload
  `v5/radiology/index.json` to R2); build from the repo copy, not the R2 one.

## Owner answer-key fixes, round 3 (2026-10-10, branch `feat/prep-keyfix3`, prep56)
- The owner answered the 14 items still held after round 2 ("14 round-2 verified key rewrites"). Mapped by item number
  and checked against each stem: no mismatches. 11 applied or rebuilt (key, stem/option rewrite or new matching column
  from his repair notes), item 164 split into two questions (new id for part 2), 2 still held: 242 (his foreign-body
  reading conflicts with the figure, which is the four labelled lateral-neck diagnoses with highlight overlays; the app
  also has no option E) and 243 (his key needs NET morphology visible on the figure; not confirmed). Haiku sanity pass on
  every shipped item. Changelog, edits, cleaned figures: `~/prep-data/keyfix/round3/` and
  `gs://...-prep-batch/private/keyfix/round3/` (item text stays out of git).
- Shipped: ss-radiology **bank v15** = live v14 + 13 items (no overlay change; all items are srd- modules). Eight real
  or drawn figures ship de-identified under neutral names `v15/ss-radiology/img/i-<sha12>.webp`: re-rendered from the
  source page at 4x, margins and caption strips trimmed, an R side marker cropped, OCR plus 2x visual check, RGB
  re-encode with no metadata. Build scripts: `~/prep-data/keyfix/round3/scripts/` (dl, edits.py, gate, render, clean,
  build, upload, verify). The de-identification agent builds its ss-radiology release from live v15 as v16 (prep57+).

## Apple redesign on the owner's palette (2026-10-10, branch `feat/prep-apple-ui`, prep49)
- Owner after the quiet redesign: "Didn't like the UI. I want it lively, premium, without UI slop, classic Apple-like."
  Palette he supplied: Pastel Amber `#EFC07B`, Prussian Blue `#0F3460`, Dark Navy `#16213E`, Midnight Blue `#1A1A2E`.
  (His swatch image renders the amber tile pale green; the hex he wrote, `#EFC07B`, is what ships.) Supersedes the look
  of the quiet redesign; its structure (home order, scroll restore, no celebrations, no banner) still holds.
- Tokens (prep.css top): three layers. Primitives `--pn-c-*` (the four colours plus derived navy steps `#1F2B4D`,
  `#29375E`, `#34446F`, Prussian-hi `#13396A`, amber-lo `#E2A957`, light paper `#F3F2EE` / `#EBE9E3` / `#DEDCD4`, ink
  `#13203D` / `#556079`). Semantic tokens keep their old names so every prep-*.css file follows: dark bg Midnight, card
  Dark Navy, s1 `#1F2B4D`, text `#F5F3EE`, mut `#A9B1C7`, `--pn-pri` amber; light bg `#F3F2EE`, white cards with a
  two-layer navy-tinted shadow (`--pn-elev`) and no border (`--pn-card-edge` transparent), text `#13203D`, `--pn-pri`
  Prussian. `--pn-fill` (primary action) is amber with Midnight ink (10:1) in both themes; amber never carries text on
  light (1.7:1). New: `--pn-hero*` (Prussian moment surface, both themes), `--pn-sel-*` (selected chip: Prussian/white on
  light, Prussian-hi/amber-ink on dark), `--pn-tile-*` (icon squircles), `--pn-info` (third data series), `--pn-disp`,
  springs `--pn-spring-snap|soft|pop` (CSS `linear()` sampled from Apple response/damping 0.32/0.72, 0.4/1, 0.36/0.6).
- Component layer: "Apple pass" section at the end of prep.css. Capsule buttons (50 px), capsule chips, iOS segmented
  control (thumb + shadow), 16 px cards, 14 px options with a 2 px ring for chosen/right/wrong, 28 px sheet tops with a
  grabber, 9 px icon squircles. Presses: scale .95/.98 in 90 ms, release on the snap spring. The answer badge and a done
  plan tick land on the pop spring. Reduced motion: transforms dropped, fades kept.
- Moment cards on Prussian with the amber figure/ring: readiness (`.pl-hero`, prep-plan.css), set finished (`.pn-score`),
  lesson finish, cards finish (`.pk-end`), level card (`.pn-lvb`); they redefine the text/ring tokens locally.
- Up next is a card row led by an amber start disc (CSS play glyph on `.pl-tick::after`), not a filled row.
- Bar mark: flat amber `prep/art/logo-mark-amber-96.webp` on dark, flat Prussian `logo-mark-prussian-96.webp` on light
  (alpha of the old flat mark). MaiK mark/wordmark untouched.
- Share image (`drawCard`, prep-arena.js): Midnight page, amber mark, level on a Prussian card, amber streak words and
  calendar steps, no painted art (hero-dark/streak webp no longer loaded).
- Tests changed on purpose: prep-app (the amber and Prussian marks), run-prep-setup-ui (token prep49).

## Owner decisions 2026-10-10 (branch `fix/prep-owner-1010`, prep50)
- **Accent** stays Pastel Amber `#EFC07B` (no change).
- **Full size inside PrepNucleus.** The app's auto fit zooms html to 0.95 on a 340-400 px phone (0.9 under 340), so a
  44 px target drew at ~42 px. Owner: "1.0 in PrepNucleus only". `home.js` `zoomNowD()` sets the one html zoom from
  `zoomOfD()`: outside PrepNucleus the app scale as before; while `html.pn-open` is set (prep.js `open()` / `close()`; a
  MutationObserver on html's class re-applies) it is `prepZoomD(scale, autoFit)`: auto fit -> `max(1, scale)` (an iPad's
  1.08 / 1.15 is kept), a size the user chose (Settings slider or preset, or the OS text size seed, i.e. autoFit off) ->
  `scale / 0.95`, clamped to 2, so only the default shrink is removed (user 1.1 -> 1.1579 in PrepNucleus). Still one zoom
  on html, so every `documentElement.style.zoom` reader (bug-report, atlas, the ghost and iPad geometry) stays right;
  the Display sheet's counter-zoom uses the same value. `window.SMD_ZOOM = { prep, now, apply }`. No prep CSS changed.
  Tests: `test/prep-scale.test.mjs` (pure rule), `test/run-prep-scale.mjs` (Playwright Chromium + WebKit at 390x844,
  820x1180, 1180x820: zoom outside/inside/after close, every `.pn-ib/.pn-btn/.pn-chip/.pn-tab/.pn-opt/.pn-row` >= 44
  screen px on home, subject, setup sheet and a question; user size 1.1). Before the change 390 failed at 41.8 px.
- **Dropped item.** `rss-o-tgdc` (srd-hn-neck) is out of the live bank: ss-radiology **bank v13** = live v12 minus that
  item (24 module files copied, index, search and manifest rebuilt with `bankIndex` / `buildSearch`; the builder was
  checked to reproduce the live v12 index and search first). No lesson quiz, PYQ paper, card deck or overlay set named it
  (all 1,768 live lessons, PYQ v2/v5 indexes and the overlays were checked). Images stay at their v11 paths.
- **Hidden target labels.** The six "find the label" targets that the margin re-crop had made readable (ctcbook-100001
  s3 Lunate and Capitate, -150101 s1 Jugular Spine, -450501 s4 the "Arrows on the Displaced Fat" caption line, -600650
  s0 Transverse Mesocolon Defect, radbook-141315 s2 Horizontal fissure) are painted over with the figure's own
  background (white label box kept empty on the CT); arrows and every other label stay. New media
  `v1/lessons/media/<name>-h1.webp`; the five lessons moved to `r` 4 (`v4/lessons/<key>.json`, only that step's `src`
  changed); radbook-110050 still shows the labelled lung drawing as a plain figure (not an interaction). Staging and
  scripts: `$CLAUDE_JOB_DIR/tmp/owner1010/` (job c927630f).

## Tide pass (2026-10-10, branch `feat/prep-marrow-ui`, prep52)
- Owner: "use React Bits, best background, best buttons, best UI; Marrow screenshots for reference", then "don't copy
  Marrow, get inspired: the menu, the structure, what we should have; make ours better, unique, a live background".
  Marrow was used as a feature checklist only; the look stays the owner's palette.
- **Tide** (`prep-tide.js`, `window.PREP_TIDE`, loaded after prep-motion.js, optional): React Bits **Grainient** ported
  to one WebGL 1 triangle (no ogl, no React). Layer `#smdPrepTide.pn-root.pn-tidehost` sits under `#smdPrep` (z 884) and
  paints the page colour; `#smdPrep` gets `.pn-tided` (transparent). The field fills the top region only (home
  bar + 300 px, lists bar + 190, reading screens bar + 36), fades through a mask, moves up at 0.6x the body scroll,
  stops once off screen. Half CSS-pixel resolution, DPR ignored, at most 30 fps (timer then rAF), paused when hidden,
  settles 10 s after the last touch/scroll/key, one still frame under reduced motion, CSS gradient without WebGL.
  Colours: dark Midnight/Prussian `#1a4074`/ember `#5e4a33`; light paper/`#cbdaef`/`#f8dfb6` (chosen so ink and
  muted text keep 4.5:1 on every pixel). Grain is a 96 px noise tile made once (CSS).
- Bar over the Tide: glass round buttons; solid frosted bar with a hairline once the body scrolls (`.pn-scr`).
- Home: readiness **orb** (`heroHtml`, `.pl-orb`): ring + amber nucleus at the arc end, figure counts up with the ring
  (prep-motion drawRing). Home bar right button is now **Menu** (`renderMenu`: exam and plan, Pro, downloads, stats,
  bookmarks, mistakes, friends, accuracy); Downloads moved into it.
- **Question of the day** (`#pnQotd`, fixed 2026-10-16, prep81): the pool is the student's own branch/subject list (plan scope),
  sorted by id, so `dayHash(day)` gives the SAME module and question to every student with that scope; the module is
  downloaded if needed (it used to need a cached module, so fresh phones saw nothing and picks differed per phone). Offline
  falls back to a cached module. Then a usable text-only item. Answer opens the runner in study mode already
  answered (recorded normally); `smd_prep_qotd` keeps the day's answer (device only).
- Subjects are tiles (2 a row; 1 under 360 CSS px, 3 from 700, 4 from 1000): icon disc ringed by modules completed.
- Subject filters are a segmented control with a sliding thumb (`.pn-seg`, `--i/--n`, `.pn-seg-th`).
- Module list: a timeline (rail between numbered nodes, amber after a completed module; off in the 2-column iPad list).
- Results: split bar (right/wrong/not answered) and "This set among your modules" (smoothed curve of the student's own
  module accuracies, 5+ answers each, at least 5 modules; `selfShare`). No peer data exists, so none is shown.
- Review list rows carry a status number disc. Primary buttons get one specular sheen per press; Solve next, QOTD,
  tiles and Up next light from the press point (SpotlightCard).
- Not done on purpose: floating bottom tab bar (PrepNucleus has no tabs; a fake one would duplicate rows; superseded by the
  owner's glass tab bar, prep55, below), per-option
  % of other students on review (no such data).
- Perf (Chrome trace, 390x844 DPR 3, 4x CPU throttle): ~22 draws/s, 0.7 ms per draw on the main thread (~1.6%),
  GPU process +2.5 points over Tide off.
- Tests changed on purpose: run-prep-ipad (subject tiles per row), run-prep-setup-ui (token prep52); new prep-app tests
  (dayHash, selfShare, Tide wiring).

## Footer fix 2026-10-10 (prep53)
Feedback screen "Next question" was a sticky row with `bottom:10px` inside the body's 36px bottom padding and only a gradient behind it, so explanation text scrolled through a ~48px band under the button. Now the run body drops its bottom padding (`.pn-run:has(> .pn-qw > .pn-fb + .pn-navrow)`), the row is sticky `bottom:0` with safe-area padding, and its `::before` is an opaque `--pn-bg` plate with a hairline top border (no gradient). Test: `test/run-prep-footer-ui.mjs` (WebKit, 390/430/820/1180, light+dark). Other floating actions (plan sheet `.pn-sheet-act`, create `.pc-pgfoot`, setup `.su-act`, flash `.pk-bar`, lesson bar) already reach the bottom edge with a fade above; unchanged.

## Ask MaiK chat rework: fits the screen, answers like a chatbot, online 10 / phone unlimited (2026-10-10, branch `prep-ask-chat`, prep54)
Owner (iPhone recording): "chat screen is hard, make it fit the screen, keep it sliding type only, pulled up on pressing
Ask MaiK, and it doesn't answer like a chatbot ... MaiK offline can have unlimited questions. Online it's 10 max."
- **Why it echoed.** Every follow-up went out with CHAT_SYSTEM "answer using ONLY the facts in the GROUNDING ... if not
  covered reply exactly ...", and `teachChat` hid any reply naming a number or drug outside the stored text (the stored
  explanation was shown instead). The model's safe move was to restate the stored explanation whatever was asked.
  Now CHAT_SYSTEM (client `prep-teacher.js` = server `_prep-teach.js`, word for word) is a tutor that replies to the
  student's LAST message in its own words, matched to the request (simple / like I'm 5 = everyday words + one analogy,
  why an option, a mnemonic, a topic), never pastes the stored text, reads past typos, 3 to 6 sentences under about 100
  words, plain text. Facts: the grounding is the source of truth (never contradicted); textbook knowledge may explain
  the idea, no new doses, figures, cut-offs or guideline claims. `intentHint(last)` (same code both sides) adds one line
  on HOW to answer to the TASK. The check still runs; a reply naming figures or drugs not in the stored text is shown
  with one honest line "Not in this question's notes: X. Check before you rely on it." (`beyond`), not swapped.
  `chatClean`: markdown marks out, "* " bullets to "- " (drawn as a list), dashes to commas. Phone model temperature 0.3
  for chat (0 for the first answer). Server `CHAT_LIMITS.maxOut` 400. Live check on gemini-3.1-flash-lite (Vertex,
  owner's two prompts + mnemonic + off-topic): conversational, analogy-led, never the stored text.
- **Sheet.** Near-full bottom sheet (height 100% minus max(safe-top + 10px, 8%)), slides up (pn-up), drag down / grabber /
  X closes. Header (mark 30, Ask MaiK, close); one bar: place switch + one status line ("7 of 10 left" online,
  "Unlimited" on this phone); ONE scroll region: the question as a collapsed one-line chip ("Question 2 · You chose C ·
  Answer C", tap shows stem + options, key marked), then the conversation (follows the newest message; a tall answer
  shows from its top); composer pinned: three quick replies ("Explain simply", "Why not X?", "Give a mnemonic"; steps and
  cards: "Give an example") and the box (16 px, 44 px send). Answers draw word by word (0.45 to 1.4 s, aria-busy, none
  under reduced motion) after the typing dots. The per-answer note is only the tokens line (online) and the honest
  line; the old "Answered online ... Checked ..." note and the footer counter are gone. Keyboard: `onVV` sizes the wrap
  to `visualViewport` (iOS lays the keyboard over the page), `pa-kb` hides the grabber and quick replies, the box keeps
  focus across a reply (composer nodes keyed so the DOM patch keeps the textarea). 700 px and up: centred panel
  min(760px, 100%); iPad landscape side panel unchanged.
- **Limits.** Online 10 student messages a chat: thread record `on` (count), `cid` (chat id), `nc` (new chat, opens
  empty, no automatic ask); a retry or re-ask in the same place does not count again. Server: every kind may carry
  `thread` (chat id) and `turn`; KV `prep:teach:th:<uid>:<thread>` counts ANSWERED asks (7 days), the 11th is 429
  `chat-limit` before any gate or model call (failed calls and idempotent replays do not count; counts only, no text).
  At 10: a card with Start a new chat and Continue on this phone (unlimited) (disabled with the reason when the phone
  cannot), plus Continue in MaiK Assistant. On this phone: no counter, no cap. MaiK Token rules (`gateAndCount`
  prep_tutor), the per-device daily cap in the router and the rate limit are unchanged. A new chat is a new id, so the
  per-chat cap is per chat by design; MaiK Tokens stay the real budget.
- **Hard local.** On this phone never switches to Online by itself any more (the old `ask()` and verdict callback did):
  a phone or pack that cannot answer says so with "Ask online instead".
- Tests: `test/prep-ask-chat.test.mjs` (limits, prompt parity, owner prompts with a mocked model, honest line),
  `test/prep-teach-server.test.mjs` (chat-limit per chat id and user, failed/replay not counted, owner prompts through
  the real route), headless `test/run-prep-ask-chat-ui.mjs` (390x844 and 375x667 fit, keyboard via a stubbed
  visualViewport, one scroll region, chip collapsed, history in requests, 10 online then the card, server 429, new chat,
  25 messages on this phone, no model = said plainly) and `test/run-prep-ask-ui.mjs`.

## Ask MaiK with the keyboard up (2026-10-10, branch `fix/prep-ask-keyboard`, prep57)
Owner (iPhone recording, OTA v268): tapping the composer collapsed the sheet to its header row right above the
keyboard; conversation and box hidden under the keyboard, the page showing through the top half.
- **Root cause.** `onVV` put the wrap at `visualViewport.offsetTop - rootRect.top`. In the app's WKWebView the keyboard
  pans the visual viewport down by the keyboard height K AND the overlay's client rect moves with the pan
  (`rootRect.top = -K`), so the pan counted twice: wrap top = 2K, i.e. a keyboard height too low, clipped by the overlay.
  Geometry from the recording (393x851 CSS px): K about 389, sheet top at 398 = K + 8, exactly the 2K model. Second bug:
  `visualViewport` numbers are screen px while the wrap lives inside `html { zoom }` (SMD_ZOOM), so at zoom 0.95 the
  wrap was 5% off (header under the top edge, page showing under the composer).
- **Fix (prep-ask.js `kbPlace` / `onVV` / `kbSettle`).** Work in the overlay's own CSS px: visualViewport values divided
  by the html zoom; the wrap top is the overlay's own client offset when client rects move with the pan, else
  `offsetTop`; a top that would push the wrap's bottom past the overlay is pulled up so the bottom meets it (the
  visible area can never extend below the fixed overlay). Re-measured on visualViewport resize/scroll, window resize,
  orientationchange and every frame for 0.9 s after the box gains or loses focus (WebKit's last event can come before
  its pan settles); the overlay's own scrollTop is reset; the chat follows the newest message for 1.2 s after focus.
  CSS: with the keyboard up the sheet starts below `safe-area-inset-top` (the visible area starts at the very top of
  the screen), `pa-kbs` drops the place switch under 300 px (landscape phone), and the centred 700 px+ panel uses
  8 px wrap padding instead of 32 px.
- **Tests.** `test/run-prep-ask-kb-ui.mjs`: emulated pan-webkit (rects move with the pan, the owner's case), pan-layout
  (spec rects), resize (web view shrinks) at 390x844, 375x667, 430x932, zoom 0.95 and 1.0, two focus/blur rounds each,
  a mode switch while typing, a landscape phone. Old code: 86 FAIL (screens in the job folder reproduce the owner's
  frame); new: all pass. No iOS Simulator runtime on the Mac (list-devices showed none), so NOT verified in real WebKit;
  the owner's iPhone is the check: tap the box, the whole chat should sit above the keyboard.

## Floating glass tab bar (2026-10-10, branch `feat/prep-glassbar`, prep55)
- Owner: "a floating liquid glass menu bar at the footer, more user friendly, accessible in the home screen". Explicit
  exception to the no-glass rule for this bar only. Marrow's pill bar was a structure reference only.
- Files: `prep-nav.js` (`window.PREP_NAV`: `attach(root, host)` in `open()`, `sync(root)` at the end of every `paint()`,
  `detach()` in `close()`, `act()` for `n-*` data-acts, `_pure` for tests) and `prep-nav.css`; both optional in
  prep-loader.js (a 404 changes nothing). prep.js: `HOST.screens = { mocks, menu }`, body markers `pn-mocks`, `pn-mtl`,
  `pn-bml`, `pn-dll`; renderMocks shows the PYQ row on top for NEET-PG.
- Tabs (all real features): Home (renderHome), Learn (new hub in prep-nav.js: every subject of the exam with lessons,
  counts and "finished", plus up to 3 lessons in progress; rows use the existing `l-subject` / `l-open` actions; left out
  when prep-lessons.js is missing), Tests (renderMocks), You (renderMenu). The home bar's Menu button is hidden
  (`visibility`) while the bar shows.
- You card (`meCard` in prep.js): the account's name and photo from `SMD_ACCOUNT.profile()` (initial when no photo,
  Guest when signed out), the course and level, and an Edit (or Sign in) pill. Tapping it opens the app's Profile page
  (`SMD_openProfile`, home.js: role, registration, hospital, degree, speciality, city, phone); that sheet (`.hv-sheet`,
  z-index 640) would sit under `#smdPrep` (885), so `body.pn-over-sheet` lifts it to 892 while it is open and a
  MutationObserver drops the class and redraws You when it closes. Gotcha (2026-11-06): the You screen body is
  `.pn-body.pn-menu` (prep-nav.js matches it), so the question screen's More popup is `.pn-qmenu`; when both used
  `pn-menu` the popup's absolute, max-content styles blanked the You screen on the phone. `run-prep-nav-ui.mjs`
  (ENGINES=chromium runs without WebKit) asserts You shows its rows full width and the profile card opens Profile.
- Navigation: a tab sets the stack to `[home]` or `[home, root]` (Android back from a tab goes home), cross-fade (nav 0).
  Current tab = nearest tab root down the stack. Tapping the current tab pops to its root (back slide); at the root it
  scrolls to the top. Each tab root keeps its scroll (`tabY`). Focus returns to the pressed tab after a keyboard switch.
- Shows only on browse screens (`SCREENS`: home, Learn, menu, mocks, subject, module (`#pnModPanel`), a subject's
  lessons, PYQ papers, mistakes, bookmarks, downloads). Hidden (slides down, `inert`, `aria-hidden`) everywhere else and
  while a sheet / zoom / viewer / dialog is a child of `#smdPrep` (MutationObserver on its children only) or an input in
  PrepNucleus has focus (keyboard). So it never shares the bottom with the runner's "Next question" footer.
- The bar is a `<nav aria-label="PrepNucleus">` inside the `#smdPrep` dialog (outside it VoiceOver would not reach it). A
  full paint (`root.innerHTML`) detaches it; `sync` re-appends the same node; a patch skips it (`__pnKeep`).
- Glass: one element, one backdrop-filter. WebKit/iOS and Firefox: `blur(16px) saturate brightness` over a tint
  (light white .72, dark navy .82). Chromium (Android WebView): `blur(4px) url(#pnvLens) saturate brightness`, the lens
  an SVG feDisplacementMap whose map (R/G ramps, neutral capsule inside, 13 px rim) is rebuilt by ResizeObserver only.
  Gotchas found: a CSS blur placed AFTER url() is dropped by Chrome (content showed sharp), and percentage feImage/filter
  sizes resolve against the wrong box in a backdrop filter (whole backdrop shifted and mirrored), so sizes are user-space
  px. Playwright's chromium-headless-shell renders backdrop filters wrongly and Playwright WebKit on macOS paints none:
  judge glass only in Google Chrome (`CHROME=`); WebKit screenshots show the tint alone (worst case, still legible).
- Ink: light `#2a3654`, current Prussian on an amber pill (.5); dark `#e4e7ef`, current amber on a Prussian pill (.9).
  `PURE.worst` checks >= 4.5:1 over white, black, Midnight, Navy, Prussian, amber, paper and ink (test reads the CSS).
- Motion: pill = transform on the soft spring (retargets mid-flight), drop stretches 1.14/.88 while travelling, icon
  sinks .86 on press; reduced motion = no travel, no stretch, no press scale. Reduced transparency / more contrast =
  solid card bar with a hairline. Haptic: `data-tgl` -> haptics.js selection tick (native only).
- `#smdPrep` is `overflow: clip` (prep-nav.css): the hidden bar is translated below the screen, and with `hidden` that
  overflow was scrollable, so focusing a field in a sheet scrolled the whole overlay up by ~88 px (caught by run-prep-ask-chat-ui).
- Body padding while shown: bar 64 + float `max(12px, safe-bottom - 8px)` + 28 px; scroll-padding for focus.
- Perf (Google Chrome, 390x844 DPR 3, 4x CPU throttle, 4 s of per-frame scrolling): 60 fps in all three; renderer main
  1,118 ms (bar off) / 1,130 (frost) / 1,151 (lens), GPU main 393 / 408 / 418 ms, Paint 186 / 179 / 182 ms (the
  bar never repaints the scroll content), worst frame 17 / 20 / 19 ms.
- Tests: `test/prep-nav.test.mjs` (pure rules, contrast from the CSS, lens UA gate, wiring), headless
  `test/run-prep-nav-ui.mjs` (Chromium via `CHROME=` and WebKit; SHOTS=<dir>, REAL=1 for real content via a read-only
  /api/prep/bank proxy). Token-only change: run-prep-setup-ui (prep55).
- Not verified: a real iPhone (WKWebView blur, safe-area float, keyboard) and a real Android WebView (lens).
## Share IDs (2026-10-10, branch `feat/prep-ids`, prep58)
Owner: "Give every MCQ and lesson a unique ID, shareable, so friends can search the ID and get into the topic or MCQ."
- **Format.** `Q-8K3-M7T-X26` (MCQ) and `L-MES-9NF-WN7` (lesson): type letter, 8 Crockford base32 characters (0-9, A-Z
  without I, L, O, U), 1 check character, grouped in threes. The 8 characters are the first 40 bits of
  SHA-256(`prepnucleus:q:<item id>` / `prepnucleus:l:<lesson key>`), so an ID follows from the item's immutable id: no
  migration, the same ID on every phone and in every bank version, nothing about the content in it. Check = Luhn mod 32
  over the type value (Q 1, L 2) and the body: every single wrong character is caught, and about 99.8% of swapped
  neighbours (measured; the misses are swaps of 0 and Z). Typing: case, spaces, hyphens, dots ignored; O reads 0; I and
  L (after the type letter) read 1; U and anything else outside the alphabet is "a character IDs never use".
- **Why 8 + 1 and not the owner's 7 + 1 example.** 191,271 MCQs + 1,769 lessons today. At 35 bits about 0.5 collisions
  were expected now and several at 500k; at 40 bits about 0.02 now (0 found). Collision rule anyway: the key that held
  the short ID in the published index keeps it, every later key (both new: the larger key) takes the long form, 10
  characters + check (`Q-8K3-M7T-X2C-4Z`), listed in the pointer's `xt` (kept for good); the app reads `xt` (cached in
  localStorage `smd_prep_ids_xt`). Live proof 2026-10-10: 193,040 IDs, 0 collisions, 0 long, 0 repeated item ids.
- **Index on R2** (`prep-bank/v1/ids/`, route `IDS_RE` in `functions/api/prep/bank/[[path]].js`): `index.json`
  (max-age 300) `{ v, gen, q, l, n, x, xt, s }` where `s` is the 1,024 shard hashes run together (6 hex each);
  shards `<two body characters, lower case>-<6 hex of content SHA-256>.json` `{ v, k, e: { "<ID>": loc } }` are
  immutable. loc: `m:<subject>/<module>` (bank or overlay question; the app loads that module and hashes its items),
  `p` (previous-year item), `l:<lesson key>`, `x` (withdrawn: kept for good). Sizes: pointer 6.2 KB (3.6 KB gzip),
  shard 7 to 11 KB (about 3.4 KB gzip). Cloudflare compresses JSON on the way out.
- **Resolution** (`prep-ids.js`, `window.PREP_IDS`, optional in the loader, data-acts `id-*`): index pointer (network,
  IndexedDB copy offline) and the one shard (IndexedDB first); offline without them, the lesson index and every module,
  overlay and PYQ file in IndexedDB are hashed. A question opens alone in practice, unanswered (`HOST.run`, so the Pro
  gate and its limit sheet apply); a lesson opens at step 1 (`PREP_LESSONS.open(..., fromStart)`) after the same
  `PrepPro.can("lessons")` check as the lesson row. States: "Finding this question" with a two-step meter, "Connect to
  open this question" (Try again), "This question is no longer available" (tombstone, flagged or hidden item, lesson
  gone), "No question has this ID" (Enter another ID). Back from an opened question returns to where the student was
  (the finding screen leaves the stack).
- **Where.** Share button (bar, 44 px) on the practice runner before and after the answer, the review screen and every
  lesson step; the ID itself under the question / at the foot of the lesson page (tap copies, says Copied). Not in a
  timed test (the bar there is the clock) and not on your own deck's items. Search: a subject search for a valid ID
  (or a pasted share message) shows "Open <ID>"; a hyphenated or digit-bearing token that fails the check says it looks
  wrong; "Q fever" stays a word search. Menu > "Open a shared ID": field (16 px+, capitals, no spellcheck), Paste
  (reads the clipboard only on that tap) which offers "Open <ID>", inline errors tied to the field.
- **Sharing.** Sheet (`.pn-sheet-wrap`, so drag-to-close, scrim and the tab bar hiding all come from prep.js and
  prep-nav.js): the ID at 34 px, "Copy ID" (the ID only), "Share" (Capacitor Share in the app, navigator.share on the
  web, else copy). Text: `Try this PrepNucleus question: Q-8K3-M7T-X26 (search this ID in PrepNucleus)`. No link and no
  user data, answers or progress.
- **Deep links: what works now and what needs a store build.** Web code (OTA): `native-bridge.js` routes
  `stewardmd://prep/<ID>` to `SMD_openRoute("prep", { id })` -> `PREP.open({ id })` (also when PrepNucleus is open). The
  `stewardmd` scheme is registered on iOS only (Info.plist); Android registers only verified https App Links for
  stewardmd.in. No link ships in the share text because nothing a friend taps would work everywhere: the web root does
  not serve PrepNucleus, and the AASA (`functions/_middleware.js`) lists only `/` and `/i/*`. Plan for a real share
  link: (1) a Pages route `/p/<ID>` that renders a small page (the ID, "Open in StewardMD", store badges) so the link
  is never dead; (2) add `/p/*` to the AASA `paths` (server deploy; Apple's CDN picks it up, no store build since the
  app already has `applinks:stewardmd.in`); (3) Android already opens every verified `https://stewardmd.in/*` path in
  the app; (4) route `https://stewardmd.in/p/<ID>` in `routeDeepLink` like the scheme; (5) for Android custom-scheme
  parity add a `stewardmd` intent-filter (store build). Only (5) needs a store build; test (2)-(4) on real phones first.
- **Publishing (one command, after every bank, overlay, PYQ or lesson release):** `node tools/prep-ids.mjs publish
  --yes` (fetch the LIVE files into `~/prep-data/ids/cache` (ids and flags only, no text), build with tombstones from
  the published index, upload the changed shards + index.json via `prep-upload-bank.mjs --as v1/ids`, then verify).
  `prep-upload-bank.mjs` now runs it after any other upload with `--yes` (`--no-ids` skips). `node tools/prep-ids.mjs
  verify` exits 1 when a live MCQ or lesson is missing from, or misplaced in, the published index. Concurrent releases
  (ss-radiology v16, lesson redraws) change no ID; re-run publish after they land.
- **Not in scope.** Lesson quick-check items and flashcards/cards decks get no ID (cards are drawn from lessons and
  modules; a deck share would need its own type letter). Your own Layer C decks stay private.
- **Tests.** `test/prep-ids.test.mjs` (SHA-256 vs node:crypto, pinned vector, check-character detection, typing,
  share text, locations, forced collisions with a 2-character ID, 200k synthetic keys, shards + route, tombstones,
  wiring; plus every live MCQ and lesson when the fetch cache is on the machine or `PREP_IDS_CACHE` names one), headless
  `test/run-prep-ids-ui.mjs` (Chromium + WebKit: Share and ID on runner, feedback, review and lesson; sheet, Copy,
  Share text, Escape and focus; search by a lower-case, unhyphenated, O-for-0 ID; Go to ID typo / unknown / withdrawn /
  flagged / lesson at step 1 / PYQ; Paste of a whole message; offline from IndexedDB and "Connect"; free-tier limit
  sheet for a locked question and lesson; `PREP.open({ id })`; SHOTS=<dir>). Token-only change: run-prep-setup-ui.
- **Not verified:** a real iPhone or Android phone (Capacitor Share sheet, clipboard read prompt, the scheme link).

## Real-scan de-identification (2026-10-10, branch `feat/prep-deid`, prep59)
- Owner rule 2026-10-10: no real clinical image (X-ray, CT, MRI, US, nuclear, angio, photo, histology, endoscopy, ECG)
  may keep a name, ID, age/sex text, date, hospital, scanner or software brand, viewer overlay, publisher credit or
  watermark, book figure number or panel letter, or a right/left lead marker or orientation letter. Drawings are the
  redraw agent's (`-ai1` media). Teaching arrows, numbered pointers and structure labels stay; on question images text
  naming the answer goes too.
- **Tool:** `tools/prep-deid.py` (stages `ocr` Apple Vision fast + tesseract, `detect` Gemini strict-JSON boxes,
  `plan` policy, `clean` crop or OpenCV inpaint, `verify`, `selftest`), private work dir `~/prep-data/rad/deid`
  (originals, plan, manual overrides `manual.json`, verify, contact sheets). Policy notes (learned on this run):
  gemini-3.1-flash-lite classifies well but its boxes are loose; boxes for images that need cleaning come from
  gemini-3.5-flash (`detect-boxes.jsonl` wins). Single letters deep inside a picture, boxes over 3% of the image, and
  orientation letters on non-radiology images are held for a human, never painted (they were often a vessel or a
  nucleus). ECG lead names and device readings are kept. Lead markers, logos, dates and panel letters are painted as a
  whole box (strokes alone left ghosts). The pair-compare "verify" on flash-lite reports labels that are no longer
  there; the final check (`verify_final.py` in the job scripts) re-detects on the cleaned file, re-runs the policy,
  OCRs for identifier patterns, and asks only "is the clinical content unchanged".
- **Audit:** `tools/prep-deid-audit.mjs` (`npm run audit:prep-deid`) lists every image the live app reaches (lessons
  index + files, each subject's bank version, the overlay sets in prep.js, the PYQ items file, cards) and exits 1 when
  one is missing from `tools/prep-deid/manifest.json` (clean / cleaned / drawing; `-ai<n>` lesson media pass as
  generated drawings). New real images must go through the tool and the manifest before they ship.
- **Run 2026-10-10:** 1,912 images + 3 TCIA scroll stacks enumerated; 1,323 real scans, 589 drawings/charts skipped;
  347 scans had something to remove (panel letters 170, side markers 120, viewer overlays 97, orientation letters 48,
  brands 8+, IDs 7, dates 5, credits/watermarks 6+); cleaned 344 (inpaint 266, crop 54, both 24), 5 excluded
  (two PYQ smears with a watermark across the cells: items pyq-neet-pg-2022-r1-99 and -2023-r1-182 left the papers;
  three lesson figures with dense overlay tables or Doppler scales: figure dropped from the step). 63 hand decisions in
  `manual.json`. Every real scan of lesson media and the radnotes/radmax sets moved to a neutral name
  (`v1/lessons/media/m-<sha12>.webp`, `img/radnotes/rn-<sha12>`, `img/radmax/rm-<sha12>`; 661 renamed only, bytes
  unchanged), because book pages, PMC ids and diagnoses in names are identifiers too.
- **Shipped:** ss-radiology **bank v16** = live v15 with image paths swapped (items and counts unchanged); overlays
  **radnotes3** / **radmax7** (images swapped; three radnotes stems that named removed panel letters say left/right);
  PYQ `v5/pyq/items-c280dc3e.json` (41 items with cleaned images, 2 removed); 445 lessons at a new revision
  (`r` = live r + 1; captions and alt text that named removed panel letters now say "left", "top right" etc.; spot boxes
  and label marks remapped for cropped figures). Lessons index re-downloaded and merged at upload. Old files stay in R2
  (immutable caches, old revisions) but nothing live references them.
- **Laterality:** 205 image uses lost a side or orientation marker (45 question items, 160 lesson steps). The 12
  question items and 94 lesson steps that mention a side already state it in text; none needed a rewrite and no side
  was invented. List: `~/prep-data/rad/deid/laterality-report.json`.
- **Residual risk (owner):** clinical photographs in PYQs show faces (no identifier text; a face itself was out of
  scope); 171 detections were held for a human rather than painted (mostly misreads); some scale bars, calipers and
  Doppler/depth scales remain as teaching content.

## Tests tab, mode sheet and timer line (2026-10-10, branch `feat/prep-testtab`, prep60)
Owner: "Test menu should contain both Tests and QBank modules (all subjects) and each module when open should ask
Learning Mode ... and Test Mode ... and give Timer Option box (auto timer runs for every question; a long line moving
and turning red when less than 20% time per question left). Default 60 seconds. Can be increased to 100."
- **Tests tab** (`renderMocks`, still `HOST.screens.mocks`, so the glass bar's Tests tab, per-tab scroll and back are
  unchanged): bar "Tests", a `.pn-seg` segmented control Tests | QBank (data-act `tt`, remembered in localStorage
  `smd_prep_tt`, `#pnTests`). Tests = the mock panels and the PYQ row (NEET-PG), as before. QBank = Custom module,
  Bookmarks, My mistakes rows and every subject of the exam as the Home tiles (`tile()`, same ring), with "N subjects ·
  M MCQs". Home keeps its own grid. Home's Mock exam row (`mocks`) always opens the Tests section.
- **Mode sheet** = the practice setup sheet (prep-setup.js), redrawn: "How do you want to practise?", two radio cards
  Learning Mode (`study`) / Test Mode (`exam`), the timer box, the count, then type/repeat/difficulty behind one "Filter
  questions" row (`su-more`, open when a filter is not the default), X close, one amber Start ("Start learning" / "Start
  test") in the opaque footer. No parallel runner: Start calls the same `runQuestions` (study = practice engine with
  feedback, exam = the timed-test engine with grid, flags, Submit, Result).
- **Where it opens.** Opening a module (`module` / `solvenext` acts, from the QBank, Home subjects, Solve next, a deep
  link `PREP.open({ query, n, mode })`) goes through `openModule`: the module screen is pushed and the
  sheet opens over it (only with `setupOn()` and when the module has questions). Closing leaves the module screen
  (lessons, cards, PYQs). Module panel with the sheet: Practise (opens it), Review N due (opens it set to Due for review),
  Start with last settings. Subject, custom module, bookmarks, mistakes, PYQ paper subjects, a module's PYQs and Layer C
  decks already used the sheet and get the same mode cards and timer box.
- **Kept as their own flows (no mode sheet):** mock exams (their own whole-test timer and marking), the PYQ paper's
  full Timed test and "Practice in paper order", Today's plan, Weak areas, lesson quick questions, Question of the day,
  a search hit and a shared ID (one question: Learning Mode, no timer). `SMD_PREP_SETUP = false` (older suites) keeps the
  old module panel (Practice N / Timed test) and no auto sheet.
- **Timer box.** Switch on by default (`timer` "q"); Each question | Whole set; seconds stepper over `QSECS` [30, 45,
  60, 70, 80, 90, 100], default 60, max 100. 30 and 45 stay because the strict-timer sheet (prep36) offered them (owner
  rule: keep consistent). Off in Test Mode = untimed (`runOpts` -> `{ untimed: true }`). Choices are device-only, like
  the rest of the setup sheet (localStorage `smd_prep_setup`, not synced); mode and timer come from the `"*"` entry
  (the last choice anywhere, so the last mode is preselected), filters and count per scope. **Migration** (`migrate`,
  saved entries without `v: 2`): per-question and whole-set choices kept (seconds snapped to the stepper, 120 -> 100);
  a timed-test Off (it ran as whole set at exam pace) -> Whole set; a practice Off (the old default) -> on, 60 s.
- **Clock** (prep.js `qcNew/qcStep/qcShow/qcPause/qcLeft/qcTick/qcLevel/qcAfter/qcStats`): one budget per question,
  spent only while it is on screen, never reset (prep36 rule kept); `used[]` per question. Monotonic: `pnow()` =
  `performance.now()` (`SMD_PREP_NOW` for tests). Visible time only: `syncClock` stops it when the runner is not on
  top, the question is answered (Learning) or locked, the document is hidden or frozen (`visibilitychange`, `freeze`/
  `resume`, `pagehide`/`pageshow`), or a `.pn-sheet-wrap` is a child of `#smdPrep` (Ask MaiK, share, Pro limit; a
  MutationObserver on the root's children re-syncs). Backstop: a gap over `QC_GAP` 3 s between readings is not charged
  (page frozen without an event). Ticks every 250 ms. This reverses prep36's "background time counts on return" on the
  owner's new rule (no loss of time).
- **At 0.** Test Mode: locked, unanswered, `qcAfter` = the next question after it with time left; none -> `finish()`
  (the last question running out marks the test; no wrap to earlier skipped ones). Learning Mode: locked, recorded -1
  (goes to My mistakes), the feedback shows with an amber "Time up / Not answered in time" verdict, the right answer,
  the explanation and Ask MaiK; no auto-advance, Next waits.
- **Line** (`tlHtml`/`tlSync`): `#pnTl` under the bar, full width, 4 px, `role=progressbar` (`aria-valuemax` = seconds,
  `aria-valuenow`/`valuetext` = whole seconds left); fill scaled by one Web Animation (linear, compositor) from the
  remaining fraction to 0, restarted on pause/resume/new question/drift over 150 ms. `data-lvl`: ok (> 50%, `--pn-ok`),
  mid (to 20%, `--pn-warn`), low (strictly under 20%, `--pn-bad`), out. The figure `.pn-qck` in the bar (m:ss) takes the
  same colour; `#pnTlLive` (polite) says "N seconds left" on entering red, "10 seconds left", "Time up". Reduced motion:
  no animation, the fill steps with the whole seconds. The whole-set ring (`.pn-clockw`) is unchanged.
- **Result:** `.pn-tstat` on the score card: average seconds a question (over the questions shown), timed-out count,
  seconds allowed. Test Mode hides the Share button and the ID chip until the result (review keeps them).
- **Tests:** `test/prep-qclock.test.mjs` (rewritten: fake clock, no reset, pause/resume, frozen gap, no drift, levels at
  exactly 20%, Test Mode hand-over, stats), `test/prep-timerbox.test.mjs` (defaults, 30..100 steps, red seconds,
  untimed test, migration, device-wide mode/timer), `test/prep-setup.test.mjs` (runOpts/summary), headless
  `test/run-prep-testtab-ui.mjs` (Playwright Chrome + WebKit; SHOTS=<dir>), `test/run-prep-setup-ui.mjs` (rewritten for
  the sheet and the new clock). Strings are English only (PrepNucleus has no locale files).
- Not verified: a real iPhone/Android (screen lock pause, WKWebView Web Animations under load).

## MaiK modules (qgen): "Create a module with MaiK" + owner Author tool (2026-10-10, branch `feat/prep-qgen`, prep61)
Owner: "I have a Claude API: can we use it to create more QBank modules? Through the app, on the app." Both a student
feature (private custom modules) and an owner authoring tool, on one engine. Decision: [[decisions/Decisions]] 2026-10-10
"PrepNucleus MaiK modules on Claude".
- **Engine** `functions/_prep-qgen.js` (shared by the route, the app's Author screen and the CLI). Raw HTTP to the
  Anthropic Messages API (no SDK in Pages Functions). Generate: `claude-sonnet-5-5` (env `PREP_QGEN_MODEL`), effort
  medium, structured output `GEN_SCHEMA` (json_schema, every object closed, no numeric/length constraints), `fallbacks:
  "default"` + beta `server-side-fallback-2026-07-01` on Messages (never on Batches). Prompt caching: the system prompt
  and the module's topic + grounding are the first user block with `cache_control` (byte-identical across rounds; the
  round's count, round number and stems to avoid come after it). Verify: `claude-haiku-5-5` (env
  `PREP_QGEN_VERIFY_MODEL`), a different prompt that never sees the key, reasons or pearl: solve blind, flag multi-best,
  wrong fact, outdated (NICE where it covers the point), and with a grounding "not supported". Every call sends
  `x-api-key`, `anthropic-version: 2023-06-01` and `anthropic-workspace-id` (the key is not workspace-scoped: without the
  header the API answers 400). Errors carry a code only (auth, bad-request, rate, overloaded, provider, timeout), never
  the key or provider text.
- **Gates** (order): `_prep-core.js` gate 1 (four options with reasons), 2 (one key), 3 (distinct), 5 (length balance),
  style (`styleGate`: em/en dash, emoji, all/none/both-of-the-above or options naming options, book/brand/source names),
  with a grounding 9b (numbers in the key and its reason appear in the source) and the 12-word verbatim check, then
  duplicates: same normalised-stem hash or token Jaccard >= 0.6 against this round, the module's earlier stems (`avoid`,
  sent by the phone, last 60) and, for the owner, the stems of the module's bank and overlay files read from R2. Then the
  verifier: disagreement with the key, multiple best, factual doubt, outdated, not in source, or no verdict = `qg.v
  "flag"` with `qg.why`. Students keep only `qg.v "ok"`; the owner sees flagged items to review. Without a grounding
  every item carries `qg.u 1` ("not from the library").
- **Item schema** = the app's stored item (`toStoredItem`: q, o[4], a, exp (the teaching explanation, else the key's
  reason), r[4], et, kp, d, cog, t, id `q_<sha12>`, gen AI, pv `qg1`) plus `tg` tags, `src { maik: 1 }`, `qg { g, v,
  why?, pick, u?, note? }`. Key positions spread A to D (seeded).
- **Route** `POST /api/ai/prep-qgen` (`functions/api/ai/_prep-qgen.js`, wired in the AI router like prep-generate:
  `MODULE_FOR` `prep_qgen`, pause switch, device cap, skipped by the generic cap; the router's Gemini "ai-disabled" check
  does not apply to it). Ops: `status` (guests too: `{ on, student, owner, caps, left, models }`), `gen` (n 1..5), `report`
  (counts by reason, no text), owner `bsubmit` / `bpoll` (Message Batches, 50% price; the verify batch is submitted by
  bpoll when generation ends; job state in KV 8 days), owner `stage` (reviewed items to R2 `prep-qgen/staging/<id>.json`,
  outside `prep-bank/`, never served). Metering: `gateAndCount("prep_qgen", deferRecord)` (new `AI_MODULES.prep_qgen`,
  60 requests a day backstop; MaiK Tokens as Ask MaiK, blocking only with `AI_COST_CAP_ON`), one usage record a request
  (provider anthropic, estCostInr = USD x 96), `addDailyCostInr` + console counters `prep.qgen.*`.
- **Switch and caps: NO wrangler.toml vars.** The production Pages project is at Cloudflare's 128 text-binding limit
  (vars + secrets): adding 4 vars + 2 secrets made the 640190c production deploy fail ("Too many text bindings, found
  133"). So the secret is the switch and every limit is a code default that an env var may override or turn off:
  `PREP_QGEN_ON` "0" off, `PREP_QGEN_STUDENT` "0" students off, `PREP_QGEN_MODULES_PER_DAY` 3 (counted at a module's first
  accepted round), `PREP_QGEN_OWNERS` default drmanojkurmana@gmail.com ("*" = ownerOK alone; the Author ops need `ownerOK`
  AND a verified email on this list: `OWNER_EMAILS` includes accounts that are not the content owner). Production keeps
  the key and the workspace id in ONE secret, `ANTHROPIC_API_KEY` = `<key>::<workspace id>` (`creds()`); preview has both
  `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID`. Any new production var or secret now needs one removed first. Other defaults: 30 questions a module (`PREP_QGEN_MODULE_Q_CAP`), all
  students together $5 a day (`PREP_QGEN_DAILY_USD`, KV `prep:qgen:usd:<day>`, 429 budget), owner $20 a day
  (`PREP_QGEN_OWNER_DAILY_USD`), batch jobs up to 400 (`PREP_QGEN_BATCH_MAX`). Secrets (Pages, production and preview):
  set from stdin, production: `set -a; . ~/.config/stewardmd/anthropic.env; set +a; printf %s
  "$ANTHROPIC_API_KEY::$ANTHROPIC_WORKSPACE_ID" | npx wrangler pages secret put ANTHROPIC_API_KEY --project-name stewardmd`.
  Without the key or with `PREP_QGEN_ON` "0": `status.on` false (the app hides every entry point) and every other op 503
  not-configured.
- **Client** `prep-qgen.js` + `prep-qgen.css` (`window.PREP_QGEN`, optional in the loader after prep-create.js; `prep.js`
  forwards `g-` acts, asks `refresh()` on open). Entry rows: Tests > QBank under Custom module, and Menu, only when the
  server's status says on (localStorage `smd_prep_qgen` "0" or `?qgen=0` hides them). Create: from a topic, pasted notes
  or a PDF (prep-source.js reader, up to 20 pages, 60,000 characters, scrubbed with `prepScrub`), 10/20/30 questions,
  difficulty, exam; "N of 3 free modules left today" and the MaiK Token estimate; a known limit says so and disables
  Create. Progress: rounds of 5 (generate + check), "N of M questions ready", stage list, Stop (keeps what was made); up
  to 2 extra rounds make up dropped questions. The module is a PRIVATE deck (prep-decks.js: source type `maik`,
  manifest `qgen { g, topic, diff, target }`, the grounding kept in `prep-src` for "Make 10 more"), so it opens through
  the deck screen and the mode sheet (Learning / Test Mode, timer), works offline, and is mirrored and backed up like
  every deck. It never enters the shared bank and has no share IDs. Deck screen: "Created with MaiK ..." line, up to 30
  questions. Runner: the honest line under the explanation; Report hides the question in that module (`qg.rep`) and
  sends op report.
- **Owner Author** (Menu, owner only by the server's status): exam, subject, module (or a new name), topic, source text
  (200,000 characters), count; up to 10 run now (bank + overlay files of the module sent for the duplicate check), more
  go to the batch queue (polled every 30 s while the screen is open, "Check now"). Review: items with checks, the
  checker's pick and note; Approve, Edit (stem, explanation), Drop; Approve all unflagged; 50 at a time. "Stage for
  publishing" -> the command. Draft kept in localStorage `smd_prep_qgen_author` on the owner's phone.
- **Why publishing is not in the app:** a new overlay set needs prep.js `OVERLAYS` (OTA), immutable cache paths, overlay
  counts, search rebuild and the Share ID index. `tools/prep-qgen.mjs publish --stage <id> [--set maikN] [--upload]` turns
  the staged set into `overlay/maik<n>/<subject>/<module>.json` (ids `mk-<sha12>`, prov SMD) under
  `~/prep-data/qgen/publish/` and prints the remaining steps; the bank route already whitelists `overlay/maik<n>/...`.
  Generic discovery (`overlay/maik/index.json` -> `manifest-<hash>.json`) allows prep.js to load future wave overlay sets
  dynamically without requiring further app bundle code changes. Wave 1 published as `maik1` (234 items across 38 modules).
- **CLI** `tools/prep-qgen.mjs`: `--source <dir|file> --topic --count [--exam --diff --bank]` = dry run with the estimate
  (default); `--run` submits a Batch job (resumable: `--resume <job>`), `--run --direct` rounds of 5 on the Messages API.
  Key from env or `--env ~/.config/stewardmd/anthropic.env`; work files with item text in `~/prep-data/qgen/` (never git).
- **Live check 2026-10-10** (real API, local route, DKA, 5 a round): ungrounded round 25 s, 4 kept (1 g5), $0.0285;
  grounded rounds 21.7 s and 21.6 s, 4 + 4 kept (1 g5 each), $0.0324 (cache write 3,784) and $0.0276 (cache read 3,784):
  about $0.007 a kept question direct, half that by Batch. Batch path checked live with 5 questions.
- **Tests:** `test/prep-qgen.test.mjs` (mocked Anthropic via `ANTHROPIC_BASE_URL`: bodies, cache_control, headers incl.
  workspace, schema, gates, verifier drop vs owner flag, caps, budget, idempotent replay, auth and owner list, key never in
  replies or logs, report, batch flow, stage, CLI dry run, bank route regex, client helpers) and headless
  `test/run-prep-qgen-ui.mjs` (off/on/owner visibility, create, progress, result, mode sheet, honest line, report, offline
  reopen, limit, Author run, review, stage; SHOTS=<dir>).

## Reasoning explanations + knowledge links (prep-reason.js, tools/prep-links.mjs)
- **Rule:** every question teaches one transferable clinical reasoning pattern. A new item carries optional fields in its
  explanation object x: clues, ddx, mechanism, why-key, per-option reasons, pearl, lo (learning objective), rev (revision
  summary), next (preferred next action), link ids (kb, drug, protocol, lesson, card, under x.links or flat) and refs.
- **Feedback, review and Learning Mode** (prep.js calls `PREP_REASON.body()` only when `has()` is true): learning
  objective, Key clues, Differential, Mechanism, why the answer is right (unchanged whyHtml), why the others are wrong
  (one collapsed `<details>` row per option, the student's pick open and first), Exam pearl, Revision summary,
  references, then Learn more (Knowledge Library article, Drug Index, protocol, lesson, flashcards), ONE next learning
  action and Related questions. Items without the new fields render exactly as before (unit + headless byte-identity
  checks); without prep-reason.js (optional in the loader) nothing changes at all.
- **Next action**, the first whose target exists (x.next prefers one kind): Review the concept (KB article), Revise this
  topic (lesson or cards), Practise related questions (the related set), Schedule revision (Today's plan). A missing
  target is never shown.
- **Opening:** the article through `SMD_REASON.openRef(id, { from: "prep" })` (guarded by `hasDiseaseRef`), a drug through
  `MEDDB.openComposition`, a protocol through `SMD_KBPROTO.open({ id })`; each overlay lifts above #smdPrep while open
  (drug-link.js lift) and its own close returns here. Lessons/cards use l-open/k-open; a related question opens alone in
  practice like a shared ID.
- **Index** `v1/links/` on R2 (no question text): pointer index.json (short cache, network first, IndexedDB copy),
  immutable `m/<module>-<8 hex>.json` (+ `c/<subject>-<8 hex>.json` for the owner console), bank route `LINKS_RE`.
  `tools/prep-links.mjs fetch|build|confirm|verify|publish`: conservative automatic matching (title/tag/entity phrases,
  upper-case-only acronyms, words two articles share dropped; pipeline x.links at 95 after id checks; the keyed answer
  92, distractors capped 50, the odd-one-out 60, explanation-only 55; non-clinical subjects get no protocols; one KB id
  key for the mixed lower/UPPER casings), bridge rows (lesson keys, card decks, PYQ parents, related questions across
  modules), threshold 75 for what shows. `confirm` (dry run default; `--run --cap 6`, claude-haiku-5-5 Batch through
  functions/_prep-qgen.js, key file `~/.config/stewardmd/anthropic.env`, workspace header, key never printed, every call
  in `~/prep-data/assessment/spend-ledger.tsv`) re-scores low-confidence pairs on blind stem-only prompts. Client merges
  pipeline links with the shard, re-checks lessons/cards against the live indexes, resolves related stems from cached
  modules (3 modules, 5 rows).
- **Tests:** `test/prep-reason.test.mjs` (switch, links, action choice, shard/related merge, body order/collapse/escape,
  slot acts, loader + CSS) and `test/prep-links.test.mjs` (casings, matcher floors/caps, expText, phrases, route, confirm
  shape, one-module build); fixtures `test/fixtures/prep-reason/` (6 new-field + 2 old items, links shards, modules,
  lesson, deck); headless `test/run-prep-reason-ui.mjs` (Chrome + WebKit, 390x844 + 820, light + dark, Playwright route
  serving; BROWSERS=/SIZES=/THEMES=/SHOTS=).

## Tests & Assessment Engine M1 (2026-10-10, branch `feat/prep-tests2`, prep62; flag `smd_prep_tests2`, default OFF)
Plan: owner "Tests & Assessment Engine" plan; audit `~/prep-data/assessment/AUDIT.md` (C, E, F). Code only, $0 API spend.
- **Profiles as data.** `prep/assess/profiles/<exam>.json` (neet-pg 2026.1.0, ini-cet 2027.1.0 (January 2027 Part A, owner PDF), fmge 2026.10.0, neet-ss 2025.1.0, ini-ss 2026.1.0 (January 2026 Part A, owner PDF: Stage I 80 Q, 90 min, +1/-1/3, 50% to qualify; Stage II not simulated) official; usmle-step1 2026.5.0 provisional), every format/navigation/scoring rule with provenance (official + bulletin section, or inferred + note). Compiled by `tools/prep-profiles-build.mjs` to `prep-profiles.js` (ES5, also require()-able). `prep-assess.js` (pure engine) derives prep.js `MOCKS` (legacyMocks, the pre-flag patterns, unchanged), `functions/_prep-arena.js SCHEMES` (schemes) and `functions/_prep-core.js EXAM_PROFILES` (coreProfiles). `test/prep-assess.test.mjs` fails on drift. `prep/profiles/*.json` (old readable copies) are untouched and still tested.
- **Assembly.** `assemble(profile, type, opts, bank)`: eligible items only (no flag, not withdrawn, not excluded, item-quality sidecar does not block: requires_review/rejected/retired, disputed key, rubric "fail"; "approved" never required, owner decision 5), no duplicate id or normalised stem, official quotas (FMGE blueprint) never filled from other subjects (shrink + reason), bank-proportional spreads for exams with no official split, deviations recorded, refusal below the minimum, seeded (daily 10 = exam + IST date).
- **Locked sections** in prep.js's runner (`r.sc`): only the open section is answerable/navigable, Submit section (confirm says the official rule: no early exit in NEET-PG/INI-CET/FMGE/NEET-SS; practice allows it, unused time is lost), auto-submit at 0, section summary (locked), Start next (its clock starts on that tap; no question visible meanwhile). Clock rule in the `prep-assess.js` header: charge max(monotonic, wall) while running; after a kill the whole wall gap since the last save (every answer and every 5 s, IndexedDB `prep-bank/files` key `run:t2`) is charged; a clock moved back > 2 min ends the section.
- **Tests segment (flag on, `prep-tests.js` + `prep-tests.css`):** resume card, Daily 10 (exactly 10, 10 x profile pace, counted once a day in `s.t2d`), exam cards (full, one part, one section; NEET-PG previous-format 200-question practice link), subject/topic/diagnostic/Today's set/weak/mistakes/custom, PYQ row. Pre-test screen shows size, time, sections, marking, scope and deviations. Result: marks by profile, counts, accuracy, time, average, by section/subject/difficulty, practise next, own earlier attempts, build record; record in IndexedDB `t2r:<id>`, summary in `s.t2h` (30).
- **Flag-on only:** readiness renamed "progress score" with a not-a-chance-of-passing line (prep-plan.js); Arena "Rank X of N" only from N >= 100 (`RANK_MIN_N`); AIPGMEE 2012-2016 recall sets are topic sets only (no timed paper, owner decision 9); opt-in de-identified item statistics (asked once on a result, `smd_prep_stats`; `functions/api/prep/stats.js` validates and answers 202 stored:false until the owner binds D1 `PREP_STATS_DB`, then aggregate upserts only).
- **Not built (M1):** image-based and case-based test types (no index count of image items; no case flag), INI-CET combination-item share (prospectus gives none; recorded, not enforced), item-quality writers, server-side analytics storage binding.
- Tests: `test/prep-assess.test.mjs`, `test/run-prep-tests2-ui.mjs` (Chromium + WebKit, generated 19-subject bank).
## Lesson figure redraws (2026-10-10, branch `prep-redraw`)
Owner: redraw the ~482 lesson drawings as modern flat-vector art (book figures stay for every real scan and every
figure without an accepted redraw). The art carries no text; teaching labels are re-set by us in Inter at the book
positions (spot/marks targets omitted from the `-ai1-h` quiz variant). No identifiers, brands, watermarks, figure
numbers or R-L letters. Book credit kept; the book figures are never called "original" in shipped text.
- **Swap** `tools/prep-redraw.mjs` (`applyRedraw`, `webpSize`, `checkMap`): `publish --stage DIR --map map.json`
  re-downloads the LIVE lesson index and every affected live lesson, swaps `vis.src` to `<base>-ai1.webp`
  (`-ai1-h.webp` for spot/marks steps, compare pairs untouched), recomputes `ar`, writes `v{r+1}`, refuses if `r`
  moved, uploads media then lessons then the index, refreshes share IDs. `verify` checks every live image answers
  200 with the mapped dims. Map + source dims in `prep/redraw/`. Test `test/prep-redraw.test.mjs`.
- **Finish** `tools/finish-g1.sh` (helpers `finish-g1-*.py`): when `full/G1-DONE` exists, streams the 964-image Vertex
  batch from GCS, undoes the `meta-g1.json` padding, QAs each candidate (tesseract: unlabeled art must be word-free,
  labeled art only our words; aspect within 3%; Claude vision judge on the Messages Batch API, Batch 50% off, every
  batch appended to `spend-ledger.tsv`, $6 ceiling with a dry-run estimate first), picks the best passing candidate
  per figure else keeps the book figure, renders `-ai1`/`-ai1-h` (webp q80 m6, width <= 900), writes `verdicts-g1.tsv`,
  contact sheets `review/sheet-g1-*.jpg` (~40 sampled accepted, book | redraw | quiz, spot/marks boxes overlaid) and
  the hardest 15%, publishes in waves of ~100 with per-file SHA verification, then `prep-ids publish --yes` + `verify`
  and `prep-deid-audit` (generated-art pattern covers `-aiN(-h)?`). Spot/marks alignment is overlaid programmatically;
  mismatches keep the book figure. `--dry` replays steps 2-5 on the 10 pilot figures without publishing. Resumable via
  per-step markers; intermediates deleted (2.6 GB disk). Run book: `full/FINISH-README.md`. No app files change: no OTA.


## KnowYourIQ insight (2026-10-14)
- `prep-insight.js` (loaded after `prep-coach.js`): stem-wording question type, per-set analysis, device tallies `ky_q`/`ky_ty`/`ky_cal`. Flag `smd_kyiq_insight` (default ON, `0` = old result). Tests: `test/prep-insight.test.mjs`, `test/run-kyiq-insight-ui.mjs`. See [[decisions/Decisions]] 2026-10-14.
- Review is a swipe pager (`rvp`, `rvGo`, `paintReview` in `prep.js`). Retagging confidence after the fact does not update `ky_ty`/`ky_cal` (only the older coach counters).
- **Nucleus360 entry (2026-10-14):** a row leads the Practise group on the PrepNucleus home (`n360-hub`), and the module screen's Nucleus360 button now comes first. `prep-nucleus360.js` did not export `act`, so tapping the old module button threw `G.PREP_NUCLEUS360.act is not a function` (nothing opened); fixed. Covered in `test/run-kyiq-insight-ui.mjs`.

## Content fixes by owners and tester doctors (2026-10-14)
- Review Desk > PrepNucleus reports: owners and registered signers (the Clinical-updates signer list; no new list) get **Edit question** / **Edit lesson**
  on each reported item (`review-prepfix.js`, `window.SMD_PREPFIX`). A question's stem, options and correct option, explanation, key point and up to 3
  images, or a lesson's title and each step's text, spoken line and figure, can be changed. Saves go LIVE at once (owner decision: no approval step);
  History shows who, when and what; Revert removes the fix. The reports list and Restore are now open to signers too (`functions/api/prep/flag.js`).
- Server: `functions/_prepfix.js` (validation, who may edit, image type by bytes) and `functions/api/prep/fix.js` (`?ix=1`, `?module=`, `?me=1`, `?log=1`,
  POST fix, POST `?image=1`, DELETE). KV: `prep:fixix`, `prep:fixmod:<module>`, `prep:fixlog:<kind>:<id>`. Images go to R2 `prep-bank/v90/img/fx-<hash>.webp` (a JPEG or PNG
  keeps its own Content-Type there; the bank route now honours it) and are served by the existing bank route.
- Client: `prep.js` `fixesFor(mid)` after `loadModule` (index asked at most every 30 min; a hung request is cut at 2 s and the module opens uncorrected),
  `applyFix` drops the old per-option reasoning (`r`, `x`) when options or explanation change; `prep-lessons.js` `applyLessonFix` at `lessonFile`.
  `PREP.refreshFixes()` clears this phone's caches after an edit.
- A fix holds only changed fields and the previous fix is merged in. Reverting a single field is not offered; Revert drops the whole fix.
- Images: choosing a file opens a **crop sheet** (`review-prepfix.js` `cropOpen`): drag or resize the box by its corners, shape chips (Free, 1:1, 4:3, 16:9, Original), Rotate in 90 degree steps, output size (800, 1200 or 1600 px, never enlarged) and quality; nothing uploads until Use this crop. Cancel uploads nothing. Pure helpers `fitAspect`, `resizeRect`, `moveRect`, `outSize` are tested through `SMD_PREPFIX._pure`.
- **Edit by ID:** the reports tab has an "Edit any question or lesson by its ID" box (editors only). It takes the share ID shown in PrepNucleus (Q-K92-1RY-GTV or L-...; case, spaces and hyphens do not matter), resolves it through `PREP_IDS.resolve`, and opens the same editor. Previous-year questions (live in their papers) and withdrawn ones are refused with a message; a lesson opened this way learns its module from the lesson file. A raw bank id such as `ana-spleen-q3` is not accepted (no module is known for it).
- Tests: `test/prep-fix.test.mjs`, `test/run-prepfix-ui.mjs`. Not built: editing from inside PrepNucleus itself (only from the Review Desk reports).


## Author: PDF source and publish to students (2026-10-16, prep81)
- **Source:** the owner's Author screen has "Make it from": A topic, Notes, A PDF. The PDF picker, page window, chapter list
  and previews are the SAME code as Create a module (`pdfPicker`/`bindPdf`/`readGround` in `prep-qgen.js`, state in `cs`,
  `pdfUi` says which screen it paints on). PDF text is scrubbed (`prepScrub`) and capped at 200,000 characters, then goes
  to the same `gen` rounds or batch queue as before.
- **Publish live:** Review has "Publish to all students": pick any number (up to 12) of subject + module targets, the same
  approved set goes into each. `op publish` (owner only, `functions/api/ai/_prep-qgen.js`) stores the items in KV
  `prep:fixmod:<module>`.a (the public per-module record of content fixes, `a` = added questions, each with its `sub`)
  and bumps `prep:fixix`; `prep.js` `loadModuleSingle` appends the ones whose `sub` matches. Ids `mk-<sha12>` of the stem so
  re-publishing never doubles a question; 300 added questions a module max. `op unpublish { batch }` takes a batch back
  from every module it reached (the "Take them down" button). No OTA, no Mac step. Existing modules only: a new module
  still goes the staged-CLI route (it needs an index entry).
- **Keyboard bug class:** typing in a search box must never replace the input (iOS drops the keyboard). Fixed in the
  Clinical updates "Diseases this applies to" field and the Review desk Search; only the results list is patched.

## Interactive figures (Anima kit) and the beta-blocker pilot (2026-10-16)
- `fig-viewer.js` (`window.SMD_FIG.open({ src, title, from, query })`): full-screen sheet over anything, iframe of
  `prep/figures/<name>.html` (dark build) or `<name>-light.html` (light), chosen by `body.dark`. z-index 2000 (above the Drugs
  overlay at 1000). At least 760 px wide, so a phone scrolls sideways. Esc or the close button closes it.
- `prep/figures/beta-blockers*.html` are built by `prep/figures/beta-blockers.build.mjs.txt` (copy it into an Anima checkout
  `examples/beta-blocker/build.mjs`, https://github.com/Garinmckayl/anima, MIT, licence in `ANIMA-LICENSE.txt`). Query `?d=1|2`
  presets the toggle (non-selective, beta-1 selective), `?name=` names the drug, `?l=0|2` the sympathetic drive.
  Qualitative model only: no doses, no affinities.
- Entry points: Drugs page (`api.js` `figCard`/`bbKind`: generic's first word against the beta-blocker lists, or a class
  string that says beta-blocker) and a lesson step of `vis.kind "figure"` (`prep-lessons.js`, `phm-beta-blockers` step 5).
- The pages and the new lesson step are AI-assisted content: they still need clinician review (Review Desk) before being called
  reviewed. Test: `test/run-beta-figure-ui.mjs`.

### Figure program status (2026-10-16)
- **Registry** `prep/figures/figures.json` (one entry per figure: drug names -> preset query, class phrases). `SMD_FIG.matchText(text)` is the one
  matcher behind the Drugs card (all figures naming the drug), the MCQ explanation chip (prep.js `figRowHtml`, best match), the lesson step chip
  (`prep-lessons.js` `figChip`) and the Knowledge Library row (`reasoning.js` `kbFigRow`, up to 2). Add a figure = add a spec and run its engine with `--register`.
- **Engines** (`tools/figures/`, need an Anima checkout via `ANIMA_DIR`): `gpcr2.mjs` (two receptor cells), `cascade.mjs` (chain or network of molecules
  with blockable or enhanceable steps, calc nodes, fixed sources, complement edges), `ap.mjs` (action potential curves). `--print-model` lists every
  readout so a spec's `tests` can be written; the build fails if a test disagrees.
- **Wave 1 built (10):** beta-blockers, muscarinic (agonists, atropine-type, cholinesterase inhibitors), raas, diuretics, calcium-channel-blockers,
  anticoagulants, antiplatelets, alpha-adrenergic, antidiabetics, antiarrhythmics. About 1.2 MB for all pages, both themes.
- **Wave 2 built (13):** gastric-acid, nsaids-steroids, thyroid-drugs, cell-wall-antibiotics, protein-synthesis-inhibitors, antibacterial-nucleic-acid,
  antiretrovirals, opioids, dopaminergic-drugs, antidepressants, antiepileptics, anticancer-cell-cycle, lipid-lowering.
- **Wave 3 built (15):** antifungals, neuromuscular-blockers, gaba-sedatives, antimalarials, antitubercular-drugs, antivirals, hormonal-contraception,
  bone-calcium-drugs, antiemetics, haematinics, allergy-mediators, immunosuppressants, antihelminthics, chelating-agents, antidotes. Total 38. Later in Wave 3 (8 more): asthma-copd-drugs, nitrates-pde5-vasodilators (uses a `rest` edge so a PDE5 inhibitor only matters when nitric oxide is present), general-anaesthetics,
  uterotonics-tocolytics, hormone-modulators, gi-motility-drugs, migraine-drugs, local-anaesthetics (three fibre types, multi-output readout). Total 46.
  Specs for the parallel-pathway ones are generated by a small throwaway script (sources -> blockable step -> mid -> output score); the spec JSON is the source of truth. Registry terms are word-bounded; biochemistry and histology
  phrases (eicosanoid, arachidonic acid, parietal cell) were dropped after a scan of the 1,514 lessons. The MCQ bank items live in R2, so MCQ false
  positives cannot be scanned offline; `/tmp`-style scan of lesson text is the proxy.
- **Review state:** all figure text is AI-assisted. Each spec's `sources` says which claims have a linked source and which are textbook teaching
  flagged for review. Nothing is called "reviewed" until the owner signs it in the Review Desk.

## SS scope: NEET-SS group, INI-SS course (2026-10-16, prep81)
- **NEET-SS:** the plan's group (`prep-ss-groups.js`, Medical default) narrows Home (`ssScope` / `ssHomeSubjects`), Tests,
  Coach, custom module and mixed practice. Unchanged.
- **INI-SS:** the plan's course now narrows the same places. `prep-plan.js` `iniSubjects(id)` = the course, its degree's
  general subject (`ss-general-medicine` / `ss-general-surgery` when an SS group holds both; none for `ss-radiology` or
  `ss-biostatistics`), then `ss-biostatistics`. `prep.js` `planSubjects()` returns them course first; `ssScope()` returns
  a scope `{ ini: true, label: "<course> course", subjects }`, so Home reads "Change course" and "Mixed practice across
  your course". Before this, INI-SS Home showed every SS subject (owner's Marrow comparison).
- **Follow-up (owner 2026-10-16, prep82):** NEET-SS Medical group now includes Critical Care Medicine (medicine
  residents; `prep/ss-groups.json` medical `own`, rebuilt with `tools/prep-ss-groups-build.mjs`); the Critical Care group
  stays for anaesthesia residents. INI-SS paediatric courses take MBBS `paediatrics` as their feeder (no SS General
  Paediatrics in the bank); `planSubjects` resolves a feeder outside the NEET-SS tab with `subjectById`. Paediatric
  Surgery keeps General Surgery.
- **Progress score and today's plan** (`prep-plan.js` `examSubjects`) use `H.planSubjects()` when it narrows, else the
  whole tab; before, they ranked every subject on the tab (a urology student got an acid-base lesson).
- **Skipped minutes step:** the plan footer read "of your undefined minutes"; the plan stores and shows 30 (the default
  `planDay` already used).
- Tests: `test/prep-plan-scope.test.mjs` (iniSubjects for every course), `test/run-prep-subject-ui.mjs` (INI-SS Medical
  Oncology and Urology homes, NEET-SS Medical home has no surgical subject). That browser test's older checks (six exams,
  Radiology bank v16 counts, Learn lists) fail on `main` too and were not touched here.

- **Figure viewer is app-like (2026-10-17):** `fig-viewer.js` `appMode()` injects CSS and a zoomer into the same-origin figure iframe: the drawing fits the
  screen width (no sideways scroll), the page scrolls up and down inside the iframe, and the drawing zooms by pinch, double-tap or the +/- buttons and pans with
  one finger only while zoomed. Controls are full width (48 px select, 16 px font), the explanation is a sticky bottom card, sources are a collapsed section.
  Works on every figure page without rebuilding them. Test: `test/run-figure-gestures.mjs` (real touch events) and a 92-page sweep.

- **Wave 3 final batch (4):** insulin-glucose, cardiac-inotropes, mood-stabilisers-antipsychotics, antiprotozoal-amoebicides. **Total 50 figures.** Every high-yield
  class in the plan is covered; remaining ideas (vasopressin, mannitol, vitamins) are optional. Registry terms that match many lessons (insulin) are the
  first place to tighten if the chips feel noisy.
- **Colour layer (2026-10-17):** `fig-viewer.js` `COLOR_CSS` + `legend()` colour every figure at open time (membranes blue, receptors green, G proteins violet, start green, step sky, result amber, damage red, enzyme pills violet, vesicles orange; AP curves blue vs dashed grey), dark and light, with a colour key under the drawing. No page rebuild needed; edit the hues in the `--k-*` variables.

- **Figures complete (2026-10-17): 63 figures.** Final batch (13): fibrinolytics-antifibrinolytics, gout-drugs, inflammatory-arthritis-bowel-drugs, cancer-antibodies-targeted,
  fluid-balance-hormones, central-sympatholytics-pressors, antileprotic-drugs, dementia-drugs, spasticity-muscle-relaxants, stimulants-sleep-drugs, bladder-storage-drugs,
  antibiotics-membrane-dna, gi-protectants-bile. Every drug class on the Drugs page with a distinct mechanism now has a figure; remaining untouched are single-drug
  topics (octreotide, mannitol, riluzole, griseofulvin). All figure text still waits for the owner's Review Desk pass. About 34% of lesson steps now show a figure chip;
  tighten registry terms first if that feels noisy.
- **Viewer v4 (2026-10-17):** figure text uses the system font, not the code font (`--anatomy-mono` overridden on `body.iso`); output lines read as e.g. `heart Heart rate and force increased (up)` with the arrow in brackets and say "not increased" when the drug leaves the line dim (`arrows()`); a Without drug / With drug switch plus a two-row readout comparison sit above the drawing (`compare()`), driven through the page's own drug selector (index 0 is always the no-drug state). Test: `test/run-figure-gestures.mjs`.
- **Viewer v5 (2026-10-17):** organ icons are drawn SVGs (`IC` in `fig-viewer.js`: heart, lungs, kidney, brain, liver, stomach, gut, bone, bladder, uterus, thyroid, vessel, muscle), shown beside output lines, cell titles and result nodes (`organIcons()`) and in the comparison rows (`withIcons()`), chosen by keyword (`IC_RE`; add a row to cover a new organ). Type inside the drawing: Inter Variable for labels, Bricolage Grotesque for titles and outputs, both from `/assets/fonts/` (already in the bundle).

- **Class coverage pass (2026-10-17): 71 figures, 921 drug names.** The rule is one figure per mechanism with a class selector, so a figure serves every drug of the class (e.g. 5-alpha reductase inhibitors: finasteride and dutasteride both open the same option). New: adrenergic-blockers-compared (beta-1, beta-2, alpha-1, nebivolol NO, pindolol partial agonist; carvedilol and labetalol open it), sympathomimetics-receptors (adrenaline, noradrenaline, isoprenaline, phenylephrine, dobutamine, salbutamol; shows the baroreflex), antianginal-drugs, triglyceride-hdl-drugs, glaucoma-drugs, glucocorticoid-effects (4 outputs), reproductive-axis-drugs, heart-failure-drugs. Options added to existing figures: acarbose and meglitinides (antidiabetics), mannitol (diuretics), MAO-B and COMT inhibitors (dopaminergic). Multi-output figures use `build2` (throwaway generator in the session; the spec JSON is the source of truth).
- **Class coverage pass 2:** sex-steroid-replacement, targeted-immunomodulators (JAK, IL-6, IL-17/23, abatacept), acne-skin-drugs, cough-mucus-drugs, antidotes-specific, dependence-drugs, anti-obesity-drugs, chemotherapy-supportive-drugs, ms-immunotherapy; options added: ethosuximide and topiramate (antiepileptics), bupropion (antidepressants), dipyridamole and cilostazol (antiplatelets), sugammadex (neuromuscular blockers), mifepristone, nifedipine and indomethacin keys (uterotonics). Total 80 figures.
- **Scenery layer (2026-10-17):** flow-chart figures get drawn organ art and cells at open time (`scenery()`, `IC` art in `fig-viewer.js`): start nodes are vesicles, step targets are cells with a lipid bilayer (blue heads and tails) with receptors, channels and transporters drawn as helices crossing the membrane where the arrow enters (`MEM_RE` picks the steps), result nodes are tissue, damage nodes are a broken membrane, and any node or output line that names an organ shows the organ illustration (heart, lungs, kidney, brain, neuron, liver, stomach, gut, bone, bladder, uterus, thyroid, vessel cross-section, eye, muscle, skin, joint; add a row to `IC_RE` and art to `IC`). Art is drawn in this repo; the Anatomy repo (wheresryan22/anatomy, MIT) was reviewed but its isometric machine kit is not used for organs.

### Scene figures (machines, not cascades)
- `hemodialysis` (tools/figures/scenes/dialysis.mjs, `.page.js`, `.css`): original animated haemodialysis machine built from the Anatomy kit (iso solids, lathe, tubes) plus Anima styling. Run `ANIMA_DIR=... node tools/figures/scenes/dialysis.mjs`. Registry entry has `scene:true` and no drug names; spec file is a stub with `kind:"scene"`.
- Layout: a dialysis chair with the patient and access arm beside a floor-standing machine (pump and syringe on its front face, upright dialyser, drip chamber, saline pole), three pressure dials, fibre cut-away and patient gauges. Reference schematic checked for missing components only; all drawing is original.
- `compare()` in fig-viewer.js reads `data-without` / `data-with` on `#drug` for the switch labels (viewer token fig7).
- Next scenes planned: sepsis pathogenesis, airway type-2 vs non-type-2 inflammation, graft rejection.
- `hemodialysis-simple` (tools/figures/scenes/dialysis-bench.mjs): the first, flat bench layout of the same figure, reached by the "Show simple bench view" button on the unit page (and back). Not in the registry; the button carries the Without/With setting and blood flow across via `?d=&l=`. Both generators share `dialysis.page.js` and `dialysis.css`.
- Cell-scene figures on the shared framework (`bio-scene.mjs`, `bio.lib.js`, `bio-scene.css`; each scene is `<name>.mjs` + `<name>.page.js`, run with ANIMA_DIR set): `sepsis-pathogenesis`, `airway-inflammation`, `graft-rejection`. Each has a model (`modelOf`, asserted by TESTS), a level slider, a treatment select (Without = setting 0, With = last non-zero via data-without/data-with), gauges and hover text. Never put CSS `opacity` on a pooled particle class: it overrides the opacity attribute.
- Pathophysiology scenes (same framework): `acs-myocardial-infarction`, `shock-types`, `heart-failure-pathophysiology`, `cardiac-conduction-ecg`, `coagulation-dic`, `hypersensitivity-types`, `tb-pathogenesis`, `hiv-pathogenesis`, `malaria-life-cycle`, `dka-pathophysiology`. Each has `<name>.reg.json` (the registry entry) beside its generator. Candidate topics still open, ranked by lessons mentioning them: nephron/AKI/nephrotic vs nephritic, respiratory V/Q and acid-base, portal hypertension, endocrine feedback axes (thyroid, adrenal), raised ICP, apoptosis and cell injury, leukocyte adhesion, pulmonary embolism, fluid and electrolyte (Na, K), calcium/PTH, pregnancy/labour, fetal circulation, glycolysis/TCA.
- **MaiK modules run on Vertex (2026-10-28, owner: "use the existing MaiK AI").** `qgenConfig(env).provider`: `vertex` when `VERTEX_API_KEY` or `GCP_PROJECT` exists (default), `anthropic` when `PREP_QGEN_PROVIDER=anthropic` with the Claude key or when only that key exists. Vertex goes through the router's injected `callGemini` (`callVertex` in `functions/_prep-qgen.js` maps the Messages-shaped body, converts the JSON schema with `toGeminiSchema`, maps usage and finish reason). Models: gen `PREP_QGEN_MODEL` (default `ACCURATE_MODEL`), verify `PREP_QGEN_VERIFY_MODEL` (default `MODEL_HARD_DEFAULT`), costed from `_ai_usage` MODEL_RATES. Owner batch ops (`bsubmit`/`bpoll`) stay Claude-only and answer 503 `batch-provider` on Vertex. Caps, wallet, gates and verifier unchanged.

## Import MCQs (2026-10-28, owner: no AI tokens)
- **What:** `prep-import.js` (`window.PREP_IMPORT`, optional in `prep-loader.js` after `prep-qgen.js`, token prep89) turns questions that already exist into a module with no AI call. Two inputs: (1) JSON from the template (`PREP_IMPORT._pure.template()` / `.prompt()`: the user gives the prompt + PDF to ChatGPT or Gemini and pastes the JSON back; format `stewardmd-mcq-v1`, tolerant of code fences, a bare array, aliases, 5 options, "Option B", several pasted blocks); (2) a PDF in the INI-SS recall layout (`MCQ n:`, Question Stem, Options, Correct Answer, Why Correct, Why Other Options Are Wrong incl. "Options B, C, and D:"), parsed on the phone by `parsePdfLines`. Bad questions are skipped with a reason, never silently.
- **Student:** Menu and QBank rows "Import MCQs" (`g-imp`): a PRIVATE deck on the phone (manifest `source.type "import"`, `prov "hand"`, items `gen "hand"`, no `qg` block, no network). The deck screen shows "Imported module with N questions" (no 50 cap, no "make more").
- **Owner:** Author > "Import MCQs (no AI)" (`g-imp-owner`) pushes the questions into `au.list` undecided (ids `imp_<sha12>`, no `qg`, review shows "Imported, not checked by MaiK"); Approve all, then the existing publish op (`mk-<sha12>` ids, 200 a call) puts them in chosen subject modules for every student.
- **PDF reading gotcha:** the app's `PREP_SRC.readPdfPages` scrubs hyphens and brackets and drops pages it calls "garbled" (lost MCQ 1). Import reads `getTextContent()` directly (`hasEOL` = line end). Google Docs exports carry `( ) [ ] - : < > + ~` as private-use glyphs U+E081.. which `decodePua` maps (table aligned against poppler on the recall PDF; `>=`/`<=` are glyph pairs). Unknown glyphs are dropped and the screen says how many. If a PDF is not in the layout the screen says so and points to the JSON route.
- **Verified:** the real 70-page recall PDF gives 68 questions in headless Chromium, identical (alphanumerics) to poppler text. Tests: `test/prep-import.test.mjs` (fixture `test/fixtures/import-recall-sample.txt`).
- **Per-option reasons, topic explanation, publish fixes (2026-10-28, prep91):** `normQ` reads `topic_explanation` (aliases `topic_notes`, `notes`, `concept`, `background`; line breaks kept, 3,000 chars) and `toItems` stores it as `x { key: exp, others: {A..D wrong-option reasons}, notes }` (only when a topic explanation exists), so the answer screen shows "Why A is right", the key line, the topic notes below, and each wrong option's own reason (`r`). Template filler ("X is not the best answer because it does not match the defining feature...") is dropped and counted; the import summary says how many and how many questions still lack a reason for some wrong option. `prompt()` and `promptFor()` now require: the COMPLETE explanation (no shortened sentences; a JSON conversion of the NEET-SS recall PDF had cut 18 of 46), a specific reason for every wrong option ("Option B is wrong because ... It would be the answer if ..."), never a generic line, and a 3 to 6 sentence `topic_explanation`. **Publish** (`functions/api/ai/_prep-qgen.js`): `cleanItem` keeps `x`; imported items are stamped `gen "hand"` (no `pv`/`src.maik`) and are never labelled AI; publishing a question again REPLACES the live copy (it used to be skipped, so a corrected import never updated), `updated` is returned and the item moves to the new batch; new owner ops `plist` (every published question by subject and module, text cut to 160) and `pdelete` (`{ all: true }`, or `{ targets: [{ subject, module, all: true | ids: [...] }] }`; only `rec.a` is touched, content fixes in the same record stay; the module key is deleted when nothing is left). Author > "Published questions" (`g-pubs`, `openPubs` in `prep-qgen.js`): list by module, select any, "Delete selected", "Delete all in this module", "Delete everything published"; it reads the server list, so it works after a reload (the old "Take them down" only knew the last batch from this phone). Tests: `test/prep-qgen.test.mjs` (upsert, x, hand label, list, selective and total delete), `test/prep-import.test.mjs`, headless `test/run-prep-qgen-ui.mjs`.
- **New module from Author publish (2026-10-28, prep93):** Publish has "Or create a new module in this subject" (title, 3 to 80 chars; `g-atnew`). `op publish` targets `{ subject, title }` (no `module`) create the module: id `au-<slug of the title>` (a clash with another subject adds `-<4 hex of the subject>`; the same title again reuses it), registered in KV `prep:newmods` `{ subject: [{ id, title, ts }] }`; the questions are the published ones in `prep:fixmod:<id>`. `GET /api/prep/fix?ix=1` now also returns `nm { subject: [{ id, title, n }] }` (only modules with live questions); `prep.js` `addedModules` (called from `loadIndexRaw`, 2 s race) pushes each as an index row `group "added", added: 1`, the subject screen lists them under "Added modules", and `loadModuleSingle` skips the missing bank file for them. A module with no published question left leaves the registry (`pruneNewMods` after unpublish and pdelete). Limits: 40 new modules a subject; the module list refreshes with the fix index (up to 30 min on a phone, 5 min on the server cache); added modules are not in taxonomy.json, so they have no cross-links, lessons or Nucleus360 link. Tests: `test/prep-qgen.test.mjs`, `test/run-prep-qgen-ui.mjs`, headless `test/run-prep-addmod-ui.mjs` (synthetic `test/fixtures/prep-addmod/fix.json`).
- **NEET-SS group scope (2026-10-28, prep95):** `prep/ss-groups.json` kinds are `medical` (own + medical core + Biostatistics), `surgical`/`own` (own + Biostatistics) and the new `only` (own subjects only). `medical-oncology` and `critical-care` are `only` (see Decisions 2026-10-28), so the Medical Oncology group lists Medical Oncology alone; Respiratory and Radio-diagnosis are `own` (no medical core), the Medical group has no Medical Oncology, and INI-SS Medical Oncology gets General Medicine from `INI_PAIR` (`prep-plan.js`). Rebuild with `node tools/prep-ss-groups-build.mjs` (writes `prep-ss-groups.js`). Test: `test/prep-ss-groups.test.mjs`.
- **Stage is not publish (2026-10-28, prep94):** Review has two routes: "Stage N for the Mac command (not live)" (`op stage`: saves the set to R2 for `tools/prep-qgen.mjs publish`, and REMOVES the approved questions from the Review list) and "Publish to all students" (live, no Mac). An owner staged 60 questions by mistake and thought they were live. The button now says "not live", the staged panel says "Staged, NOT live" and offers "Put these N back in Review" (`op stageget`, owner only, returns the staged items; they come back approved, so they can go live with Publish, existing or new module). Test: `test/prep-qgen.test.mjs`, `test/run-prep-qgen-ui.mjs`.
- **NEET-SS Oncology recall module (2026-10-28):** the owner's recall PDF (Part I oncology 46, Part II general medicine and statistics 20; Part III is 15 fragments with no usable stem, Part IV an index) is published through Author > Import MCQs, not as a bank overlay (an `iniss2` overlay was built and removed: it needed an R2 upload from a Mac and phantom-counted 46 questions). Recall text never enters git (public repo, same rule as PYQ).
- **Custom prompt (2026-10-28):** the Import screen builds the prompt from exam (7 profile ids), subject, topic, count (10 to 40) and difficulty (`promptFor`), with "Copy the prompt", "Open ChatGPT" (prefilled `?q=`), "Open Gemini" (prompt copied first) and Share. The prompt is written so any LLM answers at once with one code block of JSON (no questions back, no intro, no tools, a validity and answer-key self-check at the end, explanation rules: 2 to 4 sentences with mechanism and take-home, `why_wrong` per option). The reply comes back pasted or as a .json/.txt file; the template carries `exam`, `subject`, `topic` so the module name defaults to the topic. The convert prompt (`prompt()`) uses the same reply rules for an existing PDF.

## Study tools and revision timetable (2026-10-30, prep99)
Owner: match other QBanks on bookmarks-plus features. Decision: [[decisions/Decisions]] 2026-10-30.
- **Files:** `prep-tools.js` + `prep-tools.css` (`window.PREP_TOOLS`, acts `x-*`, flag `smd_prep_tools`, default ON,
  `?tools=0` off) and `prep-timetable.js` + `prep-timetable.css` (`window.PREP_TT`, acts `tt-*`, flag `smd_prep_tt`,
  default ON, `?tt=0` off). Both optional in `prep-loader.js`; with either missing or off, every screen is as before.
- **Cross out:** a toggle beside each option before the answer, in practice and timed tests (`r.strike`, run only).
- **Notes:** pencil in the study bar (not in a timed test), note under the explanation; store `qn[id] = [s, m, text, ts,
  stem]`. **My notebook** (home Practise and You): Notes and Marked in tests (`mk[id] = [s, m, ts, stem]`, written when a
  timed test finishes with questions marked), Practise these reloads them from their module files. `qn`, `mk` and `tt`
  sync through `prep-sync.js` (MAPS / SCALARS).
- **How others answered:** `GET /api/prep/stats?pct=1&ids=` (public, 60 ids, cached 30 min) returns an item only with
  `PCT_MIN_N` = 30 answers. Practice answers are POSTed (type `practice`, no id) only with `smd_prep_stats = "1"`, the
  same opt-in as Tests 2; the switch is also in **Progress and data** (You). Nothing is estimated or seeded.
- **Rank:** `functions/_prep-rank.js`, served by `/api/prep/stats` (`?rank=1`, POST `kind: "rank"`; one public door for the
  security scan's allowlist), D1 `prep_score_hist` (k, bin = pct x 10, n); apply
  `prep-arena-worker/migrations/0006_prep_rank.sql` first. Key `<profile>:<type>[:<paper>]`. Opted in: POST adds the
  score; else GET reads. `rank`/`percentile` null under `MIN_N` = 20. Shown in the Tests 2 result's Analysis tab.
- **Setup sheet filters:** New or repeat gains "With my note" and "Marked in tests" (hidden when the pool has none).
- **Reset progress** (You > Progress and data): one subject (its cards, conf, mod, mt, coach, ky_q, ra) or every subject
  (also streak days; test history only when ticked). Bookmarks, notes, decks, settings stay. Refused with sync on.
  Limits (owner 2026-10-30): one reset in any 3 months and at most 3 in any 12 months (`resetQuota`, log `store.rsl`,
  synced as a scalar). A subject reset counts; a reset that cleared nothing does not. Clearing the app's data also wipes
  the log, but it wipes the progress with it.
- **Timetable:** superseded by ReWise (below). A stored v1 subject timetable (`tt.v === 1`) switches to ReWise on the
  next home draw.
- **Tests:** `test/prep-study-tools.test.mjs` (pure + server) and `test/run-prep-tools-ui.mjs` (headless; SHOTS=<dir>).
- **Gotcha:** `.pn-panel .pn-btn:not(.pri)` (prep.css) beats a plain `.pn-btn.x`; the red Reset button needs the panel and
  sheet selectors too.

## Play (2026-10-30, prep100)
Owner: "features that make PrepNucleus unique, Gen Z oriented, build all". Decision: [[decisions/Decisions]] 2026-10-30 Play.
- **Files:** `prep-play.js` + `prep-play.css` (`window.PREP_PLAY`, acts `v-*`, flag `smd_prep_play` default ON, `?play=0` off;
  optional in `prep-loader.js`). Server `functions/api/prep/play/[[path]].js` + `functions/_prep-play.js`, D1 tables in
  `prep-arena-worker/migrations/0007_prep_play.sql` (apply before focus, spot board and mnemonics work). Squads live in
  `functions/api/prep/social` + `prep-social.js`; revenge in `prep-arena.js`.
- **Home Play section:** a sideways strip (`.pn-strip`): Spot diagnosis of the day, Boss battles, Quick fire, Voice mode,
  Focus room, Wrapped, Season (Arena on). Streak freezes moved to Your progress (`PREP_PLAY.freezeRow`, 2026-11-17).
  Swipe feed IS PrepReels since 2026-11-17: `v-feed` and `PREP.open({ play: "feed" })` go through `feed()` -> `PREP_MEDIGRAM.open`;
  the old feed (`openFeed`, `#pvFeed`) runs only when PrepReels is off (`?medigram=0`), and only then shows its row.
- **Swipe feed:** vertical scroll-snap cards from 4 random plan modules; a pearl after every 3rd question (only from a
  question already passed), an image card (eye/PSM atlas) after every 5th. Answers record through `HOST.record`.
- **Spot diagnosis:** pool = `prep/imglearn/eye.json` + `psm.json` (now copied by build-www; the Eye and PSM atlases were
  empty in the app bundle before). Pick = hash of the IST day, so everyone gets the same image; right dx + 3 from its deck.
  10 s. Store `spot`, `spoth[day]`; board POST/GET `play/spot` (Arena consent; right answers by ms).
- **Boss battles:** per plan subject, 20 questions hard first (`bossPick`), 3 lives (`r.onAnswer` ends the run at 0),
  `custom` result; store `boss[sid] = { won, best, tries }`.
- **Quick fire:** one question (a due one when the draw has one). Deep link `PREP.open({ play: "quick" | "spot" | "feed" |
  "focus" })` for widgets, watch and notifications; the native widget and watch faces themselves are NOT changed yet
  (Swift/Kotlin, needs a Mac build).
- **Voice mode:** all speech goes through `window.PREP_VOICE` (Phonon 31M, as the lessons) since `prep131`: `unlock()`
  synchronously in the Play row tap, a first download shows the `.pn-vdl` card ("One time, 65 MB") in the voice bar and
  reading waits for it, a saved voice loads quietly; missing/unavailable/error/too-slow (`voiceChoice`) or one failed
  sentence falls back to the system voice chosen by the lessons' `bestVoice`, text shaped by their `sayText`/`sayChunks`
  (no copy in prep-play.js). `hush`/`stopVoice` stop Phonon too, `stopVoice` `release()`s it like the lessons' leave,
  backgrounding hushes and invalidates the token, a length-based watchdog (`sayWatchdogMs`, scaled by rate) keeps a hung
  `say()` from stalling the session, and the mic opens 250 ms after playback ends (re-`unlock()` after a mic session,
  system fallback when `play()` rejects). Listens through `SMD_NATIVE.transcribe` only when
  `Capacitor.Plugins.SpeechRecognition` exists (it throws otherwise), else Web Speech; native ranked alternatives now
  reach JS via `opts.onMatches` in `native-bridge.js` (the plugin already sent them; JS used to keep only the first).
  `parseVoice`: risky letter words (a, to, for, be, see, the, eight…) count only as the whole utterance or after a
  strong cue (option/answer/letter/choice), natural phrases ("I'll go with B", "my answer would be D"), joined forms
  (optionb, b.), repeats, numbers, corrections after "wait", negations and letter ties give null; option words are
  normalised both sides (Greek symbols as words, hyphens as spaces, number words as digits, "%" as percent) and match
  exactly first (60% or one word found in only one option with everything heard belonging to it; joined splits and
  spelled acronyms join; a fragment like "a beta" never commits), fuzzily only with one clear winner, identical or
  fully tied options give null, and a leading "I think" or trailing "is the answer" never blocks the match; bare
  example/NATO words (apple…elephant, alpha…echo) count only as the whole utterance when no option uses the word,
  "A for apple" answers from the letter before "for", and commands are whole-utterance phrases (repeat/skip/stop in
  natural phrasing, slower/faster one clamped step) that an option's own words still beat ("stop codon"); a sentence
  merely containing the word never fires. Partials commit a fast set (standalone letter, whole-utterance command) held
  500 ms and everything else that parses held 1200 ms (`partialVote`). Every prompt steers to "option B": listening
  reads "Listening… say option A to D, or read it", a first miss shows what was heard (`Heard "…"` / `Nothing heard.`,
  status only, never logged or sent) and speaks "Sorry, say option A to D, or read the option.", two misses wait for
  a tap, listening runs about 10 s and extends briefly mid-word. Bar (`prep133`): speed (the lessons' `lsp.r`,
  `nextSpeed`/`speedLabel`, used by Phonon `say`/`prefetch` and the system voice; while listening it only saves,
  during reading it restarts the current block), Repeat (stops speech and mic, clears misses, re-reads the question
  or the feedback, `unlock()` in the tap) and Stop voice; stopping (button or spoken "stop") keeps a "Voice off"
  bar with Start voice for the rest of the run across re-renders, Start resumes the same questions with answers
  kept (saved voice reloads quietly, no card), and leaving or finishing clears it fully. iPhone letter check
  (2026-11, code only): with `partialResults` on, iOS `Plugin.swift` resolves `start()` empty at engine start, so
  the bridge never finishes early from that promise, and its `partialResults` listeners attach before `start()`;
  a recognition error after start rejects an already-settled call (a no-op) and ends as `listeningState stopped`,
  so the bridge finishes with the last partial (empty on silence) while a pre-start error (permission, busy mic,
  unavailable locale) reaches `onError`, which Voice mode now treats as "Tap your answer" instead of burning a
  miss; `onDevice: "prefer"` with no on-device en-IN model silently uses Apple's server recogniser in Swift (audio
  may leave the phone, offline it errors into that empty finish). Not verified on a phone; the iOS speech plugin
  never restores the `AVAudioSession` it sets in `start` (no `setActive(false)` in `Plugin.swift`), which only a
  device can confirm.
- **Focus room:** 25/50/90 min, `localStorage smd_prep_focus`, heartbeat POST each minute; live count = heartbeats in
  150 s (`play/focus`). Minutes in `fxm[month]` (under a minute logs nothing).
- **Wrapped:** story cards from the store only (`days`, `wm[month][subject]`, `mod`, `hr`, `boss`, `spoth`, `fxm`), then a
  1080x1920 share image (Filesystem + Share on the phone). Before the 6th of a month it shows the previous month.
- **Seasons:** 8 weeks from Monday 2026-01-05 IST; points = battle win 3, draw 1, each submitted sprint or grand test 1;
  tiers Bronze 0, Silver 15, Gold 40, Platinum 80, Diamond 140; computed from `arena_battles` and `arena_entries` (no table).
- **Mnemonic lab:** under an explained question (signed in): top 5 by Helpful votes, add (6 to 280 chars, no links,
  handles or phone numbers, 5 a day), report (hidden at 3), delete own. Labelled "written by students and not checked".
- **Streak freezes:** earned, never bought: one for a day with 50 beyond the daily goal, 2 banked at most (`frz`);
  `applyFreezes` on the first home paint of a day covers a gap right before today; `specialty-core.js streak()` treats a
  used day as a link that does not add to the count.
- **Squads:** a study group of 3 to 6; GET groups adds `squad, streak, todayAll` (`squadStreak` = days in a row every
  member hit the target); GET `squads/board` ranks squads by questions this week.
- **Revenge:** `battleStep` keeps `log` of closed rounds; the battle end offers "Revenge: replay the N you missed" (study
  run, `norec`, items `_s: "deck"`, `_rv`), then Battle again.
- **Hooks in prep.js:** `HOST.record/finish/poolFor/countFor`, runQuestions `onAnswer`, `onRender`, `norec`; record() calls
  `PREP_PLAY.noteAnswer` (hour, month, freeze earn).
- **Leaving the Arena** deletes play rows (`socialDeleteStmts`).
- **Tests:** `test/prep-play.test.mjs`, `test/prep-play-server.test.mjs`, `test/run-prep-play-ui.mjs` (SHOTS=<dir>).
- **Gotchas:** `app.js` reassigns `window.SMD_AUTH` after boot: a UI test's signed-in stub must be pinned
  (defineProperty), or calls go out unsigned at random. Chromium has its own `window.SpeechRecognition`; stub both names.
  Home bar: the Menu button is `display: none` under the tab bar (a `visibility: hidden` one kept its slot and pushed
  Search in from the edge).



## MediGram (proposed, 2026-10-31)

**2026-11-17 rebuild:** PrepReels now runs on the real bank (random modules across every subject of the exam), mixes questions, pearls, lessons, images and the cleared CliniX videos (played through the `stewardmd.in/_site/yt` shim, since YouTube rejects capacitor://). Files: `prep-medigram.js` (feed), `prep-medigram-media.js` (shim player), `prep-medigram-data.js` (`mixFeed`, flags, break timer). UI test: `test/run-prep-medigram-ui.mjs`. See Decisions 2026-11-17.

Optional short-form adaptive learning feed inside PrepNucleus: MCQs, explanations, first-party micro-lessons, curated clinical discovery and spaced recall. Reuses the existing bank, lessons, My Mistakes, bookmarks and FSRS-6; it does not create a parallel learning engine. Proposed flag: smd_prep_medigram (default OFF). YouTube is an optional compliant public-video source only; personalised Shorts feeds are not imported or cloned. Smart Break is time-bounded and deferred until the Study Feed is validated. Full product, architecture, rollout, policy, privacy, measurement and test plan: [[plans/PrepNucleus-MediGram]].


## PrepNucleus Sound (proposed, 2026-10-31)

Optional background-music layer for reading, MCQs, lessons, MediGram and mock-test preparation on Android and Web/PWA. One provider-independent Sound Dock supports embedded playback where officially permitted and external-app handoff otherwise. Proposed flag: `smd_prep_sound` (default OFF; requires `smd_prep`). MVP starts with provider handoff plus a first-party licensed-audio path; Apple Music is the first embedded catalogue candidate subject to Android SDK and commercial validation. Spotify remote controls/streaming require written commercial approval; no unofficial provider APIs or scraping. Full architecture, provider matrix, Android/web lifecycle, privacy, licensing, rollout and test plan: [[plans/PrepNucleus-Sound]].

## ReWise, the revision plan (2026-10-31, prep101)
Owner: "see the timetable your PrepNucleus vs ChatGPT created, find the flaws, name it ReWise"; "revision should be
integrated into the app, reminding us what to read, what to practise". Decision: [[decisions/Decisions]] 2026-10-31.
- **Why v2:** v1 planned by subject, so a one-subject paper (NEET-SS Medical Oncology, 104 topics) showed "Medical
  Oncology" on every day. It had no grand tests, no daily routine, no use of weak data, and did not flag a past exam date.
  Its lists also sat at the left edge on the iPad: `.tt-week { margin: 0 }` beat `.pn-body > * { margin: auto }`.
- **Files:** `prep-timetable.js` (still `window.PREP_TT`, acts `tt-*`, flag `smd_prep_tt`), `prep-timetable.css`. Pure
  planner exported for node: `tierOf whyOf priority pack kinds plan blocks missed readSet weakest summary`.
- **Store:** `tt = { v: 2, ex, start, end (first reading by), off, gt (weekday or -1), hrs, order, weak: { mid: 1 },
  days: [{ d, k, t?, g? }], strong, topicsAll, tk: { day: { block: 1 } } }`. Exam date stays in `pl.date` (the editor
  writes it there). Synced as the `tt` scalar.
- **Day kinds:** learn (topics), gt (Friday by default, never in the first 3 days or the taper), gtr (next study day:
  error review + repair on the 3 weakest topics with 10+ answers), rev (whole sections, weakest first, 3/4 of the
  revision days), mixed, taper (last 2 days when the exam is 10+ days out), rest, exam.
- **Topic tiers (own numbers only):** 1 weak (ticked, <60% over 10+, or a quarter guessed/confused), 2 under 10
  answers, 3 rest, 4 strong (80%+ over 30+, no first-reading day). Reasons shown under today's topics.
- **Blocks (share of hrs):** learn = recall 10, read 30, topic MCQs 25, mixed 15, errors 15, quick recall 5; questions
  at 1.5 min each, reviews 0.5 min. Each block has Start/Open (p-go items, l-open, module, tt-err = mistakes, k-open)
  and a tick (`tt.tk`).
- **Integration:** `PREP_TT.planItems` makes Today's plan when ReWise is on (`prac` and `mix` items: progress = answers in
  their modules since the plan was made, `modAnswers`; a grand test is `mock` with `full`). `PREP_PLAN.ensure(h)` makes the
  plan from the ReWise screen. `PREP_TT.notice(h, 0|1)` gives "Read X. Practise N questions on Y." for the snapshot
  (`rw`), smart nudges (`rw_today`, `rw_next`; never on a rest day) and the daily reminder (title "ReWise: ...").
- **Missed days:** a past learn day whose topics have no answer since that day. Re-plan lays the unread topics from
  today; nothing is doubled up.
- **Block progress (today):** measured where the app can see it, so the tick sets itself: Recall, Topic MCQs, Mixed
  MCQs, the grand test and a lesson from Today's plan items; Error review from its own run over My mistakes (newest
  first, `tt.ac[day] = { err, errT }`, counted by the runner's `onAnswer`); Quick recall from flashcards graded today
  (10 to 40). Reading notes without a lesson stays a hand tick (`tt.tk`). Mixed never shares a module with today's
  topics, so the two counts stay apart.
- **QBank modules per day:** under Today, the day's modules (learn: its topics; rev: its sections' modules, 8 shown then
  Show all; review day: the repair modules), each with its question count (`tt.tn`, real counts from the indexes only),
  unique questions seen (card keys), accuracy, misses in the test, a seen bar, and `data-act="module"` to open it.
  Question targets never exceed what the modules hold. The PDF's date table names the modules with their counts.
- **Grand test review:** prep.js now keeps each finished test's misses in `mh[]` (`wq` ids, 150 max; `wm` per module).
  A test day's First review and the review day's Error review become "Name each error" (`tt-gtrev` screen: each miss
  still in My mistakes with the runner's four reasons, saved as `mt[id][2]`; "Answer these again"). The block ticks when
  every miss is named; the review day repairs the test's 3 most-missed modules (fallback: weakest overall) and says
  "From Fri's test: 12 misses, 8 named: Did not know 5, ...". Pure: `lastTest missTop tagCounts`.
- **Checked on the real bank:** NEET-SS Medical Oncology, 46 days at 8 h: 92 topics with questions, 3 to 6 a learn day,
  weekly test and review, 3 section sweeps, mixed, 2 light days. Several topics: the card heading reads "4 topics,
  weakest first" with each topic and its reason below.
- **PDF:** "Share the plan as PDF" draws the whole plan (routine, own-number priorities, every remaining day, the
  grand test protocol, rules) with `pdfDoc`, a small PDF 1.4 writer in the file (Helvetica, WinAnsi, AFM widths for
  wrapping, no library). The phone shares it through Capacitor Filesystem (CACHE) + Share; without the plugins (the
  test harness) it is a download (`window.__rwPdf`). `PREP_TT._pdf(h)` returns the bytes for tests.
- **v1 switch:** a stored subject timetable becomes ReWise by itself on the next home draw (same subjects, dates and
  rest days, grand test Friday unless Friday is a rest day), with a one-time toast.
- **Tests:** `test/prep-rewise.test.mjs` (planner, reminders, PDF structure: offsets, lengths, footers, wrapping);
  `test/run-prep-tools-ui.mjs` ReWise section (phone and iPad column, home plan, block progress, Error review run, PDF
  read back with pdftotext when installed, v1 switch, rest day, past exam date).

## Image Library (2026-11-04)

Every PrepNucleus subject screen shows an "Image Library" button next to the atlases (`prep-imglearn.js`, act `il-imglib`), opening the shared central image bank ([[Image Library]], flag `smd_imglib` default ON) filtered to the subject system where one maps. Lesson images (`vis.kind "image"`) and the ECG atlas tracings are part of the bank.

## Celebrations back (owner 2026-11-11)
- Right answers in a row in a practice set burst confetti with the celebration buzz at 3, 5, 10 and every 10 after
  (`streakCele` in prep.js, from `answer()`; practice only, once per question). A boss win is a full celebration
  card with a big burst (`bossDone` in prep-play.js, key `prepboss:<sid>:<t0>`). Both go through the app-wide
  `SMD_CELEBRATE` (smd-celebrate.js) and `SMD_HAPTICS.celebrate` (success + three pops), not the retired
  `PREP_MOTION.confetti`. Off under reduced motion; kill switch `smd_confetti = "0"`. Test: run-prep-play-ui.
- "You are the boss" clip (owner 2026-11-11): a boss win and 100% on 5+ questions play boss-cele.js (male/female
  doctor by profile gender) instead of the card. See Decisions 2026-11-11.

## Learn more group (2026-11-17)
Owner: "consistent spacing, alignment, touch targets and typography"; "Learn more becomes a distinct section rather than
a collection of floating buttons". Under every answered MCQ (practice, review, test solutions) `prep.js lmGroup()` wraps
the Know more slot, the interactive-figure row and Ask MaiK in `<section class="pn-lm">` titled "Learn more". CSS
(`prep.css`, before the Why chips block) flattens the Know more rows (`display: contents`) into one inset list: 60px
rows, 32px icon tile per kind (book, lesson, drug, protocol, cards, Nucleus360, figure, more), title over kind, chevron,
hairlines. Fallback rows keep a neutral tile. Then (owner: "3D effect and differentiation between buttons") each row became its own raised key: top-lit gradient, hairline edge, soft drop, 1px press; block now sits before "Reasoning explanations" (that block bans shadows) with an `html body` specificity bump. The ID chip is a quiet left-aligned line. Inner label markup unchanged
(tests pin it); icons are masked pseudo-elements. Items with the reasoning body (RX) keep Know more inside `.pn-rx`; the
group then holds the figure and Ask MaiK. Known: `run-prep-relabel-ui` q4 and `run-beta-figure-ui` paracetamol fail on
main before this change.

## Compact home (2026-11-17, prep180; order prep183)
Owner: "Homepage is overwhelming, more options more scrolling" and "Swipe feed and PrepReels are same, unite them". Phone home
went from 6.7 screens to 3.7. Same rows and actions, laid out tighter (CSS block "Compact home" near the top of prep.css,
ahead of the scoped "Reasoning explanations" / "Why option chips" blocks whose tests read everything after their marker):
- Order (owner, same day, then moved by the owner's markup): readiness score, Question of the day, Today's plan (`#pnPlanTop` and `#pnPlanList` are separate boxes so `homeMounted` never wipes it), Practise, IQoach, Play, Subjects,
  Your progress, Compete. `#pnQotd` keeps 300 px (`.pn-qotd-wait`) until the question loads, so the plan does not jump;
  no question (offline, empty, failed index load) hides it.
- PrepReels: one `.pn-next`-style card under Solve next (`.pn-mgh`), Saved beside it once anything is saved.
- Practise: `.pn-group.pn-grid4` icon tiles (auto-fit, min 78 px: 4 a row on a phone, 3 under 360 px, one row on iPad),
  subtitles hidden. Nucleus360, ReWise, Custom, Mistakes, Weak areas, Bookmarks, Previous year papers (NEET-PG), Cards due, decks.
- With the tab bar (`G.PREP_NAV`) these leave home: My stats, Friends, Accuracy, Settings, Notebook (You tab) and Mock exam
  (Tests tab). Without prep-nav.js they stay. Settings stays one tap away as "Change plan" in Today's plan once a plan exists.
- Subjects: first 6, then "Show all N subjects" (`subs-all`, `st.subsAll`, CSS `.pn-cut`); the DOM keeps every tile.
  NEET-SS scoped homes are not cut. Tests > QBank lists every subject too.
- Harness note: overflow checks must skip `.pn-strip` (its off-screen cards are scroll content, not page overflow).


## Auto explanations (2026-11-20, `?v=prep195`)
Owner (Revenge screenshot, "No explanation is stored for this question yet"): "I shouldnt see a single mcq without explanation. Fix all. Use haiku 5.5".
- **Cause of the screenshot:** Arena battle questions reached the phone as stem + options only, so Revenge items had no `exp`/`x`.
  Now `functions/_prep-arena.js expOf` keeps the bank's stored explanation (`exp`, `x`, `r`, `kp`, capped) on each drawn item,
  `prep-arena-worker` keeps it in the room and sends it only in the round result `r` (`e`), never with the question; `prep-arena.js`
  puts it on the Revenge items. The worker needs `wrangler deploy` (prep-arena-worker) for this half.
- **Every other gap:** `functions/api/prep/explain.js` (POST `{ q, o, a }`): `claude-haiku-5-5` (env `PREP_AX_MODEL`), effort medium,
  json_schema `{ key, notes, others: {letter}, pearl }`, told the key, never asked to judge it. One copy per question in R2
  `PREP_BANK_R2` `prep-explain/v1/<sha256>.json` (outside `prep-bank/`), served to every later caller with no call. Limits (code
  defaults): 300 a day signed in, 40 by IP for guests, $4 a day all callers (KV `prep:ax:*`); `PREP_AX_ON` "0" turns it off. Uses
  the existing `ANTHROPIC_API_KEY` (`key::workspace`); no new binding.
- **Client** (`prep.js`): `whyHtml` no longer says "No explanation is stored"; `autoExplain(it)` starts on question render (ready by
  answer time), fills `.pn-ax` in place (`axFill`, no repaint), sets `it.x` + `it._ax` so Ask MaiK and the offline teacher read it,
  shows "Explanation written by MaiK AI. Report it if something looks wrong." Phone copy: localStorage `smd_prep_ax` (newest 400).
  Offline/failure: "could not be loaded" + Try again (`axretry`).
- **Not done:** a bank-wide Batch backfill (no R2/Anthropic creds in the cloud session). The route fills each question on first view
  and shares it, so the gap closes as questions are seen.
- Tests: `test/prep-autoexplain.test.mjs`; `test/run-prep-explain-ui.mjs` (stubbed `/__ax`). Its "nothing scrolls sideways" check
  fails on main too (measures during the reveal slide).
- **Bank fill (2026-11-20):** `tools/prep-fill-missing.mjs` (owner-run, needs `~/.stewardmd-secrets/r2-s3.env` and the Anthropic key):
  `scan` reads every served file from R2 (live bank version per subject, listed overlay sets, PYQ), `run --max-usd n` writes the
  missing explanations with claude-haiku-5-5 Message Batches (resumable, one retry), `apply --yes` uploads the changed files and then
  the touched manifests. Items get `x`, `r` (when none) and `ax: 1`. Work dir `~/prep-data/fill-missing`. Test: `test/prep-fill-missing.test.mjs`.

## Fixes 2026-11-27 (owner screenshots)
- Lesson image "Image Attribution and License (i)" opened its sheet behind the PrepNucleus overlay (z 60 under 885); now z 1000 (`prep-pearl.css`).
- Learn more lesson rows use the lesson index title when the links shard carries only a slug ("Lesson: son cll"): `titled()` in `prep-reason.js`.
- NEET-SS Medical Oncology topic rows: `lesFor()` in `prep-pyqss.js` corrects lexical mismatches from `tools/pyq-ss-build.mjs` (Cisplatin emetogenicity -> `son-cinv`); the build applies the same map.
- Ask MaiK on iPad with a hardware keyboard: WebKit panned the page for the small shortcut bar; `onVV` in `prep-ask.js` undoes the pan when the gap is under 160 px. Not yet checked on the iPad.
- `son-fn-infections` step 5 now lists all seven MASCC criteria (max 26). Phones that cached the lesson (remote media builds keep it in IndexedDB) need the R2 copy at `app/prep/lessons/v1/` re-uploaded or a Review Desk lesson fix.


- 2026-12-01 (owner: "All videos play at 2x speed, half their time"): the celebration films, the PrepNucleus intro and the boss clip play at playbackRate 2 (defaultPlaybackRate too, so an orientation src swap keeps it). Haptic beats follow the video clock, so they stay on the hits; the boss hero fallback timer is halved.
- 2026-12-01 (owner: "1.5x please and PrepNucleus also"): every video (celebration films, PrepNucleus intro, boss clip) now plays at 1.5x instead of 2x.
- 2026-12-02 (owner): the PrepNucleus intro is back at 1x (films and boss clip stay 1.5x). Strong haptics: a heavy thump at the start, a double pulse on each hit, a success tap as the logo settles. The first intro ever is unskippable; after that a small liquid-glass skip button sits bottom right (localStorage smd_prep_startup_seen).

## Free access: owner grants and PrepNucleus codes (2026-12-04, `?v=prep234`)
Owner: "give powers of granting access to PrepNucleus to any user in admin section (to students without payment) or
coupon based access (coupon created in admin)".
- **Storage**: `entitlements/{uid}` fields `prepGrantExp`, `prepGrantForever`, `prepGrantSource` ("admin" or
  "coupon:<CODE>"), `prepGrantAt/By/Note`. Kept APART from paid `prepProExp`, so removing a grant never removes paid
  time, and a grant is never counted as a payment (`prepFirstPaidAt` untouched). `prepProView` returns whichever
  ends later, plus `grant` when one is live. Code: `functions/_prep_pro.js grantPrep / revokePrepGrant / grantView`.
- **Admin, User control**: "PrepNucleus Pro" section on any account: 1 month to 1 year or no end date, optional note,
  Remove free access. Endpoints `POST /api/entitlements/admin/prep-grant|prep-revoke|prep-status`
  ({uid|smdId|email|regNo, days|forever, note}), owner-gated like the rest of `admin/`.
- **Admin, Coupons**: "Unlocks: PrepNucleus Pro" makes a `type:"prep"` code (`functions/_coupons.js`), optional
  "Verified students and interns only" (`studentsOnly`, checked against the `traineeVerified` claim). Revoking a code
  removes only grants that still came from it; paid time and later owner grants stay.
- **App**: PrepNucleus Pro screen has "Have a code?" (POST `/api/billing/coupon/redeem`). Hidden on iOS, as the app
  Pro paywall already does: App Store rule 3.1.1 bars unlocking content with the app's own codes. Owner grants are
  server-side and work on iOS. Free access shows "Given to you free of charge. Nothing to pay or cancel."
- Tests: `test/prep-access.test.mjs`, `test/run-userctl-admin-ui.mjs`, `test/run-prep-pro-ui.mjs`.
- **Confirmation email** (2026-12-04): `functions/_email.js prepEmailOpts / emailPrepConfirmation`, same Apple-style
  shell as every StewardMD email plus a new `receipt()` rows block. Three versions: paid (receipt: plan, access until,
  amount only when the payment carried it, method, date, reference), admin ("Given by The StewardMD team", Free),
  code (the code, Free). Sent by `_prep_pro.js notifyPrep` from: `fulfilPurchase` (once per payment ref; webhook
  replays send nothing), the admin grant (User control "Email them", ticked by default), the first redeem of a
  PrepNucleus code. Greets by first name (students), never "Dr.". Store purchases do not promise the 7-day refund.
  Preview: `/api/email-preview?kind=prep-paid|prep-store|prep-admin|prep-coupon` (owner). Needs `RESEND_API_KEY`.

## Import MCQs: copy always works, imported modules sync (owner, 2026-12-07)
- **Copy:** `prep-import.js copy()` copies inside the tap with `execCommand("copy")` on a hidden 16 px textarea first
  (the iOS WebView refused `navigator.clipboard.writeText`, the "Copy did not work" toast on iPad), then the Clipboard
  API, then the share sheet (Capacitor Share, else `navigator.share`). No `@capacitor/clipboard` in package.json; adding
  it would need a store build. Headless check: Clipboard API forced to reject, a real CDP click still copies.
- **Sync:** imported modules (`imp_<sha12>`) were never backed up: the decks route and `fromPayload` only took `gen_`.
  Both take `imp_` now. Owner rule: the account holds at most 500 imported questions and takes at most 500 new ones a
  calendar month (IST); a new import pushes the oldest imported decks out of the account (row kept `gone = 1`, so it is
  never sent again; 410), never off a phone. Decks on a phone stay forever. The client sends `X-Prep-Count` and
  `X-Prep-Created` (the blob is encrypted, so the count is declared); 429 month-limit retries next push, 409 older /
  410 / 413 stay on the phone only. Migration `prep-arena-worker/migrations/0009_prep_decks_imported.sql` (additive)
  MUST be applied to `prep-arena-db` before the route deploys: the route reads `gone`. Other phones get the module from
  Your decks (`restore()`). Generated decks are not counted. Tests: `test/prep-decks.test.mjs` imported-budget case.
- **Round 2 (owner 2026-12-07, items 2/4/5/6):** (2) Fix the answer key on your own copy: under the explanation of any
  own-deck question (`prep.js` calls `PREP_IMPORT.fixHtml(it, L)` when `own`), "Answer key wrong? Fix it on your copy"
  opens option chips; `setKey` saves `a` (first original kept in `a0`, shown as "You changed the key from A to B") to
  IndexedDB, bumps the manifest and `changed()`, so it syncs with the deck. (4) `PREP_DECKS.autoSync(force)`: restore
  then push, 4 s after PrepNucleus loads, on `PREP_ACCT.onChange` and on coming back to the app (at most every 10 min);
  Your decks refreshes through `onRestore`. (5) `PREP_DECKS.where(id)` from `smd_prep_deck_bk.st`: "In your account",
  "On this phone only" (pushed out, or over 500 questions), "Syncs next month" (429) in each Your decks row; the import
  screen toasts the last two 6 s after saving. (6) "Paste the reply" reads the clipboard in one tap (native
  `@capacitor/clipboard` when the build has it, else `navigator.clipboard.readText`, else focus + "press and hold") and
  reads the reply at once. `@capacitor/clipboard ^8.0.1` is in package.json: it needs cap sync + a store build; until
  then copy and paste use the WebView paths. Test: `test/prep-decks.test.mjs` "imported module: syncs to a second phone".
- **Round 3 (owner 2026-12-07):** (a) **Delete is everywhere.** `DELETE /api/prep/decks/<id>` leaves a tombstone
  (`gone = 2`, empty blob); the list returns `deleted: [{ id, at }]`; `prep-decks.js dropDeleted` (inside `listing`, so
  every restore/push/autoSync) removes the local copy unless it was made after `at`, and records `DEL_KEY[id] = at`.
  A PUT of a deleted id is 410 unless `X-Prep-Created > at` (a PDF deck remade from the same file has the same
  deterministic id), which revives it. An offline delete is re-sent on the next push. Tombstones older than 180 days
  are dropped. Gone codes: 1 pushed out (imported budget), 2 deleted. File restore now also takes `imp_` files.
  (b) **Biostatistics in every NEET-SS group**, including the own-paper groups (Medical Oncology, Critical Care):
  `tools/prep-ss-groups-build.mjs` adds it to all groups; INI-SS `iniSubjects` already added it to every course.
  (c) **Custom module topics:** each picked subject gets a Topics row (`.pn-cm-th`) that opens to "All topics" + one
  chip per topic; `cm.tops[sid]` holds picked module ids (none = all); `cmMods` feeds both `startCustom` and
  `scopeCustom`. Tests: `test/prep-decks.test.mjs` delete-everywhere case, `test/prep-ss-groups.test.mjs`,
  `test/run-prep-ui.mjs` custom-module topic checks.
- **Voice on any MCQ (owner 2026-12-07):** every study-mode question set shows a mic in the question bar
  (`PREP_PLAY.micHtml(r)`, added in prep.js next to the bookmark). Tapping it (`v-voicehere` -> `voiceHere`) turns the
  set on screen into a Voice mode run: `r.onRender` gets `voiceStep` (chained after any existing hook), then
  `resumeVoice()` unlocks audio inside the tap and reads from the current question; same bar, Repeat, Stop, speed, natural
  voice download and spoken answers as Voice mode. Not in timed tests. Leaving stops it (`PREP_PLAY.back`). Test:
  `test/run-prep-ui.mjs` "voice:" checks.

## Account deletion removes the server rows (2026-12-07)
`purgeUserData` (functions/_lifecycle.js; used by Delete account and the unverified-account sweep) now deletes the
user's PREP_ARENA_DB rows: `prep_sync` (sha256("prep-sync|"+uid)), `prep_decks`/`prep_deck_keys`/`prep_deck_month`
(sha256("prep-decks|"+uid)), and the Leave Arena set (arena entries, battles marked 'gone', `socialDeleteStmts`,
`arena_players`) by `uidHash(uid)`. Before this, a deleted account's PrepNucleus data stayed on the server. Each
statement runs alone so a missing table does not stop the rest. A new per-user table must be added there too.
Test: `test/account-purge-prep.test.mjs` (real schema + migrations, another user's rows stay).

### Paste the reply = instant module (2026-12-07)
- `takeReply` in `prep-import.js`: whatever the Paste button reads (native `@capacitor/clipboard`, else `navigator.clipboard.readText`), or whatever is pasted into the box, is parsed and saved as the module at once (student mode). No "Read" or "Make" tap.
- The native clipboard plugin is NOT in the store binaries yet (not in `ios/App/CapApp-SPM/Package.swift`). Until a store build with `cap sync`, iOS relies on WebKit's Paste bubble and Android WebView refuses `readText`, so the fallback focuses the box and builds on paste.

### Voice mode on Whisper tiny + dock (2026-12-07)
- iOS: Voice mode listens with Whisper `tiny-q5_1` (31 MB, downloads on first Voice mode start) through `SMD_NATIVE.transcribeWhisper`, prompt "Option A. Option B. ...", 700 ms end-of-speech stop. Android keeps the system recogniser (its Whisper plugin has no end-of-speech stop). Whisper error falls back to the system recogniser.
- Voice controls moved from a top bar to a bottom dock (`.pv-vdock`, four dots: speak/listen/think/idle via `data-st`); choices show "A 1" while voice is on (`.pv-von`, `data-n` on `.pn-l`). MaiK buddy stands on the dock (`PREP_BUDDY.place`).

### Voice mode live listening + Gemini-style dock (2026-12-07, round 2)
- Each session runs a readiness gate (`readyAll`): natural voice (Phonon) + listening model (Whisper `tiny-q5_1`), with progress in the dock; then says "Voice ready. I am listening." Mode is fixed per session: `live` (iOS, plugin has `flushTranscribe`), `turn` (system recogniser), `none` (tap). No switching reader or listener mid-session; a stalled Phonon sentence is retried once, a second failure moves the session to the system voice for good.
- Live: one Whisper session (`silenceEndpointMs: 0`, no prompt so silence cannot invent an answer), flushed every 1 s. `livePick` accepts only programmed words + near spellings (next/skip/repeat/stop/slower/faster, "option" + letter or number, a lone letter/digit), max 4 words. Echo guard: audio captured while the reader was talking is dropped if it is mostly the words just read (`echoOf`) or the reader's own "Option X" (`saidOption`). No echo cancelling exists natively (Whisper session uses `.measurement`); that needs a native change.
- With Phonon reading, the mic is re-opened after each reading (`liveFresh`), since web view audio may take the audio session.
- Dock: `.pv-vdock` dark pill, flowing light (`.pv-vglow i`, state via `data-st` listen/speak/think/idle/off), state line `#pvVoiceT` + heard words / hint `#pvVoiceS`.
- Settings ▸ Voice models (voice.js): "Downloaded on this phone" (all installed Whisper models + the natural voice, sizes, delete) and "PrepNucleus Voice mode" (tiny listener + natural voice).

### Voice mode liquid waves, Import MCQs on Your decks, 2x speed (2026-12-07, round 3)
- Dock light is two canvases in `prep-play.js` (`waveDraw`/`waveRun`): a CSS-blurred glow layer (3 colours, additive in dark) and a shaded liquid body with a crest sheen. Height follows the voice: `PREP_VOICE.level()` (real loudness of the natural voice, 20 ms envelope from `envOf`), a speech-like swell for the phone voice, a surge when words are heard. Silence = still river at the floor. rAF runs only while the dock is on screen; reduced motion draws one still frame.
- The user's own mic loudness is not available to JS (the Whisper plugin does not emit levels), so their waves surge when words are recognised (about 1 s late). True mic level needs a native change + store build.
- Dock headline is the live words: the sentence being read, then the words heard; the state sits under it.
- Your decks: Make a deck and Import MCQs side by side (`.pc-mk2`, `g-imp` routes through prep.js to PREP_IMPORT).
- Speeds now 0.75 to 2x (`SPEEDS` in prep-lessons.js, shared with lessons).

## Voice mode: mic closed while reading (2026-12-08, prep245)
Owner: with the live mic open, the recogniser heard the reader, and the reader came out of the earpiece. Cause: an open Whisper
capture keeps iOS in play-and-record (call) mode, and the web view's audio then routes to the receiver. Fix (JS only, OTA):
`speak()` closes the live mic (`liveStop`) before the first sentence (250 ms for the route to return to the main speaker), and
`liveFresh` re-opens it after every reading, for both the natural and the phone voice. Trade-off: no talking over the reader;
commands are heard in the pauses. Talking over the reader would need native echo cancelling (voice processing on the Whisper
input node) plus a forced speaker route, which needs a store build. Browser check: "the mic is never open while the reader speaks".
iPad (same day, prep246): at 700 px and wider the voice dock gets a taller sea (canvas +200 px, +280 px on tall screens), a
24 px caption, 56 px buttons, an 880 px pill and more bottom room so the subtitle clears the liquid. Browser shots
`play-voice-ipad` (820x1180) and `play-voice-ipad-land` (1180x820).
Deaf mic fix (same day, prep247): owner shouted, nothing heard, mic dot on and dock "Listening". Cause: closing and re-opening
the mic around every sentence let a stale "listening" event from the closed session mark the new one open; the first flush hit
the plugin before capture (silently dropped, no event), so `lv.pend` stayed 1 and no flush was ever sent again. Fix: a flush with
no answer is given up after 4 s, and the mic re-opens 150 ms after reading (cancelled when the next sentence starts).

## Voice setup, once, like setting up Siri (2026-12-08, prep248)
The first time Voice mode starts in live mode (iOS, Whisper always listening) and `store().vset` is unset, the dock runs a
setup before any question: the reader says a sample (volume, main speaker) and asks for "yes", then the user says Option A,
Option C, Next and Repeat (9 s each, one retry). A word Whisper hears as something else ("often sea" for option C) is
saved as this user's alias in `vset.al` and matched first in `liveHeard` (`aliasPick`). Never learned: Whisper's silence
talk ("thank you" etc.), anything over 4 words, anything that already parses as another command, and a hearing given for
two different words (dropped). Skip saves `vset.skip`; nothing heard at all saves nothing, so it runs again next time.
Turn mode (Android, older builds) has no setup. There is no re-run button yet.

### Voice mode mic: end-of-speech turns (prep249, 2026-12-08)
Owner: still nothing heard after OTA 912. The live mic no longer flushes one-second slices to Whisper. Each listen is one
`transcribeWhisper` turn with `silenceEndpointMs: 700` (the native VAD path MaiK Ask uses), so the whole phrase is
transcribed at once and arrives as `onFinal`; the mic then reopens. A turn with no end (steady noise) is closed at 8 s
with `stopWhisper`. Still closed while the reader speaks. Not device-verified (phone on Wi-Fi only, no logs).
Same PR: the live echo filter is gone (it dropped "option D" because the reader had just said "Option D. C8"; the mic is
closed while reading, so it is not needed). Spoken "next"/"skip" before an answer now moves on directly: study mode has
no Next button until answered, and the old fallback called finish, which did nothing.

### Live conversation voice mode (prep250, store build 73+, 2026-12-08)
Owner: "should feel like live voice mode on Claude or Gemini, where people converse normally". New mode `duplex`,
chosen first when the Whisper plugin answers `liveAvailable` (native `LiveVoiceEngine.swift`, iOS 26+):
- One AVAudioEngine, `.playAndRecord` + `.voiceChat`, voice processing on the input (Apple echo cancelling), loud speaker.
- The reader's speech plays THROUGH that engine (`livePlay` takes Phonon PCM as base64 16-bit, `liveSay` renders the system
  voice natively), so the canceller removes it. The mic is never closed during a session.
- Apple `SpeechAnalyzer` + `SpeechTranscriber` (on-device, volatile + fast results) stream words: events `liveText {text, final}`,
  `liveState`, `liveLevel`, `liveError`.
- JS (`prep-play.js` dup*): barge-in (talk over the reader stops it; echo residue of the current sentence is ignored), a
  phrase acts on final or after 650 ms still, de-duplicated by key so one "next" moves once. Natural phrases: `talkPick`
  = TALK_W (why/explain, go back, I don't know -> tells the answer) + aliases + `parseVoice` + `livePick`.
- Voice log: five taps on the dock text copy `PREP_PLAY.voiceLog()` (mode, heard, barge-ins, acts, errors); console `[PN-voice]`.
- Build 72 and Android: `liveAvailable` missing, so the Whisper turn mode (prep249) runs as before.
Not device-verified at merge.

### prep251: the reader no longer answers itself (2026-12-08)
Echo leaking past the canceller is checked during reading and for 1.5 s after (`DUP_TAIL`, late finals). While reading,
a barge-in is judged only on words the reader did not just say. OTA 914/915 had shipped old main because ship.sh had a
fixed PR number; build 73/74 bundles were newer than the OTA, so auto-update downgraded voice mode until OTA 916.

### prep252: option words, why, staying live (2026-12-08)
- `textPick`: an option's own words win over its number ("3%" = "Approximately 3%", not option 3); only when the phrase has
  content beyond a bare letter/number and fits exactly one option; command words never match.
- "why" just after moving on (within 30 s, `V.lastFb`) explains the last question, then re-asks the current one; before
  answering it says "Please answer the question first."
- An audio interruption reopens the live engine after 2.5 s (`dupRevive`); coming back to the app resumes a duplex session.

## NEET-SS Medical Oncology PYQ bank (2026-12-08, prep253, branch `prep-onc-pyqbank`)
Owner: "Convert into MCQS with explanation everything 100% similar into app named as seperate PYQ module in NEET SS
MEDICAL ONCOLOGY SECTION" (a 433-page PDF export, 302 questions).
- **Tool** `tools/pyq-ss-pdf.mjs <pdf> [prep/pyq-ssb/out]` ($0, no model): pdftotext -layout + pdftohtml -xml. Format
  "Question No: / Question ID: / Question: / Answer Options: / (A): / Correct Answer: X / Explanation: / Explanation of
  other options: / Reference:". Stem, options (source order, no shuffle), key and explanation kept as the source has
  them; wrapped lines joined (also across page breaks), bullets as "- ", short "Heading:" lines bold, the other-options
  part appended, references kept as "Reference: ..." lines (prep-expfmt chips). Dropped: platform question IDs, the
  title page, every link. `assertClean` from `pyq-ss-build.mjs` fails the build on a source name. Figures: placed by
  page position after the last section label; stem -> `img`, explanation -> `img` + `imgPlace: "exp"`, or `ximg` when
  the item also has a stem figure (new: `prep-pyq.js figure()` reads `ximg` for "exp"; `prep.js hasExplain` counts it so
  a figure-only explanation never asks MaiK). Names are bank paths `v5/pyq-ssb/img/pyqssb-<n>-q1|x1.webp`.
  The 65 figures carry the source platform's semi-transparent logo watermark. Owner decision 2026-12-08: "Ship as they
  are" (offered: rebuild as our own tables/redrawn diagrams, or leave figures out). An exception to the no-watermark rule
  for this module only; the multi-image watermark subtraction tried first does not work (the logo moves between figures).
  First run: 302 items, 7 sets of 50, 65 figures, 0.09 % of source words absent (link fragments only), keys A107 B110
  C55 D30 as in the source. No year per question in the source: `pyq: []`, so no "Asked in" chip; provenance "Recall question."
- **Data** gitignored `/prep/pyq-ssb/`; R2 `prep-bank/v5/pyq-ssb/` via
  `node tools/prep-upload-bank.mjs --dir prep/pyq-ssb/out --as v5/pyq-ssb --yes`. Route `PYQ_RE` allows `pyq-ssb`;
  its index.json is short-cached like the other PYQ indexes (pyq-ss's index now is too).
- **Client** `prep-pyqss.js`: row "Medical Oncology PYQ bank" under the subject's Previous year questions; screen with
  the recall note, Set 1-7 (done ticks `ys:<set id>`), All 302 (practice in order) and a timed test of all (NEET-SS
  marking). Actions `ys-bhome`, `ys-bset`, `ys-bstart`, `ys-ball`.
  prep254 (owner: "options to select new or old like how do you want to practice dialog"): every start in
  prep-pyqss.js (bank sets, all, the recall papers and all papers) opens the practice setup sheet (`practise()`, scope kinds
  `pyq-ssb` / `pyq-ss`); without prep-setup.js it runs straight away.
- **Tests** `test/prep-pyqss.test.mjs` (parser, tidy, figures, sets on made-up text), `test/prep-server.test.mjs`
  (route), `test/run-prep-pyq-ui.mjs` bank section (fixture `test/fixtures/prep/api/v2/pyq-ssb/` + `v5/pyq-ssb/img/`).

## 10x bets 1, 3, 4, 5 (2026-12-13, loader `prep265`, merged with main as `prep287` on 2026-12-25, branch `claude/kind-fermi-w8kw5m`)
Owner approved Bets 1, 3, 4 (Daily 19:00 to 23:00 IST), 5 and 6 of [[plans/prep-competitor-audit-2026-12-12]]; Bet 2
(Verified Core) was not approved. Owner, mid-build: "premium, motion, graphics, achievement, celebration". Recovery point:
local tag `prep-pre-10x-2026-12-13` (main at c6ab6acd). Checklist: [[plans/prep-10x-owner-checklist-2026-12-13]].
- **The Daily (Bet 4):** `functions/_prep-arena.js` `DAILY_V2_FROM = "20261214"`: a daily event from that IST day opens
  19:00 and closes 23:00 IST; each entry keeps its own 20 min clock; older ids keep the 20:00-20:20 sprint. A signed-in
  student takes it without Arena consent (`dailyOpen`, kill switch env `PREP_DAILY_OPEN = "0"`); boards still list only
  Arena players (JOIN), everyone counts in rank and percentile, shown to each student about themselves. Submit stores
  picks in `arena_entries.ans` (migration 0012; without the column the submit still counts). `GET events/<id>/result`
  after the close: takers, mean, me { rank, pct }, the 3 most-missed with keys (`dailyResult`, cached 5 min per isolate).
  Client `prep-arena.js`: home card `dailyCardHtml` (`#pnDaily`, states soon / live / done / result, `dailyState`),
  lobby with no consent sheet for v2 ids (`openToAll`), `isDaily2` by the id's date, result stages `dyStage` (drawn ring,
  count-up, badge `dailyBadge`, "you beat N of M" `beatOf`, Daily-streak chip `dailyRun`, stat tiles, square grid,
  shimmer share, most-missed cards with bars), confetti + haptics once per Daily per session for a strong night, plain
  final state under reduced motion. Styles `prep-daily.css`. Share text `dailyShare`: squares only, no answers.
  Local grids `smd_prep_daily` (14 kept). Nudge `daily` at 19:00 IST for every signed-in student (`prep-nudges.js`
  `arenaTimes(..., who)`), route `{ daily: 1 }` -> `PREP.open({ daily: 1 })`. Flag `smd_prep_daily` "0" = old consent flow.
- **Usage counters (Bet 1):** `prep-metrics.js` (flag `smd_prep_metrics` default ON) sends the day's counts (answers,
  right, plan done/total, Daily taken, streak, points, goal, surface opens from a fixed list) at most every 10 min and
  on close/background; `/api/prep/metrics` (env `PREP_METRICS_ON = "1"` in wrangler.toml; 404 makes the phone stop for
  the day), `functions/_prep-metrics.js` keeps the larger count per field (max-merge), tables on first use and in
  migration 0013. Owner summary `GET /api/prep/metrics/summary?days=30` (ownerOK): days, D1/D7/D30 return, plan and
  goal completion, Daily takers, surface reach over 7 days, 7+ streak share. Account deletion removes the rows.
- **Points, goal, league (Bet 3):** `prep-goal.js` + `prep-goal.css` (flag `smd_prep_goal` default ON). Points in the
  store `gp.<day>` (synced map): answer 1, right +1, card 1, lesson 10 (first finish), Daily 10, boss 20. Goal `gx`
  (synced scalar): 20 / 50 / 100 / 200, first default from `pl.min`. Goal card `#pnGoal`: drawn ring, points to go,
  goal-day streak, week total, Continue (`solvenext`), league line. Goal hit: `SMD_CELEBRATE.show` once a day. League
  server `functions/_prep-league.js` + `/api/prep/league` (env `PREP_LEAGUE_ON = "0"` turns off; tables on first use,
  migration 0014): IST weeks, groups of 30 per tier, top 7 up (with points) and bottom 5 down in groups of 10+, ten
  tiers Intern..Legend, "Student 4f2a" until Show my name, Leave deletes rows (a bare left marker stays so a GET does
  not re-place them). League screen: tier emblem, ladder, rank hero, zones, my row; a promotion is celebrated once.
  The old "Season" card is off the lean Play strip (the league replaces it); Arena XP and lesson XP still exist.
- **Lean home (Bet 5):** `prep.js leanOn()` (flag `smd_prep_lean` default ON, `?lean=0`): the Daily first, the goal card right under the Question of the day (owner 2026-12-13, prep266; goal card glow cut to 10%);
  Practise shows My mistakes, Weak areas, Cards due, Custom and More practice (`more-p`, the rest in `.pn-xt`, still in
  the DOM); Play (`PREP_PLAY.homeHtml(h, lean)`) shows Daily case, Boss, 1v1 battle, More games (`v-all`).
- **Tests:** `test/prep-daily.test.mjs`, `prep-metrics.test.mjs`, `prep-league.test.mjs`, `prep-goal.test.mjs`, new
  cases in `prep-arena-server.test.mjs`, `prep-nudges.test.mjs`, `account-purge-prep.test.mjs`; UI
  `test/run-prep-daily-ui.mjs`, `test/run-prep-goal-ui.mjs`. `run-prep-arena-ui`, `run-prep-plan-ui`,
  `run-prep-play-ui`, `run-prep-home-live-ui` fail the same checks as main before this work (compared in a worktree).
- **Not seen on a phone yet.** Needs build-www, cap sync and a native build or OTA.

## Option shuffle (2026-12-12, `prep-shuffle.js`, loader `prep263`, brief p1shuffle phase 1)
Owner-approved audit P1 fix: the bank keys option A in about 44% of items as stored, so position alone leaked the key.
Options now permute per question at render time. `window.PREP_SHUFFLE` (`prep-shuffle.js`, loaded just before `prep.js`,
optional) clones each item with a seeded Fisher-Yates order and remaps every position-keyed field: `a`, per-option `r`,
letter-keyed `x.others`/`why_wrong`, `options` notes, and letter references in `exp`/`x.key` text ("Ans. (A)", "option B",
"(C)" move; bare letters like "vitamin A" never do). `_o0`/`_a0`/`_shuf` keep the stored order on the clone;
`unmapIndex(item, shown)` speaks stored indices again.
- **Stability:** seed = attempt seed + question id. One attempt shows one order (re-renders and a resumed saved
  session included: `sessPack` saves `run.shufSeed` as `sh`, `prep-tests.js resume()` passes it back as `shufSeed`,
  and a resume with no seed, saved before this existed, is not shuffled). A new attempt draws a new seed.
- **Never shuffled:** "All/none of the above" style options stay pinned last in their original relative order;
  ordinal option sets (1, 2, 3, 4; 10 mg, 20 mg...; I, II, III; one, two, three) and letter-combination options
  ("A and B only") keep the whole question in its stored order.
- **Flag:** `smd_prep_shuffle`, default ON (2026-12-12 owner-approved P1 fix, brief exception to the default-off
  rule); `"0"` or `?shuffle=0` off, `?shuffle=1` on. With it off, or without the file, every screen renders as before.
- **Wired (phase 1):** the central runner in `prep.js runQuestions` only, for non-custom runs: practice, tests
  (legacy and Tests 2), lesson quizzes and Play runs that use the runner. Custom runs (Arena events) are NOT
  shuffled yet: their submit speaks stored indices to the server, so they need an unmap at submit (phase 2,
  with Arena battle, `prep-play.js` voice feed, `prep-ob2.js`, `prep-medigram.js`, saved practice sets via
  `openSet`, stats `chosen` indices, and KardiQ X quiz).
- **Tests:** `test/prep-shuffle.test.mjs` (distribution over the 312-item real corpus in
  `test/prep-expfmt-corpus.json`: stored A share 47%, shuffled 22%; pinned last; ordinal sets; letter remap;
  flag). No headless UI run yet (phase 2). Not seen on a phone yet.

### Phase 2 (2026-12-12, loader `prep264`, `sw.js` `-shuf2`)
Every remaining MCQ surface shuffles, and every stored-order boundary unmaps:
- **Runner custom runs** (`prep.js runQuestions`): the `!opts.custom` guard is gone. Arena events unmap at the seam
  (`prep-arena.js answersOf` sends stored indices; the returned key maps back to the shown seat in `submitEvent`),
  Boss battles and Revenge compare shown answers with shown keys.
- **Arena battle** (`prep-arena.js`): `battleStep` stores `b.perm` (shown -> stored, seeded by battle id + round,
  so a reconnect resend shows the same order). State, result key, both picks and the Revenge log stay stored;
  only the paint (`dispO`, mapped key/picks) and the pick send (`storedOf`) convert. `shownOf`/`storedOf` exported.
- **Own renders:** Play swipe feed cards (`prep-play.js`, one seed per feed session; voice mode already rides the
  runner; Spot diagnosis already shuffles seeded per day for everyone), onboarding first question (`prep-ob2.js`),
  MediGram reels and the Saved reel (`prep-medigram.js`, one seed per reel session).
- **Saved sets:** `psPack` stores answers in stored order; `openSet` shuffles afresh and maps stored answers into
  the shown order. Sets saved by phase 1 alone (same day) kept shown answers and may highlight the wrong pick.
- **Statistics in stored order:** `record()` unmaps for the confusion matrix, coach pairs and anonymous practice
  stats (`prep-tools.js statRow` compares against `_a0`); `peerHtml` walks stored percentages in shown order;
  Tests 2 `prep-assess.js result()` sends stored `chosen` and stored confused-pair indices.
- `PREP_SHUFFLE.mapIndex(item, stored)` added (inverse of `unmapIndex`).
- **Tests:** `test/prep-shuffle.test.mjs` now 15/15 (phase 2: mapIndex inverse, Arena answers/key, battle perm and
  stored log, Tests 2 stored chosen, psPack stored answers); `prep-assess`, `prep-play`, `prep-tools`,
  `prep-expfmt`, `sw-activate` and `prep-app` suites pass. Headless UI harnesses could not run in the phase 2
  sandbox (`listen EPERM`, escalation denied); still not seen on a phone. KardiQ X quiz is phase 3.

### Phase 3 (2026-12-12, loader `prep265`, `sw.js` `-shuf3`): KardiQ X quiz
The last surface from the brief. `kardiox-screens.js` `render10` (lesson quiz, daily challenge, practice set and
analysis quiz all resolve through the same seam) now shuffles options at `state.questions = shufList(res.questions)`,
one seed per quiz session, so repaints keep the order and a new quiz reshuffles.
- **Adapter:** `PREP_SHUFFLE.shuffleQuizQuestion(s)` in `prep-shuffle.js` maps the KardiQ X shape
  (`stem/options/correctIndex/explanation`, plus `category`/`lessonId`/`stemImg`) onto the bank shape and back, so the
  pinned-last, ordinal-set and explanation-letter rules are shared. Stored questions are never mutated; broken
  questions (no options, key out of range) pass through. `recordQuiz` items carry only a correct boolean, so no
  stored-order unmap is needed there.
- **Availability:** KardiQ X does not load the PrepNucleus loader, so `index.html` now loads `prep-shuffle.js`
  (at boot, before `kardiox-screens.js`, token `prep265`); the loader skips its own copy when `PREP_SHUFFLE` exists.
  Flag `smd_prep_shuffle` governs both, default ON. The design-fallback question shuffles with the same session seed,
  so the fallback paint and its resolved re-paint show one order.
- **Checked, left as is:** Kardia Practice spot diagnosis already shuffles seeded per day at build time; its POCUS
  protocol decisions are not A-biased (3 of 24 steps keyed first in `kardia/practice/protocols.json`) and are a timed
  scenario, not in the brief's list.
- **Tests:** `test/prep-shuffle.test.mjs` now 19/19 (phase 3: KardiQ X remap and stored-untouched, session stability,
  pinned/ordinal/broken, resolve-seam and index load-order source checks); `kardiox-screens`, `prep-app` and
  `sw-activate` suites pass (38 tests). Headless UI harness retried (`test/run-kardiox-progress-ui.mjs`): Chrome does
  not launch in this sandbox (`webSocketDebuggerUrl` undefined), same blocker as phase 2; still not seen on a phone.

## CliniX bridge (2026-12-16, loader `prep273`, flag `smd_clinix_bridge` in clinix-flags.js)
- Answer feedback / review "Learn more" group gains "<topic> in CliniX" (`cxRowHtml`, act `cxb-topic`) when the module maps to a CliniX topic
  (`SMD_CX_BRIDGE.forModule`). Home Practise group gains a CliniX row ("CliniX today: <topic>" once a CliniX plan exists, act `cxb-open`).
- `PREP.goModule(sid, mid)`: used by CliniX when PrepNucleus is already open underneath. Refuses while a run is in progress.
- Shared streak: `save()` mirrors days to `SMD_STUDY.prepSaved`; `load()` adds a non-enumerable `store.xdays` getter (CliniX days) that
  specialty-core.js `streak()` now counts. Not saved into smd_prep_v1. See [[CliniX]].
