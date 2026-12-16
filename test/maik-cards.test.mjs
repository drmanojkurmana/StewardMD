// Card answers: a plain disease question is laid out from its checked card; anything narrower goes to the model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
globalThis.window = globalThis;
const require = createRequire(import.meta.url), C = require("../maik-cards.js"), L = require("../maik-local.js");
const card = { n: "Scrub typhus", s: "A rickettsial infection. Spread by mites.", features: ["Incubation period of 6\u201321 days", "Eschar at the bite site"],
  treatment: [[0, "Doxycycline 100 mg orally twice daily for 7 days"], [1, "Azithromycin, if pregnant"]], src: { treatment: ["CMDT 2025"], features: ["ICMR 2019"] } };
globalThis.fetch = async (p) => ({ ok: true, json: async () => /names/.test(p) ? { "scrub typhus": "st", "dengue fever": "dg" } : { st: card } });
const ask = (q, h) => C.answer(q, h || [], L.continues), seen = [{ q: "Scrub typhus" }];

test("a disease name gets headings, bullets, bold and book names", async () => {
  const t = (await ask("Scrub typhus")).text;
  assert.match(t, /## Clinical features\n- /); assert.match(t, /\*\*First line\*\*\n- \*\*Doxycycline 100 mg/); assert.match(t, /Sources: .*CMDT 2025/);
  assert.doesNotMatch(t, /6\*\*/, "bold never cuts a number range");
});
test("typos and follow-ups stay on the same disease", async () => {
  assert.equal((await ask("scrub tyhpus")).id, "st");
  assert.match((await ask("Tell me about it indetail", seen)).text, /Spread by mites/);
  const t = (await ask("treatment?", seen)).text;
  assert.match(t, /## Treatment/); assert.doesNotMatch(t, /Clinical features/);
});
test("a narrower question, a section the card lacks and an unknown topic go to the model", async () => {
  for (const q of ["drug of choice in pregnancy", "he is allergic to doxycycline", "dose in renal failure", "monitoring"]) assert.equal(await ask(q, seen), null, q);
  assert.equal(await ask("treatment?", [...seen, { q: "snake bite" }]), null, "never answers about the older disease");
  assert.equal(await ask("treatment?"), null);
});
test("the assistant shows the card without running the model, and only with the book switched on", async () => {
  let ran = 0; globalThis.SMD_MAIK_CARDS = C;
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { Llama: { available: async () => ({}), load: async () => { ran++; return {}; }, generate: async () => { ran++; return { text: "x" }; }, addListener: async () => ({ remove() {} }) } } };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.SMD_MAIK_MODELS = { PACKS: { "maik-lite": {} }, activePack: () => "maik-lite" };
  const r = await L.answer({ question: "Scrub typhus", history: [] }, { pack: "maik-lite" });
  assert.equal(r.card, "st"); assert.equal(ran, 0);
  globalThis.localStorage.getItem = (k) => (k === "smd_maik_rag_linked" ? "0" : null);
  assert.notEqual((await L.answer({ question: "Scrub typhus", history: [] }, { pack: "maik-lite" }).catch(() => ({}))).card, "st");
});
