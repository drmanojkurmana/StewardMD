import "./helpers/json-import-attr.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("Buderer diagnosticAccuracy sample size calculates sensitivity, specificity, and dropout", () => {
  const ss = require("../research-samplesize.js");
  const res = ss.diagnosticAccuracy({
    sensitivity: 0.85,
    specificity: 0.85,
    prevalence: 0.30,
    precision: 0.05,
    alpha: 0.05,
    dropout: 0.10
  });
  assert.equal(res.ok, true);
  assert.equal(res.nSens, 654);
  assert.equal(res.nSpec, 280);
  assert.equal(res.n, 654);
  assert.equal(res.withDropout, 727);
  assert.match(res.paragraph, /Buderer/);
  assert.equal(ss.diagnosticAccuracy({ sensitivity: 1.2, specificity: 0.85, prevalence: 0.3 }).ok, false);
});

test("Diagnostic Accuracy Study routes with IEC, STARD checklist, and observational flow", () => {
  const SMD = require("../research.js");
  const proj = { studyType: "Diagnostic Accuracy Study" };
  assert.deepEqual(SMD.journeyFor(proj), ["plan", "protocol", "iec", "masterchart", "manuscript", "checklist", "ready"]);
  assert.equal(SMD.checklistFor(proj, "protocol"), "none");
  assert.equal(SMD.checklistFor(proj, "publication"), "stard");
  assert.equal(SMD.isObservationalDesign(proj), true);
  assert.equal(SMD.isObservationalDesign({ studyType: "Diagnostic Accuracy Review" }), false);
  assert.equal(SMD.checklistFor({ studyType: "Diagnostic Accuracy Review" }, "publication"), "stard");
});

test("ROC view computes LR+, LR-, and accuracy without dashes or NaN", () => {
  const stats = require("../research-stats.js");
  globalThis.SMD_RESEARCH_STATS = stats;
  const view = require("../research-roc-view.js");
  const cols = ["culture", "pct", "crp"];
  const rows = [
    ["Positive", 4.2, 42], ["Positive", 3.1, 28], ["Positive", 2.8, 35], ["Positive", 5.0, 50],
    ["Negative", 0.3, 6], ["Negative", 0.4, 8], ["Negative", 0.5, 11], ["Negative", 0.2, 5], ["Negative", 3.5, 40]
  ];
  const roc = stats.roc(rows, cols, "culture", ["pct", "crp"], { positiveLevel: "Positive" });
  const html = view.resultsHtml(roc);
  const para = view.paragraph(roc);
  const csv = view.csvRows(roc);
  assert.match(html, /LR\+/);
  assert.match(para, /LR\+/);
  assert.ok(csv[0].includes("LR+") && csv[0].includes("LR-") && csv[0].includes("Accuracy"));
  assert.ok(!/[–—]/.test(html + para));
});

