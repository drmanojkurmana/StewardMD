/* test/maik-cite.test.mjs — tests for functions/_maik_cite.js */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  splitCited,
  vetoReason,
  strictMatch,
  checkCitations,
  evidenceStrength,
  answerStrength
} = await import(new URL("../functions/_maik_cite.js", import.meta.url));

const CASES = JSON.parse(readFileSync(new URL("./maik-eval/cite-cases.json", import.meta.url), "utf8"));

function runCase(c) {
  const md = c.cited ? (c.sentence + " [1]") : c.sentence;
  const res = checkCitations(md, [{ id: 1, title: "Synthetic note", passages: [{ text: c.passage }] }]);
  const row = res.sentences[0];
  const reason = vetoReason(c.sentence, c.passage);
  return { row, reason };
}

test("cite-cases.json: zero reject leaks and >=90% ok-with-marker supported (dev and held separate)", () => {
  const stats = {
    dev: { okCited: 0, okCitedPass: 0, okUncited: 0, okUncitedPass: 0, rej: 0, rejBlocked: 0, wrongConflict: 0, rejConflict: 0, misses: [] },
    held: { okCited: 0, okCitedPass: 0, okUncited: 0, okUncitedPass: 0, rej: 0, rejBlocked: 0, wrongConflict: 0, rejConflict: 0, misses: [] }
  };

  for (const c of CASES) {
    const s = stats[c.split];
    const { row, reason } = runCase(c);
    if (c.expect === "reject") {
      s.rej++;
      if (row.status === "conflict") s.rejConflict++;
      if (!row.supported) s.rejBlocked++;
      else s.misses.push({ id: c.id, expect: "reject", status: row.status, reason, why: c.why, sentence: c.sentence });
    } else if (c.cited) {
      s.okCited++;
      if (row.status === "conflict") s.wrongConflict++;
      if (row.supported) s.okCitedPass++;
      else s.misses.push({ id: c.id, expect: "ok(cited)", status: row.status, reason, why: c.why, sentence: c.sentence });
    } else {
      s.okUncited++;
      if (row.status === "conflict") s.wrongConflict++;
      if (row.supported) s.okUncitedPass++;
      else s.misses.push({ id: c.id, expect: "ok(uncited)", status: row.status, reason, why: c.why, sentence: c.sentence });
    }
  }

  for (const split of ["dev", "held"]) {
    const s = stats[split];
    const okPct = s.okCited ? ((s.okCitedPass / s.okCited) * 100).toFixed(1) : "n/a";
    console.log(`[${split}] reject blocked: ${s.rejBlocked}/${s.rej} (conflict: ${s.rejConflict}) | ok(cited) supported: ${s.okCitedPass}/${s.okCited} (${okPct}%) | ok(uncited) matched: ${s.okUncitedPass}/${s.okUncited} | wrong conflict: ${s.wrongConflict}`);
    for (const m of s.misses) {
      console.log(`  MISS [${split}] ${m.id} (${m.expect}) status=${m.status} veto=${m.reason} — ${m.why}`);
    }
  }

  assert.equal(stats.dev.rejBlocked, stats.dev.rej, "Every dev reject case must have supported === false");
  assert.equal(stats.held.rejBlocked, stats.held.rej, "Every held reject case must have supported === false");
  assert.ok(stats.dev.okCitedPass / stats.dev.okCited >= 0.9, `Dev ok(cited) rate below 90%: ${stats.dev.okCitedPass}/${stats.dev.okCited}`);
  assert.ok(stats.held.okCitedPass / stats.held.okCited >= 0.9, `Held ok(cited) rate below 90%: ${stats.held.okCitedPass}/${stats.held.okCited}`);
});

