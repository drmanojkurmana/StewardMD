/* test/calc-prefill.test.mjs — parsed values onto real MEDCALC calculators (calc-prefill.js).
 * node --test test/calc-prefill.test.mjs
 */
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
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
["calculators.js", "clinical-params.js", "calc-prefill.js"].forEach((f) =>
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));
const M = globalThis.MEDCALC, F = globalThis.SMD_CALC_PREFILL;
const pf = (id, q) => F.forText(id, q, { calc: M.get(id) });

test("CrCl: all four inputs, calculator computes 33 mL/min", () => {
  const r = pf("crcl", "crcl 72F 58kg cr 1.4");
  assert.deepEqual(r.prefill, { age: 72, wt: 58, scr: 1.4, sex: "f" });
  assert.deepEqual(r.notStated, []);
  assert.equal(M.run("crcl", r.prefill).value, 33);
});

test("CURB-65 thresholds from explicit values only", () => {
  const full = pf("curb65", "78 year old, confused, RR 32, BP 88/50, urea 9");
  assert.deepEqual(full.prefill, { conf: true, urea: true, rr: true, bp: true, age: true });
  const partial = pf("curb65", "78 yo RR 32");
  assert.deepEqual(partial.prefill, { rr: true, age: true });
  assert.equal(partial.notStated.length, 3, "confusion, urea and BP are listed as not stated, not filled as no");
  const neg = pf("curb65", "64 yo, not confused, RR 18, BP 130/80, urea 5");
  assert.deepEqual(neg.prefill, { conf: false, urea: false, rr: false, bp: false, age: false });
});

test("qSOFA: GCS below 15 counts as altered mentation", () => {
  assert.deepEqual(pf("qsofa", "RR 24 BP 96/60 GCS 13").prefill, { rr: true, ams: true, sbp: true });
});

test("MELD 3.0 inputs in the calculator's own units", () => {
  const r = pf("meld3", "bili 3.2 inr 1.8 creat 2.1 na 128 alb 2.9 female");
  assert.deepEqual(r.prefill, { bili: 3.2, creat: 2.1, inr: 1.8, na: 128, alb: 2.9, sex: "f" });
  assert.deepEqual(r.notStated, ["≥2 haemodialysis / 24 h CVVHD in the past week"]);
});

test("past, family and ambiguous values never prefill", () => {
  assert.equal(pf("crcl", "crcl 60 yo male 70 kg, creatinine was 1.4 last month, now 2.1").prefill.scr, 2.1);
  const fam = F.build(M.get("crcl"), globalThis.SMD_CPARAMS.parse("father had creatinine 3.1, 60 yo male 70 kg"));
  assert.equal(fam.prefill.scr, undefined);
  const amb = F.build(M.get("crcl"), globalThis.SMD_CPARAMS.parse("wt 58 kg, weight 62 kg, 60 yo male, cr 1"));
  assert.equal(amb.prefill.wt, undefined);
});

test("nothing usable: forText returns null", () => {
  assert.equal(pf("crcl", "crcl"), null);
});
test("checkbox and option words: scores from findings (phone run 2026-12-23)", () => {
  const val = (id, q) => { const r = pf(id, q); return r ? M.run(id, r.prefill).value : undefined; };
  assert.equal(val("gcs", "GCS: eyes open to pain, inappropriate words, withdraws from pain"), 9);
  assert.equal(val("gcs", "GCS eyes spontaneous, oriented, obeys"), 15);
  assert.equal(val("gcs", "GCS no eye opening, no verbal, extensor posturing"), 4);
  assert.equal(val("childpugh", "Child-Pugh: bilirubin 2.5, albumin 3.0, INR 1.8, mild ascites, no encephalopathy"), 9);
  assert.equal(val("centor", "Centor: 35 yo, fever, exudate, tender nodes, no cough"), 4);
  assert.equal(val("wells_pe", "Wells PE: HR 110, previous DVT"), 3);
  assert.equal(val("wells_pe", "Wells PE: signs of DVT, PE most likely, HR 105"), 7.5);
});
test("checkbox words never tick what was denied, hedged or family history", () => {
  const p = (id, q) => (pf(id, q) || { prefill: {} }).prefill;
  const w = p("wells_pe", "Wells PE: no signs of DVT, HR 90, family history of malignancy, possible haemoptysis");
  assert.equal(w.dvt, false); assert.equal(w.hr, false); assert.equal(w.malig, undefined); assert.equal(w.hemo, undefined);
  const c = p("centor", "Centor: cough present, no fever, 50 years");
  assert.equal(c.cough, false); assert.equal(c.fever, false);
  const g = p("gcs", "GCS 8 after the fall");
  assert.equal(g.e, undefined); assert.equal(g.vrb, undefined); assert.equal(g.m, undefined);
  const perc = p("perc", "PERC: haemoptysis yesterday, on oestrogen pill");
  assert.equal(perc.hemo, false); assert.equal(perc.estrogen, false);
});

test("APGAR, ABCD2 and Glasgow-Blatchford fill from bedside words and bands (phone run 2026-12-23)", () => {
  const score = (id, q) => M.get(id).compute(pf(id, q).prefill).v;
  assert.equal(score("apgar", "APGAR HR 110 weak cry some flexion grimace acrocyanosis"), 6);
  assert.equal(score("apgar", "apgar baby blue all over, HR 80, no response, limp, apnoeic"), 1);
  assert.equal(score("abcd2", "ABCD2 score: 65 years, BP 150/95, unilateral weakness, 70 minutes, diabetic"), 7);
  assert.equal(score("gbs", "Glasgow-Blatchford urea 10 Hb 11 man SBP 105 HR 105 melaena"), 10);
  const g = pf("gbs", "GBS urea 45 mg/dl hb 9 female sbp 95 syncope").prefill;
  assert.equal(g.bun, "2"); assert.equal(g.hb, "6");
  // Hb 11 with no sex: men and women score differently, so it is left for the doctor.
  assert.equal(pf("gbs", "gbs hb 11 sbp 120").prefill.hb, undefined);
  // Urea with no unit above 40 may be mg/dL: not read.
  assert.equal(pf("gbs", "gbs urea 45 hb 14 male").prefill.bun, undefined);
});

test("CHA2DS2-VASc: 'heart failure', 'prior stroke' and '66 man' fill (iPhone 2026-12-23)", () => {
  let r = pf("chadsvasc", "66 man heart failure prior stroke");
  assert.deepEqual(r.prefill, { chf: true, age: 66, stroke: true, sex: "m" });
  assert.equal(M.run("chadsvasc", r.prefill).value, 4);
  r = pf("chadsvasc", "70 year old woman, no heart failure, TIA last year");
  assert.equal(r.prefill.chf, false); assert.equal(r.prefill.stroke, true); assert.equal(r.prefill.age, 70);
  // a past reading still does not count as now
  assert.equal(globalThis.SMD_CPARAMS.parse("bp was 180/100 yesterday").usable.sbp, undefined);
});
