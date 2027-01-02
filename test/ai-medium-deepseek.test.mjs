/* test/ai-medium-deepseek.test.mjs — MaiK MEDIUM tier on Runware DeepSeek V4.1 Flash:
 * tier map, Runware non-thinking request shape, metering maths, 20 s first-token speed guard
 * (fake timers) falling back to gemini-3.1-flash-lite, logging without PHI, and daily counters. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MODEL_RATES, ALLOWED_MODELS, allowedModels, envModel, overrideModel, rateConfirmed, modelRate, estCostInr, globalUsageReport } from "../functions/_ai_usage.js";
import { TIER_MODELS, RUNWARE_MEDIUM_MODEL, MEDIUM_FIRST_TOKEN_MS_DEFAULT, mediumFirstTokenMs, tierModel } from "../functions/_maik_tiers.js";
import { recordMediumSpeed, readMediumSpeed, istDay } from "../functions/_counters.js";
import { runwareGenerate } from "../functions/_runware.js";

const { onRequest: aiOnRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

let DatabaseSync = null;
try { ({ DatabaseSync } = await import("node:sqlite")); } catch (e) {}
const SKIP_SQLITE = DatabaseSync ? false : "node:sqlite unavailable";

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args),
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      await new Promise((r) => setImmediate(r));
      db.exec("BEGIN");
      try { list.forEach((s) => s._exec()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
      return [];
    },
  };
}

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = Object.assign(await crypto.subtle.exportKey("jwk", kp.publicKey), { kid: "med1", alg: "RS256" });
async function makeToken(uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "med1" }));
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

const flush = () => new Promise((r) => setImmediate(r));
// Authentication runs on real time before the simulated streaming clock starts.
const realTimeout = globalThis.setTimeout;
async function waitUntilCond(pred) {
  const deadline = performance.now() + 5000;
  while (!pred()) {
    if (performance.now() >= deadline) throw new Error("mock stream did not start within 5 seconds");
    await new Promise((resolve) => realTimeout(resolve, 2));
  }
}

const Q = {
  question: "patient Ramesh Patel 58M management of acute pulmonary oedema",
  grounding: [{ diseaseId: "hf", text: "IV furosemide, nitrates, non-invasive ventilation." }],
};

async function callExplain(env, body, opts = {}) {
  const waits = [];
  const headers = Object.assign({ "Content-Type": "application/json", "X-SMD-Device": opts.dev || "dev-med" }, opts.headers || {});
  if (opts.stream) headers.Accept = "text/event-stream";
  const req = new Request("https://stewardmd.in/api/ai/explain" + (opts.query || (opts.stream ? "?stream=1" : "")), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const res = await aiOnRequest({ request: req, env, params: { path: ["explain"] }, waitUntil: (p) => waits.push(p) });
  const text = await res.text();
  await Promise.allSettled(waits);
  return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

test("tier map, MODEL_RATES, and Gemini-only console list exclusion for deepseek:v4.1@flash-1214", () => {
  assert.equal(RUNWARE_MEDIUM_MODEL, "deepseek:v4@flash");
  assert.equal(TIER_MODELS.low, "openai:gpt@6-luna");
  assert.equal(TIER_MODELS.medium, "deepseek:v4@flash");
  assert.equal(TIER_MODELS.high, "deepseek:v4.1@flash-1214");
  assert.equal(tierModel({}, "medium"), "deepseek:v4@flash");
  assert.equal(MEDIUM_FIRST_TOKEN_MS_DEFAULT, 20000);
  assert.equal(mediumFirstTokenMs({}), 20000);
  assert.equal(mediumFirstTokenMs({ MAIK_MEDIUM_FIRST_TOKEN_MS: "15000" }), 15000);
  assert.equal(mediumFirstTokenMs({ MAIK_MEDIUM_FIRST_TOKEN_MS: "bad" }), 20000);

  // $0.15 in / $0.60 out per 1M at Rs 96/USD -> 0.0144 / 0.0576 INR per 1k
  assert.deepEqual(MODEL_RATES["deepseek:v4.1@flash-1214"], { in: 0.0144, out: 0.0576 });
  assert.deepEqual(modelRate({}, "deepseek:v4.1@flash-1214"), { in: 0.0144, out: 0.0576 });
  assert.equal(rateConfirmed({}, "deepseek:v4.1@flash-1214"), true);
  assert.equal(estCostInr({}, "deepseek:v4.1@flash-1214", 2000, 1000), 0.0864);

  // Excluded from Gemini-only console list (like Luna)
  assert.equal(ALLOWED_MODELS.indexOf("deepseek:v4.1@flash-1214"), -1);
  assert.equal(allowedModels().indexOf("deepseek:v4.1@flash-1214"), -1);
  assert.equal(envModel("deepseek:v4.1@flash-1214", "fb"), "fb");
  assert.equal(overrideModel("deepseek:v4.1@flash-1214"), null);
});

test("MEDIUM -> DeepSeek on Runware request shape (non-thinking, system prompt, SSE) + metering + D1/KV counters", { skip: SKIP_SQLITE }, async () => {
  const real = globalThis.fetch;
  const kv = fakeKv();
  const db = d1();
  const tok = await makeToken("med-shape", { verified: true });
  const captured = [];

  const sseBody = [
    "data: " + JSON.stringify({ choices: [{ delta: { content: "Give IV furosemide " } }] }),
    "data: " + JSON.stringify({ choices: [{ delta: { content: "and sublingual nitrates." }, finish_reason: "stop" }] }),
    "data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 2000, completion_tokens: 1000, total_tokens: 3000 } }),
    "data: [DONE]",
  ].join("\n\n") + "\n\n";

  globalThis.fetch = async (url, init) => {
    const s = String(url);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) {
      captured.push({ url: s, headers: init.headers, body: JSON.parse(init.body) });
      return new Response(sseBody, { status: 200, headers: { "content-type": "text/event-stream" } });
    }
    throw new Error("unexpected fetch: " + s);
  };

  try {
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk-secret", MAIK_KV: kv, UPDATES_DB: db, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const r = await callExplain(env, Object.assign({}, Q, { depth: "normal" }), { headers: { Authorization: "Bearer " + tok } });
    assert.equal(r.status, 200);
    assert.equal(r.json.text, "Give IV furosemide and sublingual nitrates.");
    assert.equal(r.json.tierInfo.actual, "medium");
    assert.equal(r.json.tierInfo.model, "deepseek:v4@flash");

    // Request shape
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, "https://api.runware.ai/v1/chat/completions");
    assert.equal(captured[0].headers.Authorization, "Bearer rk-secret");
    const b = captured[0].body;
    assert.equal(b.model, "deepseek:v4@flash");
    assert.equal(b.thinking, undefined, "Runware rejects the thinking parameter");
    assert.equal(b.reasoning_effort, "none");
    assert.equal(b.stream, true);
    assert.deepEqual(b.stream_options, { include_usage: true });
    assert.equal(b.messages[0].role, "system");
    assert.match(b.messages[0].content, /You are MaiK, a knowledgeable clinical AI assistant/);
    assert.equal(b.messages[1].role, "user");
    assert.match(b.messages[1].content, /acute pulmonary oedema/);

    // Metering maths (2000 in + 1000 out at V4 Flash 0.0073 / 0.0147 = 0.0293 INR)
    const day = istDay(Date.now());
    const d1Cost = await db.prepare("SELECT n FROM ai_counters WHERE day = ? AND k = 'maik.cost'").bind(day).first();
    assert.ok(d1Cost && Math.abs(d1Cost.n - 0.0293) < 1e-6, "D1 maik.cost=" + (d1Cost && d1Cost.n));

    // Per-answer speed counters in D1 (_counters.js) and surfaced on globalUsageReport
    const speed = await readMediumSpeed(env, kv, day);
    assert.equal(speed.req, 1);
    assert.equal(speed.firstTokN, 1);
    assert.ok(speed.firstTokMs >= 0 && speed.totalMs >= 0);
    assert.equal(speed.fallback, 0);
    assert.equal(speed.byModel["deepseek:v4@flash"], 1);
    const rep = await globalUsageReport(env, kv, Date.now());
    assert.equal(rep.mediumSpeed.req, 1);
    assert.equal(rep.mediumSpeed.byModel["deepseek:v4@flash"], 1);
  } finally { globalThis.fetch = real; }
});

test("20 s speed guard (fake timers): no first token in 20 s aborts DeepSeek, falls back to gemini-3.1-flash-lite, charges Flash-Lite, logs no PHI, records counters", async (t) => {
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const logs = [];
  console.log = (...args) => logs.push(args.join(" "));
  const kv = fakeKv();
  const tok = await makeToken("med-timeout", { verified: true });
  const nowStart = Date.parse("2026-12-10T10:00:00Z");
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: nowStart });

  let runwareSignal = null;
  let runwareStarted = false;
  let vertexModel = null;

  globalThis.fetch = (url, init) => {
    const s = String(url);
    if (s.indexOf("securetoken@system") >= 0) {
      return Promise.resolve(new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } }));
    }
    if (s.indexOf("api.runware.ai") >= 0) {
      runwareStarted = true;
      runwareSignal = init.signal;
      // Hang forever on SSE stream until aborted
      const stalledStream = new ReadableStream({ start() {} });
      return Promise.resolve(new Response(stalledStream, { status: 200, headers: { "content-type": "text/event-stream" } }));
    }
    if (s.indexOf("aiplatform") >= 0) {
      const m = /models\/([^:?]+)/.exec(s);
      vertexModel = m && m[1];
      return Promise.resolve(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Flash-Lite fallback answer." }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1000 },
      })));
    }
    return Promise.resolve(new Response("{}"));
  };

  try {
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const p = callExplain(env, Object.assign({}, Q, { depth: "normal" }), { headers: { Authorization: "Bearer " + tok } });

    await waitUntilCond(() => runwareStarted);
    assert.equal(runwareSignal.aborted, false, "not aborted before 20 s");
    t.mock.timers.tick(19999);
    await flush();
    assert.equal(runwareSignal.aborted, false, "not aborted at 19.999 s");

    t.mock.timers.tick(1);
    const res = await p;

    assert.equal(runwareSignal.aborted, true, "Runware request aborted at 20 s");
    assert.equal(vertexModel, "gemini-3.1-flash-lite");
    assert.equal(res.status, 200);
    assert.equal(res.json.text, "Flash-Lite fallback answer.");
    assert.equal(res.json.tierInfo.actual, "medium");
    assert.equal(res.json.tierInfo.model, "gemini-3.1-flash-lite");

    // Charged at gemini-3.1-flash-lite rate: 2 * 0.024 + 1 * 0.144 = 0.1920 INR
    const day = istDay(Date.now());
    const glob = await kv.get("maik:global:" + day, "json");
    assert.ok(Math.abs(glob.cost - 0.1920) < 1e-6, "charged at Flash-Lite rate: " + glob.cost);

    // Fallback log: contains reason and timings, NO question text and NO PHI
    const fbLog = logs.find((l) => l.indexOf("[MaiK medium fallback]") >= 0);
    assert.ok(fbLog, "logged fallback line");
    const parsed = JSON.parse(fbLog.replace(/^\[MaiK medium fallback\]\s*/, ""));
    assert.equal(parsed.reason, "first_token_timeout");
    assert.equal(parsed.limitMs, 20000);
    assert.equal(parsed.waitMs, 20000);
    assert.equal(parsed.to, "gemini-3.1-flash-lite");
    assert.equal(fbLog.indexOf("Ramesh"), -1, "no PHI in fallback log");
    assert.equal(fbLog.indexOf("pulmonary oedema"), -1, "no question text in fallback log");

    // Daily speed & fallback counters (KV fallback path)
    const speed = await readMediumSpeed(env, kv, day);
    assert.equal(speed.req, 1);
    assert.equal(speed.fallback, 1);
    assert.equal(speed.byFallback.first_token_timeout, 1);
    assert.equal(speed.byModel["gemini-3.1-flash-lite"], 1);
    assert.ok(speed.totalMs >= 20000);
  } finally {
    console.log = realLog;
    globalThis.fetch = realFetch;
  }
});

