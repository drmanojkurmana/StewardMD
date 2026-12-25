import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuestionImages, imageDailyLimit, getImageUsage, recordImageUse, imageQuotaKey, nextImagePlan, imageLimitMessage, MAX_IMAGES_PER_QUESTION } from "../functions/_maik_images.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

function memStore() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); } };
}

test("parseQuestionImages: accepts up to 3 data URLs, rejects bad ones", () => {
  assert.deepEqual(parseQuestionImages(undefined), { count: 0, parts: [] });
  const ok = parseQuestionImages([PNG, { mime: "image/jpeg", data: "/9j/4AAQ" }]); // real JPEG magic bytes
  assert.equal(ok.count, 2);
  assert.deepEqual(ok.parts[0], { inline_data: { mime_type: "image/png", data: "iVBORw0KGgo=" } });
  assert.equal(MAX_IMAGES_PER_QUESTION, 3);
  assert.ok(parseQuestionImages([PNG, PNG, PNG, PNG]).error);
  assert.ok(parseQuestionImages("x").error);
  assert.ok(parseQuestionImages(["data:application/pdf;base64,AAAA"]).error);
  assert.ok(parseQuestionImages(["data:image/png;base64,<script>"]).error);
  assert.ok(parseQuestionImages([{ mime: "image/png", data: "A".repeat(2800001) }]).error);
});

test("imageDailyLimit: owner's per-plan ladder, unknown plan = free, env override", () => {
  const want = { free: 5, trainee: 5, coresident: 8, pro: 10, physician: 15, physicianpro: 20, ultimate: 30 };
  for (const p of Object.keys(want)) assert.equal(imageDailyLimit({}, p), want[p], p);
  assert.equal(imageDailyLimit({}, "nonsense"), 5);
  assert.equal(imageDailyLimit({ MAIK_IMAGE_LIMIT_PRO: "12" }, "pro"), 12);
  assert.equal(imageDailyLimit({ MAIK_IMAGE_LIMIT_PRO: "-1" }, "pro"), 10);
});

test("image counter is per doctor per IST day and separate from the HIGH counter", async () => {
  const s = memStore();
  const now = Date.UTC(2026, 11, 18, 6, 0, 0);
  assert.equal(await getImageUsage(s, "fb:u1", now), 0);
  assert.equal(await recordImageUse(s, "fb:u1", 3, now), 3);
  assert.equal(await recordImageUse(s, "fb:u1", 2, now), 5);
  assert.equal(await getImageUsage(s, "fb:u2", now), 0);
  assert.equal(await getImageUsage(s, "fb:u1", now + 86400000), 0, "resets next day");
  assert.ok(imageQuotaKey("fb:u1", now).startsWith("aiu:img:fb:u1:"));
  assert.ok([...s.m.keys()].every((k) => k.indexOf("aiu:high:") !== 0));
  assert.equal(await recordImageUse(s, "", 1, now), 0, "no account, nothing counted");
});

test("limit message points at the next plan with more images", () => {
  assert.equal(nextImagePlan({}, "free"), "coresident");
  assert.equal(nextImagePlan({}, "pro"), "physician");
  assert.equal(nextImagePlan({}, "ultimate"), null);
  assert.match(imageLimitMessage({}, "pro", 10), /today's 10 image uploads.*Physician includes 15 a day/);
  assert.doesNotMatch(imageLimitMessage({}, "ultimate", 30), /includes/);
  assert.doesNotMatch(imageLimitMessage({}, "pro", 10), /—/, "no em-dash in app text");
});

/* Handler: POST /api/ai/explain with images. */
const { onRequest: aiOnRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = Object.assign(await crypto.subtle.exportKey("jwk", kp.publicKey), { kid: "img1", alg: "RS256" });
async function makeToken(uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "img1" }));
  const p = b64u(JSON.stringify(Object.assign({ aud: "stewardmd-498ec", iss: "https://securetoken.google.com/stewardmd-498ec", sub: uid, iat: now, exp: now + 3600, email: uid + "@example.com", email_verified: true }, claims)));
  return h + "." + p + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(h + "." + p)));
}
function fakeKv() {
  const m = new Map();
  return { _m: m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return t === "json" && v != null ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
}
async function explain(env, body, headers = {}) {
  const waits = [];
  const req = new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: Object.assign({ "Content-Type": "application/json", "X-SMD-Device": "dev-img" }, headers), body: JSON.stringify(body) });
  const res = await aiOnRequest({ request: req, env, params: { path: ["explain"] }, waitUntil: (p) => waits.push(p) });
  const text = await res.text();
  await Promise.allSettled(waits);
  return { status: res.status, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}
