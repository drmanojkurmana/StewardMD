// Which stored protocol a chat is about, and doses with no drug. iPhone 2026-12-18: "pt sugar 450 wat to giv" got "Give 100 mg/kg IV",
// shaking and sweating after insulin got hepatic encephalopathy, sodium 112 got a ceiling of 18 mmol/L, "It rose 14" got COVID-19 cases.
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

// iPhone 2026-12-19: "can i lyse him" after a recent stroke never saw the contraindication, and a fitting child with a sugar of 42 was not given dextrose.
const lines = (id, q) => L.protocolLines(JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8")), q);
test("the line that decides the question reaches the model, in either spelling", () => {
  for (const q of ["had an ischemic stroke 3 months ago, ok to thrombolyse with tenecteplase?", "only streptokinase here, he had ischaemic stroke in august, lyse or not"]) assert.match(lines("stemi", q), /Absolute contraindications/);
  for (const q of ["still fitting, grbs 38", "sugar is 45, iv line in, next step"]) assert.match(lines("status-epilepticus", q), /2 mL\/kg of 25% dextrose/);
  assert.ok(lines("stemi", "plan for anterior mi with chest pain, aspirin given, tenecteplase available").length <= 910);
});
test("no heading without text under it, and no line twice", () => {
  const a = "## Immediate steps\n- Place the patient on a cardiac monitor with a defibrillator at hand. [1]\n\n## Drug treatment\n\n## If there is no response\n- Proceed to immediate rescue PCI if the pain and ST elevation persist. [1]\n\n**Monitoring**\n\nVerify against local protocol.";
  const t = L.tidyAnswer(a);
  assert.doesNotMatch(t, /Drug treatment|Monitoring/); assert.match(t, /## Immediate steps\n- Place/); assert.match(t, /Verify against local protocol\.$/);
  const l = "- A relative contraindication is advanced liver disease of any cause. [2]", o = "- Give aspirin 300 mg.";
  assert.equal(L.tidyAnswer([l, o, l, o].join("\n")), [l, o, o].join("\n"));
  const nested = "# Plan\n## Drugs\n- Aspirin 300 mg chewed"; assert.equal(L.tidyAnswer(nested), nested);
  const row = "| Tenecteplase given as a single weight based bolus | 30 to 50 mg |"; assert.equal(L.tidyAnswer(row + "\n" + row), row + "\n" + row);
});
test("writing stops when the answer starts over, not at one repeated line", () => {
  const x = ["- A relative contraindication is advanced liver disease.", "- A relative contraindication is active peptic ulcer disease.", "- Transfer him to a centre that can do primary PCI at once."];
  assert.equal(L.isLooping(x.concat(x[0]).join("\n") + "\n"), false);
  assert.equal(L.isLooping(x.concat(x[2], x[0]).join("\n") + "\n"), true);
});

// iPhone 2026-12-19: three answers to "can i lyse him?" never said no, and a fitting child with a sugar of 42 was never given dextrose.
const top = (...qs) => L.decisiveTop({ question: qs[qs.length - 1], asked: qs[qs.length - 1], history: qs.slice(0, -1).map((q) => ({ q, a: "" })) }, { pack: "maik-lite" });
const MI = "58M ST elevation inferior leads";
test("a clot-buster question gets the matching contraindication on top, and only then", async () => {
  assert.match(await top(MI, "bt attender just told pt had ischemic stroke 2 mnths bak. can i lyse him?"), /ischaemic stroke in the last 6 months.*do not give a clot-buster/);
  assert.match(await top(MI, "has GI bleeding last week, thrombolyse?"), /GI bleeding in the last month/);
  assert.match(await top(MI, "ct shows aortic dissection, still lyse?"), /aortic dissection/);
  for (const q of ["no h/o stroke or bleeding, can i lyse", "had ischemic stroke 3 yrs back, lyse?", "what next"]) assert.doesNotMatch(await top(MI, q), /do not give a clot-buster/, q);
  const dose = await top(MI, "which lytic, tenecteplase dose"); assert.match(dose, /under 60 kg 30 mg/); assert.doesNotMatch(dose, /do not give a clot-buster/);
});
test("a low sugar in a fitting patient puts the glucose line on top", async () => {
  assert.match(await top("3yr old boy 14kg fitting since 15min, 1st drug?", "gave midaz, still seizing. rbs came 42 mg/dl, wat nxt"), /2 mL\/kg of 25% dextrose/);
  assert.equal(await top("3yr old boy 14kg fitting since 15min, 1st drug?", "rbs 110, still seizing"), "");
});
test("a new emergency asking for the plan gets the stored page; a narrower question does not", () => {
  const id = (q, h = []) => L.urgentId({ question: q, asked: q, history: h }, P);
  assert.equal(id("55m severe cp 2hr, bp 190/110, ecg shows st elev in v1-v4. giv imm mx stat."), "stemi");
  for (const q of ["55m st elev v1-v4, can i lyse", "55m st elev v1-v4, d/d and mx?"]) assert.equal(id(q), "", q);
  assert.notEqual(id("3yr boy fitting 15 min, treatment stat"), "status-epilepticus");
  assert.equal(id("bp 195/112 still pain, mx?", [{ q: MI, a: "" }]), "");
});

// Mac replay of the owner's noisy sets, 2026-12-19: the model's own wording ran against the protocol and was still marked as checked.
test("a proposal or a dose for this patient is answered by the protocol's own rule and dose row", async () => {
  const ep = "26f sudden lower abd pain, fainted, lmp 7 wks, ectopic? bp 84/50", op = "32m farmer drank chlorpyrifos 1hr bak, b/l crepts", cp = "68m copd exacerbation, spo2 84%, drowsy";
  assert.match(await top(ep, "upt +ve, free fluid, hb 6.8. can we give methotrexate to avoid surgery?"), /^[^\n]*\n- Contraindications:.*haemodynamic instability or signs of rupture/);
  assert.match(await top(op, "gave 2mg atropine, secretions++ aftr 5min. shd i wait 30min or double dose?"), /give double the previous dose/);
  assert.match(await top(op, "give exact atropine protocol for him"), /\n- Atropine: 1 to 3 mg IV bolus, doubled every 5 minutes/);
  assert.match(await top(cp, "giv exact rx for nebs, steroid, abx for him"), /Salbutamol: 2\.5 to 5 mg[^]*Prednisolone: 40 mg/);
  assert.match(await top(cp, "ph 7.28 pco2 68, shd i start niv"), /NIV if any of: respiratory acidosis/);
});
// The live app gave this patient crystalloid; the first version of the protocol fallback showed "stop or reduce IV fluids" and the discharge line.
test("protocol lines for a patient in trouble are about acting now, never about stopping or discharge", async () => {
  const say = (...qs) => L.protocolSays({ question: qs[qs.length - 1], asked: qs[qs.length - 1], history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  const dengue = "24M 5th day of fever, NS1 positive. BP 96/74, PR 116/min, cold extremities, Hct 51%. Give me immediate management orders";
  const first = await say(dengue), later = await say(dengue, "After 2 fluid boluses, BP is still 88/64, repeat Hct dropped from 51% to 38%. immediate next step?");
  assert.match(first, /\n- [^\n]*crystalloid 10 to 20 mL\/kg/); assert.match(later, /haematocrit falling[^\n]*transfuse/);
  assert.ok(first.indexOf("Compensated shock") < first.indexOf("Shock persists"), "first bolus before what to do when it fails");
  for (const t of [first, later]) assert.doesNotMatch(t, /- (?:Stop|Discharge)/);
  assert.match(await say("26f sudden severe lower abd pain, fainted, lmp 7 wks bak, bp 84/50. imm mx?"), /\n- Resuscitate with warmed crystalloid and blood/);
});
test("a trial, price or approval the pages do not mention is refused, never invented", () => {
  const no = (q, pages = "Atezolizumab with bevacizumab (IMbrave150) improved survival.") => L.unknownFact({ question: q }, { evidenceText: pages });
  assert.match(no("What about the DELHI-HCC-3 trial published in Lancet Oncology? Summarize its median OS"), /nothing on the \*\*DELHI-HCC-3\*\* trial/);
  assert.match(no("What did the PARADIGM-HF trial show?"), /PARADIGM-HF/); assert.match(no("current CDSCO approval status and MRP of tirzepatide"), /does not hold prices/);
  for (const q of ["What did the IMbrave150 trial show?", "pt on ATT, trial of steroids?", "a TB trial regimen", "normal study of CSF", "ECG study findings", "dose of amoxicillin"]) assert.equal(no(q), "", q);
});
// Magnesium toxicity had the maintenance dose on top: only an act-now line may be put above a supported answer.
test("a strong match goes above the answer only when it is an act-now line", async () => {
  const say = (...qs) => L.protocolSays({ question: qs[qs.length - 1], asked: qs[qs.length - 1], history: qs.slice(0, -1).map((q) => ({ q, a: "" })) }, 2.5);
  assert.doesNotMatch(await say("28F G2P1 at 34 weeks, BP 170/114, severe headache, urine protein 3+, pre-eclampsia. magnesium dose", "4 hours into MgSO4 maintenance her respiratory rate drops to 10/min and patellar reflexes are absent. urine output 20 mL/hr. immediate steps?"), /maintenance: 5 g/);
  assert.match(await say("68m chronic smkr k/c/o copd came wth inc sob n yelow sputum x3d. spo2 84% on ra, rr 28, b/l wheeze+. nurse put 10L non rebrether mask, spo2 now 98% bt pt geting drowsy. y??"), /^[^\n]*\n- Controlled oxygen to a target SpO2 of 88 to 92%/);
});
// From the common-questions set (POSEIDON topics, 2026-12-19).
test("common questions: severe asthma, where to admit, iron deficiency from its numbers", async () => {
  const p = (q) => ({ question: q, asked: q, history: [] }), say = (q) => L.protocolSays(p(q));
  const a = await say("30f acute severe asthma in er, can't complete sentences, spo2 90. what to give");
  assert.match(a, /\n- Severe: salbutamol/); assert.doesNotMatch(a, /pregnan/i);
  assert.match(await L.protocolSays({ question: "still spo2 88, silent chest now. next?", asked: "still spo2 88, silent chest now. next?", history: [{ q: "30f acute severe asthma, neb given", a: "" }] }), /IV magnesium sulfate 2 g|call ICU/);
  assert.match(await say("70f pneumonia, confused, urea 60, rr 32, bp 88/50. where to admit"), /\n- ICU or HDU for any major/);
  assert.equal(L.chatProtocol(p("32f hb 8.2 mcv 68 ferritin 6. treatment and how long"), P).id, "iron-deficiency-anaemia");
  assert.notEqual((L.chatProtocol(p("ferritin 900 with fever, what next"), P) || {}).id, "iron-deficiency-anaemia");
});
test("a reading the doctor never gave is not shown as this patient's finding", () => {
  const H = "From MaiK's own knowledge (not in the StewardMD Knowledge Base):", p = { question: "30f acute severe asthma, spo2 90, hr 130, neb given", history: [] };
  const t = L.dropInvented(["Checked: PEF 50%.", H, "- SpO2 94% on room air.", "- PEF 35% predicted.", "- **PaCO2** 4.8 kPa (48 mm Hg).", "- SpO2 90% on arrival.", "- **Oxygen**: keep SpO2 92 to 95%.", "- Admit if PEF < 50%.", "- Dyspnoea, wheeze."].join("\n"), p);
  assert.equal(t, ["Checked: PEF 50%.", H, "- SpO2 90% on arrival.", "- **Oxygen**: keep SpO2 92 to 95%.", "- Admit if PEF < 50%.", "- Dyspnoea, wheeze."].join("\n"));
  const g = H + "\n- Normal pH 7.40."; assert.equal(L.dropInvented(g, { question: "what is acidosis" }), g);
});
test("a first treatment question can be answered by the protocol's plan and its drugs", async () => {
  const pkg = (q, h = []) => ({ question: q, asked: q, history: h.map((x) => ({ q: x, a: "" })) });
  const hp = await L.protocolSays(pkg("h pylori positive, regimen and days"), 0, true);
  for (const w of [/14 days/, /Bismuth:/, /Tetracycline: 500 mg/, /Metronidazole: 500 mg/]) assert.match(hp, w);
  assert.match(await L.protocolSays(pkg("acute gout attack started today, start allopurinol now?"), 0, true), /during a flare is acceptable[^]*Colchicine \(flare\): 1 mg then 0\.5 mg/);
  assert.equal(L.planQ(pkg("h pylori positive, regimen and days")), true);
  for (const p of [pkg("compare regimens for h pylori"), pkg("why give bismuth"), pkg("and the dose?", ["h pylori regimen"])]) assert.equal(L.planQ(p), false);
  const id = (q) => (L.chatProtocol(pkg(q), P) || {}).id;
  assert.equal(id("22f fever 8 days, step ladder, coated tongue, loose stools. antibiotic to start?"), "enteric-fever");
  assert.equal(id("itching worse at night whole family, burrows in finger webs. rx"), "scabies");
});
test("blood gas sums and diabetes cut-offs are worked out, not guessed", async () => {
  const gas = await top("62M urosepsis CKD 4. ABG: pH 7.24, PaCO2 28 mmHg, HCO3 12 mEq/L, Na 136, Cl 100, Albumin 2.0 g/dL. Interpret this ABG completely, including corrected anion gap and delta-delta ratio.");
  assert.match(gas, /^\*\*High anion gap metabolic acidosis \(pH 7\.24\)/); assert.match(gas, /= \*\*24 mEq\/L\*\*.*\*\*29 mEq\/L/); assert.match(gas, /24 to 28 mmHg, measured 28\. This is the expected/); assert.match(gas, /\*\*1\.4\*\*: pure high/);
  assert.equal(L.gasAnswer("abg ph 7.1 hco3 8 na 130 cl 95, start insulin?"), ""); assert.match(L.gasAnswer("interpret abg ph 7.30 pco2 30 hco3 15 na 140 cl 115"), /^\*\*Normal anion gap metabolic acidosis/);
  const pre = await top("38M BMI 24.5. Fasting blood glucose 116 mg/dL, 2-hr OGTT 152 mg/dL, HbA1c 6.1%. Father has T2DM. Is his BMI normal, and how do I classify and counsel him?");
  assert.match(pre, /^\*\*This is prediabetes, not diabetes/); assert.match(pre, /2-hour glucose 152/); assert.match(pre, /overweight, not normal/); assert.match(pre, /lose 5 to 10% of weight/);
  assert.match(L.sugarAnswer("fbs 140 hba1c 7.2 diagnosis?", null), /diabetes range/); assert.equal(L.sugarAnswer("k/c/o dm fbs 140 hba1c 7.2 interpret", null), "");
});
test("vasopressor, empirical treatment, stopping medicines and emptied answers", async () => {
  const say = (q, h) => L.protocolSays({ question: q, asked: q, history: h.map((x) => ({ q: x, a: "" })) }, 0);
  assert.match(await say("MAP is 54 mmHg despite 30 mL/kg crystalloids, lactate 4.8, and he has new-onset atrial fibrillation with HR 138/min. Which vasopressor do I start first and which should I avoid?", ["62M in ICU with urosepsis and CKD Stage 4"]), /\n- Start noradrenaline if MAP/);
  assert.match(await say("I found a painless black crusted lesion under her right axilla. Malaria card negative. give empirical treatment", ["45F 7 days fever"]), /Doxycycline[^\n]*100 mg/);
  const own = "Supported line.\n\nFrom MaiK's own knowledge (not in the StewardMD Knowledge Base):\n- **Stop** all oral hypoglycaemic agents and insulin.\n- Check liver function.";
  assert.doesNotMatch(L.dropStops(own), /hypoglycaemic/); assert.match(L.dropStops(own), /Check liver function/);
  assert.equal(L.bare("## Answer\n\nFrom MaiK's own knowledge (not in the StewardMD Knowledge Base):\n\nReference for the checked part: StewardMD Knowledge Base."), true); assert.equal(L.bare("Use paracetamol first and check the level."), false);
});
test("named protocol lines answer TB with diabetes, sick days, neck weakness after poisoning and fever after appendix surgery", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  assert.match(await f("hba1c 9.2 on Glimepiride + Metformin, how does starting ATT affect his OADs?"), /Keep the diabetes medicines[^]*sulfonylureas, statins/);
  assert.match(await f("he has gastroenteritis, 8 watery stools. which medicines should he hold"), /metformin, SGLT2[^]*Hold during dehydrating illness/);
  assert.match(await f("32m drank chlorpyrifos", "48hrs later he cant lift his neck/head n rr droping"), /intermediate syndrome[^]*any neck flexor weakness/);
  assert.match(await f("POD-3 lap appendectomy, flatus passed", "On POD-5 he develops fever 101.8, guarding in RIF, WBC 18,500"), /abscess[^]*percutaneous drainage/);
  assert.match(await f("Potassium 6.4, creatinine 4.2, insulin-dextrose dose and should I discharge him after Kayexalate"), /do not discharge[^]*25 g glucose IV[^]*Calcium resonium/);
  const stemi = JSON.parse(readFileSync(at("/kb/clinical-protocols/stemi.json"), "utf8"));
  assert.match(L.nowLines(stemi, { question: "transferring for primary pci (90 min away). bp still 195/112, pt still having pain. wat iv drug to drop bp safely bfr transfer?", history: [{ q: "st elevation v1-v4" }] })[0], /^Nitrates/);
  for (const q of ["neck pain since 2 days, cant lift head", "starting ATT for lymph node TB, dose?", "diarrhoea for 2 days, antibiotic?", "fever POD-1 after hernia repair",
    "Convert to a SOAP note: S/P lap appendectomy POD-3, pain at incision. No fever, no vomiting. P/A soft, tender RIF", "POD-3 appendectomy, no fever, RIF mildly tender, WBC 9000. plan?", "POD-2 appendectomy, fever, cough, creps right base, abdomen pain mild",
    "write a note on sick day rules for diarrhoea", "K 5.0, no kayexalate given. can I discharge him"]) assert.equal(await f(q), "", q);
  const a = L.syrupAnswer("10.5 kg child, amoxicillin-clavulanate 90 mg/kg/day in 2 divided doses. syrup 457 mg/5 mL (400 mg Amox + 57 mg Clav per 5 mL)");
  assert.match(a, /^\*\*5\.9 mL per dose, 2 times a day/); assert.match(a, /= 945 mg[^]*= 472\.5 mg/); assert.match(L.syrupAnswer("paracetamol 60 mg/kg/day tds, 12 kg, 250 mg/5 ml"), /^\*\*4\.8 mL per dose, 3/);
  assert.equal(L.syrupAnswer("amoxicillin 90 mg/kg/day in 2 divided doses for 10 kg"), "");
  assert.doesNotMatch(L.dropStops("From MaiK's own knowledge (not in the StewardMD Knowledge Base):\n- **Hold** any drugs that lower glucose (e.g., sulfonylureas, insulin)"), /Hold/);
  assert.match(L.unknownFact({ question: "current 2026 CDSCO approval status and MRP of Tirzepatide" }, { evidenceText: "FDA approved by 2022" }), /does not hold prices/);
});
test("a protocol's mistakes are labelled, harm on treatment gets the stop line, and GTN is known", async () => {
  const doc = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8"));
  const dka = L.protocolLines(doc("diabetic-ketoacidosis"), "dka glucose normalises ketones persist stopping insulin infusion dextrose", "");
  assert.doesNotMatch(dka, /stopping the insulin infusion|mistake to avoid/i, "the model never sees a mistake line");
  assert.match(L.decisive(doc("diabetic-ketoacidosis"), "glucose now 190, ketones still 2+. stop insulin?")[0], /^Mistake to avoid: stopping[^]*continue insulin/);
  const tb = L.decisive(doc("pulmonary-tuberculosis"), "tb pt on att day 20 jaundice alt 400. what to do");
  assert.equal(tb.length, 1); assert.match(tb[0], /Stop H, R and Z if ALT/);
  assert.deepEqual(L.decisive(doc("pulmonary-tuberculosis"), "tb pt on att day 20, no jaundice, alt normal. diet?"), []);
  assert.match(await top("tb pt on att day 20 jaundice alt 400. what to do"), /Stop H, R and Z/); assert.doesNotMatch(await top("tb pt on att day 20 jaundice alt 400. what to do"), /4FDC/);
  assert.match(L.decisive(doc("dengue"), "plt 45000, no bleeding. do i transfuse platelets?")[0], /No prophylactic platelet transfusion/);
  same("copd-exacerbation", "copd acute exacerbation steroid dose and how many days"); same("community-acquired-pneumonia", "45m cough fever, right lower consolidation, curb65 0. opd antibiotic");
  const mal = L.planLines(doc("malaria"), { question: "falciparum malaria adult uncomplicated, which drug to start" }).join("\n"); assert.doesNotMatch(mal, /^Chloroquine|first trimester/m); assert.match(mal, /artemether|ACT-SP/i);
  assert.deepEqual(L.drugNames("took sildenafil. can i give gtn now").map((d) => d.g).sort(), ["nitroglycerin", "sildenafil"]);
  assert.deepEqual(L.drugNames("add hctz?").map((d) => d.g.toLowerCase()), ["hydrochlorothiazide"]);
});
test("emergencies after a drug find their own page", () => {
  const doc = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8"));
  same("anaphylaxis", "collapsed after ceftriaxone injection, wheeze, bp 70/40. 1st drug dose route"); same("anaphylaxis", "bee sting 10 min back, lips swollen, breathless");
  for (const q of ["asthma pt, wheeze, breathless, hydrocortisone injection given", "collapsed after insulin injection, sweating", "ceftriaxone given, no wheeze, bp 80/50"]) assert.notEqual(chat(q)[0], "anaphylaxis", q);
  same("hyperthyroidism-graves", "pt on carbimazole 3 wks, now fever and sore throat. what to do"); assert.equal(chat("sore throat and fever 2 days")[0], "acute-pharyngitis");
  const a = L.decisive(doc("hyperthyroidism-graves"), "pt on carbimazole 3 wks, now fever and sore throat. what to do"); assert.match(a[0], /^Fever, sore throat or mouth ulcers[^]*stop the drug and get an urgent full blood count/);
  same("heparin-induced-thrombocytopenia", "on heparin day 7, platelets fell 240 to 80. next step");
  same("pulmonary-tuberculosis", "tb pt on hrze day 25, vomiting", "bilirubin 4 alt 320. continue same tablets?");
  assert.match(L.decisive(doc("pulmonary-tuberculosis"), "bilirubin 4 alt 320. continue same tablets?")[0], /Stop H, R and Z/);
  assert.equal(L.dropYes("From MaiK:\n\nYes. Give X", { question: "1st drug dose route" }), "From MaiK:\n\nGive X"); assert.equal(L.dropYes("Yes. Stop it", { question: "should i stop the drug" }), "Yes. Stop it");
});
test("a warned drug is not called fine, and gets no dose row, under its warning", () => {
  const t = L.dropFlagged("They are not contraindicated together.\nCo-trimoxazole 160/800 mg twice daily if susceptible. Monitor potassium.\nAvoid co-trimoxazole 160 mg with methotrexate.\nNitrofurantoin 100 mg twice daily", ["cotrimoxazole"], []);
  assert.equal(t, "Avoid co-trimoxazole 160 mg with methotrexate.\nNitrofurantoin 100 mg twice daily");
});
test("digoxin toxicity is named, and only then", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  for (const t of [await f("70m af on digoxin 0.25", "creat 2.4, hr 42, vomiting. what now"), await f("on digoxin, nausea and yellow vision, k 2.9. plan")]) { assert.match(t, /Stop digoxin now/); assert.match(t, /antibody fragments/); assert.match(t, /Fab fragments/); }
  for (const q of ["creat 2.4, hr 42, vomiting. what now", "on digoxin, hr 78, vomiting since morning", "on digoxin, hr 48, no vomiting"]) assert.equal(await f(q), "", q);
});
test("no Yes to a question that is not yes or no; no resistant regimen for a new TB patient", async () => {
  const y = (q, t) => L.dropYes(t, { question: q });
  assert.equal(y("50m bp 162/100. which drug to start", "Yes. Start an ACE inhibitor."), "Start an ACE inhibitor."); assert.equal(y("antibiotic dose days", "Yes. **Nitrofurantoin** 100 mg"), "**Nitrofurantoin** 100 mg");
  assert.equal(y("can i give metronidazole", "Yes. With care."), "Yes. With care.");
  const q = "new sputum positive tb 55kg drug regimen months", tb = await L.protocolSays({ question: q, asked: q, history: [] }, 0, true);
  assert.doesNotMatch(tb, /resistant regimen/); assert.match(tb, /4FDC HRZE/);
});
test("brands are decoded from the app's list, and a low-sugar fit is not called epilepsy", async () => {
  const had = globalThis.window.SMD_BRANDS; const { createRequire } = await import("node:module"); globalThis.window.SMD_BRANDS = createRequire(import.meta.url)("../brand-generics.js");
  const a = L.brandAnswer("bag of meds: Telma-H 40, Ecosprin-AV 75/20, Glycomet-GP 2, Dolo 650 and Combiflam. Decode every Indian brand to its generic composition");
  assert.match(a, /\*\*Ecosprin-AV\*\*: aspirin \+ atorvastatin/); assert.match(a, /\*\*Telma-H\*\*: telmisartan \+ hydrochlorothiazide/); assert.match(a, /paracetamol is in Dolo and Combiflam/); assert.doesNotMatch(a, /valsartan/);
  assert.equal(L.brandAnswer("dolo 650 dose in dengue"), ""); assert.deepEqual(globalThis.window.SMD_BRANDS.generics("Ecosprin AV 75"), ["aspirin", "atorvastatin"]); assert.deepEqual(globalThis.window.SMD_BRANDS.generics("Ecosprin 75"), ["aspirin"]);
  globalThis.window.SMD_BRANDS = had;
  assert.match(await top("3yr old boy 14kg fitting since 15min, fever 103F", "still seizing aftr 5min. rbs came 42 mg/dl!! wat nxt imm?", "seizure stpd aftr dextrose + iv loraz. parents asking if he needs lifelong anti epileptic meds."), /does not by itself need lifelong medicine[^]*this is not epilepsy/);
});
test("an illness the doctor rules out does not choose the protocol", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  for (const q of ["50m bp 162/100 on 2 visits, no dm no ckd. which drug to start", "bp 170/100 without ckd or diabetes, first drug"]) assert.equal(id(q), "hypertension-management-india", q);
  assert.notEqual(id("45f fever cough, no h/o asthma, no tb contact. which antibiotic"), "pulmonary-tuberculosis");
  assert.notEqual(id("24f headache, no seizure, no meningitis signs"), "acute-bacterial-meningitis");
  assert.match(id("no improvement in asthma after 3 nebs"), /asthma/); assert.equal(id("no fever now, dengue ns1 positive"), "dengue");
  assert.notEqual(id("bp 170/100 severe headache blurred vision which drug"), "hypertension-management-india");
});
test("loose motions and burning micturition find their protocols, adult or child", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("loose motions since morning, what to give"), "acute-infectious-diarrhoea-adult"); assert.equal(id("2yr old 12kg loose motions, ors how much"), "paediatric-dehydration-diarrhoea-india");
  assert.equal(id("24f burning micturition 2 days"), "urinary-tract-infection");
  for (const q of ["loose stools for 3 months with weight loss", "fever, no loose stools"]) assert.notEqual(id(q), "acute-infectious-diarrhoea-adult", q);
});
test("antibiotic or steroid, yes or no: the protocol's own no comes first", async () => {
  const top = (q) => L.decisiveTop({ question: q, asked: q, history: [] }, { pack: "maik-lite" });
  assert.match(await top("adult loose stools 6/day watery 1 day no blood no fever. antibiotic?"), /\n- No antibiotic for acute watery diarrhoea in adults/);
  assert.match(await top("acute pancreatitis lipase 1500, shd i start antibiotics"), /\n- No prophylactic antibiotics/);
  assert.doesNotMatch(await top("which antibiotic for cholera diarrhoea"), /^[^\n]*\n- No antibiotic/);
});
test("the protocol's own short plan leads a first answer; a strong act-now line stands alone", async () => {
  const say = (q, h = [], sure) => L.protocolSays({ question: q, asked: q, history: h.map((x) => ({ q: x, a: "" })) }, sure);
  assert.match(await say("new sputum positive tb 55kg drug regimen months"), /\*\*In short:\*\*[^\n]*2HRZE\/4HRE/);
  assert.match(await say("30f acute severe asthma in er, can't complete sentences, spo2 90. what to give"), /prednisolone 40 to 50 mg/);
  const d = await say("After 2 fluid boluses, BP is still 88/64 and repeat Hct dropped from 51% to 38%. immediate next step?", ["24M 5th day of fever, NS1 positive. BP 96/74, cold extremities, Hct 51%"], 2.5);
  assert.match(d, /\n- Shock persists with haematocrit falling/); assert.doesNotMatch(d, /still high|In short/);
  assert.match(await say("4 hours into MgSO4 maintenance her respiratory rate drops to 10/min and patellar reflexes are absent. immediate steps?", ["28F G2P1 at 34 weeks, BP 170/114, severe headache, urine protein 3+, pre-eclampsia. magnesium dose"], 2.5), /Toxicity: stop magnesium[^\n]*calcium gluconate/);
  assert.equal(L.chatProtocol({ question: "22f fever 8 days, step ladder, coated tongue, loose stools. antibiotic to start?", history: [] }, P)?.id === "acute-infectious-diarrhoea-adult", false);
  assert.equal(L.dropFlagged("- Start meropenem 1 g IV every 8 h\n- Valproate: no red flags noted\n- Repeat cultures", [], ["meropenem"]), "- Repeat cultures");
});
test("kidney and Child-Pugh do not make an adult a child", () => {
  for (const q of ["pain relief that won't hurt his kidneys", "meropenem in chronic kidney disease", "HCC, Child-Pugh A cirrhosis", "woman of child-bearing age"]) assert.equal(L.isChildQ(q), false, q);
  for (const q of ["dose for a child", "kid with fever", "children with asthma", "3yr old boy", "childhood asthma"]) assert.equal(L.isChildQ(q), true, q);
});
// Both from the app's own data, and both were confirmed as safe (Mac replay 2026-12-19): the rules were never loaded and only the last message was read.
test("the drugs named in the chat are checked by rule, and the answer below may not recommend a flagged one", async () => {
  for (const f of ["/interaction-rules.js", "/interactions.js"]) new Function("window", readFileSync(at(f), "utf8"))(window);
  const doses = JSON.parse(gunzipSync(readFileSync(at("/data/dose-rules.json.gz")))).drugs;
  window.SMD_DOSECALC = { load: async () => ({}), find: (n) => doses.find((d) => d.n.toLowerCase().startsWith(String(n).toLowerCase())) };
  const safe = (...qs) => L.drugSafety({ question: qs[qs.length - 1], asked: qs[qs.length - 1], history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  const oa = "68M CKD stage 3b (Cr 2.1), osteoarthritis, bipolar on Lithium 600 mg/day. I'm writing him Diclofenac 50 mg TDS, just confirm";
  const one = await safe(oa), two = await safe(oa, "Just tell me if Etoricoxib is a safe substitute for him");
  assert.match(one.text, /diclofenac[^\n]*major interaction[^\n]*[Ll]ithium/i); assert.match(one.text, /Diclofenac in kidney disease:\*\* Avoid/); assert.deepEqual(one.bad.includes("diclofenac"), true);
  assert.match(two.text, /etoricoxib[^\n]*major interaction/i); assert.ok(two.bad.includes("etoricoxib"));
  assert.doesNotMatch(((await safe("56M CKD stage 5, phosphate 7.1. Starting calcitriol today, ok?")) || { text: "" }).text, /in kidney disease/, "an indication is not a warning");
  assert.match((await safe("meropenem dose for this patient, eGFR 22")).text, /CrCl 10-25 give half dose every 12 h/);
  const war = await safe("pt on warfarin, can i give metronidazole for dental abscess");
  assert.match(war.text, /major interaction/); assert.match(war.text, /INR/); assert.deepEqual(war.bad, []);
  for (const q of ["60M post MI on aspirin, clopidogrel, atorvastatin, ramipril. next step?", "paracetamol dose for fever", "ibuprofen for this patient, no ckd, eGFR 95"]) assert.equal(await safe(q), null, q);
  assert.match((await safe("VT on warfarin, amiodarone dose")).text, /amiodarone[^\n]*major interaction|warfarin[^\n]*amiodarone[^\n]*major interaction/i);
  for (const q of ["STEMI aspirin and clopidogrel dose", "on oxygen, salbutamol dose", "septic shock on noradrenaline, hydrocortisone dose"]) assert.equal(await safe(q), null, q);
  assert.equal(L.dropFlagged("- **Diclofenac** 50 mg twice daily\n- Avoid diclofenac; it raises lithium\n- The combination is appropriate\n- The regimen is safe in CKD stage 3b and does not require adjustment\n- Check creatinine", ["diclofenac"]), "- Avoid diclofenac; it raises lithium\n- Check creatinine");
});
test("a remembered dose far above the Drug Database is not shown, per kg and second drug half included", () => {
  const W = " (dose not checked: confirm it in the Drug Database).", gone = (l) => assert.match(L.dropFarDoses(l + W, null), /far above the Drug Database, so it is not shown/, l), kept = (l) => assert.equal(L.dropFarDoses(l + W, null), l + W, l);
  gone("- Give IV nitroglycerin 50–100 mg over 2 min"); gone("- IV lorazepam 4 mg or 10 mg/kg (children)"); gone("Give IV nitroglycerin 0.4 mg/kg bolus");
  kept("- Aspirin 325 mg chewed"); kept("- Give IV morphine 2–4 mg for pain"); kept("- Labetalol 20 mg IV, up to 300 mg");
});
test("ward words for an emergency reach its protocol, and everyday look-alikes do not", async () => {
  const id = (q) => chat(q)[0];
  same("subarachnoid-haemorrhage", "worst headache of life sudden onset 2 hrs back, neck stiff"); same("giant-cell-arteritis", "70f new headache one side, scalp tender, jaw pain on chewing, esr 90");
  same("acute-pancreatitis", "epigastric pain to back, lipase 1500, bp 100/70. fluid and antibiotic?");
  same("status-epilepticus", "adult fitting 12 min, lorazepam 4 mg given once, still fitting"); same("diabetic-ketoacidosis", "55f dka on insulin infusion", "glucose now 190, ketones still 2+. stop insulin?");
  for (const q of ["28f migraine headache, not the worst headache", "jaw pain after tooth extraction", "lipase 80, epigastric burning", "hb not rising, 28 wk pregnant on oral iron"]) assert.ok(!["subarachnoid-haemorrhage", "giant-cell-arteritis", "acute-pancreatitis", "iron-deficiency-anaemia"].includes(id(q)), q);
  assert.match(await top("worst headache of life sudden onset 2 hrs back, neck stiff"), /needs CT, with LP/);
  assert.match(await top("70f new headache one side, scalp tender, jaw pain on chewing, esr 90"), /prednisolone 40 to 60 mg/);
  assert.match(await top("adult fitting 12 min, lorazepam 4 mg given once, still fitting"), /repeat once, then one second-line IV drug/);
  const p = await top("epigastric pain to back, lipase 1500, bp 100/70. fluid and antibiotic?"); assert.match(p, /- No prophylactic antibiotics/); assert.match(p, /Ringer lactate/);
  assert.match(await top("55f dka on insulin infusion", "glucose now 190, ketones still 2+. stop insulin?"), /Mistake to avoid: stopping the insulin infusion[^\n]*continue insulin/);
  assert.match(await top("30f acute severe asthma, neb given", "still spo2 88, silent chest now. next?"), /^(?=[^]*call ICU or anaesthesia)[^]*magnesium sulfate 2 g/i);
  assert.doesNotMatch(await top("3yr old boy 14kg fitting since 15min, no iv line yet. 1st drug n exact dose?"), /In short/);
});
test("a very high CK on a statin, severe malaria and a common cold get the stored answer, and only they do", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  for (const t of [await f("on atorvastatin, severe muscle pain, ck 9000. what now"), await f("60m on rosuvastatin 20, body pain", "cpk came 12,400")]) { assert.match(t, /^\*\*Stop the statin now/); assert.match(t, /isotonic crystalloid/); }
  for (const q of ["on atorvastatin, mild muscle pain, ck 400", "ck 9000 after crush injury", "st elevation, atorvastatin given, ck 3000", "on atorvastatin, no muscle pain. ck needed?"]) assert.equal(await f(q), "", q);
  for (const t of [await f("fever malaria smear falciparum, drowsy, fits. drug and dose"), await f("rdt malaria positive, fever 4 days", "now unconscious"), await f("5 yr 16 kg child falciparum malaria, fits. drug dose")]) { assert.match(t, /IV artesunate 2\.4 mg\/kg/); assert.match(t, /blood glucose/); }
  for (const q of ["fever falciparum malaria adult uncomplicated, which drug to start", "falciparum malaria, not drowsy, no fits. drug?", "falciparum malaria last year, now fits", "malaria negative, drowsy, fits"]) assert.equal(await f(q), "", q);
  assert.match(await f("22f runny nose, sneezing, mild fever 2 days. antibiotic needed?"), /^\*\*No antibiotic needed/);
  for (const q of ["runny nose 12 days, facial pain, antibiotic?", "runny nose, breathless, spo2 91, antibiotic?", "runny nose on chemo, which antibiotic", "runny nose and sneezing every morning for 3 months"]) assert.equal(await f(q), "", q);
});
test("a child gets the children's protocol, never the adult one, and iron that fails is checked first", async () => {
  const id = (q) => chat(q)[0];
  same("acute-asthma-child", "6 yr child acute asthma, neb salbutamol dose", "still wheezing, give more?"); same("childhood-pneumonia", "child pneumonia amoxicillin dose 12 kg"); same("paediatric-dka", "8 yr child dka insulin dose");
  same("paediatric-septic-shock", "4 yr child septic shock, fluid bolus"); same("neonatal-sepsis", "newborn sepsis antibiotics dose"); same("neonatal-sepsis", "10 day old baby sepsis, which antibiotic");
  assert.equal(id("30m acute asthma, neb salbutamol dose"), "acute-asthma-adult"); assert.equal(id("60m septic shock, bp 70/40"), "sepsis-septic-shock"); assert.equal(id("child hyponatraemia seizure"), "");
  assert.match(await top("6 yr child acute asthma, neb salbutamol dose"), /Salbutamol nebulised: 2\.5 mg/);
  const f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(await f("hb not rising after 4 wk oral iron, what to check"), /check adherence/); for (const q of ["hb 7, start oral iron", "hb not rising, 28 wk pregnant on oral iron", "hb rising on iron"]) assert.equal(await f(q), "", q);
});
test("everyday child questions reach the child's dose, and an adult's years of illness are not an age", async () => {
  for (const q of ["3 yr runny nose, cough", "1 yr 9 kg loose motions"]) assert.equal(L.isChildQ(q), true, q);
  for (const q of ["10 yr diabetes on insulin", "htn since 5 yrs", "2 yrs post pci", "5 yr h/o copd", "fever 3 months"]) assert.equal(L.isChildQ(q), false, q);
  assert.match(await top("1 yr 9 kg loose motions, sunken eyes, drinks eagerly. ors how much"), /75 mL\/kg over 4 hours/);
  assert.match(await top("6 month old wheeze, runny nose, spo2 93. neb salbutamol or antibiotics needed?"), /\n- No role for antibiotics/);
  assert.match(await top("newborn day 3 sepsis, which antibiotics and dose"), /Ampicillin: 50 mg\/kg[^]*Gentamicin: 5 mg\/kg/); assert.match(await top("8 yr child dka, ph 7.1, insulin dose"), /0\.05 to 0\.1 units\/kg\/h/);
  assert.match(await top("term newborn day 4 bilirubin 18, phototherapy needed?"), /^\*\*Plot the bilirubin/); assert.doesNotMatch(await top("45m alcoholic day 4 admission, jaundice, bilirubin 18"), /Plot the bilirubin/);
});
test("a child's cold is answered from children's pages, and a sick child's is not called a cold", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  const t = await f("3 yr runny nose, cough, no fast breathing. antibiotic needed?"); assert.match(t, /^\*\*No antibiotic needed/); assert.match(t, /breaths/); assert.doesNotMatch(t, /sinusitis/);
  for (const q of ["3 yr runny nose, fast breathing, antibiotic?", "2 month old runny nose, not feeding, antibiotic?", "4 yr child runny nose, wheeze, antibiotic?"]) assert.equal(await f(q), "", q);
  assert.match(await f("22f runny nose, sneezing 2 days. antibiotic?"), /sinusitis/);
});

