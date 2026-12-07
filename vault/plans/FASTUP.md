---
tags: [plan, performance, fastup]
status: in progress. Built items merged to main 2026-12-06 and ON by default (owner); see Progress.
---
# FASTUP: a lighter, faster app with fewer hangs

Owner ask (2026-12-05): "make our app lightweight, faster, less hangs; what can move to Rust or something better".
This plan holds every recommendation from that audit, in build order, with an ETA per item.

## Why the app hangs (measured 2026-12-05, main @ 87b69f5ec)

Headless Chromium at phone size, local static serve, outside hosts blocked. "4x" = CPU slowed 4x to stand in
for a mid-range phone. These are harness numbers; the phone baseline in F0 replaces them.

| Measure | 1x | 4x |
|---|---|---|
| DOMContentLoaded | 1.8 s | 5.0 s |
| Load | 2.7 s | 7.0 s |
| Long tasks | 2 | 16 (worst 661 ms, about 2.5 s blocked) |
| JS fetched and parsed at boot | 74 MB | 74 MB |
| JS heap after boot | 159 MB | 159 MB |
| Idle: intervals / rAF per s / MutationObservers | 19 / 20 / 51 | |

Root causes, biggest first:
1. `kb-loader.js:17` loads `kb.enrichment.js` (22 MB) + `kb.enrichment.2.js` (21 MB) every launch:
   672 ms parse and 147 MB heap in node on desktop. Nearly every consumer reads one disease by id.
2. `index.html` has 525 script tags (25 MB) and 74 stylesheets (2 MB), all parsed at boot. ResearchMD alone
   is 71 files, 4 MB. `antibiogram.json` (3 MB) is fetched at boot.
3. Idle work: 19 intervals (13 at 0.5-1.5 s), an rAF loop at about 20/s with nothing moving, 24
   MutationObservers watching the whole document.
4. Search runs on every keystroke with no debounce: index build 213 ms, 30-50 ms per query on desktop.
5. Android jank: 234 `backdrop-filter`, 40 of 49 scroll listeners not passive, 165 KB inline CSS.
6. Everything heavy is on the main thread: one Web Worker in the whole app, `html2canvas` in 7 files,
   412 `localStorage.setItem` and 114 `JSON.parse(localStorage...)`.

## Targets (gate for calling FASTUP done)

| Measure | Now (4x) | Target (4x) |
|---|---|---|
| JS at boot | 74 MB | under 3 MB |
| Heap after boot | 159 MB | under 60 MB |
| DOMContentLoaded | 5.0 s | under 1.5 s |
| Worst long task at boot | 661 ms | under 200 ms |
| Idle intervals under 5 s | 13 | 3 or fewer |
| Idle rAF per second | 20 | 0 |
| Search, per keystroke | 30-50 ms (1x) | under 16 ms (4x), off the main thread |

## Rules for every item
- Behind its own flag, default OFF until the owner checks it on a phone, then default ON, then permanent.
- Git tag before each phase (`fastup-f1-start` etc.).
- Unit tests plus a headless-browser test before claiming a fix (CLAUDE.md). `bench/boot/` re-run after each item.
- Client changes reach the phone only by build-www + OTA or a native rebuild; each item lists which.
- Clinical behaviour must not change: same search results, same interaction alerts, same PDFs. Parity tests
  compare old and new output on the full data before a flag flips.

---

## F0. Baseline and harness (0.5 day)
- Commit the boot, idle and search measurement scripts to `bench/boot/`, with a `npm run bench:boot`.
- Owner: one phone baseline per platform (cold launch to Home, a search, opening a disease), via the iOS
  webkit proxy or Android CDP. Store the numbers in this note.

## F1. Startup diet (about 2 weeks) - the main fix for hangs

| # | Item | Flag | ETA | Ships by |
|---|---|---|---|---|
| 1.1 | **KB per disease.** `kb/tools/build-kb-enrichment.mjs` emits a small search/index file (names, aliases, system, class: about 300-500 KB) plus per-disease shards in buckets (same pattern as `kb/dist/v2`). `kb-loader.js` loads only the index; `SMD_KB.get(id)` returns a Promise and caches. `KB_ENRICHMENT.byId` stays as the cache of loaded entries so sync readers keep working; the 12 call sites in `reasoning.js` and the others (`bulletins*`, `ipathway`, `onco-home`, `prep-reason`, `kb/ai/*`, `home`) await `get(id)` before reading. Parity test: every id, old vs new, byte-equal. Update `build-www.sh` and `sw.js` precache. | `smd_fastup_kb` | 4-5 days | OTA |
| 1.2 | **Modules on demand.** A route-to-scripts map; `index.html` keeps only the shell (app, home, auth, nav, toast, native bridge). Each module (research, ward, icu, calculators, kardiox, pglog, codeblue, ophthalmos, surgx, onco, fundx, thorex, sknx, insulin, followcare, wardsynq, prep) loads through `smdLazy()` on first open, behind `smd-loader.js`. Done one module per commit, biggest first. Idle prefetch after Home is drawn. | `smd_fastup_lazy` (+ per-module kill switch) | 6-8 days | OTA |
| 1.3 | `antibiogram.json` fetched when Antibiogram or the console opens, not at boot. | under 1.2 | 0.5 day | OTA |
| 1.4 | CSS: split the 74 stylesheets the same way as 1.2; keep only the shell's CSS render-blocking; move the 165 KB inline `<style>` to a cached file. | `smd_fastup_css` | 2 days | OTA |

