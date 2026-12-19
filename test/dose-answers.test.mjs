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
