# Redrawn Figures

Phone-sized redrawn textbook figures wired into the [[Image Library]] (Phase 3), [[MaiK]] HybridRAG (Phase 4), and [[CliniX]] / [[PrepNucleus]] (Phase 5), verified end-to-end in Phase 6.

- **Flag + default:** `smd_redraw_figs`, default **OFF**. `?redrawfigs=1` or `localStorage.smd_redraw_figs = "1"` turns it on; `?redrawfigs=0` overrides. Rule lives in `image-library.js` (`redrawFigsOn`), `kb/ai/maik-figs.js` (`flagOn`), `clinix-screens.js`, and `prep.js`. With the flag off, nothing renders and `redraw-figures-links.json` is never fetched.
- **Counts (Phase 2 -> Phase 3):** 1,937 redrawn PNGs reviewed against originals; 1,557 passed, 380 rejected (plus 5 files excluded via `~/Desktop/Redraw-Drawings/REDO-LIST.md`). All 1,557 passed figures converted to WebP (longest side 1600 px, quality 80; 108.8 MB total) in `~/prep-data/imgbank/web/<book>/<stem>.webp`.
- **Files (Phase 3 — Image Library):**
  - `kb/imglib/redraw-figures.json` (1,557 entries: `id: "rdf-<stem>"`, `src: "/api/prep/bank/figs-redraw/<book>/<stem>.webp"`, `title`, `caption`, `alt`, `tags`, `system`, `kind`, `w`, `h`, `ar`, `origin: "StewardMD redrawn figure"`, `exam`, and internal `provenance: { book, page }`, never emitted into `kb/dist/imglib/` or displayed as a textbook citation).
  - `tools/build-image-library.mjs` merges `redraw-figures.json` as source `"Redrawn figures"` after Commons so existing item indices in `<slug>.json` stay aligned with `kb/dist/imglib/place/`. `writeIndex` writes `<slug>-redraw.json` sidecars (loaded by `image-library.js` only when `smd_redraw_figs` is `"1"`).
  - `functions/api/prep/bank/[[path]].js` (`FIGS_REDRAW_RE`) serves `figs-redraw/<book>/<stem>.webp` from R2 bucket `stewardmd-offline` (`prep-bank/figs-redraw/...`) behind the standard signed-in image gate (`private, max-age=300`).
  - `tools/upload-redraw-figures.mjs` uploads the WebP files to R2 via `wrangler` (dry-run by default).
- **Files (Phase 4 — MaiK HybridRAG):**
  - `tools/build-figs-vec.mjs` builds compact metadata (`kb/ai/maik-figs-data.json`, 1,557 rows, provenance stripped) + EmbeddingGemma 2 int8 vectors (`kb/ai/maik-figs-vec.json`, `kb/ai/maik-figs-vec.i8`, 1.1 MB, `docPrefix: "title: none | text: "`, `queryPrefix: "task: search result | query: "`).
  - `kb/ai/maik-figs.js` (`window.SMD_MAIK_FIGS`, ES5 IIFE): reuses `kb/ai/maik-lite-rag.js` (`RAG.Book` with `opts.minChunk = 0`) for BM25 over title + fact + tags, uses `window.SMD_EMBED_LOCAL` when the On-phone search pack is ready (else BM25 only), fuses with RRF (`k=60`), applies the tuned relevance floor (`BM_MIN = 24.0`, `DENSE_MIN = 0.77`, `BM_STRONG = 45.0`, `DENSE_FLOOR_HYBRID = 0.70`), and returns at most 2 figures. Hard Local policy: zero cloud calls.
  - `home.js` (`maikRedrawFigsStrip` + `maikRewire`): renders `.maik-rfigs` / `.maik-rfig` thumbnails with fact text under every MaiK answer (Cloud, On-device, KB-only) when `smd_redraw_figs === "1"`, wires gated bank images via `KBFigure.wire` (including on restored threads), and opens `SMD_IMGLIB.openList` (existing full-screen image viewer) on tap.
  - Evaluation on 40 hand-written clinician questions (`test/fixtures/maik-figs-questions.json`) + 8 negative probes:
    - **Hybrid (BM25 + EmbeddingGemma 2 + RRF k=60):** `hit@2 = 40/40 (100.0%)`, negative false positives `0/8`.
    - **BM25-only (without search pack):** `hit@2 = 38/40 (95.0%)`, negative false positives `1/8` (CURB-65 pneumonia query matching childhood pneumonia criteria).
