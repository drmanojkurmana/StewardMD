/* test/maik-cite.test.mjs — tests for functions/_maik_cite.js (splitter + evidence strength) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  splitCited,
  evidenceStrength,
  answerStrength
} = await import(new URL("../functions/_maik_cite.js", import.meta.url));

const CASES = JSON.parse(readFileSync(new URL("./maik-eval/cite-cases.json", import.meta.url), "utf8"));

test("cite-cases.json preserves dev/held sets and includes lead diagnostic cases", () => {
  const splits = { dev: 0, held: 0, lead: 0 };
  for (const c of CASES) {
    assert.ok(c.passage && c.sentence && c.expect, "case must have passage, sentence, expect");
    splits[c.split] = (splits[c.split] || 0) + 1;
  }
  assert.ok(splits.dev > 0);
  assert.ok(splits.held > 0);
  assert.equal(splits.lead, 45, "21 cases from c.mjs + 24 cases from n.mjs");
});

test("splitCited skips markdown headings, label lines ending in ':', chrome, and parses tables", () => {
  const md = [
    "# Treatment Plan",
    "**Assumed:** adult with normal renal function.",
    "---",
    "2. **Symptom-Directed Therapy:**",
    "Monitoring:",
    "```js",
    "const dose = 500;",
    "```",
    "Give aspirin 300 mg orally as a loading dose. [1] Add clopidogrel 600 mg orally.[1][2]",
    "Monitor bleeding and renal function [1, 3].",
    "",
    "| Drug | Dose | Route |",
    "| --- | --- | --- |",
    "| Aspirin | 300 mg | PO [1] |",
    "| Clopidogrel | 600 mg | PO [2, 3] |",
    "",
    "This is an evidence summary, not a substitute for clinical judgment.",
    "@@FOLLOWUP: What if aspirin is contraindicated? | Check renal dosing @@"
  ].join("\n");

  const units = splitCited(md);
  assert.equal(units.length, 5);
  assert.deepEqual(units[0], { text: "Give aspirin 300 mg orally as a loading dose.", cites: [1], kind: "sentence" });
  assert.deepEqual(units[1], { text: "Add clopidogrel 600 mg orally.", cites: [1, 2], kind: "sentence" });
  assert.deepEqual(units[2], { text: "Monitor bleeding and renal function.", cites: [1, 3], kind: "sentence" });
  assert.deepEqual(units[3], { text: "Drug: Aspirin; Dose: 300 mg; Route: PO", cites: [1], kind: "row" });
  assert.deepEqual(units[4], { text: "Drug: Clopidogrel; Dose: 600 mg; Route: PO", cites: [2, 3], kind: "row" });
});

test("evidenceStrength and answerStrength: pubtype, WHO case-sensitivity, StewardMD null level, no GRADE", () => {
  assert.deepEqual(evidenceStrength({ title: "WHO consolidated guidelines on TB", pubTypes: [] }), { level: 1, label: "Guideline" });
  assert.equal(evidenceStrength({ title: "Outcomes in patients who received early antibiotics", pubTypes: [] }), null);
  assert.deepEqual(evidenceStrength({ title: "Sepsis outcomes", pubtype: "Meta-Analysis" }), { level: 1, label: "Meta-analysis" });
  assert.deepEqual(evidenceStrength({ title: "Fluid therapy", pubTypes: ["Systematic Review"] }), { level: 1, label: "Systematic review" });
  assert.deepEqual(evidenceStrength({ title: "Early fluid trial", pubTypes: ["Randomized Controlled Trial"] }), { level: 2, label: "Randomised trial" });
  assert.deepEqual(evidenceStrength({ title: "ICU cohort", pubTypes: ["Observational Study"] }), { level: 3, label: "Observational study" });
  assert.deepEqual(evidenceStrength({ title: "Fluid overview", pubTypes: ["Review"] }), { level: 4, label: "Review" });
  assert.deepEqual(evidenceStrength({ title: "Rare adverse event", pubTypes: ["Case Reports"] }), { level: 5, label: "Case report" });
  assert.deepEqual(evidenceStrength({ title: "StewardMD Knowledge Base", pubTypes: [] }), { level: null, label: "StewardMD Knowledge Base" });
  assert.equal(evidenceStrength({ title: "Untitled note" }), null);

  for (const s of [
    { title: "WHO guideline" },
    { title: "Meta", pubtype: "Meta-analysis" },
    { title: "SR", pubtype: "Systematic review" },
    { title: "RCT", pubtype: "Randomized controlled trial" },
    { title: "Obs", pubtype: "Cohort study" },
    { title: "Rev", pubtype: "Review" },
    { title: "CR", pubtype: "Case report" },
    { title: "StewardMD Drug Index" }
  ]) {
    const st = evidenceStrength(s);
    assert.ok(st && !/\b(?:GRADE|[1-4][A-D]|proven)\b/i.test(st.label));
  }

  const ans = answerStrength({
    sentences: [
      { text: "A", sources: [2], supported: true },
      { text: "B", sources: [3], supported: true },
      { text: "C", sources: [1], supported: false }
    ],
    sources: [
      { id: 1, title: "WHO guideline", pubTypes: ["Practice Guideline"] },
      { id: 2, title: "StewardMD Knowledge Base" },
      { id: 3, title: "Trial", pubTypes: ["Randomized Controlled Trial"] }
    ]
  });
  assert.deepEqual(ans, {
    label: "Randomised trial",
    counts: { "StewardMD Knowledge Base": 1, "Randomised trial": 1 }
  });
  assert.equal(answerStrength({ sentences: [{ text: "A", sources: [], supported: false }], sources: [] }), null);
});
