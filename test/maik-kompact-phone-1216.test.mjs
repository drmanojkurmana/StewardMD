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

test("a runaway dose list is stopped and never shown (atropine, 2026-12-17)", () => {
  let l = "- **Atropine** \u2014 if no response after 5 minutes, repeat with rapidly escalating doses (e.g. 2 mg IV"; for (let i = 2; i < 40; i++) l += ", then " + i * 2 + " mg";
  assert.equal(M.isLooping("## Immediate steps\n" + l), true);
  const out = M.stripReasoning("## Immediate steps\n- **Airway** \u2014 secure it early.\n" + l);
  assert.match(out, /escalating doses\.$/); assert.doesNotMatch(out, /then|mg/);
  assert.equal(M.isLooping("- give it slowly over " + "ten minutes and then ".repeat(8)), true);
  for (const ok of ["- Warfarin tablets: 1 mg, 2 mg, 2.5 mg, 3 mg, 4 mg, 5 mg, 6 mg, 7.5 mg, 10 mg.", "|" + "---|".repeat(12), "| Drug | 5 mg | 10 mg |", "- 1 g IV, then 500 mg at 12, 24 and 48 hours."]) {
    assert.equal(M.isLooping(ok), false, ok); assert.equal(M.cutRunaway(ok), ok);
  }
});

test("a list that repeats with only the numbers changing is stopped (iron, every-4-weeks, 2026-12-19)", () => {
  let iron = "Give intravenous iron 10 mg/kg over 1 hour daily for 3 days"; for (let i = 0, d = 5; i < 14; i++, d /= 2) iron += ", then " + d + " mg/kg daily for 3 days";
  let wk = "- Check liver enzymes at weeks 4"; for (let i = 8; i < 160; i += 4) wk += ", " + i;
  for (const l of [iron, wk]) { assert.equal(M.isLooping(l), true, l.slice(0, 40)); assert.ok(M.cutRunaway(l).length < 80, M.cutRunaway(l)); }
  for (const ok of ["- Tenecteplase: under 60 kg 30 mg, 60 to under 70 kg 35 mg, 70 to under 80 kg 40 mg, 80 to under 90 kg 45 mg, 90 kg or more 50 mg.", "- Vaccines at 6, 10 and 14 weeks, 9 months, 16 months, 5, 10 and 16 years.", "- Rabies: days 0, 3, 7, 14 and 28."]) assert.equal(M.isLooping(ok), false, ok);
});

test("treatment pages reach the model as plain text and never end inside a dose", () => {
  const row = (l, w) => `{"line":"${l}","what":"${w}","source":"CMDT 2025 (64th ed.)","gold":true}`;
  const t = M.cleanPassage([row("supportive", "Wash the skin (e.g., soap and water)."), row("first-line", "Atropine 2 mg IV; if no response, repeat with escalating doses (e.g., doubling the dose each time)."), row("second-line", "Pralidoxime 1\u20132 g IV over 30 min")].join(" "));
  assert.doesNotMatch(t, /"|\{|gold/); assert.match(t, /first-line: Atropine 2 mg IV; if no response/); assert.match(t, /CMDT 2025/); assert.match(t, /second-line: Pralidoxime 1\u20132 g IV/);
  for (let n = 60; n < t.length; n++) { const c = M.cutAt(t, n); assert.ok(c.length <= n); assert.equal(c.split("(").length, c.split(")").length, c); assert.doesNotMatch(c, /e\.g\.?$/, c); assert.equal(c.split("[").length, c.split("]").length, c); }
  assert.doesNotMatch(M.promptText(t, 900), /CMDT/); assert.match(M.promptText("Give 2 mg [1]. Range [10-20 in 2024 units]", 99), /Give 2 mg \[1\]/);
  assert.equal(M.cleanPassage("Give 1 g of drug."), "Give 1 g of drug.");
});