- **Files (Phase 5 — CliniX and PrepNucleus reuse):**
  - `tools/build-redraw-links.mjs` -> `kb/imglib/redraw-figures-links.json` (688 KB, provenance stripped): deterministic tag/title matching with population/cancer/single-word specificity guards linking **602 unique figures** to **39 CliniX pathways/presentations**, **975 PrepNucleus lessons**, and **489 PrepNucleus modules** (at most 2 per target).
  - `scripts/build-www.sh` copies `kb/imglib/redraw-figures-links.json` into `$WWW/kb/imglib/` where `encrypt-bundle.mjs` encrypts `www/kb/` and `SMD_CONTENT.fetchJSON` decrypts it on read.
  - `image-library.js`: exposes cached `loadRedrawLinks` and `redrawLinksFor`.
  - `clinix-screens.js` (`clinix.css`, `clinix.js` `?v=` bumped): renders linked `.cx-media.cx-redraw-fig` cards above the disease pathway rail and presentation tabs (deduplicated against `SMD_IMGLIB.strip`), opening `SMD_IMGLIB.openList` (or `PREP_VIEWER.open`) on tap.
  - `prep.js` (`prep.css`, `prep-loader.js` `V = prep267`): shared `HOST.redraw*` loader/renderer (`#071318 / #0d1d23 / #42cdb5` dark tokens in `.pn-rfigs`, 44 px+ tap targets, `PREP_VIEWER.open` zoom) + MCQ explanation attachment in `whyHtml` ranked by question/key overlap.
  - `prep-lessons.js` (`assignRedrawSteps`): assigns up to 2 linked figures onto matching lesson steps without image visuals, deduplicates against the finish-screen strip.
  - `prep-flash.js` (`prep-flash.css`): renders up to 2 module-linked figures strictly inside `#pkBack` (hidden before flip), skips `.pn-rfigs` in card swipe tracking.
- **R2 upload command (owner approval required, NOT run):**
  ```bash
  node tools/upload-redraw-figures.mjs        # dry run: verify 1,557 files (108.8 MB)
  node tools/upload-redraw-figures.mjs --yes  # upload to r2://stewardmd-offline/prep-bank/figs-redraw/
  node tools/upload-redraw-figures.mjs --check # verify 200 via $SMD_TOOL_TOKEN
  ```
- **Verification (Phase 6):**
  - Unit tests:
    - `node --test --experimental-test-module-mocks --experimental-sqlite test/maik-figs.test.mjs test/image-library.test.mjs test/redraw-links.test.mjs test/prep-server.test.mjs`
    - Covers `kb/ai/maik-figs.js` (flag gating, BM25 reuse, RRF fusion k=60, relevance floor, dense int8 + fallback, 40-question eval), `tools/build-image-library.mjs` (1,557-figure merge, system sidecars, zero provenance leak), `tools/upload-redraw-figures.mjs`, `tools/build-redraw-links.mjs` (stemming, system compatibility, population/gender guards, `redraw-figures-links.json` invariants), `prep-lessons.js` (`assignRedrawSteps`), and ES5 checks.
  - Headless UI harness (`node test/run-redraw-figs-ui.mjs`):
    - Serves local WebPs from `~/prep-data/imgbank/web/` over a `/api/prep/bank/figs-redraw/**` route stub at 390x844 (light and dark).
    - Verifies flag OFF (`?redrawfigs=0`) renders nothing in MaiK, PrepNucleus, CliniX, or Image Library (15,327 base count) with zero redraw network fetches; flag ON (`?redrawfigs=1`) renders MaiK thumbnails + `#smdImgLib` viewer, PrepNucleus `med-acs` lesson figure + `PREP_VIEWER` zoom (dark `#0d1d23`), CliniX `copd` figure, and Image Library (16,884 total).
  - Bundle check: `bash scripts/build-www.sh` copies `kb/ai/maik-figs*`, `kb/imglib/redraw-figures-links.json`, and 28 `kb/dist/imglib/*-redraw.json` files into `www/` with zero provenance fields.
