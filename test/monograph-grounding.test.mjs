// Every gold monograph that carries a verbatim FDA label and a `verify` block must have each dose,
// strength, rate and lab-timing number findable in that label (scripts/monograph-grounding.mjs).
// Numbers the author could not check are listed in verify.unchecked and shown in the app as unchecked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { groundingReport, tokensOf } from "../scripts/monograph-grounding.mjs";

const DIR = join(import.meta.dirname, "..", "worker", "data", "gold");
const NEW_20 = ["Abrocitinib", "Ritlecitinib", "Upadacitinib", "Deucravacitinib", "Crisaborole", "Dupilumab",
  "Tralokinumab", "Lebrikizumab", "Nemolizumab", "Tapinarof", "Ixekizumab", "Bimekizumab", "Brodalumab",
  "Spesolimab", "Certolizumab Pegol", "Guselkumab", "Risankizumab", "Tildrakizumab", "Ustekinumab", "Clascoterone"];

test("the 20 skin-drug monographs exist with label, verify and full key set", () => {
  for (const n of NEW_20) {
    const g = JSON.parse(readFileSync(join(DIR, n + ".json"), "utf8"));
    assert.ok(g.label && Object.keys(g.label).length > 3, n + " carries the verbatim label");
    assert.ok(g.verify && g.verify.src, n + " names its source");
    for (const k of ["generic", "quick", "dosage", "contra", "interactions", "se", "monitoring", "refs"]) assert.ok(k in g, n + " has " + k);
  }
});

test("every gold record with verify passes the grounding check", () => {
  const fails = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
    const g = JSON.parse(readFileSync(join(DIR, f), "utf8"));
    if (!g.verify || !g.label) continue;
    const r = groundingReport(g);
    if (r.missing && r.missing.length) fails.push(f + ": " + r.missing.join(", "));
  }
  assert.deepEqual(fails, []);
});

test("app-facing text in the new records has no em or en dash", () => {
  for (const n of NEW_20) {
    const g = JSON.parse(readFileSync(join(DIR, n + ".json"), "utf8"));
    const { label, ...rest } = g;
    assert.ok(!/[–—]/.test(JSON.stringify(rest)), n);
  }
});

test("tokensOf finds dose and timing numbers", () => {
  const t = tokensOf("100 mg once daily, then 200 mg at Week 4 over 90 minutes");
  assert.ok(t.has("100 mg") && t.has("200 mg"), [...t].join("|"));
});