## F2. Idle and scroll smoothness (about 1.5 weeks)

| # | Item | ETA |
|---|---|---|
| 2.1 | **One DOM watcher.** A single `smd-dom` bus: one MutationObserver, batched per frame, plus a `smd:screen` event fired by the router. Move the 24 whole-document observers onto it (`pro-badge`, `skeletons`, `blur-up`, `page-motion`, `view-transitions`, `kardiox*`, `thorex`, `az-scrubber`, `account`, `email-auth`, `verify`, `native-auth`, `offline-db`, `kb-v2-loader`, `rxchoice-autopilot`, `thinking-orbs`, `abx-redesign`, `dialog-motion`). | 3 days |
| 2.2 | **Timers.** One scheduler; pause all intervals on `visibilitychange` / app background; replace 0.5-1.5 s polls with events where the source can emit one. | 1.5 days |
| 2.3 | Find and stop the idle rAF loop (about 20/s) when nothing is animating. | 0.5 day |
| 2.4 | Mark scroll and touch listeners `passive` (40 of 49 are not). | 0.5 day |
| 2.5 | Blur budget: `backdrop-filter` off on Android, on low-RAM devices, and under Reduce Transparency; solid tinted fallback. Flag `smd_fastup_blur`. | 1 day |
| 2.6 | Debounce search input (about 120 ms) so typing never waits on rendering. | 0.5 day |

Ships by OTA. Flag `smd_fastup_idle` for 2.1-2.3.

## F3. Heavy work off the main thread, Rust where it pays (about 3.5 weeks)

| # | Item | Now | New | ETA |
|---|---|---|---|---|
| 3.1 | KB search in a Worker | `kb-search.js` main thread, index rebuilt each launch | Same code in a Worker, index prebuilt at build time | 1.5 days |
| 3.2 | KB search in Rust WASM | | Extend `rust/maik-book` (BM25 already ported) with the fuzzy, abbreviation and spelling rules of `kb-search.js`; prebuilt index; runs in the 3.1 Worker. Parity test on a fixed query list | 5 days |
| 3.3 | Drug interactions | `interaction-rules.js` 885 KB parsed at boot | Build step compiles rules to a compact binary table; Rust WASM checker in a Worker. Parity: every drug pair in the test set gives the same alert and severity | 5 days |
| 3.4 | PDFs | `html2canvas` + jsPDF in 7 files | Existing `vendor/rust-pdf` WASM (or native print on iOS/Android). One document type per commit; visual diff of each | 6-7 days |
| 3.5 | ResearchMD statistics | `research-stats.js` | Wire `rust/research-stats` WASM in `research-stats-worker.js`; Python parity tests already exist | 2 days |
| 3.6 | Images | compress and watermark on main-thread canvas | `OffscreenCanvas` in a Worker; native plugin later if needed | 2 days |
| 3.7 | Saved data | 412 sync `localStorage` writes | Large blobs (drafts, caches, histories) to IndexedDB via `offline-db.js`; small settings stay. One store per commit with migration | 4-5 days |
| 3.8 | ECG signal (optional) | `kardiox-signal`, `-digitize` in JS | Rust WASM | 4 days |

Flags: `smd_fastup_search_wasm`, `smd_fastup_ddi_wasm`, `smd_fastup_pdf_wasm`, `smd_fastup_idb`.
Ships by OTA (WASM is a web asset).

## F4. Rendering (about 2.5 weeks)

| # | Item | ETA |
|---|---|---|
| 4.1 | **Virtual lists**: draw only visible rows for long lists (drug index, disease library, ward patients, question bank, OPD queue, Image Library). One ES5 helper, used list by list. | 4 days |
| 4.2 | **Patch, not replace**, on the 3 heaviest screens (ward, ICU, OPD EMR): a small diffing renderer instead of full `innerHTML` rebuilds. Needs an owner decision first: Preact/lit-html use ES2015+, the repo rule is ES5. Option A: allow ES2015 in these screens (every supported WebView runs it). Option B: an in-house ES5 keyed patcher (about 2 days more). Log the choice in Decisions. | 8-10 days |

Ships by OTA. Flag per screen.

## F5. Server (about 2 weeks, can run alongside F2-F4)

| # | Item | ETA |
|---|---|---|
| 5.1 | Move hot read-mostly data off Firestore REST to D1/KV at the edge (entitlements, config, content metadata, drug data). Firestore stays the source of truth; edge copy refreshed on write. | 5 days |
| 5.2 | Cache identical MaiK/KB AI answers in KV (keyed by normalised question + KB version + model; never anything with PHI). | 2 days |
| 5.3 | Stream AI answers. First check whether `CapacitorHttp: enabled` in `capacitor.config.json` breaks streaming; if so, use plain fetch for the AI route only. | 2-3 days |
| 5.4 | Cloudflare Smart Placement for functions that mostly call Google. | 0.5 day |

Server changes are live on push to `main`; 5.3's client part needs OTA.

## F6. ML services (about 3 weeks)