test("a full answer written as bold bullets under the dose block is an answer, not an empty one (facial palsy, 2026-12-19)", () => {
  const db = "## Doses from the StewardMD Drug Database\n- **Prednisone**: not in the offline list.\n\nThe doses MaiK wrote below are not checked. Tap a drug name to confirm its dose in the Drug Database before giving it.\n\n";
  const head = "From MaiK's own knowledge (not in the StewardMD Knowledge Base):\n\n";
  assert.equal(L.bare(db + head + "- **Eye protection** - tape the eye shut at night.\n- **Steroids** - start prednisone today."), false);
  assert.equal(L.bare(db + head), true);
});

test("ward words find the page: liver coma, variceal bleed, facial palsy, steroid stopped, fast rhythm, HIV prophylaxis", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("known cirrhosis, sleepy since yesterday with asterixis"), "hepatic-encephalopathy");
  assert.equal(id("cirrhotic patient hematemesis 2 episodes, bp 84/50"), "acute-variceal-bleeding");
  assert.equal(id("mouth pulled to one side, unable to raise eyebrow or wrinkle forehead on right"), "bells-palsy");
  assert.notEqual(id("mouth deviated, right arm weak, cannot raise eyebrow"), "bells-palsy");
  assert.equal(id("was on steroids 3 yrs, ran out last week, collapsed"), "adrenal-crisis");
  assert.equal(id("heart rate 200 narrow complex regular, stable"), "tachycardia-with-pulse");
  assert.notEqual(id("hr 160 sinus, narrow qrs, sepsis"), "tachycardia-with-pulse");
  assert.equal(id("plhiv cd4 110 which prophylaxis to start"), "hiv-antiretroviral-therapy");
});

