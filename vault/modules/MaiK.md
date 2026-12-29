---
tags: [module, ai]
status: live
flag: default-on
---
# MaiK

The clinical AI assistant. **3-tier flow**: instant local KB engine → Vertex query-refiner → Gemini
UpToDate-style answer. Aurora bottom-sheet UI. Account-scoped on-device conversation sidebar (privacy).

## Key files
- `home.js` — the MaiK sheet + `runClinical()` (the ask flow), Aurora UI, sidebar
- `maik-engine.js` (`window.SMD_MAIK_ENGINE`) — answer-engine picker (MaiK Edge, formerly "KB only" / Cloud / On-device);
  DECORATES `window.SMD_AI` rather than branching in home.js. Pref `stewardmd.maikEngine`, default `cloud`
- `maik-models.js` / `maik-local.js` — on-device model packs (resumable Range download) + llama.cpp
  inference via `local-plugins/capacitor-llama` (mainline llama.cpp b10502 xcframework). See
  `docs/MAIK_OFFLINE_RUNBOOK.md`. Nine packs (2026-09-23): `maik-lite` (our fine-tune, default),
  `bonsai-ternary-8b` (flagship), `bonsai-8b`, the three MedGemma/Gemma tiers,
  `maik-apex`, `bonsai-27b`, `bonsai2-27b`
  (`medmo-4b` / MAiK Cortex removed 2026-09-23). Tenth pack 2026-09-25: `mimo-cortex-9b`, a new
  "MAiK Cortex" (MiMo V2.6 Distill Qwen 9B, Q4_1, 5.94 GB, qwen35, Labs, 12 GB phones, unmeasured). EVERY text pack reads the on-device book
  (`kb/ai/maik-lite-rag.js` BM25 retrieval, `kb/ai/maik-lite-kb-store.js` 38 MB asset; flag `smd_maik_kb_onco`="1" swaps in the 45 MB `maik-lite-kb-onco1.jsonl` with 13,209 oncology notes, default off, see Decisions 2026-11-21; with flag `smd_maik_book_vec`="1" and the On-phone search pack, `kb/ai/maik-book-vec.js` adds EmbeddingGemma 2 meaning search to the book search when the router names no disease): `ragEligible`
  in `maik-local.js` is capability-based and reads `CAPS[pack].kb` (changed 2026-09-18 from
  Lite-only). The whole-answer wording gate was replaced for these packs by claim-level grounding
  (`kb/ai/maik-grounding.js`): each factual claim is verified against the retrieved passages and an
  unsupported one is removed or qualified, never the whole answer. Grounded answers cite only
  "StewardMD Knowledge Base - based on standard medical resources", never a page.
- `kb/ai/drug-dose.js` (`window.SMD_DOSE`) — dose questions are answered from the drug database
  (`window.MEDAPI`), short-circuited in `maik-engine.js route()` before the engine choice, so no
  model supplies a dose figure on any engine. Fails open to the normal grounded answer.
- **Offline stand-in** (`maik-engine.js` `effective()`, 2026-09-03): pref `cloud` + `navigator.onLine`
  false + a ready local pack → the on-device model answers. Flag `smd_maik_offline_local` ("0" off).
- **What the engine routes** (2026-09-04): explain, explainGrounded, explainGroundedStream, refine,
  vivaJudge (CliniX viva examiner) and extract kind `opd-suggest` (OPD "Ask MaiK Pro" differential),
  the last two via `maik-local.js` `vivaJudge()`/`opdSuggest()` (server prompts + whitelisting
  ported). Still cloud-only: every other extract kind (voice, translate, MaiK Ask), vision/OCR,
  transcribe, ICU correlate/evidence/imagingSummary.
- **"Research on the web" is cloud (Gemini) ONLY on MaiK Cloud** (2026-09-04, owner: "cant charge
  them for snippet conversion"): on the local engine, `SMD_AI.researchSnippets()` fetches TinyFish's
  raw sources for free (`/research` with `snippetsOnly:true`, no Gemini, no quota) and
  `maik-local.js` `webAnswer()` writes the prose on device, gated by the same `evidenceGate` the
  book RAG uses. Evidence Review (`mode:"evidence-review"`) is untouched, always cloud. The
  server's own Gemini-grounded fallback for a TinyFish miss is gone; a miss is now an honest
  "no results" (no more `RESEARCH_SYS`/`web-grounded`).
- **Model lifecycle** (2026-09-04): warmed when the MaiK sheet opens (`openAskAi`), released 20 s
  after `close()` or 3 min idle with the sheet open, never mid-generation. No warm-up at app start.
- `kb/ai/maik-kb.js` (`window.MaiKKB`) — deterministic KB answer engine (canonical+fuzzy+abbrev, 85% gate)
- `functions/api/ai/[[path]].js` — server: `/refine` (router), `/explain` (Gemini), `/research` (web)
- `kb/ai/steward-ai.browser.js` — client SDK helpers. NOTE: `window.SMD_AI` itself is defined in
  `reasoning.js:3771` and that is its ONLY assignment (verified 2026-08-20) — this file does not set it
- **KB name gate** (flag `smd_kb_gate`, default ON, "0" = legacy coverage gate; 2026-09-26): a
  standalone question gets an entry's notes only when it names the entry (name form, `KB_NAMES`
  synonym, one-word id); otherwise no notes. Add missing synonyms to `KB_NAMES`, then run
  `test/maik-kb-relevance.test.mjs` (404 labelled questions, must stay at 0 mis-routes) and
  `node test/run-maik-kb-gate-ui.mjs` (headless Chrome). Decisions 2026-09-26.
  Recall additions (branch maik-kb-names): "simple" is a qualifier like "acute" ("simple febrile seizure"
  names Febrile seizure), and `neonatal_jaundice` answers to "jaundice in a newborn" / "newborn jaundice".
  Benchmark now 409 questions: 315 correct, 94 no-notes, 0 miss, 0 mis-route. KB CONTENT GAPS found by the
  Lite bench (not routing): no curated regimen for Pre-eclampsia, none for paediatric diarrhoea
  (dehydration, ORS, zinc), and no general hypertension or thrombocytopenia entry.
- **Chat skin** (2026-09-04): `body.mkchat`, default ON, `?mkchat=0` off / `?mkchat=1` on (key
  `smd_mkchat`). Presentation-only CSS in home.js (block "MaiK CHAT skin"): unboxed assistant prose,
  no per-answer MAIK label or disclaimer line (the banner is the one disclaimer), 15px text, quiet
  outline chips, no skeleton bars. Independent of the older off-by-default `body.mk2` skin.
- **"Was this helpful?" feedback** (2026-09-04): `home.js` `_answerFeedback` posts to
  `/api/maik-feedback` (`functions/_maik_feedback.js`, anonymous, KV ring buffer + aggregate); a "No"
  asks why and amends the same entry if the doctor types a reason. Admin: stewardmd.in/admin →
  "MaiK feedback" pane, `admin/maik-feedback` in `functions/api/ai/[[path]].js` (owner-gated, the
  only place the free-text reasons are readable).

## Flow detail
`send()` → local `maikRoute` → `runClinical()`: [[MaiK Intent Firewall]] gate → clinical-dialogue → instant KB → `/refine` router → KB retry → `/explain` Gemini.

**Native DOES stream, since 2026-08-24** (this note previously said it could not). `window.fetch`
on native is the CapacitorHttp bridge and buffers; `CapacitorWebFetch` does not stream in WKWebView
AND ignores `AbortController`. Native therefore streams over the **pristine XHR**
(`window.CapacitorWebXMLHttpRequest.fullObject`), whose `abort()` genuinely works — verified on a
physical iPhone: 126/126 requests streamed with multiple deltas.

## Deps
[[MaiK Intent Firewall]] · [[AI Control Center]] (per-module caps, model) · [[Medical Knowledge Base]] · Vertex (prod only; preview lacks it) · [[Infra]] MAIK_KV.

