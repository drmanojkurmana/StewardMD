/* Cloud AI permission (privacy.js): nothing goes to an outside AI company before the doctor agrees (Apple 5.1.2(i)).
 * The agreement is the one tick on the first screen, with no question of its own (owner, 2026-12-28).
 * node --test test/ai-cloud-permission.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const SRC = ["privacy-config.js", "privacy.js"].map((f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")).join("\n");
function boot(store = {}) {
  const sent = [], toasts = [], D = {};
  const el = () => { const h = {}, c = new Set(); return { style: {}, setAttribute() {}, classList: { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x) },
    addEventListener(t, f) { (h[t] = h[t] || []).push(f); }, fire(t, e) { (h[t] || []).forEach((f) => f(e || {})); } }; };
  const ids = { consentOverlay: el(), splashContinueBtn: el(), consentClose: el() };
  const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { readyState: "complete", activeElement: null, addEventListener(t, f) { D[t] = f; }, getElementById: (id) => ids[id] || null, body: { appendChild(n) { n.parentNode = this; } }, createElement: () => { throw new Error("no pop-up of its own"); } },
    toast: (m) => toasts.push(m), Response, Promise, setInterval: () => 0, clearInterval() {}, console,
    fetch: async (u, i) => { sent.push([u, i]); return new Response('{"ok":true}'); } };
  w.window = w; vm.createContext(w); vm.runInContext(SRC, w);
  return { w, sent, toasts, store, onPage: () => ids.consentOverlay.parentNode === w.document.body, open: () => ids.consentOverlay.classList.contains("show"), agree: () => ids.splashContinueBtn.fire("click"), close: () => ids.consentClose.fire("click"),
    outside: () => ids.consentOverlay.fire("click", { target: ids.consentOverlay }), escape: () => D.keydown({ key: "Escape" }) };
}
const POST = { method: "POST", body: "{}" };
const tick = () => new Promise((r) => setTimeout(r, 0));
test("the first AI request opens the login agreement and is sent only after the tick", async () => {
  const b = boot(), p = b.w.fetch("/api/ai/explain", POST), q = b.w.fetch("/api/research/v1/projects/9/ai-draft", POST); await tick();
  assert.equal(b.sent.length, 0); assert.equal(b.open(), true); assert.equal(b.onPage(), true, "out of the hidden opening screen");
  b.agree(); assert.deepEqual(await (await p).json(), { ok: true }); await q; assert.equal(b.sent.length, 2); assert.equal(b.open(), false);
  await b.w.fetch("/api/ai/explain", POST); assert.equal(b.open(), false); assert.equal(b.sent.length, 3);
});
test("closing the agreement in any way sends nothing, never hangs, and the next request opens it again", async () => {
  for (const how of ["close", "outside", "escape"]) {
    const b = boot(), p = b.w.fetch("/api/ai/transcribe", POST); await tick(); b[how]();
    assert.equal((await (await p).json()).error, "ai-off", how); assert.equal(b.sent.length, 0);
    const again = b.w.fetch("/api/ai/vision", POST); await tick(); assert.equal(b.open(), true, how); b.agree(); await again; assert.equal(b.sent.length, 1);
  }
});
test("a doctor who already accepted the Privacy Notice at login is never asked again", async () => {
  const b = boot({ smd_consent_guest: JSON.stringify({ consentAcceptedAt: "2026-01-01" }) });
  await b.w.fetch("/api/ai/explain", POST); assert.equal(b.sent.length, 1); assert.equal(b.open(), false);
});
test("Off chosen in Settings stays off, even after the tick", async () => {
  const b = boot({ smd_ai_cloud_ok1: "0" }); assert.equal((await (await b.w.fetch("/api/ai/explain", POST)).json()).error, "ai-off");
  b.agree(); assert.equal(b.store.smd_ai_cloud_ok1, "0"); assert.equal(b.sent.length, 0); assert.match(b.toasts[0], /Settings/);
});
test("the AI wording is in the policy pages; the login tick stays as it was, and no AI model is named", () => {
  const read = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"), html = read("index.html"), t = html.slice(html.indexOf('id="splashAckCheckbox"')), label = t.slice(0, t.indexOf("</label>"));
  assert.match(label, /<b>Privacy Notice<\/b>, and understand this is an educational aid/);
  assert.match(html.slice(html.indexOf('id="consentOverlay"'), html.indexOf('id="splashContinueBtn"')), /AI features use outside services\. Please read our Privacy Policy\./, "one small line points to it (Apple 5.1.2(i))");
  for (const f of ["index.html", "privacy.html"]) assert.match(read(f), /By accepting the Privacy Notice you agree that what you enter in AI features is sent to these outside AI services/, f);
  for (const f of ["index.html", "terms.html"]) assert.match(read(f), /What you enter in AI features is sent to outside AI services to prepare the answer, as described in the Privacy Policy/, f);
  assert.doesNotMatch(SRC, /DeepSeek|Runware runs/);
});
test("only requests that reach an outside AI are held", () => {
  const S = boot().w.SMD_AI_PERMISSION.sendsToAi;
  for (const u of ["/api/ai/explain", "https://stewardmd.pages.dev/api/ai/vision", "/api/ai/prep-teach", "/api/thorex/llm", "/api/sknx/rerank", "/api/fundx/vision", "/api/kardiox/analyze", "/api/verify-doctor", "/api/retrieve",
    "/api/research/v1/projects/1/ai-draft", "/api/research/v1/projects/1/citations/suggest", "/api/research/v1/paper-card/explain", "/api/research/v1/internal/llm", "/api/research/v1/projects/1/jobs"]) assert.equal(S(u, "POST"), true, u);
  for (const u of ["/api/ai/usage", "/api/ai/health", "/api/kardiox/feedback", "/api/fundx/health", "/api/billing/status", "/api/maik-feedback", "/api/research/v1/projects", "/api/research/v1/projects/1/extractions/device", "/api/queue/1"]) assert.equal(S(u, "POST"), false, u);
  assert.equal(S("/api/ai/explain", "GET"), false); assert.equal(S("/api/ai/explain"), false);
});