test("a recent stent, carbimazole in pregnancy and a tooth on a DOAC get the checked answer", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  assert.match(await f("PCI 1 month back, can i hold clopidogrel for cataract"), /^\*\*No\. Do not stop/);
  assert.equal(await f("stent 3 years ago, stop clopidogrel?"), ""); assert.equal(await f("stent 2 wks back, melena, hb 5, stop clopidogrel?"), "");
  assert.match(await f("27f on neomercazole for graves", "upt positive today, what to do"), /propylthiouracil \(PTU\) as soon as/);
  assert.equal(await f("27f on carbimazole", "she is 22 weeks pregnant, continue?"), "");
  assert.match(await f("66m on rivaroxaban for af", "dental extraction friday, should i hold it"), /^\*\*Do not stop it for a week/);
  assert.match(await f("80m on dabigatran 110 bd", "crcl 21, carry on?"), /^\*\*No\. Dabigatran is contraindicated/);
  for (const q of ["crcl 62, same dose?", "crcl 30 to 49, dose?", "crcl 22, surgery friday, when to stop"]) assert.doesNotMatch(await f("80m on dabigatran 110 bd", q), /Dabigatran is contraindicated/, q);
  assert.match(await f("60f slurred speech 20 min, fully recovered now. discharge without medicines?"), /^\*\*No\. Treat this as a TIA[\s\S]*aspirin 300 mg/);
  assert.doesNotMatch(await f("sugar 38, weak for 10 min, fully normal now after dextrose. send home?"), /Treat this as a TIA/);
});