| # | Item | ETA |
|---|---|---|
| 6.1 | Export KardiQ X, ThoreX, kardiox-image models to ONNX; serve with ONNX Runtime instead of full PyTorch. Same outputs on the validation sets before switching. | 2-3 days each, about 8 days |
| 6.2 | Smaller images (no torch at runtime) for faster cold starts; min-instances=1 on the most used service (owner approves the cost). | 2 days |
| 6.3 | Voice service: a faster inference runtime on the same GPU (CTranslate2 / faster-whisper style or Triton), benchmarked in `voice-benchmark/`. | 4-5 days |
| 6.4 | Research backend stays Python (offline, not user-facing). Training and retraining stay Python. | 0 |

## F7. Later, only where F0-F6 numbers show a need (not in the main ETA)
- On-phone models through Core ML (iOS) and TFLite / ONNX Mobile (Android) via a native plugin, for ThoreX,
  SknX, KardiQ X: about 3-4 weeks, needs native rebuild.
- Native SwiftUI / Compose screens for Code Blue, ICU monitor, ECG viewer: about 2-3 weeks each, native rebuild.
- Not planned: a full React Native or Flutter rewrite (months, and it loses OTA).

---

## ETA

Working days for one developer with Claude Code, plus owner phone checks between items.

| Phase | Effort | Calendar | Cumulative |
|---|---|---|---|
| F0 Baseline | 0.5 day | week 1 | week 1 |
| F1 Startup diet | 13-16 days | weeks 1-3 | **week 3: launch hangs gone** |
| F2 Idle and scroll | 7 days | weeks 3-4 | week 4 |
| F3 Workers + Rust | 25-30 days (+4 optional) | weeks 4-9 | week 9 |
| F4 Rendering | 12-14 days | weeks 9-11 | week 11 |
| F5 Server (in parallel) | 10 days | weeks 2-4 | |
| F6 ML services | 15 days | weeks 11-14 | **week 14: all done** |
| F7 Later | 3-10 weeks | after review | |

- **Biggest effect by end of week 3** (F1): boot JS from 74 MB to under 3 MB, heap from 159 MB to under 60 MB.
- **Feels smooth by end of week 4** (F2).
- **Everything except F7: about 14 weeks** with one stream of work. With F5 and F6 run as a second stream,
  about 11 weeks.
- Risk to the dates: owner phone checks between flags (each flip needs one), and 1.1/1.2 touching many call
  sites. Slips most likely in 1.2 (525 tags) and 3.4 (seven PDF types).

## Progress

### 2026-12-05 - 1.1a built (flag `smd_fastup_kb`, default OFF)
The enrichment loads as 42 JSON chunks (~1 MB) parsed in 12 ms slices and published in one assignment
(`kb-loader.js`, `tools/kb-enrich-chunks.mjs`, build-www). Data is identical by construction and by test.
Headless Chromium, 4x CPU, two runs each:

| | Flag off | Flag on |
|---|---|---|
| Main thread blocked after DOMContentLoaded | 600-825 ms | 450-575 ms |
| Worst long task after DOMContentLoaded | 281-335 ms | 159-167 ms |
| Load event (earlier run) | 5.0-5.9 s | 4.0 s |
| Heap after boot | 159 MB | 141 MB |
| KB ready, after DOMContentLoaded | 1.6-1.8 s | 2.4-2.8 s |

Smaller than the audit's estimate: desktop Chromium already parses large classic scripts off the main thread,
so the old two scripts cost less here than they may on a phone. iOS WKWebView must be measured (F0). The
~150 MB heap only goes with 1.1b (per-disease loading, MaiK and bulk readers awaiting full data), still to do.
Tests: `test/kb-enrich-chunks.test.mjs` 5/5, `test/kb-loader.test.mjs` 5/5, `run-kb-search-ui` all pass flag
on and off; `run-kb-reader-mobile-ui`, `run-library-discover-ui`, `run-kb-nav-askmaik-ui`,
`run-kb-live-search-ui` fail the SAME checks with the flag off as on (failures exist on main).
Cost while both forms ship: www +43 MB on disk, about +9.6 MB compressed.
1.3 (antibiogram on open) NOT done: `policy.js:253` and `reasoning.js:3838` silently use the static profiles
when the store is not loaded, so deferring it changes what the clinician sees until it loads.

Next: owner phone check with `smd_fastup_kb=1`; then 1.2 (modules on demand) and 1.1b.

### 2026-12-06 - F0 bench, 1.2 ResearchMD, and boot/idle/touch fixes (all default OFF)
One switch turns every item on: `?fastup=1` or localStorage `smd_fastup = "1"`. Each item's own flag wins
(`smd_fastup_<item>` = "1" | "0"), so one item can be turned off alone. Shared check: `SMD_FASTUP.on(item)`
in `fastup-lazy.js`.

