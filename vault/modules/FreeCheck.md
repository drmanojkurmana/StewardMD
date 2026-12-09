---
tags: [module, ai, maik]
status: live
flag: default-on
---
# FreeCheck (zero-cost answer grounding check)

Replaces the dead `env.AI` (Workers AI) reranker and embedding grounding check in `functions/api/ai/[[path]].js` with a deterministic, zero-cost, pure-JS check (owner decision 2026-12-09). Never calls any AI provider, never blocks or rewrites an answer, and runs in under 5 ms for a 2,000-word answer.

## Flags and defaults

- **Ships ON** (owner decision 2026-12-09, exception to default-off rule).
- **Client kill switch:** `smd_maik_freecheck` (`home.js` `freeCheckOn()`, `reasoning.js` `maikCompose()`). Default ON (`!== "0"`). Query alias for testing: `?freecheck=0` (persists) or `?freecheck=1` (re-enables).
- **Server kill switches:** `MAIK_FREECHECK="0"` disables the check on `/explain` (JSON, cache hits, and SSE `done` events) and `/verify`. `MAIK_VERIFY="0"` also disables `/verify`. Both default ON.

## How it works

1. **Source ranking (`functions/api/ai/[[path]].js`):** synchronous `lexicalRank(question, retrieved)` ranks retrieved chunks before prompt construction (dead `env.AI` reranker branch removed).
2. **Grounding check (`kb/ai/maik-freecheck.js` + `kb/ai/maik-freecheck-data.js`):**
   - Extracts every number with a unit, every drug dose (`mg`, `mcg`, `g`, `units`, `mL`, `mg/kg`, `per day`, Indian units like `lakh`/`crore`/`gm`/`cumm`/`mg%`/`g%`/`drops`, ranges like `10-15 mg/kg`), and every drug name in the generated answer.
   - Normalises units (`g <-> mg <-> mcg`, `L <-> mL <-> cc`, `IU <-> MU <-> lakh units`, Indian commas, `BD`/`TDS`/`q12h` daily totals, UK/US drug synonyms).
   - Verifies each extracted item against the retrieved source text OR StewardMD's own drug and dose data (`maik-freecheck-data.js`, generated from `drugs.js`, `data/dose-rules.json.gz`, `kb/treatments/*.json`, `data/india/nlem2022.json`, preventing cross-splicing between drugs).
   - Returns `{ checked, unsupported, unsupportedDoses, unsupportedDrugs, flagged }`. When there are no retrieved sources in `/explain`, returns `unsupported: []`.
3. **Client display (`reasoning.js` + `home.js` + `maik-polish.css`):**
   - `reasoning.js` passes `unsupported` from `/explain` JSON and SSE `done` events (both native XHR and ReadableStream) into `maikRenderAnswer` (`home.js`) and `maikCompose` (`reasoning.js`).
   - When `unsupported` is non-empty and `smd_maik_freecheck !== "0"`, renders one quiet `.maik-verify.maik-freecheck` line under the answer (`role="note"`):
     `Not found in the cited sources: <items>. Check before use.`
   - Excluded when copying or exporting transcript text; preserved in saved conversations and in-session cache.

## Key files

- Checker & data: `kb/ai/maik-freecheck.js`, `kb/ai/maik-freecheck-data.js`
- Data generator: `scripts/build-freecheck-data.mjs`
- Server integration: `functions/api/ai/[[path]].js` (`lexicalRank`, `freeCheckAnswer`, `/explain`, `/verify`)
- Client wiring & styles: `reasoning.js`, `home.js`, `maik-polish.css`, `index.html`, `sw.js`

## How to test

```sh
node --check kb/ai/maik-freecheck.js kb/ai/maik-freecheck-data.js functions/api/ai/[[path]].js reasoning.js home.js sw.js
node --test --experimental-test-module-mocks --experimental-sqlite test/maik-freecheck.test.mjs test/ai-explain-counting.test.mjs test/maik-latency-wins.test.mjs
node test/run-maik-freecheck-ui.mjs
node test/run-maik-stream-ui.mjs
node test/run-maik-empty-reply-ui.mjs
```

## Open owner decisions

None. Shipped ON per 2026-12-09 owner decision.
