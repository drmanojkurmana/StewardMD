# Redrawn Figures

Phone-sized redrawn textbook figures wired into the [[Image Library]] (Phase 3), with MaiK HybridRAG and CliniX / PrepNucleus reuse following in later phases.

- **Flag + default:** `smd_redraw_figs`, default **OFF**. `?redrawfigs=1` or `localStorage.smd_redraw_figs = "1"` turns it on; `?redrawfigs=0` overrides. Rule lives in `image-library.js` (`redrawFigsOn`).
- **Counts (Phase 2 -> Phase 3):** 1,937 redrawn PNGs reviewed against originals; 1,557 passed, 380 rejected (plus 5 files excluded via `~/Desktop/Redraw-Drawings/REDO-LIST.md`). All 1,557 passed figures converted to WebP (longest side 1600 px, quality 80; 108.8 MB total) in `~/prep-data/imgbank/web/<book>/<stem>.webp`.
- **Files:**
  - `kb/imglib/redraw-figures.json` (1,557 entries: `id: "rdf-<stem>"`, `src: "/api/prep/bank/figs-redraw/<book>/<stem>.webp"`, `title`, `caption`, `alt`, `tags`, `system`, `kind`, `w`, `h`, `ar`, `origin: "StewardMD redrawn figure"`, `exam`, and internal `provenance: { book, page }`, never emitted into `kb/dist/imglib/` or displayed as a textbook citation).
  - `tools/build-image-library.mjs` merges `redraw-figures.json` as source `"Redrawn figures"` after Commons so existing item indices in `<slug>.json` stay aligned with `kb/dist/imglib/place/`. `writeIndex` writes `<slug>-redraw.json` sidecars (loaded by `image-library.js` only when `smd_redraw_figs` is `"1"`).
  - `functions/api/prep/bank/[[path]].js` (`FIGS_REDRAW_RE`) serves `figs-redraw/<book>/<stem>.webp` from R2 bucket `stewardmd-offline` (`prep-bank/figs-redraw/...`) behind the standard signed-in image gate (`private, max-age=300`).
  - `tools/upload-redraw-figures.mjs` uploads the WebP files to R2 via `wrangler` (dry-run by default).
- **R2 upload command (owner approval required, NOT run):**
  ```bash
  node tools/upload-redraw-figures.mjs        # dry run: verify 1,557 files (108.8 MB)
  node tools/upload-redraw-figures.mjs --yes  # upload to r2://stewardmd-offline/prep-bank/figs-redraw/
  node tools/upload-redraw-figures.mjs --check # verify 200 via $SMD_TOOL_TOKEN
  ```
- **Open owner decisions:**
  - Approve running `node tools/upload-redraw-figures.mjs --yes` to publish the 1,557 WebP files to R2 `stewardmd-offline/prep-bank/figs-redraw/`.
  - Approve flipping `smd_redraw_figs` default ON after Phases 4-6 (MaiK HybridRAG, CliniX/PrepNucleus links, and headless verification) are complete.
