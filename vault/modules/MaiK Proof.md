---
tags: [module, ai]
status: phase-4-blocked-data
flag: smd_maik_proof (default ON)
---
# MaiK Proof

Sentence-level source attribution, unsupported sentence markers, and passage inspection sheet for [[MaiK]] answers.

## Flag & Kill Switches
- **Client flag:** `smd_maik_proof` in `maik-proof-flags.js` (`window.SMD_MAIK_PROOF_FLAGS`), **default ON** (`def: true`, owner request 2026-12-09).
  - Turn off: `?maikproof=0` or `localStorage.setItem("smd_maik_proof", "0")`.
  - Turn back on: `?maikproof=1` or `localStorage.setItem("smd_maik_proof", "1")`.
- **Server kill switch:** `env.MAIK_PROOF="0"` disables `sentences` / `proofSources` attachment on `/api/ai/explain` (default ON when unset).

## Key Files
- `functions/_maik_proof.js` — deterministic server-side sentence splitter (skipping headings, `Assumed:` framing lines, and `@@FOLLOWUP:` lines), free lexical + drug/dose overlap matcher (`buildSentenceProof`, `collectSources`, `splitAnswerSentences`), and `extractFollowups` / `stripFollowups`, reusing `kb/ai/maik-grounding.js` and `lexicalRank`-style token matching (zero paid model calls).
- `functions/api/ai/[[path]].js` — attaches `sentences: [{ text, sources: [id], supported: bool }]`, `proofSources`, and `followups` (up to 3) on `/explain` JSON, cache hits, whole-answer SSE, and live SSE `done` events; `KNOWLEDGE_SYS` (and `tier === 1`) and `RAG_SYS` request `@@FOLLOWUP: q1 | q2 | q3@@` in the same model call (`TUTOR_SYS` and `tier === 2` forbid it).
- `reasoning.js` — forwards `sentences`, `proofSources`, and `followups` from SSE `done` events in `explainGroundedStream`.
- `maik-proof-flags.js` — `SMD_MAIK_PROOF_FLAGS` registry.
- `maik-proof.js` / `maik-proof.css` — `SMD_MAIK_PROOF` client DOM annotator (`<sup class="maik-cite maik-proof-cite">`, `<span class="maik-unsup">not in the cited sources</span>`), bottom source sheet (`#maikProofSheet`) with `<mark class="maik-proof-hl">` word highlighting, calm clinical section cards + `Assumed:` bar (`parseClinicalStructure`, `renderStructuredHTML`), source coverage grade (`computeCoverage`, `renderCoverageHTML`), and Phase 3 follow-up chips (`parseFollowups`, `stripFollowups`, `renderFollowupsHTML`).
- `home.js` / `icu.js` / `clinix-tutor.js` / `index.html` / `clinix.js` / `sw.js` — wires `SMD_MAIK_PROOF` into `maikRenderAnswer`, preserves case context when tapping a follow-up chip (`_maikFollowUp`, `pkg.history`, topic/active-case findings), strips `@@FOLLOWUP:` during streaming / "Know more" / Copy / Save / Export / ICU / CliniX Tutor, and bumps asset cache tokens (`mkproof3`).

## How to Test
- Unit + `/explain` contract tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/maik-proof.test.mjs`
- Headless Chrome UI test (light + dark, 390px + 375px, streaming + `?maikproof=0`):
  `node test/run-maik-proof-ui.mjs`

## Status & Open Decisions
- **Phase 1 (complete, 2026-12-09):** Sentence-level sources, unsupported markers, and source sheet with highlighted matching words. Prompt token delta: 0% (no prompt change).
- **Phase 2 (complete, 2026-12-09):** Clinical answer structure (`Assumed:` bar, `Danger signs` when real, `Answer`, `Check first`, `Steps`, `Do not`), explicit official-source disagreement instruction, plain prose preserved for non-clinical chat, and Phase 1-derived source coverage grade. Prompt size reduced (`KNOWLEDGE_SYS` 8,373 -> 7,625 chars, -8.93%; full grounded prompt -7.93%; `tier: 1` -8.80%).
- **Phase 3 (complete, 2026-12-09):** 3 case-tailored follow-up suggestions (`@@FOLLOWUP: q1 | q2 | q3@@`) returned in the same model call (no extra request/call), rendered as calm `>= 44px` chips under the answer, and continuing the current case context when tapped. Prompt delta: `KNOWLEDGE_SYS` 7,625 -> 7,658 chars (+0.43%), full grounded prompt 8,846 -> 8,879 chars (+0.37%), `RAG_SYS` 1,828 -> 1,941 chars (+6.18%).
- **Phase 4 (blocked: data, 2026-12-09):** Audited repo data for licensed Indian brand / pack MRP / NPPA ceiling price coverage. No NPPA / DPCO Schedule-I ceiling price data exists anywhere in the repo (0 matches across `data/`, `worker/`, `functions/`, `kb/`, and client files); `data/india/janaushadhi.json` is not present (`data/india/` holds `nlem2022.json` only); and the external ~254k-row D1/SQLite brand-MRP dataset (`worker/schema.sql`, `worker/scripts/clean_drugs.py`) is not checked into the repo, documents third-party Kaggle/1mg provenance (`worker/src/index.js:318`), collapses pack variants to one lowest-MRP row per `(brand, composition)`, and carries no NPPA ceiling column. Per brief, no third-party database was scraped. To unblock: (1) official NPPA / DPCO 2013 Schedule-I ceiling price dataset (`nppaindia.nic.in` / Pharma Sahi Daam) keyed by generic formulation + strength + pack unit + GST-excluded ceiling + notification date; (2) a licensed commercial Indian brand/strength/pack/MRP feed (e.g., Pharmarack / AIOCD AWACS / CIMS India / CDSCO Sugam with distribution rights and uncollapsed pack sizes); and optionally (3) running `scripts/india/fetch-janaushadhi.mjs` to commit `data/india/janaushadhi.json` for Jan Aushadhi generic MRPs.