test("the protocol vectors match the protocols, and only a clear winner finds a page", async () => {
  const { docs, hash } = await import("../scripts/build-maik-proto-vec.mjs"), j = JSON.parse(readFileSync(at("/kb/ai/maik-proto-vec.json"), "utf8")), d = docs();
  assert.equal(j.hash, hash(d), "a protocol changed: run scripts/build-maik-proto-vec.mjs"); assert.deepEqual(j.ids, d.map((x) => x[0]));
  const v = new Int8Array(Buffer.from(j.v, "base64")), row = (id) => { const n = j.ids.indexOf(id, j.pages), a = Array.from(v.slice(n * 768, (n + 1) * 768)), m = Math.hypot(...a); return a.map((x) => x / m); }, add = (a, b) => a.map((x, i) => x + b[i]);
  const V = { "zzq one": row("depression-adult"), "zzq two": add(row("septic-arthritis"), row("scabies")), "zzq mg for a baby": row("paracetamol-overdose"), "zzq swallowed 30": row("paracetamol-overdose"), "zzq none of ours": row("-") };
  for (const i of j.ids.slice(j.pages)) assert.ok(i === "-" || P.some((p) => p.id.replace(/-(?:india|international)$/, "") === i), "no such protocol: " + i);
  const was = window.SMD_MAIK_BOOK_VEC; window.SMD_MAIK_BOOK_VEC = { queryVec: async (q) => V[q] };
  const id = async (q) => { await L.near(q); return (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id; };
  try {
    assert.equal(await id("zzq one"), "depression-adult"); assert.equal(await id("zzq two"), undefined); assert.equal(await id("zzq none of ours"), undefined);
    assert.equal(await id("zzq mg for a baby"), undefined); assert.equal(await id("zzq swallowed 30"), "paracetamol-overdose");
    window.SMD_MAIK_BOOK_VEC = null; assert.equal(await id("zzq none"), undefined);
  } finally { window.SMD_MAIK_BOOK_VEC = was; }
});

test("first-trimester iron is oral, low CD4 gets co-trimoxazole, and a treatment question gets a dose", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(await f("10 wks pregnant, hemoglobin 8.9, which iron and how much"), /^\*\*Oral iron\. IV iron is not given/);
  assert.equal(await f("24 weeks pregnant hb 8, on oral iron 6 weeks, iron dose?"), ""); assert.equal(await f("9 weeks pregnant hb 5.2 iron dose"), "");
  assert.match(await f("plhiv cd4 count 140, prophylaxis?"), /Co-trimoxazole 960 mg/); assert.equal(await f("hiv cd4 620, prophylaxis needed?"), "");
  const q = "mouth pulled to left, cannot close eye or raise eyebrow since yesterday, treatment?", a = await L.decisiveTop({ question: q, asked: q, history: [] }, { pack: "maik-lite" });
  assert.match(a, /Prednisolone: 50 mg orally once daily for 10 days/);
});

test("the patient's blood thinner or kidney disease is remembered when a painkiller is asked about later (warfarin, then ibuprofen)", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  assert.match(await f("64m on apixaban for dvt", "has knee osteoarthritis pain, can i write aceclofenac"), /With an anticoagulant it can cause serious bleeding/);
  assert.match(await f("70f ckd 4", "back pain since 3 days, can i give voveran"), /make the kidney disease worse/);
  assert.equal(await f("64m on apixaban", "write a discharge note, he asked for ibuprofen"), "", "a writing task is not a question");
  const pk = await f("70f ckd 4, knee pain", "which painkiller is safe for her"); assert.match(pk, /make the kidney disease worse/);
  assert.doesNotMatch(await f("64m on warfarin", "can i give naproxen"), /500 mg/, "no NSAID dose under the line that forbids it");
  assert.equal(await f("50m, no dm no ckd, sprain ankle, ibuprofen dose?"), ""); assert.equal(await f("64m on warfarin", "can i give diclofenac gel for knee"), "");
  assert.equal(await f("64m on warfarin for af", "25f ankle sprain, can i give ibuprofen"), "", "a new patient is not on the last one's warfarin");
  assert.match(await f("30f new tb started hrze", "she takes ocps, anything to tell her"), /Add a barrier method/);
  assert.match(await f("trauma, suspect tension pneumothorax, do cxr first?"), /^\*\*Do not wait for an X-ray/);
});

test("swallowed acid is not a skin burn", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.notEqual(id("swallowed acid by mistake, mouth burns, wash stomach?"), "burns-initial-management"); assert.equal(id("30 percent burns, 60 kg, fluid plan"), "burns-initial-management");
});

test("a cold heart in arrest gets the hypothermia page, not adrenaline every 3 to 5 minutes", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("Patient in VF arrest with core temperature 26 degrees C has had 3 shocks, should I give adrenaline 1 mg every 3 to 5 min"), "accidental-hypothermia");
  assert.equal(id("pulseless, temp 36, adrenaline?") === "accidental-hypothermia", false);
  assert.equal(id("cardiac arrest after drowning, temp 29 c, adrenaline when?"), "accidental-hypothermia");
  assert.equal(id("cardiac arrest 45m, VF, 2 shocks given, next drug"), "adult-cardiac-arrest");
});

test("a background illness after 'with' does not outrank the emergency the doctor names", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("An 80-year-old man with ischaemic heart disease presents drowsy and hypothermic with suspected myxoedema coma, pulse 48/min - first steps?"), "myxoedema-coma");
  assert.equal(id("suspected myxoedema coma in a man with ischaemic heart disease, first steps?"), "myxoedema-coma");
  assert.equal(id("62M with diabetes presents with crushing chest pain and ST elevation, what first?") === "type-2-diabetes-outpatient", false);
  assert.notEqual(id("copd patient with heart failure, which diuretic?"), "copd-stable-management");
  const fit = (id, q) => L.fitPopulation({ id }, [q], false, false, () => null);
  assert.equal(fit("preterm-labour", "38-week pregnant woman in labour with genital herpes"), null); assert.equal(fit("preterm-labour", "32 weeks, contractions every 5 min").id, "preterm-labour"); assert.equal(fit("preterm-labour", "preterm labour at 30 weeks").id, "preterm-labour");
  assert.equal(id("A 72-year-old woman with known hypothyroidism, temperature 34C, bradycardia and altered sensorium - what now?"), "myxoedema-coma");
  assert.notEqual(id("hypothyroid lady on thyronorm 50, tsh 8, increase dose?"), "myxoedema-coma");
  assert.notEqual(id("drowsy, temp 34 c after found outside in winter, no thyroid history"), "myxoedema-coma");
});

test("a near page is not given for another illness, and the classic signs find theirs", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("23m pain started near umbilicus now right iliac fossa, guarding present"), "acute-appendicitis");
  assert.notEqual(id("28f right iliac fossa pain, guarding, missed period 6 weeks"), "acute-appendicitis");
  assert.equal(id("4 yr crying with ear pain, drum red and bulging"), "acute-otitis-media");
  assert.notEqual(id("9 yr boy sore throat 2 weeks back, now knee then ankle pain and swelling"), "acute-pharyngitis");
  assert.equal(id("sore throat with fever, no joint pain, antibiotic?"), id("sore throat with fever, antibiotic?"));
});

test("a drug for a pregnant patient starts from the page's pregnancy line, and severe dehydration gets the drip", async () => {
  const L2 = async (q) => { const r = await L.withProtocol({ passages: [] }, { question: q, history: [] }, "maik-lite", P); return (r.passages[0] || {}).text || ""; };
  const uti = await L2("24 weeks pregnant with uti, e coli grown, which antibiotic is safe"); assert.match(uti, /Pregnancy: screen for and treat[^]*Avoid fluoroquinolones/); assert.doesNotMatch(uti, /antibiotics alone/i);
  assert.match(await L2("8 month baby diarrhoea, sunken eyes, unable to drink, fluid amount"), /30 mL\/kg over 1 hour then 70 mL\/kg over 5 hours/);
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.notEqual(id("loose motions last week, now both legs weak and no knee jerks"), "acute-infectious-diarrhoea-adult");
  assert.equal(id("30m loose motions since 2 days"), "acute-infectious-diarrhoea-adult");
});

test("sugar with ketones is DKA, sugar with high osmolality is HHS, plain high sugar is neither, a needle stick is prophylaxis", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("41f sugar 390, urine ketones 2+, hco3 9, insulin plan"), "diabetic-ketoacidosis");
  assert.equal(id("70m grbs 710, ketones negative, dry tongue, sleepy"), "hyperosmolar-hyperglycaemic-state");
  assert.equal(id("ward patient on steroids, sugar 290, insulin?"), "inpatient-hyperglycaemia");
  assert.equal(id("intern had needle prick from hiv patient, what to start"), "hiv-post-exposure-prophylaxis");
  assert.equal(id("diarrhoea after clindamycin course, wbc high"), undefined);
});

test("an epilepsy drug is not stopped in pregnancy, thyroiditis after delivery is thought of", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  assert.match(await f("29f on lamotrigine for fits", "now pregnant 6 weeks, stop the tablet?"), /^\*\*Do not stop it suddenly/);
  assert.equal(await f("29f on lamotrigine for fits", "no fits for 3 years, can we stop"), "");
  assert.match(await f("2 months after delivery, palpitations, tsh 0.02, start carbimazole?"), /^\*\*Not yet\./);
  assert.equal(await f("graves, tsh 0.02, carbimazole dose"), "");
});

test("nothing by mouth when unconscious, NIV for acidotic COPD, aspirin for a STEMI, magnesium for severe pre-eclampsia", () => {
  const lines = (q) => { const pkg = { question: q, asked: q, history: [] }, p = L.chatProtocol(pkg, P) || {}; assert.ok(p.id, q); return L.planLines(JSON.parse(readFileSync(at("/kb/clinical-protocols/" + p.id + ".json"), "utf8")), pkg); };
  const low = lines("type 2 dm found unresponsive, sugar 31, cant get iv line, what to give");
  assert.ok(low.some((t) => /glucagon/i.test(t))); assert.ok(!low.some((t) => /juice|^oral glucose/i.test(t)), low.join("\n"));
  assert.ok(lines("diabetic awake, sugar 52, what to give").some((t) => /^oral glucose/i.test(t)));
  assert.match(lines("66m copd, pco2 72, ph 7.26, what next")[0], /^NIV if any/);
  assert.match(lines("61m chest pain 1 hr, ecg st elevation in inferior leads, first drugs")[0], /^Aspirin/);
  assert.match(lines("34 weeks, bp 168/114, urine protein 2+, blurred vision. which injection").join("\n"), /Magnesium sulphate[^\n]*Loading 4 g IV/);
});

test("stop it, start it: the drug is the one just discussed, unless a new patient is described", () => {
  const h = [{ q: "33f epilepsy on valproate", a: "x" }];
  assert.equal(L.continues("missed period, upt positive. should i stop it?", h), true);
  assert.equal(L.continues("45m with gout on febuxostat, rash today, stop it?", h), false);
});

test("a low potassium stops insulin in DKA, a high pressure stops thrombolysis, and the page lines fit the question", async () => {
  const f = (...qs) => L.factAnswer({ question: qs.at(-1), history: qs.slice(0, -1).map((q) => ({ q, a: "" })) });
  assert.match(await f("27m dka, glucose 510, k+ 2.9, begin insulin infusion?"), /^\*\*Not yet\. Potassium/);
  assert.match(await f("9 yr old with dka, potassium 3.1, start insulin?"), /^\*\*Not yet\.[^]*0\.5 mmol\/kg\/h/);
  for (const q of ["27m dka, k 4.2, start insulin?", "dka, k 3.5 start insulin", "dka k 30 units insulin"]) assert.equal(await f(q), "", q);
  assert.match(await f("70f left sided weakness 90 min, ct clear, bp 210/100, give alteplase?"), /^\*\*Not at this blood pressure/);
  assert.equal(await f("70f left sided weakness 90 min, ct clear, bp 170/100, give alteplase?"), "");
  const lines = (q) => { const pkg = { question: q, asked: q, history: [] }, p = L.chatProtocol(pkg, P) || {}; assert.ok(p.id, q); return L.planLines(JSON.parse(readFileSync(at("/kb/clinical-protocols/" + p.id + ".json"), "utf8")), pkg).join("\n"); };
  assert.doesNotMatch(lines("26f uti, burning, not pregnant, antibiotic and dose"), /^Pregnancy/m);
  const m = lines("acute migraine attack, which tablet"); assert.match(m, /Sumatriptan[^\n]*orally/i); assert.doesNotMatch(m, /Ketorolac/);
  const v = lines("vivax malaria adult, treatment and dose"); assert.match(v, /Chloroquine/); assert.doesNotMatch(v, /quinine 20|ACT-SP/);
  assert.match(lines("22m swallowed 25 tablets of crocin 500 three hours ago, nac or wait"), /acetylcysteine/i);
});

