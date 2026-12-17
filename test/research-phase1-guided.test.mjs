import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const phase1 = require(path.join(ROOT, "research-phase1-guided.js"));
const gates = require(path.join(ROOT, "research-submission-gates.js"));

test("ES5 safety check: research-phase1-guided.js parses cleanly without ES6 syntax or em/en dashes", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-phase1-guided.js"), "utf8");
  assert.equal(/\u2013|\u2014/.test(src), false, "research-phase1-guided.js must not contain Unicode em/en dashes");
  assert.equal(/\b(?:const|let)\s+/.test(src), false, "research-phase1-guided.js must use var only (ES5)");
  assert.equal(/=>/.test(src), false, "research-phase1-guided.js must not contain arrow functions (ES5)");
  assert.doesNotThrow(() => new vm.Script(src));
});

test("Phase 1 step 1: 5-question route recommender & journal limits for all 5 types", () => {
  const rCase = phase1.recommendStudyRoute({ q1_dataSource: "single_patient", q2_comparison: "none_single_case", q3_outcomeTiming: "serial_case_days", q4_sampleSizeBand: "1", q5_goal: "journal_case_report" });
  assert.equal(rCase.routeKey, "case");
  assert.equal(rCase.journalProfile.checklistStandard, "CARE 2013 Checklist");

  const rCohort = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "exposed_vs_unexposed_followup", q3_outcomeTiming: "longitudinal_12m", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "journal_cohort" });
  assert.equal(rCohort.routeKey, "cohort");
  assert.equal(rCohort.journalProfile.maxMainWords, 4500);

  const rCc = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cases_vs_matched_controls", q3_outcomeTiming: "retrospective_pair", q4_sampleSizeBand: "20_to_100_pairs", q5_goal: "journal_case_control" });
  assert.equal(rCc.routeKey, "case-control");
  assert.equal(rCc.journalProfile.checklistStandard, "STROBE Case-Control Checklist");

  const rSr = phase1.recommendStudyRoute({ q1_dataSource: "published_papers", q2_comparison: "pooled_trials", q3_outcomeTiming: "systematic_literature", q4_sampleSizeBand: "multi_study", q5_goal: "journal_sr" });
  assert.equal(rSr.routeKey, "sr");
  assert.equal(rSr.journalProfile.checklistStandard, "PRISMA 2020 Checklist");

  const rThesis = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "pg_thesis" });
  assert.equal(rThesis.routeKey, "thesis");
  assert.equal(rThesis.journalProfile.minReferences, 30);

  const badLim = phase1.checkJournalLimits({ mainWords: 5800, abstractWords: 280, referencesCount: 99 }, rCohort.journalProfile, { title: "Cohort" });
  assert.equal(badLim.withinLimits, false);
  assert.ok(badLim.issues.some((i) => i.code === "journal_limit_exceeded"));
  assert.equal(gates.checkGuidanceQuality(badLim.issues.map((i) => i.guidance)).length, 0);
});

