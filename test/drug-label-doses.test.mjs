// Owner 2026-12-18: doses come from the drug label, the user is told so in small print, and the drug list and the calculator must agree.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const LIST = Function("return [" + read("drugs.js").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")();
const get = (n) => LIST.find((d) => d.generic.startsWith(n));

test("every drug has a dose; off-label uses sit on their own line", () => {
  for (const d of LIST) { assert.ok(d.dose, d.generic); if (d.guide) assert.equal(d.label, 1, d.generic + ": a guideline line needs a label dose above it"); }
  assert.match(get("Adrenaline").guide, /Cardiac arrest: 1 mg IV/); assert.doesNotMatch(get("Adrenaline").dose, /arrest/i);
  assert.match(get("Phenytoin").dose, /10–15 mg\/kg/);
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
  assert.ok(h.includes(get("Levetiracetam").dose)); assert.match(h, /From the US FDA drug label/); assert.match(h, /Guideline use, not on the label:<\/b> Status epilepticus: 60 mg\/kg/);
  assert.equal(line(x, { derived: { ageY: 6 } }), "");
  assert.ok(x.lb, "the monograph's label source is shipped");
});
test("an ICU order is never filled with 1 mg from 1 mg/kg, or with one of several uses", () => {
  const src = read("icu.js"), a = src.indexOf("  function txParseDose(str)"), b = src.indexOf("  function txAuthorName()");
  const p = new Function(src.slice(a, b) + "return txParseDose")();
  for (const n of ["Enoxaparin", "Levothyroxine", "Adrenaline", "Noradrenaline", "Digoxin", "Lorazepam", "Phenytoin"]) assert.deepEqual(p(get(n).dose), { dose: "", route: "", freq: "" }, n);
  assert.deepEqual(p("40 mg IV/PO once daily."), { dose: "40 mg", route: "IV", freq: "OD" });
});
