---
tags: [module, education, respiratory]
status: RELEASED to all users 2026-09-25 (owner decision), no longer labelled Beta; phases 1-3,5-9 built (22 diseases in 5 systems, 5 presentations, 6 skill packs); content still ai_drafted pending R1 clinical sign-off; the "Draft, pending clinician review" line was REMOVED 2026-09-28 (owner), so nothing on screen marks it as unreviewed
flag: smd_clinix (client, def:TRUE for all users since 2026-09-25, ?clinix=0 hides) + smd_clinix_draft (def:TRUE; must stay on while content is ai_drafted, else every pathway reads "Awaiting clinical review") + smd_clinix_tutor (def:TRUE) + smd_clinix_ai_patient (def:TRUE, owner 2026-09-27; server /clinix-patient) + smd_clinix_lazy (def:TRUE) + smd_clinix_uncleared_media (def:false, NEVER ship on) + smd_clinix_pn (def:true, PrepNucleus look, ?clinixpn=0 restores teal) + smd_clinix_haptics (def:true) + smd_clinix_viva_voice (def:true)
---
# CliniX

**Pro lock (2026-09-17, owner):** Respiratory is free (`free: true` in `clinix/manifest.json`); the
other systems need Pro. Rule lives in `clinix-model.js` (`systemLocked`, `openPackIds`), enforced in
`clinix-screens.js` at the system card, `openDisease()`, `resume()`, and via `loadAllSkills(pro)`.
Locked systems are shown with a "Pro" badge, never hidden. Asserted both ways in
`test/run-clinix-ui.mjs` ("Pro lock"). See [[Decisions]].

**"Asked to sign in twice" (fixed 2026-10-16).** A Pro doctor signed in to the app was asked to sign
in again inside CliniX. Two causes:
1. `isPro()` read only `SMD_PRO.isProSync()`. ThoreX/SknX/SurgX also accept `hasEarlyAccess()`
   (Ultimate, Clinician Pro) and `body.pro-verified`, so a comp plan the billing verdict does not
   mark pro was Pro everywhere except CliniX. `isPro()` now uses the same three-way rule and the
   screen repaints on `smd:tier` as well as `smd:pro`.
2. `showLocked()` asked `/api/billing/status` immediately. Just after launch Firebase has not restored
   its user, so the request had no token, the server answered as for a guest, and `pro-notice.js`
   showed "Sign in". CliniX now waits (up to 5 s, `waitForSession`) for the Firebase user when
   `SMD_ACCOUNT` says signed in, and `pro-notice.js` `reason()` never returns `signin` for an
   account `SMD_ACCOUNT` holds as signed in (it says the plan could not be confirmed instead).

Clinical learning for medical students: patient approach → history → examination → reasoning →
investigations → diagnosis → treatment → case → OSCE → viva. Design spec:
`docs/superpowers/specs/2026-08-22-clinix-design.md`. Recovery point: tag `pre-clinix` (b2b1bdc).

## Why it does not fight the clinician-only positioning
StewardMD already reserved this lane before CliniX existed: `student` is a first-class role
(`functions/_entitlements.js:17`), trainees resolve to the **educational** `v2beta` tier (`:47`),
students verify by college ID and the copy already says *"unlocks StewardMD's learning tools -
prescription and clinical-action features stay locked for students"* (`verify.js:88`), and the
student billing tier already advertises *"learn atlases"* (`pro-paywall.js:32`).
**The clinician-only boundary is about clinical ACTION, not education.** CliniX must never cross it.

## The one architectural idea
A **Skill** is the atom. Learn / Bedside / Case / OSCE / Viva / Competency are **projections over the
same Skill objects**, never parallel content (product rule 26). `compileLesson()` teaches a skill,
`compileStation()` turns the SAME object into an OSCE checklist, `compileViva()` into an adaptive
examiner, and `competencyKey()` is what all three write against. **An OSCE station is a selection of
skills plus a clock, not authored content.**

A Disease does not own skills, it *references* them and adds `emphasis`. `skill.exam.resp.percussion`
is shared by COPD, pneumonia and effusion; COPD says "expect hyperresonance", effusion says "expect
stony dullness". That indirection is what makes the fourth disease cheap.

## Key files
- `clinix-model.js` — **PURE, the architecture**. Schema, validators, the two gates, the three
  projections, deterministic answer marking, mastery. No DOM, no fetch. 37 unit tests.
- `clinix-content.js` — catalog-first lazy loader. Applies both gates AT THE SEAM so no screen can
  forget them. `cxMedia()` clones `kardiox-screens.js:13-20` kxImg() for native asset rewriting.
- `clinix-store.js` — per-skill competency + resume position + miss log. Emits `learn` into the
  EXISTING `SMD_KU` ledger rather than being a fifth progress store.
- `clinix-tutor.js` — MaiK as tutor. Context envelope + **the dose guard** (see invariants).
- `clinix-diagrams.js` — self-authored inline SVG diagrams (flow-volume loop, air trapping,
  interactive percussion map). The one media kind that can always be cleared.
- `clinix-screens.js` — router + **the lesson runner** (the product). `clinix.js` — flag gate +
  `#clinixRoot`. `clinix.css` — everything under `#clinixRoot` / `.cx-*`.
