---
tags: [reference, flags]
---
# Feature flags — what is ON, what is OFF, and why

Generated from the `*-flags.js` registries on 2026-08-26. **105 flags: 74 ON, 24 OFF, 7 non-boolean.**

Regenerate rather than hand-edit — the registries are the source of truth, this is a view of them.

## The four that must NOT be turned on

Not judgement calls. Each is the repo's own instruction, and each has a specific victim.

| Flag | Why |
|---|---|
| `smd_clinix_uncleared_media` | **NEVER, LEGAL.** The repo's own text: 'Authoring escape hatch: render media whose licence is not cleared. NEVER ship on.' |
| `smd_surgx_uncleared_media` | **NEVER, LEGAL.** Same sentence, same rule: unlicensed images would render to users. |
| `smd_kardiox_demo` | **NEVER, SAFETY.** Makes Analyze return a CANNED FABRICATED result instead of real inference. Off is what guarantees a real answer or an honest 'unavailable'. |
| `smd_thorex_demo` | **NEVER, SAFETY.** Same: a canned fabricated chest X-ray result instead of real inference. |
| `smd_pglog_demo` | **NEVER, INTEGRITY.** Seeds FABRICATED residents, logbook entries and *verifications* into the NMC logbook. PGMER-2023 9.2(c) penalises submitting a false training record; this switch manufactures them. Local-only, and the server has no demo path — but it must not ship on. |

The two `*_uncleared_media` flags render images whose licence was never cleared. The two `*_demo` flags make **Analyze return a canned, fabricated clinical result** instead of real inference — in a diagnostic app, that is the single most dangerous switch in the repo. Their being OFF is what makes "a real answer, or an honest 'inference unavailable'" true.

## Blocked on something else, not on a decision

Turning these on does not enable a feature; it breaks one.

| Flag | Blocked on |
|---|---|
| `smd_thorex_secure_egress` | The proxy fails CLOSED with 503 until THOREX_ANALYZE_URL is provisioned. Turning it on breaks analysis. |
| `smd_sknx_secure_egress` | Same posture as ThoreX: needs the server-side proxy first. |
| `smd_followcare_sms` | Needs an SMS provider configured. On without it means failed or misdirected patient messages. |
| `smd_followcare_voice` | Needs per-hospital enable plus the voice service. |

## Clinical gates — the owner's call, not a config change

| Flag | State | What it says about itself |
|---|---|---|
| `smd_kardiox` | **ON** (def:true) | Its own words: clinically unvalidated, regulatory-pending. Live for every user of the build. |
| `smd_thorex` | **ON** (def:true) | Its own words: needs GROQ + validation. GROQ is provisioned; the VALIDATION half is still outstanding. Live for every user. |
| `smd_fundx` | **ON** (def:true) | Live for every user of the build. |

**These are ON, not OFF (owner decision 2026-08-26; corrected here 2026-09-16 after this section was
found stale against the registries).** The defaults were already flipped in `kardiox-flags.js`,
`thorex-flags.js` and `fundx-flags.js`; this section still described the pre-flip world, which read as
"three unvalidated imaging AI modules are off for users" when the opposite is true. The per-module
tables further down were already correct, so the file contradicted itself.

The clinical position is unchanged by the flag: each module is still clinically unvalidated and
regulatory-pending, and the in-module wording that says so must stay. Set `def:false` in the relevant
`*-flags.js` to close one again; `?kardiox=0` / `?thorex=0` / `?fundx=0` disables per device.

## Isometric figures, added 2026-10-12

| Flag | State | What it does |
|---|---|---|
| `smd_tool_groups` | **ON** (no flag set) | All tools sheet grouped by role (own role first), one-line descriptions, Recently used (`smd_tools_recent`, ids only), and a 6 to 8 tool Home starter set by role and specialty until the user pins or hides a tool. `"0"` or `?toolgroups=0` restores the flat list and the old Home defaults. [[Home Tools]] |
| `smd_iso` | **ON** (no flag set) | Shows the isometric equipment figures in Narke, Neonatal infusions, CliniX (BP), SURGX (chest trauma) and Ophthalmos (focus). `"0"` in localStorage or `?iso=0` turns every one off; the hosts then render as before. Content is `ai_drafted`. [[Iso Figures]] |

## WardSynQ — three flags, all OFF, added 2026-09-05

Registry: `wardsynq-flags.js` (repo root), read as query param → localStorage → default. Not in the
2026-08-26 generated count above, which predates them.

| Flag | State | What turning it on does |
|---|---|---|
| `smd_wardsynq` | OFF | The WardSynQ surfaces. Nothing in WardSynQ is clinically approved. |
| `smd_wardsynq_shadow` | OFF | Observation only. A GHIS bundle already ingested by the legacy path is additionally mapped through the WardSynQ adapter and the result COUNTED AND DISCARDED — no store, no event bus, no chart, no safety state. Not loading the file removes the change entirely. |
| `smd_wardsynq_cutover` | OFF | **The one to be careful with.** Routes the live mobile path onto the adapter. Do not enable on a real clinical device: no clinical content in WardSynQ is approved, and the adapter has never seen a real GHIS bundle in anger. |

**Added 2026-09-06, the Clinical Record Service.** Not in the registry above; three separate switches,
each OFF/absent by default:

| Switch | Where | What it does |
|---|---|---|
| `WARDSYNQ_RECORD=1` | Pages env var (server) | Serves `/api/wardsynq/*`. Unset, every route is 404. The schema must be applied first (see [[Infra]]). |
| `?record=<tenantId>` (`&patient=<id>` on the bedside page) | `wardsynq.html`, `opd.html` | The surface charts into the hospital's shared record instead of this browser's memory. Without it the pages behave exactly as before, demo cohort and all. |
| `?wardsynq_record=<tenantId>` / `localStorage smd_wardsynq_record_tenant` | StewardMD Mobile (`wardsynq-record-boot.js`) | The phone opens the same record and exposes it as `window.SMD_WARDSYNQ_RECORD`. Nothing in the shipped app reads it yet. `?wardsynq_record=off` forgets it. |
| `settings.wardsynq.migrations.vitals` = `off` / `shadow` / `authoritative` | `connect_tenant` row, per hospital | The nurse-vitals dual-write (`functions/_wardsynq/migrate-vitals.js`). Default `off`. Needs `WARDSYNQ_RECORD=1` AND `q_orgs.connectTenantId` on the OPD org besides. `shadow` cannot fail a save; `authoritative` can. |

On the NATIVE app there is no address bar, so the query param is unreachable — set the flag with
`SMD_WARDSYNQ_FLAGS.set('smd_wardsynq_shadow', true)` in the WebView console, then reload. A
reinstall clears `localStorage`, so a flag does NOT survive one.

`smd_wsq_push` (default OFF, `wardsynq-flags.js`) gates the phone side of S3 critical-result alerts
(2026-09-14, S3 P1): binding the phone to a hospital identity, and `wardsynq-alert-ui.js` taking a v2
push. Off, a v2 push shows as its thin notification text (ward and bed only) and nothing is bound, so
no alert reaches the phone to be left unanswered. The old v1 self-push screen had no runtime sender
and was removed.

**One thing is deliberately NOT behind a flag**, because gating it off produces a worse failure than
leaving it present:
- `opd-boot.js`, the bedside mount. Unconfigured it paints an explicitly disabled "not connected to
  a patient record" surface rather than a plausible-looking drug round.

## Clinical Reasoning: all ON since 2026-09-27 except `smd_prior_v1` (a per-device switch the doctor sets in the workspace), added 2026-09-26/27

