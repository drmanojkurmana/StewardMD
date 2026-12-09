---
tags: [module, ai, maik]
status: live
flag: default-on
---
# MaiK Effort Tiers

Three effort levels for MaiK Cloud answers, matched to real model cost and subscriber entitlement (owner decision 2026-12-09, ships ON).

## Tiers and models
- Single tier-to-model map in `functions/_maik_tiers.js` (`TIER_MODELS`, one-line change per tier).
- **Low** (`brief` / `short`): Runware `openai:gpt@6-luna` ($0.10 in / $0.50 out per 1M tokens -> `0.0096` / `0.048` INR per 1k at Rs 96/USD). Falls back to Vertex -> Developer on `gemini-3.1-flash-lite` if Runware fails.
- **Medium** (`normal` / `concise`, default): Runware `deepseek:v4.1@flash-1017` (DeepSeek V4.1 Flash, non-thinking mode `thinking: { type: "disabled" }` + `reasoning_effort: "none"`, `$0.15 / $0.60` per 1M tokens -> `0.0144` / `0.0576` INR per 1k at Rs 96/USD; source: `runware.ai/models/deepseek-v4-1-flash-1017`, read 2026-12-10; owner decision 2026-12-10, ships ON). Excluded from Gemini-only console list. Speed guard: if no first token arrives within `20 s` (`MAIK_MEDIUM_FIRST_TOKEN_MS`, default `20000`), aborts Runware and answers with `gemini-3.1-flash-lite` charged at Flash-Lite's rate (`0.024 / 0.144`), logging only the fallback reason and timings (no question text, no PHI). Per-answer `firstTokMs` and `totalMs` plus fallback counts are recorded in daily `_counters.js` keys (`maik.medium.*` in D1 / `maik:medium:<istDay>` in KV) and surfaced as `mediumSpeed` in `/api/ai/admin/ai-usage`.
- **High** (`detailed` / `long`): `gemini-3.8-flash` (verified on `ai.google.dev/gemini-api/docs/pricing` and Vertex AI model list; introductory `$0.75 / $3.75` per 1M through `2026-12-31` -> `0.072 / 0.360` INR/1k, standard `$1.50 / $7.50` per 1M starting `2027-01-01` -> `0.144 / 0.720` INR/1k via `MODEL_RATE_CHANGES` in `functions/_ai_usage.js`). Override via `MAIK_HIGH_MODEL` / `STRONG_MODEL`.

## Entitlement, daily cap, and fallback
- **Subscribers only:** High is gated by `isPayingSubscriber()` (`functions/_maik_tiers.js`, using `functions/_entitlement.js` + `functions/_entitlements.js`). Free, guest, unverified, launch-promo, and 7-day free-week accounts never get High and fall back to Medium.
- **2-per-day High cap:** Tracked per user pool (`poolKeyFor`) per IST day in `MAIK_KV` (`aiu:high:<key>:<istDay>`, default limit `2`, override `MAIK_HIGH_DAILY_LIMIT`). Failed High generations and cache hits never burn a High slot.
- **Fallback notice:** After 2 High answers in a day, `/explain` answers at Medium and returns `tierNote: "Daily High limit (2 per day) reached. Answered at Medium."` plus `tierInfo`. Client renders a quiet one-line `.maik-tiernote` above the answer (excluded from Copy / Saved answers).
- **Provider fallback order:** Unchanged (`vertex` -> `developer` -> `runware`; `AI_PROVIDER=runware` puts Runware first; Low and Medium try Runware first and fall back to Vertex -> Developer on `gemini-3.1-flash-lite`).
- **Real-cost metering:** `recordUsage()` (`functions/_usage.js`) prices `cost` from `modelRate(gate.env, info.model)` whenever `info.model` is set, feeding `maik:global`, `ai_cost_daily`, `addAiSpend` / `aiu:spend`, wallet debit `checkCostCap`, and `tokensUsedMt` without altering rupee cap limits.

## Flags and kill switches
- **Ships ON** (owner decision 2026-12-09).
- **Server kill switch:** `MAIK_EFFORT_TIERS="0"` disables effort tier selection on `/explain` and hides `enabled: false` in `/api/ai/usage` + `/api/billing/status`.
- **Client kill switch:** `smd_maik_aitiers` (`home.js` `effortTiersOn()`, `reasoning.js` `maikCompose()`). Default ON (`!== "0"`). Query alias for testing: `?aitiers=0` (persists) or `?aitiers=1` (re-enables).

## Key files
- Server tier resolution, speed guard & metering: `functions/_maik_tiers.js`, `functions/_runware.js`, `functions/_sse_parse.js`, `functions/_counters.js`, `functions/_ai_usage.js`, `functions/_usage.js`, `functions/api/ai/[[path]].js`, `functions/api/billing/[[path]].js`
- Client control, state & threading: `home.js` (`#maikEffortBar`, `effortTiersOn`, `maikRenderAnswer`, `runClinical`), `maik-polish.css`, `reasoning.js`, `maik-engine.js`, `index.html`, `sw.js`

## How to test
```sh
node --check functions/_maik_tiers.js functions/_runware.js functions/_sse_parse.js functions/_counters.js functions/_ai_usage.js functions/_usage.js functions/api/ai/[[path]].js functions/api/billing/[[path]].js home.js reasoning.js maik-engine.js sw.js
node --test --experimental-test-module-mocks --experimental-sqlite test/ai-effort-tiers.test.mjs test/ai-medium-deepseek.test.mjs test/ai-runware-provider.test.mjs test/maik-effort-tiers-client.test.mjs
node test/run-maik-effort-tiers-ui.mjs
node test/run-maik-close-bg-ui.mjs
```

## Open owner decisions
- None (DeepSeek V4.1 Flash `deepseek:v4.1@flash-1017` confirmed for Medium with 20 s Flash-Lite speed guard; Gemini 3.8 Flash `gemini-3.8-flash` confirmed for High).