const PKG = { question: "what does this ECG show", grounding: [{ diseaseId: "af", text: "Irregularly irregular rhythm" }] };

test("explain with images: auto HIGH on DeepSeek 1214, images sent, own counter, HIGH answers untouched, limit + sign-in + bad input", async () => {
  const kv = fakeKv();
  const real = globalThis.fetch;
  const runwareBodies = [];
  globalThis.fetch = async (u, init) => {
    const s = String(u);
    if (s.indexOf("securetoken@system") >= 0) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "max-age=3600" } });
    if (s.indexOf("api.runware.ai") >= 0) {
      runwareBodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Atrial fibrillation." }, finish_reason: "stop" }], usage: { prompt_tokens: 3000, completion_tokens: 400 } }));
    }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Atrial fibrillation." }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 3000, candidatesTokenCount: 400 } }));
  };
  try {
    const env = { AI_PROVIDER: "vertex", VERTEX_API_KEY: "vk", RUNWARE_API_KEY: "rk", MAIK_KV: kv, MAIK_RATE_LIMIT_SECONDS: "0.001" };
    const tok = await makeToken("img-pro", { pro: true, proExp: Date.now() + 30 * 86400000, verified: true });
    const auth = { Authorization: "Bearer " + tok };

    const r1 = await explain(env, Object.assign({}, PKG, { depth: "concise", images: [PNG, PNG] }), auth);
    assert.equal(r1.status, 200, JSON.stringify(r1.json));
    assert.equal(r1.json.tierInfo.actual, "high");
    assert.equal(r1.json.tierInfo.reason, "images");
    assert.equal(r1.json.tierInfo.model, "deepseek:v4.1@flash-1214");
    assert.equal(r1.json.tierInfo.highUsed, 0, "image question does not spend a HIGH answer");
    assert.equal(r1.json.tierInfo.imagesUsed, 2);
    assert.equal(r1.json.tierInfo.imagesLimit, 10);
    assert.equal(r1.json.tierInfo.imagesRemaining, 8);
    const sent = runwareBodies[0];
    assert.equal(sent.model, "deepseek:v4.1@flash-1214");
    const user = sent.messages.find((m) => m.role === "user");
    const imgParts = (Array.isArray(user.content) ? user.content : []).filter((p) => p.type === "image_url");
    assert.equal(imgParts.length, 2, "both images reach the model");
    const imgKey = [...kv._m.keys()].find((k) => k.indexOf("aiu:img:") === 0);
    assert.equal(kv._m.get(imgKey), "2");
    assert.equal([...kv._m.keys()].some((k) => k.indexOf("aiu:high:") === 0), false);

    kv._m.set(imgKey, "9");
    const r2 = await explain(env, Object.assign({}, PKG, { images: [PNG, PNG] }), auth);
    assert.equal(r2.status, 429);
    assert.equal(r2.json.reason, "image-daily-limit");
    assert.equal(r2.json.limit, 10);
    assert.match(r2.json.message, /Physician includes 15 a day/);
    assert.equal(runwareBodies.length, 1, "no model call over the limit");

    const r3 = await explain(env, Object.assign({}, PKG, { images: [PNG] }), auth);
    assert.equal(r3.status, 200, "one more fits (9 + 1 = 10)");

    const anon = await explain(env, Object.assign({}, PKG, { images: [PNG] }));
    assert.equal(anon.status, 429);
    assert.equal(anon.json.reason, "image-sign-in");

    const bad = await explain(env, Object.assign({}, PKG, { images: [PNG, PNG, PNG, PNG] }), auth);
    assert.equal(bad.status, 400);

    const free = await explain(env, Object.assign({}, PKG, { question: "plain text", images: [PNG] }), { Authorization: "Bearer " + await makeToken("img-free", { verified: true }) });
    assert.equal(free.status, 200);
    assert.equal(free.json.tierInfo.imagesLimit, 5, "free plan gets 5 a day");
  } finally { globalThis.fetch = real; }
});
