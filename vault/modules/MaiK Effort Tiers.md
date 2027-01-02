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
- **Medium** (`normal` / `concise`, default): Runware `deepseek:v4@flash` (DeepSeek V4 Flash 0731, $0.076 / $0.153 per 1M), non-thinking, 20 s first-token guard falls back to cheapest Gemini. Owner choice 2026-12-10 after the 30-question model test.
- **High** (`detailed` / `long`): Runware `deepseek:v4.1@flash-1017` (DeepSeek V4.1 Flash, $0.15 / $0.60 per 1M). Was `gemini-3.8-flash` until 2026-12-10. All three tiers answer from the same retrieved KB package (RAG is built before the tier picks a model).

## Entitlement, daily cap, and fallback
- **Subscribers only:** High is gated by `isPayingSubscriber()` (`functions/_maik_tiers.js`, using `functions/_entitlement.js` + `functions/_entitlements.js`). Free, guest, unverified, launch-promo, and 7-day free-week accounts never get High and fall back to Medium.
- **Detailed cap (owner 2026-12-10): everyone signed in 2/day (MAIK_HIGH_DAILY_LIMIT), Pro 25/day (MAIK_HIGH_DAILY_LIMIT_PRO).** Was: 2-per-day High cap for subscribers only: Tracked per user pool (`poolKeyFor`) per IST day in `MAIK_KV` (`aiu:high:<key>:<istDay>`, default limit `2`, override `MAIK_HIGH_DAILY_LIMIT`). Failed High generations and cache hits never burn a High slot.
- **Fallback notice:** After 2 High answers in a day, `/explain` answers at Medium and returns `tierNote: "Daily Detailed limit (2 per day) reached. Answered as Balanced."` plus `tierInfo`. Client renders a quiet one-line `.maik-tiernote` above the answer (excluded from Copy / Saved answers).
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