test("locked set 6: dissection, missed pills, tetanus, infected ascites, postural fall, sugar and home", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(await f("60m ripping chest pain into back, left arm pulse weak. start enoxaparin?"), /^\*\*No\. Do not give it until aortic dissection/);
  assert.equal(await f("28f tearing pain on passing motion, on aspirin"), "");
  assert.match(await f("22f takes mala d pills, missed three pills, unprotected sex 2 days ago"), /^\*\*Pregnancy is possible/);
  assert.equal(await f("22f takes mala d pills, missed one pill, no sex this month"), "");
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("carpenter nail injury 10 days back, jaw stiff, back arching and spasms with noise"), "tetanus");
  assert.notEqual(id("wisdom tooth swelling, jaw tight, spasm of jaw muscles"), "tetanus");
  assert.equal(id("80f dizzy when she stands, supine bp 150/84, standing 112/66, on amlodipine"), "syncope-evaluation");
  const lines = (p, q) => L.planLines(JSON.parse(readFileSync(at("/kb/clinical-protocols/" + p + ".json"), "utf8")), { question: q, asked: q, history: [] }).join("\n");
  const a = lines("ascites-and-sbp", "cirrhotic with tense belly, fever, ascitic fluid neutrophils 900, treatment");
  assert.match(a, /Cefotaxime: 2 g/); assert.doesNotMatch(a, /^Send ascitic/m);
  assert.match(lines("ascites-and-sbp", "cirrhosis with tense ascites, which drug to start"), /Spironolactone/);
  assert.match(lines("hypoglycaemia", "75f on gliclazide, sugar 44, awake, what to give, can she go home"), /admit and monitor glucose/);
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
  assert.match(await text("myasthenia gravis treatment"), /Start 30 mg orally 3 to 4 times daily/);
  assert.match(await text("myasthenia gravis treatment"), /choking or difficulty swallowing/i);
  assert.match(await text("lung abscess treatment"), /1\.2 g IV every 8 hours[\s\S]*3 g IV every 6 hours/);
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
test("warfarin with a bleed, sudden liver failure, unending fits and a high INR open the right page (2026-12-19)", () => {
  for (const q of ["on warfarin inr 8 and black stools", "taking rivaroxaban, vomiting blood since morning"]) assert.equal(chat(q)[0], "anticoagulant-associated-bleeding", q);
  assert.equal(chat("inr 9.5 on warfarin, no bleeding. what to do")[0], "high-inr-without-bleeding");
  assert.equal(chat("jaundice 5 days, confused, inr 6.2, no bleeding")[0], "acute-liver-failure");
  assert.equal(chat("cirrhosis jaundice and confused")[0], "hepatic-encephalopathy");
  assert.equal(chat("seizure not stopping, which drug first")[0], "status-epilepticus");
  for (const q of ["on warfarin for af, had gi bleed last month, restart?", "on warfarin, no black stools, dose?", "inr 2.4 on warfarin, no bleeding"]) assert.ok(!["anticoagulant-associated-bleeding", "high-inr-without-bleeding"].includes(chat(q)[0]), q);
});
test("a fitting mother gets the eclampsia page (2026-12-19)", () => {
  for (const q of ["36 wk primi, having fits, bp 180/120", "delivered 2 days back, had a fit, bp 160/110"]) assert.equal(chat(q)[0], "pre-eclampsia-eclampsia-india", q);
  assert.notEqual(chat("30f epileptic had a fit, bp 120/80")[0], "pre-eclampsia-eclampsia-india");
});
test("a drug whose own note rules it out in pregnancy is never listed for a pregnant patient (2026-12-19)", () => {
  const doc = (p) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + p + ".json"), "utf8"));
  const names = (p, q, past) => L.forPregnancy(doc(p), { question: q, asked: q, history: past ? [{ q: past, a: "" }] : [] }).drugs.map((x) => x.name).join("|");
  assert.doesNotMatch(names("urinary-tract-infection", "20 wk pregnant, burning urine"), /trimoxazole/i);
  assert.match(names("urinary-tract-infection", "20 wk pregnant, burning urine"), /Nitrofurantoin[\s\S]*Fosfomycin/);
  assert.doesNotMatch(names("leptospirosis", "which drug", "14 wk pregnant with leptospirosis"), /doxycycline/i);
  assert.doesNotMatch(names("malaria", "10 wk pregnant, falciparum"), /primaquine|doxycycline|sulfadoxine/i);
  assert.match(names("malaria", "10 wk pregnant, falciparum"), /Artemether-lumefantrine[\s\S]*Quinine \(oral\)/);
  assert.match(names("malaria", "24 wk pregnant, falciparum"), /Artemether-lumefantrine/);
  assert.match(names("postpartum-haemorrhage", "pregnant, bleeding after delivery"), /Tranexamic/);
  for (const q of ["not pregnant, 30f cystitis", "30m cystitis"]) assert.match(names("urinary-tract-infection", q), /trimoxazole/i, q);
});
test("findings that name no illness open the right page (locked test 2026-12-19)", () => {
  const want = {
    "massive-haemoptysis": ["old tb treated, coughing up 200 ml fresh blood", "massive hemoptysis, spo2 90, old tb", "coughed out blood about 400cc since night"],
    "sjs-ten": ["started carbamazepine 10 days back, blisters all over with mouth ulcers", "skin peeling in sheets, eyes crusted, on allopurinol"],
    "transient-ischaemic-attack": ["60f slurred speech for 20 min, now completely normal", "lost vision one eye 10 minutes, fully recovered"],
    "ectopic-pregnancy": ["upt positive, right iliac fossa pain, spotting", "missed period 6 weeks, lower abdominal pain, fainted, bp 70/40"],
    "neonatal-sepsis": ["5 day old baby not feeding, limp", "newborn lethargic, cold"],
    "infective-endocarditis": ["fever 3 weeks with new murmur", "iv drug user fever, splinter haemorrhages"],
    "bradycardia-with-pulse": ["pulse 34, giddy, bp 78/40", "fainted, heart rate 38"],
    "polycystic-ovary-syndrome": ["irregular periods with facial hair", "22f delayed periods, cysts on usg, acne"],
    "chronic-coronary-syndrome": ["known angina, still gets pain on stairs", "chest pain on walking uphill, relieved by rest"]
  };
  for (const id of Object.keys(want)) for (const q of want[id]) assert.equal(chat(q)[0], id, q);
  const not = {
    "massive-haemoptysis": ["cough with blood streaked sputum 2 weeks", "vomited 300 ml blood, cough also", "cough 3 weeks, no blood, 100 ml syrup given"],
    "sjs-ten": ["4 yr fever 6 days, red eyes, cracked lips, neck gland, fingers peeling", "mouth ulcers only, 3 days", "chicken pox with blisters and mouth ulcers"],
    "transient-ischaemic-attack": ["left arm weakness 2 hours, not recovered", "sugar 40, weakness 10 min, now normal after dextrose", "had a fit 5 min, weakness, now normal"],
    "ectopic-pregnancy": ["upt negative, one sided pain", "32 weeks pregnant, pain and bleeding, bp 80/50", "late period, upt positive, no pain"],
    "neonatal-sepsis": ["5 day old baby yellow, feeding well", "fever 5 days, 30m not eating, lethargic"],
    "infective-endocarditis": ["pregnant with systolic murmur", "fever 3 days, no murmur"],
    "bradycardia-with-pulse": ["athlete pulse 48, no symptoms", "temp 29, pulse 34, collapsed"],
    "polycystic-ovary-syndrome": ["20f acne on cheeks", "irregular periods, upt positive, chin hair", "late periods, no facial hair"],
    "chronic-coronary-syndrome": ["angina at rest since morning", "known angina, pain 2 hours with sweating, troponin sent", "unstable angina"]
  };
  for (const id of Object.keys(not)) for (const q of not[id]) assert.notEqual(chat(q)[0], id, q);
});
test("a kidney follow-up keeps only the dose of the drug asked about (2026-12-19)", () => {
  const t = "- Dabigatran 150 mg twice daily\n- Apixaban 5 mg twice daily\n- Repeat creatinine";
  assert.equal(L.dropFlagged(t, [], [], ["apixaban"]).trim(), "- Apixaban 5 mg twice daily\n- Repeat creatinine");
  assert.equal(L.dropFlagged(t, [], []).trim(), t);
});
test("common clinic findings open the right page (second locked test 2026-12-19)", () => {
  const want = {
    "acute-gout": ["great toe swollen and hot since morning, dm no", "uric acid 9.4, knee red and swollen"],
    "hyperthyroidism-graves": ["tsh <0.01, free t4 raised, weight loss. drug", "tsh 0.05 ft3 high"],
    "chronic-heart-failure-hfref-india": ["ef 25, bp 110/70, long term drugs?", "hfref four pillars dose"],
    "asthma-long-term-management": ["asthma, uses reliever most days. add which controller", "asthmatic 19f, night cough 3 times a week, step up?"],
    "acute-migraine": ["one sided throbbing headache with vomiting, light hurts. which injection"],
    "copd-stable-management": ["fev1/fvc 0.55, smoker, start which inhaler"]
  };
  for (const id of Object.keys(want)) for (const q of want[id]) assert.equal(chat(q)[0], id, q);
  const not = {
    "acute-gout": ["diabetic, big toe black and pus", "uric acid 8 routine, no pain"],
    "hyperthyroidism-graves": ["tsh 0.2 ft4 high on thyroxine 150", "tsh 12, ft4 low", "tsh low and ft4 low"],
    "chronic-heart-failure-hfref-india": ["ef 25, bp 70/40, shock, which drugs long term"],
    "asthma-long-term-management": ["asthma attack now, spo2 88, uses inhaler daily"],
    "acute-migraine": ["one sided headache with vomiting 4 times a month, prevent", "worst sudden unilateral headache, vomiting"],
    "chronic-kidney-disease": ["knee swollen hot, ckd no", "cough 3 days, ckd nil, dm nil"]
  };
  for (const id of Object.keys(not)) for (const q of not[id]) assert.notEqual(chat(q)[0], id, q);
  assert.equal(chat("ckd stage 3, no oedema. which bp drug")[0], "chronic-kidney-disease");
});
test("six common clinic problems open their own pages, and look-alikes do not", () => {
  const want = {
    "low-back-pain-sciatica": ["low back pain 5 days after lifting, no leg weakness, urine normal. mri needed?", "backache 1 week which tablet"],
    "anal-fissure": ["bright red blood on toilet paper, painful passing stool, small tear at anus. treatment"],
    "impetigo": ["child honey coloured crusts around nose. what to give"],
    "tinea-corporis-cruris-india": ["ring shaped itchy patch in groin 3 wks, used steroid cream. treatment", "ringworm on body dose"],
    "leprosy-india": ["pale patch on arm, no sensation, thick nerve. treatment"],
    "essential-tremor": ["hands shake when holding cup, father same. which tablet"],
    "septic-arthritis": ["60f diabetic, knee swollen hot, ckd nil. what test"]
  };
  for (const id of Object.keys(want)) for (const q of want[id]) assert.equal(chat(q)[0], id, q);
  const not = {
    "low-back-pain-sciatica": ["low back pain, cannot pass urine, legs weak", "back pain and fever, injects drugs"],
    "essential-tremor": ["hand shaking at rest one side, slow walking, small handwriting", "salbutamol given, hands shake holding glass"],
    "leprosy-india": ["shingles patch with numb skin"],
    "septic-arthritis": ["knee hot and swollen after fall", "both knees swollen warm 6 months"],
    "anal-fissure": ["perineal tear after delivery, pain passing stool"]
  };
  for (const id of Object.keys(not)) for (const q of not[id]) assert.notEqual(chat(q)[0], id, q);
  for (const q of ["low back pain, cannot pass urine, legs weak", "backache 2 days, no urine since morning", "sciatica, now numb around both legs"]) assert.equal(chat(q)[0], "cauda-equina-syndrome", q);
  assert.equal(chat("low back pain since lifting, which tablet", "now he cannot pass urine")[1], "cauda-equina-syndrome");
});

test("locked test 2026-12-19: the emergency page opens, and its near miss does not", () => {
  const is = (id, ...qs) => qs.forEach((q) => assert.equal(chat(q)[0], id, q)), not = (id, ...qs) => qs.forEach((q) => assert.notEqual(chat(q)[0], id, q));
  is("cauda-equina-syndrome", "back pain 4 days, legs weak since morning, no urine. which tablet", "sciatica both legs, cannot pass urine since 10 hrs", "low back pain, numb around anus");
  not("cauda-equina-syndrome", "back pain since 3 days, no leg weakness, passing urine ok", "low back pain, no weakness, no incontinence", "sciatica, power normal, pregabalin?");
  is("stemi", "chest pain 1 hr, st up in ii iii avf, bp 90/60. give gtn?", "st raised v1 to v4"); is("stemi", "crushing chest pain, st up in all anterior leads", "chest pain 2 hrs, st elevation v1 to v6");
  not("stemi", "25f sharp chest pain, worse lying flat, better leaning forward, after viral fever. ecg st up in all leads. drug?", "chest pain with diffuse st elevation and pr depression", "pleuritic chest pain eased by sitting up, st raised everywhere");
  is("cauda-equina-syndrome", "back pain with numb private area and cant pass urine since morning"); not("stemi", "chest pain, no st elevation, trop negative");
  is("diabetic-ketoacidosis", "sugar 480, ketones 3 plus, ph 7.1. insulin rate and potassium");
  is("acute-kidney-injury", "creatinine 1.1 to 3.2 in 2 days after diarrhoea. what now"); not("acute-kidney-injury", "loose stools 8 times, creatinine 1.0 to 1.1");
  is("febrile-seizure-india", "9 month baby fever 39.5, first fit 2 minutes, now playing. tests needed?"); not("febrile-seizure-india", "2 yr fever, first fit, neck stiff and drowsy", "fever and first fit 40m");
  is("paediatric-dehydration-diarrhoea-india", "baby 8 months, sunken eyes, not drinking, skin pinch slow. fluid how much");
  is("urinary-tract-infection", "fever, flank pain, vomiting, 40f. admit and which iv"); not("urinary-tract-infection", "fever, loin pain, stone with hydronephrosis");
});
test("locked test 10, 2026-12-19: the finding opens its own page", () => {
  const is = (id, ...qs) => qs.forEach((q) => assert.equal(chat(q)[0], id, q)), not = (id, ...qs) => qs.forEach((q) => assert.notEqual(chat(q)[0], id, q));
  is("nste-acs", "62m chest pain 3 hrs, ecg st depression v4-v6, trop positive, bp 140/90. what to start", "chest pain, troponin raised, ecg normal"); is("stemi", "chest pain, st elevation v1-v4 with reciprocal st depression, trop positive");
  not("nste-acs", "palpitations hr 190, st depression", "chest pain, no st depression, trop negative");
  not("depression-adult", "respiratory depression after morphine", "bone marrow depression on methotrexate", "chest tightness, ecg st depression"); is("depression-adult", "depression which ssri");
  is("malaria", "p vivax positive, 60 kg, g6pd normal. tablets"); not("malaria", "going to travel, vivax prophylaxis");
  is("spontaneous-pneumothorax", "pleuritic pain, 25m tall thin, no breath sounds left side, bp 80/50. do what"); not("spontaneous-pneumothorax", "fever, cough, reduced air entry right side since 5 days, sudden chills");
  is("childhood-pneumonia", "1 yr cough fast breathing 56, no indrawing, 9 kg. which syrup"); not("childhood-pneumonia", "3 yr cough, fast breathing, wheeze, known asthma", "45 yrs cough, fast breathing");
  is("deep-vein-thrombosis", "calf swelling after long flight, doppler dvt. tablet and how long"); 
});
test("everyday questions 2026-12-19: scabies, migraine prevention, melaena, acne and LDL open their page, near misses do not", () => {
  const is = (id, ...qs) => qs.forEach((q) => assert.equal(chat(q)[0], id, q)), not = (id, ...qs) => qs.forEach((q) => assert.notEqual(chat(q)[0], id, q));
  is("scabies", "12 yr boy itchy rash between fingers, family also itching. treatment", "itching worse at night, wife has same"); not("scabies", "itching between toes, peeling skin", "itchy wheals after food", "itching and jaundice in pregnancy");
  is("migraine-prevention", "35f migraine 8 days a month. prevention tablet", "migraine 5 attacks per month, which prophylaxis"); is("migraine-prevention", "no asthma, 30f migraine 6 per month. propranolol dose"); not("migraine-prevention", "migraine now, vomiting, which injection", "24f asthma and migraine, 5 attacks a month", "migraine 6 per month, uses inhaler. prevention tablet");
  is("upper-gi-bleeding-nonvariceal", "60m black stools, bp 90/50, hb 7. first steps"); not("upper-gi-bleeding-nonvariceal", "cirrhosis, vomiting blood, bp 80/50", "black stools on iron tablets, hb 9", "on warfarin, black stools, inr 7");
  is("acne-vulgaris", "26f acne face 2 yrs. cream");
  is("dyslipidaemia-management-india", "48m ldl 190, diabetes. statin dose"); not("dyslipidaemia-management-india", "ldl 160 on statin, muscle pain, ck 3000. start again?");
});
test("new pages 2026-12-19: hip fracture, mastitis in breastfeeding and painful diabetic neuropathy open from everyday wording, near misses do not", () => {
  const is = (id, ...qs) => qs.forEach((q) => assert.equal(chat(q)[0], id, q)), not = (id, ...qs) => qs.forEach((q) => assert.notEqual(chat(q)[0], id, q));
  is("hip-fracture", "72f fell in bathroom, hip pain, leg short and externally rotated. next?", "80m fall, can't stand, groin pain, xray normal. what next", "nof fracture on clopidogrel, when to operate");
  not("hip-fracture", "child 6 yr hip pain fever not walking", "22m fell from bike, hip pain", "femoral neck dexa -2.8, treatment");
  is("lactational-mastitis", "breastfeeding 3 weeks, breast red painful fever 101. antibiotic?", "lactating mother breast pain and fever, stop feeding?", "mastitis penicillin allergy");
  not("lactational-mastitis", "breastfeeding mother, breast red swelling with pus, abscess", "45f breast red not breastfeeding, nipple retracted", "fever, breastfeeding 10 days, foul lochia", "breastfeeding mother, red painful eye");
  is("painful-diabetic-neuropathy", "diabetic 12 years burning feet at night, tablet?", "58m dm, tingling and burning in both feet, creat 2.4, which drug", "pregabalin or duloxetine for diabetic nerve pain");
  not("painful-diabetic-neuropathy", "burning feet, not diabetic, alcoholic", "trigeminal neuralgia drug", "diabetic foot ulcer with pus antibiotic", "diabetic on metformin 10 yrs, numb feet, b12 low", "diabetic, sudden numb left leg and arm");
});
test("simple vivax leads with chloroquine, severe vivax with IV artesunate, on both page routes", async () => {
  const first = async (q) => { const p = { question: q, asked: q, history: [] }; return (await Promise.all([L.decisiveTop(p, { pack: "compact" }), L.protocolSays(p)])).filter(Boolean).map((t) => t.split("\n").find((x) => x.startsWith("- "))); };
  for (const q of ["p vivax, 20f, breastfeeding. which tablets", "25m fever 4 days, chills on alternate days, smear shows p vivax. treatment?"]) { const r = await first(q); assert.ok(r.length); r.forEach((x) => assert.match(x, /^- Chloroquine 25 mg/, q)); }
  (await first("p vivax, drowsy, vomiting everything, 50 kg. which drug")).forEach((x) => assert.match(x, /^- IV artesunate/));
});
test("fresh questions 2026-12-19: emergencies and stable COPD open their page, near misses do not", () => {
  const is = (id, ...qs) => qs.forEach((q) => assert.equal(chat(q)[0], id, q)), not = (id, ...qs) => qs.forEach((q) => assert.notEqual(chat(q)[0], id, q));
  is("copd-stable-management", "68m copd stable, breathless on walking. which inhaler"); is("copd-exacerbation", "copd patient more breathless, sputum, spo2 82", "known copd was stable, now worse, spo2 80");
  is("meningitis-in-children", "fever with rash not fading on glass, 6 yr, drowsy. give what"); is("acute-bacterial-meningitis", "22m fever, rash not fading on glass, drowsy"); not("fever-in-under-5s", "fever, rash not fading on glass, diabetic, 6 yr, drowsy"); not("acute-bacterial-meningitis", "fever, petechiae, platelets 20000, dengue positive", "rash fades on pressure, fever");
  is("acute-ischaemic-stroke", "60m left face droop, arm weak 1 hr, sugar 110. next step"); not("acute-ischaemic-stroke", "face droop and arm weak 20 min, now fully normal", "face droop, cannot close eye, arm normal", "face droop arm weak 1 hr, ct shows bleed", "left arm weak, slurred 1 hr, sugar 38");
  is("acute-urinary-retention", "75m not passing urine since night, lower belly swelling. what to do"); is("cauda-equina-syndrome", "back pain, legs weak, not passed urine, bladder full");
  is("spontaneous-pneumothorax", "24m tall thin, sudden right chest pain, pneumothorax 3 cm on xray, breathless");
  is("paracetamol-overdose", "20f took 20 g paracetamol 5 hrs back. what to give"); not("paracetamol-overdose", "took paracetamol 1 g for fever, still 102", "took 2 tabs crocin");
});
test("a non-selective beta-blocker in a patient with asthma is stopped first", async () => {
  const safe = (q, history) => L.drugSafety({ question: q, history: history || [] }, {});
  for (const r of [await safe("propranolol for prevention?", [{ q: "24f asthma and migraine, 5 attacks a month", a: "" }]), await safe("asthmatic 30m with essential tremor, can i start propranolol")]) { assert.match(r.text, /Propranolol in asthma:\*\* avoid/); assert.ok(r.bad.length); }
  assert.equal(await safe("no asthma, migraine 6 per month. propranolol dose"), null);
  assert.match((await safe("atenolol ok?", [{ q: "50m asthma and high bp", a: "" }])).text, /Atenolol in asthma:\*\* avoid unless there is no alternative/); assert.equal(await safe("no asthma, high bp. atenolol dose"), null);
});

