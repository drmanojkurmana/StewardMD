/* 2026-12-27: the Runware key on the server had been revoked. Main MaiK fell back to Google, but Ask MaiK in
 * PrepNucleus answered 502 and every citation check failed, silently. One dead key must not do that again. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { onRequest, callGemini } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const ENV = { AI_PROVIDER: "runware", RUNWARE_API_KEY: "revoked", VERTEX_API_KEY: "no-credit", GEMINI_API_KEY: "works", APPCHECK_EMERGENCY_OFF: "1", MAIK_SAFETY_READ: "0" };
const FACT = "Anaemia is a low haemoglobin concentration for age and sex.";
async function outage(run) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("runware")) { calls.push("runware"); return new Response('{"error":{"message":"Invalid API key provided","code":"invalid_api_key"}}', { status: 401 }); }
    if (u.includes("aiplatform")) { calls.push("vertex"); return new Response('{"error":{"code":429,"message":"RESOURCE_EXHAUSTED"}}', { status: 429 }); }
    if (u.includes("generativelanguage")) {
      calls.push("google " + (/models\/([^:]+):/.exec(u) || [])[1]);
      const user = JSON.stringify(JSON.parse(init.body).contents), judge = user.includes("SENTENCES");
      const text = judge ? JSON.stringify({ r: [{ i: 1, s: 1, q: FACT, v: "supported" }] }) : "Low haemoglobin is anaemia.";
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], usageMetadata: {} }));
    }
    return new Response("{}");
  };
  try { return { out: await run(), calls }; } finally { globalThis.fetch = real; }
}

test("the citation check still answers through Google", async () => {
  const { out, calls } = await outage(async () => {
    const request = new Request("https://stewardmd.in/api/ai/cite", { method: "POST", headers: { "content-type": "application/json", origin: "https://stewardmd.in", "X-SMD-Device": "dead-key" },
      body: JSON.stringify({ answer: FACT, question: "what is anaemia", cite2: 1, stage: "first", package: { grounding: [{ diseaseId: "x", name: "Anaemia", knowledge: [{ section: "overview", text: FACT, source: { ref: "x" } }] }] } }) });
    return (await onRequest({ request, env: ENV, params: { path: ["cite"] }, waitUntil() {} })).json();
  });
  assert.equal(out.ok, true, JSON.stringify(calls));
  assert.equal(out.sentences[0].supported, true);
  assert.ok(calls.includes("google gemini-3.1-flash-lite"), calls.join());
});

test("Ask MaiK in PrepNucleus still answers through Google", async () => {
  const src = readFileSync(new URL("../functions/api/ai/_prep-teach.js", import.meta.url), "utf8"), pin = JSON.parse(/providers: (\[[^\]]+\])/.exec(src)[1]);
  const { out, calls } = await outage(() => callGemini(ENV, [{ text: "Explain" }], 400, { model: "gemini-3.1-flash-lite", providers: pin, meta: {} }));
  assert.equal(out, "Low haemoglobin is anaemia.", calls.join());
});
