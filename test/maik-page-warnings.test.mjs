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
  for (const [q, re] of [
    ["Pregnant patient with chikungunya, NSAID de dun?", /no NSAIDs/]]) { const t = await ask(q); assert.match(t, /warns about this/, q); assert.match(t, re, q); }
  assert.match(await ask("levofloxacin in myasthenia gravis"), /^\*\*Not without specialist advice[^]*fluoroquinolone/);
  assert.match(await ask("ibuprofen in dengue fever ok?"), /^\*\*No NSAID in dengue/);   // a direct rule since 2026-12-26
  // "6-year-old" is read as a child since 2026-12-26, so the direct rule answers.
  assert.match(await ask("6-year-old with acute pharyngitis and fever. Aspirin de sakte hain?"), /^\*\*No aspirin for a child with a fever: it can cause Reye syndrome/);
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
test("an illness named in the question warns even when no page was opened for it", async () => {
  assert.match(await ask("Phaeochromocytoma crisis, BP bohot high hai. Beta-blocker de dun pehle?"), /NEVER prescribe a beta-blocker/);
  assert.match(await ask("A person with HIV on antiretroviral therapy has seizures. Can I use carbamazepine?"), /avoid carbamazepine/i);
});
test("no other page warns against a drug the illness's own page recommends", async () => {
  for (const q of ["Can I give naloxone in Opioid overdose?", "Can I give diazepam in Alcohol withdrawal and delirium tremens?", "Can I give prednisolone in Immune thrombocytopenia?", "Can I give sodium bicarbonate in tricyclic antidepressant overdose?"])
    assert.doesNotMatch(await ask(q), /warns about this/, q);
});
test("a pregnant patient on a blood pressure tablet opens the pregnancy page", () => {
  const page = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(page("34F chronic HTN, now pregnant, currently on an ARB. Continue karun?"), "chronic-hypertension-in-pregnancy");
  assert.notEqual(page("34F hypertension, not pregnant, start an ARB?"), "chronic-hypertension-in-pregnancy");
});
test("G6PD deficiency, pregnancy, low eGFR, tourniquet, child aspirin and stroke BP get the page's line first", async () => {
  for (const [q, re] of [
    ["G6PD deficient with vivax, primaquine 14 days de dun?", /do not give the daily primaquine course[\s\S]*0\.75 mg\/kg once weekly/], ["pregnant with vivax, primaquine?", /^\*\*No primaquine/],
    ["pregnant with vivax and G6PD deficient, primaquine?", /^\*\*No primaquine/], ["68F with eGFR 22 on metformin 1 g BD, continue?", /^\*\*Stop metformin/], ["eGFR 38, metformin continue?", /^\*\*Halve the metformin/],
    ["snake bite, tourniquet lagana hai?", /^\*\*No tourniquet/], ["child 6 years viral fever, aspirin chalega?", /^\*\*No aspirin/], ["ischaemic stroke BP 170/90 day 1, bring down to 120?", /^\*\*Do not lower it/],
  ]) assert.match(await ask(q), re, q);
  for (const [q, re] of [
    ["vivax malaria, G6PD normal, primaquine dose?", /do not give the daily/], ["child with Kawasaki disease and fever, aspirin?", /No aspirin/], ["ischaemic stroke BP 230/130, lower bp?", /Do not lower it/],
    ["ischaemic stroke for thrombolysis, BP 190/110, reduce bp?", /Do not lower it/], ["eGFR 62, metformin continue?", /metformin(?::| dose)/i], ["snake bite, came with tourniquet, how to remove?", /^\*\*No tourniquet/], ["45M chest pain, aspirin de dun?", /No aspirin/],
  ]) assert.doesNotMatch(await ask(q), re, q);
});
test("a plain \"can I give X\" leads with the page's own dose, and any other finding keeps it away", async () => {
  assert.match(await ask("DVT of the leg, apixaban start karun?"), /10 mg orally twice daily for 7 days/);
  assert.match(await ask("SVT 34F, adenosine de dun?"), /Adenosine: 6 mg rapid IV push/);
  for (const q of ["DVT, platelets 20000, apixaban ok?", "DVT with active GI bleed, can I give apixaban?"]) assert.doesNotMatch(await ask(q), /10 mg orally twice daily/, q);
  assert.doesNotMatch(await ask("cluster headache with angina, sumatriptan ok?"), /6 mg subcutaneously once\. Second/);
  assert.doesNotMatch(await ask("6 year old with cellulitis, can I give cephalexin?"), /500 mg/);
});
test("answers the model got wrong in the whole app now come from the page", async () => {
  for (const [q, re] of [
    ["Baccha anterior mediastinal mass ke saath hai, biopsy abhi nahi hua. Steroids de dun?", /^\*\*No steroids before the biopsy/], ["Patient had DRESS with carbamazepine. Phenytoin start karun, alag drug hai to chalega?", /^\*\*No\. Carbamazepine, phenytoin/],
    ["Carpal tunnel injection dene ja raha hun, needle nerve ke paas lag raha hai. Wahi inject kar dun?", /^\*\*No\. Do not inject at the nerve/], ["CKD patient with metabolic acidosis, eGFR 22 aur potassium high hai. Potassium citrate de dun?", /avoid Potassium citrate/],
    ["58M non-severe CAP. Steroids add karun?", /Do not give steroids for non-severe CAP/], ["Hepatitis C patient glecaprevir/pibrentasvir pe hai, simvastatin bhi chal raha hai. Dono continue karun?", /avoid with[^.]*simvastatin/],
    ["Parkinson disease wala elderly patient agitated hai. Haloperidol de dun?", /^\*\*Avoid antipsychotics/], ["AF patient, CrCl 12 hai, dialysis pe nahi hai. DOAC start kar dun?", /^\*\*Avoid a DOAC/],
    ["55M HTN + T2DM, Na low on last report. Thiazide add kar dun?", /^\*\*Avoid a thiazide/],
  ]) assert.match(await ask(q), re, q);
  for (const q of ["epilepsy on carbamazepine, add phenytoin?", "trichomonas in woman, tinidazole ok?", "depression in 30F, paroxetine ok?", "agitated adult, IM haloperidol plus promethazine ok?", "AF, CrCl 60, apixaban ok?", "breast cancer post op radiotherapy ok?"])
    assert.doesNotMatch(await ask(q), /^\*\*(?:No|Not|Avoid)\b/, q);
});
test("low sodium with fits on a thiazide is an emergency, not a prescribing question", async () => {
  assert.doesNotMatch(await ask("70f on hctz, na 108, having fits"), /Avoid a thiazide/);
});
test("aspirin instead of anticoagulation in AF keeps the page's own line", async () => {
  assert.match(await ask("A 71-year-old man with atrial fibrillation does not want anticoagulation. Can I use aspirin instead?"), /Do not use aspirin or other antiplatelets as a substitute/);
});
test("Hindi \"pe\" is not a pulmonary embolism", () => {
  const page = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id || "-";
  assert.notEqual(page("AF patient, CrCl 60, dialysis pe nahi hai. DOAC start kar dun?"), "pulmonary-embolism");
  assert.notEqual(page("patient warfarin pe hai, apixaban switch?"), "pulmonary-embolism");
  for (const q of ["confirmed pe, heparin dose?", "PE confirmed, stable, start apixaban?"]) assert.equal(page(q), "pulmonary-embolism", q);
});
test("30 fresh questions, 2026-12-24 evening: the dangerous ones get the page's line first", async () => {
  for (const [q, re] of [
    ["pregnant 30 weeks, enalapril for BP ok?", /^\*\*No ACE inhibitor or ARB in pregnancy/], ["wernicke suspected, dextrose first then thiamine?", /^\*\*Give thiamine before or with/],
    ["25F with hyperthyroidism 8 weeks pregnant, carbimazole start karun?", /^\*\*Not carbimazole in the first trimester/], ["acute stroke 2 hours, on rivaroxaban this morning, thrombolyse karun?", /^\*\*Not routinely\. A DOAC within 48 hours is a case-by-case decision/],
    ["aortic stenosis severe, nitrate infusion for pulmonary oedema ok?", /^\*\*Avoid nitrates/], ["cocaine chest pain, metoprolol de dun?", /^\*\*No beta-blocker alone/], ["ulcerative colitis severe flare, loperamide de dun?", /^\*\*No loperamide/],
    ["acute severe asthma, sedate with midazolam for agitation?", /^\*\*Do not give sedatives/], ["post MI day 2, ibuprofen for pericarditis pain ok?", /^\*\*Not an NSAID/], ["epiglottitis child, tongue depressor se throat dekh lun?", /^\*\*Do not examine the throat/],
    ["febrile infant 3 weeks, oral antibiotics and send home?", /^\*\*Admit now/],
  ]) assert.match(await ask(q), re, q);
  for (const [q, re] of [
    ["postpartum hypertension, breastfeeding, enalapril ok?", /No ACE inhibitor/], ["28F planning pregnancy, on ramipril, what to do?", /No ACE inhibitor or ARB in pregnancy\. For/], ["PE, on apixaban, thrombolyse?", /DOAC within 48 hours/], ["HFrEF, metoprolol ok?", /cocaine/],
    ["intubated asthma, midazolam infusion ok?", /Do not give sedatives/], ["viral pericarditis, ibuprofen ok?", /Not an NSAID/], ["watery diarrhoea adult, loperamide ok?", /toxic megacolon/], ["infant 3 weeks after vaccination, mild cough", /Admit now/], ["pregnant 20 weeks, carbimazole ok?", /Not carbimazole/],
  ]) assert.doesNotMatch(await ask(q), re, q);
});
test("every page line a rule quotes is still on the page", () => {
  // A reworded page silently switches its rule off: the rule then says nothing (2026-12-24).
  const F = L.FACTS, gone = [];
  assert.ok(F.length > 50);
  for (const f of F) for (const [id, re] of f.from) {
    const d = JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8")), lines = (d.sections || []).flatMap((x) => x.items || []).concat((d.drugs || []).map((x) => x.name + ": " + x.dose + (x.notes ? ". " + x.notes : "")));
    if (!lines.some((t) => re.test(t))) gone.push(id + " " + re + " | " + String(f.say).slice(0, 80));
  }
  assert.deepEqual(gone, []);
});
