#!/usr/bin/env node
/* scripts/maik-bakeoff.mjs — Run and grade the 30-question clinical bakeoff against MaiK's real prompt.
 *
 * Usage:
 *   node scripts/maik-bakeoff.mjs                 # run all available candidates (free tiers first, $5 cap)
 *   node scripts/maik-bakeoff.mjs --dry-run       # inspect key availability and prompt setup without API calls
 *   node scripts/maik-bakeoff.mjs --limit 2       # run first N questions per model
 *   node scripts/maik-bakeoff.mjs --models deepseek-v4.1-flash-free,gpt-6-luna
 *   node scripts/maik-bakeoff.mjs --regrade       # re-grade saved JSONs and rebuild bakeoff-report.md
 *
 * Keys are read ONLY from env or ~/.stewardmd-secrets/*.env and NEVER printed, logged, or saved.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { BAKEOFF_QUESTIONS } from "./bakeoff-questions.mjs";
import {
  BUDGET_USD_DEFAULT,
  DEFAULT_TEMPERATURE,
  NONSTREAM_MAX_TOKENS,
  PUBLISHED_PRICING,
  computeCostUsd,
  computeProdRefCostUsd,
  getProductionPrompts,
  gradeAnswer,
  renderMarkdownReport,
  summarizeRun,
} from "./bakeoff-lib.mjs";

const OUT_DIR = path.join(os.homedir(), "prep-data", "add-az", "bakeoff");
const REPORT_PATH = path.join(os.homedir(), "prep-data", "add-az", "bakeoff-report.md");

function parseArgs(argv) {
  const args = { dryRun: false, regrade: false, limit: 0, budget: BUDGET_USD_DEFAULT, delayMs: 1200, models: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--regrade") args.regrade = true;
    else if (a === "--limit" && argv[i + 1]) args.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (a === "--budget" && argv[i + 1]) args.budget = Math.max(0.01, Number(argv[++i]) || BUDGET_USD_DEFAULT);
    else if (a === "--delay-ms" && argv[i + 1]) args.delayMs = Math.max(0, Number(argv[++i]) || 0);
    else if (a === "--models" && argv[i + 1]) args.models = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
  }
  return args;
}

function loadEnvFile(filePath) {
  const out = {};
  if (!existsSync(filePath)) return out;
  for (const raw of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[k] = v;
  }
  return out;
}

function loadLocalSecrets() {
  const secDir = path.join(os.homedir(), ".stewardmd-secrets");
  const tr = loadEnvFile(path.join(secDir, "tokenrouter.env"));
  return {
    tokenrouterKey: process.env.TOKENROUTER_API_KEY || tr.TOKENROUTER_API_KEY || "",
    tokenrouterBase: (process.env.TOKENROUTER_BASE_URL || tr.TOKENROUTER_BASE_URL || "https://api.tokenrouter.com/v1").replace(/\/$/, ""),
    runwareKey: process.env.RUNWARE_API_KEY || "",
    geminiKey: process.env.GEMINI_API_KEY || process.env.VERTEX_API_KEY || "",
    antKey: process.env.ANT_API_KEY || process.env.OPENROUTER_API_KEY || "",
  };
}

function redactSecrets(msg, secrets) {
  let s = String(msg || "");
  for (const val of Object.values(secrets || {})) {
    if (typeof val === "string" && val.length >= 8 && !val.startsWith("http")) {
      s = s.split(val).join("[REDACTED]");
    }
  }
  return s.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}

const SYSTEM_CA = existsSync("/etc/ssl/cert.pem") ? readFileSync("/etc/ssl/cert.pem") : undefined;

function postJson(urlStr, headers, bodyObj, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const payload = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: "POST",
      ca: SYSTEM_CA,
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload),
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try { json = JSON.parse(raw); } catch (_) {}
        resolve({ status: res.statusCode || 0, json, raw });
      });
    });
    req.setTimeout(timeoutMs, () => { req.destroy(new Error(`timeout after ${timeoutMs}ms`)); });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callOpenAICompat({ baseUrl, apiKey, model, system, user, maxTokens, extraBody }, secrets) {
  const t0 = Date.now();
  const body = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: DEFAULT_TEMPERATURE,
    max_completion_tokens: maxTokens,
    ...(extraBody || {}),
  };
  const res = await postJson(
    `${baseUrl}/chat/completions`,
    { Authorization: `Bearer ${apiKey}` },
    body,
    90000,
  );
  const latencyMs = Date.now() - t0;
  if (res.status < 200 || res.status >= 300 || !res.json || res.json.error) {
    const errMsg = (res.json && res.json.error && res.json.error.message) || `HTTP ${res.status}: ${res.raw.slice(0, 200)}`;
    const err = new Error(redactSecrets(errMsg, secrets));
    err.status = res.status;
    throw err;
  }
  const ch = (res.json.choices && res.json.choices[0]) || {};
  const msg = ch.message || {};
  const usage = res.json.usage || {};
  const inputTokens = usage.prompt_tokens || 0;
  const outputTokens = usage.completion_tokens || 0;
  const reasoningTokens = (usage.completion_tokens_details && usage.completion_tokens_details.reasoning_tokens) || 0;
  return {
    answerText: typeof msg.content === "string" ? msg.content : "",
    reasoningText: typeof msg.reasoning_content === "string" ? msg.reasoning_content : "",
    finishReason: ch.finish_reason || "",
    providerReported: res.json.provider || res.json.model || "",
    inputTokens,
    outputTokens,
    reasoningTokens,
    latencyMs,
  };
}

async function callGeminiNativeViaTokenRouter({ apiKey, model, system, user, maxTokens }, secrets) {
  const t0 = Date.now();
  const url = `https://api.tokenrouter.com/v1beta/models/${model}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: DEFAULT_TEMPERATURE,
      maxOutputTokens: maxTokens,
      thinkingConfig: { thinkingBudget: 0 },
    },
  };
  const res = await postJson(url, { "x-goog-api-key": apiKey }, body, 90000);
  const latencyMs = Date.now() - t0;
  if (res.status < 200 || res.status >= 300 || !res.json || res.json.error) {
    const errMsg = (res.json && res.json.error && res.json.error.message) || `HTTP ${res.status}: ${res.raw.slice(0, 200)}`;
    const err = new Error(redactSecrets(errMsg, secrets));
    err.status = res.status;
    throw err;
  }
  const cand = (res.json.candidates && res.json.candidates[0]) || {};
  const parts = (cand.content && cand.content.parts) || [];
  const answerText = parts.map((p) => p.text || "").join("");
  const um = res.json.usageMetadata || {};
  const inputTokens = um.promptTokenCount || 0;
  const outputTokens = (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0);
  return {
    answerText,
    reasoningText: "",
    finishReason: cand.finishReason || "",
    providerReported: res.json.modelVersion || model,
    inputTokens,
    outputTokens: outputTokens || (um.totalTokenCount ? Math.max(0, um.totalTokenCount - inputTokens) : 0),
    reasoningTokens: um.thoughtsTokenCount || 0,
    latencyMs,
  };
}

export function buildCandidateSpecs(secrets) {
  const trOk = !!secrets.tokenrouterKey;
  return [
    // 1. Free tier first (per brief: "free tiers first")
    {
      slug: "deepseek-v4.1-flash-free",
      modelLabel: "DeepSeek V4.1 Flash",
      pricingKey: "deepseek/deepseek-v4.1-flash-1017-free",
      host: "TokenRouter (deepseek-v4.1-flash-1017-free)",
      note: "Free tier on TokenRouter with thinking disabled (matches production non-thinking & avoids >90s timeout); paid off-peak rate $0.15/$0.60 per 1M",
      available: trOk,
      blockerReason: trOk ? "" : "no key: needs TokenRouter or DeepSeek account",
      invoke: ({ system, user }) =>
        callOpenAICompat({
          baseUrl: secrets.tokenrouterBase,
          apiKey: secrets.tokenrouterKey,
          model: "deepseek/deepseek-v4.1-flash-1017-free",
          system,
          user,
          maxTokens: NONSTREAM_MAX_TOKENS,
          extraBody: { thinking: { type: "disabled" } },
        }, secrets),
    },
    // 2. GPT-6 Luna
    {
      slug: "gpt-6-luna",
      modelLabel: "openai:gpt@6-luna",
      pricingKey: "openai/gpt-6-luna",
      host: trOk ? "TokenRouter -> OpenAI (Runware key absent on Mac)" : "Runware",
      note: trOk ? "Tested via TokenRouter openai/gpt-6-luna (no RUNWARE_API_KEY on Mac; same Runware price $0.10/$0.50)" : "",
      available: trOk,
      blockerReason: trOk ? "" : "no key: needs Runware account (or TokenRouter)",
      invoke: ({ system, user }) =>
        callOpenAICompat({
          baseUrl: secrets.tokenrouterBase,
          apiKey: secrets.tokenrouterKey,
          model: "openai/gpt-6-luna",
          system,
          user,
          maxTokens: NONSTREAM_MAX_TOKENS,
          extraBody: { reasoning_effort: "none" },
        }, secrets),
    },
    // 3. Closest open-weight 35B-A3B baseline on non-China US host (DeepInfra via TokenRouter)
    {
      slug: "qwen3.5-35b-a3b-baseline",
      modelLabel: "Qwen3.5 35B A3B (baseline)",
      pricingKey: "qwen/qwen3.5-35b-a3b",
      host: "TokenRouter -> DeepInfra (US)",
      note: "Closest available open-weight 35B-A3B on non-China host; Qwen4 35B A3B unavailable. DeepInfra forces hidden reasoning tokens (reasoning_effort:none, enable_thinking:false, thinking:disabled all still spent 100% of max_tokens on thinking in Q04), causing 7 empty length-cut answers + 2 90s timeouts.",
      available: trOk,
      blockerReason: trOk ? "" : "no key: needs TokenRouter or DeepInfra account",
      invoke: ({ system, user }) =>
        callOpenAICompat({
          baseUrl: secrets.tokenrouterBase,
          apiKey: secrets.tokenrouterKey,
          model: "qwen/qwen3.5-35b-a3b",
          system,
          user,
          maxTokens: 4096,
        }, secrets),
    },
    // 4. Gemini 3.8 Flash
    {
      slug: "gemini-3.8-flash",
      modelLabel: "gemini-3.8-flash",
      pricingKey: "google/gemini-3.8-flash",
      host: "TokenRouter -> Google Gemini",
      note: "thinkingBudget=0 matching production; $0.75/$3.75 intro rate through 2026-12-31",
      available: trOk,
      blockerReason: trOk ? "" : "no key: needs Google AI Studio / Vertex AI or TokenRouter account",
      invoke: ({ system, user }) =>
        callGeminiNativeViaTokenRouter({
          apiKey: secrets.tokenrouterKey,
          model: "google/gemini-3.8-flash",
          system,
          user,
          maxTokens: NONSTREAM_MAX_TOKENS,
        }, secrets),
    },
    // 5. Gemini 3.1 Flash Lite (no key on Mac; absent from TokenRouter)
    {
      slug: "gemini-3.1-flash-lite",
      modelLabel: "gemini-3.1-flash-lite",
      pricingKey: "gemini-3.1-flash-lite",
      host: "Google AI Studio / Vertex AI / Runware",
      note: "",
      available: false,
      blockerReason: "no key: needs Google AI Studio / Vertex AI (or Runware) account (absent from TokenRouter; no Gemini/Vertex/Runware key on Mac)",
      invoke: null,
    },
    // 6. Qwen4 35B A3B (no usable key / model unavailable)
    {
      slug: "qwen4-35b-a3b",
      modelLabel: "Qwen4 35B A3B",
      pricingKey: "qwen4-35b-a3b",
      host: "Alibaba Cloud Model Studio / OpenRouter",
      note: "",
      available: false,
      blockerReason: "no key: needs Alibaba Cloud Model Studio / OpenRouter account with qwen4-35b-a3b (local qwen.env quota exhausted until 12-18 and model not listed; absent from TokenRouter)",
      invoke: null,
    },
    // 7. Ling 3.2 Flash (Ant) (no key)
    {
      slug: "ling-3.2-flash",
      modelLabel: "Ling 3.2 Flash (Ant)",
      pricingKey: "ling-3.2-flash",
      host: "Ant / InclusionAI / OpenRouter",
      note: "",
      available: false,
      blockerReason: "no key: needs Ant / InclusionAI or OpenRouter account (absent from TokenRouter; no key on Mac)",
      invoke: null,
    },
  ];
}

async function callWithRetry(fn, delayMs, secrets) {
  let lastErr = null;
  const maxAttempts = 5;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const st = e && e.status;
      const msg = (e && e.message) || "";
      const isRateLimit = st === 429 || /too many requests|rate limit/i.test(msg);
      if (st && st >= 400 && st < 500 && !isRateLimit) throw e;
      if (!isRateLimit && attempt >= 2) throw e;
      if (attempt + 1 >= maxAttempts) throw e;
      const baseWait = isRateLimit ? 15000 * (attempt + 1) : 2000 * (attempt + 1);
      const waitMs = Math.max(delayMs, baseWait);
      console.warn(`  retry ${attempt + 1}/${maxAttempts - 1} after error (${redactSecrets(msg, secrets).slice(0, 100)}), waiting ${waitMs}ms`);
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

function loadExistingRun(slug) {
  const p = path.join(OUT_DIR, `${slug}.json`);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, "utf8")); } catch (_) { return null; }
}

function saveRun(run) {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, `${run.slug}.json`), JSON.stringify(run, null, 2) + "\n", "utf8");
}

function regradeAll() {
  const qById = new Map(BAKEOFF_QUESTIONS.map((q) => [q.id, q]));
  const secrets = loadLocalSecrets();
  const specs = buildCandidateSpecs(secrets);
  const runs = [];
  let totalSpendUsd = 0;

  for (const spec of specs) {
    const pricing = PUBLISHED_PRICING[spec.pricingKey];
    const existing = loadExistingRun(spec.slug);
    if (!existing) {
      const noKeyRun = {
        slug: spec.slug,
        modelLabel: spec.modelLabel,
        pricingKey: spec.pricingKey,
        pricing,
        host: spec.host,
        note: spec.note,
        status: spec.available ? "not_run" : "no_key",
        blockerReason: spec.blockerReason || "not run yet",
        ranAt: new Date().toISOString(),
        results: [],
      };
      noKeyRun.totals = summarizeRun(noKeyRun);
      saveRun(noKeyRun);
      runs.push(noKeyRun);
      continue;
    }
    existing.note = spec.note;
    if (existing.status === "ok" && Array.isArray(existing.results)) {
      for (const r of existing.results) {
        const qSpec = qById.get(r.id);
        if (qSpec) {
          r.grade = gradeAnswer(qSpec, r.answerText, { finishReason: r.finishReason, error: r.error });
          r.manualCheckNotes = qSpec.manualCheckNotes;
        }
        r.costUsd = computeCostUsd(pricing, r.inputTokens, r.outputTokens);
        r.prodRefCostUsd = computeProdRefCostUsd(pricing, r.inputTokens, r.outputTokens);
        totalSpendUsd += r.costUsd;
      }
      existing.totals = summarizeRun(existing);
      saveRun(existing);
    }
    runs.push(existing);
  }
  const generatedAt = new Date().toISOString();
  const md = renderMarkdownReport(runs, {
    generatedAt,
    questionCount: BAKEOFF_QUESTIONS.length,
    totalSpendUsd,
    budgetUsd: BUDGET_USD_DEFAULT,
  });
  writeFileSync(REPORT_PATH, md, "utf8");
  writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify({
    generatedAt,
    totalSpendUsd,
    budgetUsd: BUDGET_USD_DEFAULT,
    runs: runs.map((r) => r.totals),
  }, null, 2) + "\n", "utf8");
  console.log(`Regraded ${runs.length} candidates -> ${REPORT_PATH}`);
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.regrade) {
    regradeAll();
    return;
  }

  const secrets = loadLocalSecrets();
  let specs = buildCandidateSpecs(secrets);
  if (args.models && args.models.length) {
    specs = specs.filter((s) => args.models.includes(s.slug));
  }
  const questions = args.limit > 0 ? BAKEOFF_QUESTIONS.slice(0, args.limit) : BAKEOFF_QUESTIONS;

  if (args.dryRun) {
    console.log(`Dry run: ${questions.length} questions, budget $${args.budget.toFixed(2)}`);
    for (const s of specs) {
      console.log(`- ${s.slug} (${s.modelLabel}): ${s.available ? "READY via " + s.host : s.blockerReason}`);
    }
    return;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  let totalSpendUsd = 0;
  const allRuns = [];

  for (const spec of specs) {
    const pricing = PUBLISHED_PRICING[spec.pricingKey];
    if (!spec.available) {
      const noKeyRun = {
        slug: spec.slug,
        modelLabel: spec.modelLabel,
        pricingKey: spec.pricingKey,
        pricing,
        host: spec.host,
        note: spec.note,
        status: "no_key",
        blockerReason: spec.blockerReason,
        ranAt: new Date().toISOString(),
        results: [],
      };
      noKeyRun.totals = summarizeRun(noKeyRun);
      saveRun(noKeyRun);
      allRuns.push(noKeyRun);
      console.log(`[SKIP] ${spec.modelLabel}: ${spec.blockerReason}`);
      continue;
    }

    const existing = loadExistingRun(spec.slug);
    const prevById = new Map((existing && Array.isArray(existing.results) ? existing.results : [])
      .filter((r) => !r.error && r.answerText)
      .map((r) => [r.id, r]));

    const run = {
      slug: spec.slug,
      modelLabel: spec.modelLabel,
      pricingKey: spec.pricingKey,
      pricing,
      host: spec.host,
      note: spec.note,
      status: "ok",
      blockerReason: "",
      ranAt: new Date().toISOString(),
      results: [],
    };

    console.log(`\n[RUN] ${spec.modelLabel} via ${spec.host} (${questions.length} questions)...`);
    for (const q of questions) {
      const cached = prevById.get(q.id);
      if (cached) {
        cached.grade = gradeAnswer(q, cached.answerText, { finishReason: cached.finishReason, error: cached.error });
        cached.costUsd = computeCostUsd(pricing, cached.inputTokens, cached.outputTokens);
        cached.prodRefCostUsd = computeProdRefCostUsd(pricing, cached.inputTokens, cached.outputTokens);
        cached.manualCheckNotes = q.manualCheckNotes;
        totalSpendUsd += cached.costUsd;
        run.results.push(cached);
        console.log(`  ${q.id} [cached] score=${cached.grade.score} (${cached.latencyMs}ms)`);
        continue;
      }

      if (totalSpendUsd >= args.budget) {
        console.warn(`Budget cap $${args.budget.toFixed(2)} reached ($${totalSpendUsd.toFixed(4)} spent); stopping.`);
        break;
      }

      const { system, user } = getProductionPrompts(q.question);
      let entry;
      try {
        const res = await callWithRetry(() => spec.invoke({ system, user }), args.delayMs, secrets);
        const costUsd = computeCostUsd(pricing, res.inputTokens, res.outputTokens);
        const prodRefCostUsd = computeProdRefCostUsd(pricing, res.inputTokens, res.outputTokens);
        totalSpendUsd += costUsd;
        const grade = gradeAnswer(q, res.answerText, { finishReason: res.finishReason });
        entry = {
          id: q.id,
          group: q.group,
          topic: q.topic,
          question: q.question,
          guideline: q.guideline,
          manualCheckNotes: q.manualCheckNotes,
          answerText: res.answerText,
          reasoningText: res.reasoningText,
          finishReason: res.finishReason,
          providerReported: res.providerReported,
          latencyMs: res.latencyMs,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          reasoningTokens: res.reasoningTokens,
          costUsd,
          prodRefCostUsd,
          error: "",
          grade,
        };
        console.log(`  ${q.id} score=${grade.score}${grade.needsLeadReview ? "*" : ""} ${res.latencyMs}ms in=${res.inputTokens} out=${res.outputTokens} $${costUsd.toFixed(5)}`);
      } catch (e) {
        const errText = redactSecrets(e && e.message, secrets);
        const grade = gradeAnswer(q, "", { error: errText });
        entry = {
          id: q.id,
          group: q.group,
          topic: q.topic,
          question: q.question,
          guideline: q.guideline,
          manualCheckNotes: q.manualCheckNotes,
          answerText: "",
          reasoningText: "",
          finishReason: "error",
          providerReported: "",
          latencyMs: 0,
          inputTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
          costUsd: 0,
          prodRefCostUsd: 0,
          error: errText,
          grade,
        };
        console.error(`  ${q.id} ERROR: ${errText}`);
      }
      run.results.push(entry);
      run.totals = summarizeRun(run);
      saveRun(run);
      if (args.delayMs > 0) await sleep(args.delayMs);
    }
    run.totals = summarizeRun(run);
    saveRun(run);
    allRuns.push(run);
  }

  const md = renderMarkdownReport(allRuns, {
    generatedAt: new Date().toISOString(),
    questionCount: questions.length,
    totalSpendUsd,
    budgetUsd: args.budget,
  });
  writeFileSync(REPORT_PATH, md, "utf8");
  writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify({
    generatedAt: new Date().toISOString(),
    totalSpendUsd,
    budgetUsd: args.budget,
    runs: allRuns.map((r) => r.totals),
  }, null, 2) + "\n", "utf8");
  console.log(`\nDone. Total spend: $${totalSpendUsd.toFixed(4)} USD. Report: ${REPORT_PATH}`);
}

const isCli = process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href;
if (isCli) {
  main().catch((e) => {
    console.error("Fatal:", e && e.message ? e.message : e);
    process.exit(1);
  });
}
