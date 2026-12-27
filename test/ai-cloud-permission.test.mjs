/* Cloud AI permission (privacy.js): nothing goes to an outside AI company before Allow (Apple 5.1.2(i)).
 * node --test test/ai-cloud-permission.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const SRC = ["privacy-config.js", "privacy.js"].map((f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")).join("\n");
function boot(store = {}) {
  const sent = [], sheets = [], toasts = [];
  const el = () => { const h = {}; const n = { style: {}, set innerHTML(v) { n.html = v; }, setAttribute() {}, addEventListener(t, f) { h[t] = f; }, querySelector: () => ({ focus() {} }), querySelectorAll: () => [], remove() { n.gone = true; },
    tap(ok) { h.click({ target: { closest: () => ({ getAttribute: () => ok }) } }); }, key(k) { h.keydown({ key: k, stopPropagation() {} }); } }; return n; };
  const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { readyState: "loading", activeElement: { focus() {} }, addEventListener() {}, getElementById: () => null, createElement: el, body: { appendChild: (n) => sheets.push(n) } },
    toast: (m) => toasts.push(m), Response, Promise, setInterval: () => 0, clearInterval() {}, console,
    fetch: async (u, i) => { sent.push([u, i]); return new Response('{"ok":true}'); } };
  w.window = w; vm.createContext(w); vm.runInContext(SRC, w);
  return { w, sent, sheets, toasts, store };
}
const POST = { method: "POST", body: "{}" };
const tick = () => new Promise((r) => setTimeout(r, 0));
test("the first AI request waits, and is sent only after Allow", async () => {
  const b = boot(), p = b.w.fetch("/api/ai/explain", POST); await tick();
  assert.equal(b.sent.length, 0); assert.equal(b.sheets.length, 1);
  for (const s of ["Runware", "Google", "Vertex AI", "Groq", "AI models", "photos", "voice recordings", "stewardmd.in/privacy"]) assert.ok(b.sheets[0].html.includes(s), s);
  assert.doesNotMatch(b.sheets[0].html, /OpenAI|Gemini|DeepSeek|GPT/, "companies only: the model behind them changes on the server (owner, 2026-12-28)");
  b.sheets[0].tap("1"); assert.deepEqual(await (await p).json(), { ok: true }); assert.equal(b.sent.length, 1);
  await b.w.fetch("/api/ai/explain", POST); assert.equal(b.sheets.length, 1); assert.equal(b.sent.length, 2);
});
test("Not now and Escape send nothing, and later requests stay off without asking again", async () => {
  for (const act of [(s) => s.tap("0"), (s) => s.key("Escape")]) {
    const b = boot(), p = b.w.fetch("/api/ai/transcribe", POST); await tick(); act(b.sheets[0]);
    assert.equal((await (await p).json()).error, "ai-off"); assert.equal((await (await b.w.fetch("/api/ai/vision", POST)).json()).error, "ai-off");
    assert.equal(b.sent.length, 0); assert.equal(b.sheets.length, 1); assert.match(b.toasts[0], /Settings/);
  }
});
test("an old consent record does not count, and two requests share one question", async () => {
  const b = boot({ smd_consent_guest: JSON.stringify({ consentAcceptedAt: "2026-01-01", clinicalAuthorityConfirmedAt: "2026-01-01" }) });
  const a = b.w.fetch("/api/ai/explain", POST), c = b.w.fetch("/api/research/v1/projects/9/ai-draft", POST); await tick();
  assert.equal(b.sheets.length, 1); assert.equal(b.sent.length, 0); b.sheets[0].tap("1"); await a; await c; assert.equal(b.sent.length, 2);
});
test("only requests that reach an outside AI are held", () => {
  const S = boot().w.SMD_AI_PERMISSION.sendsToAi;
  for (const u of ["/api/ai/explain", "https://stewardmd.pages.dev/api/ai/vision", "/api/ai/prep-teach", "/api/thorex/llm", "/api/sknx/rerank", "/api/fundx/vision", "/api/kardiox/analyze", "/api/verify-doctor", "/api/retrieve",
    "/api/research/v1/projects/1/ai-draft", "/api/research/v1/projects/1/citations/suggest", "/api/research/v1/paper-card/explain", "/api/research/v1/internal/llm", "/api/research/v1/projects/1/jobs"]) assert.equal(S(u, "POST"), true, u);
  for (const u of ["/api/ai/usage", "/api/ai/health", "/api/kardiox/feedback", "/api/fundx/health", "/api/billing/status", "/api/maik-feedback", "/api/research/v1/projects", "/api/research/v1/projects/1/extractions/device", "/api/queue/1"]) assert.equal(S(u, "POST"), false, u);
  assert.equal(S("/api/ai/explain", "GET"), false); assert.equal(S("/api/ai/explain"), false);
});