test("20 s speed guard (fake timers): first token at 5 s disarms guard even when total stream finishes at 24 s", async (t) => {
  const realFetch = globalThis.fetch;
  const kv = fakeKv();
  const tok = await makeToken("med-slow-stream", { verified: true });
  const nowStart = Date.parse("2026-12-10T10:00:00Z");
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: nowStart });

  let runwareSignal = null;
  let ctrlRef = null;
  let vertexCalls = 0;

  globalThis.fetch = (url, init) => {
    const s = String(url);
    if (s.indexOf("securetoken@system") >= 0) return Promise.resolve(new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } }));
    if (s.indexOf("api.runware.ai") >= 0) {
      runwareSignal = init.signal;
      const body = new ReadableStream({ start(controller) { ctrlRef = controller; } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }));
    }
    if (s.indexOf("aiplatform") >= 0) { vertexCalls++; }
    return Promise.resolve(new Response("{}"));
  };

  try {
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const p = callExplain(env, Object.assign({}, Q, { depth: "normal" }), { headers: { Authorization: "Bearer " + tok } });

    await waitUntilCond(() => !!ctrlRef);
    const enc = new TextEncoder();
    t.mock.timers.tick(5000);
    ctrlRef.enqueue(enc.encode("data: " + JSON.stringify({ choices: [{ delta: { content: "First token " } }] }) + "\n\n"));
    await flush();

    // Advance another 19 s (24 s total > 20 s first-token limit!) -> must NOT abort
    t.mock.timers.tick(19000);
    await flush();
    assert.equal(runwareSignal.aborted, false, "must not abort after first token arrived at 5 s");

    ctrlRef.enqueue(enc.encode("data: " + JSON.stringify({ choices: [{ delta: { content: "and finish." }, finish_reason: "stop" }] }) + "\n\n"));
    ctrlRef.enqueue(enc.encode("data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 2000, completion_tokens: 1000 } }) + "\n\n"));
    ctrlRef.enqueue(enc.encode("data: [DONE]\n\n"));
    ctrlRef.close();

    const res = await p;
    assert.equal(vertexCalls, 0);
    assert.equal(res.status, 200);
    assert.equal(res.json.text, "First token and finish.");
    assert.equal(res.json.tierInfo.model, "deepseek:v4@flash");

    const day = istDay(Date.now());
    const glob = await kv.get("maik:global:" + day, "json");
    assert.ok(Math.abs(glob.cost - 0.0293) < 1e-6);

    const speed = await readMediumSpeed(env, kv, day);
    assert.equal(speed.req, 1);
    assert.equal(speed.fallback, 0);
    assert.equal(speed.firstTokMs, 5000);
    assert.equal(speed.totalMs, 24000);
    assert.equal(speed.ttft["5_10s"], 1);
  } finally { globalThis.fetch = realFetch; }
});