Not in a registry: read inline like `smd_reason_v2` / `smd_rank_v2` (`reasoning.js` `gateV2()`,
`clinical-nlp.js` `nlpV2()`, `reasoning.js` `rankV3()` / `kbV2()` / `calibOn()` / `priorOn()` / `dxAskOn()` / `simpleOn()`; `?gatev2=1|0` / `?nlpv2=1|0` / `?rankv3=1|0` / `?kbv2=1|0` / `?calib=1|0` / `?prior=1|0` / `?dxask=1|0` / `?dxsimple=1|0` -> localStorage -> OFF). Not in the
2026-08-26 generated count above. CI (`.github/workflows/dx-accuracy.yml`) checks each flag's floors.

| Flag | State | What turning it on does |
|---|---|---|
| `smd_nlp_v2` | **ON** (since 2026-09-27, owner: "turn all on"; localStorage `"0"` or `?nlpv2=0` turns it off) | Text extraction v2 (`clinical-nlp.js`, every caller): fixes vitals being negated by any "no" in the note, "3-day history of fever" read as past history, substring synonyms, BP/age parsing; adds numeric labs, durations, SOFA-2 organ dysfunction. Unseen held-out top-1 33% -> 55%. Round 2 (2026-09-27): word-start phrase matching, list and postfix negation. Owner decision; pending clinician review of the thresholds. |
| `smd_rank_v3` | **ON** (since 2026-09-27, owner; localStorage `"0"` or `?rankv3=0` = classic order) | Differential ORDER only (scores, gate and confidences unchanged): parsimony re-rank, disqualifiers for attractor diagnoses (non-severe CAP with shock, gastroenteritis with dysentery/DKA...), anchors for rare ones (HLH needs a cytopenia/organomegaly), pertinent negatives; OPD Ask MaiK orders from the engine rank. Tapped top-1 72 -> 74%, OPD 335 -> 358. Owner decision; rules pending clinician review. |
| `smd_kb_v2` | **ON** (since 2026-09-27, owner: "turn all on"; localStorage `"0"` or `?kbv2=0` turns it off) | Knowledge-base additions: plain "Fever" satisfies the infection rules written against `feverGU` ("fever with urinary symptoms"); new findings gallstones, dilated CBD, ALT/AST > 1000, cholestatic LFTs, ascitic PMN >= 250 and rules separating cholangitis from viral hepatitis; SBP on ascitic neutrophils. Tapped abx-indicated 156 -> 161. Rules ai_drafted, pending clinician review. |
| `smd_calib` | **ON** (since 2026-09-27, owner: "turn all on"; localStorage `"0"` or `?calib=0` turns it off) | "Not enough information yet" gate class when findings are non-diagnostic (fewer than 3 clinical findings, nothing specific, no red flag): no infection or antibiotic call, next-best findings listed; OPD Ask MaiK gives no provisional dx or treatment. Red flags always get the normal answer. |
| `smd_prior_v1` | OFF by default; **the doctor's choice**: the "Put common diagnoses first" switch under "All possibilities" in the plain view stores localStorage `smd_prior_v1` "1"/"0" on that device (owner, 2026-09-27) | Prevalence prior, ORDER only (+/-8 rank): ai_drafted ordinal tiers, time-critical diagnoses never pushed down; `localStorage smd_prior_counts` (a hospital's aggregate diagnosis counts, no patient rows) overrides. Cannot be validated on the balanced gold set; needs real case-mix data. |
| `smd_dx_ask` | **ON** (since 2026-09-27, owner: "turn all on"; localStorage `"0"` or `?dxask=0` turns it off) | "Select this diagnosis" on a differential card turns into "Rule out the closest alternatives" INSIDE that card (same workspace screen, intake question-card styling): one question at a time from the unentered findings that separate it from its closest rivals (simulated through the engine), Yes / No / Unknown with which way a yes points, Undo, live verdict, Continue / Switch / Not now. Yes adds the finding, No is a pertinent negative. No new clinical rules; best with `smd_kb_v2` (viral hepatitis vs cholangitis needs its findings). The policy card's "Open full stewardship page" is unchanged. |
| `smd_dx_simple` | **ON** (owner approved 2026-09-27; `?dxsimple=0` or localStorage `smd_dx_simple=0` = classic view; recovery point commit 9712fdc87) | Plain view of the Dx workspace, presentation only (engine, scores, gate unchanged): "What it could be" with a Most likely card first; ONE list best fit first, numbered once, Infective / Non-infective tags, Strong / Possible / Weak fit, less likely folded (best non-infective always shown); plain card headings, tappable "Ask or check next"; guideline box folded; "What changed" as a sentence; intake "See what it could be" button, guideline picker below the findings. Owner asked for it and approved it as the default 2026-09-27. |
| `smd_gate_v2` | **ON** (owner decision 2026-09-27; `?gatev2=0` or localStorage `smd_gate_v2=0` = classic gate, still measured in CI as the `smd_gate_v2=0` floors) | The infection gate reads the app's own "Need antibiotics?" data for the lead infection (viral -> no antibiotics; conditional -> criteria; malaria -> specific therapy), keeps antibiotics with a named reason when a modifier or competing bacterial infection is present, and adds SBP / cirrhosis-GI-bleed rules. Rules are ai_drafted; the owner turned it on 2026-09-27 ahead of a separate clinician review. See [[Clinical Reasoning]] and `kb/validation/AUDIT-2026-09-26.md`. |

## Medical Core — master ON (BETA) since 2026-09-26, model half OFF

Registry: `medcore-flags.js` (repo root), read as query param → localStorage → default. Not in the
2026-08-26 generated count above, which predates them. Plan: [[Medical Core]].

Added 2026-09-19 as step 1 of the Medical Core plan (tag `medcore-pre-integration`), deliberately
BEFORE the code they gate, so that no commit had to add a switch and a clinical path in the same
change. Both defaulted OFF while there was nothing to enable. On **2026-09-26 the owner turned the
master flag ON by default, labelled BETA** — see [[Decisions#2026-09-26 · Medical Core ships its
DETERMINISTIC half ON by default as BETA; the model half stays off]].

**The two halves are now in different states, and that split is the safety property.**

| Flag | State | Why | Scope |
|---|---|---|---|
| `smd_medcore` | **ON (BETA)** | The deterministic layer is built, tested and reversible: `medcore/` (units, patient state, missing information, what changed, features, outcomes), `medcore-boot.js`, panel in `icu.js`. It computes nothing a clinician could not compute from the same chart; it only does it faster and says out loud what it could not check. | Patient state, "what changed", "missing information", unit and freshness checks. **No model, no probability.** The panel is labelled BETA, states "no prediction, no alert", states "Not a complete list", and reports its clinical packs as `unapproved`. |
| `smd_medcore_shadow` | OFF | Nothing to shadow. Every candidate model was REFUSED by `medcore-models.js` — the synthetic ones for provenance, and every one trained on real public ICU data by the admission gates, most importantly `beatsFrequencyProbe` (a measurement-frequency-only probe matched or beat the model). That is hazard HAZ-ML-01 showing up in real data, and it is the reason there is no model to ship. | Running decisions alongside the deterministic path for comparison only. Output reaches NOBODY: no panel, no prompt, no notification, no clinician-visible log, no event back onto the bus, as `wardsynq-mlops.js` requires. Its ring buffer keeps statuses, reasons and a probability DECILE — never a clinical value, never an identifier. |

**The ON-in-a-release rule, and how the deterministic half clears it.** The rule written here on
2026-09-19 was: neither flag moves to ON in a release build until `scripts/wardsynq-assurance.mjs`
reports HAZ-ML-01..04 verified AND a named clinician has approved `outcomes.json`. Assurance now
carries all four hazard rows and passes. The clinician approval does **not** exist, so the rule is
met by scope rather than by sign-off: what shipped ON carries no model, and the packs it does read
declare themselves `unapproved` in the UI where a clinician can see it. The rule stands unchanged
for `smd_medcore_shadow` and for any artifact admission — **a model still requires the named
clinical sign-off, and no flag in this file can substitute for it.**

