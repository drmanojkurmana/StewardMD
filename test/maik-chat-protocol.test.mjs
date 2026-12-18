// Which stored protocol a chat is about, and doses with no drug. iPhone 2026-12-18: "pt sugar 450 wat to giv" got "Give 100 mg/kg IV",
// shaking and sweating after insulin got hepatic encephalopathy, sodium 112 got a ceiling of 18 mmol/L, "It rose 14" got COVID-19 cases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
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
function chat(...qs) {
  const h = [], out = [];
  for (const q of qs) { const pkg = { question: q, asked: q, history: h.slice() }, p = L.chatProtocol(pkg, P); out.push(p ? p.id : ""); h.push({ q, a: "" }); }
  return out;
}
const same = (id, ...qs) => assert.deepEqual(chat(...qs), qs.map(() => id));

test("a chat keeps its protocol through updates on the same patient", () => {
  same("hyponatraemia", "low sodium Na 109 and fitting, hyponatremia how fast to correct", "it went up by 13 since morning", "his urine output is very high now");
  same("stemi", "62 yr lady ST elevation in V2-V5, plan?", "her bp dropped to 78/40", "can we give morphine");
  same("ectopic-pregnancy", "24F lmp 6 weeks ago, left lower pain, collapsed in toilet", "upt positive, free fluid seen", "shall we try methotrexate");
  same("organophosphate-poisoning", "25m consumed monocrotophos, frothing", "gave atropine 3 times, chest still wet");
});
test("a past or background illness does not take the chat over", () => {
  same("stemi", "58M ST elevation inferior leads", "relatives say he had ischemic stroke last month, lyse?");
  assert.equal(chat("k/c/o copd, now urosepsis with bp 70/40")[0], "sepsis-septic-shock");
});
test("drug and test names are never read as an illness", () => {
  for (const q of ["is methotrexate safe", "atropine dose", "platelet transfusion now?"]) assert.ok(!["psoriasis", "bradycardia-with-pulse", "rheumatoid-arthritis"].includes(chat(q)[0]), q);
});
test("a protocol's mistakes reach the model labelled as mistakes", () => {
  const t = L.protocolLines(JSON.parse(readFileSync(at("/kb/clinical-protocols/diabetic-ketoacidosis.json"), "utf8")), "dka glucose normalises ketones persist stopping insulin infusion dextrose");
  assert.match(t, /Mistake to avoid: stopping the insulin infusion/);
  assert.doesNotMatch(t.replace(/Mistake to avoid: /g, "#"), /[^#]stopping the insulin infusion/i);
});
test("a new patient or a new illness starts fresh", () => {
  assert.equal(chat("dengue fever", "30F with ST elevation")[1], "stemi");
  assert.equal(chat("dengue fever", "treatment of malaria")[1].replace("-international", ""), "malaria");
  assert.equal(chat("hyponatraemia", "pancreatic pseudocyst drainage")[1], "");
});
test("sugar: high, low, and low after insulin; a child never gets the adult page", () => {
  assert.equal(chat("rbs 480 what to do")[0], "inpatient-hyperglycaemia");
  assert.equal(chat("grbs 38")[0], "hypoglycaemia");
  assert.equal(chat("how much insulin for sugar 400", "now sweating a lot and confused")[1], "hypoglycaemia");
  assert.notEqual(chat("4 year old child rbs 40")[0], "hypoglycaemia");
  assert.equal(chat("sugar 130 fasting")[0], "");
  assert.equal(L.urgentId({ question: "rbs 480 what to do", history: [] }, P), "inpatient-hyperglycaemia");
});
test("an emergency is answered from the stored protocol, with the first check on top", async () => {
  const c = await CARDS.answer("he is shaking", [], () => false, "hypoglycaemia");
  assert.match(c.text, /^\*\*Check the blood sugar now\.\*\*/); assert.match(c.text, /15/); assert.ok(c.protocol);
  const h = await CARDS.answer("sugar 480", [], () => false, "inpatient-hyperglycaemia");
  assert.match(h.text, /^\*\*First rule out diabetic ketoacidosis/);
});
test("the model is given the protocol's own ceiling for sodium", async () => {
  const d = JSON.parse(readFileSync(at("/kb/clinical-protocols/hyponatraemia.json"), "utf8"));
  assert.match(L.protocolLines(d, "sodium 112 seizures correction rate and ceiling in 24 hours"), /10 mmol\/L in the first 24 hours/);
});
test("a dose with no drug named is not shown; fluids and named drugs stay", () => {
  assert.match(L.dropNoDrug("Give 100 mg/kg IV over 20 minutes (dose not checked)."), /without naming the drug/);
  for (const t of ["Give 30 mL/kg crystalloid over 3 hours.", "Give 2 units of packed red cells.", "Urine protein above 3.5 g per day."]) assert.equal(L.dropNoDrug(t), t);
});
test("a drug named elsewhere in the answer does not excuse a dose without one; a heading or the question does", () => {
  assert.deepEqual(window.SMD_DRUGLINK.drugsIn("Insulin infusion").length > 0, true, "drug list loaded");
  const bad = "- Start regular insulin infusion.\n- Check potassium every 2 hours.\n- Give 100 mg/kg IV over 20 minutes.";
  assert.doesNotMatch(L.dropNoDrug(bad, { question: "pt sugar 450 wat to giv" }), /100 mg/);
  assert.match(L.dropNoDrug(bad, { question: "pt sugar 450 wat to giv" }), /insulin infusion/);
  assert.doesNotMatch(L.dropNoDrug("- Give 100 mg/kg IV", { question: "x" }, true), /100|without naming/, "hidden while it is being written too");
  for (const t of ["**Lorazepam**\n- Give 4 mg IV over 2 minutes.\n- Give 4 mg IV again after 10 minutes.", "Use lorazepam. Give 4 mg IV over 2 minutes."]) assert.equal(L.dropNoDrug(t, { question: "fits" }), t);
  assert.equal(L.dropNoDrug("Give 1 mg/kg SC every 12 hours.", { question: "dose of enoxaparin for DVT" }), "Give 1 mg/kg SC every 12 hours.");
});
