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

test("a heat stop drops the half-written line and an empty heading", () => {
  assert.equal(M.dropHalfLine("**Diagnosis**\n- Biopsy is the gold standard.\n- Imaging"), "**Diagnosis**\n- Biopsy is the gold standard.");
  assert.equal(M.dropHalfLine("- Start fluids.\n\n**Treatment**\n- Give insulin 0."), "- Start fluids.");
  assert.equal(M.dropHalfLine("- Start fluids.\n- Give insulin."), "- Start fluids.\n- Give insulin.");
});

test("only Clinical Kompact gets the layout request, a single-fact question stays short", () => {
  globalThis.SMD_MAIK_MODELS = { PACKS: { k: { outline: true }, other: {} } };
  assert.match(M.outlineFor("Scrub typhus", "k", {}), /## .*Overview/);
  assert.match(M.outlineFor("Septic shock management", "k", {}), /Immediate steps/);
  assert.match(M.outlineFor("when to start potassium", "k", {}), /exactly that/);
  for (const q of ["why does smith fracture happen", "pathogenesis", "he also has chronic kidney disease", "red flags?"]) assert.match(M.outlineFor(q, "k", {}), /exactly that/, q);
  assert.doesNotMatch(M.outlineFor("why does smith fracture happen", "k", {}), /Treatment|Follow-up/);
  assert.match(M.outlineFor("how do I tell gout from its close mimics", "k", {}), /table/);
  assert.match(M.outlineFor("suspected tetanus, how do I work this up", "k", {}), /First tests/);
  assert.match(M.outlineFor("Difference between Crohns and ulcerative colitis", "k", {}), /table/);
  assert.equal(M.outlineFor("Scrub typhus", "other", {}), "");
  assert.equal(M.outlineFor("Scrub typhus", "k", { depth: "brief" }), "");
  M.noteHeat({ thermalEnd: "serious" });
  assert.match(M.outlineFor("Scrub typhus", "k", {}), /4 to 6 short/);
});