**Open item, tracked not closed:** `medcore/data/change-bands.json` (~26 numbers deciding what counts
as a change worth showing) has not been read by a clinician. Default ON puts those thresholds in
front of every user. The panel's "Not a complete list" footer is the mitigation, not the fix.

On the NATIVE app there is no address bar, so the query param is unreachable — set the flag with
`SMD_MEDCORE_FLAGS.set('smd_medcore', false)` in the WebView console, then reload, to turn it off.
A reinstall clears `localStorage`, so an override does NOT survive one: after a reinstall the
default (ON) is what you get.

## Cloud dictation fallback credit (server env), ON since 2026-09-26
| Switch | Def | Why |
|---|---|---|
| `STT_FALLBACK_CREDITS_ON` | **ON** (`"0"` = off) | Owner: the cloud speech-to-text fallback (`/api/ai/transcribe`, used only when the phone cannot transcribe) spends **dictation credits**, never shown in rupees (1 credit = 10 paise of our cost): Free 100 a month (mobile-verified only), Pro accounts 500, Clinician / Clinician Pro / Ultimate 1,000, then bought packs `dict.300` (Rs 199) / `dict.1000` (Rs 699). `functions/_stt_fallback.js` + the `dict` meter in `functions/_quota.js`. Sizes: `DICT_CREDITS_FREE/PRO/CLINICIAN`. Settable in env or KV `billing:cfg.flags`. |
| `PACKS_V2_FROM` | 2026-12-26 IST | From this date the MaiK Token packs hold 10k / 40k / 100k MT at the same Rs 49 / 199 / 499 (was 50k / 250k / 750k, the Power pack lost money on iOS). Introductory sizes until then. `tokenPacks()` in `functions/api/billing/[[path]].js`. |
| `smd_pglog_easy` | ON (`"0"` = old UI) | eLogbook easy mode (2026-09-26): sign-in for signed-out users, join request by college code, log before linking, guide name chip, Today/Yesterday, Log again, batch "Verify selected" then Authenticate, jargon behind "Why is this required?". Server twins: `PGLOG_SUPERVISOR_FALLBACK`, `PGLOG_INVITES`, `PGLOG_JOIN_REQUESTS` (env, default ON). |
| `smd_role_gates` (localStorage) | ON (`"0"` = off) | Role box: Home tools locked by the user's role (`role-features.js`). Presentation only; real gates stay server-side. |

## StewardMD Edge sprint (added 2026-10-01, localStorage only)

| Flag | Default | What |
|---|---|---|
| `smd_scribe_reported_gate` | **ON** ("0" = off) | `voice-ambient.js`: a patient-reported or past reading ("my BP was 150/90 at home") never fills objective vitals. Safety fix. |
| `smd_edge` | **OFF** ("1" = on) | StewardMD Edge typed router in MaiK (`edge-runtime.js`, `edge-router.js`): calculator, module, KB topic, drug, ICD. Also turns on calculator prefill. No engine ships yet; without one, exact calculator names and ICD requests are answered by rules and everything else passes to the normal path. See [[StewardMD Edge]]. |
| `smd_speech_ondevice` | **ON** ("0" = off; owner, 2026-10-01) | Fast dictation (iOS SFSpeechRecognizer / Android SpeechRecognizer, `native-bridge.js` + `voice.js` + the vendored speech plugin) asks for the ON-DEVICE recognizer: `noCloud` callers (ambient Scribe, OPD field dictation, kits, MaiK Ask) require it and never fall back to a cloud engine (error `stt-unavailable-ondevice`, Web Speech skipped); other callers prefer it. The label says "On-device" only when the plugin confirms it, else "Device speech (cloud)". "0": the old behaviour, whose "On-device" label can be untrue (the OS may use Apple/Google servers). Cost of ON: on a phone or language with no on-device model, noCloud dictation shows an error instead of transcribing (use Clinical dictation). Needs a native rebuild. Tests: `test/speech-ondevice.test.mjs`. |
| `smd_calc_prefill` | **OFF** ("1" = on) | MaiK calculator card, Universal Search and MaiKBrain open calculators prefilled from the typed words (`clinical-params.js`, `calc-prefill.js`), with sources, the calculator's own result and "not stated" items. Owner approval needed to default it on. Tests: `test/clinical-params.test.mjs`, `test/calc-prefill.test.mjs`, `test/maik-brain-prefill.test.mjs`, `test/run-maik-calc-prefill-ui.mjs`. |

## Everything, by module

### CliniX  <sub>5 ON · 2 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_clinix` | **ON** | CliniX clinical-learning module master flag. ON by default: the app ships only to the |
| `smd_clinix_draft` | **ON** | Render content that is not clinician-approved. ON by default because ALL CliniX content |
| `smd_clinix_haptics` | **ON** | Haptic feedback on lesson turns and answer checks (iOS native only). |
| `smd_clinix_tutor` | **ON** | MaiK tutor turns inside a lesson (Phase 2). Off = deterministic content only. |
| `smd_clinix_viva_voice` | **ON** | Spoken viva: MaiK speaks the question aloud (native TTS) and the student answers by |
| `smd_clinix_uncleared_media` | OFF | **NEVER, LEGAL.** The repo's own text: 'Authoring escape hatch: render media whose licence is not cleared. NEVER ship on.' |
| `smd_clinix_viva_tier` | `"mbbs"` | Viva difficulty tier (mbbs | pg). |

### RxChoice  <sub>3 ON · 2 OFF</sub>  <small>(added 2026-09-11; counts above predate it)</small>

| Flag | Def | Why |
|---|---|---|
| `smd_rxchoice` | **ON** | Master flag for the opt-in "Same Prescription. Smarter Price." panel. OFF restores the pre-RxChoice prescription pad exactly (no button, no PDF section). PUBLIC-RELEASE-GATE: def:TRUE for dev/testing. |
| `smd_rxchoice_price` | **ON** | Show course-level cost on the cards. OFF = products only, no rupee figures. MRP is the Drug Database list price, never a live pharmacy quote. |
| `smd_rxchoice_pdf` | **ON** | Append the RxChoice section (four options + final selected product) under the unchanged conventional prescription. |
| `smd_rxchoice_ai_normalization` | OFF | **Keep OFF unless there is a reason.** Even on, AI may only normalize free text BEFORE the deterministic lookup - eligibility, matching, pricing and ranking stay deterministic regardless. The deterministic composition/brand index already resolves every line the pad can produce. |
| `smd_rxchoice_patient_selection` | OFF | Phase 2. A patient must never introduce a product the doctor did not approve; MVP is doctor approval only. |

### FollowCare  <sub>6 ON · 2 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_followcare` | **ON** | FollowCare AI master flag |
| `smd_followcare_actions` | **ON** | Doctor Action Center (doctor↔patient messaging) |
| `smd_followcare_adaptive` | **ON** | Adaptive AI conversation (Phase 2). PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on' 2026-08-16) |
| `smd_followcare_ai_summary` | **ON** | AI doctor summary (Phase 2). PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on' 2026-08-16) |
| `smd_followcare_portal` | **ON** | Patient web portal |
| `smd_followcare_ui2` | **ON** | FollowCare premium UI redesign (v2) |
| `smd_followcare_sms` | OFF | **BLOCKED ON CONFIG.** Needs an SMS provider configured. On without it means failed or misdirected patient messages. |
| `smd_followcare_voice` | OFF | **BLOCKED ON CONFIG.** Needs per-hospital enable plus the voice service. |