test("splitCited: skips chrome, keeps markers after period, parses table rows with headers", () => {
  const md = [
    "# Treatment Plan",
    "**Assumed:** adult with normal renal function.",
    "---",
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

test("vetoReason: unit normalisation, drug swap, route, polarity, years ignored", () => {
  // Equivalent forms pass.
  assert.equal(vetoReason("Give ceftriaxone 1000 mg IV bd per the 2024 guideline.", "Administer ceftriaxone 1 g intravenously twice daily."), null);
  assert.equal(vetoReason("Check glucose hourly and K+ every 2-4 hours.", "Monitor blood glucose every hour and potassium 2 to 4 hourly."), null);
  assert.equal(vetoReason("Start insulin at 0.1 U/kg/h when K+ is 4.0 mEq/L.", "Give insulin 0.1 units/kg/hr once serum potassium is 4.0 mmol/L."), null);
  assert.equal(vetoReason("Give paracetamol 15 mg/kg PO.", "Use paracetamol 10-20 mg/kg orally."), null);
  assert.equal(vetoReason("Do not start insulin until K+ is above 3.3 mmol/L.", "If serum potassium is below 3.3 mmol/L, withhold insulin."), null);

  // Vetoes.
  assert.equal(vetoReason("Start insulin even if potassium is 2.8 mmol/L.", "If potassium is below 3.3 mmol/L, withhold insulin."), "polarity");
  assert.equal(vetoReason("Severe hypocalcaemia is calcium below 1.9 mEq/L.", "Severe hypocalcaemia is calcium below 1.9 mmol/L."), "number");
  assert.equal(vetoReason("Give aspirin 600 mg PO and clopidogrel 300 mg PO.", "Give aspirin 300 mg PO and clopidogrel 600 mg PO."), "number");
  assert.equal(vetoReason("Give cefotaxime 2 g IV once daily.", "Give ceftriaxone 2 g IV once daily."), "drug");
  assert.equal(vetoReason("Give amiodarone 150 mg PO.", "Give amiodarone 150 mg IV."), "route");
  assert.equal(vetoReason("Do not avoid insulin unless not below 3.3 mmol/L.", "Withhold insulin if potassium is below 3.3 mmol/L."), "polarity");
});

test("strictMatch: requires no veto, a matched checkable fact, and >=50% clinical term overlap", () => {
  assert.equal(
    strictMatch("Give dexamethasone 0.6 mg/kg PO for croup.", "Administer oral dexamethasone 0.6 mg/kg for moderate croup in children."),
    true
  );
  // Plain teaching sentence without drug or number fails strictMatch.
  assert.equal(
    strictMatch("Early recognition improves outcomes in critical illness.", "Early recognition improves outcomes in critical illness."),
    false
  );
  // Low clinical term overlap fails strictMatch even with shared drug.
  assert.equal(
    strictMatch("Aspirin prevents colorectal polyps during long-term surveillance.", "Give aspirin 300 mg orally for acute coronary syndrome."),
    false
  );
  // Veto always blocks strictMatch.
  assert.equal(
    strictMatch("Give dexamethasone 6 mg/kg PO for croup.", "Administer oral dexamethasone 0.6 mg/kg for moderate croup in children."),
    false
  );
});

test("checkCitations: statuses, unknown/empty sources, warn rules, max 3 sorted ids, field passthrough", () => {
  const sources = [
    { id: 1, title: "Source One", url: "https://example.test/1", custom: "keep-me", passages: [{ text: "Give aspirin 300 mg orally for acute coronary syndrome." }] },
    { id: 2, title: "Empty Source", passages: [] },
    { id: 3, title: "Source Three", passages: [{ text: "Aspirin 300 mg PO single dose plus clopidogrel 600 mg PO for acute coronary syndrome." }] },
    { id: 4, title: "Source Four", passages: [{ text: "Give aspirin 300 mg PO in ACS." }] },
    { id: 5, title: "Source Five", passages: [{ text: "Aspirin 300 mg PO is used in acute coronary syndrome." }] }
  ];

  const md = [
    "Give aspirin 300 mg PO for acute coronary syndrome. [1, 3, 4, 5]",
    "Give aspirin 300 mg PO in acute coronary syndrome. [99, 2]",
    "Give aspirin 3000 mg PO for acute coronary syndrome. [1]",
    "Sepsis is life-threatening organ dysfunction caused by a dysregulated host response.",
    "Give vancomycin 1 g IV every 12 hours."
  ].join("\n");

  const res = checkCitations(md, sources);
  assert.equal(res.sources[0].custom, "keep-me");
  assert.equal(res.sources[0].url, "https://example.test/1");

  // 1. Model cited 4 valid sources -> capped at 3, status cited, no warn.
  assert.equal(res.sentences[0].status, "cited");
  assert.equal(res.sentences[0].supported, true);
  assert.equal(res.sentences[0].sources.length, 3);
  assert.equal(res.sentences[0].warn, false);

  // 2. Model cited unknown/empty only -> markers drop, strictMatch finds surviving sources.
  assert.equal(res.sentences[1].status, "matched");
  assert.equal(res.sentences[1].supported, true);
  assert.ok(!res.sentences[1].sources.includes(99));
  assert.ok(!res.sentences[1].sources.includes(2));
  assert.equal(res.sentences[1].warn, false);

  // 3. Cited passage vetoes on number -> conflict + warn true.
  assert.equal(res.sentences[2].status, "conflict");
  assert.equal(res.sentences[2].supported, false);
  assert.equal(res.sentences[2].warn, true);

  // 4. Plain teaching sentence uncited -> warn false.
  assert.equal(res.sentences[3].status, "uncited");
  assert.equal(res.sentences[3].supported, false);
  assert.equal(res.sentences[3].warn, false);

  // 5. Uncited dose -> warn true.
  assert.equal(res.sentences[4].status, "uncited");
  assert.equal(res.sentences[4].supported, false);
  assert.equal(res.sentences[4].warn, true);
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

  // Ensure no GRADE letters appear in any label.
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
    assert.ok(st && !/\b(?:GRADE|[1-4][A-D])\b/.test(st.label));
  }

  // answerStrength counts only sources supporting >= 1 sentence and ranks StewardMD below real evidence.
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
