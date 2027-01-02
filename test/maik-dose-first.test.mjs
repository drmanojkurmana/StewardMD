// A dose question that names a drug on the matched page gets that page's dose line at once. On the iPhone (2026-12-24) such a question
// waited over a minute for the model, or opened on a general plan with the dose further down.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
const CARDS = window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
// The app's own drug list: both guards below ask it, so a test without it proves nothing about the phone.
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
const src = readFileSync(at("/maik-local.js"), "utf8");
new Function("window", "document", src)(window, doc);
const L = window.SMD_MAIK_LOCAL, P = await L.loadProtocols(); await CARDS.answer("dengue", [], () => false);
const ask = async (q, history = []) => ((await L.answer({ question: q, asked: q, history }, { pack: "maik-lite" }).catch(() => null)) || {}).text || "";
// What is put FIRST as a single dose. The whole page, which the app always ended on for these questions and now shows without the model, is not that.
const lead = async (q) => { const t = await ask(q), page = await L.pageDecides({ question: q, asked: q, history: [] }, {}); return page && t.startsWith(page) ? "" : t; };
const drugs = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8")).drugs;
const line = (id, start) => { const x = drugs(id).find((d) => d.name.startsWith(start)); return "- " + x.name + ": " + x.dose; };

test("the dose line is the page's own, word for word, right under the title", async () => {
  for (const [q, id, name] of [
    ["septic shock noradrenaline starting dose", "sepsis-septic-shock", "Noradrenaline"],
    ["status epilepticus lorazepam dose", "status-epilepticus", "Lorazepam"],
    ["hyperkalaemia calcium gluconate dose", "hyperkalaemia", "Calcium gluconate"],
    ["DKA insulin infusion rate adult", "diabetic-ketoacidosis", "Regular (soluble) insulin"],
    ["stroke alteplase dose 60 kg", "acute-ischaemic-stroke", "Alteplase"],
    ["acute pulmonary edema frusemide dose", "acute-heart-failure", "Furosemide"],
    ["adult severe asthma magnesium dose", "acute-asthma-adult", "Magnesium sulfate"],
    ["paracetamol overdose NAC dose", "paracetamol-overdose", "Acetylcysteine (21-hour"],
  ]) assert.ok((await ask(q)).split("\n")[1]?.startsWith(line(id, name)), q);
});
test("another drug's dose is never shown", async () => {
  assert.doesNotMatch(await ask("community acquired pneumonia amoxicillin dose"), /^\*\*.*\n- Amoxicillin-clavulanate/);
  assert.doesNotMatch(await ask("bacterial meningitis ceftriaxone dose child 12 kg"), /^\*\*.*\n- Adjunctive steroid/);
  assert.equal(await lead("bleeding pneumonia dose"), "");
});
test("a standard dose is not offered where it may not fit", async () => {
  for (const q of ["enoxaparin dose DVT renal failure", "SVT adenosine failed, next dose", "septic shock noradrenaline 5 mcg dose ok?", "hyperkalaemia salbutamol dose in pregnancy", "VT on warfarin, amiodarone dose"]) assert.equal(await lead(q), "", q);
});
test("a grouped line is shown whole, with any line that says to avoid the drug", async () => {
  assert.ok((await ask("status epilepticus child 10 kg lorazepam dose")).split("\n")[1].startsWith(line("status-epilepticus-in-children", "1st-line")));
  const m = await ask("bacterial meningitis ceftriaxone dose child 12 kg");
  assert.ok(m.includes(line("meningitis-in-children", "Empiric")), m);
  assert.match(m, /avoid ceftriaxone in neonates/);
  assert.doesNotMatch(m, /Adult dose reference/);
  assert.match((await ask("neonatal meningitis ceftriaxone dose")).split("\n")[1], /avoid ceftriaxone in neonates/);
});
test("a likely pelvic infection leads with the pregnancy test and PID treatment", async () => {
  const t = await ask("18F with lower abdominal pain, fever, vaginal discharge");
  assert.match(t, /^\*\*This may be pelvic inflammatory disease/);
  assert.match(t, /PID outpatient/); assert.match(t, /PID inpatient/); assert.doesNotMatch(t, /Herxheimer/);
  assert.doesNotMatch(await ask("18F lower abdominal pain, vaginal discharge, UPT positive"), /pelvic inflammatory disease \(PID\)\. Do a pregnancy/);
});