### FundX  <sub>8 ON · 14 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_fundx` | **ON** | FundX master flag (home tile + module) |
| `smd_fundx_ar_guidance` | **ON** | AR overlays (arrows / ring / chips); off = camera + text coach only |
| `smd_fundx_autocapture` | **ON** | Auto-capture when diagnostic quality is held (off = manual shutter only) |
| `smd_fundx_clinical` | **ON** | Clinical advisory engine (post-acquisition). PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on' 2026-08-16) |
| `smd_fundx_corridor` | **ON** | Optical Corridor HUD (SVG spatial-AR acquisition overlay). Off = the legacy flat ring. PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on… |
| `smd_fundx_flash` | **ON** | Auto torch during capture |
| `smd_fundx_require_alignment` | **ON** | Phase 4 fusion: require native ARKit spatial alignment (on the optical axis) before auto-capture. Only tightens FSM capture timing; no-op unless spati… |
| `smd_fundx_upload` | **ON** | Workflow 2: analyze an existing/uploaded fundus image (same downstream as live capture) |
| `smd_fundx_a11y_contrast` | OFF | **OPT-IN.** Accessibility: high-contrast UI |
| `smd_fundx_a11y_cvd` | OFF | **OPT-IN.** Accessibility: color-blind-safe cues (tone icons, not colour alone) |
| `smd_fundx_a11y_large` | OFF | **OPT-IN.** Accessibility: large text |
| `smd_fundx_capture_threshold` | `60` | Manual capture-best-frame readiness % |
| `smd_fundx_cloud` | `null` | Cloud AI consent (null = ask once) |
| `smd_fundx_depth` | OFF | **INCOMPLETE.** Native ARCore/ARKit depth fusion. |
| `smd_fundx_dev` | OFF | **DEV TOOL.** Developer overlay + telemetry HUD. |
| `smd_fundx_gpu_preview` | OFF | **INCOMPLETE.** Full-res GPU camera preview. |
| `smd_fundx_lens_confirm` | OFF | **OPT-IN.** Optional operator lens-confirm fallback. |
| `smd_fundx_mode` | `"standard"` | Guidance verbosity mode |
| `smd_fundx_quality_warn` | `50` | Below-recommended quality warn % |
| `smd_fundx_sensors` | OFF | **INCOMPLETE.** IMU sensor fusion. |
| `smd_fundx_spatial_ar` | OFF | **INCOMPLETE.** True 3D AR corridor, iOS + ARKit only. |
| `smd_fundx_telemetry` | OFF | **PRIVACY DEFAULT.** Acquisition telemetry. No PHI, but off unless wanted. |

### Government Health Schemes  <sub>1 ON · 0 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_govt_schemes` | **ON** | Government Health Schemes (Scheme Search) master flag. DEFAULT ON since 2026-09-04 (owner approved going live, per `govschemes-flags.js`; this row said OFF until 2026-09-25). Force off per device with `?gs=0`. |

### Knowledge Library Protocols  <sub>1 ON · 0 OFF</sub>  <small>(added 2026-09-25)</small>

| Flag | Def | Why |
|---|---|---|
| `smd_kb_protocols` | **ON** | The Protocols tab in the Knowledge Library + the Protocols category in Universal Search. Additive: off removes the tab, nothing else changes. Content is `ai_drafted` pending clinical review and every screen says so. Force off per device with `?kbproto=0`. See [[Clinical Protocols]]. |
| `smd_protocol_assign` | **ON** | Assign a clinical protocol to the open patient: tick its instructions and they are appended to the case sheet (Management plan, lifestyle lines to Diet & lifestyle advice) as editable text, with a timeline note. Write-safe: the doctor ticks every line and the normal Save is what keeps it; nothing is prescribed or ordered. Off leaves protocols read-only reference. Force off per device with `?protoassign=0`. See [[Clinical Protocols]]. |
| `smd_abg_v2` | **ON** | [[Antibiogram]] screen v2: Resistance (validated sources, specimen and setting strata, pooled India and regions, WISCA), Sources (census) and My hospital (device-local import). Off (`?abg2=0` or `smd_abg_v2 = "0"`) restores the previous resistance view, which reads the same validated data; the console and reasoning use the new data either way. Registry: `antibiogram-flags.js`. |
| `smd_abg_pro` | **ON** | [[Antibiogram]] redesign (2026-09-27): quiet theme on the app tokens, three tabs (Spectrum, Resistance, My hospital) with Sources beside the exports, plain drug names. Off (`?abgpro=0` or `smd_abg_pro = "0"`) restores the previous look and four tabs; data and checks are the same. Registry: `antibiogram-flags.js`. Pre-redesign main: `3983aeac6`. |

### Specialty Kits  <sub>1 ON · 0 OFF</sub>  <small>(added 2026-09-25)</small>

| Flag | Def | Why |
|---|---|---|
| `smd_specialty_kits` | **ON** | The OPD EMR Specialty tab, the Home "Specialty Kits" tile and its sheet. Additive and write-safe: a kit only appends text to the assessment the doctor then saves, and is disabled until the assessment has loaded. Content `ai_drafted` pending clinical review, shown on every kit. Force off per device with `?kits=0`. See [[Specialty Kits]]. |
| `smd_kits_compact` | **ON** | Compact kit screen (2026-11-12): one-row header (title, star for my specialty, Documents), one-line save note instead of the amber box, sticky tool title carrying the live result (`SUMS` in `specialty-kits.js`, tap to jump to the full result), kit bar flush with the bottom edge, chip-row edge fade, labelled empty burns selects, legal line 11px. Layout only, no clinical or write change. `?kitsui=0` or localStorage `smd_kits_compact=0` restores the earlier layout. Recovery tag `kits-ui-pre-compact`. See [[Specialty Kits]]. |
| `smd_clinical_docs` | **ON** | The Home "Documents" tile and the kit Documents button ([[Clinical Documents]]). Additive; nothing is stored. Force off with `?docs=0`. |
| `smd_review_desk` | **ON** | The Review Desk ([[Review Desk]]). Its Home tile is defOn false (reviewers add it). Local only. Force off with `?review=0`. |
| `smd_kits_share` | **ON** | [[Colleagues]]: referrals, handovers, case rooms, hospital kit versions, kit history, review sync, and the Home "Colleagues" tile. Server route also defaults on (env `KITS_SHARE_ON=0` is its kill switch). Off per device with `smd_kits_share = "0"` or `?share=0`. |

### Dose Calculator  <sub>1 ON · 0 OFF</sub>  <small>(added 2026-09-28)</small>