| Item | Flag | What changed | Test |
|---|---|---|---|
| F0 bench | - | `bench/boot/run.mjs` (`npm run bench:boot`): boot, long tasks, heap, idle intervals/rAF/CPU | - |
| 1.1a | `kb` | (above) | `kb-enrich-chunks.test.mjs` |
| 1.2 ResearchMD | `lazy` (kill one: `smd_fastup_lazy_research=0`) | 71 files load on first open, stub stands in | `fastup-lazy.test.mjs`, `run-fastup-lazy-ui.mjs` |
| antibiogram | `abg` | rows expanded in 8 ms slices, same data | `antibiogram-store-async.test.mjs` |
| abx enhancer | `abx` | re-runs only for changes in the classic screen | `run-fastup-abx-ui.mjs` |
| Home icon check | `home` | a burst of animation/transition ends = one check, not one per frame | `run-fastup-home-ui.mjs` |
| Pro badge | `badge` | re-places only when a wordmark is added or re-rendered | `run-fastup-badge-ui.mjs` |
| boot splash | none (same expression, operands reordered) | `ready()` not run during the minimum hold | splash reveal time unchanged |
| touch | `touch` | no app-wide non-passive touchmove at rest (swipe-back, sidebar push, Home reorder) | `run-fastup-touch-ui.mjs` |
| 2.6 search | `search` | universal search renders once per typing burst (9 keys: 59 ms vs 607 ms in handlers, 4x) | `run-fastup-search-ui.mjs` |
| 2.5 blur | `blur` (+ device in scope: Android, <= 4 GB, Reduce Transparency; `smd_fastup_blur_all=1` forces) | backdrop-filter off, see-through tints raised to 0.94 | `run-fastup-blur-ui.mjs`, `fastup-blur.test.mjs` |
| 1.2 Code Blue | `lazy` (kill: `smd_fastup_lazy_codeblue=0`) | 11 files on first open, or by themselves once idle after launch (emergency tool) | `run-fastup-codeblue-ui.mjs` |
| 1.2 Insulin | `lazy` (kill: `smd_fastup_lazy_insulin=0`) | 7 files on first open | `run-fastup-insulin-ui.mjs` |

Headless, 4x CPU, everything on (`?fastup=1`) against off: worst task after DOMContentLoaded 356 to 165 ms,
load 6.9 to 5.9 s, blocked 2.9 to 2.6 s, 71 fewer scripts at boot. Desktop Chromium parses scripts off the
main thread, so the phone gain from 1.2 (parse and compile) is expected to be larger: measure on iOS.

Idle, everything on, after boot: scripted timers cost about 150 ms per 10 s at 4x (about 40 ms at 1x); most
idle work is the Home icon animations, which are by design and pause when Home is not in front. No timer change
is worth its risk now; F2.1 (timers) is closed unless a phone trace says otherwise.

Pre-existing UI test failures, the same with flags off and on (not FASTUP): `run-swipe-back-ui` (5),
`run-swipe-menu` (1 to 5, flaky: the edge swipe can "go back" to the blank start page in the harness),
`run-home-reorder-touch` (2), and the four KB UI tests listed above.

1.2, modules checked and left at boot (a stub would change behaviour): KardioX (flags read synchronously by 20+
files), Onco (helpers read synchronously by the OPD record and protocol sheets), NMC Logbook (`verify.js` clears its
store at sign-out; prescriptions use its QR code), SknX (Home asks `SKNX.isOn()` to decide whether to show the
tile). Ward, calculators, ICU and WardSynq are read across the app; not candidates without a refactor.

Next: owner phone check with `smd_fastup=1` (scroll feel, Home, ResearchMD / Code Blue / Insulin first open,
swipe back, tile reorder, search typing; on Android the glass look without blur). Then 1.1b, 2.1 (one DOM
watcher), F3. 1.3 (antibiogram on open) needs an owner decision first: until it loads, policy and reasoning
fall back to the static profiles, which changes what the clinician sees.

## Owner decisions needed
1. Go-ahead for FASTUP and the phase order.
2. F4.2: allow ES2015 in the three heavy screens, or build an ES5 patcher.
3. F6.2: cost of one warm Cloud Run instance.
4. Whether F5/F6 run as a second stream (11 weeks) or after F4 (14 weeks).

### 2026-12-06 (later) - owner decisions, 1.3, default ON, merged
Owner decisions (asked with options):
- 1.3 antibiogram: load on open + wait. Built: `smd_fastup_abgopen`. Not loaded at launch; ASP.open and ABG.open wait
  for it behind the loader; reasoning starts it and redraws; first run loads at 2.5 s; a device that has used the
  screens preloads it at idle (~8 s). Note: the default ICMR profile is itself store-backed (`abgScope`), so "only
  for antibiogram-backed profiles" would have covered every user. `run-fastup-abgopen-ui.mjs`, `run-antibiogram-ui` 81/81.
- 4.2: own ES5 patcher (no ES2015).
- 6.2 warm instance: dropped. Owner: models run locally. Checked: ECG analysis goes through the edge and ThoreX has an
  on-device engine; the cloud services left are the KardioX PDF reader, ThoreX backend and SknX cloud (flag off).
- Ship: merge and deploy, default ON.

Default ON: the umbrella `smd_fastup` is on unless "0" (fastup-lazy.js, kb-loader.js, antibiogram-store.js). Each item
still turns off alone (`smd_fastup_<item>` = "0", `smd_fastup_lazy_<module>` = "0"); `smd_fastup` = "0" turns all off.
Merged to main as a fast-forward: main was e86ba3354 before (recovery point; a tag could not be pushed from the
session). OTA "stage build" passed. "OTA - publish live" is manual and was NOT run from the session (the session's
safety check refused it): the owner runs it in GitHub Actions.

Measured and closed:
- 2.1 one DOM watcher: after the abx/badge fixes, observers cost < 40 ms total at 4x except page-motion (239 ms),
  skeletons (160 ms) and dialog-motion (66 ms) over three screen opens. That is the screen-entrance animation's own
  work (~20 ms per open at 1x); a shared bus would not remove it. Closed.
