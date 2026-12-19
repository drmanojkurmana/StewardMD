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
test("croup, high INR, cauda equina and corrosive ingestion have their own page (2026-12-19)", async () => {
  same("croup", "3 yr old barking cough with stridor at rest, what to give");
  same("cauda-equina-syndrome", "back pain with saddle numbness and cant pass urine");
  same("corrosive-ingestion", "acid ingestion, do we give milk");
  // Neighbours keep their own route.
  for (const q of ["anaphylaxis with stridor", "warfarin bleeding with inr 8", "acid eye injury", "bph with urinary retention", "sore throat with fever"])
    assert.ok(!["croup", "high-inr-without-bleeding", "cauda-equina-syndrome", "corrosive-ingestion"].includes(chat(q)[0]), q);
  const text = async (q) => (await CARDS.answer(q, [], () => false)).text;
  assert.match(await text("high inr management"), /no bleeding[\s\S]*INR above 8[^\n]*1 to 5 mg[\s\S]*valve/i);
  assert.match(await text("cauda equina syndrome management"), /within 4 hours/);
  assert.match(await text("corrosive ingestion treatment"), /not neutralise[\s\S]*psychiatric/);
  assert.match(await text("croup treatment"), /0\.15 mg\/kg[\s\S]*0\.6 mg\/kg \(maximum 12 mg\)/);
});
test("a non ST elevation MI is never given the STEMI protocol (2026-12-19)", () => {
  for (const q of ["non st elevation mi what next", "non-ST elevation MI, can we thrombolyse", "treatment of non ST elevation myocardial infarction", "nstemi can we thrombolyse"]) assert.notEqual(chat(q)[0], "stemi", q);
  assert.equal(chat("st elevation mi what next")[0], "stemi");
});
test("torsion, pyloric stenosis, hyperemesis, cluster headache, rheumatic fever and child iron deficiency have their own page (2026-12-19)", async () => {
  const text = async (q) => (((await CARDS.answer(q, [], () => false)) || {}).text || "").replace(/\*\*/g, "");
  assert.match(await text("testicular torsion management"), /do not wait for an ultrasound/i);
  assert.match(await text("pyloric stenosis treatment"), /before the bicarbonate is normal/i);
  assert.match(await text("hyperemesis gravidarum treatment"), /thiamine/i);
  assert.match(await text("cluster headache treatment"), /12 L\/min[\s\S]*sumatriptan 6 mg/i);
  assert.match(await text("rheumatic fever treatment"), /600,000 units[\s\S]*1,200,000 units/);
  assert.match(await text("iron deficiency anaemia in children treatment"), /2 to 3 mg\/kg\/day/);
  // Neighbours keep their own route.
  const mine = ["testicular-torsion", "infantile-pyloric-stenosis", "hyperemesis-gravidarum", "cluster-headache", "acute-rheumatic-fever", "iron-deficiency-anaemia-child"];
  for (const q of ["ovarian torsion treatment", "cannabinoid hyperemesis syndrome treatment", "migraine treatment", "acute angle closure glaucoma treatment", "rheumatoid arthritis treatment", "iron deficiency anaemia in adults treatment", "gastric outlet obstruction treatment", "scarlet fever treatment"])
    assert.ok(!mine.includes(chat(q)[0]), q);
});
test("myasthenia gravis, lung abscess and urinary retention have their own page (2026-12-19)", async () => {
  const text = async (q) => (((await CARDS.answer(q, [], () => false)) || {}).text || "").replace(/\*\*/g, "");
  assert.match(await text("myasthenia gravis treatment"), /15 to 30 mg orally 3 to 4 times daily/);
  assert.match(await text("myasthenia gravis treatment"), /choking or difficulty swallowing/i);
  assert.match(await text("lung abscess treatment"), /1\.2 g IV every 6 to 8 hours[\s\S]*3 g IV every 6 hours/);
  assert.match(await text("lung abscess treatment"), /4 to 6 weeks/);
  assert.match(await text("urinary retention management"), /catheterise immediately[\s\S]*cauda equina/i);
  same("myasthenia-gravis", "myasthenia gravis treatment");
  same("lung-abscess", "lung abscess which antibiotic");
  same("acute-urinary-retention", "acute urinary retention management");
  // Neighbours keep their own route.
  same("myasthenic-crisis", "myasthenic crisis management");
  same("benign-prostatic-hyperplasia", "bph treatment");
  // A danger sign beats the illness name.
  for (const q of ["myasthenia gravis patient breathless", "myasthenia gravis with difficulty swallowing", "known myasthenia, cant swallow tablets"]) assert.equal(chat(q)[0], "myasthenic-crisis", q);
  assert.equal(chat("myasthenia gravis, no breathlessness, treatment")[0], "myasthenia-gravis");
  assert.equal(chat("urinary retention with leg weakness and saddle numbness")[0], "cauda-equina-syndrome");
  assert.equal(chat("urinary retention, no saddle numbness")[0], "acute-urinary-retention");
  const mine = ["myasthenia-gravis", "lung-abscess", "acute-urinary-retention"];
  for (const q of ["empyema treatment", "pulmonary tuberculosis treatment", "aspiration pneumonia treatment", "liver abscess treatment", "skin abscess treatment", "brain abscess treatment", "lambert eaton syndrome treatment", "congenital myasthenia treatment", "urinary incontinence treatment", "co2 retention in copd", "saddle numbness and urinary retention"])
    assert.ok(!mine.includes(chat(q)[0]), q + " -> " + chat(q)[0]);
});
