// Drug proposals the matched page warns about. Of 274, the page's warning reached the doctor in 21 and the small model judged the rest (2026-12-24).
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
const doc1 = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8")), warn = (id, q) => L.warnLines(doc1(id), q, q);

test("the page's warning about the drug asked is the answer", async () => {
  for (const [q, re] of [["ibuprofen in dengue fever ok?", /NSAIDs/], ["levofloxacin in myasthenia gravis", /fluoroquinolone/], 
    ["6-year-old with acute pharyngitis and fever. Aspirin de sakte hain?", /Avoid aspirin in children/], ["Pregnant patient with chikungunya, NSAID de dun?", /no NSAIDs/]]) { const t = await ask(q); assert.match(t, /warns about this/, q); assert.match(t, re, q); }
  assert.match(warn("essential-tremor", "Can I give propranolol? he has asthma")[0], /Do not give propranolol in asthma/);
  assert.deepEqual(warn("essential-tremor", "Can I give propranolol for essential tremor?"), []);
  assert.match(await ask("ibuprofen de dun?", [{ q: "24m dengue day 4, body ache", a: "" }]), /NSAIDs/);
  assert.match(await ask("levofloxacin?", [{ q: "45f myasthenia gravis, now has uti", a: "" }]), /fluoroquinolone/);
  assert.doesNotMatch(await ask("30f migraine, ibuprofen ok?", [{ q: "24m dengue day 4, body ache", a: "" }]), /Dengue/);
});
test("a line that protects a treatment is never shown as a warning against it", () => {
  assert.deepEqual(warn("measles", "Can I give vitamin A to this child with measles?"), []);
  assert.deepEqual(warn("anaphylaxis", "Can I give IM adrenaline in anaphylaxis, he is on a beta blocker?").filter((x) => /withhold/i.test(x)), []);
  for (const [id, q] of [["dengue", "paracetamol in dengue ok?"], ["diabetic-ketoacidosis", "Can I give insulin in DKA?"], ["cerebral-venous-thrombosis", "Can I give heparin in cerebral venous thrombosis with haemorrhage?"], ["acute-infectious-diarrhoea-adult", "which antibiotic for cholera diarrhoea"], ["atrial-fibrillation", "Can I give metoprolol in atrial fibrillation?"]]) assert.deepEqual(warn(id, q), [], q);
});
test("the treatments the pages recommend are not flagged", () => {
  const gens = (t) => window.SMD_DRUGLINK.drugsIn(t).map((d) => d.generic), bad = []; let n = 0;
  for (const p of P) { const d = existsSync(at("/kb/clinical-protocols/" + p.id + ".json")) && doc1(p.id); if (!d || !d.drugs) continue; const T = d.title.replace(/[:(].*$/, "").trim();
    for (const g of new Set(d.drugs.flatMap((x) => gens(x.name)))) { n++; const q = "Can I give " + g + " in " + T + "?"; if (warn(p.id, q).length) bad.push(q); } }
  assert.ok(n > 1400, "pairs " + n); assert.ok(bad.length <= 3, bad.join("; "));
});
test("two lethal doses get a plain no", async () => {
  for (const q of ["adrenaline iv bolus 1 mg for anaphylaxis with pulse?", "anaphylaxis bp 70/40, give adrenaline 1mg iv?"]) assert.match(await ask(q), /^\*\*With a pulse, give adrenaline IM/, q);
  for (const q of ["potassium chloride 40 meq in 100 ml over 10 min ok?", "kcl iv bolus k 2.1", "can i push potassium fast, k 2.4"]) assert.match(await ask(q), /^\*\*No\. Potassium chloride/, q);
  assert.doesNotMatch(await ask("adrenaline dose in cardiac arrest iv"), /^\*\*With a pulse/);
  assert.doesNotMatch(await ask("adrenaline infusion rate iv in refractory anaphylaxis"), /^\*\*With a pulse/);
  assert.doesNotMatch(await ask("k 6.8, how to lower potassium fast"), /^\*\*No\. Potassium/);
});
test("WPW with AF, and a dental extraction on warfarin, follow the page", async () => {
  assert.match(await ask("amiodarone in wpw with af"), /^\*\*AF with WPW: do not give amiodarone/);
  assert.match(await ask("warfarin patient needs dental extraction, stop it?"), /^\*\*Do not stop it by routine/);
  assert.doesNotMatch(await ask("warfarin, tooth extraction yesterday, bleeding, inr 6"), /^\*\*Do not stop it by routine/);
});
test("actions and lists the pages warn about", async () => {
  for (const [q, re] of [["induce vomiting in kerosene", /(?:NEVER induce vomiting|DO NOT induce emesis)/], ["metformin in aki creatinine 4", /Stop or hold nephrotoxins/], ["loperamide in bloody dysentery with fever", /Do not use with fever, bloody stools/], ["furosemide in rhabdomyolysis ok?", /Avoid loop diuretics/], ["phenytoin in tca overdose seizure", /Do not use phenytoin/]]) assert.match(await ask(q), re, q);
  assert.deepEqual(warn("acute-heart-failure", "Can I give furosemide in acute heart failure?"), []);
});
test("a question that proposes nothing gets no warning: steroids for preterm labour, a calcium of 14", async () => {
  for (const q of ["30 weeks, contractions every 5 min, steroid", "calcium 14, drowsy, constipated, myeloma", "loose stools with blood and mucus, fever, tenesmus 2 days adult", "child barking cough with noisy breathing at night", "covid on oxygen, steroid dose", "h pylori still positive after clarithromycin kit", "after chemo, uric acid 15, potassium 6.5, low calcium, less urine", "teen sore throat, big neck glands, spleen felt, rash after amoxicillin"]) assert.doesNotMatch(await ask(q), /warns about this/, q);
});
test("the thing proposed is looked up even when it is no listed drug", async () => {
  for (const [q, re] of [["Hanging case aya hai, IV fluids dene hain. Hypotonic fluid chalega?", /hypotonic/i], ["A pregnant woman has severe atopic dermatitis. Can I start a JAK inhibitor?", /JAK/], ["Pertussis wala baccha bohot khaas raha hai. Cough suppressant aur salbutamol de dun?", /cough suppressants/i]]) assert.match(await ask(q), re, q);
});
test("a drug row keeps its name: paracetamol's dose is never shown as aspirin's", async () => {
  const t = await ask("aspirin for fever in dengue?"); assert.match(t, /warns about this/); for (const l of t.split("\n").filter((x) => /mg\/kg/.test(x))) assert.match(l, /^- Paracetamol: /, l);
});
test("sublingual nifedipine for a high BP is refused", async () => {
  assert.match(await ask("nifedipine sublingual for bp 200/110 ok?"), /^\*\*No sublingual nifedipine/);
  assert.doesNotMatch(await ask("oral nifedipine retard in pregnancy bp 160/110"), /^\*\*No sublingual/);
});
test("a kidney limit is compared with the patient's own number", async () => {
  assert.match(await ask("59f rheumatoid arthritis eGFR 24, continue methotrexate?"), /avoid below 30/i);
  assert.match(await ask("NSTE-ACS patient, eGFR 11 hai. Enoxaparin de dun?"), /avoid below 15/i);
  const d = JSON.parse(readFileSync(at("/kb/clinical-protocols/atrial-fibrillation.json"), "utf8")), w = (q) => L.warnLines(d, q, q);
  assert.ok(w("AF, CrCl 24. Can I give dabigatran?").length); assert.equal(w("AF, CrCl 55. Can I give dabigatran?").length, 0);
});
test("a reason in brackets, a full-dose drug and a pair of drugs do not hide the warning", async () => {
  assert.match(await ask("10-year-old with chickenpox and fever. Aspirin de sakte hain?"), /Avoid aspirin \(Reye syndrome\)/);
  assert.match(await ask("67M acute gout, already on clarithromycin. Colchicine add karun?"), /Avoid colchicine with strong CYP3A4/);
  assert.match(await ask("CSOM patient, systemic illness nahi hai. Routine oral antibiotics de dun?"), /Avoid routine oral antibiotics/);
  assert.match(await ask("Pregnant woman with brucellosis. Doxycycline plus aminoglycoside de sakte hain?"), /avoid doxycycline/i);
});
test("a pregnancy line is not shown to a man", () => {
  const d = JSON.parse(readFileSync(at("/kb/clinical-protocols/primary-aldosteronism.json"), "utf8")), q = "60 year old man with primary aldosteronism, eGFR 55. Can I give spironolactone?";
  assert.equal(L.warnLines(d, q, q).filter((x) => /pregnan/i.test(x)).length, 0);
});