- 2.2 timers: closed (above).
- 5.4 Smart Placement: held. It applies to the whole Pages project; most routes are India-facing KV reads and could
  get slower if Cloudflare places the project next to a US Google backend; a rejected config would block every
  deploy. Needs per-route latency numbers first.

Still open, and why each is large:
- 1.1b per-disease KB: kb-search keeps every disease's full text (16 MB) for full-text search and MaiK retrieval reads
  all diseases, so it first needs the search index built at build time (3.1/3.2); then 12 synchronous readers in
  reasoning.js need to await one disease.
- 1.4 CSS split, 3.x workers/WASM, 5.1-5.3 server.

### 2026-12-06 (later) - 4.1 and 4.2 measured; search memo merged (default ON)
- 4.1 virtual lists: closed. Rendered lists are already short (drug index 174 elements, Image Library 159, ICU 130,
  ward 21, OPD 17): nothing to virtualise.
- 4.2 patcher: measured first, with a seeded ICU patient (48 vitals, labs, ABG, ventilator, one infusion), 4x CPU.
  Ward runs through the same renderer (`ICU.openWard` = `ICU.open(target, true)`). Tab switches took 100-450 ms.
  Over four switches the trace shows HTML parsing 28 ms, style recalc 338 ms, layout 124 ms, JS 546 ms. A patcher
  removes parsing and the style work of the parts that did not change (banner, tabs: small); the style cost is the
  size of the app's CSS (that is 1.4). The ES5 patcher is NOT built: it would not move these numbers. The JS cost was
  mostly one thing: Care Plan re-ran a full KB search for the working diagnosis on every paint (`dxMgmtFor` ->
  `SMD_REASON.search`, about 200 ms at 4x).
  Built: `smd_fastup_srchmemo` (default ON): `SMD_REASON.search` keeps the last 40 answers for the live index (same
  query, same index = same answer; callers get a copy). Care Plan revisit 231 -> 32 ms (4x); the first visit still
  searches. Test: `run-fastup-srchmemo-ui.mjs`. OPD EMR measured empty only (17 elements); not seeded.
- 5.3 AI answer streaming: already live, nothing to build. `explainGroundedStream` (reasoning.js) streams the
  server's SSE; on the phone it uses `window.CapacitorWebFetch` (the WebView's own fetch, which streams; the
  CapacitorHttp bridge buffers) against `SMD_API_BASE`, with a first-token watchdog that falls back to the whole
  answer. Default on; `smd_maik_native_stream = "0"` turns it off. Closed.

### 2026-12-06 (later) - owner decisions 2; 1.4 built (default OFF); 3.3, 3.5, 5.2 closed; 5.1 skipped
Owner decisions (asked with options):
- 1.4 CSS split: build it, default OFF, with a switch in Settings > Experimental ("Lighter styles (Beta)").
- 3.4 PDFs: owner picked Rust PDF (WASM). Correction found while scoping: `vendor/rust-pdf` only reads PDFs, and iOS
  already makes documents natively (`VisionOcr.htmlToPdf`); html2canvas is the Android path and the prescription's
  own pipeline. Re-asked with the corrected facts.
- 5.1 edge copies of Firestore data: skipped.

1.4 built: `fastup-css.js`, flag `smd_fastup_css` (OFF unless "1"; Experimental switch writes it; `smd_fastup` = "0"
also keeps it off). Measured first: with the 72 stylesheets unrelated to ICU switched off, ICU tab-switch style
recalc went 340 -> 160 ms (4x); no single group of sheets carried it, so a per-file split would not do. How it
works: once idle after launch, every top-level rule of the app's `<link>` sheets whose every selector needs an id
(or else its rightmost class) is taken out of its sheet while no element carries that id/class, in 8 ms idle
slices; a MutationObserver (childList + class/id attributes) puts a rule back at its original position as soon
as an element with its id/class appears, before the next paint. @keyframes, @font-face, unscoped rules (html,
body, :root, tags, `*`, `:where`) and escaped selectors are never touched. Exports (`native-bridge.js`
collectCss) call `SMD_FASTUP_CSS.restoreAll()` first.
Numbers (headless): 11,713 of 12,948 rules set aside; 52 slices, longest 9 ms (one pass would be a 370 ms long
task); watching costs ~15 ms over a whole session of screens; ICU tab switches 25-40% less style recalc at 4x.
Computed style is identical on every element, flag off vs on, for Home, ICU patient (Overview, Monitoring, Care
Plan), Knowledge Library and Insulin. Known limit (why OFF): a screen that measures its own layout in the same
script turn as its first render, before the observer runs, measures it unstyled on that first open.
Tests: `fastup-css.test.mjs`, `run-fastup-css-ui.mjs`, `run-experimental-ui.mjs` (still all green).

Closed after measuring:
- 3.3 drug interactions in WASM: `interaction-rules.js` evaluates in 12 ms (desktop) and a 15-drug check with 62
  alerts takes 0.8 ms. Nothing for WASM to win. Its readers (medlist vocabulary, prescriptions) are synchronous,
  so it stays at boot.
- 3.5 research statistics in WASM: `research-stats.js` already runs in `research-stats-worker.js`, off the main
  thread. The Rust crate adds models (Cox, Kaplan-Meier with IPD gating), not speed. Not a FASTUP item.
