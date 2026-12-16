// Faults found on the owner's phone with Clinical Kompact V1, 2026-12-16. Each test is one of them.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
globalThis.window = globalThis;
const require = createRequire(import.meta.url), M = require("../maik-local.js"), D = require("../kb/ai/drug-dose.js");
const npc = [{ q: "Nasopharyngeal Carvinoma", a: "Nasopharyngeal carcinoma is a malignancy of the nasopharynx." }];

test("a mistyped follow-up keeps the topic, a new disease still starts fresh", () => {
  for (const q of ["Tell me about it indetail", "more detials", "how to treat it"]) {
    assert.equal(M.continues(q, npc), true, q);
    assert.match(M.ragQuestion({ question: q, history: npc }), /^Nasopharyngeal/);
  }
  for (const q of ["Polycystic Kidney Disease", "now tell me about snake bite"]) assert.equal(M.continues(q, npc), false, q);
});

test("the empty guideline opener goes, a named guideline stays", () => {
  assert.equal(M.dropOpener("Per standard international guidelines, the first-line regimen is insulin."), "The first-line regimen is insulin.");
  assert.equal(M.dropOpener("Per NICE 2024 guidelines, give Y."), "Per NICE 2024 guidelines, give Y.");
});

test("one block becomes a lead line and bullets, with every word kept", () => {
  const t = "Asthma is an emergency. Give 0.5 mg. every 20 min. Use a SABA now [2]. Start steroid at 40 mg. Consider magnesium.", b = M.breakUp(t);
  assert.equal((b.match(/^- /gm) || []).length, 4);
  assert.equal(b.replace(/\n+(- )?/g, " "), t);
  const laid = "One. Two lines.\nAlready laid out. Yes it is. Fine then.";
  assert.equal(M.breakUp(laid), laid);
});

test("a dose asked inside a disease thread is not answered from a label that lacks that use", async () => {
  const api = (c, d) => ({
    searchCompositions: async () => ({ results: [{ composition: "Magnesium" }] }),
    structured: async () => ({ found: true, data: { gold: JSON.stringify({ dosage: [{ c, d }] }) } })
  });
  const q = "Adult dosing of magnesium for Acute severe asthma in adult rx — dose, route";
  assert.equal(await D.answer(q, { MEDAPI: api("Dietary supplementation", "310-420 mg") }), null);
  assert.match((await D.answer(q, { MEDAPI: api("Severe asthma", "2 g IV over 20 minutes") })).text, /2 g IV/);
  assert.ok(await D.answer("dose of magnesium", { MEDAPI: api("Dietary supplementation", "310-420 mg") }));
});
