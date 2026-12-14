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
- **Open owner decisions:**
  - Approve running `node tools/upload-redraw-figures.mjs --yes` to publish the 1,557 WebP files to R2 `stewardmd-offline/prep-bank/figs-redraw/`.
  - Approve flipping `smd_redraw_figs` default ON (`image-library.js`, `kb/ai/maik-figs.js`, `clinix-screens.js`, `prep.js`) once the R2 upload is live.
