---
tags: [module, ai]
status: phase-1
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
- `functions/_maik_proof.js` — deterministic server-side sentence splitter and free lexical + drug/dose overlap matcher (`buildSentenceProof`, `collectSources`, `splitAnswerSentences`), reusing `kb/ai/maik-grounding.js` and `lexicalRank`-style token matching (zero paid model calls).
- `functions/api/ai/[[path]].js` — attaches `sentences: [{ text, sources: [id], supported: bool }]` and `proofSources` on `/explain` JSON, cache hits, whole-answer SSE, and live SSE `done` events.
- `reasoning.js` — forwards `sentences` and `proofSources` from SSE `done` events in `explainGroundedStream`.
- `maik-proof-flags.js` — `SMD_MAIK_PROOF_FLAGS` registry.
- `maik-proof.js` / `maik-proof.css` — `SMD_MAIK_PROOF` client DOM annotator (`<sup class="maik-cite maik-proof-cite">`, `<span class="maik-unsup">not in the cited sources</span>`) and bottom source sheet (`#maikProofSheet`) with `<mark class="maik-proof-hl">` word highlighting.
- `home.js` / `index.html` / `sw.js` — wires `SMD_MAIK_PROOF` into `maikRenderAnswer`, "Know more" tier-2 details, Copy/Save/Export chrome stripping, Escape handling, and asset cache tokens (`mkproof1`).

## How to Test
- Unit + `/explain` contract tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/maik-proof.test.mjs`
- Headless Chrome UI test (light + dark, 390px + 375px, streaming + `?maikproof=0`):
  `node test/run-maik-proof-ui.mjs`

## Status & Open Decisions
- **Phase 1 (complete, 2026-12-09):** Sentence-level sources, unsupported markers, and source sheet with highlighted matching words. Prompt token delta: 0% (no prompt change).
- **Next:** Phase 2 (answer structure sections + `Assumed:` line + source conflict surfacing + coverage grade), Phase 3 (3 follow-up suggestions), Phase 4 (Indian brands / NPPA — blocked on NPPA ceiling data).