- 5.2 AI answer cache: already live. `functions/_maik_cache.js`, `MAIK_ANSWER_CACHE = "1"` in wrangler.toml
  (generic questions only, KB fingerprint in the key, never case/PHI; owner can switch it in the AI Control Center).
- 5.1: skipped (owner).

Left: 1.1b per-disease KB, 3.1 search Worker (+3.2 WASM), 3.4 Rust PDFs, 3.6 images in a Worker, 3.7 IndexedDB,
3.8 ECG (optional), 5.4 (held).

### 2026-12-06 (later still) - 3.4 PDFs built: Rust maker first, phone print engine second
Owner decision (re-asked with corrected facts): both. The Rust PDF maker is primary; the phone's own print engine
(`VisionOcr.htmlToPdf`, iOS WKWebView and now Android) is the fallback on both platforms; html2canvas is last.
- `rust/smd-pdf` (new crate) -> `vendor/smd-pdf/smd_pdf.wasm`, wrapper `smd-pdf.js` (`window.SMD_PDFMAKE`; the name
  `SMD_PDF` is taken by native-bridge's html2canvas renderer). JSON document in, PDF out: shaped text (rustybuzz),
  subset fonts with ToUnicode + ActualText (copyable Indic text), tables with repeated headers, images, rules, page
  breaks, footer page numbers, a `stamp` drawn at the foot of every page. Errors are codes (`missing_glyph`,
  `too_tall`, ...) so the caller falls back; a row taller than a page is refused, never clipped; a word holding a
  number is never cut across lines.
- Fonts: Inter always; Noto Sans for Devanagari, Telugu, Tamil, Kannada, Malayalam, Bengali, Gujarati, Gurmukhi,
  Odia, and Symbols 2 (subset), each loaded the first time a document uses that script.
- `smd-pdf-html.js` (`SMD_PDF_HTML`): `toDoc(html)` lays an export document out in a hidden sandboxed frame (print
  styles on, `@page` margins, the PDF's own fonts so line breaks match) and reads it back as blocks;
  `fromNode(node, {stamp})` does the same for a node styled by the app's CSS (the prescription). Text positioned
  over other text, rotated text or CSS columns: it says no. Text-free cell tables (the logbook QR) become an image.
- Wired: `SMD_NATIVE.sharePdfFromHtml` (protocol sheets, OPD EMR, ICU, antibiogram, logbook reports, SknX, MaiK,
  Thorex) tries Rust, then `VisionOcr.htmlToPdf`, then html2canvas. Prescription Save as PDF: Rust with the
  verification block stamped on every page, else the html2canvas path. Code Blue sheet: Rust document with the
  whole timeline over pages (was cut at "+ N further events"), else jsPDF.
- Android: `VisionOcr.htmlToPdf` added (offscreen WebView + `android.print.SmdPdfWriter`). NEEDS a native Android
  rebuild; until then Android falls to html2canvas only when Rust cannot make a document.
- Switch: `smd_rust_pdf_make = "0"` (or `?rustpdfmake=0`) sends every PDF back to the old paths.
- Numbers (headless desktop): protocol sheet 0.7-0.9 s for 2 pages with real text; prescription 0.2-0.3 s; the
  html2canvas prescription was about 13 s on a phone-speed run (prescription.js comment). Owner to check each
  document type on the phone.
- Tests: `smd-pdf-wasm.test.mjs` (fonts per script, symbols, Code Blue multi-page), `run-rust-pdf-html-ui.mjs`
  (protocol sheets in 5 languages, MaiK-style answer, refusal of positioned text, prescription with stamp, logbook QR
  scanned back from the PDF, the share chain and the switch), `cargo test` in `rust/smd-pdf` (9).

Left: 1.1b per-disease KB, 3.1 search Worker (+3.2 WASM), 3.6 images in a Worker, 3.7 IndexedDB, 3.8 ECG (optional),
5.4 (held).

### 2026-12-07 - 1.1b per-disease KB built (flag `smd_fastup_kbsplit`, default ON)
Owner decisions (asked with options): the full text loads on first need (not a Worker); search shows name, alias and
abbreviation hits at once and the text hits join when the full text arrives, without retyping.

Measured first (headless, 4x CPU, built bundle, main with 1.1a on): the enrichment was 74 MB of a 124 MB heap after GC
(50 MB with it blocked) and 2.2-3.7 s of main-thread CPU in the first ~20 s (chunk parse 2.6 s sliced, idle search index
1.2-1.4 s). A lite index (names, aliases, class, system) is 2 MB; one disease 8 KB median, 22 KB max.

How it works:
- Build (`tools/kb-enrich-chunks.mjs`, run by build-www): beside the 42 full chunks it writes 4 lite parts (2.3 MB: name,
  system, class, source, pages, aliases, referenceOnly, chapter, infection/non-infectious mimics, crossLinks), 256 disease
  buckets (`kbBucket(id)`, about 170 KB each) and the differential graph kb-search.js `related()` builds from every
  disease (`g0.*.json`, 0.56 MB), all named in the same manifest. www grows about 45 MB on disk (the buckets repeat the
  chunks, which stay for the kill switch).
- Launch (`kb-loader.js`): only the lite parts, one per task. `KB_ENRICHMENT.byId` has every id in the same order from
  the start; a full entry REPLACES the lite one in place. `window.SMD_KBDATA`: `isFull(id)`, `get(id)`, `getMany(ids)`,
  `when(ids, fn)` (runs now if full, else after the buckets), `full()` (every bucket, then `smd-kb-full`), `loadDdx()`.
  Flag off, 1.1a off, or any lite file missing: the whole KB loads as before and SMD_KBDATA says everything is full.
- Readers: the disease reader (`openDiseaseRef`, waits for its bucket and the graph so Related topics match), the
  management panel (`openMgmt`) and the non-infective result page wait for their one disease. MaiK waits for the full KB
  (`StewardRAG.ready()`, and the on-device path when retrieval is unlinked; the MaiK sheet already warms it on open).
  Search over a lite index asks for the full text; the index is rebuilt in slices and `smd-kb-index` makes the
  universal search, the global search and the Knowledge Library run their query again; Onco search repaints on
  `smd-kb-full`. iPathway shows "Loading pathways" until the full KB is in. Mimics, the directory, bulletins and MaiK
  name lookups read lite fields only.
- Kill switches: `smd_fastup_kbsplit = "0"` (or `?fastupkbsplit=0`), or `smd_fastup = "0"`.

Numbers (headless, 4x CPU, built bundle, 3 runs each, split off vs on):

| | Off (1.1a) | On (1.1b) |
|---|---|---|
| Heap after boot, after GC | 123-125 MB | 59 MB |
| Main-thread CPU, first ~20 s | 10.3-10.5 s | 7.3-7.8 s |
| KB ready (after navigation start) | 6.5-7.2 s | 4.9-5.5 s |
| Idle CPU, the 10 s after boot settles | 2.8 s | 1.5-1.9 s |
| DOMContentLoaded / load | 4.2-4.8 / 4.9-5.5 s | 3.9-4.2 / 4.5-4.9 s |
| Open one disease (pancreatitis) | 905-1125 ms | 724-747 ms |
| First full-text need (search, MaiK) | 0 (already loaded) | 2.4-3.0 s in the background, worst task 66 ms; index rebuild about 1 s |

Worst task at boot is unchanged (600-700 ms, not the KB). A session that searches disease text or asks MaiK ends up
holding the full KB as before; one that only opens diseases keeps the ~65 MB saving. Note: an ICU Care Plan resolves
its diagnosis through `SMD_REASON.search`, so opening one also asks for the full text (by name it resolves at once).

Tests: `kb-enrich-chunks.test.mjs` (13: lite fields and order, one bucket gives the identical entry in place, full() is
byte-identical to the two scripts, the graph equals kb-search's own, bucket arithmetic agrees, kill switches, missing
lite file falls back), `run-fastup-kbsplit-ui.mjs` (built bundle: 5 readers same article text and Related topics as with
the split off, Library search text hits join without retyping, universal search, KB and reasoning search, Onco search,
iPathway catalogue, MaiK retrieval chunk count; 3 runs, all pass). `bench/boot/run.mjs` gained `--root www` and a heap
reading after a forced GC.

Left: 3.1 search Worker (+3.2 WASM), 3.6 images in a Worker, 3.7 IndexedDB, 3.8 ECG (optional), 5.4 (held).

### 2026-12-07 - 3.1 KB search in a Worker: merged (default ON); 3.2 WASM closed
3.1 (flag `smd_fastup_kbworker`, default ON; `?fastupkbworker=0` or `smd_fastup = "0"` off):
- `kb-search-worker.js` runs the same `kb-search.js` on its own thread. It reads the 1.1b files itself (the main
  thread sends only their names): lite index once the app is idle after launch, then the full text and a full,
  warmed index on the first search (built in slices; queries meanwhile answer from the lite index).
- The search screens ask it: Knowledge Library (`kbPaintLibrary` keeps the last list until the answer, then repaints on
  `smd-kb-results`), the search panel (`kbInjectSearch`), universal search (`SMD_KB.searchAsync`, awaited by
  `search.js`). A new worker index (full text in) fires `smd-kb-index`, so text hits still join without retyping.
- The main thread keeps only the lite index (the rows it draws) and no longer loads the full text to search.
  `SMD_REASON.search` (ICU care plans) and `SMD_KB.search` stay synchronous and exact on the main thread.
- Any worker error falls back to the main-thread search. Only used over the 1.1b files (not the encrypted KB).
- "Index prebuilt at build time" not done: building it in the worker costs the main thread nothing.

Numbers (headless, 4x CPU, built bundle, Knowledge Library, typing "dry cough", "night sweats", "painless jaundice"
one key every 180 ms on a fresh launch; 2 runs each, worker off vs on):

| | Off | On |
|---|---|---|
| Key to next frame, median | 140-166 ms | 18-19 ms |
| Key to next frame, p90 | 230-241 ms | 88-92 ms |
| Long tasks while typing | 5.9-6.4 s | 1.6-1.8 s (list painting) |
| Main-thread heap after the session, after GC | 125-127 MB | 60-62 MB (main stays lite) |
| Main-thread time per fresh query | 126 ms | 0.2 ms |

Tests: `run-fastup-kbworker-ui.mjs` (worker ready lite after launch; lite and full answers equal the main thread's
kb-search over the same KB, 16 queries incl. typos, abbreviations, body-only phrases; Library and universal search rows
equal the kill-switch run; main thread stays lite; `SMD_REASON.search` unchanged). `run-fastup-kbsplit-ui.mjs` pins the
worker off (it checks the main-thread 1.1b path).

3.2 (search in Rust WASM): closed. After 3.1 the main thread does not score queries at all; the worker answers in
25 ms round trip (1x desktop; in-thread scoring 33 ms). WASM could only bring results a few tens of ms sooner on a
phone, for 5 days of porting the fuzzy, abbreviation and spelling rules with parity risk. Revisit only if the worker's
answer is felt as slow on a real phone.

Left: 3.6 images in a Worker, 3.7 IndexedDB, 3.8 ECG (optional), 5.4 (held).

### 2026-12-07 - 3.6 images in a Worker: merged (default ON)
Flag `smd_fastup_imgworker` (default ON; `"0"` or `smd_fastup = "0"` off). `img-worker.js` decodes the photo
(`createImageBitmap`, EXIF orientation applied), draws it scaled on an `OffscreenCanvas` and encodes it; entry point
`SMD_IMG.fast()` in `img-compress.js`. The five real callers go through it and keep their own canvas code as the
fallback (worker off, no OffscreenCanvas, an `<img>` element input, or any error): `icu.js compressImage` (ICU
import), `medlist.js _compressImage` (med scan), `pglog-photos.js normaliseImage`, `sknx-cloudvision.js toDataURL`,
`study-insert.js compressImage`. Each passes its own limits, white ground, smoothing (an `<img>` drawn on the main
thread resamples like `imageSmoothingQuality = "medium"`) and, for ICU/med scan, the same byte loop. The
"watermark" in the plan line is the share card's fixed drawing: small, left as is. `img-compress.js compress()` had no
caller; unchanged.

Numbers (headless, 4x CPU, a 4032x3024 camera-like JPEG, main-thread long tasks during one image, main path vs worker):
med scan 101 ms vs none; skin (Blob) 108 ms vs none; skin (data URL) 145 ms vs none; PG log 221 ms vs none; Study
insert 582 ms vs none; ICU/med byte loop forced (small budget) 823 ms vs none. Unthrottled prototype: the worker
takes 190-260 ms for the same photo on its own thread; the frame gap on the main thread stays at 17 ms.

Test: `run-fastup-imgworker-ui.mjs` (every caller setting, worker vs main: same size and type, mean pixel difference
under 2.5/255 (JPEG noise), byte loop ends on the same size and quality, PNG transparency kept, no long task with the
worker, an undecodable image falls back to the caller's answer).

Left: 3.7 IndexedDB, 3.8 ECG (optional), 5.4 (held).

### 2026-12-07 - 3.7 IndexedDB: closed (nothing to gain as speed); 3.8 ECG digitiser in a Worker: merged (default ON)
3.7, measured (headless Chromium, 4x CPU): a synchronous `localStorage.setItem` costs 0.1 ms at 50 KB, 0.8 ms at
100 KB, 2.9 ms at 300 KB, 15.7 ms at 1 MB; `getItem` 0.5 ms at 300 KB. The first access at launch with a 2.4 M
character store: 0.0-0.2 ms. The hottest writer is MaiK while it streams: the whole conversation HTML twice per
120 ms (`home.js maikSaveThread`), 100-300 KB, so 2-6 ms per 120 ms: not felt. Moving the stores to IndexedDB would
make every reader async (412 writers, 114 readers) for no measurable speed. Closed as a speed item.
Separate finding, not speed: MaiK keeps up to 200 conversations' HTML and 300 saved answers in localStorage, whose
quota is about 5 MB; past it the writes fail silently (caught) and new conversations are not saved. Moving MaiK
history to IndexedDB is a data change (migration, sign-out wipe) for the owner to decide.

3.8 (flag `smd_fastup_ecgworker`, default ON; `"0"` or `smd_fastup = "0"` off): `SMD_KARDIOX_DIGITIZE.digitize(blob)`
on the main thread now runs the same `kardiox-digitize.js` inside `kardiox-digitize-worker.js`; the digitiser's own
errors come back as the same Error (message, code, stage); if the worker cannot run it is done on the main thread
(`digitizeHere`). `kardiox-signal.js` is scalar interval math: nothing to move. Rust WASM not done: it would shorten
the work, the worker already takes it off the screen.
Numbers: a 3000x4680 paper ECG (like a phone photo): pixel work 150-200 ms at 1x in node; in the app at 4x CPU a
1079 ms main-thread long task with the main path, none with the worker; result byte-identical (12 leads).
Test: `run-fastup-ecgworker-ui.mjs` (identical result, no long task, same error on a blank page, kill switch).

FASTUP status: every planned item is done or closed with numbers, except 5.4 (held by the owner).

### 2026-12-07 - Follow-up to 3.7: MaiK history to IndexedDB (owner's data decision, not a speed item)
3.7 stays closed as a speed item. The MaiK history quota problem it found was taken by the owner: history moved to
IndexedDB (`maik-store.js`, `smd_maik_idb`, default ON) plus an opt-in encrypted backup of the latest 10 (Settings,
default OFF). Numbers at 4x CPU, 20 conversations / 3.3 MB: localStorage use 3.3 MB -> 0; opening a conversation
32-94 ms (async) vs under 1 ms; no new main-thread long task at start; 8 MB of history saves (localStorage throws).
Details: vault/modules/MaiK.md, "History in IndexedDB".
