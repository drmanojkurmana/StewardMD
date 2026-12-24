# AnatoScale

Multi-scale 3D anatomy viewer inside [[RadioAnatome]]. Tabs: Body / Organs / muM-Atlas (Mol section removed 2026-12-25; molecular steps live on inside muM-Atlas only, and old `openMolecule` calls open the whole body). Connects whole body layers (including 201 named skeletal muscles) and 6 regional organ dissections with FMA identifiers and verified CT/MRI deep links. Selected structures can be Removed (sheet button) so taps pass through to deeper structures; per-item Restore chips, Show all, and Reset bring them back.

- **Entry points:** RadioAnatome catalog card `.atlas-as-card` (`data-atlas-act="anatoscale"`), `ANATOSCALE.open(opts?)`, `ANATOSCALE.openOrgan(id)`, `ANATOSCALE.openMolecule(id)`.
- **Files:** `anatoscale-loader.js` (ES5 boot stub), `anatoscale.mjs` (Three.js runtime and pure helpers), `anatoscale.css` (dark imaging room styles), `atlas/anatoscale/manifest.json`, `atlas/anatoscale/*.bin.gz` (27 gzipped packs, 14.73 MiB total).
- **Pipeline:** `atlas-pipeline/anatoscale_pack.mjs` builds content-hashed `.bin.gz` packs, verifies every `ctLinks` entry against real `atlas/<module>/atlas.json` files, and writes `ANATOSCALE_PROVENANCE.md`.
- **Feature flag:** `smd_anatoscale` (default ON; `?anatoscale=0` or `localStorage.smd_anatoscale = "0"` disables).
- **Cache:** Dedicated `anatoscale-v1` via `SMD_THOREX_MODEL_CACHE`; never modifies `atlas3d-v1`. Skipped by `sw.js` fetch handler for `.bin.gz`.
- **Credits (shown on `#asInfo` only):**
  - `BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 Japan`
  - `Molecular coordinate sets built from wwPDB entries (CC0), cited per structure.`
- **Tests:** `test/anatoscale.test.mjs` (unit and pack integrity), `test/run-anatoscale-ui.mjs` (headless CDP WebGL UI suite).