test("live SSE stream (/explain?stream=1&livestream=1) enforces MAIK_MEDIUM_FIRST_TOKEN_MS and falls back cleanly to Flash-Lite", async (t) => {
  const realFetch = globalThis.fetch;
  const kv = fakeKv();
  const tok = await makeToken("med-live-sse", { verified: true });
  const nowStart = Date.parse("2026-12-10T10:00:00Z");
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: nowStart });

  let runwareOpened = false;
  let runwareCancelled = false;
  let vertexStreamModel = null;

  globalThis.fetch = (url) => {
    const s = String(url);
    if (s.indexOf("securetoken@system") >= 0) return Promise.resolve(new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } }));
    if (s.indexOf("api.runware.ai") >= 0) {
      runwareOpened = true;
      const stalled = new ReadableStream({ start() {}, cancel() { runwareCancelled = true; } });
      return Promise.resolve(new Response(stalled, { status: 200, headers: { "content-type": "text/event-stream" } }));
    }
    if (s.indexOf("aiplatform") >= 0) {
      const m = /models\/([^:?]+)/.exec(s);
      vertexStreamModel = m && m[1];
      const gemFrames = [
        "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: "Live Flash-Lite fallback" }] } }] }),
        "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: " works." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1000 } }),
      ].join("\r\n\r\n") + "\r\n\r\n";
      return Promise.resolve(new Response(gemFrames, { status: 200, headers: { "content-type": "text/event-stream" } }));
    }
    return Promise.resolve(new Response("{}"));
  };

  try {
    const env = {
      AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk",
      MAIK_KV: kv, MAIK_LIVE_STREAM: "1", MAIK_MEDIUM_FIRST_TOKEN_MS: "15000", MAIK_RATE_LIMIT_SECONDS: "0.001",
    };
    const p = callExplain(env, Object.assign({}, Q, { depth: "normal" }), { stream: true, query: "?stream=1&livestream=1", headers: { Authorization: "Bearer " + tok } });

    await waitUntilCond(() => runwareOpened);
    await flush();
    t.mock.timers.tick(15000);
    const res = await p;

    assert.equal(runwareCancelled, true);
    assert.equal(vertexStreamModel, "gemini-3.1-flash-lite");
    assert.equal(res.status, 200);
    const doneLine = res.text.split("\n").find((l) => l.indexOf('"done":true') >= 0);
    assert.ok(doneLine, "SSE contains done event");
    const doneEvt = JSON.parse(doneLine.replace(/^data:\s*/, ""));
    assert.equal(doneEvt.stalled, undefined);
    assert.equal(doneEvt.tierInfo.model, "gemini-3.1-flash-lite");
    assert.equal(doneEvt._t.model, "gemini-3.1-flash-lite");

    const day = istDay(Date.now());
    const glob = await kv.get("maik:global:" + day, "json");
    assert.ok(Math.abs(glob.cost - 0.1920) < 1e-6);
    const speed = await readMediumSpeed(env, kv, day);
    assert.equal(speed.fallback, 1);
    assert.equal(speed.byFallback.first_token_timeout, 1);
  } finally { globalThis.fetch = realFetch; }
});

test("runwareGenerate turns deepseek thinking off via reasoning_effort (never the rejected thinking field) and leaves Luna untouched", async () => {
  const bodies = [];
  const fakeFetch = async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  };
  await runwareGenerate({ RUNWARE_API_KEY: "rk" }, [{ text: "q" }], { model: "deepseek:v4.1@flash-1214", system: "SYS" }, fakeFetch);
  await runwareGenerate({ RUNWARE_API_KEY: "rk" }, [{ text: "q" }], { model: "openai:gpt@6-luna", system: "SYS" }, fakeFetch);
  await runwareGenerate({ RUNWARE_API_KEY: "rk", RUNWARE_REASONING: "off" }, [{ text: "q" }], { model: "deepseek:v4@flash", system: "SYS" }, fakeFetch);
  assert.equal(bodies[2].thinking, undefined);
  assert.equal(bodies[2].reasoning_effort, "none", "RUNWARE_REASONING=off must not let deepseek think");
  assert.equal(bodies[0].thinking, undefined);
  assert.equal(bodies[0].reasoning_effort, "none");
  assert.equal(bodies[1].thinking, undefined);
  assert.equal(bodies[1].reasoning_effort, "none");
});