test("Phase 1 step 2: ethics field extraction, signed declarations, and identity validation", () => {
  const ext = phase1.extractEthicsLetterFields("Approved by Institutional Ethics Committee of Kasturba Medical College (Ref: IEC/KMC/2024/418 dated 22/08/2024).");
  assert.equal(ext.hasExtractableText, true);
  assert.equal(ext.extractedIecNumber, "IEC/KMC/2024/418");
  assert.equal(ext.extractedDate, "22/08/2024");
  assert.equal(ext.isWaiver, false);

  const unsignedCheck = phase1.validateSignedDeclarations({ funding: { statement: "None", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" } }, { title: "Study A" });
  assert.equal(unsignedCheck.ok, false);
  assert.equal(unsignedCheck.issues[0].code, "unsigned_declarations");
  assert.equal(gates.checkGuidanceQuality([unsignedCheck.issues[0].guidance]).length, 0);

  const allSigned = {
    funding: { statement: "None", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    coi: { statement: "None declared", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    credit: { statement: "Conceptualization and analysis by authors", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    dataAvailability: { statement: "De-identified data available in supplement", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    aiUse: { statement: "Formatting assistance verified by authors", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" }
  };
  assert.equal(phase1.validateSignedDeclarations(allSigned).ok, true);

  const idMismatch = phase1.validateIdentityEthicsConsent({
    title: "Cohort Study",
    studyType: "cohort",
    authorsText: "Dr. Priya Natarajan, MD",
    affiliations: "Dept of Nephrology, CMC Vellore",
    correspondingEmail: "priya.natarajan@cmcvellore.ac.in",
    hasEthicsOrWaiver: true,
    expectedIecNumber: "IEC/CMC/2024/111",
    ethicsText: "Approval Ref: IEC/CMC/2023/999 dated 01/05/2023 from CMC Vellore.",
    hasConsent: true,
    declarations: allSigned
  });
  assert.equal(idMismatch.ok, false);
  assert.ok(idMismatch.issues.some((i) => i.code === "ethics_extraction_mismatch"));
});

test("Phase 1 step 3: dataset pipeline validation & plain-English Bad News Early screen", () => {
  const cleanCohortCsv = [
    "id,arm,age,egfr,event,person_years",
    "C1,pathway,56,42.1,0,1.0",
    "C2,pathway,61,39.5,1,0.8",
    "C3,usual,58,41.0,1,0.9",
    "C4,usual,63,37.2,0,1.0",
    "C5,pathway,54,44.3,0,1.0"
  ].join("\n");
  const okRes = phase1.validateDatasetPipeline("cohort", cleanCohortCsv);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.duplicateCount, 0);
  assert.equal(okRes.impossibleValues.length, 0);

  const badCohortCsv = [
    "id,arm,age,hba1c,event,start_date,end_date,empty_col",
    "C1,pathway,145,8.2,0,2025-05-01,2025-01-01,",
    "C1,usual,58,40.0,2,2025-02-01,2025-06-01,",
    "C3,pathway,55,7.0,0,2025-02-01,2025-06-01,",
    "C4,usual,60,7.5,1,2025-02-01,2025-06-01,",
    "C5,pathway,62,8.1,0,2025-02-01,2025-06-01,"
  ].join("\n");
  const badRes = phase1.validateDatasetPipeline("cohort", badCohortCsv, { context: { title: "Bad Cohort" } });
  assert.equal(badRes.ok, false);
  assert.equal(badRes.duplicateCount, 1);
  assert.ok(badRes.impossibleValues.length >= 2);
  assert.ok(badRes.dateIssues.length >= 1);
  assert.ok(badRes.eventCountIssues.length >= 1);
  assert.ok(badRes.issues.every((i) => i.code === "dataset_validation_failed" && i.guidance && i.guidance.exactNextStep));

  const badNews = phase1.buildPlainEnglishResults("sr", {
    kTrials: 5,
    totalParticipants: 207499,
    pooledRr: "0.354",
    ciLo: "0.145",
    ciHi: "0.865",
    hksjCiLo: "0.099",
    hksjCiHi: "1.264",
    hksjP: "0.085",
    piLo: "0.012",
    piHi: "10.541",
    i2: "96.5"
  }, okRes);
  assert.equal(badNews.hasBadNews, true);
  assert.ok(badNews.badNewsSignals.some((s) => s.code === "estimator_sensitive_null_hksj"));
  assert.ok(badNews.badNewsSignals.some((s) => s.code === "extreme_heterogeneity"));
  assert.equal(badNews.options.length, 3);

  const amberGate = phase1.evaluatePhase1Readiness({
    plainEnglishResults: badNews,
    datasetValidation: okRes
  });
  assert.equal(amberGate.light, "AMBER");
  assert.equal(amberGate.submissionBlocked, false);
  assert.ok(amberGate.amber.length >= 2);
});
