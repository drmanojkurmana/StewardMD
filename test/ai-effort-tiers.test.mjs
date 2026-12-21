/* test/ai-effort-tiers.test.mjs — MaiK answer effort tiers (LOW / MEDIUM / HIGH),
 * entitlement gating, 2/day KV cap + fallback, real-cost metering per model, and provider fallback. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MODEL_RATES, MODEL_RATE_CHANGES, ALLOWED_MODELS, modelRate, rateConfirmed, envModel, cheapestGeminiModel, estCostInr, doctorUsageSummary } from "../functions/_ai_usage.js";
import { recordUsage } from "../functions/_usage.js";
import { checkCostCap, addTokens, getCredits, inrToMt, ROLE_COST_CAP_DEFAULT } from "../functions/_credits.js";
import { istDay } from "../functions/_counters.js";
import {
  EFFORT_TIERS, TIER_MODELS, effortTiersOn, depthToEffort, tierModel, isPayingSubscriber,
  highQuotaKey, getHighUsage, recordHighUse, resolveExplainTier,
} from "../functions/_maik_tiers.js";

const { onRequest: aiOnRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { onRequest: billingOnRequest } = await import(new URL("../functions/api/billing/[[path]].js", import.meta.url));

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = Object.assign(await crypto.subtle.exportKey("jwk", kp.publicKey), { kid: "tier1", alg: "RS256" });
async function makeToken(uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "tier1" }));
  const p = b64u(JSON.stringify(Object.assign({ aud: "stewardmd-498ec", iss: "https://securetoken.google.com/stewardmd-498ec", sub: uid, iat: now, exp: now + 3600, email: uid + "@example.com", email_verified: true }, claims)));
  return h + "." + p + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(h + "." + p)));
}

function fakeKv(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    _m: m,
    async get(k, t) { const v = m.has(k) ? m.get(k) : null; return t === "json" && v != null ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [], list_complete: true }; },
  };
}

const Q = { question: "management of diabetic ketoacidosis", grounding: [{ diseaseId: "dka", text: "IV fluids and insulin" }] };

async function callAi(env, seg, body, opts = {}) {
  const waits = [];
  const headers = Object.assign({ "Content-Type": "application/json", "X-SMD-Device": opts.dev || "dev-tier" }, opts.headers || {});
  if (opts.stream) headers.Accept = "text/event-stream";
  const req = new Request("https://stewardmd.in/api/ai/" + seg + (opts.stream ? "?stream=1" : ""), {
    method: opts.method || "POST",
    headers,
    body: opts.method === "GET" ? undefined : JSON.stringify(body),
  });
  const res = await aiOnRequest({ request: req, env, params: { path: seg.split("/") }, waitUntil: (p) => waits.push(p) });
  const text = await res.text();
  await Promise.allSettled(waits);
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

test("MODEL_RATES: Luna ($0.10/$0.50), cheapest non-retired Gemini = 3.1-flash-lite, HIGH = gemini-3.8-flash with dated 2027 price step-up", () => {
  assert.deepEqual(EFFORT_TIERS, ["low", "medium", "high"]);
  assert.equal(TIER_MODELS.low, "openai:gpt@6-luna");
  assert.equal(TIER_MODELS.high, "deepseek:v4.1@flash-1214");   // owner 2026-12-10
  assert.equal(effortTiersOn({}), true);
  assert.equal(effortTiersOn({ MAIK_EFFORT_TIERS: "0" }), false);

  // Luna: $0.10 in / $0.50 out per 1M at Rs 96/USD -> 0.0096 / 0.048 INR per 1k
  assert.deepEqual(MODEL_RATES["openai:gpt@6-luna"], { in: 0.0096, out: 0.048 });
  assert.deepEqual(modelRate({}, "openai:gpt@6-luna"), { in: 0.0096, out: 0.048 });
  assert.equal(rateConfirmed({}, "openai:gpt@6-luna"), true);
  // Runware AIR id is never selectable as a Gemini-only envModel
  assert.equal(ALLOWED_MODELS.indexOf("openai:gpt@6-luna"), -1);
  assert.equal(envModel("openai:gpt@6-luna", "fb"), "fb");

  // Medium: Runware DeepSeek V4.1 Flash ($0.15 in / $0.60 out per 1M at Rs 96/USD -> 0.0144 / 0.0576 INR per 1k)
  const after25Retire = Date.parse("2026-12-09T12:00:00Z");
  assert.equal(cheapestGeminiModel(after25Retire), "gemini-3.1-flash-lite");
  assert.equal(TIER_MODELS.medium, "deepseek:v4@flash");   // owner 2026-12-10
  assert.deepEqual(MODEL_RATES["deepseek:v4@flash"], { in: 0.0073, out: 0.0147 });
  assert.deepEqual(MODEL_RATES["deepseek:v4.1@flash-1214"], { in: 0.0144, out: 0.0576 });
  assert.equal(rateConfirmed({}, "deepseek:v4.1@flash-1214"), true);
  assert.equal(ALLOWED_MODELS.indexOf("deepseek:v4.1@flash-1214"), -1);
  assert.equal(envModel("deepseek:v4.1@flash-1214", "fb"), "fb");
  assert.equal(tierModel({}, "low", after25Retire), "openai:gpt@6-luna");
  assert.equal(tierModel({}, "medium", after25Retire), "deepseek:v4@flash");

  // High: Gemini 3.8 Flash (default gemini-3.8-flash; $0.75/$3.75 through 2026-12-31, $1.50/$7.50 starting 2027-01-01)
  assert.equal(tierModel({}, "high", after25Retire), "deepseek:v4.1@flash-1214");
  assert.deepEqual(MODEL_RATES["gemini-3.8-flash"], { in: 0.072, out: 0.360 });
  assert.equal(rateConfirmed({}, "gemini-3.8-flash"), true);
  assert.deepEqual(MODEL_RATE_CHANGES["gemini-3.8-flash"], [{ from: "2027-01-01", in: 0.144, out: 0.720 }]);
  assert.deepEqual(modelRate({}, "gemini-3.8-flash", Date.parse("2026-12-31T23:59:59Z")), { in: 0.072, out: 0.360 });
  assert.deepEqual(modelRate({}, "gemini-3.8-flash", Date.parse("2027-01-01T00:00:00Z")), { in: 0.144, out: 0.720 });
  assert.equal(estCostInr({}, "gemini-3.8-flash", 2000, 1000, null, Date.parse("2026-12-31T12:00:00Z")), 0.504);
  assert.equal(estCostInr({}, "gemini-3.8-flash", 2000, 1000, null, Date.parse("2027-01-01T12:00:00Z")), 1.008);
  assert.deepEqual(MODEL_RATES["gemini-3-flash-preview"], { in: 0.048, out: 0.288 });
  assert.equal(rateConfirmed({}, "gemini-3-flash-preview"), true);
  assert.equal(tierModel({ MAIK_HIGH_MODEL: "gemini-3-flash-preview" }, "high", after25Retire), "gemini-3-flash-preview");

  // Rupee cap limits scaled for 6x MaiK Token markup (10k / 50k MT/day)
  assert.equal(ROLE_COST_CAP_DEFAULT.AI_COST_CAP_STUDENT, "1.6667");
  assert.equal(ROLE_COST_CAP_DEFAULT.AI_COST_CAP_PHYSICIAN_PRO, "8.3333");
});

test("depthToEffort maps brief / normal / detailed cleanly", () => {
  assert.equal(depthToEffort("brief"), "low");
  assert.equal(depthToEffort("normal"), "medium");
  assert.equal(depthToEffort("concise"), "medium");
  assert.equal(depthToEffort(undefined), "medium");
  assert.equal(depthToEffort("detailed"), "high");
  assert.equal(depthToEffort("normal", "low"), "low");
  assert.equal(depthToEffort("brief", "high"), "high");
});

test("entitlement gating: free / trial / free-week / guest NEVER get HIGH; paying subscribers and owners do", async () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  const future = now + 10 * 86400000;
  const past = now - 10 * 86400000;
  const env = { OWNER_EMAILS: "owner@example.com", PRO_FREE_UNTIL: String(future) };

  // Guests, unverified, verified 7-day free week, phone-verified week, expired Pro -> NOT paying
  assert.equal(isPayingSubscriber(env, null, null, now), false, "guest");
  assert.equal(isPayingSubscriber(env, { sub: "u1" }, null, now), false, "unverified free");
  assert.equal(isPayingSubscriber(env, { sub: "u2", verified: true, verifiedAt: now - 1000 }, null, now), false, "verified 7-day free week");
  assert.equal(isPayingSubscriber(env, { sub: "u3", phoneVerified: true, phoneVerifiedAt: now - 1000 }, null, now), false, "phone-verified 7-day free week");
  assert.equal(isPayingSubscriber(env, { sub: "u4", pro: true, proExp: past }, { tier: "pro", tierExp: past }, now), false, "expired subscription");

  // Paying subscriber claims, active paid tier in entitlements, or owner -> paying
  assert.equal(isPayingSubscriber(env, { sub: "u5", pro: true, proExp: future, source: "razorpay" }, null, now), true, "paid pro claim");
  assert.equal(isPayingSubscriber(env, { sub: "u6" }, { tier: "physician", tierExp: future }, now), true, "entitlement record tier");
  assert.equal(isPayingSubscriber(env, { sub: "u7", email: "owner@example.com", email_verified: true }, null, now), true, "owner");
  assert.equal(isPayingSubscriber(env, { sub: "u8", email: "owner@example.com", email_verified: false }, null, now), false, "unverified owner address");

  // Owner 2026-12-10: everyone signed in gets Detailed (HIGH) 2 a day; Pro subscribers 25 a day.
  const kv = fakeKv();
  const freeClaims = { sub: "u2", verified: true, verifiedAt: now - 1000 };
  const freeRes = await resolveExplainTier(env, kv, { doctorKey: "em:u2@example.com", claims: freeClaims, depth: "detailed", now });
  assert.equal(freeRes.requested, "high");
  assert.equal(freeRes.actual, "high");
  assert.equal(freeRes.model, "deepseek:v4.1@flash-1214");
  assert.equal(freeRes.canUseHigh, true);
  assert.equal(freeRes.pro, false);
  assert.equal(freeRes.highLimit, 2);
  assert.equal(freeRes.highRemaining, 2);
  await recordHighUse(kv, "em:u2@example.com", now); await recordHighUse(kv, "em:u2@example.com", now);
  const freeOut = await resolveExplainTier(env, kv, { doctorKey: "em:u2@example.com", claims: freeClaims, depth: "detailed", now });
  assert.equal(freeOut.actual, "medium", "free user's 3rd Detailed answer falls back to Balanced");
  assert.equal(freeOut.reason, "high-daily-limit");
  assert.equal(freeOut.note, "Daily Detailed limit (2 per day) reached. Answered as Balanced.");

  const proRes = await resolveExplainTier(env, kv, { doctorKey: "em:u5@example.com", claims: { sub: "u5", pro: true, proExp: future, source: "razorpay" }, depth: "detailed", now });
  assert.equal(proRes.actual, "high");
  assert.equal(proRes.pro, true);
  assert.equal(proRes.highLimit, 25);
  assert.equal(proRes.highRemaining, 25);

  // No countable account (no key/store): Detailed cannot be metered, so it answers at Balanced.
  const anon = await resolveExplainTier(env, kv, { doctorKey: null, claims: null, depth: "detailed", now });
  assert.equal(anon.actual, "medium");
  assert.equal(anon.reason, "no-account");
});

test("2-per-day HIGH limit in KV + fallback to MEDIUM with short one-line note", async () => {
  const kv = fakeKv();
  const real = globalThis.fetch;
  const modelsHit = [];
  const PAID = { pro: true, proExp: Date.now() + 30 * 86400000, verified: true };
  const tok = await makeToken("paid-1", PAID);

  globalThis.fetch = async (u, init) => {
    const s = String(u);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) {   // owner 2026-12-10: MEDIUM + HIGH are DeepSeek on Runware
      modelsHit.push(JSON.parse(init.body).model);
      return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Clinical guidance." }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 500 } }));
    }
    const m = /models\/([^:?]+)/.exec(s);
    if (m) modelsHit.push(m[1]);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Clinical guidance." }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 },
    }));
  };

  try {
    // Pro limit pinned to 2 here so the 3-call fallback flow stays short (default Pro limit is 25, tested above).
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_RATE_LIMIT_SECONDS: "0.001", MAIK_HIGH_DAILY_LIMIT_PRO: "2" };
    // 1st HIGH
    const r1 = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed", question: Q.question + " 1" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.tierInfo.actual, "high");
    assert.equal(r1.json.tierInfo.model, "deepseek:v4.1@flash-1214");
    assert.equal(r1.json.tierInfo.highUsed, 1);
    assert.equal(r1.json.tierInfo.highRemaining, 1);
    assert.equal(r1.json.tierNote, undefined);

    // 2nd HIGH
    const r2 = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed", question: Q.question + " 2" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(r2.json.tierInfo.actual, "high");
    assert.equal(r2.json.tierInfo.highUsed, 2);
    assert.equal(r2.json.tierInfo.highRemaining, 0);
    assert.equal(r2.json.tierNote, undefined);

    // 3rd HIGH -> falls back to MEDIUM with one short line
    const r3 = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed", question: Q.question + " 3" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(r3.status, 200);
    assert.equal(r3.json.tierInfo.requested, "high");
    assert.equal(r3.json.tierInfo.actual, "medium");
    assert.equal(r3.json.tierInfo.model, "deepseek:v4@flash");
    assert.equal(r3.json.tierInfo.downgraded, true);
    assert.equal(r3.json.tierInfo.reason, "high-daily-limit");
    assert.equal(r3.json.tierNote, "Daily Detailed limit (2 per day) reached. Answered as Balanced.");
    assert.equal(r3.json.tierNote.indexOf("\u2014"), -1, "no em-dash");
    assert.equal(r3.json.tierNote.indexOf("\u2013"), -1, "no en-dash");
    assert.deepEqual(modelsHit, ["deepseek:v4.1@flash-1214", "deepseek:v4.1@flash-1214", "deepseek:v4@flash"]);

    // Usage & billing status reflect 2/2 used, 0 left
    const uRes = await callAi(env, "usage", null, { method: "GET", headers: { Authorization: "Bearer " + tok } });
    assert.deepEqual(uRes.json.effortTiers, { enabled: true, canUseHigh: true, pro: true, highUsed: 2, highLimit: 2, highRemaining: 0 });

    const bRes = await billingOnRequest({
      request: new Request("https://stewardmd.in/api/billing/status", { headers: { Authorization: "Bearer " + tok } }),
      env,
    });
    const bJson = await bRes.json();
    assert.deepEqual(bJson.effortTiers, { enabled: true, canUseHigh: true, pro: true, highUsed: 2, highLimit: 2, highRemaining: 0 });
  } finally { globalThis.fetch = real; }
});

test("failed HIGH generation and cache hit never consume a HIGH slot", async () => {
  const kv = fakeKv();
  const real = globalThis.fetch;
  const PAID = { pro: true, proExp: Date.now() + 30 * 86400000, verified: true };
  const tok = await makeToken("paid-fail", PAID);
  let shouldFail = true;

  globalThis.fetch = async (u) => {
    if (String(u).indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (shouldFail) return new Response(JSON.stringify({ error: { message: "bad" } }), { status: 400 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Cached high answer." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }));
  };

  try {
    const env = { AI_PROVIDER: "developer", GEMINI_API_KEY: "gk", MAIK_KV: kv, MAIK_ANSWER_CACHE: "1", MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const rFail = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(rFail.status, 500);
    assert.equal((await getHighUsage(env, kv, "em:paid-fail@example.com")).used, 0);

    shouldFail = false;
    const r1 = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(r1.json.tierInfo.highUsed, 1);

    const rHit = await callAi(env, "explain", Object.assign({}, Q, { depth: "detailed" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(rHit.json.cached, true);
    assert.equal(rHit.json.tierInfo.highUsed, 1, "cache hit must not consume second slot");
  } finally { globalThis.fetch = real; }
});

test("metering maths per model in ledgers: Luna < Medium Gemini < High Gemini, wallet & usage reflect exact MODEL_RATES", async () => {
  const DAY = istDay(Date.now());
  const PAID = { pro: true, proExp: Date.now() + 30 * 86400000, verified: true };
  const real = globalThis.fetch;

  globalThis.fetch = async (u) => {
    const s = String(u);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) {
      return new Response(JSON.stringify({
        choices: [{ message: { role: "assistant", content: "Luna answer." }, finish_reason: "stop" }],
        usage: { prompt_tokens: 2000, completion_tokens: 1000, total_tokens: 3000 },
      }));
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Gemini answer." }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1000 },
    }));
  };

  async function measure(uid, depth) {
    const kv = fakeKv();
    const key = "em:" + uid + "@example.com";
    await addTokens(kv, key, 10000);
    const tok = await makeToken(uid, PAID);
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    await callAi(env, "explain", Object.assign({}, Q, { depth }), { headers: { Authorization: "Bearer " + tok } });
    const sum = await doctorUsageSummary(env, kv, key, Date.now());
    const glob = await kv.get("maik:global:" + DAY, "json");
    const docRec = await kv.get("aiu:doc:" + key + ":" + DAY, "json");
    const cc = await checkCostCap(Object.assign({ AI_COST_CAP_ON: "1", AI_DAILY_COST_CAP_INR: "0.01" }, env), kv, key, 0.01, Date.now());
    return { sum, glob, docRec, walletLeftMt: inrToMt(await getCredits(kv, key)), cc };
  }

  try {
    const low = await measure("m-low", "brief");
    const med = await measure("m-med", "normal");
    const high = await measure("m-high", "detailed");

    // 2000 in + 1000 out:
    // Luna:   2*0.0096 + 1*0.048  = 0.0672 INR (~134 MT)
    // Medium (DeepSeek V4 Flash):   2*0.0073 + 1*0.0147 = 0.0293 INR
    // High (DeepSeek V4.1 Flash):   2*0.0144 + 1*0.0576 = 0.0864 INR
    const highRate = modelRate({}, "deepseek:v4.1@flash-1214");
    const expectedHighCost = 2 * highRate.in + 1 * highRate.out;
    assert.ok(Math.abs(expectedHighCost - 0.0864) < 1e-9);
    assert.ok(Math.abs(low.glob.cost - 0.0672) < 1e-6, "global ledger Luna cost: " + low.glob.cost);
    assert.ok(Math.abs(med.glob.cost - 0.0293) < 1e-6, "global ledger Medium cost: " + med.glob.cost);
    assert.ok(Math.abs(high.glob.cost - expectedHighCost) < 1e-6, "global ledger High cost: " + high.glob.cost);

    assert.equal(low.sum.estCostInr, 0.07);
    assert.equal(med.sum.estCostInr, 0.03);
    assert.equal(high.sum.estCostInr, Math.round(expectedHighCost * 100) / 100);
    assert.equal(low.sum.tokens, 3000, "tokens counted once (no double count between aiu:doc and aiu:spend)");
    assert.equal(high.sum.tokens, 3000);

    assert.equal(low.docRec.req, 1);
    assert.equal(high.docRec.req, 1);

    // owner 2026-12-10: per token, DeepSeek V4 (MEDIUM) is cheaper than Luna (LOW); HIGH stays the dearest.
    assert.ok(med.sum.estCostInr < low.sum.estCostInr && low.sum.estCostInr < high.sum.estCostInr, "Medium < Luna < High");
    assert.ok(med.walletLeftMt > low.walletLeftMt && low.walletLeftMt > high.walletLeftMt, "wallet deducts by each tier's real rate");
  } finally { globalThis.fetch = real; }
});

test("provider fallback order stays unchanged: LOW uses Runware first & falls back to Vertex->Developer on failure; MEDIUM/HIGH keep Vertex->Developer->Runware", async () => {
  const real = globalThis.fetch;
  const PAID = { pro: true, proExp: Date.now() + 30 * 86400000, verified: true };
  const tok = await makeToken("fb-1", PAID);

  // Case 1: LOW fails on Runware (502) -> falls back to Vertex with medium Gemini model
  let hits = [];
  globalThis.fetch = async (u, init) => {
    const s = String(u);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) {
      hits.push("runware:" + JSON.parse(init.body).model);
      return new Response(JSON.stringify({ error: { message: "down" } }), { status: 502 });
    }
    if (s.indexOf("aiplatform") >= 0) {
      hits.push("vertex:" + /models\/([^:?]+)/.exec(s)[1]);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "fallback ok" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 1000 } }));
    }
    hits.push("dev");
    return new Response("{}");
  };

  try {
    const kv1 = fakeKv();
    const env1 = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", GEMINI_API_KEY: "gk", RUNWARE_API_KEY: "rk", MAIK_KV: kv1, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const rLowFb = await callAi(env1, "explain", Object.assign({}, Q, { depth: "brief" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(rLowFb.status, 200);
    assert.deepEqual(hits, ["runware:openai:gpt@6-luna", "vertex:gemini-3.1-flash-lite"]);
    assert.equal(rLowFb.json.tierInfo.model, "gemini-3.1-flash-lite", "reports actual fallback model");
    const glob1 = await kv1.get("maik:global:" + istDay(Date.now()), "json");
    assert.ok(Math.abs(glob1.cost - 0.168) < 1e-6, "meters actual fallback Gemini model cost (0.024 + 0.144)");

    // Case 2: MEDIUM fails on Runware (502) -> falls back to Vertex with gemini-3.1-flash-lite
    hits = [];
    globalThis.fetch = async (u, init) => {
      const s = String(u);
      if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
      if (s.indexOf("api.runware.ai") >= 0) { hits.push("runware:" + JSON.parse(init.body).model); return new Response(JSON.stringify({ error: { message: "down" } }), { status: 502 }); }
      if (s.indexOf("aiplatform") >= 0) { hits.push("vertex:" + /models\/([^:?]+)/.exec(s)[1]); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "med fallback ok" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 1000 } })); }
      hits.push("dev");
      return new Response("{}");
    };
    const kv2 = fakeKv();
    const env2 = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", GEMINI_API_KEY: "gk", RUNWARE_API_KEY: "rk", MAIK_KV: kv2, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const rMedFb = await callAi(env2, "explain", Object.assign({}, Q, { depth: "normal" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(rMedFb.status, 200);
    assert.deepEqual(hits, ["runware:deepseek:v4@flash", "vertex:gemini-3.1-flash-lite"]);
    assert.equal(rMedFb.json.tierInfo.model, "gemini-3.1-flash-lite", "reports actual fallback Gemini model");
    const glob2 = await kv2.get("maik:global:" + istDay(Date.now()), "json");
    assert.ok(Math.abs(glob2.cost - 0.168) < 1e-6, "meters Flash-Lite rate on MEDIUM provider fallback (0.024 + 0.144)");

    // Case 3: HIGH with AI_PROVIDER=vertex -> Vertex fails -> Developer fails -> Runware fallback
    hits = [];
    globalThis.fetch = async (u, init) => {
      const s = String(u);
      if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
      if (s.indexOf("aiplatform") >= 0) { hits.push("vertex"); return new Response(JSON.stringify({ error: { message: "429" } }), { status: 429 }); }
      if (s.indexOf("generativelanguage") >= 0) { hits.push("developer"); return new Response(JSON.stringify({ error: { message: "403" } }), { status: 403 }); }
      if (s.indexOf("api.runware.ai") >= 0) { hits.push("runware:" + JSON.parse(init.body).model); return new Response(JSON.stringify({ choices: [{ message: { content: "rw fb" }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 1000 } })); }
      return new Response("{}");
    };
    const kv3 = fakeKv();
    const env3 = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", GEMINI_API_KEY: "gk", RUNWARE_API_KEY: "rk", MAIK_KV: kv3, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const rHighFb = await callAi(env3, "explain", Object.assign({}, Q, { depth: "detailed" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(rHighFb.status, 200);
    // owner 2026-12-10: HIGH is DeepSeek V4.1 Flash on Runware, tried first; Gemini is no longer asked.
    assert.deepEqual(hits, ["runware:deepseek:v4.1@flash-1214"]);
    assert.equal(rHighFb.json.tierInfo.model, "deepseek:v4.1@flash-1214");
    const glob3 = await kv3.get("maik:global:" + istDay(Date.now()), "json");
    assert.ok(Math.abs(glob3.cost - 0.072) < 1e-6, "meters V4.1 rate (1000 in x 0.0144 + 1000 out x 0.0576)");
  } finally { globalThis.fetch = real; }
});

test("live SSE stream respects tiers, emits tierInfo/tierNote in done event, and meters actual model", async () => {
  const real = globalThis.fetch;
  const kv = fakeKv();
  const PAID = { pro: true, proExp: Date.now() + 30 * 86400000, verified: true };
  const tok = await makeToken("sse-1", PAID);
  const frames = [
    "data: " + JSON.stringify({ choices: [{ delta: { content: "Luna " } }] }),
    "data: " + JSON.stringify({ choices: [{ delta: { content: "SSE" } }] }),
    "data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 1000, completion_tokens: 1000 } }),
    "data: [DONE]",
  ].join("\n\n") + "\n\n";

  globalThis.fetch = async (u) => {
    const s = String(u);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) return new Response(frames, { headers: { "content-type": "text/event-stream" } });
    return new Response("{}");
  };

  try {
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_LIVE_STREAM: "1", MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const r = await callAi(env, "explain", Object.assign({}, Q, { depth: "brief" }), { stream: true, headers: { Authorization: "Bearer " + tok } });
    assert.equal(r.status, 200);
    const doneLine = r.text.split("\n").find((l) => l.indexOf('"done":true') >= 0);
    assert.ok(doneLine, "SSE has done event");
    const doneEvt = JSON.parse(doneLine.replace(/^data:\s*/, ""));
    assert.equal(doneEvt.tierInfo.actual, "low");
    assert.equal(doneEvt.tierInfo.model, "openai:gpt@6-luna");
    const glob = await kv.get("maik:global:" + istDay(Date.now()), "json");
    assert.ok(Math.abs(glob.cost - 0.0576) < 1e-6);
  } finally { globalThis.fetch = real; }
});

