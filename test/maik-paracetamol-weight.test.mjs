// "Paracetamol dose for 15 kg child" got 15 mg/kg and no number on the iPhone (2026-12-24): the dose is now worked out from the weight typed.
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

test("a child's weight gives the dose in mg, capped at the page's maximums", async () => {
  await L.loadProtocols();
  const t = async (q) => ((await L.answer({ question: q, history: [] }, { pack: "maik-lite" })) || {}).text || "";
  assert.match(await t("Paracetamol dose for 15 kg child"), /For 15 kg: 225 mg a dose, at most 4 doses and 900 mg in 24 hours/);
  assert.match(await t("pcm dose for 8.5 kg baby"), /For 8\.5 kg: 128 mg a dose/);
  assert.doesNotMatch(await t("Paracetamol dose for a child"), /For \d/);
});