- **Session `imgbank2` Phase 1 — App-wide reuse of existing `rdf-*` figures (`DEFAULT OFF`, `smd_redraw_figs`):**
  - `tools/build-redraw-links.mjs` extended and regenerated `kb/imglib/redraw-figures-links.json` (1,033 KB, provenance stripped, max 2 figures per target, relevance floor preserved):
    - **866 unique figures** referenced across **12 buckets**:
      - CliniX: `clinix` **39** (pathways/presentations), `clinixSkills` **96** (skill lessons), `clinixStations` **42** (OSCE station intros).
      - PrepNucleus: `lessons` **975**, `modules` **489**, `atlases` **20** (ECG, Eye, PSM Chart atlases + category filters).
      - Knowledge Library & Protocols: `kb` **1,184** (disease/reference articles), `protocols` **81** (including orthopaedics/dermatology/paediatrics protocols).
      - Specialty modules: `narke` **18**, `tokos` **40**, `ophthalmos` **63**, `neo` **5** (`bili`, `scores`, `scores:capurro`, `scores:hypothermia-nichd`, `growth:rx`).
  - Client wiring (all via `KBFigure.imgAttrs` + `KBFigure.wire` / `SMD_IMGLIB` / `PREP_VIEWER`, zero network overhead when `smd_redraw_figs` is off):
    - `lazy-boot.js` (`lb3-on2`): forwards `SMD_IMGLIB.redrawFigsOn` and `redrawLinksFor` cleanly through the `fig_viewer` stub only when `smd_redraw_figs` is on.
    - `reasoning.js` (`insertKbRedraw`): inserts up to 2 disease/reference `.kbr-redraw-fig` cards before `SMD_IMGLIB.inline`/`strip` deduplication.
    - `kb-protocols.js` (`kbp13rdf1`): async `.kbp-redraw-fig` cards in `renderReader(p)` using `.kbp-diagram-card`.
    - `prep.js`, `prep-flash.js`, `prep-imglearn.js` (`prep-loader.js` `prep268`): adds `kb` and PYQ multi-word tag fallback in `prep.js` (MCQs, PYQs, flashcards), renders `.pn-il-redraw` on ECG/Eye/PSM atlases. Note: `prep.css`, `specialty.css`, and all `?v=` tokens bumped cleanly.
    - `clinix-screens.js` (`clinix.js` `...-rdf2`): bucket-aware `wireRedrawSlot` / `cx-rfig` wiring for `clinixSkills` (teaching/show skill lesson steps) and `clinixStations` (OSCE station intro via `st.id || state.stationDef.id`), plus cleanup of two dead `p.id` calls.
    - Specialty engine & hosts: `specialty-learn.js` + `specialty-bank.js` (`narke-loader.js` `nrk15`, `tokos-loader.js` `tok15`); `ophthalmos-learn.js` + `ophthalmos-notes.js` + `ophthalmos-mcq.js` (`oph15`, `test/ophthalmos-sync.json` hashes updated); `neo-hub.js` + `neo-bili.js` + `neo-scores.js` + `neo-growth.js` (`neo-flags.js` `...-rdf1`). Note: SknX (`sknx-screens.js`) has no reference figure surface (only patient photos + heatmap); orthopaedics and dermatology figures reuse `kb`, `protocols`, `clinix`, and `prep`.