test("recordUsage applies post-2026 dated price step-up for gemini-3.8-flash", async () => {
  const kvPre = fakeKv();
  const kvPost = fakeKv();
  const makeGate = (store) => ({
    meter: true,
    store,
    id: "fb:u1",
    costKey: "em:u1@example.com",
    type: "general",
    env: {},
    cfg: { priceInInrPer1k: 0.024, priceOutInrPer1k: 0.144, priceAudioInInrPer1k: 0.096, costAlertInr: 500, costHardStopInr: 1000 },
    _day: "2026-12-31",
    _month: "2026-12",
    u: { general: 0, case: 0, intent: 0, ocr: 0, pdfPages: 0, tokens: 0 },
    m: { tokens: 0 },
    g: { cost: 0, req: 0, blocked: 0 },
  });
  const preRes = await recordUsage(makeGate(kvPre), { inTok: 2000, outTok: 1000, model: "gemini-3.8-flash", status: "success", now: Date.parse("2026-12-31T18:00:00Z") });
  const postRes = await recordUsage(makeGate(kvPost), { inTok: 2000, outTok: 1000, model: "gemini-3.8-flash", status: "success", now: Date.parse("2027-01-01T00:00:00Z") });
  assert.ok(Math.abs(preRes.cost - 0.504) < 1e-6);
  assert.ok(Math.abs(postRes.cost - 1.008) < 1e-6);
});