| Flag | Def | Why |
|---|---|---|
| `smd_dose_calc` | **ON** | [[Dose Calculator]]. Owner 2026-09-28: monograph doses are verified, so the calculator ships on. Off per device with `smd_dose_calc = "0"` or `?dosecalc=0`. |
| `smd_prep` | **ON** | [[PrepNucleus]] exam prep. Owner 2026-10-06: "Merge deploy on for all as app still not published for public." Off per device: `?prep=0` or `smd_prep = "0"`. |
| `smd_prep_arena` | **ON** | PrepNucleus Arena (battles, daily/weekly events, boards, social). Same owner decision. Off: `?arena=0` or `smd_prep_arena = "0"`. |
| `smd_prep_pro_enforce` | **ON** | PrepNucleus free-tier limits and paywall. Owner 2026-12-04: "Turn ON now" (before a real payment test; risk noted in [[decisions/Decisions]]). Kill switch per device: `smd_prep_pro_enforce = "0"`. |
| `smd_prep_sound` | OFF | PrepNucleus Sound (focus ambience + provider handoff). Requires `smd_prep`. Opt-in per device: `smd_prep_sound = "1"` or `?sound=1`; off leaves PrepNucleus unchanged. `smd_prep_sound_spotify` (mini-player) is reserved for job rs-spotify. See [[PrepNucleus-Sound]]. |
| `smd_prep_focus` | OFF | PrepNucleus Focus (timer, Pomodoro, stopwatch, app blocking via native `SmdFocus`). Requires `smd_prep`. Opt-in: `smd_prep_focus = "1"` or `?focus=1`; off keeps the Play Focus room. See [[plans/PrepNucleus-Focus]]. |
| `smd_onboard_story` | OFF | Onboarding particle story (`onboard-story.js`): clinician track after the welcome role picker, prep track on the first PrepNucleus open. Once per device per track (`smd_story_seen_<track>`). Opt-in: `smd_onboard_story = "1"` or `?story=1` (also replays). Off: welcome and PrepNucleus onboarding as before. Figures: NEET-PG 2025 2,30,114 appeared (NBEMS), 52,244 PG seats (NMC, Nov 2025); refresh each exam year in `STATS`. |
| `smd_prep_medigram` | OFF | PrepReels (MediGram) short study feed. Requires `smd_prep`. Opt-in: `smd_prep_medigram = "1"` or `?medigram=1`; off leaves PrepNucleus unchanged and no PrepReels file loads. Sub-flags: `smd_prep_medigram_study` (default ON with parent), `smd_prep_medigram_discovery` OFF, `smd_prep_medigram_break` OFF, `smd_prep_medigram_youtube` ON (cleared CliniX videos via the https shim; `"0"` turns videos off). See [[PrepNucleus-MediGram]]. |
| `smd_study` | **ON** | [[Study Studio]] (PDFs, notebooks, scans, pen) as the NoteBook tab in PrepNucleus (was "Study" until 2026-11-27). Requires `smd_prep`. Owner 2026-11-15: on for all while the app is not public. Off per device: `smd_study = "0"` or `?study=0`. |
| `smd_neo` | **ON** (Beta) | [[Neonatal]]. Owner 2026-10-01: "Make it default on for everyone under beta label" (was OFF 2026-09-30). Content ai_drafted with Draft badges; licences not cleared (see the Decisions entry). Off per device: Experimental toggle, `?neo=0` or `smd_neo = "0"`. Per-tool `smd_neo_<dose\|prep\|inf\|fluids\|growth\|bili\|scores\|ref\|proc\|tdm>` default ON under the master; `"0"` pulls one tool. |

### Insulin  <sub>3 ON · 0 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_insulin` | **ON** | Insulin module master flag (home tile + module). DEFAULT ON (owner enabled). Hide with ?insulin=0. |
| `smd_insulin_dka` | **ON** | Clinician DKA insulin workflow. Access-gated. PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on' 2026-08-16). Hide with ?insulin_dka=0. |
| `smd_insulin_peds` | **ON** | Pediatric insulin workflow. Access-gated. PUBLIC-RELEASE-GATE: dev/testing default ON (owner 'flip all on' 2026-08-16). Hide with ?insulin_peds=0. |