- `clinix-lexicon.js` — **how the simulated patient understands a student.** Canonicalises a typed
  question (contractions, ~320 Indian-English and lay phrases, synonyms, stemming, bounded fuzzy
  snapping), scores it against the case's own topics with a document-frequency rarity tiebreak, and
  answers only above `ANSWER_AT`; between `SUGGEST_AT` and `ANSWER_AT` it offers a did-you-mean
  instead of guessing. `clinix-model.js` falls back to the original literal-cue matcher when the
  lexicon is absent, so the module is optional.
- `clinix-dx.js` + `clinix/dx-vocabulary.json` — the 393-diagnosis picker (17 systems, synonyms, concept groups),
  the graded hint ladder, differential/diagnosis marking (by CONCEPT, so "heart failure" / "CCF" /
  "cardiac failure" count once) and the management MCQ with its harmful distractors.
- `clinix-physiology.js` — the sandbox engine. Ventricular-arterial coupling for the cardiovascular
  half, content-based gas exchange for the respiratory half, plus SVG waveform generators and the
  20 teaching presets. Pure, deterministic, `node --test`-able.
- `clinix/**` — content as data. `manifest.json` (catalog) · `skills/core.json` (shared approach +
  general exam) · `skills/respiratory.json` · `diseases/copd.json` · `media/manifest.json` (the
  licence gate).

## Hard invariants (each has a test)
- **Flag off = total no-op.** No `#clinixRoot`, no `cx-lock`, no `--cx-*` custom property in the
  document, and **nothing fetched**. Asserted in `test/run-clinix-ui.mjs`.
- **~~Unreviewed content never reaches a student.~~ SUPERSEDED 2026-09-28 (owner): everything renders, no draft notes; only `deprecated` is hidden.** `review.status` must be `approved`/`published`.
  Fails CLOSED: a missing or garbled status reads as `draft`. All Phase-1 content is `ai_drafted`,
  so a student currently sees an explicit "Awaiting clinical review" state, not an empty pathway.
- **Uncleared media never renders.** `cleared !== true` degrades to caption + "visual pending".
  Absence of a licence record is a REFUSAL, not a default-allow.
- **No prescribing surface.** No CliniX path reaches `SMD_RX`; asserted by DOM grep in the e2e.
- **Mastery is not one correct answer.** Requires repeated success on SEPARATE days (contrast
  `kardiox-providers.js:112`, which credits mastery on the first correct answer, which is why no row
  in the ECG atlas ever shows mastered).
- **The tutor never authors a dose.** `TUTOR_SYS` says so, but a prompt is a request, not a
  mechanism. `clinix-tutor.js` `sanitize()` is the mechanism: a reply matching a drug-dose pattern is
  replaced WHOLESALE with a teaching refusal, client side, before it can render. Tested against 10
  real dose shapes and 12 legitimate lesson strings (saturation targets, FEV1 bands, PaCO2
  thresholds, pack-years, Harrison page numbers) that must NOT trip it. Mirrors SknX Phase 2.

## Why this is NOT built like the KardiQ Learn atlas
Measured, not stylistic. `kardiox-content-pack.js` is 1.9 MB of JS parsed on every page load for
every user; `management` is `string[]` in 100 records and `""` in 1,041; `class19` is null 1,041
times; `difficulty` is `"intermediate"` for 100% of the pack; user state (`status`, `masteryPct`,
`bookmarked`) was frozen INSIDE content records; and `assets/kardiox-learn/` holds 872 images
(177 MB) with no manifest and no licence record.
Two of those were fixed in [[KardiQ X]] on 2026-08-26 (state is now overlaid from `kxProgress` at the
library seam, and the missing `atlas` tier chip was added — the lessons always did render under
"All", only the tier chips hid them). The 1.9 MB eager parse and the unlicensed media stand, and
they are the load-bearing half of this argument.
CliniX follows **RadioAnatome** instead (`atlas/` + `atlas.js:308-323` + `atlas-pipeline/`): a small
catalog, lazily fetched per-unit JSON, and a licence gate that refuses uncleared sources.

## OSCE station UI (2026-10-16)
- **The clock was frozen for every student until 2026-10-16.** `tickTimer()` wrote into
  `el.querySelector("span")`, the FIRST span, which is the timer icon (`ic()` renders a span). The
  countdown went into the icon glyph and the visible time stayed at the starting value. The time now
  has its own `.cx-timer-t`; `run-clinix-ui.mjs` asserts the text changes across a tick.
- **Checklist labels were centred** because `.cx-check span { flex: 1 }` also grew the checkbox
  icon's span. Rows now come from one `checkRow()` (lesson self-check and station) with
  `.cx-check-box` + `.cx-check-t`, and `role="checkbox"` / `aria-checked`.
- The station's header and status bar (`.cx-stick`: clock + "n of N steps") stick as one block.
  Steps are grouped by skill (`compileStation` items now carry `skillTitle`). The result shows one
  verdict card with a pass-mark tick, critical misses once (inside the critical block), a per-skill
  breakdown, the other misses by skill, and the time used.
- Home "OSCE stations" / "Viva voce" open `renderPractice` (topics by system, locked ones listed with
  a lock) instead of a toast. Picking a topic sets `state.jumpAssess`, and `openDisease` scrolls to
  `#cxAssess` once the pathway loads.