- **Session `imgbank2` Phase 2 — View-only inside the app, no saving or downloading:**
  - **Client anti-save & viewer hardening:**
    - `image-viewer.css` (`iv6-nosave1`), `kb-figure.js` (`kbfg3-wm1-kbimg1-nosave1`), `image-library.css` (`...-nosave1`), `prep.css` (`prep269`), `clinix.css` (`...-rdf2`), `knowledge-library.css` (`...-nosave1`), `kb-protocols.css` (`...-nosave1`), `specialty.css` (`nrk16`/`tok16`), `neo-hub.js` (`neo-flags.js` `...-rdf2`), `home.js` (`...-rdf2`): every bank figure `<img>` and viewer stage enforces `-webkit-touch-callout: none`, `user-select: none`, `-webkit-user-drag: none`, and `draggable="false"`.
    - `contextmenu` prevented on every bank figure `<img>`, enclosing figure card/button, and viewer overlay (`kb-figure.js` `ensureContextGuard` + `wire`, `image-library.js`, `prep-viewer.js`, `fig-viewer.js` incl. iframe `appMode`, `prep.js`, `home.js` `maikRedrawFigsStrip` + `maikFigLightbox`, `specialty-learn.js` `zoom`, `ophthalmos-learn.js` `zoom`, `ophthalmos-notes.js` `zoomrfig`).
    - Confirmed zero `Capacitor.Plugins.Share` / `Filesystem` calls in any figure viewer (`image-library.js`, `prep-viewer.js`, `fig-viewer.js`, `image-zoom.js`, `kb-figure.js`). `image-library.js` suppresses external browser links (`openExternal` / `vlink`) for `rf === 1`, `lk === "redraw"`, and `/api/prep/bank/` paths; `home.js` `maikFigLightbox` disables source-page linking for bank figures; `image-zoom.js` `addressOf` strips query params from `/api/prep/bank/` URLs before reporting.
    - **Signed URLs & storage/SW:**
      - `prep-bank-client.js` keeps bank session keys in memory only (never `localStorage`) and signs image URLs with 300s TTL (`functions/_prep_bank_gate.js` `verifyImageQuery` caps at 360s); zero signed URLs logged.
      - `home.js` (`maikCleanHtmlForStore`) strips `?s=...&exp=...&sig=...` and `blob:` `src` attributes on `data-kb-src` images before writing threads or saved answers to `MKS`/`localStorage` (and excludes `.maik-rfigs` from saved-answer HTML and transcript exports).
      - `sw.js` (`...-imgbank2p2`) passes `/api/*` and cross-origin requests straight through without caching `/api/prep/bank/` responses.
  - **Server gate & `PREP_BANK_ENFORCE` audit (read-only):**
    - Confirmed `figs-redraw/<book>/<stem>.webp` (`FIGS_REDRAW_RE` in `functions/api/prep/bank/[[path]].js`) is **NOT** in `STUDY_RE` or `CREDITS_RE`, so `classifyBankPath` in `functions/_prep_bank_gate.js` classifies it `"gated"`.
    - Read-only check of production (`curl https://stewardmd.in/api/prep/bank/figs-redraw/medicine/nonexistent-probe.webp` -> `401 app-binding-required`, `cache-control: no-store`; `wrangler kv key get billing:cfg` on `MAIK_KV` `c110474def2947ddb657d93a6f9cbefe` -> `{"flags":{"PREP_BANK_ENFORCE":"1"},"prices":{}}`) confirms **`PREP_BANK_ENFORCE` is ON (`"1"`) in production** via KV `billing:cfg`.
    - Note for owner: `wrangler.toml` does not set `PREP_BANK_ENFORCE = "1"` statically (to stay under Cloudflare Pages' 128 text-binding cap); production relies on KV `billing:cfg.flags.PREP_BANK_ENFORCE = "1"` (already set — do not clear it). Any preview/staging environment without that KV flag must set `PREP_BANK_ENFORCE="1"` in KV `billing:cfg` or Pages env vars to enforce the gate.
  - **Tests:** `test/redraw-links.test.mjs` verifies all 866 linked figures in `redraw-figures-links.json` resolve to gated signed bank paths with valid HMAC signatures, `sw.js` skips `/api/prep/bank/`, and `home.js` strips signed URLs before storage. `test/run-redraw-figs-ui.mjs` verifies `-webkit-touch-callout:none`, `user-select:none`, `draggable=false`, `contextmenu` prevention, zero save/share controls, and zero signed URLs in `localStorage` across all surfaces.
- **Open owner decisions:**
  - Keep `billing:cfg.flags.PREP_BANK_ENFORCE = "1"` enabled in production `MAIK_KV` (already active; set `PREP_BANK_ENFORCE="1"` in any separate preview environment if testing gated figures there).
  - Approve running `node tools/upload-redraw-figures.mjs --yes` to publish the 1,557 WebP files to R2 `stewardmd-offline/prep-bank/figs-redraw/`.
  - Approve flipping `smd_redraw_figs` default ON (`image-library.js`, `kb/ai/maik-figs.js`, `clinix-screens.js`, `prep.js`) once the R2 upload is live.
