// "Dengue with warning signs fluid plan" got the red-flags card on the iPhone (2026-12-24): the cards hold no fluid rates, so a
// fluid question gets no card and MaiK answers from the dengue protocol page instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.KB_ENRICHMENT = { byId: { dengue: { name: "Dengue Fever", aliases: ["dengue"], source: "Test", redFlags: ["Persistent vomiting", "Mucosal bleeding"], clinicalPearls: ["Fever for 2 to 7 days"] } } };
const KB = require("../kb/ai/maik-kb.js");

test("a fluid question gets no card; a plain warning-signs question still does", () => {
  for (const q of ["Dengue with warning signs fluid plan", "dengue iv fluids rate", "dengue bolus how much", "Ringer lactate in dengue shock"]) assert.equal(KB.compose(q, null, {}), null, q);
  const pkg = { grounding: [{ diseaseId: "dengue", name: "Dengue Fever" }] };
  for (const q of ["Dengue with warning signs fluid plan", "dengue iv fluids rate"]) assert.equal(KB.compose(q, pkg, {}), null, q);
  const r = KB.compose("dengue warning signs", pkg, {});
  assert.ok(r && /Red flags in Dengue/.test(r.text), JSON.stringify(r));
});