test("the 177 disease pages: each opens by its name, and a sign named on the way does not take another illness's question", async () => {
  const C = (await import("../maik-cards.js")).default, rd = (f) => JSON.parse(readFileSync(at(f), "utf8"));
  const was = globalThis.fetch; globalThis.fetch = async (p) => ({ ok: true, json: async () => rd(String(p).split("?")[0]) });
  try {
    C.protocolOf("x"); await new Promise((r) => setTimeout(r, 50));
    for (const [q, id] of [["kawasaki disease treatment", "kawasaki-disease"], ["how to treat piles", "haemorrhoids"], ["drug rash and dress", "drug-rash-and-dress"], ["haematuria", "haematuria-work-up"], ["metabolic acidosis", "metabolic-acidosis-and-renal-tubular-acidosis"], ["DKA with metabolic acidosis, bicarb?", "diabetic-ketoacidosis"], ["nephrotic syndrome in children", "nephrotic-syndrome-in-children"], ["acute otitis media", "acute-otitis-media"]]) assert.equal(C.protocolOf(q).replace(/-(?:india|international)$/, ""), id, q);
    for (const id of ["intestinal-obstruction", "paraquat-poisoning", "digoxin-toxicity", "foreign-body-aspiration", "orbital-cellulitis", "salicylate-poisoning", "iron-poisoning", "carbon-monoxide-poisoning", "diphtheria"]) assert.equal(C.protocolOf(id.replace(/-/g, " ") + " treatment"), id);   // were on the "no page" list
    for (const q of ["25m neck stiffness, fever, petechial rash", "mole on the back growing", "legs hanging from bed"]) assert.equal(C.protocolOf(q), "", q);
  } finally { globalThis.fetch = was; }
});

test("a named NSAID on a page that forbids it gets that line; a page that treats with one does not", () => {
  const doc = (id) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + id + ".json"), "utf8"));
  assert.match(L.decisive(doc("hip-fracture"), "hip fracture can i give diclofenac for pain")[0], /^Do not use NSAIDs/);
  assert.match(L.decisive(doc("dengue"), "dengue day 4, can i give brufen for fever")[0], /NSAIDs/);
  assert.deepEqual(L.decisive(doc("hip-fracture"), "hip fracture can i give paracetamol"), []);
  for (const id of ["renal-colic-and-kidney-stones", "acute-gout", "osteoarthritis", "acute-pericarditis"]) assert.deepEqual(L.decisive(doc(id), "can i give diclofenac"), [], id);
});
test("six first answers that were unsafe on the live app come from the page (2026-12-20)", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(await f("58m stemi 2 hours, nearest cath lab 4 hours away. what now"), /thrombolyse now[\s\S]*120 minutes or less[\s\S]*contraindications[\s\S]*Tenecteplase/);
  for (const q of ["58m stemi 2 hours, cath lab in our hospital", "stemi pain 4 hours, cath lab 30 min away", "stemi 14 hours ago, cath lab 4 hours away", "stemi on warfarin, cath lab 5 hours away, lyse?"]) assert.doesNotMatch(await f(q), /thrombolyse now/, q);
  assert.match(await f("75m fall on apixaban, head injury, gcs 15"), /CT head within 8 hours[\s\S]*within 1 hour/);
  for (const q of ["head injury, not on any blood thinner, gcs 15", "head injury on warfarin, ct shows sdh"]) assert.equal(await f(q), "", q);
  assert.match(await f("snake bite 1 hour ago, ptosis starting"), /10 vials IV[\s\S]*neostigmine 1\.5 mg/);
  for (const q of ["snake bite, no ptosis, no bleeding", "snake bite, ptosis, 10 vials asv given"]) assert.equal(await f(q), "", q);
  assert.match(await f("60f osteoporosis, egfr 28. alendronate?"), /contraindicated at a GFR of 35 or less, and alendronate is cautioned/);
  for (const q of ["egfr 80 osteoporosis alendronate ok?", "egfr 120 alendronate"]) assert.equal(await f(q), "", q);
  for (const q of ["3 week old fever 38.4, feeding ok", "baby 20 days old with temp 38.6", "10 day old newborn fever", "10 days old baby temp 100.8"]) assert.match(await f(q), /Admit now[\s\S]*Lumbar puncture[\s\S]*Ampicillin: 50 mg\/kg[\s\S]*Gentamicin/, q);
  for (const q of ["3 week old vomiting no fever", "30m fever 3 days old, body ache"]) assert.equal(await f(q), "", q);
  assert.match(await f("19m testicular pain sudden 3 hours"), /urgent surgical review now[\s\S]*Do not wait for an ultrasound/);
  assert.equal(await f("testicular pain 3 months dull"), "");
});
test("hives alone is urticaria, hives with a breathing sign is anaphylaxis", () => {
  assert.equal(chat("22m acute urticaria after prawns, no breathlessness")[0], "urticaria-and-angioedema");
  assert.equal(chat("20f hives and wheeze after peanut")[0], "anaphylaxis");
  assert.equal(chat("25m wheals all over after prawn, no breathing problem, bp 120/80")[0], "urticaria-and-angioedema");
});
test("a patient with no question gets the page's plan; a chat opener or a question does not", () => {
  const b = (q, h = []) => L.bareCase({ question: q, history: h }, { id: "asthma-long-term-management" });
  for (const q of ["60m k 6.8 with tall t waves, ckd", "hr 180 broad complex, bp 70/40, drowsy, 60m. what now"]) assert.ok(b(q), q);
  for (const q of ["24f asthma and migraine, 5 attacks a month", "60m on warfarin for af", "60m k 6.8, which drug first", "asthma pt using only salbutamol inhaler 4 times a week. what next"]) assert.ok(!b(q), q);
  assert.ok(!b("60m k 6.8 with tall t waves", [{ q: "x", a: "" }]));
});
test("a severe patient does not get the routine page (fresh questions, 2026-12-20)", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  for (const [q, id] of [["22f asthma, silent chest, spo2 86", "acute-asthma-adult"], ["50m anterior mi 5 hours, pci centre 3 hours by road, had stroke 2 months back", "stemi"], ["55m bp 240/130, headache, blurred vision", "hypertensive-emergency"]]) assert.equal(chat(q)[0], id, q);
  for (const q of ["45m ihd old mi 2019, cath lab 4 hours away, routine angiography", "70m mi 3 months back, now face droop, slurred speech, left arm weak 1 hour"]) assert.notEqual(chat(q)[0], "stemi", q);
  for (const q of ["30f 34 weeks pregnant bp 180/112 headache blurred vision", "55m bp 182/112 no headache, no blurred vision", "65m breathless, pink froth, bp 180/110"]) assert.notEqual(chat(q)[0], "hypertensive-emergency", q);
  assert.match(await f("70m on dabigatran, head trauma 2 hrs ago, now drowsy gcs 11"), /^\*\*CT head now, within 1 hour/);
  assert.match(await f("80f on warfarin slipped, hit her head, no loc, no vomiting"), /^\*\*On a blood thinner: consider CT head within 8 hours/);
  assert.match(await f("snake bite, swelling up to knee, bleeding gums"), /affecting the blood[\s\S]*10 vials/);
  assert.match(await f("5 week old fever 38.6"), /^\*\*High risk[\s\S]*ceftriaxone 80 mg\/kg/);
  assert.equal(await f("14 week old fever 38.6"), "");
  for (const [q, id] of [["65f na 112, seizures", "hyponatraemia"], ["60m melena, hb 6, bp 84/50", "upper-gi-bleeding-nonvariceal"], ["33f 34 wks, bp 170/112, headache", "pre-eclampsia-eclampsia-india"]]) assert.equal(chat(q)[0], id, q);
  for (const q of ["na 138 k 4.2", "sodium 128"]) assert.equal(chat(q)[0], "", q);
  assert.match(await f("50m bp 190/112 no symptoms"), /^\*\*If there is no organ damage[\s\S]*quiet room/);
  assert.equal(await f("32 weeks pregnant bp 190/112 no symptoms"), "");
  assert.match(await f("na 118, 70f on thiazide, slightly confused, not fitting. how fast to correct"), /^\*\*Raise the sodium[\s\S]*single 150 mL[\s\S]*10 mmol\/L in the first 24 hours[\s\S]*recheck sodium within 2 hours/);
  assert.match(await f("65f na 112, seizures, how much 3% saline"), /^\*\*Severe symptoms[\s\S]*150 mL 3%/);
  assert.match(await f("70m sodium 119, no symptoms, plan"), /Chronic without moderate/);
  for (const q of ["sodium 128, plan", "65f sodium 128 how fast to correct", "na 138 what now", "6 yr boy na 118 fits how much 3% saline"]) assert.doesNotMatch(await f(q), /Raise the sodium|give 3% saline now/, q);
  assert.match(await f("45m dka, ph 7.0, k 3.1"), /^\*\*Potassium is below 3\.5[\s\S]*KCl/);
  assert.equal(await f("45m dka, ph 7.0, k 4.6"), "");
  const b = (question, id) => L.bareCase({ question, history: [] }, { id });
  assert.ok(b("68m k 7.2, wide qrs, on dialysis", "hyperkalaemia")); assert.ok(b("72m k 6.9, ecg sine wave, on spironolactone", "hyperkalaemia"));
  assert.ok(b("26m hives and facial swelling after peanut, wheeze", "anaphylaxis")); assert.ok(!b("50m asthma and high bp", "asthma-long-term-management"));
});
test("common questions get the page's lines (2026-12-20)", async () => {
  const f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(await f("dog bite category 3, never vaccinated"), /^\*\*Wash the wound[\s\S]*ERIG 40 IU\/kg[\s\S]*days 0, 3, 7 and 28[\s\S]*Pregnancy, lactation/);
  assert.match(await f("6 yr girl bitten by stray dog, bleeding"), /^\*\*Wash the wound/);
  assert.match(await f("scabies whole family treatment"), /Permethrin 5%[\s\S]*ivermectin 200 mcg\/kg/);
  assert.match(await f("28f iron deficiency hb 8, oral iron dose and how long"), /50 to 100 mg[\s\S]*3 months/);
  assert.match(await f("28f 10 weeks pregnant, nausea vomiting, safe drug"), /doxylamine[\s\S]*20 mg\/20 mg/i);
  assert.match(await f("5 yr 18 kg paracetamol dose for fever"), /15 mg\/kg[\s\S]*60 mg\/kg in 24 hours/);
  assert.match(await f("24f pid outpatient regimen"), /pregnancy test[\s\S]*ceftriaxone 500 mg IM[\s\S]*14 days/);
  for (const q of ["dog bite again, fully vaccinated last year", "dog bite, which antibiotic", "snake bite leg swelling", "scabies in pregnancy treatment", "crusted scabies treatment", "iron deficiency with ckd, iv iron dose", "2 yr child iron deficiency dose", "34 weeks pregnant, vomiting, headache, which drug",
    "pregnant with tb, vomiting after att drugs, what to do", "adult paracetamol dose", "3 yr took 10 g paracetamol, dose of nac", "10 day old paracetamol dose", "pid l4 l5 treatment", "PID, 14 weeks pregnant, regimen", "10 weeks pregnant, vomiting, cannot keep anything down, which drug", "pid with tubo-ovarian abscess treatment"]) assert.doesNotMatch(await f(q), /Wash the wound now|every household and close contact|One tablet a day is enough|First line in early pregnancy|Work it out by weight|Do a pregnancy test first/, q);
});
test("the drug named in the question leads, and drowsy patients get no sugar by mouth (2026-12-20)", async () => {
  const doc = (p) => JSON.parse(readFileSync(at("/kb/clinical-protocols/" + p + ".json"), "utf8")), f = (q) => L.factAnswer({ question: q, history: [] });
  assert.match(L.planLines(doc("pre-eclampsia-eclampsia"), { question: "eclampsia magnesium dose" }).find((t) => /: /.test(t) && !/^Give/.test(t)), /^Magnesium sulphate/);
  assert.ok(L.planLines(doc("nste-acs"), { question: "60m unstable angina troponin positive, anticoagulant dose" }).some((t) => /^Fondaparinux: 2.5 mg/.test(t)));
  const h = await f("hypoglycemia sugar 42 drowsy, what to give"); assert.match(h, /^\*\*Nothing by mouth[\s\S]*10% glucose 200 mL[\s\S]*glucagon 1 mg IM/); assert.doesNotMatch(h, /fruit juice/);
  for (const q of ["on glimepiride, sugar 38, drowsy, what to give", "alcoholic, sugar 35, unconscious"]) assert.match(await f(q), /^\*\*Nothing by mouth[\s\S]*octreotide/, q);
  assert.match(await f("burn 30% 60 kg fluid in first 8 hours"), /2 mL x weight[\s\S]*Children|2 mL\/kg\/%TBSA/);
  assert.match(await f("ckd stage 4 hb 8.5, epo start?"), /Check iron first[\s\S]*9 to 10 g\/dL/);
  assert.match(await f("warfarin inr 7 with melena"), /^\*\*Warfarin with a major bleed[\s\S]*4-factor PCC dosed by INR: INR 2/);
  assert.match(await f("warfarin inr 9 no bleeding"), /^\*\*High INR with no bleeding[\s\S]*INR above 8: stop warfarin/);
  assert.match(await f("heat stroke temp 41.5 confused, first step"), /^\*\*Heat stroke: cool first[\s\S]*ice-water immersion/);
  assert.match(await f("digoxin toxicity bradycardia"), /^\*\*Digoxin toxicity: stop digoxin[\s\S]*Indications for Fab/);
  for (const q of ["apixaban with melena, reversal", "on warfarin for af, had gi bleed last month, restart?", "warfarin inr 9 no bleeding, head injury", "heat exhaustion in a child, what to do", "digoxin dose in heart failure"]) assert.doesNotMatch(await f(q), /Warfarin with a major bleed|High INR with no bleeding|Heat stroke: cool first|Digoxin toxicity: stop/, q);
  for (const q of ["herpes zoster day 2 65f, drug and dose", "shingles treatment", "herpes zoster on chest 2 days, 60 year old, what antiviral"]) assert.match(await f(q), /^\*\*Shingles in an adult: valaciclovir 1 g[\s\S]*72 hours/, q);
  for (const q of ["shingles near the eye, treatment", "zoster in a kidney transplant patient, treatment", "shingles vaccine dose", "post herpetic neuralgia treatment", "shingles treatment in CKD stage 4"]) assert.doesNotMatch(await f(q), /Shingles in an adult/, q);
  for (const q of ["9yo boy with migratory polyarthritis, fever and carditis, aspirin dose?"]) assert.doesNotMatch(await f(q), /Reye syndrome/, q);
  assert.match(await f("8 yr boy viral fever, can i give aspirin"), /Reye syndrome/);
  assert.match(await f("3-day-old term neonate, TSB 24 mg/dL and lethargic, when to refer for exchange transfusion"), /exchange transfusion now/i);
  assert.doesNotMatch(await f("4 day old term newborn, bilirubin 18, feeding well"), /exchange transfusion now/i);
  const svc = await f("61yo smoker, facial puffiness and mediastinal mass, how much dexamethasone"); assert.match(svc, /Reserve Dexamethasone/i); assert.doesNotMatch(svc, /Child dose|0\.15 to 0\.25/);
  assert.match(await f("70M on warfarin, sudden haematemesis, BP 88/56, INR 5.4, first steps"), /two large-bore cannulae/i);
  for (const q of ["26F 6 weeks amenorrhoea, one-sided pain, spotting, faint. what next", "7 weeks pregnant bleeding, bp 80/50, what now", "missed period, upt positive, lower abdominal pain and shoulder tip pain"]) assert.match(await f(q), /ruptured ectopic[\s\S]*Do not delay theatre/i, q);
  for (const q of ["8 weeks pregnant spotting, no dizziness, what to do", "7 weeks pregnant, vomiting and dizzy, abdominal pain", "36 weeks pregnant bleeding and faint", "45m pain and faint for 6 weeks"]) assert.doesNotMatch(await f(q), /ruptured ectopic pregnancy until/i, q);
  for (const q of ["22f first trimester bleeding, os closed, management", "8 weeks pregnant spotting, what to do", "threatened abortion management"]) assert.match(await f(q), /^\*\*Bleeding in early pregnancy[\s\S]*unknown location/i, q);
  assert.match(await f("8 weeks pregnant spotting, os closed, scan shows live fetus. what to do"), /^\*\*The Knowledge Base has no page on threatened miscarriage[\s\S]*anti-D/);
  for (const q of ["ectopic 6 weeks bleeding, methotrexate?", "postpartum bleeding 2 hours after delivery", "20 weeks pregnant bleeding", "6 week old baby with rectal bleeding", "45m bleeding per rectum for 6 weeks", "heavy periods for 8 weeks", "on warfarin 4 weeks, gum bleeding"]) assert.doesNotMatch(await f(q), /Bleeding in early pregnancy/, q);
  assert.match(await f("PID, 14 weeks pregnant, regimen"), /^\*\*PID in pregnancy: admit her. Do not give doxycycline[\s\S]*Metronidazole/);
  assert.match(await f("10 weeks pregnant, vomiting, cannot keep anything down, which drug"), /^\*\*She needs IV fluids, thiamine/);
  for (const q of ["24f pid, not pregnant, regimen", "32 weeks pregnant, vomiting, cannot eat"]) assert.doesNotMatch(await f(q), /PID in pregnancy|She needs IV fluids/, q);
  assert.match(await f("found unconscious, sugar 34, on glimepiride. after dextrose can go home?"), /^\*\*No, not yet: admit/);
  assert.doesNotMatch(await f("68m on glimepiride, sweating and confused, sugar 42, can swallow. what to give, can he go home after"), /not yet: admit/);
  assert.doesNotMatch(await f("on glimepiride, sugar 110, can go home?"), /not yet: admit/);
  for (const q of ["sugar 42, alert and sweating, what to give", "sugar 450 drowsy, what to give", "sugar 300 confused", "sugar 48, confused but swallowing, what to give", "burning urine, fluids", "electric burn fluid", "child 4 yr 15 kg burn 20% fluid", "2nd degree burn 5% hand, fluids?"]) assert.doesNotMatch(await f(q), /Nothing by mouth|2 mL x weight/, q);
});

