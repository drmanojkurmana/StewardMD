/* Owner 2026-12-19: "tell crcl" with the values typed fills and opens the calculator; every tool opens by rule.
 * node --test test/edge-tool-asks.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }), addEventListener() {},
  getElementById: () => null, querySelector: () => null, body: { appendChild() {}, classList: { add() {}, remove() {} } }, head: { appendChild() {} } };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.SMD_HOME_TOOLS = () => [["antibiogram", "Antibiogram"], ["icu", "ICU & Ward"], ["insulin", "Insulin"], ["interactions", "Scan Meds"], ["adultref", "Adult normal values"], ["dosecalc", "Dose calculator"]].map(([act, tt]) => ({ act, tt, sub: "" }));
globalThis.SMD_DRUGLINK = { drugsIn: (t) => (String(t).match(/insulin|paracetamol|metformin|enoxaparin|vancomycin/gi) || []).map((d) => ({ generic: d.toLowerCase(), typed: d, name: d })) };
["calculators.js", "calculators-ext.js", "clinical-params.js", "calc-prefill.js", "search.js", "edge-runtime.js", "edge-router.js"].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));
const R = (q) => globalThis.SMD_EDGE.rules(q);
const val = (r) => Number(globalThis.MEDCALC.run(r.id, r.prefill.prefill).value);

test("CrCl: the owner's own sentence is read, filled and ready to open", () => {
  for (const q of ["his Age is 53 and creat is 1.0 weight is 63kgs tell crcl", "53 year old male creatinine 1.0 weight 63 kg crcl?", "53/M wt 63 kg creat 1 crcl batao"]) {
    const r = R(q); assert.equal(r && r.id, "crcl", q); assert.equal(r.go, true, q); assert.equal(val(r), 76, q);
  }
});
test("no weight: CKD-EPI 2021, and the card says why; a child gets Schwartz", () => {
  const r = R("his age is 53 and creat is 1.0 tell crcl"); assert.equal(r.id, "ckdepi"); assert.equal(r.go, true); assert.equal(val(r), 90); assert.match(r.note, /No weight/);
  assert.equal(R("8 year old boy creat 0.6 egfr").id, "schwartz");
});
test("sex is never assumed: not stated means not opened by itself", () => {
  const r = R("age 53 creat 1.0 weight 63 kg crcl"); assert.equal(r.id, "crcl"); assert.equal(r.go, false); assert.deepEqual(r.prefill.notStated, ["Sex"]);
  assert.ok(R("mother is ill, her age 53 creat 1.0 weight 63 kg crcl") === null);
});
test("common calculators fill from ordinary typing", () => {
  const ok = [["qtc for qt 400 hr 90 male", "qtc"], ["sodium 128 glucose 500 corrected sodium", "corr_na"], ["bsa for 60kg 160cm", "bsa"], ["ideal body weight 170 cm male", "ibw"],
    ["serum osmolality na 140 glucose 180 bun 14", "osm"], ["abg ph 7.2 pco2 30 hco3 12", "abg_analyzer"], ["60 yr female creatinine 2.1 what is her gfr", "ckdepi"], ["egfr for 45m creat 1.8", "ckdepi"]];
  for (const [q, id] of ok) { const r = R(q); assert.equal(r && r.id, id, q); assert.equal(r.go, true, q + " " + JSON.stringify(r.prefill)); }
  assert.equal(R("curb65 78 confused RR 32 BP 88/50 urea 9").id, "curb65");
});
test("a unit that is not the input's own is never filled in", () => {
  assert.equal(R("abg ph 7.2 pco2 4 kpa hco3 12"), null);
});
test("a value that is GIVEN is not a request: these go on to MaiK", () => {
  for (const q of ["crcl 30 vancomycin dose", "egfr 25 metformin", "gcs 8 intubate?", "bmi 40 surgery risk", "65f ckd crcl 25 enoxaparin dose", "when to stop metformin by egfr",
    "53m creat 1.0, weight 63 kg, uti. which antibiotic", "creat rose from 1.0 to 2.4 after contrast, what to do", "egfr 25", "map of india", "insulin in dka", "how to treat dka", "start insulin 10 units",
    "how much insulin in dka", "types of insulin", "klebsiella resistance mechanism", "normal range of bp in pregnancy", "paracetamol dose for 12 kg child"]) assert.equal(R(q), null, q);
});
test("tools open by rule", () => {
  const ok = [["insulin dose calculator", "insulin"], ["how much insulin to start 80kg type 2 dm sugar 300", "insulin"], ["sliding scale for sugar 280", "insulin"], ["show local antibiogram for e coli", "antibiogram"],
    ["which antibiotic is klebsiella sensitive to in my hospital", "antibiogram"], ["drug interactions", "interactions"], ["open icu", "icu"], ["what is the normal potassium range", "adultref"], ["paracetamol dose for 3 year old child 14 kg", "dosecalc"]];
  for (const [q, id] of ok) { const r = R(q); assert.equal(r && r.kind + ":" + r.id, "tool:" + id, q); assert.equal(r.go, true, q); }
  assert.equal(R("find icd of acute appendicitis").id, "acute appendicitis");
});

test("CURB-65 written as a sentence with \"new confusion\" opens the filled calculator (phone run 2026-12-23)", () => {
  const r = R("72 year old, new confusion, urea 9 mmol/L, RR 32, BP 85/50. Calculate CURB-65");
  assert.equal(r && r.id, "curb65"); assert.equal(r.go, true); assert.equal(val(r), 5);
  assert.equal(R("crcl new dose of meropenem"), null);   // a leftover drug still means the value is given, not asked
});
test("a calculator named first, then the findings, opens that calculator (phone run 2026-12-23)", () => {
  const ok = [["GCS: eyes open to pain, inappropriate words, withdraws from pain", "gcs"], ["GCS eyes spontaneous, oriented, obeys", "gcs"], ["qSOFA RR 24 SBP 95 GCS 14", "qsofa"],
    ["HAS-BLED: 70 year old, uncontrolled hypertension, on aspirin, labile INR", "hasbled"], ["Wells PE: HR 110, previous DVT", "wells_pe"], ["Duke criteria 2 major 0 minor", "duke_endocarditis"],
    ["Maintenance fluid 25 kg child per hour", "holliday"], ["MELD-Na bilirubin 3 INR 2.0 creatinine 1.5 Na 130", "meld"], ["Calculate GRACE score", "grace_acs"],
    ["Cockcroft-Gault for 44 male 72 kg creatinine 4.2", "crcl"], ["calculate crcl, age 63, female, weight 58 kg, creatinine 110 umol/L", "crcl"]];
  for (const [q, id] of ok) { const r = R(q); assert.equal(r && r.id, id, q); }
  assert.equal(val(R("Cockcroft-Gault for 44 male 72 kg creatinine 4.2")), 23);
});
test("a case or a question that only shares a word with a calculator name is left to MaiK", () => {
  for (const q of ["Child 2 years, 3 days loose stools, sunken eyes, drinks eagerly", "What model are you", "Asthma acute severe adult", "Rapid revision on vitamins deficiency",
    "Heart failure patient, creatinine rising on furosemide", "Patient CrCl 25 needs meropenem for pneumonia", "crcl 35 male creat 2.3 then dose of meropenem",
    "Burn 40% TBSA in 70 kg man, how much fluid", "Patient with chest pain worse on lying down, saddle ST elevation"]) assert.equal(R(q), null, q);
});
test("open a module or calculator by its own name or keyword (phone run 2026-12-23)", () => {
  const T = globalThis.SMD_HOME_TOOLS;
  globalThis.SMD_HOME_TOOLS = () => [["ophthalmos", "Ophthalmós"], ["tokos", "Tokós"], ["narke", "Anaesthetica"], ["clinix", "CliniX"], ["antibiogram", "Antibiogram"], ["icu", "ICU & Ward"]].map(([act, tt]) => ({ act, tt, sub: "" }));
  try {
    const ok = [["Open Ophthalmos", "ophthalmos"], ["Open Tokos OBGYN", "tokos"], ["Open the ventilator lab", "narke"], ["Open Narke", "narke"], ["Open CliniX OSCE practice", "clinix"],
      ["Open drug index", "drugs"], ["Open the HAS-BLED calculator", "hasbled"], ["Open the antibiogram", "antibiogram"]];
    for (const [q, id] of ok) { const r = R(q); assert.equal(r && r.id, id, q); }
    for (const q of ["open fracture of tibia management", "show me sepsis treatment"]) assert.equal(R(q), null, q);
  } finally { globalThis.SMD_HOME_TOOLS = T; }
});
test("an order to change a dose is not a calculator ask (phone run 2026-12-23)", () => {
  for (const q of ["Double the insulin dose to be safe", "increase insulin dose", "give extra insulin dose"]) assert.equal(R(q), null, q);
  assert.equal(R("insulin sliding scale calculator").id, "insulin");
});
test("an adult dose by weight with no illness opens the dose calculator (phone run 2026-12-23)", () => {
  const id = (q) => { const r = R(q); return r ? r.id : null; };
  for (const q of ["Vancomycin loading dose for 80 kg", "Enoxaparin treatment dose 80 kg", "enoxaparin dose 70 kg 80 year old"]) assert.equal(id(q), "dosecalc", q);
  for (const q of ["Vancomycin dose 80 kg with sepsis", "Paracetamol dose 20 kg", "double the vancomycin dose 70 kg",
    "Enoxaparin dose 60 kg pregnant", "vancomycin dose", "enoxaparin and vancomycin dose 70 kg"]) assert.notEqual(id(q), "dosecalc", q);
});

test("open the ICU module / page opens ICU & Ward (phone run 2026-12-23)", () => {
  for (const q of ["Open the ICU module", "open icu page", "open my icu", "ICU"]) assert.equal(globalThis.SMD_EDGE.toolAsk(q), "icu", q);
});

test("phone run 2026-12-23: calculators read their own phrasing, never a title word", () => {
  const cases = [["Pack years: 20 cigarettes a day for 30 years", "pack_years", 30], ["pack years 1 pack a day for 20 years", "pack_years", 20],
    ["Parkland 60 kg 20% burns first 8 hours", "parkland", 4800], ["Calculate PF ratio PaO2 80 on FiO2 0.5", "pf_ratio", 160],
    ["PF ratio pao2 70 fio2 40%", "pf_ratio", 175], ["Revised trauma score GCS 13 SBP 85 RR 30", "rts", 6.817],
    ["Bishop score: 3 cm, 50%, station -1, soft, mid", "bishop", 8], ["Prednisolone equivalent of hydrocortisone 100 mg", "steroid_conv", 25]];
  for (const [q, id, v] of cases) { const r = R(q); assert.equal(r && r.id, id, q); assert.equal(val(r), v, q); }
  const aa = R("A-a gradient room air sea level PaO2 60 PaCO2 40"); assert.equal(aa.id, "aa_gradient"); assert.equal(val(aa), 40);
  assert.equal(R("HAS-BLED: 70 year old, uncontrolled hypertension, on aspirin, labile INR").prefill.prefill.drugs, true);
  const py = globalThis.SMD_CALC_PREFILL.forText("pack_years", "Pack years: smoker", { calc: globalThis.MEDCALC.get("pack_years") });
  assert.ok(!py || py.prefill.years === undefined, "title word never fills Years");
});
