/* test/scribe-daily-quota.test.mjs — audit 01-ai P0: Scribe refine + MaiK Ask extraction must
 * not share the 10/day ocrDaily cap.
 *
 * Drives the real onRequest() for /api/ai/extract with a fake KV and a fake Gemini upstream,
 * caps enforced (MAIK_ENFORCE_CAPS=1):
 *   - the 11th OCR (kind "reasoning") call is blocked with ocr-daily while a Scribe refine
 *     still succeeds on its own counter
 *   - the scribe counter blocks at its own limit (SCRIBE_DAILY), for opd-scribe AND
 *     maik-ask-extract alike, without touching the OCR counter
 *   - role-based defaults: Pro/verified 60, everyone else 15 (pure helper)
 *
 * node --test --experimental-test-module-mocks test/scribe-daily-quota.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { scribeDailyLimitFor } from "../functions/_usage.js";

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

const REPLY = JSON.stringify({
  en: "Fever for three days",
  emrFields: { cc: "Fever x 3 days" },
  findings: ["fever"],
  suggestions: {},
  fields: {},
});

function fakeKv() {
  const m = new Map();
  return {
    _m: m,
    keys: (prefix) => [...m.keys()].filter((k) => !prefix || k.startsWith(prefix)),
    get: async (k, type) => {
      if (!m.has(k)) return null;
      const raw = m.get(k), t = typeof type === "string" ? type : (type && type.type);
      if (t === "json") { try { return JSON.parse(raw); } catch { return null; } }
      return raw;
    },
    put: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
    list: async (o) => ({ keys: [...m.keys()].filter((k) => !(o && o.prefix) || k.startsWith(o.prefix)).map((name) => ({ name })), list_complete: true }),
  };
}

function harness(envExtra) {
  const kv = fakeKv();
  const calls = { gen: 0 };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url && url.url ? url.url : url);
    if (u.indexOf("generateContent") >= 0) {
      calls.gen++;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: REPLY }] }, finishReason: "STOP" }] }),
        { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
  const env = Object.assign({
    AI_PROVIDER: "developer",
    GEMINI_API_KEY: "test-key-not-real",
    MAIK_ENFORCE_CAPS: "1",
    SCRIBE_DAILY: "3",
    MAIK_KV: kv,
  }, envExtra || {});
  return { kv, calls, env, restore: () => { globalThis.fetch = realFetch; } };
}

/* The 3s rate slot is shared across types; scribe is exempt but ocr is not, so clear it between
 * calls to isolate the DAILY counters under test. */
function clearRate(kv) { kv.keys("maik:rl:").forEach((k) => kv._m.delete(k)); }

async function post(h, body) {
  clearRate(h.kv);
  const waits = [];
  const request = new Request("https://stewardmd.in/api/ai/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-SMD-Device": "quota-test-device" },
    body: JSON.stringify(body),
  });
  const res = await onRequest({ request, env: h.env, params: { path: ["extract"] }, waitUntil: (p) => waits.push(p) });
  const text = await res.text();
  await Promise.allSettled(waits);
  let json = null; try { json = JSON.parse(text); } catch { /* surfaced by assertion */ }
  return { res, json };
}

const ocrCall = (h) => post(h, { kind: "reasoning", transcript: "fever for three days", catalog: [{ key: "fever" }] });
const scribeCall = (h) => post(h, { kind: "opd-scribe", transcript: "fever for three days", sec: 45 });

async function dayRecord(kv) {
  const k = kv.keys("maik:u:")[0];
  return k ? JSON.parse(kv._m.get(k)) : null;
}

test("role-based scribe defaults: Pro/verified 60, everyone else 15; SCRIBE_DAILY overrides the Pro tier", () => {
  assert.equal(scribeDailyLimitFor({}, { pro: true }), 60);
  assert.equal(scribeDailyLimitFor({}, { verified: true }), 60);
  assert.equal(scribeDailyLimitFor({}, { pro: true, verified: true }), 60);
  assert.equal(scribeDailyLimitFor({}, {}), 15);
  assert.equal(scribeDailyLimitFor({}, null), 15);
  assert.equal(scribeDailyLimitFor({ SCRIBE_DAILY: "100" }, { pro: true }), 100);
  assert.equal(scribeDailyLimitFor({ SCRIBE_DAILY: "100" }, {}), 15, "raising the Pro tier does not raise the lower tier");
  assert.equal(scribeDailyLimitFor({ SCRIBE_DAILY: "3" }, {}), 3, "lowering SCRIBE_DAILY caps the lower tier too");
  assert.equal(scribeDailyLimitFor({ SCRIBE_DAILY: "3", SCRIBE_DAILY_OTHER: "2" }, {}), 2);
});

test("11th OCR call is blocked (ocr-daily) while Scribe still works on its own counter", async () => {
  const h = harness();
  try {
    for (let i = 0; i < 10; i++) {
      const r = await ocrCall(h);
      assert.equal(r.res.status, 200, "OCR call " + (i + 1) + " must succeed: " + JSON.stringify(r.json));
    }
    const blocked = await ocrCall(h);
    assert.equal(blocked.res.status, 429);
    assert.equal(blocked.json.reason, "ocr-daily");

    const scribe = await scribeCall(h);
    assert.equal(scribe.res.status, 200, "Scribe refine still works after OCR is exhausted: " + JSON.stringify(scribe.json));
    assert.equal(scribe.json.kind, "opd-scribe");

    const u = await dayRecord(h.kv);
    assert.equal(u.ocr, 10, "exactly the 10 successful OCR calls counted");
    assert.equal(u.scribe, 1, "the refine counted on scribe, not ocr");
  } finally { h.restore(); }
});

test("scribe limit is enforced separately (SCRIBE_DAILY) and shared with MaiK Ask extraction, not with OCR", async () => {
  const h = harness();   // SCRIBE_DAILY=3, guest caller -> scribe cap 3
  try {
    for (let i = 0; i < 3; i++) {
      const r = await scribeCall(h);
      assert.equal(r.res.status, 200, "scribe call " + (i + 1) + ": " + JSON.stringify(r.json));
    }
    const blocked = await scribeCall(h);
    assert.equal(blocked.res.status, 429);
    assert.equal(blocked.json.reason, "scribe-daily");

    const ask = await post(h, { kind: "maik-ask-extract", transcript: "no nausea", ctx: { allowedFields: ["nausea"] } });
    assert.equal(ask.res.status, 429, "MaiK Ask extraction draws on the same scribe counter");
    assert.equal(ask.json.reason, "scribe-daily");

    const ocr = await ocrCall(h);
    assert.equal(ocr.res.status, 200, "OCR still works after the scribe cap trips: " + JSON.stringify(ocr.json));

    const u = await dayRecord(h.kv);
    assert.equal(u.scribe, 3);
    assert.equal(u.ocr, 1);
  } finally { h.restore(); }
});