### KardiQ X  <sub>11 ON · 5 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_kardiox` | **ON** | KardiQ X AI master flag (home card + module). OWNER DECISION 2026-08-26: def:true, so the module is live for every user of this build rather than only… |
| `smd_kardiox_acs` | **ON** | Optional ACS clinical-context panel on the result: add chest-pain / labs (troponin) / history -> validated HEART & TIMI scores + NSTEMI/STEMI decision… |
| `smd_kardiox_backend` | **ON** | Use the live KardioX pipeline backend (RemoteAnalyzer via /api/kardiox) instead of the on-device mock. Health-gated: falls back to mock if the pipelin… |
| `smd_kardiox_confidence` | **ON** | Always show the AI confidence % (Settings · Intelligence). |
| `smd_kardiox_feedback` | **ON** | Data flywheel: a consent-gated Confirm/Correct card on the result that stores clinician-labelled ECGs (label always; image only with consent) to build… |
| `smd_kardiox_haptics` | **ON** | Haptic feedback for taps / report-ready / urgent / quiz. |
| `smd_kardiox_image` | **ON** | Use the END-TO-END IMAGE model (Yale-style: reads the ECG photo directly, no digitiser) via the kardiox-image Cloud Run service. DEFAULT ON — the PoC… |
| `smd_kardiox_modellab` | **ON** | Model Lab (beta) kill switch. Allowed users (server-side admin allow-list) see the candidate 19-class model ALONGSIDE production (variant=compare) as… |
| `smd_kardiox_ondevice` | **ON** | Prefer FULLY ON-DEVICE analysis (offline, no PHI upload): image → on-device digitiser → ensemble, when the model pack is downloaded. PUBLIC-RELEASE-GA… |
| `smd_kardiox_ondevice_image` | **ON** | ON-DEVICE image model (ONNX Runtime Web): run the 19-class + MI-any models ENTIRELY on the phone — the ECG photo NEVER leaves the device (DPDP, no PHI… |
| `smd_kardiox_pdf` | **ON** | Digital ECG-PDF import (highest-trust path): import a vector/device ECG PDF (Apple Watch / KardiaMobile / 12-lead EMR export) -> exact signal to ECGFo… |
| `smd_kardiox_cloud` | `null` | Cloud ECG-analysis consent (null = ask once). Off = mock/offline only. |
| `smd_kardiox_demo` | OFF | **NEVER, SAFETY.** Makes Analyze return a CANNED FABRICATED result instead of real inference. Off is what guarantees a real answer or an honest 'unavailable'. |
| `smd_kardiox_dev` | OFF | **DEV TOOL.** Pipeline/timing overlay. |
| `smd_kardiox_learned` | OFF | **INCOMPLETE.** Segmentation-validation stage only; full signal reconstruction is the next increment. |
| `smd_kardiox_parity` | OFF | **DEV TOOL.** Runs a second analysis per image to measure on-device vs cloud agreement. Doubles work, dev diagnostic. |

### OPD Queue / Onco  <sub>22 ON · 0 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_onco_ctcae` | **ON** | CTCAE grading engine (P2): versioned reader over kb/onco/ctcae/catalog.json. Curated NCI CTCAE v5.0 adverse-event grades, each R1-flagged; v4.03 + un-… |
| `smd_onco_drugview` | **ON** | Onco drug + interaction view (P1): oncology-filtered list over MEDDRUGS + interaction checker, tall-man applied. Read-only, reuses the existing drug D… |
| `smd_onco_evidence_overlay` | **ON** | ONCQIS Phase C evidence overlay (onco-evidence.js): 3-layer evidence panel (core/guideline/institutional), UPDATE AVAILABLE guideline overlay, and per… |
| `smd_onco_favorites` | **ON** | Onco Home Favorites + Recent (P2): localStorage-backed star/recent list across Onco Home. Pure UX, no clinical content, private-mode safe. |
| `smd_onco_home` | **ON** | Onco Home reference workbench (P0): global search + tool grid over MEDCALC/KB/drugs. Read-only, no writes. |
| `smd_onco_iotox` | **ON** | IO toxicity (irAE) reference (P2): grade-based management PRINCIPLES by organ, grounded in ASCO/NCCN/SITC (cited by name). No doses/thresholds (fail-c… |
| `smd_onco_kb_admin` | **ON** | ONCQIS Phase J-a Knowledge Center INGESTION (admin/oncology): guideline upload + AI evidence extraction + batch Update Impact Report over ACTIVE Stand… |
| `smd_onco_navigator` | **ON** | ONCOTREE clinical navigator (oncotree.js): a deterministic disease pathway (phenotype -> applicable EXISTING Standard Protocols by reference). Decisio… |
| `smd_onco_protocols` | **ON** | Oncology treatment-plan engine (Protocol/Plan/Cycle/Administration). PUBLIC-RELEASE-GATE: def:TRUE for dev/testing (owner-approved 2026-08-21). Writes… |
| `smd_onco_protolib` | **ON** | EXPERIMENTAL grounded Standard Protocol library (v2 regimens in kb/protocols/ as lifecycleState:draft + experimental:true). When ON the onco workbench… |
| `smd_onco_protoref` | **ON** | Protocol reference library (P1): read-only browse of kb/protocols/index.json with lifecycle badges. Not for ordering/administration. |
| `smd_onco_recist` | **ON** | RECIST 1.1 response calculator (P2): real target-lesion sum -> percent change -> CR/PR/SD/PD with nadir + new-lesion handling. Reference calculation o… |
| `smd_onco_recommend` | **ON** | ONCQIS Phase B protocol recommendation engine (onco-recommend.js): suggests APPLICABLE ACTIVE Standard Protocols for a clinical phenotype and why. Dec… |
| `smd_onco_staging` | **ON** | AJCC/TNM staging engine (P1): versioned schema + version toggle. Seeded sites carry only a flagged generic TNM scaffold (R1-pending); other sites show… |
| `smd_onco_tallman` | **ON** | Tall-man lettering (P1) for oncology drug names in the Onco drug view (ISMP List of Confused Drug Names). Display-only. |
| `smd_opd_billing` | **ON** | Clinic operations BILLING station (lean MVP): patient registry + first-class orders + tariff + invoice + mark-paid (cashier role). UI at /clinic-billi… |
| `smd_opd_branding` | **ON** | Pro white-label clinic branding: upload a clinic logo (owner/admin + Pro) shown on the patient page, wall board + FollowCare with 'powered by StewardM… |
| `smd_opd_emr` | **ON** | Read-only OPD patient profile + reports (P1). PUBLIC-RELEASE-GATE: def:TRUE for dev/testing (owner-approved 2026-08-21). Read-only, so no write risk. |
| `smd_opd_emr_write` | **ON** | OPD write-back submit buttons (assessment + investigation orders live w/ QUEUE_EMR_WRITE; prescribe server-blocked). PUBLIC-RELEASE-GATE: def:TRUE for… |
| `smd_opd_queue` | **ON** | Smart OPD Queue master flag. PUBLIC-RELEASE-GATE: def:TRUE for dev/testing (owner-approved 2026-08-21); re-close or owner-gate before public release. |
| `smd_opd_queue_import` | **ON** | GHIS/EMR roster auto-import. PUBLIC-RELEASE-GATE: def:TRUE for dev/testing (owner-approved 2026-08-21). Only imports when the session carries a GHIS t… |
| `smd_opd_queue_patient` | **ON** | Patient live tracking page. PUBLIC-RELEASE-GATE: def:TRUE for dev/testing (owner-approved 2026-08-21). |

### SURGX  <sub>6 ON · 3 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_surgx` | **ON** | SURGX (Surgical Intelligence) master flag. ON for testers; the app ships only to the |
| `smd_surgx_dest_drive` | **ON** | Offer 'Google Drive' as a save destination for a finalised note. Native only (the |
| `smd_surgx_dest_emr` | **ON** | Offer 'Hospital EMR (GHIS)' as a save destination. Writes over the SAME verified |
| `smd_surgx_draft` | **ON** | Render content that is not clinician-approved. ON by default because the authored |
| `smd_surgx_haptics` | **ON** | Haptic feedback on protocol band reveal and note field confirmation (native only). |
| `smd_surgx_notes` | **ON** | Surgical Notes section. Additionally gated at runtime to clinician roles |
| `smd_surgx_mentor` | OFF | **OPT-IN.** Senior Surgeon Mode: MaiK challenge turns inside a case (Phase 2). Off = the case |
| `smd_surgx_notes_verify` | OFF | **OPT-IN.** Require a VERIFIED medical registration to author Surgical Notes. OFF by owner |
| `smd_surgx_uncleared_media` | OFF | **NEVER, LEGAL.** Same sentence, same rule: unlicensed images would render to users. |

### SknX  <sub>6 ON · 1 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_sknx` | **ON** | — |
| `smd_sknx_cloud` | **ON** | — |
| `smd_sknx_haptics` | **ON** | — |
| `smd_sknx_ondevice` | **ON** | — |
| `smd_sknx_realvision` | **ON** | — |
| `smd_sknx_rx` | **ON** | — |
| `smd_sknx_secure_egress` | OFF | **BLOCKED ON SERVER.** Same posture as ThoreX: needs the server-side proxy first. |

### StewardMD ID  <sub>3 ON · 0 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_steward_id` | **ON** | Verified-email / Apple-proxy anchor capture UI. ON by owner decision 2026-08-26. The ID itself was already minted on sign-in regardless (smd_steward_i… |
| `smd_steward_id_mint` | **ON** | Mint the universal StewardMD ID on sign-in. DEFAULT ON. |
| `smd_phone_verify` | **ON** | Ask every signed-in account to verify its mobile number (WhatsApp code, SMS backup) after the profile form; `phone-verify.js`, 2026-09-19. Set `"0"` to stop asking on this device. Server twin: `PHONE_VERIFY_ON`. |
| `smd_profile_hub` | **RETIRED (hardcoded ON)** | Owner 2026-09-27: "hardcode this change". One Profile page, always; the drawer's first row is **Profile** (was Account & Verification, `verify.js injectMenu`); Settings has one Profile row. Setting the key does nothing now. Details load from a saved copy, the Firebase SDK and `POST /api/auth/my-profile` in parallel, so a hung SDK read in the iOS WebView no longer shows "Offline". Tests: `test/run-profile-hub-ui.mjs`, `test/run-profile-page-ui.mjs`, `test/auth-my-profile.test.mjs`. |

### ThoreX  <sub>5 ON · 4 OFF</sub>

| Flag | Def | Why |
|---|---|---|
| `smd_thorex` | **ON** | ThoreX AI master flag (home card + module). OWNER DECISION 2026-08-26: def:true, so the module is live for every user of this build rather than only o… |
| `smd_thorex_backend` | **ON** | Use the live ThoreX pipeline backend (RemoteAnalyzer via /api/thorex) instead of the on-device path. HEALTH-GATED: /v1/health is probed first and it f… |
| `smd_thorex_confidence` | **ON** | Always show the AI confidence % (Settings · Intelligence). |
| `smd_thorex_haptics` | **ON** | Haptic feedback for taps / result-ready / urgent. |
| `smd_thorex_ondevice` | **ON** | Prefer FULLY ON-DEVICE inference (onnxruntime-web via thorex-ort.js) — no upload, runs in the WebView. Runs BOTH engines: Clinical Engine 1 (torchxray… |
| `smd_thorex_cloud` | `null` | Cloud analysis consent (null = ask once). Off = offline only. |
| `smd_thorex_demo` | OFF | **NEVER, SAFETY.** Same: a canned fabricated chest X-ray result instead of real inference. |
| `smd_thorex_dev` | OFF | **DEV TOOL.** Pipeline/timing overlay. |
| `smd_thorex_secure_egress` | OFF | **BLOCKED ON SERVER.** The proxy fails CLOSED with 503 until THOREX_ANALYZE_URL is provisioned. Turning it on breaks analysis. |

### Verification & account lifecycle (SERVER env / KV, not client flags)  <sub>5 ON · 1 OFF</sub>

Set in Cloudflare (env or the billing-cfg KV, which wins). These are not `localStorage` flags.

| Flag | Def | Why |
|---|---|---|
| `VERIFY_REQUIRED_FOR_PRO` | **ON** | Pro requires a verified NMC/SMC registration (`_entitlement.js` `isPro`). Set `0` to restore the pre-2026-08-27 launch-promo free-for-all with no deploy; `test/entitlement-trial.test.mjs` pins that path. |
| `TRIAL_NEEDS_VERIFY` | **ON** (`"0"` = off) | Owner 2026-09-27: the 7-day free Pro week goes ONLY to a verified profile, meaning a verified mobile number (`phoneVerified`) OR a verified NMC/SMC registration (`verified` / `traineeVerified`). One week, from whichever came first (`phoneVerifiedAt` vs `verifiedAt`). `provUntil` alone (the "Not now" skip trial, or a certificate still pending review) no longer unlocks Pro. A phone-only account is `phoneVerified`, never `verified`, so prescribing is unchanged. `_entitlement.js` `trialNeedsVerify` / `weekStart`; `test/verify-gate.test.mjs`. `"0"` restores provisional Pro. |
| `smd_first_resources` | **ON** (`"0"` = off) | Bug SMD-DVVJVN (owner 2026-09-27, "like a game, ask then auto-download"): on the native app, once Home is on screen, `first-resources.js` asks ONCE to download the voice model (`SMD_VOICE.pickModel`) and the MaiK pack `recommend()` rates "ok" for this phone; Download now queues both as background downloads. Answer kept in `smd_first_resources_asked`; never changes which engine answers (the pack serves the offline stand-in). `test/run-first-resources-ui.mjs`. |
| `TRIAL_ONCE_ON` | **OFF** | Free Pro week once per DOCTOR (`_trial_ledger.js`): a reg no / verified phone / native device id that already had a week on another account gets none (verified, `trialDenied`). KV flag from /admin Billing: `1` enforce, `shadow` record + log only, else off. Needs secret `TRIAL_PEPPER`; without it the ledger is off. Seed first: `POST /api/verifications/trial-backfill`. Plan: [[One-Time-Trial]]. |
| `VERIFY_NAME_ONLY_MATCH` | **OFF** | Auto-verify a certificate whose registration NUMBER could not be read but whose NAME could, when the register returns exactly ONE agreeing row (council-narrowed). A loosening of the rule, so the owner turns it on; `_verify_match.js` `uniqueNameMatch`, added 2026-09-02. Everything else in that change (core-first queries, D1 on empty, initials, 0.5 confidence floor) is unconditional. |
| `VERIFIED_PRO_DAYS` | `7` | Length of the free Pro window a doctor earns by verifying. |
| `UNVERIFIED_PURGE_ON` | **ON** | **DESTRUCTIVE, ARMED 2026-08-27 (owner).** The 7-day unverified-account sweep acts. Set `0` for report-only. Warning emails send either way. |
| `UNVERIFIED_PURGE_HARD_DELETE` | **ON** | **IRREVERSIBLE, ARMED 2026-08-27 (owner).** Deletes the Firebase user, after `purgeUserData()` removes their cases, verification record, budget cache, Firestore profile/directory entry, and (since 2026-12-07) their PREP_ARENA_DB rows: MaiK history backup, PrepNucleus sync, own decks, Arena, social and play. Set `0` to *disable* the account instead (reversible). |
| `AI_BUDGET_ON` | **ON** | Per-tier AI allowances (`_aibudget.js`). Default ON since 2026-08-27, so verification is worth something: unverified **0**, verified-not-Pro 5k, Pro 1M, physician 3M. Set `0` for the legacy flat caps. `BUDGET_FREE_TOKENS` / `BUDGET_PRO_TOKENS` / `BUDGET_PROMAX_TOKENS` tune each rung. |
| `UNVERIFIED_PURGE_DAYS` | `7` | Age at which an unverified account is removed. |
| `UNVERIFIED_WARN_DAYS` | `5` | Age at which the single warning email goes out. Nobody is removed who was never warned. |
| `PHONE_VERIFY_ON` | **ON** | `/api/auth/phone-start` + `phone-verify` (WhatsApp OTP, SMS backup; `_phone_otp.js`). Set `0` and both answer `{error:"off"}`; the client sheet closes quietly. Delivery needs a FollowCare WhatsApp provider and/or SMS provider; with neither configured the route soft-fails `no-channel` and nothing is sent. `TWOFACTOR_TEMPLATE_OTP`, `SMS_TEMPLATE_OTP`, `PHONE_OTP_WA_BODY` tune the templates. |
| `PROMO_SERIES_ON` | **OFF** | The 7-edition promotional email series (`_promo.js`, sweep in `/api/lifecycle/run`). OFF until the owner switches marketing cadence on; report-only meanwhile. `PROMO_START_DAYS` (5) and `PROMO_EVERY_DAYS` (4) set the cadence, `PROMO_MAX_PER_RUN` (300) the nightly cap. Skips opt-outs and paying accounts. |
| `UNSUB_SECRET` | (falls back to `RESEND_API_KEY`) | HMAC key for the signed unsubscribe token in every marketing email (`_unsub.js`). Rotating it invalidates links in emails already sent; set it once. |

## Reading the defaults

- **ON does not mean released.** Many `def:true` entries carry a `PUBLIC-RELEASE-GATE` marker meaning the opposite of what it sounds like: they are open *for dev and testing* and must be **re-closed or owner-gated before a public release**. `queue-flags.js` says so at the top and tells you to `grep PUBLIC-RELEASE-GATE` and re-close every hit.

- **So the pre-release direction of travel is to close gates, not open them.** A request to "turn everything on" runs against what these files are for.

- `smd_surgx` and `smd_surgx_draft` both default ON *because the app is a tester build*, and `surgx-flags.js` says: FLIP BOTH TO FALSE BEFORE ANY NON-TESTER RELEASE. `smd_clinix` is the same by owner decision on 2026-08-23.


## A flag is not a switch: 14 of these cannot be turned on at all

Checked by finding every READER of each flag, not by reading its description. Two ways a flag can
be inert, and both were found here:

**Nothing reads them.** The name appears in its `*-flags.js` registry and nowhere else in the repo.
Editing `def:` changes nothing, ever — there is no code on the other side.

| Flag | Status |
|---|---|
| `smd_fundx_a11y_contrast` | no reader anywhere |
| `smd_fundx_a11y_large` | no reader anywhere |
| `smd_fundx_a11y_cvd` | no reader anywhere |
| `smd_surgx_mentor` | no reader — Senior Surgeon Mode is Phase 2, unbuilt |
| `smd_kardiox_dev` | no reader |
| `smd_thorex_dev` | no reader |

**They bypass the registry.** These read `localStorage` DIRECTLY (`fundx.js`, `fundx-sensors.js`),
so the registry default is never consulted. They are per-device toggles in FundX Settings, and the
only way to turn them on is on the device.

`smd_fundx_depth` · `smd_fundx_gpu_preview` · `smd_fundx_sensors` · `smd_fundx_spatial_ar` ·
`smd_fundx_lens_confirm` · `smd_fundx_telemetry` · `smd_fundx_dev`

**Why this matters beyond FundX:** a request to "turn on all flags" cannot be satisfied by editing
the registries, and a session that edited `def:` and reported success would be reporting something
untrue. Check the reader before promising a flag does anything.

## Turned ON on 2026-08-26 (owner decision)

| Flag | Was | Note |
|---|---|---|
| `smd_kardiox` | OFF | Module live for everyone, not only passcode-unlocked devices. **The clinical position is unchanged: still unvalidated and regulatory-pending.** `?kardiox=0` still closes it. |
| `smd_thorex` | OFF | Same. `GROQ_API_KEY` is provisioned (verified against the Pages secret list); the *validation* half of the original gate is still outstanding. |
| `smd_thorex_backend` | OFF | Safe because it is health-gated: `/v1/health` is probed and it falls back on its own if the pipeline is unreachable. |
| `smd_clinix_tutor` | OFF | Complete feature; the default was the only thing holding it back. |
| `smd_clinix_viva_voice` | OFF | **This one changes a stated property.** It was "a per-device student opt-in, never forced on". It is now on by default, so a student wanting a silent viva must switch it off. |
| `smd_steward_id` | OFF | Only controls the anchor-capture UI. The ID itself was already minted on sign-in (`smd_steward_id_mint`, long ON), so this adds a surface rather than changing identity behaviour. |

Three tests asserted the old defaults and were re-pointed, not deleted: each now asserts the new
default **plus** that the per-device escape hatch still works, which is the property that actually
protects a user.

## NOT turned on, and why

| Flag | Why not |
|---|---|
| `smd_thorex_secure_egress` | Would **break** chest X-ray analysis. `functions/api/thorex/[[path]].js` fails CLOSED with 503 until `THOREX_ANALYZE_URL` exists, and it is **not** in the Pages secret list. Provision it first, then flip. |
| `smd_sknx_secure_egress` | Same posture, same missing server side. |
| `smd_thorex_demo` | Makes Analyze return a **canned fabricated result** instead of real inference. |
| `smd_surgx_uncleared_media` | Renders media whose licence was never cleared. |
| `smd_kardiox_learned` | Segmentation-validation stage only; full reconstruction is unbuilt. Turning it on exposes unfinished work, it does not complete it. |
| `smd_kardiox_parity` | A dev measurement tool that runs a SECOND analysis on every image — doubles inference cost and time for no user-facing gain. |
| `smd_surgx_notes_verify` | Turning it on **restricts** rather than enables: `surgx-entitlement.js` reads `if (!flag(...)) return "allowed"`, so ON re-imposes the verified-registration requirement on SURGX Notes. |
| `smd_followcare_sms` / `_voice` | Need provider config; on without it means failed or misdirected patient messages. |

### NMC Logbook  <sub>6 ON · 1 OFF · 2 non-boolean</sub>

The PG digital logbook required by PGMER-2023 5.2(v)-(vi). See [[NMC Logbook]] and, for every
regulatory claim, `NMC_PG_LOGBOOK_REQUIREMENTS.md`.

| Flag | Def | Why |
|---|---|---|
| `smd_pglog` | **ON** | Master flag (home tile + module). ON for testers, the same owner decision recorded for `smd_clinix` / `smd_surgx`. Flag off is a COMPLETE no-op — no root, no fetch, no CSS. |
| `smd_pglog_server` | **ON** | `/api/pglog` sync. Off = on-device drafts only, and the UI says so rather than pretending an entry was submitted. |
| `smd_pglog_ai` | **ON** | MaiK assist. ADVISORY ONLY — it cannot create an entry, mark a competency complete or verify anything. Off leaves the deterministic matcher, which is the part that actually maps requirements. |
| `smd_pglog_faculty` | **ON** | Faculty / HOD / Academic-Cell surfaces. Cosmetic only — the server cap-gates every call regardless. |
| `smd_pglog_attendance` | **ON** | PGMER-2023 5.6 attendance records. |
| `smd_pglog_reports` | **ON** | The 11 reports + the final training portfolio. |
| `smd_pglog_demo` | OFF | **NEVER, INTEGRITY.** Fabricated residents, entries and verifications. See the table at the top of this file. |
| `smd_pglog_verify_sla_days` | `7` | **CONFIG, NOT NMC.** NMC's only cadence is the monthly guide authentication (5.2(vi)); there is no per-entry SLA. Labelled as institutional policy in the UI. |
| `smd_pglog_attest_grace_days` | `7` | CONFIG, not NMC. Days after a month closes before its missing authentication is called overdue. |

## Privacy mode (plan B2), added 2026-10-03

| Key | Default | What it does |
|---|---|---|
| `smd_privacy_mode_enabled` (localStorage) | enabled (anything but `"0"`) | Kill switch: `"0"` removes the home-header toggle and forces privacy mode off. |
| `smd_privacy_mode` (sessionStorage) | absent = off | The mode itself, `"1"` while on. Session only, never synced. |

## Added by hand 2026-11-27 (no `*-flags.js` registry; read in `data/clinical-index.js` and Settings)

| Flag | Def | Why |
|---|---|---|
| `smd_drug_drafts` | OFF | Shows the 126 StewardMD-authored draft drug monographs (`data/authored/`) for catalogue molecules with no US/Canadian/EU label. Owner's clinical call to turn on after review. See [[Scan-Meds and Drug Index]]. |
| `smd_mono_plus` | **ON** | Richer drug page (`drug-mono-plus.js`, 2026-12-13): boxed-warning card and header badges, jump chips + tap-to-fold sections, Strengths, Before-the-first-dose checklist, infusion steps, lab calendar, Save + Recently viewed, Check interactions button. Off per device with `smd_mono_plus = "0"` or `?monoplus=0`; off renders the page exactly as before. See [[Scan-Meds and Drug Index]]. |

## WhatsApp Share, added 2026-12-09 (`washare-flags.js`)

| Flag | Def | Why |
|---|---|---|
| `smd_wa_share` | OFF | Master switch for WhatsApp send on Rx pad, OPD EMR, Clinical Documents, Colleagues, and Settings (`?washare=1`). Zero StewardMD server traffic; colleague mode de-identifies via `SMD_redactPHI` + `stripIdentifiers`. See [[WhatsApp Share]]. |
| `smd_wa_share_footer` | **ON** | Appends `'Sent via StewardMD'` in the WhatsApp footer (`?washarefoot=0`, toggleable in Settings when `smd_wa_share` is ON). |

## Lazy Boot, added 2026-12-12 (`lazy-boot.js`)

| Flag | Def | Why |
|---|---|---|
| `smd_lazy_boot` | OFF | Defers 39 module script blocks (241 scripts) in `index.html` until first open (`?lazyboot=1` / `?smd_lazy_boot=1`). Default OFF while owner tests on phone; per-module kill switch `smd_lazy_boot_<name>="0"` (`?lazyboot_<name>=0`) restores eager load for any single module. See [[Lazy Boot]]. |

## App Store 2.1 decisions (owner, 2026-12-26)
- iOS only: `smd_fundx`, `smd_kardiox`, `smd_thorex`, `smd_sknx` are always off (AI readers, not clinically validated). ECG lessons (`smd_kardiox_learn`) stay. No access codes on iOS.
- iOS only: `smd_neo` is held back until the newborn dose review PDF is signed.
- Approved to stay on: OPD queue, OPD write-back, oncology treatment planner, FollowCare AI summary.
- PocketSteth stays in CliniX as a learning tool. The word "Beta" is not used in the app; unvalidated tools say "Not yet clinically validated".
- `smd_ai_cloud_ok1`: cloud AI permission ("1" allowed, "0" declined, unset asks).
- Prices, and PrepNucleus Pro on its own or inside the Trainee plan: to be decided separately.

## Accessory features, added 2026-12-27

Registry: `accessory-flags.js`. See [[Accessories]]. `"0"` in localStorage turns any of them off.

| Flag | State | What it does |
|---|---|---|
| `smd_code_team` | **ON** | Code Blue team: one lead phone, others join with a code and a role, one merged log |
| `smd_code_prompts` | OFF | Role prompts in a real code (drills always have them) |
| `smd_code_fatigue` | OFF | Drills only: "consider switching" when the rate falls or turns uneven |
| `smd_watch_shift` | **ON** | Watch and phone counters, timers, voice notes, pulse practice, hand hygiene |
| `smd_duty_wrapped` | **ON** | The doctor's own steps, floors and highest heart rate for a duty |
| `smd_head_motion` | OFF | AirPods nods and shakes in SURGX and EndoScribe |
| `smd_otos_live` | OFF | Live vertigo coach and crystal model from one AirPod |
| `smd_pencil_tests` | **ON** | Drawing tests in Psychē |
| `smd_neuron_exam` | **ON** | Cranial nerve kit in Neûron |
| `smd_vibration_foot` | OFF | Research: foot vibration from the phone |
| `smd_eye_exam` | **ON** | Acuity, near, colour dots and letter contrast on a measured screen |
| `smd_pupil` | OFF | Research: pupil light response |
| `smd_burn_paint` | **ON** | Painted burn chart |
| `smd_wound_lidar` | OFF | Research: wound area on iPhone Pro |
| `smd_ecg_calipers` | **ON** | ECG calipers on a photo or PDF |
| `smd_time_machine` | **ON** | 72-hour ICU timeline |
| `smd_alarm_listen` | OFF | Research: alarm sounds, testers only |
| `smd_glasses` | OFF | Research: photo from glasses, testers only |

The OFF ones wait for a device test, a specialist or a CDSCO answer. Turning one on for doctors needs the owner's word.