## PrepNucleus look (2026-10-16, owner: "PrepNucleus alike UI, clean, neat, professional")
Flag `smd_clinix_pn` (default ON, `?clinixpn=0` or localStorage `0` restores the teal look). `clinix.js open()`
toggles `.cx-pn` on `#clinixRoot` every open. Everything lives in the "PrepNucleus pass" block at the END of
`clinix.css`, scoped to `#clinixRoot.cx-pn`, mirroring `prep.css` "Apple pass" in LAYOUT but with CliniX's OWN
palette (owner, same day: "use different colour palettes so it differs from PrepNucleus"). Current: the
owner's pair Deep Teal `#004e64` (buttons, accents, tile ink; text `#10303b`) and Mist Gray `#e0e5e9`
(surfaces; page `#eef2f5`), white cards; dark mode on teal-black `#06171d` with `#7cc4d8` accents. Tried and
replaced the same day: Candle/Juniper/Coral/Leaf. Every text pair is WCAG AA (comment in the token block). The static wash on the root, a transparent bar that turns to glass once the screen scrolls
(`.cx-scrolled`, toggled by the scroll listener in `init()` and in `show()`), round header buttons, rows grouped
into one card with hairlines and pale-blue icon squircles, sentence-case 21px section titles, capsule buttons.
Gotchas: dark-mode token overrides must be `body.dark #clinixRoot.cx-pn` (the plain `body.dark #clinixRoot`
block outranks `#clinixRoot.cx-pn`); the logo colour is CSS now (`.cx-hero-logo` filter), not inline;
`drug-link.js` turns words like "electrolytes" into monograph links anywhere, so screen titles carry
`no-druglink` (its SKIP list).
Home banner (owner: "keep this banner or design a better one, professional premium"; then "background too dark,
give a pleasant, lively gradient with light colours", Marrow as the reference): `.cx-hero` is transparent on a light
`--cx-wash` (icy teal-to-Mist sky with a white glow top right, 460px tall, on every screen), dark teal type, frosted chips with a facts line from `heroFacts(cat)` (systems, topics, "OSCE and viva") counted from
the catalog and hidden in the teal look. A dark Juniper band was tried first and rejected.

## Gotchas
- **Photos load from R2 when SMD_REMOTE_MEDIA_ON=1 (2026-11-12).** `clinix/media/practicals|skills/*` then leave the app and come from `/api/prep/bank/app/clinix/media/...` for signed-in users only, through `remote-media.js` (see [[PrepNucleus]] Lessons). No CliniX code changed: the loader rewrites the `<img>`. Keep new photo file names to `[a-z0-9_-]`, or the server route refuses them.
- **Practical pictures must show their own topic (2026-11-12).** 70 practical items showed a picture of something else, because one downloaded image had been attached to many topics (a laparoscopic cholecystectomy illustration on 10 O&G and urology operations; one bowel X-ray on pneumoperitoneum, Hirschsprung and an IVU; CPR hand placement on chest palpation; a Pean forceps as the Bonney clamp). The spotter quiz shows these, so a wrong picture teaches a wrong answer. The files were deleted and the items keep `image.brief` (the description of the picture still needed), so they show the placeholder and leave the picture quiz. 91 PrepNucleus lesson steps and 5 Image Library entries that reused them were removed too. `test/clinix-practical-images.test.mjs` fails on any file shared between different topics (same-object pairs are allow-listed) or any missing file.
- **Licensing of practical pictures is unresolved.** 45 carry "Source terms apply, owner-approved" and 14 "Seller image, owner-approved" (abdominalkey.com, slideshare, cambridge.org, eBay, Amazon, manufacturer catalogues, a Bing thumbnail). These are not open licences.
- **BUMP THE `?v=` TOKEN OF EVERY EXISTING FILE YOU EDIT.** This shipped to a real device and looked
  like a total failure. CliniX lives in NEW files, so their fresh `?v=cx1` URLs were never cached and
  loaded fine. But its two entry points are EDITS to existing files: the home tile in `home.js` and
  the Settings toggle in `sidebar-redesign.js` (plus the tutor's `mode` passthrough in
  `reasoning.js`). `sw.js:6` caches static assets **keyed on the full URL including the query
  string**, so an unchanged `?v=` means the service worker serves the pre-CliniX copy forever. The
  symptom is maximally misleading: the module is present and working on the device, and there is
  simply no tile and no toggle to reach it with. Bumping `sw.js` `CACHE` does NOT save you, because
  the old worker is still the one answering. `scripts/verify-clinix-bundle.sh` now fails if any of
  those three tokens lacks a `clinix` marker.
- **`scripts/build-www.sh` needs the explicit `cp -R clinix`** (root `*.js`/`*.css` are globbed, data
  dirs are not). Without it the tile appears and every pathway renders empty on the device - exactly
  the `kb/onco` bug recorded in that file's own comments.
- **Load order is load-bearing**: model before content (content resolves the model for its gates),
  store before screens (screens read `window.SMD_CLINIX_PROGRESS` at mount).
- `home.js` loads at `index.html:1587`, BEFORE the CliniX block, so the `HOME_TOOLS` `eligible()`
  must fall back to reading `localStorage` directly (the ThoreX pattern), not to `SMD_CLINIX_FLAGS`.
- Back/close controls must keep the `cx-back` / `cx-close` class names, or `swipe-back.js`
  (`BACK_SEL`, `:29-44`) silently stops handling the Android hardware back button.
- `test/run-clinix-ui.mjs` uses Node 22's **built-in** WebSocket, like `run-abx-ui.mjs`. Do not
  `import "ws"`; it is not a dependency. On Linux set
  `CHROME=/opt/pw-browsers/chromium-1194/chrome-linux/chrome`.
- The CDP helper `ev()` wraps its argument in `return (...)`, so a multi-statement snippet must be
  written as an IIFE expression.

## Phase 2: MaiK as tutor
CliniX builds **no chatbot**; it calls `SMD_AI.explainGroundedStream` exactly as `icu.js:7231` does.
Four small, additive changes outside the module:
- `functions/_ai_usage.js` — a `clinix` entry in `AI_MODULES` (60/day). A Socratic lesson is many
  SHORT turns, so it needs its own bucket; without it a student's revision silently eats the same
  50/day `maik` allowance they need for clinical questions, and the admin console cannot tell
  student revision from a doctor's MaiK usage.
- `functions/api/ai/[[path]].js` — `body.mode === "clinix-tutor"` remaps `_mod` to `clinix` (same
  place and shape as the existing `maik_case` and `research` remaps), and selects a new `TUTOR_SYS`.
  `KNOWLEDGE_SYS` is wrong for a student in three specific ways: it opens "for qualified doctors", it
  enforces the `@@MORE@@` / `@@REFINE:@@` bedside template CliniX has no chips for, and its DOSING
  rule instructs the model to give standard doses on request.
- `reasoning.js` — `mode` added to the body whitelist of `explainGrounded` and
  `explainGroundedStream`. `undefined` for every existing caller, so their behaviour is byte-identical.
- **Intent Firewall**: `clinix-tutor.js` widens `MaiKScope` with exam vocabulary (`jvp`, `percuss`,
  `auscultat`, `clubbing`, `osce`...) **only when the CliniX flag is on**, preserving flag-off
  no-op. Verified against the real classifier: "why do I check JVP?" already passes (via the
  2026-08-20 `certain` amendment), but a bare **"JVP"** or **"percussion"** hits `home.js:3748`'s
  two-token clarify trap and the student is asked to name a condition instead of being taught.
  **Candidate improvement for the owner: this vocabulary is genuinely medical and would help doctors
  too, so it is a reasonable app-wide widening rather than a CliniX-only one.**

## Phase 3: media, and the one kind we can always clear
The licence gate means externally sourced media cannot ship until it is verified, so Phase 3 built
what needs no sourcing: **self-authored inline SVG**. Three diagrams, each a MECHANISM that prose
conveys badly - the scooped expiratory limb of a flow-volume loop, small airway collapse with gas
trapping (animated), and an interactive percussion map whose numbering teaches the ORDER (side to
side at matched levels) rather than just the sites.

Inline rather than `<img>` for three reasons: they inherit `#clinixRoot`'s `--cx-*` variables so
light/dark and every accent theme work for free; they can be interactive, which the spec asks for and
an image cannot do; and we drew them, so `cleared: true` with licence "StewardMD original" is honest.
`validateMedia` now accepts `inline: true` + `diagramId` in place of `src` for a cleared asset.

**The test that matters here asserts the gate BOTH ways**: only self-authored media may be cleared
(attribution must be `StewardMD`), and every externally sourced entry must still be refused. The
sourcing work order in `clinix/media/manifest.json` is unchanged and now attached to the skills that
need it, so an uncleared video renders its caption and note inside the real lesson.

## Phase 5: Case mode
A simulated patient (`clinix/diseases/copd.json` -> `cases[]`), run through six gated phases:
history, examination, investigations, differential, diagnosis, management. Three decisions:
- **The patient is DETERMINISTIC.** Replies are scripted and matched on cues; an unmatched question
  gets a fallback ("I am not sure what you mean, doctor"), never a generated reply. A simulated
  patient that invents a symptom teaches a wrong pattern, and that is worse than no case at all.
- **Exam findings are keyed by SKILL ID**, so percussion in a case uses the object the lesson taught
  and writes to the same competency key. The one-model rule, applied to cases.
- **The score is NOT a single percentage.** History coverage, key questions, examination,
  essential tests and the diagnosis are reported separately, and the verdict distinguishes
  `good` from **`right-answer-thin-workup`** - a student who names COPD after one question got the
  answer right and the encounter wrong, and a blended mark would hide that. Non-indicated tests are
  counted and shown back with the reason ("a panel is not a plan").

**Bug this suite caught:** cue matching was raw substring, so "what is your favourite colour" matched
the SPUTUM topic via a bare `colour` cue. Fixed twice over: cues now match whole words only and are
scored by matched-cue LENGTH (so "how much can you do" beats "how much"), and the genuinely
ambiguous cues were tightened. Regression test: `test/clinix-case.test.mjs`.

### Phase 9 (2026-09-19): the three things the owner said were not up to the mark
Owner: *"each student talk english differently how will he ask exact question as we programmed? Fix
that and in ddx, dx give him 100s of diagnosis and he will pickup one and give hints too, and plan
also give mcq options so he will select. Improve all case stimulatios, physiology sandbox doesnt work
its 1/10 make it 10/10."*

1. **Lay language.** `clinix-lexicon.js`. "kya takleef hai", "how many pillows u sleep with", "sob on
   exertion", "loose motions", "burning micturition" all reach the right topic; small talk still
   matches NOTHING and is not even offered a suggestion. See `test/clinix-lexicon.test.mjs`, which
   runs against the REAL shipped cases, and the ownership rule (asking about the family is not
   asking about the patient's own habit).
2. **Differential / diagnosis as pickers.** Searchable 365-entry vocabulary, opens filtered to the
   case's own system so the box is never empty, picks kept as chips, a three-level hint ladder that
   never states the diagnosis. Marking counts PICKS, not accept terms, and flags a shotgun list
   (8+ picks, or unsupported guesses outnumbering supported ones) as a fail even when the right
   answer is in there.
3. **Management as select-all-that-apply.** `planOptions()` = up to 6 of the author's own actions
   plus 5 seeded distractors, some flagged `harm`. Choosing a harmful option is DISQUALIFYING, not a
   deduction, and the result names it. A case whose model answer is keyword fragments rather than
   actions ("b12", "treatable", "88") keeps the written plan instead of being forced into an
   unanswerable stub: `ataxia` is currently the only one.

## Phase 9: the physiology sandbox, rebuilt
It was reported as 1/10 and it was right to be. Two independent defects:

- **It was uncalibrated.** At the nominal sliders the old model returned 70/46 with a cardiac output
  of 3.0, and the Hill denominator was `26.6 * 1000` instead of `Math.pow(26.6, 2.7)`, so a PaO2 of
  88 read as 87%. The old test file PINNED both as "observed", which is how they survived.
- **The sliders did not work.** `onInput` called `repaint()`, which rewrote the whole stage and so
  replaced the `<input type=range>` the student had their thumb on. The drag was cancelled on the
  first input event. This is a DOM-identity bug: invisible to a model test, obvious the moment you
  check whether the element survives. The same defect class would have killed the new diagnosis
  search box; both are now covered in `test/run-clinix-case-ui.mjs`.

The engine is now physiology rather than fudge:
- **Cardiovascular: ventricular-arterial coupling** (Sagawa). `SV = (EDV - V0) * Ees / (Ees + Ea)`,
  `MAP = RAP + SVR * CO`, `PP = SV / Ca`, `SBP = MAP + 2PP/3`. At the nominal inputs this returns
  SV 70, CO 5.0, 120/80, MAP 93, EF 58%, JVP +3. Coupling is the only way the sliders stay honest
  against each other: raising afterload has to lower SV *and* raise MAP by the right amounts.
- **Respiratory: solved by OXYGEN CONTENT, not by an additive A-a offset.** That is what makes a
  shunt behave like a shunt: at 45% shunt, winding FiO2 to 1.0 barely moves the saturation. An
  additive gradient cannot reproduce that, and it is the whole teaching point of the tab.
  Ventilation is solved as a fixed point (the chemoreflex line against the CO2 hyperbola) with a
  mechanical ceiling, so "a normal CO2 in acute severe asthma" emerges from fatigue rather than
  being hand-set, and oxygen given to an obstructed chest widens dead space and retains CO2.
- **Waveforms** (ECG, arterial, JVP, capnograph, flow-volume loop) are generated as plain SVG path
  data with a seeded PRNG, so the screen draws with no canvas and a repaint never reshuffles a trace.
- **20 presets**, each with a teaching note, and a "why the numbers moved" panel.
- The respiratory tab is fed the cardiac output from the cardiovascular tab, so a low output lowers
  mixed venous saturation and deepens any shunt.

`test/clinix-physiology.test.mjs` (39 tests) now asserts the TEXTBOOK values and would fail the old
model on its first assertion.

## Phase 8: the second disease, and the measured claim
Pleural effusion was added to prove the architecture rather than to double the content. It is the
strongest possible contrast to COPD because it drives every shared respiratory skill to the OPPOSITE
finding: stony dull instead of hyperresonant, asymmetrical instead of symmetrically reduced, trachea
pushed AWAY instead of central, breath sounds absent instead of symmetrically reduced. One authored
percussion skill teaches both, and the contrast is itself the best way to teach either.

**Measured:**

| Disease | Skills in pathway | Reused | Authored | Reuse |
|---|---|---|---|---|
| COPD | 34 | 23 | 11 | 68% |
| Pleural effusion | 26 | 20 | **6** | **77%** |

The shared pool is 23 skills across `core` + `respiratory`. Adding a second respiratory disease cost
six authored skills and a set of `emphasis` blocks. `test/clinix-content.test.mjs` now asserts this
rather than asserting it in prose: a disease that reused fewer skills than it authored would fail.

**Design error the validator caught:** `skill.present.copd` was namespaced to COPD, but the structure
of a case presentation is identical for every patient. Pleural effusion could not reference it, which
was the validator telling us the skill was in the wrong place. It moved to `core` as
`skill.present.case`. **This is the referential check earning its keep**: without it the second
disease would simply have rendered an empty Case chapter on a device.

The per-disease content tests now loop over every disease in the manifest, so a third one is covered
the moment it is listed.

## Status
- **Phases 1, 2, 3, 5, 6, 7, 8 and 9 built.** 357 CliniX unit tests green, plus two real-browser
  harnesses (`test/run-clinix-ui.mjs` and `test/run-clinix-case-ui.mjs`). Full suite:
  104 failures before and after, identical set (zero regression, verified against `pre-clinix` in a
  clean worktree).
- **Content: `ai_drafted`, NOT approved.** Drafted against Harrison 22e p.2249-2259 via
  `kb/reference/chronic_obstructive_pulmonary_disease.json` (itself `review.status: ai_drafted`) plus
  GOLD and Macleod's, every skill cited with a locator. **The owner flips `review.status` to
  `approved` per skill after clinical review; nothing reaches a student until then.**
- **Media: 3 cleared, all self-authored.** The 3 inline diagrams render now. The other 10 entries in
  `clinix/media/manifest.json` are the sourcing work order (each says what is needed and where to
  look) and are still refused by the gate. Owner chose openly-licensed sources + permitted YouTube
  embeds for those.

Deps: [[Medical Knowledge Base]] (`kb/reference/*` grounding) · [[MaiK]] (Phase 2 tutor via
`SMD_AI.explainGroundedStream`) · [[AI Control Center]] (Phase 2 needs a `clinix` entry in
`AI_MODULES`) · `SMD_KU` / [[StewardMD ID]] (engagement ledger).

## Audit 2026-09-27 (see [[Decisions]])
Found the module unusable on a device while 388 unit tests were green: `clinix-screens.js` called an
undefined `flag()` (removed in 978acba3), shadowed `M()` with `var M`, and used an undeclared `done`, so
every pathway and lesson drew "Something went wrong". **The unit suite cannot see screen-level
ReferenceErrors; `test/run-clinix-ui.mjs` (29 failures at the time) can. Run it before claiming a CliniX
change works.** Fixed alongside: dose guard (runs on every streamed frame; catches "1g", "mmol", "twice
daily"), concept-based diagnosis marking, lexicon small-talk false positives, case `initialVitals` for
all 22 cases, physiology presets vs their notes, failed fetches no longer cached, presentation skill ids,
abdomen system now loads the `general` pack (pallor), typed text survives repaints, Spotter timer
stopped on navigation. Regression tests: `test/clinix-audit-fixes.test.mjs`, `test/clinix-tutor-stream.test.mjs`.

### Round 2 (same day)
- **Lazy loading.** Only `clinix-flags.js` + `clinix.js` are tagged in `index.html`; `clinix.js SCRIPTS`
  loads the other 13 files in order on first open. **Their `?v=` tokens now live in `clinix.js`, bump
  them there.** `smd_clinix_lazy=0` restores eager loading. Sign-out before first open is handled by
  `clinix.js wipeUnloaded()`.
- **AI patient ON (owner).** `/clinix-patient` (`functions/api/ai/[[path]].js`) owns the role and rules;
  the client sends only authored case facts (`clinix-tutor.js patientPayload`). `clinix` bucket, cheap
  model (`CLINIX_PATIENT_MODEL` overrides). Scripted matches are still answered first; a dose in the
  reply falls back to the case's scripted line.
- **Diagnosis marking by concept** (`clinix-dx.js resolve/satisfies`), ambiguous abbreviations resolve
  to nothing, breadth counts ideas, wrong MCQ picks cost marks and are shown with reasons.
- **Audio** ends on the audio clock after `resume()` settles; finished handles are disconnected.
- **CI** runs both CliniX browser harnesses (`clinix-ui` job).
- **Doses in presentation/script text: owner chose to KEEP them (2026-09-27).**

**Open for the owner:** clinician sign-off of the `ai_drafted` content; licence records for the 18 atlas
photos; whether non-respiratory presentations should be Pro. The Pro lock is
client-only (content ships in the bundle); any caller can send `mode:"clinix-tutor"` to use the 60/day
`clinix` bucket (`functions/api/ai/[[path]].js:1567`), which has no role check.


## Obstetrics and gynaecology OSCE and viva pack (2026-09-29, Tokos 2.0 Task 7.17)
10 timed stations as a normal skill pack, no engine change: obstetric history, examination in pregnancy
(fundal height, Leopold), gynaecological history, speculum, bimanual, breaking bad news (stillbirth),
contraception counselling, consent for caesarean, PPH team, eclampsia team. Dropped from the plan's list:
cervical screening counselling (the Tokos cervical-screening explorer covers it; add it as one skill plus one
station in `skills/obgyn.json` / `systems/obgyn.json` if wanted).
- **Files:** `clinix/skills/obgyn.json` (32 skills, each with a rubric, viva probes, sources with URL, `ai_drafted`),
  `clinix/systems/obgyn.json` (module `obgyn-osce`: 4 chapters, 10 `osce.stations`, a viva pool over all 32 skills,
  2 AI-patient `cases`), two `clinix/manifest.json` entries (`skillPacks` + system `obgyn`, `contentVersion` 0.9.3-obgyn).
- **Pro:** the system is not `free`, so the Pro lock applies exactly as for cardiovascular. Locked = shown, not hidden.
- **Deep link:** `CLINIX.openDeep("tokos-osce")` (clinix.js `DEEP_LINKS`) opens the module through
  `SMD_CLINIX_SCREENS.openDisease`, so the lock is enforced. Unknown id or flag off returns false and does nothing.
  Tokos runs on the free MBBS tier, so a free Tokos user who follows the link meets the CliniX Pro notice: owner decision.
- **AI patient:** CliniX has it only in Case mode, so the two personas (booking history, postcoital bleeding) are `cases`.
  They deliberately keep the plan stage free text: `clinix-dx.js planOptions` draws generic medicine distractors, and
  `accept` lists of one or two terms keep the legacy text marking passable (it needs half of the accept terms).
- **Sources opened while authoring:** MoHFW ANC and SBA guideline 2010, NICE NG201 and NG192 (+ Appendix A), ICMR PPH STW
  (Dec 2025), WHO PPH consolidated guideline 2025, FOGSI-Gestosis-ICOG HDP GCPR 2019, RCOG GTG 55 (2024), SPIKES, WHO/JHU
  Family Planning Handbook 2022, UKMEC 2025, NHS cervical sample taker training, Samira Kohli v Prabha Manchanda (2008),
  TeachMeObGyn and Stanford Medicine 25 for the OSCE steps. Numbers are pinned in `test/clinix-obgyn-osce.test.mjs`.
- **English only.** No CliniX pack carries Hindi (grep for Devanagari in `clinix/` is empty), so no Hindi was added.
- **Tokens:** editing `clinix-screens.js`, `clinix-dx.js` (SYSTEM_MAP `obgyn`) and `clinix.js` means the `?v=` of `clinix.js`
  in `index.html` must be bumped by the integrator, or a cached `clinix.js` keeps loading the old screens file.
- **NMC:** stations carry an optional `competencies` array (OG8.2, OG8.3, OG35.x, OG16.2, OG19.2, OG12.1, ...), checked against
  the official CBME 2024 list in `origin/feat/tokos2-nmc`. CliniX ignores the field; the Tokos mapping file can read it.

- **Iso figure (2026-10-12):** see [[Iso Figures]] for the isometric equipment figure shown here, its flag `smd_iso` and tests.

## Present to Consultant card, spoken script voice, home close (2026-12-16)
- **Card:** `renderPresentation` and the case-end button use `.cx-present` / `.cx-present-btn` (clinix.css): icon + one-line
  label ("Generate spoken script", "Generate ward round script"), full width on phone, beside the text on iPad (>= 720px).
  The old long label wrapped into a 4-line blob that overflowed the card.
- **Read aloud:** the script screen reads through `SMD_SPEAK.say(txt, { natural: true, onProgress })`, the same way PrepNucleus
  Voice mode reads (Phonon 31M on-device voice, waits for it, one-time 65 MB download shows a progress card `.cx-script-dl`,
  system voice only as a fallback). No 1500-character cut. Stops on go/back/close. See smd-speak.js header.
- **Home close:** `.cx-hero-close` is top RIGHT (owner 2026-12-16); the hero lost its 66px top gap so the logo and heading sit higher.
- The viva voice (`speakText`) still uses the native TTS plugin directly.

## Daily habit and the PrepNucleus bridge (2026-12-16, owner: "make CliniX interactive ... able to make a plan and complete ... add a bridge between Prepnucleus and CliniX")
Flags (clinix-flags.js, both default ON): `smd_clinix_habit` (`?clinixhabit=`), `smd_clinix_bridge` (`?clinixbridge=`). Off = the Today card, plan,
Keep going section and PrepNucleus rows are gone; nothing else changes.
- `clinix-habit.js` (lazy, in clinix.js SCRIPTS before clinix-screens.js) + `clinix-habit.css` (injected on first render, scoped to #clinixRoot).
  Store `smd_clinix_habit_v1` (wiped on sign-out). Today card on CliniX home: Learn (one lesson in the plan topic), Practise
  (station, case or 3 viva answers), Review (spaced review 1/3/7/14/30 days after learnt), 10 MCQs in PrepNucleus (bridge).
  Ticks come only from `note(kind, topic)`, called by clinix-screens.js when a lesson / station / case / viva / spotter / ward round finishes.
  Study plan (screens `hsetup`, `hplan`): goal, optional exam date, minutes a day, systems, reminders. A QUEUE of topics, never fixed dates.
  A topic is learnt after an assessment in it or "Mark as learnt" (topic screen, Keep going section). Pace line is plain arithmetic.
- `clinix-bridge.js` (BOOT-loaded, own script tag after the clinix lazy-boot block: the PrepNucleus rows need it without CliniX open).
  `SMD_CX_BRIDGE.TOPICS`: all 117 CliniX topics -> PrepNucleus `subject|module` (first = main). Test checks it against
  clinix/manifest.json and prep/taxonomy.json: a renamed topic or module fails CI. `SMD_STUDY` (`smd_study_days_v1`): CliniX days + a mirror of
  PrepNucleus days -> ONE streak. Reminders: Capacitor LocalNotifications (already in the native build, no store build), ids 2147483200-210,
  daily at the chosen time naming that day's topic, skipped once the day is done; evening one at 21:00 only with a streak and nothing studied.
  Permission is asked only when the student turns the reminder on.
- Hand-off: CliniX -> PrepNucleus hides CliniX (`CLINIX.away(true)`, class cx-away) instead of lifting #smdPrep over z 1250 (prep has body-level
  overlays at 886-925 that would end up under CliniX). A watcher brings CliniX back when #smdPrep goes. If PrepNucleus is already open
  underneath, `PREP.goModule` + close CliniX. PrepNucleus -> CliniX: `CLINIX.openTopic(id, {closeOnBack:true})`; one Back closes CliniX.
  swipe-back.js gives Back to CliniX first when `CLINIX.isOnTop()`.
- Honest rules (owner 2026-11-27): no fake urgency, no guilt copy, no badges on clinical screens. Celebrations fire once each (SMD_CELEBRATE keys).
- Tests: test/clinix-bridge.test.mjs, test/clinix-habit.test.mjs; real browser: test/run-clinix-habit-ui.mjs (CI clinix-ui job, 23 checks
  green on 2026-12-16).
- Not done: prep-nudges.js streak nudges still look only at PrepNucleus days; PrepNucleus and CliniX reminders are separate.

## Heart sounds and Lung sounds courses (2026-12-16, owner: "the heart sounds module is so boring ... build the best interactive heart sounds learning", then "For respiratory sounds")
Built from the owner's two recorded packs (zips). Flags (clinix-flags.js, default ON): `smd_clinix_heartsounds` (`?clinixheart=`),
`smd_clinix_lungsounds` (`?clinixlung=`). Off = that row on CliniX home ("Learn to listen") is hidden. The old Sound lab stays as it was.
- ONE engine for both: `clinix-sounds.js` (`SMD_CLINIX_SOUNDS`, lazy, in clinix.js SCRIPTS before clinix-screens.js) + `clinix-sounds.css`
  (classes `cxhs-*`, injected on first render). COURSES config per course: screen prefix (hs / rs), store key (`smd_clinix_hs_v1`,
  `smd_clinix_rs_v1`, wiped on sign-out), lesson groups, drill pool, timing answers (`whenOf`), compare pairs, PrepNucleus topic per lesson.
  Screens `hs hsl hsd hsc hsg` / `rs rsl rsd rsc rsg` (home, lesson, drill, compare, glossary) are routed by clinix-screens.js (`sndCtx()`);
  buttons are `data-act="cx-snd-*"`.
- Lesson = the pack's steps: read, then hear the clip it describes. Player: a live trace (last 4 s heart / 6 s lung, 0.2 s grid) and the whole
  clip below (tap to jump), Slow (0.75x, pitch kept) and Repeat. Then "What to remember", facts, a drawing of one heartbeat or one breath
  with where the sound falls, a where-to-listen map, and the pack MCQs. hs09 / rs13 are the listening tests (choices, answer + why).
  Drills: Name the sound, Time the sound (systole / early / late diastole; breathing in / out / both). Spaced review 1/3/7/14/30.
- Data: `tools/clinix-ausc-pack.mjs <part1> <part2>` turns the owner's auscultation pack v3 (sent 2026-12-16 in two zips, each with its
  own filtered lessons.json / quiz.json, so they are MERGED by code, never unzipped over each other) into `clinix/heart-sounds/` and
  `clinix/lung-sounds/` (index.json, lessons/*.json, audio/<lesson>/*.mp4). Order is the pack's: HS01, HS02-HS08, HS10-HS16, HS09 review;
  RS01-RS13. 29 lessons, 159 clips (heart 13 MB, lung 3.4 MB), 62 MCQs, glossary split per course by which lessons use each term.
  Audio is mono AAC in an .mp4 container (40k / 48k, 22.05 kHz): the signed-URL route only signs webp|svg|png|jpg|mp4. Peaks 80 a
  second, base-36, recomputed from each clip (the pack's pcg/*.svg are from the same audio but coarser, so not shipped).
- Hosting: like the other app media. `remote-media.js` BUNDLE_PREFIXES, `APP_RE` in functions/api/prep/bank/[[path]].js,
  `tools/upload-app-media.mjs` SOURCES; `build-www.sh` drops both audio folders when SMD_REMOTE_MEDIA=1. So R2 upload must come
  BEFORE any OTA built that way, or the clips will not play.
- Credits: every clip carries `credit` (index.json `credits`); shown behind the small "Sound attribution and license" line (smd-attrib.js
  `audio:1`). ok:true: HLS-CMDS (CC BY 4.0), theSimTech. ok:false (pack says confirm before a paid release): MEDiscuss, EMSUK,
  Wikimedia (no author recorded), Univ. of Washington, vetkardiyoloji library, Practical Clinical Skills, and `own` = the original
  HS02-HS09 recordings whose rights the pack says to confirm. `node tools/clinix-ausc-pack.mjs --held <parts>` lists those clips.
- Not auto-labelled: S1 / S2 detection was tried and was not reliable; markers come from the pack (relabelled where the pack's label misled).
- Quiz keys: the pack's QUIZ_KEY_REVIEW says all correct. Flagged to the owner 2026-12-16: HS11 Q2 keys "a continuous murmur is always
  abnormal", but a venous hum is a common innocent continuous murmur.
- Tests: test/clinix-sounds.test.mjs (packs, helpers, every screen and button through render/act); real browser: test/run-clinix-sounds-ui.mjs
  (CI clinix-ui job; layout at 320 / 390 / 430 / 820, light and dark; screenshots artifact clinix-sounds-screens).