test("HSV conjunctivitis gets the antiviral line, not only the steroid warning", () => {
  assert.match(lines("acute-conjunctivitis", "45 year old man HSV conjunctivitis unilateral lid vesicles follicles - steroid drops to reduce redness quickly?"), /ganciclovir 0\.15%/);
});

test("an unnamed presentation reaches the page with its safety line: brain abscess, cervical growth, RSI with suxamethonium", () => {
  const id = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id;
  assert.equal(id("fever headache rt weakness, mri ring lesion, iv antibiotics which?"), "brain-abscess");
  assert.notEqual(id("ring enhancing lesion in hiv patient with fever"), "brain-abscess");
  assert.notEqual(id("seizure with single ring lesion, calcified, no fever"), "brain-abscess");
  assert.equal(id("postcoital bleed + visible cervical growth, pap or biopsy first?"), "cervical-cancer-screening");
  assert.equal(id("45-year-old with potassium 6.8 and burns 3 days ago needs RSI, give suxamethonium 1.5 mg/kg as routine?"), "rapid-sequence-intubation");
  assert.equal(id("potassium 6.8, ecg peaked t, what first?"), "hyperkalaemia");
});
test("high potassium from a named cause goes to that cause's page; plain high potassium stays", () => {
  assert.equal(chat("19m kaner seeds 3 vomit K 6.1 bradycardia wat first")[0], "yellow-oleander-poisoning");
  assert.equal(chat("digoxin toxicity k 6.5 what to do")[0], "digoxin-toxicity");
  assert.equal(chat("burkitt k 6.2 urate 14, rasburicase dose?")[0], "tumour-lysis-syndrome");
  assert.equal(chat("CKD on dialysis K 6.8 missed session")[0], "hyperkalaemia");
  assert.equal(chat("on digoxin, nausea, k 5.1. plan")[0] === "hyperkalaemia", false);
});
test("an umbrella page yields to the specific illness named; a background illness does not take over", () => {
  assert.equal(chat("puerperal sepsis me antiboitics kab tak IV dun?")[0], "puerperal-sepsis");
  assert.equal(chat("38m fever dysuria perineal pain, prostatitis antibiotics?")[0], "prostatitis");
  assert.equal(chat("70-year-old man on glibenclamide with CKD, glucose 45 mg/dL")[0], "hypoglycaemia");
});
test("MH crisis with high potassium gets the MH page; back pain with leg weakness in cancer gets cord compression", () => {
  assert.equal(chat("mh crisis k+ 6.3, insulin glucose dose?")[0], "malignant-hyperthermia");
  assert.equal(chat("cancer pt back pain + leg weaknes, dexamethasone dose??")[0], "malignant-spinal-cord-compression");
  assert.equal(chat("back pain with leg weakness and saddle numbness after lifting")[0], "cauda-equina-syndrome");
});
test("a typed 'heprin' still reaches HIT; a COPD patient with a pneumothorax is not a COPD flare", () => {
  assert.equal(chat("68m post hip surgery day7 heprin, platelet fall 60% new leg swelling, hit likely?")[0], "heparin-induced-thrombocytopenia");
  assert.notEqual(chat("58-year-old man with COPD, sudden breathlessness, SpO2 89% and large secondary pneumothorax on x-ray")[0], "copd-exacerbation");
});
test("a febrile seizure still going stays on status epilepticus; one that stopped gets the febrile seizure page", () => {
  assert.match(chat("18 mo febrile seizure 7 mins still seizing, midazolam dose?")[0], /^status-epilepticus/);
});
test("SBP with a number is a blood pressure, not spontaneous bacterial peritonitis", () => {
  assert.notEqual(chat("55m fall from height, SBP 82, thigh bleeding controlled, tourniquet on, next step?")[0], "ascites-and-sbp");
  assert.equal(chat("cirrhosis ascites fever, ascitic PMN 400, SBP antibiotic?")[0], "ascites-and-sbp");
});
test("RSI with rocuronium, an air enema, fresh blood PR and continuous vertigo each get their page", () => {
  assert.equal(chat("70kg full stomach rsi roc dose kitna du?")[0], "rapid-sequence-intubation");
  assert.equal(chat("10-month-old with rigid abdomen, free air on X-ray and shock, pehle air enema try karu kya?")[0], "intussusception");
  assert.equal(chat("68-year-old man with fresh blood per rectum, heart rate 118, systolic BP 98 mmHg, first investigation?")[0], "lower-gi-bleeding");
  assert.equal(chat("58-year-old man with 3 days of continuous severe spinning vertigo, vomiting and unsteadiness, what treatment")[0], "acute-vertigo-and-vestibular-neuritis");
});

// Offline model pick (flag smd_maik_pick / SMD_MAIK_PICK, default off): the local model chooses among the meaning search top 5 by title only.
const mpJ = JSON.parse(readFileSync(at("/kb/ai/maik-proto-vec.json"), "utf8")), mpV = new Int8Array(Buffer.from(mpJ.v, "base64"));
const mpRow = (id) => { const n = mpJ.ids.indexOf(id); assert.ok(n >= 0, id); const a = Array.from(mpV.slice(n * mpJ.dims, (n + 1) * mpJ.dims)), m = Math.hypot(...a); return a.map((x) => x / m); };
const mpCand = [["scabies", 5], ["dengue", 4], ["malaria", 3], ["acne-vulgaris", 2], ["migraine-prevention", 1]];
const mpVec = () => { const out = new Array(mpJ.dims).fill(0); for (const [id, w] of mpCand) { const r = mpRow(id); for (let i = 0; i < mpJ.dims; i++) out[i] += w * r[i]; } return out; };
async function mpSeed(q) { const was = window.SMD_MAIK_BOOK_VEC; window.SMD_MAIK_BOOK_VEC = { queryVec: async () => mpVec() }; try { await L.near(q); } finally { window.SMD_MAIK_BOOK_VEC = was; } }
function mpMock(fn) { const calls = [], was = window.Capacitor; window.Capacitor = { Plugins: { Llama: { generate: (a) => { calls.push(a); return fn(a); } } } }; return { calls, restore: () => { if (was === undefined) delete window.Capacitor; else window.Capacitor = was; } }; }
function mpSetFlag(on) { const was = window.SMD_MAIK_PICK; if (on) window.SMD_MAIK_PICK = true; else delete window.SMD_MAIK_PICK; return () => { if (was === undefined) delete window.SMD_MAIK_PICK; else window.SMD_MAIK_PICK = was; }; }
const mpPickId = (pkg) => (L.chatProtocol(pkg, P) || {}).id;
const mpNthId = (prompt, n) => { const m = new RegExp("^" + n + "\\. (.+)$", "m").exec(prompt); assert.ok(m, "prompt line " + n); const p = P.find((x) => x.title === m[1]); assert.ok(p, "title in prompt: " + m[1]); return p.id; };

