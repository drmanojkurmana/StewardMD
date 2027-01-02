// test/interaction-statin-inhibitors.test.mjs - the 2027-01-02 checker update retired the broad
// statin + macrolide/azole rule, and these pairs then gave no warning. Each is stated in a US label.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const at = (f) => new URL("../" + f, import.meta.url);
globalThis.window = {};
for (const f of ["interaction-rules.js", "interactions.js"]) new Function(fs.readFileSync(at(f), "utf8"))();
const check = (a, b) => window.INTERACTIONS.checkInteractions([typeof a === "string" ? { generic: a } : a, { generic: b }]);
const worst = (a, b) => ["critical", "major", "moderate", "minor", "monitor"].find((k) => (check(a, b)[k] || []).length) || "nothing";

const PAIRS = [
  ["simvastatin", "erythromycin", "critical"], ["simvastatin", "ciclosporin", "critical"], ["simvastatin", "fluconazole", "major"],
  ["lovastatin", "erythromycin", "critical"], ["lovastatin", "ciclosporin", "major"], ["lovastatin", "fluconazole", "major"],
  ["atorvastatin", "erythromycin", "major"], ["atorvastatin", "ciclosporin", "major"], ["atorvastatin", "fluconazole", "major"],
  ["pitavastatin", "ciclosporin", "critical"], ["pravastatin", "ciclosporin", "major"],
  ["fluvastatin", "ciclosporin", "major"], ["fluvastatin", "fluconazole", "major"],
  ["simvastatin", "ticagrelor", "major"], ["lovastatin", "ticagrelor", "major"],
];
test("statins with erythromycin, ciclosporin, fluconazole or ticagrelor warn, in either order", () => {
  for (const [a, b, level] of PAIRS) { assert.equal(worst(a, b), level, a + " + " + b); assert.equal(worst(b, a), level, b + " + " + a); }
});
test("both spellings of ciclosporin warn", () => {
  for (const [a, b, level] of PAIRS) if (b === "ciclosporin") assert.equal(worst(a, "cyclosporine"), level, a);
});
test("one card per pair, not two", () => {
  for (const [a, b] of PAIRS) { const r = check(a, b); assert.equal(["critical", "major", "moderate", "minor"].reduce((n, k) => n + (r[k] || []).length, 0), 1, a + " + " + b); }
});
test("a simvastatin dose within the ticagrelor cap is only a minor note", () => {
  assert.equal(worst({ generic: "simvastatin", strength: 20, unit: "mg" }, "ticagrelor"), "minor");
  assert.equal(worst({ generic: "simvastatin", strength: 80, unit: "mg" }, "ticagrelor"), "major");
});
test("statins that do not interact stay quiet", () => {
  for (const [a, b] of [["rosuvastatin", "fluconazole"], ["pravastatin", "fluconazole"], ["simvastatin", "azithromycin"], ["atorvastatin", "paracetamol"]]) assert.equal(worst(a, b), "nothing", a + " + " + b);
});
