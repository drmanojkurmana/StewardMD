// The clinician's answers of 2026-12-19 to the dose questions. Each line here was wrong on phones once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const LIST = Function("return [" + read("drugs.js").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")();
const dose = (n) => LIST.find((d) => d.generic === n).dose;

test("zolbetuximab every 2 weeks is 400 mg/m², not 600", () => {
  assert.match(dose("Zolbetuximab"), /400 mg\/m² q2w/); assert.doesNotMatch(dose("Zolbetuximab"), /600 mg\/m² q2w/);
});
test("calcium gluconate for hyperkalaemia is 30 mL of 10% everywhere the app gives it", () => {
  assert.match(dose("Calcium gluconate"), /Hyperkalaemia with ECG changes: 30 mL of 10% IV over 10 min/);
  for (const f of ["aki", "hyperkalemia", "rhabdo"]) {
    const refs = JSON.stringify(JSON.parse(read("kb/treatments/" + f + ".json"))).match(/"composition":"calcium gluconate[^}]*/g);
    assert.ok(refs.length); for (const r of refs) assert.match(r, /30 mL of 10%/, f);
  }
  assert.doesNotMatch(read("kb/dist/kb.rag.js"), /"composition":"calcium gluconate[^}]*"dose":"10 mL/);
  assert.match(read("electrolytes.js"), /calcium gluconate 10% 30 mL over 10 min/);
});
test("an ICU order is filled only from one plain dose", () => {
  const src = read("icu.js"), a = src.indexOf("  function txParseDose(str)");
  const parse = new Function(src.slice(a, src.indexOf("\n  }\n", a) + 5) + "return txParseDose")();
  assert.equal(parse(dose("Calcium gluconate")).dose, ""); assert.equal(parse("Treatment 1 mg/kg SC q12h. Prophylaxis 40 mg SC once daily.").dose, "");
  assert.equal(parse("20 mg PO once daily.").dose, "20 mg");
});
test("the pages carry the clinician's answers, and the old numbers are gone", () => {
  const p = (id) => read("kb/clinical-protocols/" + id + ".json");
  assert.match(p("myasthenia-gravis"), /up to 360 mg\/day in divided doses/); assert.match(p("myasthenia-gravis"), /NUDT15/);
  assert.doesNotMatch(p("myasthenia-gravis"), /720|1 to 1\.5 mg\/kg|then monthly\. Avoid/);
  assert.doesNotMatch(p("lung-abscess"), /maximum 2 g|2 to 4 weeks from drainage|IV or orally every 8/);
  assert.match(p("lung-abscess"), /Do not add metronidazole to piperacillin-tazobactam/);
  assert.doesNotMatch(p("high-inr-without-bleeding"), /INR 8 to 12/);
  assert.match(p("anticoagulant-associated-bleeding"), /Non-major bleeding with INR above range: 1 to 3 mg IV/);
  assert.match(p("cluster-headache"), /maximum 12 mg in 24 hours/); assert.doesNotMatch(p("cluster-headache"), /60 to 100 mg/);
  assert.match(p("acute-rheumatic-fever"), /below 10 kg 450,000 units/);
  assert.match(p("iron-deficiency-anaemia-child"), /only for haemoglobin below 4 g\/dL/);
});

test("the three conflicts in the dose answers: UK figure first, US one labelled (2026-12-19)", () => {
  const page = (id) => readFileSync(new URL("../kb/clinical-protocols/" + id + ".json", import.meta.url), "utf8");
  assert.match(page("croup"), /Severe: nebulised adrenaline 5 mL of 1:1000/); assert.match(page("croup"), /0\.4 mL\/kg of 1:1000, maximum 5 mL/);
  assert.match(page("anticoagulant-associated-bleeding"), /Vitamin K 5 mg IV slowly for every major bleed \(UK, BSH; US guidance 5 to 10 mg\)/);
  assert.match(page("high-inr-without-bleeding"), /INR above 8: stop warfarin[^"]*US guidance \(ACCP\) starts vitamin K above 10/);
});
