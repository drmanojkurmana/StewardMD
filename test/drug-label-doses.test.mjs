// Owner 2026-12-18: doses come from the drug label, the user is told so in small print, and the drug list and the calculator must agree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const LIST = Function("return [" + read("drugs.js").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")();
const get = (n) => LIST.find((d) => d.generic.startsWith(n));

test("every drug has a dose, with one source, and the checked answers of 2026-12-19 hold", () => {
  for (const d of LIST) { assert.ok(d.dose, d.generic); assert.ok(!(d.label && d.checked), d.generic); if (d.more || d.guide) assert.ok(d.label || d.checked, d.generic); }
  assert.equal(LIST.filter((d) => d.checked).length, 59);
  const has = { Metoclopramide: /Max 30 mg\/day/, Morphine: /^2\.5–5 mg slow IV/, "Noradrenaline": /0\.05–0\.5 mcg\/kg\/min/, Tirzepatide: /7\.5, 10, 12\.5, max 15/, "Calcium gluconate": /30 mL of 10%/,
    Zolbetuximab: /400 mg\/m² q2w/, Methotrexate: /once WEEKLY/, Heparin: /^80 units\/kg/, Adrenaline: /^Cardiac arrest: 1 mg/, Cefiderocol: /CrCl 15–29: 1 g/ };
  for (const n in has) assert.match(get(n).dose, has[n], n);
  assert.doesNotMatch(get("Metoclopramide").dose, /four times/); assert.doesNotMatch(get("Morphine").dose, /mg\/kg/); assert.match(get("Haloperidol").more, /Avoid IV/);
});
test("a drug whose only label is another product keeps its usual dose and is not called a label dose", () => {
  for (const n of ["Aspirin", "Salbutamol", "Ipratropium", "Insulin (Regular)", "Spironolactone", "Diclofenac", "Tramadol", "Chlorpheniramine"]) assert.ok(!get(n).label, n);
  assert.match(get("Aspirin").dose, /75–150 mg/);
});
test("the calculator prints the list's own line, with its source, for adults only", () => {
  const src = read("dose-calc.js"), a = src.indexOf("  function wardEntry(x)"), b = src.indexOf("  function footText(x)");
  const RULES = JSON.parse(gunzipSync(readFileSync(new URL("../data/dose-rules.json.gz", import.meta.url)))).drugs;
  const x = RULES.find((d) => d.n === "Levetiracetam");
  const line = new Function("G", "esc", "findDrug", src.slice(a, b) + "return wardLine")({ MEDDRUGS: { _list: LIST } }, String, (n) => RULES.find((d) => d.n === n));
  const h = line(x, { derived: { ageY: 40 } });
  assert.ok(h.includes(get("Levetiracetam").dose)); assert.match(h, /Ward dose, checked against the US FDA label and guidelines/); assert.match(h, /Guideline use, not on the label:<\/b> Status epilepticus, second line: 60 mg\/kg/);
  assert.equal(line(x, { derived: { ageY: 6 } }), "");
  assert.ok(x.lb, "the monograph's label source is shipped");
});
test("an ICU order is never filled with 1 mg from 1 mg/kg, or with one of several uses", () => {
  const src = read("icu.js"), a = src.indexOf("  function txParseDose(str)"), b = src.indexOf("  function txAuthorName()");
  const p = new Function(src.slice(a, b) + "return txParseDose")();
  for (const n of ["Enoxaparin", "Levothyroxine", "Adrenaline", "Noradrenaline", "Digoxin", "Lorazepam", "Phenytoin"]) assert.deepEqual(p(get(n).dose), { dose: "", route: "", freq: "" }, n);
  assert.deepEqual(p("40 mg IV/PO once daily."), { dose: "40 mg", route: "IV", freq: "OD" });
});
