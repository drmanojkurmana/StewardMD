// A hot phone (iPhone 2026-12-24): "Dengue with warning signs fluid plan" got "MaiK is unavailable, too hot" though the dengue page needs no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(String(p).split("?")[0])), json: async () => JSON.parse(readFileSync(at(String(p).split("?")[0]), "utf8")) });
window.SMD_MAIK_RAG = { TOPK: 3 };
let ran = 0;
globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { Llama: { available: async () => ({ available: true, loaded: true }), load: async () => { ran++; return { loaded: true }; },
  generate: async () => { ran++; return { text: "x" }; }, cancel: async () => ({}), release: async () => ({}), addListener: () => ({ remove() {} }) } } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.SMD_MAIK_MODELS = { PACKS: { "maik-lite": {} }, activePack: () => "maik-lite" };
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
new Function("window", "document", readFileSync(at("/maik-local.js"), "utf8"))(window, doc);
const L = window.SMD_MAIK_LOCAL;

test("a hot phone shows the matching protocol page instead of 'too hot', and still says too hot when no page matches", async () => {
  await L.loadProtocols();
  L.noteHeat({ thermalEnd: "critical" });
  const r = await L.answer({ question: "Dengue with warning signs fluid plan", history: [] }, { pack: "maik-lite" });
  assert.ok(r && r.text, JSON.stringify(r));
  assert.match(r.text, /too hot/); assert.match(r.text, /StewardMD protocol: Dengue|Dengue/i);
  assert.equal(ran, 0, "the model never ran");
  const n = await L.answer({ question: "history of the stethoscope", history: [] }, { pack: "maik-lite" });
  assert.match(String(n && (n.error || n.text)), /too hot/i);
});
