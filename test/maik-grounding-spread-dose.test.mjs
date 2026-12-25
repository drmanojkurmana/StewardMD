// "300,000 IU colecalciferol orally once": the page gives that figure in total over 6 to 10 weeks (phone model on the Mac, 2026-12-24).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const G = createRequire(import.meta.url)("../kb/ai/maik-grounding.js");
const page = (id) => { const d = JSON.parse(readFileSync(new URL("../kb/clinical-protocols/" + id + ".json", import.meta.url), "utf8")); return [d.summary].concat(...d.sections.map((s) => s.items), (d.drugs || []).map((x) => x.name + ": " + x.dose + ". " + (x.notes || ""))).join("\n"); };
const status = (answer, text) => G.groundAnswer(answer, [{ text }], "", { lexicon: ["colecalciferol", "acetylcysteine", "azithromycin", "misoprostol", "magnesium sulphate", "prednisolone"] }).claims.map((c) => c.status).filter((x) => x && x !== "meta");

test("a total spread over weeks is not one dose", () => {
  const vd = page("vitamin-d-deficiency");
  assert.deepEqual(status("- **Loading dose:** 300,000 IU colecalciferol orally once, if rapid correction is needed.", vd), ["contradicted"]);
  assert.notDeepEqual(status("- Colecalciferol 300,000 IU in total over 6 to 10 weeks.", vd), ["contradicted"]);
  assert.notDeepEqual(status("- Colecalciferol 50,000 IU once weekly for 6 weeks.", vd), ["contradicted"]);
});
test("a true single dose is kept", () => {
  assert.notDeepEqual(status("- Azithromycin 1 g orally single dose.", "Azithromycin 1 g orally single dose for chlamydia."), ["contradicted"]);
  assert.notDeepEqual(status("- Prednisolone 40 mg once daily for 5 days.", "Prednisolone 40 mg orally once daily for 5 days."), ["contradicted"]);
  assert.notDeepEqual(status("- Misoprostol 800 mcg once.", "Misoprostol 800 mcg sublingually, single dose. Do not exceed 800 mcg in total."), ["contradicted"]);
});
test("the check reads the whole page when the excerpt lost the schedule", () => {
  const excerpt = "Treat deficiency with about 300,000 IU colecalciferol loading when rapid correction is needed, then 800 to 2000 IU daily.";
  const r = G.groundAnswer("- **Loading dose:** 300,000 IU colecalciferol orally once.", [{ text: excerpt, page: page("vitamin-d-deficiency") }], "", { lexicon: ["colecalciferol"] });
  assert.equal(r.removed.length, 1); assert.doesNotMatch(r.text, /300,000/);
});