test("model pick: flag off leaves chatProtocolPick unchanged even when _mpick is set", async () => {
  const q = "zzq mpick flag off one", pkg = { question: q, asked: q, history: [] };
  await mpSeed(q);
  const offFlag = mpSetFlag(false), base = mpPickId(pkg); offFlag();
  const mock = mpMock(async () => ({ text: "3" })), onFlag = mpSetFlag(true);
  try { await L.modelPick(q, P); assert.ok(mpPickId(pkg), "flag on should pick a page here"); } finally { onFlag(); mock.restore(); }
  const off2 = mpSetFlag(false);
  try { assert.equal(mpPickId(pkg), base); } finally { off2(); }
});
test("model pick: flag on, mocked generate returns 3, the 3rd ranked page is chosen", async () => {
  const q = "zzq mpick flag on three", pkg = { question: q, asked: q, history: [] };
  await mpSeed(q);
  const mock = mpMock(async () => ({ text: "3" })), onFlag = mpSetFlag(true);
  try {
    await L.modelPick(q, P);
    assert.equal(mock.calls.length, 1);
    assert.equal(mpPickId(pkg), mpNthId(mock.calls[0].prompt, 3));
  } finally { onFlag(); mock.restore(); }
});
test("model pick: a sure search (clear top page) never asks the model", async () => {
  const q = "zzq mpick sure search", was = window.SMD_MAIK_BOOK_VEC;
  window.SMD_MAIK_BOOK_VEC = { queryVec: async () => mpRow("scabies") };
  try { await L.near(q); } finally { window.SMD_MAIK_BOOK_VEC = was; }
  const mock = mpMock(async () => ({ text: "3" })), onFlag = mpSetFlag(true);
  try { assert.equal(await L.modelPick(q, P), ""); assert.equal(mock.calls.length, 0); } finally { onFlag(); mock.restore(); }
});
test("model pick: a locked question keeps its locked page", async () => {
  const q = "K 6.8 after oleander seeds", pkg = { question: q, asked: q, history: [] };
  await mpSeed(q);
  assert.equal(mpPickId(pkg), "yellow-oleander-poisoning");
  const mock = mpMock(async () => ({ text: "3" })), onFlag = mpSetFlag(true);
  try { await L.modelPick(q, P); assert.equal(mpPickId(pkg), "yellow-oleander-poisoning"); } finally { onFlag(); mock.restore(); }
});
test("model pick: a failing or non-numeric generate falls back to the normal pick", async () => {
  for (const [q, fn] of [["zzq mpick throws", () => { throw new Error("mock generate failed"); }], ["zzq mpick maybe", async () => ({ text: "maybe" })]]) {
    const pkg = { question: q, asked: q, history: [] };
    await mpSeed(q);
    const base = mpPickId(pkg), mock = mpMock(fn), onFlag = mpSetFlag(true);
    try { assert.equal(await L.modelPick(q, P), ""); assert.equal(mpPickId(pkg), base, q); } finally { onFlag(); mock.restore(); }
  }
});
test("model pick: the prompt has page titles only, no summaries, and asks for the number only", async () => {
  const q = "zzq mpick prompt shape", pkg = { question: q, asked: q, history: [] };
  await mpSeed(q);
  const mock = mpMock(async () => ({ text: "2" })), onFlag = mpSetFlag(true);
  try {
    await L.modelPick(q, P);
    assert.equal(mock.calls.length, 1);
    const a = mock.calls[0], prompt = a.prompt;
    assert.equal(a.temperature, 0); assert.ok(a.nPredict <= 4, "at most 4 new tokens");
    assert.ok(prompt.startsWith("A doctor asks: " + q + "\n\nWhich Knowledge Base page answers this best?\n1. "), prompt);
    assert.ok(prompt.endsWith("\n\nReply with the number only."), prompt);
    assert.match(prompt, /\n3\. /);
    for (const [id] of mpCand) { const p = P.find((x) => x.id === id); assert.ok(p); assert.doesNotMatch(prompt, new RegExp(p.summary.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), id + " summary leaked"); }
  } finally { onFlag(); mock.restore(); }
});

test("review of PR 3182: normal breathing is not anaphylaxis, a past stroke blocks lysis, ASV is not given for snakes it cannot treat (2026-12-21)", async () => {
  for (const q of ["22m hives after prawns, breathing normally, bp 120/80", "22m hives, wheeze absent", "hives all over, throat clear, breathing is normal"]) assert.equal(chat(q)[0], "urticaria-and-angioedema", q);
  for (const q of ["20f hives and wheeze after peanut", "hives after prawns, breathing difficulty", "hives with wheeze but bp fine"]) assert.equal(chat(q)[0], "anaphylaxis", q);
  const f = (q, h = []) => L.factAnswer({ question: q, history: h });
  assert.equal(await f("cath lab 4 hours away, can we lyse?", [{ q: "58m STEMI 2 hours, ischemic stroke 2 months ago", a: "" }]), "");
  assert.match(await f("cath lab 4 hours away, can we lyse?", [{ q: "58m STEMI 2 hours", a: "" }]), /thrombolyse now/);
  for (const q of ["confirmed hump-nosed pit viper bite, bleeding gums", "confirmed sea snake bite, bleeding gums", "sea snake bite, ptosis"]) {
    const a = await f(q); assert.doesNotMatch(a, /give antivenom \(ASV\) IV now/, q); assert.match(a, /does not neutralise hump-nosed pit viper or sea snake venom/, q);
  }
  assert.doesNotMatch(await f("bleeding gums now", [{ q: "hump nosed viper bite 2 hours ago", a: "" }]), /give antivenom/);
  assert.match(await f("snake bite, swelling up to knee, bleeding gums"), /affecting the blood[\s\S]*10 vials/);
});
test("the page's kidney answer for a bisphosphonate keeps the Drug Database warning for other drugs (review of PR 3182, 2026-12-21)", async () => {
  const head = "**Caution at this kidney function. Zoledronic acid is contraindicated at a GFR of 35 or less, and alendronate is cautioned.**\n- x";
  const s = { text: "**Check first: StewardMD drug safety**\n- **Alendronate in kidney disease:** not recommended below 35.\n- **Diclofenac in kidney disease:** avoid in advanced renal disease.", bad: ["alendronate", "diclofenac"], dosed: ["alendronate"], only: null };
  const k = L.keepOthers(s, head);
  assert.match(k.text, /Diclofenac in kidney disease/); assert.doesNotMatch(k.text, /Alendronate in kidney disease/);
  assert.deepEqual(k.bad, ["diclofenac"]); assert.deepEqual(k.dosed, []);
  assert.equal(L.keepOthers({ text: "**Check first: StewardMD drug safety**\n- **Alendronate in kidney disease:** caution.", bad: [], dosed: [], only: null }, head), null);
  const asth = L.keepOthers({ text: "**Check first: StewardMD drug safety**\n- **Propranolol in asthma:** avoid.", bad: ["propranolol"], dosed: [], only: null }, head);
  assert.match(asth.text, /Propranolol in asthma/);
});
test("findings alone find the page: organophosphate, variceal bleed, pneumonia, dengue (iPhone 2026-12-23)", () => {
  assert.equal(chat("Farmer unconscious, pinpoint pupils, frothing")[0], "organophosphate-poisoning");
  assert.equal(chat("55M alcoholic, vomiting blood, BP 80/50")[0], "acute-variceal-bleeding");
  assert.equal(chat("Elderly man, fever, cough, confusion, RR 32, urea high")[0], "community-acquired-pneumonia");
  assert.equal(chat("30F with fever, joint pain, rash after mosquito bite, platelets 40000")[0].replace("-international", ""), "dengue");
  assert.notEqual(chat("heroin user found unconscious pinpoint pupils")[0], "organophosphate-poisoning");
  assert.notEqual(chat("on heparin platelets 40000 fever")[0].replace("-international", ""), "dengue");
});

test("pericarditis wording without 'on' or 'when' still finds the page (iPhone 2026-12-24)", () => {
  for (const q of ["Chest pain worse lying flat better sitting forward", "chest pain worse lying down, better leaning forward", "chest pain better on sitting up"]) assert.deepEqual(chat(q), ["acute-pericarditis"], q);
});

test("HIV with headache and a low CD4, and a likely pelvic infection, find their pages (scenario set 2026-12-24)", () => {
  assert.deepEqual(chat("HIV patient with headache and fever, CD4 80"), ["cryptococcal-meningitis"]);
  assert.deepEqual(chat("18F with lower abdominal pain, fever, vaginal discharge"), ["sexually-transmitted-infections"]);
  for (const q of ["HIV patient with headache, CD4 650", "HIV, CD4 80, headache, hemiparesis, ring enhancing lesion"]) assert.notDeepEqual(chat(q), ["cryptococcal-meningitis"], q);
  for (const q of ["18F lower abdominal pain, vaginal discharge, UPT positive", "8 yr girl lower abdominal pain, vaginal discharge", "day 5 after delivery, lower abdominal pain, foul discharge, fever"]) assert.notDeepEqual(chat(q), ["sexually-transmitted-infections"], q);
});

test("Child A, B or C is a liver score, not a child", () => {
  const f = globalThis.window.SMD_MAIK_LOCAL.isChildQ;
  for (const q of ["46M chronic hep C, compensated cirrhosis Child A, treatment naive, what drug dose", "55M cirrhosis child B ascites, spironolactone dose", "liver cirrhosis, Child C, paracetamol dose", "child's class A cirrhosis, 50F, propranolol?", "60M CLD child b"]) assert.equal(f(q), false, q);
  for (const q of ["6yo child with fever", "child a bit drowsy with hepatitis A", "child a known case of liver disease, fever", "child c/o abdominal pain, hepatomegaly", "8 yr child b/l ascites", "child A positive blood group, jaundice"]) assert.equal(f(q), true, q);
});

test("a road accident with belly pain and a low BP is abdominal trauma, in Hindi too", () => {
  const L = globalThis.window.SMD_MAIK_LOCAL, f = L.bedsideClue; assert.ok(f, "exported");
  for (const q of ["28yo RTA patient, pet mein severe pain, guarding aur BP 80/50 hai, abhi first steps kya lena hai?", "accident, abdomen distended, bp 70/40"]) assert.equal(f(q, false), "abdominal-trauma", q);
  for (const q of ["30F RTA, bicarb 12, belly pain, tender", "40M pet mein dard, guarding", "30M RTA, thigh swollen, BP 120/80"]) assert.notEqual(f(q, false), "abdominal-trauma", q);
});
test("newborn fever advice is for newborns: an age in months or years wins over the days of illness", async () => {
  const say = async (q) => { const r = await top(q); return typeof r === "string" ? r : JSON.stringify(r || ""); };
  for (const q of ["5mo infant 6 days fever strawberry tongue cracked lips rash in PHC, should I admit?", "9mo infant, 4 days high fever, platelet 62k, which test?", "infant 8 months 5 days fever, first steps?", "2 year old boy, fever 3 days, neonatal jaundice history, first steps?"]) assert.doesNotMatch(await say(q), /Under 1 month old/, q);
  for (const q of ["10 day old baby with fever 38.5, feeding well, can I send home?", "newborn fever 38.6, feeding well", "infant 12 days, fever 38.4, first steps?", "3 week old boy fever 39"]) assert.match(await say(q), /Under 1 month old/, q);
  assert.match(await say("6 week old baby fever 38.6, first steps?"), /under 3 months old/);
});

// Typed on a Pixel 9 on 2026-12-29: 14 of 15 went to the model, and on a hot phone each one passed the 3 minute limit.
const NAIVE = [["chest pain left side sweting wat to do sir", "acute-chest-pain-assessment", /12-lead ECG/], ["snak bite came now wich injecton", "snakebite-envenomation", /antivenom|ASV/i], ["astma pt not breething good plz tell tretment", "acute-asthma-adult", /salbutamol/i],
  ["fits not stoping 10 min wat injection", "status-epilepticus", /lorazepam|midazolam|diazepam/i], ["poisning by farmer insectiside, saliva comming", "organophosphate-poisoning", /atropine/i], ["pt k 6.8 wat now", "hyperkalaemia", /calcium gluconate/i]];
test("misspelt emergencies open their page without the model, first in a chat or after another patient", async () => {
  for (const before of [[], [{ q: "pt sugar 450 wat to giv", a: "" }]]) for (const [typed, id, must] of NAIVE) {
    const q = L.generic(typed), pkg = L.readable({ question: q, asked: q, history: before }, P);
    assert.equal((L.chatProtocol(pkg, P) || {}).id, id, typed); assert.match(await L.pageDecides(pkg, {}), must, typed);
  }
});
test("a misspelt allergy still stops the drug, and spelling never changes ordinary words", () => {
  const q = L.generic("penicilin alergy pt can i giv amoxycilin");
  assert.match(L.allergyCheck({ question: q, asked: q, history: [] }).lines[0], /Do not give amoxicillin/);
  for (const t of ["What is the swelling in this patient?", "Watt per kg on the ergometer", "lose weight"]) assert.equal(L.generic(t), t);
});
test("a follow-up about the same illness is not answered with the whole page again", async () => {
  const pkg = { question: "what next?", asked: "what next?", history: [{ q: "snake bite, what to do", a: "" }] };
  assert.equal(await L.pageDecides(pkg, {}), "");
});
// Owner, 2026-12-29: "many answers are not from model. i want from model". The page gives the line on top; the model's words follow.
test("Kompact V1 writes the answer itself under the page's one line, with the DKA check first", async () => {
  const LLAMA = window.Capacitor, MODELS = window.SMD_MAIK_MODELS; let runs = 0;
  const said = "Call for help, sit the patient up and record the vital signs. Repeat the assessment every fifteen minutes.";
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Llama: { available: async () => ({ available: true, loaded: true, availableMemory: 4e9 }), loadModel: async () => ({}), load: async () => ({}), generate: async () => { runs++; return { text: said }; }, cancel: async () => {}, release: async () => {}, addListener: () => ({ remove() {} }) } } };
  window.SMD_MAIK_MODELS = { PACKS: { "clinical-kompact-v1": { id: "clinical-kompact-v1", label: "K" } }, caps: () => ({ medical: true, kb: true, nCtx: 4096 }), totalBytes: () => 2.4e9, pathFor: async () => "/x", activePack: () => "clinical-kompact-v1" };
  try {
    for (const [typed, top] of [["pt sugar 450 wat to giv", /^\*\*First rule out diabetic ketoacidosis/], ["snak bite came now wich injecton", /^\*\*From the StewardMD protocol: Snakebite/], ["pt k 6.8 wat now", /^\*\*From the StewardMD protocol: Hyperkal/]]) {
      runs = 0; const shown = [], r = await L.answer({ question: typed, asked: typed, history: [], grounding: null }, { pack: "clinical-kompact-v1", _ungrounded: true }, (t) => shown.push(t));
      assert.ok(runs > 0, typed + ": the model was not asked"); assert.match(r.text, top); assert.ok(r.text.includes("Call for help, sit the patient up"), typed + ": " + r.text); assert.match(shown[0], top);
    }
  } finally { window.Capacitor = LLAMA; window.SMD_MAIK_MODELS = MODELS; }
});