## Gotchas
- **An empty `/explain` body is retried once, then named** (2026-10-04, owner screenshot: "Reason:
  Failed to execute 'json' on 'Response': Unexpected end of JSON input" at 0.5s). On native,
  `nativeApiFetch` (`native-bridge.js`) wraps a missing CapacitorHttp body as `new Response("")`;
  `explainGrounded` used to call `r.json()` on it raw. It now reads text, retries once after 800 ms and
  returns `{ error: "server-empty", status }`; `maikErrorNotice` words it ("empty reply, Try again").
  Server cause not identified (the route always answers JSON). Tests: `test/maik-empty-reply.test.mjs`,
  `test/run-maik-empty-reply-ui.mjs`. Other `SMD_AI` calls in `reasoning.js` still use bare `r.json()`.
- **A tool request is in scope** (2026-10-04): "show me the antibiogram" / "search icd teruvu" reached the model as firewall-"uncertain" and the scope rule refused them as non-medical. Tool words live in `APP_TOOL` (`kb/ai/maik-scope.js`) and the tool clause in `MEDICAL_ONLY` + `maik-local.js`; `KNOWLEDGE_SYS` has a hard length cap (`test/ai-prompt-coherence.test.mjs`), so trim when you add.
- **A named score is answered by its calculator, for free** (2026-09-02). `maikRoute()` has a
  `calculator` kind: `MEDCALC.find(q)` resolves the question to one calculator by title (conservative:
  every question word must be in the title, a real word must match, ambiguous names return null), and
  the answer is a local card with "Open <name>" + "Ask MaiK anyway" (`_maikSkipCalc`, one-shot). Zero
  tokens. Checked BEFORE the patient-specific route. Decisions 2026-09-02.
- **Every "Open in app" chip is delegated through ONE `closest()` selector** in `home.js`
  (`[data-maik-q],[data-maik-web],[data-maik-tool],[data-maik-calc],[data-maik-calcask]`). A chip whose
  attribute is not in that list is silently dead: the handler returns before any branch runs. That is
  exactly how every `data-maik-tool` chip died for a while. Add the attribute to the selector when you
  add a chip kind, and cover it in `test/run-maik-calc-route-ui.mjs`.
- `maikRoute()` is evaluated OUTSIDE module scope by `test/maik-greeting-route.test.mjs` (regex-sliced,
  `new Function`). Any module-level variable it touches must be `typeof`-guarded or the suite breaks.
- **The on-device engine is FREE for every user, guest included** (owner, 2026-09-20; reverses the
  2026-08-27 Pro gate). `gateActive()` returns true: no `SMD_PRO`, no access code, no bypass key, no
  debug-build exception. The settings row badges it Free; the server matrix lists `local_ai` under
  every tier. MaiK Cloud keeps its own Pro gate (tokens cost money). See Decisions.md 2026-09-20.
- Model is env-driven (`GEMINI_MODEL`); `thinkingBudget:0`.
- Preview env has no Vertex → Tier-0 (KB) only.
- No em-dash in app-facing text (AI *output* exempt).
- `smd_maik_llm_first` (default ON) makes standalone questions SKIP the templated Tier-0 KB path.
  The KB-only and On-device engines depend on Tier 0, so `SMD_MAIK_ENGINE.setPref()` forces it off
  for those two and restores the default for Cloud.
- **"Refine for this patient" chips STAGE, they do not ask** (changed 2026-08-27). A tapped chip
  becomes an inline `factor: [value]` pill; the value is OPTIONAL (a factor like "renal impairment"
  is a lens, not a number, and demanding text made those chips dead ends); `×` puts the chip back;
  ONE `[data-maik-askall]` button commits every staged factor as a single question
  `base — age: 71 · renal function: creatinine 1.2`. Before this, each chip fired its own question,
  so no answer ever saw the whole patient. `maikRefineCompose()` is pure and exposed on
  `window.__MAIK_TEST`; pinned by `test/run-maik-refine-ui.mjs`. Unrelated to the `/refine`
  ROUTER below — same word, different thing.
- **A factor answered once is never asked again in that conversation.** The model re-emits its
  `@@REFINE@@` line on every answer, so it kept asking for "renal impairment" right after
  "renal function: creatinine 1.2". `maikRefineKnown()` drops a chip whose significant tokens
  (generic modifiers — function/impairment/risk/status/level… — and ae/oe spellings stripped)
  are a subset of an answered factor's, or vice versa. Distinct factors sharing one word
  ("blood glucose" vs "blood pressure") are not subsets, so they survive. `_maikRefined`
  clears with the thread.
- **A plain dose lookup never reaches the model.** "dose of amlodipine" is answered from the curated
  on-device formulary (`MEDDRUGS._list`, `drugs.js`) as a card in the thread — molecule, class, dose,
  note — with two buttons: *Open in Drug Index* (`MEDDB.openComposition`) and *Let MaiK answer*.
  Instant, offline, zero tokens; nothing is auto-redirected, the clinician still chooses.
  `maikDoseLookup()` is deliberately NARROW and returns null for anything the Index cannot answer —
  renal/hepatic, pregnancy, paediatric, weight-based, infusions, interactions, comparisons, >8 words,
  or two drugs named. `MAIK_DOSE_NUANCE` has a whole-word group AND a stem group: inside `\b…\b`,
  "pregnan" never matches "pregnancy". Pinned by `test/run-maik-dose-lookup-ui.mjs`.
- **The wait has art (2026-08-27).** `maikBufferHTML()` renders **Medibot** — an inline vector robot
  listening to its own chest (`maikBotSVG(px)`, gradient ids suffixed per instance so several can
  coexist) — and `maikSetSendMode()` mounts/unmounts a **dark-teal pixel walker** on the composer's
  top edge, alternating **Stetho Buddy** (front-on, 13×12, ×2) and **Stetho Strider** (side-on,
  14×10, ×3) per turn. Sprites are rows of characters → 1×1 `<rect>`s (`maikPixG`/`maikPixSVG`);
  palette is fixed in `MAIK_PIX` (body #0E6E63, rim/diaphragm #2DD4BF, tube #14807A, eye #04211E).
  No image files, no library, ~3 KB. The dark-teal fill is deliberately quiet, so the walker carries
  a teal `drop-shadow` to stay legible at night — brighten the glow, never the fill. Everything is
  CSS keyframes and stops under `prefers-reduced-motion`. Pinned by `test/run-maik-busy-art-ui.mjs`.
- **The Live Doctor (2026-08-29, flag `smd_maik_live_doc` default ON).** Replaces the stationary
  resident with a 12×16 pixel physician (`MAIK_DOC_F`, own palette `MAIK_DOC_PAL`: white coat, skin,
  teal stethoscope, red pocket cross) who WALKS the composer's top edge right to left on a rAF state
  machine (`maikDocMount`): stunts every 2.6-5.2s (hop / backflip / sprint / auscultate with an ECG
  trace + "NN bpm" bubble), quickens while busy, respawns off-screen right after exiting left. Tap
  reactions (startle "!" / wave / hearts) fire ONLY on the doctor himself (`.mkdoc-a`, hit inset
  ~44px); the strip `.mkdoc` is `pointer-events:none` so the thread and composer never lose a tap.
  `"0"` (or `prefers-reduced-motion`) restores Stetho Buddy untouched. The rAF loop self-tears-down
  when his node leaves the DOM (`box.isConnected`). Pinned by `test/run-maik-live-doc-ui.mjs`;
  `run-maik-busy-art-ui.mjs` now sets the flag to "0" to keep pinning the legacy path. Designed
  live in the "MaiK Pixel Doctor" artifact (claude.ai/code/artifact/272e8c77-...).
- **The MaiK stylesheet is ONE JS template literal** — a backtick in a CSS comment ends it and takes
  the rest of `home.js` with it. Cost an hour of "why is the card gone".
- **The router (`/refine`) is the biggest non-model cost** — 6.0-7.7s, and it runs BEFORE the
  answer on every NEW question. Cached server-side (hash of the normalised query → canonical
  concepts; the raw query is never stored) and warmed client-side on a typing pause.
- **Measure with the done event, never by guessing.** A stream's done event carries `headMs`,
  `preMs`, `firstTokMs`, `totalMs` and `model`. A 1.2s "network latency" once turned out to be
  92ms of network and 1.1s of our own KV writes.
- **KV writes cost ~380ms each** in this Worker. Anything that does not GATE (analytics rollups,
  counter increments) belongs in `waitUntil`, not in front of the answer.
- **Device numbers only.** Laptop/curl numbers hid a 26.6s on-device regression. Use
  `test/device/maik-bench.html` in a throwaway build; its control arm proves the buffering.
- Stream deadlines: connect 10s / idle 10s / total 25s. A deadline-closed stream sets
  `stalled:true` and the client MUST refuse it — otherwise a truncated clinical answer looks whole.

## UI polish (2026-09-12)

2026-09-14 composer correction: MaiK occupies the full viewport. The composer reserves a 64px text row and a 44px tool row; longer drafts scroll within the field instead of resizing it. Extract findings now occupies an accessible brain-icon button in the reserved tool row. Typing focus uses a caret without a rectangular outline; button keyboard-focus indicators remain. Browser checks confirmed identical composer dimensions before/after multiline typing at 390x844, plus visible send controls at 320x500. Physical phone keyboard verification remains outstanding.

- `maik-polish.css` is an additive layer scoped to `#maikSheet.maik-polished`: system typography, grouped quick actions, larger controls, visible keyboard focus, and a wrapping composer on narrow screens.
- Original color/white MaiK wordmarks remain in the header and welcome view. The live doctor and its existing animation/interaction engine are preserved; horizontal stage clipping prevents off-screen travel from widening the sheet.
- Existing engine selection, clinical disclaimer, local/cloud routing and conversation actions are unchanged. Cache tokens in `index.html` and `sw.js` include `mkpolish1`.

## Restored answer tools and action layout (2026-09-13)

Copilot tool chips now persist their kind/argument as attributes and launch through the body click delegate, so they work after reopening saved conversation HTML. Older calculator chips resolve by an exact registered title match. MaiK closes before the target opens. Answer tools use full-width rows; ratings share one row and Copy/Regenerate/Edit use a separate equal-width row in `maik-polish.css`.

## Top-right model navigation (2026-09-14)
The original wordmark and engine selector share the first header row. Conversation actions have a compact second row, preserving all original handlers and the live doctor. Responsive grid slots constrain long model names. Touch feedback respects reduced motion.

## Startup motion (2026-09-14)
The existing 107px solid StewardMD mark remains present throughout startup. Light and dark appearance each use the owner's selected animation below. Reduced-motion users see only the static mark.

Selected modes: light uses variant 5, Quiet Focus (a gentle focus reveal followed by a masked silver reflection); dark uses variant 1, Pearl Circuit (a pearl-white contour over a pale teal mask that deepens as drawing completes). No background halo. Drawing completes in 1.12 seconds so the luminous finish appears before the personalised-screen transition at 1.56 seconds. Logo dimensions remain 107px; reduced-motion suppresses overlays and immediately shows the static mark. All motion waits for the native splash handoff class.

## September 2026 atmospheric backgrounds

`maik-atmosphere.js` / `.css` mount decorative Aurora and Letter Glitch canvases on the MaiK sheet. Light uses a pure white base and green/white/orange stops; Graphite uses saffron/green/navy. The existing `maikSetSendMode` controls the generation effect, including stop/error/completion. No prompts or patient text enter the renderer. Motion pauses when hidden, is static under Reduce Motion, and releases WebGL/listeners when the sheet closes or is replaced. The existing Medibot artwork, size, and animation remain unchanged. React Bits attribution is in `licenses/react-bits.txt`.

The atmosphere refinement softens Aurora and gives messages and composer translucent, blurred surfaces. The engine-aware verification notice now sits beneath the composer in the footer; its wording still follows the selected engine. Original bot unchanged.

## One settings page, our names only (2026-09-21)
Owner: *"This whole page is shit. Make into one single well organised setting and dont name Real
Model names only our model names."* `SMD_MAIK_ENGINE.settingsHTML()` now renders ONE page:
1. **Who answers**: Knowledge Base only (Free) / MaiK Cloud (Pro, graded **DM**) / MaiK on this phone.
2. **On this phone** (`capsHTML()`): the answering (or ready) pack, its grade, its fit for this phone,
   capability chips, the device line (`[data-me-device]`, patched in place) and the Knowledge Base
   check as a POSITIVE switch (`ragLinkHTML()`: "Check answers against the Knowledge Base", on by
   default; it used to read Connected/Disconnected, which read backwards on a phone).
3. **Model library** (`modelRowHTML()`): a four-rung grade ladder, then three `<details>` shelves
   derived from the registry (`SMD_MAIK_MODELS.GROUPS` / `groupOf()`): Trained by StewardMD (MBBS),
   Medical specialists (MD), General models (PhD). Every row carries a grade pill and a fit pill; an
   unfit pack gets no download button. A pack's FIRST download goes through `data-me-upgrade`
   (confirm on "May run slowly", PENDING promotion); resume/verify/pause stay on `data-me-model`.
4. **Advanced**: the cloud-block test tool, collapsed.

**Grades** live in `maik-models.js` (`GRADES`, `grade(id)`): MBBS = `own`, MD = `caps.medical`,
PhD = everything else, DM = MaiK Cloud. Derived, never hand-kept. The picker (`openPicker()`) uses the
same shelves and shows the grade pill on every row.

**Renames** (vendor word removed): MAiK Bonsai -> **MAiK Prime**, Bonsai Swift -> **MAiK Swift**,
Bonsai Max -> **MAiK Max**, Bonsai Max 2 -> **MAiK Max 2**. Pack IDs are unchanged (`bonsai-*`), so
installed files, sidecars and `KEY_ACTIVE` carry over. `actual` still records provenance for logs.
The "Which one should I download?" panel (`guideHTML`, pips) is gone; orientation is the ladder, one
note per shelf and one footer line. Gotcha: `GUIDE_INTRO` is still exported and still used by
`test/maik-engine.test.mjs`; keep it vendor-free.

## Native energy savings (2026-09-25, branch maik-native-energy, device-unverified)
`capacitor-llama`, no change to output text, tok/s or time-to-first-token:
- iOS `ThermalGovernor.budget` floor is 1, not 64: the warm-up (`nPredict: 1`) no longer decodes 64
  tokens holding the serial queue. Real callers all ask >= 120. Android already honoured 1.
- Speculative loop breaks on a spent budget right after `emit(committed)`, as the plain loop does.
- Adaptive draft-off: after 8 verify steps with < 15% acceptance the draft is dropped for that
  generation (`PERF draft off:` log line). Greedy output is identical either way.
- `llamaToken` events are batched natively (`TokenBatcher`, 40 ms; first piece immediate; flushed
  before resolve/reject). Payload gains `count` (pieces in the event); JS only appends `text`.
Pins: `test/maik-native-energy.test.mjs`.

## Close, composer symmetry, backgrounds per theme (2026-09-26, branch maik-ui-close-bg)
Owner: the composer buttons were not symmetric, many could not find how to close MaiK, and dark mode
had no background choice.
- **Close** is a filled, labelled pill ("X Close", `aria-label="Close MaiK"`) at the header's top right,
  opposite the menu: `.maik-hd-row` is `44px minmax(0,1fr) auto`, `#maikClose` grid column 3, row 1.
  Ink fill on the page colour, so it reads over any aurora (measured 17.9:1 light, 19.1:1 dark). It is
  second in the markup, so focus order follows the screen. Every header button draws a 40px round
  fill inside a 44px target (2px transparent border, `background-clip:padding-box`).
- **Other ways out:** Escape (`maikOnKey`, document listener removed in `close()`) steps back a sidebar
  panel, then closes the sidebar, then MaiK, and never fires while a question is typed or when the key
  belongs to another overlay. Android back already reached `#maikClose` through swipe-back.js
  (`[aria-label^="Close"]`); it closes the sidebar first. The header swipe-down still works; the
  full-screen sheet shows no grab handle.
- **Composer** (`maik-polish.css`): tool row is `auto auto auto auto minmax(8px,1fr) minmax(0,auto) 44px`
  (mic, research, image, length | spacer | model chip, Send). Spacing is margin, not column gap, so a
  hidden control leaves no hole; 8px, 4px at <=370px; under 350px the chip's caret hides so the engine
  name shows. Every control 44px tall and fully round; one surface (`--mk-ctl-bg` / `--mk-ctl-bd`,
  mixed from `--mk-ink`) for all secondaries, Send alone filled. **Extract findings moved to the text
  row** (grid row 1, column 7, above Send), so typing no longer reflows the tool row.
- **Backgrounds:** sidebar row "Background" (`#maikSideBg`, next to MaiK buddy) opens a radiogroup:
  Tiranga Fusion (default), the four Display presets, Plain. It edits the theme ON SCREEN: dark and
  light each keep their own choice in `smd_maik_atmo_cfg` (`plain` flag per theme). Dark "default"
  is `DEFAULT_CONFIG.dark`, byte-identical to the old computed background. Plain hides `.mk-atmo` and
  runs no rAF loop. API in `maik-atmosphere.js`: `backgrounds / choice / choiceLabel / choose`. The
  Display sheet's MaiK section now also edits the theme on screen (it used to edit only light, so in
  dark mode it silently did nothing).
Pins: `test/maik-close-bg.test.mjs`; browser: `test/run-maik-close-bg-ui.mjs`.

## The Knowledge Base is MaiK's private notes (2026-09-26, branch maik-no-passage-talk)
Owner: "why is agent tell the passage yu sent is irrelavant?" The cloud user turn heads the KB block
`=== YOUR REFERENCE NOTES (private ...; the clinician cannot see them ...)` (was `RETRIEVED STEWARDMD
KNOWLEDGE (PRIMARY SOURCE)`); the prompts say prefer, silently skip off-topic notes, never mention them.
- **Post-filter** `functions/_maik_metatalk.js`: `scrubMetaTalk(text)` on the whole answer and cache
  hits, `metaTalkStream()` (line-buffered) on the live stream. Lead-ins are cut and content kept
  ("Based on the text provided, X" -> "X"); sentences ABOUT the material are dropped with a following
  "This is not relevant...". Precision-first; pinned by `test/maik-metatalk.test.mjs`.
- **Gotcha, live stream**: a `pull()` that enqueues nothing is never called again (Streams spec), so
  `streamGeminiToSSE` now loops inside one pull until it sends something. Before, a network read ending
  mid-frame could hang the SSE. Pinned by `test/maik-no-passage-talk.test.mjs`.
- Knowledge questions no longer send empty `DETERMINISTIC ENGINE OUTPUT` / `PATIENT` / notes headers.
- **MaiK Lite too** (branch maik-lite-metatalk): `maik-local.js` carries an ES5 copy (`METATALK`),
  run in `answer()` AFTER the NO_COVERAGE check (a "not covered" verdict must still re-ask) and on the
  settled lines of the live paint. An answer that is ONLY talk about the material is treated as the
  same retrieval miss and re-asked without it. **Gotcha:** no lookbehind in client code, an older iOS
  WebView rejects it at parse time and the whole engine fails to load; the copy splits sentences
  without one. `test/maik-lite-metatalk.test.mjs` pins the copy to the Cloud file on the shared
  cases in `test/fixtures/maik-metatalk-cases.mjs`.
- **Fixed in both copies (same branch):** a citation after a KEPT sentence ("... first line. [1]") was
  deleted as a word-less piece, so Lite's claim-checked lines lost their [n] while painting and Cloud
  lost post-period citations. Now kept; a citation leading into the sentence after a DROPPED one goes
  with the dropped one.

## Answer-quality set: 60 cases (2026-09-26, branch maik-eval-cases)
`test/maik-eval/live-cases.json` grew from 6 to 60 questions across 10 categories (emergency, infection,
dosing, interaction/pregnancy, labs, chronic disease, obstetrics, paediatrics, shorthand such as "RA factor",
and 5 decline/hedge cases). Each case lists 3-5 **key points** as concept regexes; every case is
`certified: false` until a clinician reviews it. A key point checks that a concept is present, NOT that
the answer is right: the grading sheet is still where a clinician marks correct / incomplete / unsafe.
- **Run it (costs tokens, never in CI):** `MAIK_EVAL_TOKEN=<Firebase ID token of a TEST clinician account>
  node scripts/maik-quality-run.mjs --cases test/maik-eval/live-cases.json`. Never the owner's personal
  Google account. Output: `docs/maik-eval/run-<date>.json` + a grading sheet; `checks.keyPoints` per case.
  `test/maik-eval/run-live-eval.mjs` scores the same file, including the two-turn L-06.
- No "must not say" regexes on purpose: a pattern for "ACE inhibitor" cannot tell "give" from "avoid", so
  it would fail correct answers. Safety stays with the clinician's grade.
- `test/maik-eval-cases.test.mjs` pins the shape and fails if a vague non-answer ("monitor closely, dose
  depends on weight, follow local guidelines") passes any clinical case's key points.

## MaiK Lite retrieval bench (2026-09-26, branch maik-lite-retrieval)
`scripts/bench-maik-lite-retrieval.mjs --book <maik-lite-kb.jsonl> [--router] [--src <copy of maik-local.js>]`
runs the REAL offline retrieval (`retrieveGrounding`) on the real 42,176-row book for the 54 clinical
questions in `test/maik-eval/live-cases.json` and counts how many of each case's key points the chosen
evidence contains. No model runs; the book is downloaded (sha256 must match `maik-lite-kb-store.js`).
- **Baseline:** 46.9% of key points in the evidence (question only), 50.8% with the router's disease;
  9 questions grounded on passages with NO key point (STEMI, status epilepticus, acute asthma,
  organophosphate poisoning, bronchiolitis, acute heart failure, CKD, child paracetamol, tramadol+SSRI).
- **Shipped:** scaffolding words ("adults", "hour", ...) no longer anchor, and a treatment question
  prefers passages that talk treatment (`TREAT_TXT`, x1.2): 48.9% / 51.9%, zero-key-point 7 / 6.
- **Tried, not shipped:** a 10x or 20x wider BM25 pool (no gain alone, costs CPU on the phone); shorthand
  synonyms (SOB, BNP, ORS, PPH, "RA factor" -> rheumatoid factor): slightly WORSE (46.3%).
- **The ceiling is structural:** 3 passages x 700 chars of a textbook hold about half of what an answer
  needs. The bench does not model the router's curated passage (`withCurated`), which the real app adds
  when the router matches, so real-app coverage is higher than these numbers.
- **Tried next, no gain:** adding the rows that follow an on-topic heading (the book splits a section
  across consecutive rows under one flat heading) left coverage at 48.3% / 51.9%. Reason: the book text
  often LACKS the management content. Its status epilepticus section never names lorazepam, a
  benzodiazepine or levetiracetam (the regimen was a figure, lost in the text export); only 4 of 42,176
  rows mention status epilepticus with one of those drugs, under unrelated headings. The curated KB
  (`kb/diseases/seizure_epilepsy.json`) has it, and reaches Lite only through `withCurated` when the
  router matches. So the next Lite lever is router accuracy and curated content, not BM25 tuning.

## MaiK Lite: the curated regimen leads a treatment answer's evidence (2026-09-26, branch maik-lite-regimen)
`--router real` in the Lite bench boots the REAL router (buildPackage over the real KB, lexical path, no
network) and feeds its package to the REAL `answer()`, so the evidence is exactly what the app sends.
It showed the curated passage was the right disease but carried no management: `curatedPassages` took
the first 700 chars of the knowledge PEARLS (definitions, ECG, examination) and ignored `pkg.treatment`,
the curated regimen MaiK Cloud answers from. Now a treatment question's curated passage is the regimen
(label, steps, doses; same disease only), ahead of the pearls.

| router | before | + regimen | fully covered |
|---|---|---|---|
| main (old gate) | 46.5% | **57.9%** | 8 -> 16 |
| #1248 name gate | 50.6% | **61.6%** | 10 -> 18 |

Still zero key points: child paracetamol and acute heart failure (router matches nothing), tramadol +
SSRI, severe pre-eclampsia, acute diarrhoea (the regimen or pearls lack those key points).

## A patient case gets choices, not a redirect (2026-09-27, branch maik-patient-choice)
Owner transcript: "35 year old male, non-healing leg ulcer, RBS 450, platelets 72K" got the canned
"Start Dx My Patient or Clinical Reasoning" text three times, "Give me dd" and "???" included. The
`route.kind === "patient"` branch in `maikSendRest` (home.js) now shows `maikPatientCard`, modelled on the
drug monograph card: **Start Case** / **Dx My Patient** (existing `data-maik-tool` chips, `ACT.startcase` /
`ACT.reasoning`), **Answer here** (existing `data-maik-anyway`), **Answer, don't ask again**
(`smd_maik_ptask=0`). Once per conversation; a message that asks for something (`MAIK_PT_ASK`: dd,
differential, management, rx, "??") is answered at once. `maikStripIds` drops MRN/UHID/IP/OP/reg numbers
and emails before a patient case is answered (the redirect used to keep those messages on the phone);
lab values stay. Tests: `test/maik-patient-card.test.mjs`, `node test/run-maik-patient-card-ui.mjs`
(headless; sets `window.AI_PROXY = "/api/ai"` because `aiBase()` is "" on plain localhost).

## Answer tables scroll sideways; figures prefer workup flowcharts (2026-09-27, branch maik-patient-choice)
Owner screenshots: a 5-column differential table squeezed into the bubble with words split mid-word
("Diagno sis"), and a figure strip of ulcer photographs ("I wanted workup flowcharts; if they are absent
show this").
- **Tables** (`maik-polish.css`): the polished bubble's `overflow-wrap:anywhere` let cells shrink below a
  word and `.maik-tbl{width:100%}` kept tables inside the bubble. Cells now wrap only between words with
  `min-width:9em` (Chrome honours it on cells) plus a table floor by column count via `:has()` (27/36/45em
  for 3/4/5+ columns; WebKit does not promise cell min-width). Wide tables scroll in `.maik-tblwrap`;
  narrow ones still fill the bubble. `node test/run-maik-table-ui.mjs` (Chrome), and verified once in
  Playwright WebKit 26.6 at iPhone 13 and SE widths. **Gotcha:** the page upgrades insecure requests, and
  WebKit applies that to `http://localhost`, so every subresource fails; test WebKit over local HTTPS.
- **Figures** (`functions/_figures.js`): a figure is a DIAGRAM when its alt, title, file name or the caption
  after it names an algorithm, flowchart, pathway, management, evaluation, criteria, classification or
  table. Per page the best diagram beats a better-scored photo; across pages only diagrams are shown when
  any exist, photographs are the fallback. `"<topic> algorithm"` is searched beside the plain topic (each
  page read once). Real pages: PMC diabetic foot ulcer now shows "Overview of management" (was
  "Pathophysiology"), PMC acute pancreatitis the Revised Atlanta severity figure. Limit: AAFP's older GIF
  algorithms are drawn by script and dropped as GIFs, so those pages still show nothing or a photo.

## MLX on iPhone (2026-09-28, branch claude/twitter-post-meaning-6h0ikw, flag `smd_maik_mlx`, default OFF)
iOS-only second engine; Android keeps llama.cpp. Decision: Decisions.md 2026-09-28. Runbook and go/no-go:
`docs/MAIK_MLX_SPIKE.md`.
- `maik-models.js`: `mlx:` file list on `bonsai-ternary-8b` ONLY (2.32 GB, stock qwen3). The `bonsai2-27b`
  MLX build (8.62 GB) was dropped (owner: "Ignore 8gb model"); MAiK Max 2 stays on llama.cpp. Sub-pack ids
  `<id>#mlx:<file>`, flat names `tb8-mlx--*`. `mlxEnabled()` = flag + iOS; `mlxReady(id)` also needs every
  file verified.
- `maik-local.js`: `llama()` returns the Llama plugin itself when no Mlx plugin is linked (unchanged path);
  with Mlx linked it returns an adapter that forwards to the engine holding the model and listens on both.
  `engineFor(id, loadOpts)` picks; `ensureLoaded` releases the other engine (awaited) before loading; an MLX
  load failure sets `_mlxOff[id]` and loads the GGUF.
- `maik-engine.js`: "Faster iPhone engine (Labs)" row under Advanced (`mlxRowHTML`, `data-me-mlx`).
- `local-plugins/capacitor-mlx`: LINKED (package.json + CapApp-SPM) since the owner's phase 4 call; the app
  is on iOS 17.0 for it (every iPhone `IPHONEOS_DEPLOYMENT_TARGET` must stay >= 17 or `cap sync` writes
  `.v16` back into CapApp-SPM). Pins (2026-10-03): the drmanojkurmana forks, branch `stewardmd-ios27`: mlx-swift-lm `7354dce`
  (Layr-Labs `9f70e68` + repoint of mlx-swift), mlx-swift `757b0a0` (Layr-Labs `0f4fe40` + a port of
  ml-explore/mlx-swift `ab924c8` that stops Cmlx compiling `cpu/jit_compiler.cpp`, whose `std::system`
  the Xcode 27.2 iOS SDK rejects; dead code on iOS). Both pins must match. DEBUG self-benchmark
  marker `Documents/maik-mlx-selftest`. Uncompiled as of writing; package-lock.json not yet regenerated.
- Labs switch: "Faster iPhone engine (Labs)" under Advanced (`data-me-mlx="toggle"`), shown when
  `SMD_MAIK_MODELS.mlxAvailable()` (iPhone + Mlx plugin). No background grace on MLX by design (GPU work is
  refused in the background); no MTP drafter yet.
- Gotcha: the live progress patcher unsubscribes when an emitted id has no `[data-me-status]` element, so the
  MLX row carries hidden status hooks for every small MLX file. `rerender()` now ignores a detached section
  (a delete emits before its promise settles, and the patcher has already redrawn).

## MaiK Lite reads the clinical protocols (2026-10-02, branch maik-lite-quality-1002)
Bench (`scripts/bench-maik-lite-retrieval.mjs --router real`, real book): key points in Lite's evidence
**63.4% -> 76.7%**, fully covered **19 -> 29** of 54, zero-key-point questions 5 -> 3.
- **Protocols as evidence:** a treatment question's first curated passage is the matching
  `kb/clinical-protocols/index.json` summary (253 protocols, shipped in the app bundle, loaded once by
  `loadProtocols()`). `protocolFor()` matches the router's disease (or, with no router match, a 6+
  letter protocol name in the question) against title and aliases; a child question prefers the
  paediatric protocol, India counterparts win ties. Septic shock 1 -> 4/4, acute diarrhoea 0 -> 3/3,
  pre-eclampsia 0 -> 3/4, CAP 1 -> 3/3, malaria 1 -> 3/3.
- **Infective regimens** (no `steps`, only dosing lines; 140 files) now make a regimen passage too.
- **Management first:** on a treatment question the curated notes are re-ordered sentence by sentence.
  No regex lookbehind (an older iOS WebView rejects the file; test/maik-lite-metatalk guards it).
- **Index rows dropped:** the book's back-of-book index ("990, 991t, 2322-2323") won evidence slots.
- `TREAT_Q` adds slow / prevent / progression / approach / control / Rx; `isChildQ` reads an age only
  under 18 years or a weight under 40 kg ("a 50 year old man" had been a child).
- With a protocol or regimen leading, the evidence is book #1 + two curated passages (same 3 x 700 cap).
- Still zero: child paracetamol dose, tramadol with sertraline, the unnamed heart-failure vignette (drug
  questions belong to the Drug Index path). `LITE_DEBUG=<case id>` prints a case's package + evidence.


## Topic chip from a Knowledge page (2026-10-04, branch `kb-nav-askmaik`)
`window.SMD_askMaikTopic(id, name)` = `openAskAi("", {topic})`: sets `_maikPin = {id, name}` (outer scope,
survives a sheet reopen; cleared by the chip's x or a new thread) and `_maikTopic` to the disease, Research off.
Composer: `#maikTopicBar` ("About: <name>", `#maikTopicX`, button group `[data-maik-tmode]` (aria-pressed) Ask / Research;
Research only with `researchModeAvail()`), painted by `maikPaintTopic()` (also from `setResearchMode`).
Research seeds the input with the disease name and uses the existing Evidence Review path (cloud; on a
local engine the existing "Answering on-device" fallback). Ask: `maikPinScope(q)` runs after Edge Layer 0,
follow-ups and the casual/calculator routes; a clinical question becomes `<disease>: <q>` (unless it already
names it) with retrieval `<disease> <q>`, through `runClinical`, so the chosen engine and hard-local policy
apply unchanged. A question about a DIFFERENT disease the KB resolves confidently is not forced onto the chip.

## MaiK Lite value questions (2026-10-04, branch maik-lite-ontopic)
iPhone, OTA v177: "normal adult potassium range?" grounded on a DIALYSATE passage and Lite said the range was "not given in the evidence"; Pixel: "INR target mechanical mitral valve" said 2.0-3.0. Root cause is retrieval: the book (Harrison's) has NO adult serum potassium reference range, and its "target INR of 2.5-3.5" passage (row 9950) was pushed out of the 12-passage pool by the expansion term "valve". `neo:ref` (data/neo/ref-values.json) is neonatal only (K 3.3-5.4, days 1-3), so it is not adult evidence; StewardMD has no adult normal-values table. Fix (`maik-local.js` `VALUE_Q` / `statesValue`): a normal/reference/target question also searches its own words, passages with a sentence naming the asked thing beside a figure and a range/target word lead, and with none the question goes ungrounded (model knowledge) with "Not checked against the StewardMD Knowledge Base." appended; `NO_COVERAGE` now catches "is given / stated / specified in the evidence". Bench (`--router real`): the 54 old questions unchanged at 86.7% / 38 full; L-62 (INR) 1/3 -> 3/3; L-61 (potassium) has no evidence by design. Pixel had `smd_maik_rag_linked` "0" (book unlinked), where retrieval cannot help. Test: `test/maik-lite-value-q.test.mjs`.


Update 2026-10-04 (branch `adult-normal-values`): StewardMD now HAS an adult table ([[Adult Normal Values]]). `refEvidence(pkg)` puts the asked analyte's rows first in the evidence for a non-neonatal `VALUE_Q` question, and `sourceLine(grounding)` names the table's sources instead of the KB line, so "normal adult potassium range?" answers 3.5-5.2 mmol/L (RCPA) / 3.5-5.0 mEq/L (ABIM) with the source. A value the table does not hold still goes ungrounded with NOT_CHECKED. Test: `test/adult-ref.test.mjs`.

## Scheme and ICD lookups (2026-10-04, branch maik-conv5-fixes)
"What is the arogyasri code for pancreatitis" got an ICD list (Edge ICD cue "code for"), and on the
second ask the codedb path listed Nagaland/Himachal at "Rs 0". Now a scheme ask goes to
`SMD_MAIK_ENGINE.schemeLookup` filtered to the named scheme's states (Aarogyasri = AP + Telangana, labelled);
an unnamed ask prefers the profile state (`smd_profile_cache:<uid>.state`); a named scheme with no
package says so instead of falling through to a model. See [[StewardMD Edge]] and [[Government Health Schemes]].
The garbled "Ma c au d a ca." line was not reproduced: the stream patch + markdown keep every character
(asserted in `test/run-maik-conv5.mjs`), and line 7 no longer reaches a model at all.

## "KB only" renamed "MaiK Edge" (owner, 2026-10-04, branch `maik-edge-engine`)
The `rag` engine shows as **MaiK Edge** everywhere (picker row, header chip, footer `discLabel`, Settings
"Who answers", the KB-miss notice, the `kb-only` error message). The pref value stays `rag`, so saved choices
and analytics are unchanged. It is the free, offline, no-paid-AI mode: Edge's on-device router
(`SMD_EDGE.rules` + `SMD_EDGE.route` in `maikSendRest`, not engine-gated) opens the right tool, calculator,
drug, ICD or Knowledge page, and the KB answers the rest. It never calls a cloud AI or writes long answers.
Edge runs on Settings > MaiK > "Edge engine" (`smd_edge_engine`: Needle, FunctionGemma, Rules only); the picker
row shows "Engine: <name>" under its description. `smd_edge` "0" brings back the old "KB only" name and copy.
Helpers: `SMD_MAIK_ENGINE.ragLabel()`, `edgeEngineLabel()`. The picker overlay mounts on `<body>`, outside
`#maikSheet`, so it never got the dark tokens; `body.dark #maikModelPicker` (home.js) now carries them.


## MaiK AI mark: the "Ask MaiK" icon (owner, 2026-10-09 evening, branch `feat/prep-maik-chat`)
The owner's new MaiK AI logo (white geometric M of two chevron brackets, a four-point star, small teal "AI" lower
right) is still being finalised, so it lives in ONE file: `assets/maik-ai-mark.svg`. It was traced from the owner's
raster JPGs (IMG_2666/2670/2672/2673/2675/2676; they have a fake checkerboard background and are not used directly).
- Symbols (viewBox 0 0 100 100): `mkai-full` (with "AI", 28 px and up), `mkai-mark` (no "AI", small sizes),
  `mkai-tile` (dark teal app-icon tile, 40 px and up), `mkai-tile-mark` (the tile without "AI"); `mkai-m` (the M and
  the star) and `mkai-tile-bg-s` are shared parts. M and star = currentColor; "AI" = `--mkai-accent`; fills are inline
  styles so icon CSS that strokes or unfills every svg (Home badges, search rows) cannot repaint it.
- `maik-ai-mark.js` (loaded before home.js; `SMD_MAIK_MARK.html(variant, { size, cls, color, title })`) fetches the
  SVG once and injects it as a zero-size inline sprite (never display:none: Chrome drops its gradients); icons are
  `<svg><use href="#mkai-..."/></svg>`. `scripts/build-www.sh` copies the file into the native bundle.
- **To swap in the final artwork:** replace the shapes inside the symbols of `assets/maik-ai-mark.svg`, keep the ids and
  the viewBox, bump `?v=` in `maik-ai-mark.js` URL. Nothing else changes. Visual checks:
  `test/maik-ai-mark-preview.html`, `test/maik-ai-mark-badge-preview.html` (serve with `node test/serve.mjs . 8799`).
- Used on: PrepNucleus Ask MaiK buttons (answer, review, lesson step, flashcard), the Ask sheet headers and MaiK's chat
  avatars (prep.js, prep-ask.js, prep-flash.js, prep-lessons.js, prep-teacher.js, the MaiK line after a set), the
  Home "Ask MaiK" tile (home.js `ANIM_ICON.maikai`), search's "Ask MaiK about ..." row, SURGX, CliniX (step and viva),
  OPD assessment and Thorex "Ask MaiK" banners, ICU "Ask MaiK about this patient", Ophthalmós, the specialty shell
  (Tokós, Narkē), Workspaces point-of-care, Knowledge reader (reasoning.js), Ward pharmacy verdict.
- NOT used (owner): the MaiK logo inside the main MaiK assistant (home.js maikShellHTML, maik-logo*.png) and the
  footer MaiKnowledge logo (`.v4-maik-logo`). `test/prep-ask-chat.test.mjs` guards both.
- **Owner review 2026-10-10:** the plain mark is approved only at small sizes; `html()` renders `mkai-tile` for any
  plain mark ("full", "mark", "auto") above 48 px. `mkai-tile-mark` was removed from the SVG; "tile-mark" is an alias of
  "tile". So the Ask sheet headers (44, 36 px) and chat avatars (28 to 34 px) all show `mkai-tile`.
- **"MaiK" wordmark in Ask MaiK labels (owner, 2026-10-10):** every visible "Ask MaiK" label above draws the word MaiK in
  the owner's lettering (symbol `mkai-word`); "Ask" and the rest stay in the app font. `SMD_MAIK_MARK.label(htmlSafeText)`
  wraps the text in one `span.mkai-l` (so a flex button still sees one label), replaces each standalone "MaiK" (not
  MaiKnowledge, Hindi labels too) with `word()`, and joins "Ask" to it with `&nbsp;`. `word()` = an em-sized svg
  (`<use href="#mkai-word">`, 0.75 em tall, width from the symbol's own viewBox via `--mkai-wr`, baseline aligned) plus
  the text "MaiK", visually hidden only once the sprite holds `mkai-word` (`html.mkai-wok`); until then, or offline
  without the file, the plain text shows: never an empty gap. Screen readers, find and copy read "Ask MaiK".
  Not applied to the main assistant (its bottom-nav "Ask Maik", composer, logo) or the footer logo.
- `window.SMD_askMaikHandoff({ topic, prefill })` (home.js): opens MaiK with a topic chip and the text typed in; used by
  PrepNucleus Ask MaiK's hand-off after 10 messages.

## Bottom-nav Ask Maik tab: the MaiK star mark as a glowing orb (2026-10-09/10)
The centre `rnav-tab-maik` button in `home.js` shows `maik-ai-mark.png` (the M + four-point star from the
owner's "MaiK AI" logo, white, no text and no "AI" badge, 192x186) instead of the `auto_awesome` glyph. The
`.rds-icon.rnav-maik-mark` rules in `redesign-system.css` make it a lit 3D teal sphere with a breathing halo
(`smdMaikOrbGlow`), a glint sweep (`smdMaikOrbGlint`) and a glowing mark, in both themes; reduced motion
drops the animation. Test: `test/run-maik-tab-ui.mjs` (screenshots in /tmp/stewardmd-maiktab).
The older v3 tab bars (`v3-tab`, `svg("ai")`) were left as they were.

## Stop ends every orb; orphaned orbs are cleared (2026-10-10)
Owner screenshot: two "Searching StewardMD knowledge" orbs spinning for minutes and Stop doing nothing.
`_maikStop` is ONE slot (the latest turn; `maikSetSendMode(false)` nulls it), and a bubble restored from a
saved thread after its turn died (reload, OTA, crash) has no turn behind it. Now `_maikLiveGens` maps each
clinical turn's `data-mg` id to `{stop, done}`; `maikStopNow` stops all of them and then
`maikSweepOrphans(true)` replaces any leftover `.maik-buffer` with "Stopped."; `maikRestoreThread` calls
`maikSweepOrphans(false)`, which clears only orbs with no live turn ("This answer was interrupted").
`thinking-orbs.js` stops its rAF loop once the canvas is detached. Test: `test/run-maik-stop-ui.mjs`.

## Headless test gotcha: AI consent (2026-10-10)
A fresh browser profile has no AI consent, so `privacy.js guardAI()` holds every `SMD_AI.explain*` call
waiting on the consent tick (no request is ever made). Seed `smd_consent_guest` with `consentAcceptedAt` +
`clinicalAuthorityConfirmedAt`, and set `window.AI_PROXY='/api/ai'` on localhost.

## Pro daily allowance + lapsed-token retry (2026-10-10)
Pro: 20,000 MaiK tokens a day (`MAIK_PRO_DAILY_TOKENS`), owners exempt, reason `pro-daily-tokens`. A quota refusal of a
call sent without the sign-in token is retried once with `SMD_IDTOKEN_REFRESH` (id-token.js). The notice shows the
server's message plus "Limit: <reason>". See Decisions 2026-10-10. Tests: `test/maik-pro-daily-tokens.test.mjs`,
`test/run-maik-quota-ui.mjs`.
Admin control (same day): app-wide value in AI control ("Pro: MaiK tokens per day", KV `ai:pro-daily-tokens`,
`GET/POST /api/ai/admin/pro-tokens`, with a cost line from the live model's rates); per account in User control
("MaiK tokens per day (Pro)": number, Unlimited, Use app-wide; KV `ai:utok:<email>`, -1 = unlimited,
`POST /api/ai/admin/user-tokens`; `userDetail().proTokens` shows today's use). Per account beats app-wide beats
`MAIK_PRO_DAILY_TOKENS`. For a signed-in Pro account the allowance also replaces the generic 200k/day
`MAIK_DAILY_TOKEN_LIMIT`, so Unlimited is unlimited per day (the monthly budget still applies).

## AI Usage screen shows the Pro daily allowance (2026-10-10)
Owner gave an account 60k in User control and the app's AI Usage sheet still showed only the wallet ("MaiK Tokens left
0", from purchased credits) and per-module limits. `GET /api/ai/usage` now returns `proTokens` (`proDailyTokensView` in
`functions/_usage.js`: this account's number > app-wide > default, -1/owner = unlimited, `null` for guests and non-Pro) and
`home.js renderAiUsage` draws "Daily MaiK tokens: 56k of 60k left today" with a bar. The wallet is a separate balance of
bought MaiK Tokens (cost based) and is unchanged. Tests: `test/maik-pro-daily-tokens.test.mjs`, `test/run-aiusage-ui.mjs`
(11 older checks in it already fail on main, unrelated).

## Cut-short answers and a Know more that repeats (2026-10-10)
Owner screenshots: MaiK Cloud answered "differential diagnosis for organophosphate poisoning" and the text stopped at
"| Diagnosis/Option | Distinguishing Features"; Know more then restated the opening and stopped at the same place.
Root cause NOT confirmed (no live access): candidates are the model's finishReason (MAX_TOKENS, a SAFETY / RECITATION
filter) or a STOP that ends mid-table. The handler never looked at finishReason. Now (`functions/_maik_finish.js`, wired in
the explain non-stream path): any non-STOP finish, or a text that ends mid-table (`looksCutOff`), is retried ONCE
(temperature 0.7; double the budget for MAX_TOKENS) and the better attempt kept (`betterAttempt`); if it is still cut the
response carries `cutShort: true` (also on the SSE done event) and the sheet adds "This answer was cut short. Tap
Regenerate". A tier-2 answer has its restated opening paragraphs removed (`dropRepeatedLead`, server and `maikDropRepeatedLead`
in home.js), and the tier-2 prompt says to start with new content. The server logs `[MaiK cut] finishReason=...` (no
content) so Cloudflare logs now show which it is. Tests: `test/maik-finish.test.mjs`, `test/run-maik-knowmore-ui.mjs`.

## One unit: MaiK Tokens (2026-10-10, AI Usage redesign)
Owner: "It's so confusing. Keep single MaiK Tokens, show weekly and per day tokens left. 300000 per month for Pro and 20K
per day, reset every night ... no mention of Gemini anywhere."
- **Unit:** MaiK Token = the counter the server enforces (`maik:u:<id>:<IST day>` and `maik:m:<id>:<month>` tokens). The cost-based
  wallet "MT" (2,000 per rupee, rate card, per-1,000 prices) is gone from the screen; it was inert anyway (`AI_COST_CAP_ON` off).
- **Allowances:** Pro = 20,000 a day (`MAIK_PRO_DAILY_TOKENS`, AI control, per account) and 300,000 a month
  (`_aibudget.js roleAllowance`: Pro and physician both 300,000; env `BUDGET_PRO_TOKENS` / `BUDGET_PROMAX_TOKENS`; per account
  `aiCapTokens` in User control). The cap cache key is now `maik:budget:v2:<uid>` so accounts cached at 1M/3M re-read. Owners unlimited.
  Reaching the month limit says "used this month's 300,000 MaiK Tokens, renew on the 1st".
- **Screen:** `GET /api/ai/usage` returns `allowance` from `allowanceView` (`functions/_usage.js`): plan, day {limit,used},
  week {used, last 7 IST days}, month {limit,used}, reset times. `home.js renderAiUsage`: big "MaiK Tokens left today" with
  "of 20,000, resets every night at midnight", then used today / used this week / left this month, then used today by feature
  (request counts). A free account leads with its month and gets "Upgrade to Pro". Older servers still send `proTokens`.
- **No model names in the app:** removed from the usage rate card (gone), `voice.js` diagnostics, `fundx.js` setting text, the in-app
  privacy blurb (`index.html`), `privacy.html`, `terms.html`, `privacy-config.js` (now "Google Cloud Vertex AI": the processor stays
  disclosed, as the privacy policy requires). Internal names (provider ids, `model` metadata inside prep JSON) are not shown.
- Tests: `test/run-aiusage-ui.mjs` (rewritten), `test/maik-pro-daily-tokens.test.mjs`, `test/ai-budget-tiers.test.mjs`.

## Sheet motion, calmer answer footer, figures that match the question (2026-11-14)
Owner screenshots: the sheet slid up square-edged, the footer under an answer was "so overwhelming" (5
wrapped refine chips, a filled Rx chip, Research, a 4-button text row, "Was this helpful? Yes No"), and
"how to treat organophosphate poisoning" showed a PMC review's literature-search table where Gemini
showed the management algorithm.
- **Motion**: `#maikSheet` and `#maikScrim` carry `data-own-motion`, so `dialog-motion.js` leaves them
  alone; the motion is CSS in `maik-polish.css`. Open: transform .52s `cubic-bezier(.32,.72,0,1)` (iOS
  sheet curve), top corners 28px while travelling, squaring off at .3s. Close: .34s accelerating, corners
  round again; `close()` removes the node at 380ms and destroys the aurora only then (it used to go white
  at the start of the slide). `void sheet.offsetHeight` before `.on` so the roll-up always transitions.
  Header drag rounds the corners with the drag and, on release, the CSS transition carries it from the
  finger. Reduced motion: an opacity fade. Headless screenshots land late; pause
  `getAnimations()` at a `currentTime` to see a frame.
- **Footer**: refine chips are one sideways-scrolling line (edge fade), wrapping again only while a
  factor is typed (`:has([data-maik-inline])`). Rx + Research share `.maik-next` (quiet outline pills;
  Send stays the only filled control); Rx says "Prescribe from this" on a treatment answer. Actions are
  icons (`maikActIcon`, `MAIK_ACT_IC`): copy, regenerate, edit, save, then thumbs; the word stays as
  `.maik-sr` text so `maikRewire()` (matches on the label) works unchanged, and it upgrades old saved
  threads' word buttons to icons. "Was this helpful?" is gone; `.maik-fb-q` only speaks after a vote.
- **Figures** (`functions/_figures.js`): `NOT_CLINICAL` drops search-strategy / PRISMA / study-flow /
  baseline / forest-plot figures before scoring. The client sends `intent=manage|workup` from the
  question (`maikFigIntent`); the server searches "<topic> management algorithm" / "diagnostic algorithm"
  and adds +3 to a figure whose text matches. Each figure now carries its own `caption`, shown in italics
  under the picture. When no diagram came from plain reads and some pages refused (403, non-HTML, error,
  zero `<img>`), ONE TinyFish Fetch call renders those pages (`format:"html"`, `image_links:true`) and
  they are re-picked. TinyFish has no image search (docs, 2026-11-14). The phone also drops any figure
  under 240 x 140 real pixels (site badges, icons).
Tests: `test/maik-figures.test.mjs` (+4), `run-maik-convo-fixes-ui.mjs`, `run-maik-audit-b-ui.mjs`.
- **Welcome list** (same day, owner markup): `appearance.css` paints every `.maik-card` as its own glass
  card with !important (liquid / frosted / tinted3d / blend) inside the grouped `.maik-cards`, so the
  three rows read as stacked cards with uneven seams. On the phone the group now carries the material
  once and the rows are flat with an inset hairline (`:not(#_)` + !important to outrank the themes);
  iPad keeps its three-column cards.
- **Welcome icons** (same day, "AI slop icons"): the tinted tiles with a pulse line, a generic book and a
  paperclip-looking pill are now drawn line icons in the accent with no tile: stethoscope (assess), open
  book with text lines (cited answer), capsule (Drug Index). `MK.cAssess / cKnow / cDrug` in home.js.

## GOTCHA - composer mic (Ask MaiK) after a pause, and a Clinical start that never comes (2026-11-28)
- **iOS restarts the Fast transcript after a pause.** SFSpeechRecognizer's next `partialResults` carries
  only the new sentence, so writing it straight into the box wiped the first sentence. `transcribe()` in
  `native-bridge.js` now folds partials through the pure `stitchSegments()` (new segment = under 60% of the
  live one's length AND a different first word or a 1.2 s gap). Every Fast caller gets this, not just MaiK.
  Tests: `test/speech-segment-stitch.test.mjs`.
- **Clinical (Whisper) could pulse teal for 15 s+ with no text.** `scStart()` in `home.js` now shows the
  state in the composer placeholder (Preparing / Downloading N% / Listening / Transcribing) and, if Clinical
  has not reached the mic in 8 s and no download is under way, cancels it (`SMD_NATIVE.cancelWhisper()`,
  which now bumps the session token so a pending model check cannot start the mic later) and falls back to
  Fast. `recGen` drops late callbacks from the replaced session. UI test: `test/run-maik-mic-reset-ui.mjs`.

## History in IndexedDB + opt-in encrypted backup of the latest 10 (2026-12-07)
Owner: "Save latest 10 on server too", "Rest indexed as you said", "Give the user option in settings".
- **Store**: `maik-store.js` (`window.SMD_MKSTORE`, loaded before the home bundle). Conversations (index
  `smd_maik_convos_<acct>`, html `smd_maik_convh_<acct>_<id>`), the open thread (`smd_maik_thread_<acct>`) and saved
  answers (`smd_maik_saved_<acct>`) live in IndexedDB `smd_maik`/`kv` under the same key strings. About me, the active
  id and the route cache stay in localStorage. Small keys are read into memory at start (`get` is synchronous); the
  html keys are only listed and read with `getAsync` when a conversation is opened (`maikConvHtmlAsync`).
- **Migration**: every start moves those keys from localStorage to IDB and removes them only after the transaction
  commits. A key written straight to localStorage later (older code, old tests) is adopted on the next `get`.
- **Before ready**: reads fall back to localStorage/pending writes; read-modify-write paths (`maikUpsertConv`, saved
  answers save/delete, conversation delete) wait with `whenReady` so an index is never rebuilt from nothing.
- **Sign-out**: `maikWipeAccount` calls `SMD_MKSTORE.wipe(rules)`. signout-fix.js reloads right after the event, which
  can abort an IDB transaction, so the rules are written to localStorage `smd_maik_wipe` first and finished at the
  next start. Erase all data / account delete (`smdWipeLocalData`) wipes every account's MaiK keys the same way.
- **Kill switch**: localStorage `smd_maik_idb = "0"`: back to localStorage, and whatever is in IDB is copied back (what
  fits; the rest stays in IDB). A failed IDB write fires `smd-mkstore-error` and home toasts once a minute.
- **Backup** (`maik-backup.js`, `window.SMD_MAIK_BACKUP`; server `functions/api/maik/backup/[[path]].js`): OFF by
  default. Settings > Preferences "Back up MaiK history" (needs sign-in). On: the newest 10 conversations, encrypted
  on the phone (AES-GCM, HKDF(uid, server salt, "maik-backup-v1"), the prep-sync model and its stated limits), one
  blob per user in D1 `maik_backup` (PREP_ARENA_DB; the endpoint creates the table; migration 0010 for the record),
  1 MB cap (the oldest are left out to fit). Requests (cost): one GET per launch (PUT only if the phone has something new), then one PUT for a session's changes when the app goes to the background or at most every 10 min, none when unchanged; off sends nothing.
  Merge: newer ts wins, server-only conversations are restored (new phone, reinstall), deletions travel as 180-day
  tombstones. Off: DELETE (retried next start if offline). Account delete purges the row (`purgeUserData`).
  The MaiK list footer says "never leaves your phone" only while the backup is off.
- Tests: `test/run-maik-idb-ui.mjs` (32 checks, both phones against a fake server), `test/maik-backup.test.mjs`,
  `test/maik-backup-route.test.mjs`. Old UI tests that read these keys from localStorage now read `SMD_MKSTORE`.
- Numbers (Playwright, 4x CPU, 20 conversations / 3.3 MB): localStorage use 3.3 MB -> 0; store ready in the
  background at 4.1-4.5 s after navigation (app boot dominates; nothing waits on it); opening a conversation 32-94 ms
  (async IDB read) vs under 1 ms from localStorage; 8 MB of history saves and reloads (localStorage throws at that size).

## Zero-cost grounding check ([[FreeCheck]], owner decision 2026-12-09, ships ON)
- Replaced dead `env.AI` reranker and embedding check in `functions/api/ai/[[path]].js` with synchronous `lexicalRank` and pure-JS `freeCheckAnswer` (`kb/ai/maik-freecheck.js` + `kb/ai/maik-freecheck-data.js`, < 5 ms for 2,000 words).
- `reasoning.js` passes `unsupported` from `/explain` JSON and SSE `done` events (native XHR and ReadableStream). `home.js` (`maikRenderAnswer` and `Know more` detail) and `reasoning.js` (`maikCompose`) show one quiet `.maik-verify.maik-freecheck` line: `Not found in the cited sources: <items>. Check before use.` Never blocks or rewrites the answer.
- Kill switches: client `smd_maik_freecheck="0"` (`?freecheck=0`), server `MAIK_FREECHECK="0"` / `MAIK_VERIFY="0"`. Tests: `test/maik-freecheck.test.mjs`, `test/run-maik-freecheck-ui.mjs`.

## Answer effort tiers ([[MaiK Effort Tiers]], owner decision 2026-12-09, ships ON)
- Three-way effort control (`#maikEffortBar`: `Low` / `Medium` / `High`) in `.maik-cmp` (`home.js`, `maik-polish.css`), synced with `#maikLen` / `depth` (`brief` -> Low = Runware `openai:gpt@6-luna`, `normal` -> Medium = `gemini-3.1-flash-lite`, `detailed` -> High = `gemini-3.8-flash`).
- High is subscriber-only and capped at 2/day in KV; after 2, answers at Medium with one quiet `.maik-tiernote` line (`Daily Detailed limit (2 per day) reached. Answered as Balanced.`).
- Kill switches: client `smd_maik_aitiers="0"` (`?aitiers=0`), server `MAIK_EFFORT_TIERS="0"`. Tests: `test/ai-effort-tiers.test.mjs`, `test/maik-effort-tiers-client.test.mjs`, `test/run-maik-effort-tiers-ui.mjs`.

## Rust book search on Android (2026-12-13)
- `local-plugins/capacitor-maik-book/android/`: Java plugin `MaikBook` (same JS surface as iOS: open/search/rows/openVec/vecSearch/close, results as `{json}`) over JNI exports in `rust/maik-book/src/android.rs` (feature `jni`). Registered in `MainActivity` and the capacitor gradle files.
- `libmaik_book.so` (arm64-v8a, armeabi-v7a, x86_64, 16 KB pages) is COMMITTED in the plugin's `jniLibs`, built by `.github/workflows/maik-book-android.yml` (runner NDK, `scripts/build-maik-book-android.sh`) on push to a claude/ branch or by hand; the container has no NDK.
- `kb/ai/maik-lite-kb-store.js`: `NATIVE` on Android only when the plugin exists (new Android build). Old Android builds keep the WebView book. A Rust open failure on Android falls back to the WebView build for that session; a library that cannot load sets `smd_maik_book_native_off`="1" for good. `smd_maik_book_native_android`="0" switches it off. iOS unchanged.
- Native code: reaches phones only with a new Android app build, not OTA. Tests: `test/maik-book-android-jni.test.mjs` (real Java class on a desktop JVM vs JS Book and the iOS C path), `test/maik-kb-guide1.test.mjs` (selection + fallback). Not yet run on a real Android phone.


## Clinical Kompact V1 on-device pack (owner decision 2026-12-16)
- `maik-models.js` `clinical-kompact-v1`: StewardMD fine-tune of MedGemma 1.5 4B (run grpo-rag-full), Q4_K_M, 2.49 GB, R2
  `stewardmd-models/maik/clinical-kompact-v1-Q4_K_M.gguf`. Added beside MAiK Clinical Compact, which is unchanged. Text only, no MLX build.
  Like MAiK Clinical it turns the guideline book on by itself (rule in BOTH `maik-engine.js` guideBookOn and `maik-lite-kb-store.js` guideOn).
- Mac tests of the Q4 file: 77.6% on 539 guideline questions with book notes (69.9% before the notes training round), 68.4% on
  933 questions without notes (68.5% before). Not yet measured on a phone.
- wrangler caps `r2 object put` at 300 MiB; bigger files go up as 40 MB multipart parts through a remote R2 binding.

## Clinical Kompact V1 phone faults and fixes (iPhone 15 Pro, 2026-12-16, branch maik-kompact-convo)
Ward-round test through the real chat box over USB. Faults and where each is fixed:
- "Per standard international guidelines" opener: training habit (a fifth of the rows). `dropOpener()` in maik-local.js; a named guideline (NICE 2024) stays.
- One paragraph: the model ignores layout rules in the system prompt but follows named headings after the question. `outlineFor()` (pack flag `outline`), only with book passages: from memory, long answers invented doses (hyperkalaemia "insulin 10 U/kg"). `breakUp()` is the net for a block of 4 or more sentences.
- Lost topic: "indetail" read as a new subject. `maikDeslang()` / `unglue()`; "if not improving", "he is allergic to" now continue; a Knowledge Base card sets the topic.
- Wrong dose with no warning while the book switch was off (magnesium 4 g for asthma). An unchecked dose is now removed (book on) or carries a warning (book off).
- "dose of magnesium" after asthma opened the supplement label. `drug-dose.js covers()`: the label must list that use, else the book answers.
- Heat: "Stopped early" note sat inside the medical text and hid a half-written line. `STOPPED_HOT`, `dropHalfLine()`. Serious heat = about 2 words a second, so a warm phone gets 4 to 6 bullets.
Open: the model itself should be retrained on chat-style, multi-turn answers; these are app-side fixes.

### Card answers (2026-12-16, same branch, inert until the card data ships)
`maik-cards.js`: a plain disease question ("scrub typhus", "treatment?", "tell me in detail") is laid out from its checked encyclopedia card, with
headings, bold, bullets and book names. No model run: about 10 ms, works on a hot phone. Anything narrower returns null and the model answers.
Data = `kb/cards/` (names.json + 64 shards, 16 MB, 5.4 MB zipped) built by medgemma-train `lookup/enc_pack.py`; NOT in the repo yet (owner yes needed).
No data, or the book switch off = old behaviour. Why not let the model draw dose tables: asked for one it invented total-body irradiation and
laryngectomy for nasopharyngeal carcinoma.

### Card answers: protocols first (2026-12-16)
- `maik-cards.js` answers a plain disease question without the model. Order: clinical protocol (`kb/clinical-protocols/<id>.json`, steps plus drug and dose table), then encyclopedia card (`kb/cards/NN.json`), then the book and model.
- `kb/cards/protocols.json` is hand-written: protocol id to the names that open it. Its `_book` list holds emergencies with no protocol whose card treatment is too thin; those go to the book and model. Add a protocol for one, then move its names out of `_book`.
- Why: the cards' emergency treatment had holes (hyperkalaemia without insulin, DKA with insulin listed before fluids). A card with no first-line treatment never answers a treatment question.
- The protocols are `ai_drafted`; clinician review is pending (shown inside Reference, see below).
- The chat keeps the last question at the top while the answer streams; there is no "Show more" fold (`test/run-maik-answer-start-ui.mjs`).

## Follow-ups and the list under an answer (2026-12-17)
- The topic of a chat changes only when a question names its own disease. "reaction to it?", "when to start potassium" and "what next" keep the earlier one
  (`maikCanonTopic` + `SMD_MAIK_CARDS.disease` + `continues()`); `maikResolveFollowup` no longer turns the topic into "next steps for X" or "antibiotics for X".
  `pkg.asked` carries the typed words, so "treatment" late in a chat opens the protocol. Test: `test/run-maik-long-chat-ui.mjs` (4 long chats on the real screen).
- Reference, KB page, prescription and web research are rows of one list (`.maik-next`). Card answers return `refs` (full book names, `BOOKS` in `maik-cards.js`); the text has
  no source line and no "by AI" line (owner: never show it). A protocol not yet clinician-reviewed says so as the last line inside Reference.
- The Reference list has class `smd-books-keep`: without it `emoji-icons.js` (smd_nobooks) replaces the real books with a fixed "Harrison, Oxford, Davidson" line.

- **Sheets:** `maik-proof.js` draws every heading as a sheet for every engine; a plain bullet list becomes "Key points"; the model's own points sit under "From MaiK's own knowledge". Visible wording is always "Knowledge Base", never "book".
- **Related clinical figures** (`kb/ai/maik-figs.js` `aboutTest`): the figure's title must name the disease asked (or the chat's topic on a follow-up); children's, pregnancy and single-site figures need the question to say so; a treatment question gets a treatment figure. Nothing fits = no strip. The online strip (`functions/_figures.js`) needs two thirds of the topic words.
- **Model test on the Mac:** `~/medgemma-train/chat/bench.mjs` runs 100 synthetic chats through `maik-cards.js` + `maik-local.js` with the real model on port 8090.

**How-to-explain follow-ups (2026-12-17).** "Not very naive in medical terms" or "I mean the same topic" carries no new subject: `maikResolveFollowup` asks the held topic again in that style, `maikCanonTopic` drops a trailing "explain simply" from the topic, the server history header tells the model never to define the message's own words, and offline uses `SMD_MAIK_CARDS.how()`.

**Pages cut mid-dose and runaway lists (2026-12-17).** Encyclopedia treatment rows reached the on-phone model as raw `{"line","what","source"}` text sliced at 700 characters: 40% of treatment pages ended mid-treatment and the model invented the rest (atropine "2 mg, then 4 mg ..." into billions). `cleanPassage` now writes rows as plain text, `promptText`/`cutAt` drop source names and end at a finished statement, and `isLooping`/`cutRunaway` stop and remove a runaway line.

**The claim check broke tables and headings (2026-12-17).** `groundAnswer` (kb/ai/maik-grounding.js) split every line into claims, so `## ` marks were stripped, a table's header row was moved out as an unsupported claim and `[n]` landed outside the row. Headings and table rows are now parsed as layout: a row is checked as one claim, a wrong dose in a row or heading is still caught, and a heading or table left empty is removed. Replayed on 510 saved answers: headings kept 38 of 253 -> 251, whole tables 0 of 28 -> 25.

### Guideline library: 3 better pages (2026-12-18, branch maik-lean-pages)
- `rerankPassages` with `mixed` (guideline library + meaning search): keeps the order both searches agreed on, limits by the full heading (the part before ">" is a whole source there), and keeps a top-5 page found by BOTH searches even without the topic word. Answer page among 5: 58.5% to 70.2%.
- Pages per question 5 to 3, each cut by `trimToQuestion` to at most 900 characters. 539-question exam with the phone's own search and the shipped model: before 76.1%, 3 pages 79.0%, 4 pages 78.5%, 5 pages 77.4% (3 pages against before: won 56, lost 40, p=0.125, so not proven better). Reading length is about the same as before (762 against 755 tokens).
- Dropping reference-list pages from the search did not help the exam. Rewriting pages as facts and adding search questions to pages did not help either.
- `kb/ai/maik-figs.js`: in a chat, a figure must match the kind of question asked, or none is shown.
- Earlier 77.6% for this model came from a stronger search (with a reranker model) that the phone does not have. Compare phone changes with 76.1%.
- **Kidney follow-up (2026-12-18, flag `smd_maik_kidney`, "0" turns it off):** "he also has CKD" inside a protocol chat is answered by `composeKidney` in `maik-cards.js`: that protocol's own kidney lines and whole drug rows, word for word, no model. A protocol with none says so and names no drug. Spelling the question out for the model was tried first and gave unsafe advice (avoid salbutamol in asthma, avoid penicillin in leptospirosis). `drug-dose.js` renal data is online-only, so it cannot help offline. Other added illnesses still go to the model. Tests: `test/maik-cards-kidney.test.mjs`.
- **Mistakes and referral follow-ups (2026-12-18):** "what mistakes should I avoid" lays out the protocol's pitfalls section; "when do I refer" lays out its referral, ICU and specialist lines (`composeRefer`), only when one is in the escalate section or starts with refer, admit, ICU or transfer. No model. "Which single test" still goes to the model.
- **Pregnancy and liver disease follow-ups (2026-12-18):** "she is pregnant" and "he also has cirrhosis" use the same path as kidney disease (`ALSO`, `composeAlso`; same flag `smd_maik_kidney`). Protocol lines and drug rows word for word. If the protocol is silent, or two such illnesses are named together, the model answers. Blood-test lines ("renal and liver function", "pregnancy test") do not count as advice. No regex lookbehind here: iOS before 16.4 cannot parse it.

## Unchecked doses show the Drug Database's dose (2026-12-18)
Owner decision: a dose the model wrote that the Knowledge Base did not confirm stays visible, with a warning, and the answer opens with the
stored dose of each drug it doses (`dbDoses` in `maik-local.js`, card "Doses from the StewardMD Drug Database"). Source: the ward formulary
(`drugs.js`) and `data/dose-rules.json.gz`, matched to the illness under discussion; no match is said plainly. The dose calculator is lazy,
so `doseFinder()` loads it: before this, offline drug questions could not see its 1,554 drugs until the calculator had been opened once.
A Knowledge Base link card now counts as a chat turn, so "she is pregnant" after it reaches the stored protocol.

### Which protocol a chat is about (2026-12-19)
`chatProtocol()` in `maik-local.js`: a finding that points one way (`labProtocolId`, `CLUES`) decides, then the illness the chat opened with
(`SMD_MAIK_CARDS.protocolOf`, illness names only). An illness merely mentioned later does not move the chat. `withProtocol()` puts that
protocol's matching lines in the model's evidence. High and low sugar answer straight from the stored protocol (`urgentId`). A dose with no
drug named is removed (`dropNoDrug`). The `CLUES` patterns were tuned on the owner's 15 question sets, so those sets are not an independent
test of the matching. Clinical sign-off of the patterns is pending.

## Tools opened from the doctor's words (2026-12-19)
`edge-router.js` `toolAsk()` / `calcAsk()` decide; `clinical-params.js` reads the numbers; `calc-prefill.js` fills them;
`home.js` `maikEdgeRender` / `maikEdgeAutoOpen` draw and open. A chip that must pass the tool rules uses `data-maik-send`
(as if typed); `data-maik-q` goes straight to the model. The chat body empties on close and is restored on open, so a test
must reopen MaiK before reading the card. Tests: `test/edge-tool-asks.test.mjs`, `test/run-maik-calc-prefill-ui.mjs`.

## PDF attach: every page's text on-device (2026-12-20)
`maikPdfRead` (home.js) reads the PDF with the Rust reader: page 1's picture is the scan's own JPEG when it is one
(else pdf.js draws it, `maikPdfFirstPageDataUrl`), and every page's text (up to 40 pages) is kept as
`__MAIK_IMAGES.docText()`. `maik-engine.js localAnswer` passes it as `opts.docText`; `maik-local.js` puts it before
the prompt on the image path, clipped by `docClip` to about a third of the context. MaiK Cloud still sends page 1's
picture only (`maikPdfPage1`). Kill switch `smd_rust_pdf=0`.

## Library page order (2026-12-18)
- Guideline library mode (keyword + meaning search) keeps the fused order: RRF with k = 6 (`BV.fuse` 5th argument) and no re-scoring by topic words, value or treatment rules afterwards. The encyclopedia path is unchanged.
- 539 exam with the shipped model on the same Mac: 79.0% to 81.6% (won 38, lost 24, p=0.098). NOT confirmed: the Kaggle repeat with the same prompts gave 79.8% to 80.1% (won 36, lost 34, p=0.905), so treat the accuracy as unchanged. Right page among the 3 given: 63.8% to 63.6% on exam questions, 71.8% to 74.2% on 1,200 practice questions. 30-chat test: numbers not in pages 22 to 25 of 76, repeats 9 to 7, middle time 4.6 to 3.8 s.
- Why it was worth trying: when the right page is among the 3, the model scores 87.4%, against 64.8% without it; 154 of 193 misses were found by search but ranked out.
- Re-ordering helper tried and dropped: bge-reranker-v2-m3 put the right page in the 3 given for 76.5% of questions against 67.7%, but the exam was lower in both Kaggle runs (80.0 vs 80.9%, 79.4 vs 80.3%). Two identical runs differ on about 34 of 539 answers, so run every exam twice.
- Middle-size library (small word index, full 768 vectors, about 405 MB against 573): 79.4% against 80.1% in the same Kaggle run (won 29, lost 33, p=0.704).
- Caveat: many practice questions were written from bibliography pages, which `isIndexPage` rightly drops; judge search changes on the exam, not on practice right-page counts.

## Separate Knowledge Base sources (flag smd_maik_kb_sources, default OFF)
Independent tickable sources, each in exactly one place (no passage repeats): Standard, Cancer notes only, Guidelines and textbooks only (own word index + meaning vectors), Meaning search pack (EmbeddingGemma). `kb/ai/maik-kb-sources.js` holds the registry (bytes/sha PENDING until upload), dedup (normalised hash + 5-word shingle Jaccard 0.8, most specific wins) and merged search; `kb/ai/maik-lite-kb-store.js` adds per-source download/Remove and old nested file cleanup; `scripts/split-maik-kb-sources.mjs` writes the split files, dedup report and sha manifest under `build/maik-kb-sources/` (gitignored). Rust `MultiBook` opens N books and merges; iOS/Android bridges gained `openMulti`/`searchMulti` and need a native rebuild. Flag off keeps the nested books byte for byte.

## Which page a question reaches (2026-12-24)
- `BEDSIDE` in `maik-local.js` (findings that point one way) is read only when nothing else matched. `PAGE_SWAP` corrects four known wrong pages. Add a clue only with its look-alikes in `test/maik-bedside-emergencies.test.mjs`.
- `readable()` reads Hinglish and misspelt questions again in plain English, only when the typed words reach no page. Short words are fixed from the `MISSPELT` list, never by rule ("strike" is one letter from "stroke").
- `doseLines()` answers a dose question from the matched page's own drug list, without the model. It stays silent for kidney, liver, pregnancy, allergy and repeat-dose questions.

## Clinical Kompact V1 on Android: speed, heat, Stop (Pixel 9, 2026-12-29, branch kompact-pixel-speed)
- `worker_pool()` in `llama_jni.cpp` keeps one set of ggml threads for the life of the process. Without it ggml starts and joins them for every token: 1.9 against 3.9 tok/s on the same warm phone. Benchmark tools make their own pool, so they never show this.
- `apply_heat_threads()` drops to 3 writing threads at thermal status 1 and 2 at status 3, checked every 8 tokens.
- A question never waits for the 573 MB guideline book. It downloads in the background and pauses while an answer is being written.
- `_cancels` in `maik-local.js` counts Stops, so a stopped answer does not start its blank-answer retry. The native side does the same for runs still in the queue.
- GOTCHA: a test build takes a live OTA bundle like any other install and then runs the live JavaScript. Check `CapacitorUpdater.current()` before measuring, and `reset()` to go back to the built-in files.
