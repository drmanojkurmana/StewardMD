// "Eclampsia magnesium sulphate dose" opened on seizure first aid with the grams further down (iPhone 2026-12-24).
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

test("a magnesium dose question in eclampsia gets both regimens from the page first", async () => {
  await L.loadProtocols();
  const t = async (q) => ((await L.answer({ question: q, history: [] }, { pack: "maik-lite" })) || {}).text || "";
  for (const q of ["Eclampsia magnesium sulphate dose", "mgso4 regimen pre-eclampsia", "pre eclampsia magnesium loading dose"]) {
    const a = await t(q);
    assert.match(a, /^\*\*Magnesium sulphate: loading 4 g IV/, q);
    assert.match(a, /Pritchard\): Loading 4 g IV/, q);
    assert.match(a, /Zuspan\): Loading 4 g IV over 5 to 15 minutes, then 1 g\/h/, q);
  }
  assert.doesNotMatch(await t("magnesium toxicity in eclampsia, reflexes lost"), /^\*\*Magnesium sulphate: loading/);
});
