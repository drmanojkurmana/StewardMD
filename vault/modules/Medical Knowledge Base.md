---
tags: [module, kb, clinical-content]
status: partial
flag: default-on
---
# Medical Knowledge Base

The KB / RAG brain behind [[MaiK]] + clinical content across the app. The big project.

## Structure
- `kb/dist/kb.*.js` — compiled KB (core, clinical, enrichment×2, expanded) loaded in `index.html`
- `kb/ai/maik-kb.js` — the deterministic answer engine (retrieval-first)
- `kb/treatments/` · `dxmgmt.js` (DX_MGMT briefs) · guideline overlays
- content: `offline-clinical.json` (offline), enrichment data
- FASTUP 1.1 (flag `smd_fastup_kb`, default OFF; `?fastupkb=1`): `kb-loader.js` loads the enrichment as ~1 MB
  JSON chunks (`www/kb/dist/enrich/`, written by `tools/kb-enrich-chunks.mjs` in build-www from the two dist
  files, never committed) parsed in 12 ms slices and published in ONE assignment. Same object as the scripts
  (`test/kb-enrich-chunks.test.mjs`); any missing chunk falls back to the scripts. See [[FASTUP]].

## Hierarchy (the design)
**Harrison = disease reference** → **ICMR ▸ guidelines ▸ hospital-overlay** treatment hierarchy. This is a
linked graph (disease ↔ drug ↔ guideline) — the reason [[Home|Obsidian mirrors the app's model]].

## Status / work
- Strangler reframe; agreed schema/storage; phased plan starting with a regression harness.
- dx-mgmt enrichment: 230 non-infective DX_MGMT briefs from Harrison 22e (`feat/dx-mgmt-enrichment`, NOT merged; kb/treatments not rebuilt; 14 topic-chapters left as placeholder).
- Engine renders from `kb/dist` → de-dash that too.

## Gotchas
- `KB_ENRICHMENT.byId` is ~43 MB / ~150 MB heap and is read SYNCHRONOUSLY by reasoning.js, MaiK (maik-kb,
  steward-ai), bulletins, ipathway, onco-home. Loading it per disease (FASTUP 1.1b) needs every bulk reader,
  MaiK above all, to await the full data first, or answers silently lose content.
- Readers that cache an index (reasoning `_kbIdx`, onco `kbIndex`) cache the first non-empty byId they see. The
  two scripts expose a half byId between part 1 and part 2; the chunk path never does.
- `offline-clinical.json` bundled (21 MB) ≠ the 349 KB served at `/offline-clinical.json` — different files (see [[Roadmap]] on-demand KB).
- Content authoring in JS/JSON is painful → **candidate for an Obsidian → build pipeline** (see [[Roadmap]]).
Deps: [[MaiK]] · [[Scan-Meds and Drug Index]] · [[ICU]].