test("Master Chart buildDocxTablesAndFigures generates 2x2 diagnostic accuracy table for ROC", () => {
  const win = {
    document: { createElement: () => ({ style: {} }), getElementById: () => null, head: { appendChild: () => {} }, querySelector: () => null },
    location: { origin: "https://stewardmd.in", search: "" },
    localStorage: { getItem: () => null, setItem: () => {} },
    Promise, Error, Object, Array, RegExp, String, JSON, Math, Number, Boolean,
    parseInt, parseFloat, isNaN, isFinite, setTimeout, clearTimeout
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(read("research-contracts.js"), ctx);
  vm.runInContext(read("research.js"), ctx);
  vm.runInContext(read("research-stats.js"), ctx);
  vm.runInContext(read("research-roc-view.js"), ctx);
  vm.runInContext(read("research-screen-masterchart.js"), ctx);
  const stats = win.SMD_RESEARCH_STATS;
  const cols = ["blood_culture", "pct", "crp"];
  const rows = [
    ["Positive", 4.2, 42], ["Positive", 3.1, 28], ["Positive", 2.8, 35], ["Positive", 5.0, 50],
    ["Negative", 0.3, 6], ["Negative", 0.4, 8], ["Negative", 0.5, 11], ["Negative", 0.2, 5], ["Negative", 3.5, 40]
  ];
  const roc = stats.roc(rows, cols, "blood_culture", ["pct", "crp"], { positiveLevel: "Positive" });
  const spec = win.SMD_RESEARCH.screens.masterchart._buildDocxTablesAndFigures({
    roc: {
      kind: "roc",
      outcome: "blood_culture",
      roc,
      varLabels: { blood_culture: "Blood culture", pct: "Procalcitonin", crp: "C-reactive protein" },
      varUnits: { pct: "ng/mL", crp: "mg/L" }
    }
  });
  assert.ok(spec.tables.some((t) => t.id === "roc"));
  const rocTbl = spec.tables.find((t) => t.id === "roc");
  assert.equal(rocTbl.rows.length, 2);
  assert.ok(rocTbl.headers.includes("TP / FP / FN / TN"));
  assert.ok(rocTbl.headers.includes("LR+ / LR-"));
  assert.ok(spec.figureSvgs.some((f) => f.id === "roc"));
});

test("STARD 2015 checklist auto-fills diagnostic accuracy manuscript cleanly", () => {
  const cl = JSON.parse(read("data/research-checklists/stard2015.json"));
  const RCL = require("../research-checklist.js");
  assert.equal(RCL.chooseChecklistId([{ id: "strobe" }, { id: "stard2015" }], { studyType: "Diagnostic Accuracy Study" }), "stard2015");
  const res = RCL.fill(cl, {
    project: { title: "Procalcitonin Diagnostic Accuracy Study", studyType: "Diagnostic Accuracy Study", researchQuestion: "Evaluate PCT vs blood culture." },
    protocol: { pico: { population: "Neonates", intervention: "PCT", comparison: "Blood culture", outcome: "Sensitivity and specificity" } },
    strobe: { potentiallyEligible: "264", excludedTotal: "44", includedInStudy: "220", analysed: "220" },
    manuscript: {
      title: "Procalcitonin Diagnostic Accuracy Study",
      sections: [
        { id: "abstract", heading: "Abstract", text: "**Background:** Sepsis. **Methods:** Cross-sectional ROC analysis. **Results:** AUC 0.99. **Conclusions:** Useful." },
        { id: "introduction", heading: "Introduction", text: "Neonatal sepsis requires timely diagnosis. Objective: evaluate diagnostic accuracy." },
        { id: "methods", heading: "Methods", text: "Consecutive neonates at a tertiary NICU between July and November 2026. Inclusion and exclusion criteria applied. Index test PCT and reference standard blood culture were read by blinded assessors. Youden cut-off exploratory; no indeterminate results; missing data complete-case. Sample size used Buderer formula. ROC DeLong CIs and Clopper-Pearson CIs computed." },
        { id: "results", heading: "Results", text: "264 assessed, 44 excluded, 220 analysed (Figure 1). Table 1 baseline demographics, disease severity, alternative diagnoses. Interval 0 hours. Table 2 cross-tabulation TP 64 FP 7 FN 4 TN 145, sensitivity 94.1% (95% CI 85.6 to 98.4%), specificity 95.4%. No adverse events." },
        { id: "discussion", heading: "Discussion", text: "Limitations include single-centre spectrum bias. Clinical practice triage role." },
        { id: "declarations", heading: "Declarations", text: "Ethics IEC-2026. Protocol registered and accessible. Funding: none." }
      ]
    }
  });
  assert.equal(res.counts.auto, 34);
  assert.equal(res.counts.missing, 0);
});

test("Server format-check maps Diagnostic Accuracy Study to STARD", async () => {
  const { buildFormatChecks } = await import("../functions/api/research/_format_check.js");
  assert.equal(typeof buildFormatChecks, "function");
  const checks = buildFormatChecks({
    title: "Procalcitonin Diagnostic Accuracy Study",
    sections: [
      { id: "abstract", heading: "Abstract", text: "Background: Neonatal sepsis.\nMethods: Diagnostic study.\nResults: High accuracy.\nConclusion: Useful." },
      { id: "keywords", heading: "Keywords", text: "neonatal sepsis; procalcitonin; diagnostic accuracy" },
      { id: "introduction", heading: "Introduction", text: "Rationale and objectives." },
      { id: "methods", heading: "Methods", text: "Participants and index test." },
      { id: "results", heading: "Results", text: "Sensitivity and specificity [1]." },
      { id: "discussion", heading: "Discussion", text: "Clinical implications." },
      { id: "declarations", heading: "Declarations", text: "Ethics approval obtained. Funding: none. Conflicts of interest: none. Data availability: upon request." }
    ],
    references: [{ id: "ref1", citeKey: "smith2024", authors: ["Smith A"], title: "Sepsis PCT", year: 2024 }],
    journal: { id: "bmj_open", name: "BMJ Open", wordLimits: { total: 4000, abstract: 300 }, referenceStyle: "vancouver" },
    resolvedTokens: new Set(),
    studyType: "Diagnostic Accuracy Study",
    checklist: { id: "stard", name: "STARD 2015", plain: "STARD (the diagnostic accuracy checklist)", total: 34, filled: 34 }
  });
  const clCheck = checks.find((c) => c.check === "reporting_checklist");
  assert.ok(clCheck && clCheck.status === "pass");
  const src = read("functions/api/research/_format_check.js");
  assert.match(src, /diagnostic_accuracy_study:\s*"stard"/);
});
