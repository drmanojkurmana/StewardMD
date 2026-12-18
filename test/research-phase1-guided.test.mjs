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
  assert.equal(rCohort.journalProfile.journalName, "JAMA Network Open");
  assert.equal(rCohort.journalProfile.maxMainWords, 3000);
  assert.ok(/^https:\/\//.test(rCohort.journalProfile.sourceUrl));

  const rCc = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cases_vs_matched_controls", q3_outcomeTiming: "retrospective_pair", q4_sampleSizeBand: "20_to_100_pairs", q5_goal: "journal_case_control" });
  assert.equal(rCc.routeKey, "case-control");
  assert.equal(rCc.journalProfile.journalName, "BMJ Open");
  assert.equal(rCc.journalProfile.checklistStandard, "STROBE Case-Control Checklist");

  const rSr = phase1.recommendStudyRoute({ q1_dataSource: "published_papers", q2_comparison: "pooled_trials", q3_outcomeTiming: "systematic_literature", q4_sampleSizeBand: "multi_study", q5_goal: "journal_sr" });
  assert.equal(rSr.routeKey, "sr");
  assert.equal(rSr.journalProfile.journalName, "The BMJ");
  assert.equal(rSr.journalProfile.checklistStandard, "PRISMA 2020 Checklist");

  const rThesis = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "pg_thesis" });
  assert.equal(rThesis.routeKey, "thesis");
  assert.equal(rThesis.journalProfile.minReferences, null);

  const okLim = phase1.checkJournalLimits({ mainWords: 2200, abstractWords: 280, referencesCount: 14, tablesCount: 2, figuresCount: 2 }, rCohort.journalProfile, { title: "Cohort" });
  assert.equal(okLim.withinLimits, true);
  assert.equal(okLim.actualMetrics.tablesAndFiguresCount, 4);
  assert.equal(phase1.checkJournalProfileSourcing(rCohort.journalProfile, okLim).length, 0);

  const badLim = phase1.checkJournalLimits({ mainWords: 5800, abstractWords: 280, referencesCount: 99, tablesCount: 4, figuresCount: 4 }, rCohort.journalProfile, { title: "Cohort" });
  assert.equal(badLim.withinLimits, false);
  assert.ok(badLim.issues.some((i) => i.code === "journal_limit_exceeded"));
  assert.equal(gates.checkGuidanceQuality(badLim.issues.map((i) => i.guidance)).length, 0);

  const unsourcedErrs = phase1.checkJournalProfileSourcing({ profileId: "jama_generic", journalName: "Generic / Invented Journal", isGenericTemplate: false }, null, { title: "X" });
  assert.ok(unsourcedErrs.some((e) => e.code === "unsourced_journal_profile"));

  // Ambiguous / conflicting intake answers must request clarification, never silently misroute
  const amb1 = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q5_goal: "journal_cohort" });
  assert.equal(amb1.needsClarification, true);
  assert.equal(amb1.routeKey, null);
  assert.ok(amb1.candidateRoutes.length >= 2);
  assert.ok(amb1.issues.some((i) => i.code === "ambiguous_study_route"));

  const amb2 = phase1.recommendStudyRoute({ q1_dataSource: "single_patient", q2_comparison: "none_single_case", q4_sampleSizeBand: "1", q5_goal: "pg_thesis" });
  assert.equal(amb2.needsClarification, true);
  assert.ok(amb2.candidateRoutes.some((c) => c.routeKey === "case"));

  const amb3 = phase1.recommendStudyRoute({ q1_dataSource: "published_papers", q2_comparison: "none_single_case", q5_goal: "journal_sr", picoDefined: false });
  assert.equal(amb3.needsClarification, true);
  assert.ok(amb3.issues.every((i) => i.guidance && i.guidance.exactNextStep));
});

test("Phase 1 step 2: ethics field extraction, waiver confirmation, distinct declaration signing, and identity validation", () => {
  const ext = phase1.extractEthicsLetterFields("Approved by Institutional Ethics Committee of Kasturba Medical College (Ref: IEC/KMC/2024/418 dated 22/08/2024).");
  assert.equal(ext.hasExtractableText, true);
  assert.equal(ext.extractedIecNumber, "IEC/KMC/2024/418");
  assert.equal(ext.extractedDate, "22/08/2024");
  assert.equal(ext.isWaiver, false);

  const unsignedCheck = phase1.validateSignedDeclarations({ funding: { statement: "None", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" } }, { title: "Study A" });
  assert.equal(unsignedCheck.ok, false);
  assert.equal(unsignedCheck.issues[0].code, "unsigned_declarations");
  assert.equal(gates.checkGuidanceQuality([unsignedCheck.issues[0].guidance]).length, 0);

  // Same-millisecond batch signing must be caught as batch_signed_declarations
  const batchSigned = {
    funding: { statement: "None", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    coi: { statement: "None declared", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    credit: { statement: "Conceptualization and analysis by authors", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    dataAvailability: { statement: "De-identified data available in supplement", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" },
    aiUse: { statement: "Formatting assistance verified by authors", confirmedByUser: true, signedAt: "2026-12-17T08:00:00Z" }
  };
  const batchRes = phase1.validateSignedDeclarations(batchSigned, { title: "Study A" });
  assert.equal(batchRes.ok, false);
  assert.ok(batchRes.issues.some((i) => i.code === "batch_signed_declarations"));

  // Distinct timestamps + explicit signer provenance passes
  const distinctSigned = {
    funding: { statement: "None", confirmedByUser: true, signedAt: "2026-12-17T08:00:10Z" },
    coi: { statement: "None declared", confirmedByUser: true, signedAt: "2026-12-17T08:00:24Z" },
    credit: { statement: "Conceptualization and analysis by authors", confirmedByUser: true, signedAt: "2026-12-17T08:00:43Z" },
    dataAvailability: { statement: "De-identified data available in supplement", confirmedByUser: true, signedAt: "2026-12-17T08:01:02Z" },
    aiUse: { statement: "Formatting assistance verified by authors", confirmedByUser: true, signedAt: "2026-12-17T08:01:21Z" }
  };
  const signingMeta = { signerIdentity: "Dr. Priya Natarajan <priya@cmcvellore.ac.in>", sessionId: "sess_01", signingProvenanceMode: "QA_SIMULATED_AUTHENTICATED_SESSION" };
  const okSign = phase1.validateSignedDeclarations(distinctSigned, { title: "Study A" }, signingMeta);
  assert.equal(okSign.ok, true);
  assert.equal(okSign.distinctTimestamps, true);
  assert.equal(okSign.minGapSec, 14);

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
    declarations: distinctSigned,
    signingMeta
  });
  assert.equal(idMismatch.ok, false);
  assert.ok(idMismatch.issues.some((i) => i.code === "ethics_extraction_mismatch"));

  // Waiver PDF with blank IEC ref/date requires explicit user extraction confirmation
  const unconfirmedWaiver = phase1.validateIdentityEthicsConsent({
    title: "Case Report",
    studyType: "case",
    authorsText: "Dr. Meera Nair, MD",
    affiliations: "Dept of Medicine, St. John's Medical College",
    correspondingEmail: "meera@sjmc.edu.in",
    hasEthicsOrWaiver: true,
    ethicsText: "Institutional Ethics Committee exemption confirmed for anonymized single-case report.",
    hasConsent: true,
    declarations: distinctSigned,
    signingMeta
  });
  assert.equal(unconfirmedWaiver.ok, false);
  assert.ok(unconfirmedWaiver.issues.some((i) => i.code === "unconfirmed_ethics_extraction"));
  assert.equal(gates.checkGuidanceQuality(unconfirmedWaiver.issues.map((i) => i.guidance)).length, 0);

  const confirmedWaiver = phase1.validateIdentityEthicsConsent({
    title: "Case Report",
    studyType: "case",
    authorsText: "Dr. Meera Nair, MD",
    affiliations: "Dept of Medicine, St. John's Medical College",
    correspondingEmail: "meera@sjmc.edu.in",
    hasEthicsOrWaiver: true,
    ethicsText: "Institutional Ethics Committee exemption confirmed for anonymized single-case report.",
    ethicsExtractionConfirmation: { confirmedByUser: true, confirmedBy: "Dr. Meera Nair", confirmedAt: "2026-12-17T08:02:00Z" },
    hasConsent: true,
    declarations: distinctSigned,
    signingMeta
  });
  assert.equal(confirmedWaiver.ok, true);
});

test("Phase 1 step 3 & 4: SSOT plain-English results without ?/%% placeholders + traffic-light sync", () => {
  const dsMod = require(path.join(ROOT, "research-dataset-engine.js"));
  const cohortCsv = [
    "id,arm,age,sex,followup_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    ...Array.from({ length: 20 }, (_, i) => `${i + 1},${i < 10 ? "pathway" : "usual"},${52 + i},${i % 2},1.0,${i % 5 === 0 ? 1 : 0},${i % 5 === 0 ? 1 : 0},0,0,0,${i < 10 ? 1 : 0},-2.1,${38 + (i % 6)},132,${i % 2}`)
  ].join("\n");
  const coRes = dsMod.computeFromDataset("cohort", cohortCsv);
  const coPe = phase1.buildPlainEnglishResults("cohort", coRes.stats, { rowCount: coRes.rowCount });
  assert.equal(phase1.checkPhase1PlaceholderLeak({ step3_plainEnglishResultsAndBadNewsEarly: coPe }).length, 0);
  assert.ok(coPe.headlinePlainEnglish.includes(String(coRes.stats.adjCiLo)) && coPe.headlinePlainEnglish.includes(String(coRes.stats.adjP)));

  const ccPe = phase1.buildPlainEnglishResults("case-control", { nPairs: 100, b: 40, c: 14, mcnemarOr: "2.86", mcnemarP: "0.001", adjOr: "2.60", adjCiLo: "1.27", adjCiHi: "5.31", adjP: "0.009" }, { rowCount: 200 });
  assert.equal(phase1.checkPhase1PlaceholderLeak({ step3_plainEnglishResultsAndBadNewsEarly: ccPe }).length, 0);
  assert.ok(ccPe.headlinePlainEnglish.includes("40 vs 14") && ccPe.headlinePlainEnglish.includes("1.27 to 5.31"));

  const srPe = phase1.buildPlainEnglishResults("sr", { kTrials: 5, totalParticipants: 207499, pooledRr: "0.35", ciLo: "0.14", ciHi: "0.87", p: "0.023", hksjCiLo: "0.10", hksjCiHi: "1.26", hksjP: "0.085", piLo: "0.01", piHi: "10.54", i2: "96.5%" }, { rowCount: 5 });
  assert.equal(phase1.checkPhase1PlaceholderLeak({ step3_plainEnglishResultsAndBadNewsEarly: srPe }).length, 0);
  assert.equal(/%%/.test(JSON.stringify(srPe)), false, "SR plain-English must never emit double percent %%");
  assert.ok(srPe.headlinePlainEnglish.includes("96.5%"));

  assert.ok(phase1.checkPhase1PlaceholderLeak({ step3_plainEnglishResultsAndBadNewsEarly: { headlinePlainEnglish: "aOR 0.41 (95% CI ? to ?, p = ?) I^2 = 96.5%%" } }).some((i) => i.code === "phase1_plain_english_placeholder_leak"));

  assert.ok(phase1.checkTrafficLightPackageSync({ readiness: "GREEN", submissionBlocked: false }, { step5_submissionReadinessTrafficLight: { light: "AMBER", submissionBlocked: false } }).some((i) => i.code === "readiness_traffic_light_mismatch"));
  assert.equal(phase1.checkTrafficLightPackageSync({ readiness: "AMBER", submissionBlocked: false }, { step5_submissionReadinessTrafficLight: { light: "AMBER", submissionBlocked: false } }).length, 0);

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
    p: "0.023",
    hksjCiLo: "0.099",
    hksjCiHi: "1.264",
    hksjP: "0.085",
    piLo: "0.012",
    piHi: "10.541",
    i2: "96.5%"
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
  assert.equal(amberGate.qaSimulatedReadiness, false);
});

test("v29 Phase 1: computeManuscriptMetrics, abstract sanity floor, sourced profiles, single-signer declarations & dumb-doctor helpers", () => {
  const sections = [
    { id: "abstract", heading: "Abstract", text: "Objectives: Evaluate clinical predictors of diabetic retinopathy among adults with type 2 diabetes mellitus attending a tertiary care ophthalmology clinic. Methods: Cross-sectional cohort of 140 consecutive patients with type 2 diabetes undergoing standardised fundus grading and multivariable logistic regression modelling. Results: Retinopathy occurred in 32.1% of patients with diabetes duration and glycated haemoglobin as independent predictors (AUROC 0.89). Conclusion: Longer diabetes duration and poorer glycaemic control strongly stratify retinopathy risk." },
    { id: "intro", heading: "1. Introduction", text: "Diabetic retinopathy remains a leading cause of preventable blindness worldwide across adult populations with type 2 diabetes." },
    { id: "methods", heading: "2. Materials and Methods", text: "Adult patients aged 18 to 75 years with type 2 diabetes mellitus were enrolled consecutively at a tertiary hospital." },
    { id: "results", heading: "3. Results", text: "Of 140 included participants, 45 had diabetic retinopathy on ETDRS grading." },
    { id: "discussion", heading: "4. Discussion", text: "Our findings align with prior South Asian cohorts demonstrating duration and HbA1c as robust predictors." }
  ];
  const metrics = phase1.computeManuscriptMetrics(sections, ["Ref 1", "Ref 2"], [{ caption: "Table 1" }], [{ caption: "Fig 1" }], "Full PDF text words");
  assert.ok(metrics.abstractWords >= 50);
  assert.ok(metrics.mainWords > 0 && metrics.mainWords < 200);
  assert.equal(metrics.referencesCount, 2);
  assert.equal(metrics.tablesCount, 1);
  assert.equal(metrics.figuresCount, 1);
  assert.equal(metrics.tablesAndFiguresCount, 2);

  // Abstract sanity floor < 50 words -> P0 abstract_extraction_suspect
  const lowAbsLim = phase1.checkJournalLimits({ mainWords: 5000, abstractWords: 2, referencesCount: 30, tablesAndFiguresCount: 4 }, phase1.loadJournalProfile("thesis"));
  assert.equal(lowAbsLim.withinLimits, false);
  assert.ok(lowAbsLim.issues.some((i) => i.code === "abstract_extraction_suspect"));

  // Sourced journal profiles have guidelineExcerptSha256 & null invented minimums
  const prof = phase1.loadJournalProfile("thesis");
  assert.equal(prof.minMainWords, null);
  assert.equal(prof.minReferences, null);
  assert.ok(prof.sourceCircularOrSection && prof.guidelineExcerpt && /^[0-9a-f]{64}$/.test(prof.guidelineExcerptSha256));

  // Per-ambiguity route recommendation with oneTapPickLabel & ambiguityType
  const amb1 = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "journal_cohort" });
  assert.equal(amb1.needsClarification, true);
  assert.equal(amb1.ambiguityType, "cross_sectional_vs_cohort");
  assert.ok(amb1.candidateRoutes.every((r) => r.oneTapPickLabel && r.plainEnglishWhenToPick));

  // One signer per declaration enforced
  const multiSign = phase1.validateSignedDeclarations({
    funding: { confirmedByUser: true, signedBy: "Dr. A, Dr. B", signedAt: "2026-12-17T06:40:00Z" },
    coi: { confirmedByUser: true, signedBy: "Dr. A", signedAt: "2026-12-17T06:41:00Z" },
    credit: { confirmedByUser: true, signedBy: "Dr. A", signedAt: "2026-12-17T06:42:00Z" },
    dataAvailability: { confirmedByUser: true, signedBy: "Dr. A", signedAt: "2026-12-17T06:43:00Z" },
    aiUse: { confirmedByUser: true, signedBy: "Dr. A", signedAt: "2026-12-17T06:44:00Z" }
  }, { title: "Cohort" }, { signerIdentity: "Dr. A and Dr. B", sessionId: "s1", signingProvenanceMode: "QA_SIMULATED_AUTHENTICATED_SESSION" });
  assert.equal(multiSign.ok, false);
  assert.ok(multiSign.issues.some((i) => i.code === "multiple_signers_in_single_declaration"));

  // Dumb-doctor messy Excel detection (no silent date/value coercion)
  const messy = phase1.ingestMessySpreadsheet([
    ["Hospital Diabetes Audit 2026"],
    ["id", "age", "sex", "sbp", "visit_date", "dose", "dose", ""],
    ["P001", "54", "M", "138", "04/05/2026", "120 mg", "120 mg", ""],
    ["P002", "61", "F", "142", "05/23/2026", "80 mg", "80 mg", ""],
    ["P003", "54", "M", "136", "23/05/2026", "120 mg", "120 mg", ""],
    ["P004", "54", "M", "138", "04/05/2026", "120 mg", "120 mg", ""]
  ].map((r) => r.join(",")).join("\n"));
  assert.equal(messy.ok, false);
  assert.ok(messy.issues.some((i) => i.code === "messy_excel_detected"));
  assert.ok(messy.issues.some((i) => i.code === "ambiguous_date_format"));
  assert.ok(messy.issues.some((i) => i.code === "duplicate_patient_different_id"));

  // Typo'd email & ORCID checksum
  const badContact = phase1.validateEmailAndOrcid("dr.ravi@gmial.con", "0000-0002-1825-0098");
  assert.equal(badContact.ok, false);
  assert.ok(badContact.issues.some((i) => i.code === "typo_email_or_orcid"));
  assert.equal(phase1.isValidOrcidChecksum("0000-0002-1825-0097"), true);

  // Photo JPG instead of PDF
  const jpgUpload = phase1.checkEthicsUploadFormat({ fileName: "IMG_20261217_iec.jpg", isRawImage: true });
  assert.equal(jpgUpload.ok, false);
  assert.ok(jpgUpload.issues.some((i) => i.code === "photo_upload_instead_of_pdf"));

  // Interrupted session resume + skipped step detection
  const resume = phase1.buildSessionResumeState({
    studyType: "cohort",
    completedSteps: ["step1_route_and_journal", "step2_authors_ethics_consent"],
    attemptedStep: "step5_readiness_and_export"
  });
  assert.equal(resume.ok, false);
  assert.equal(resume.resumeTargetStep, "step3_dataset_upload_and_stats");
  assert.ok(resume.issues.some((i) => i.code === "skipped_required_step"));
});

test("v30 Phase 1: real table/figure counts, QA-simulated readiness wording, cross_sectional route, cleanedCsv & full resume", () => {
  const sectionsWithTables = [
    { id: "abstract", heading: "Abstract", text: "Objectives: Evaluate clinical predictors of diabetic retinopathy among adults with type 2 diabetes mellitus attending a tertiary care ophthalmology clinic. Methods: Cross-sectional study of 140 consecutive patients undergoing standardised fundus grading. Results: Retinopathy occurred in 32.1% of patients. Conclusion: Duration and HbA1c stratify risk." },
    { id: "results", heading: "3. Results", text: "Table 1. Baseline characteristics.\nFigure 1. ROC curve.", table: { caption: "Table 1. Baseline" }, figure: { caption: "Figure 1. ROC" } }
  ];
  const m = phase1.computeManuscriptMetrics(sectionsWithTables, ["Ref 1"], [], [], "Table 1. Baseline characteristics\nTable 2. Multivariable model\nFigure 1. ROC curve");
  assert.equal(m.tablesCount, 2);
  assert.equal(m.figuresCount, 1);
  assert.equal(m.tablesAndFiguresCount, 3);

  const overTables = phase1.checkJournalLimits({ mainWords: 2000, abstractWords: 220, referencesCount: 15, tablesCount: 5, figuresCount: 3 }, phase1.loadJournalProfile("cohort"));
  assert.equal(overTables.withinLimits, false);
  assert.ok(overTables.issues.some((i) => i.code === "journal_limit_exceeded" && i.limitField === "tablesAndFiguresCount"));
  assert.equal(overTables.comparisons.find((c) => c.field === "abstractWords").limitType, "internal_sanity_floor_plus_journal_max");

  const qaReady = phase1.evaluatePhase1Readiness({
    identityCheck: { ok: true, issues: [] },
    signingProvenance: { signingProvenanceMode: "QA_SIMULATED_AUTHENTICATED_SESSION", signerIdentity: "Dr. A <a@b.org>", sessionId: "s1" }
  });
  assert.equal(qaReady.qaSimulatedReadiness, true);
  assert.equal(qaReady.submissionBlocked, true);
  assert.equal(qaReady.previewAllowed, true);
  assert.equal(qaReady.light, "RED");
  assert.equal(qaReady.displayLight, "RED (QA_SIMULATED)");
  assert.ok(qaReady.red.some((i) => i.code === "qa_simulated_signing_export_blocked"));
  assert.equal(qaReady.green.some((g) => /Real author identity/i.test(g)), false);
  assert.ok(qaReady.green.some((g) => /QA-SIMULATED/i.test(g)));

  const ambCross = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "journal_cohort" });
  assert.ok(ambCross.candidateRoutes.some((r) => r.routeKey === "cross_sectional"));
  assert.equal(ambCross.candidateRoutes.some((r) => r.routeKey === "thesis"), false);

  const directCross = phase1.recommendStudyRoute({ q1_dataSource: "patient_spreadsheet", q2_comparison: "cross_sectional_predictors", q3_outcomeTiming: "point_prevalence", q4_sampleSizeBand: "100_plus_cohort", q5_goal: "journal_cross_sectional" });
  assert.equal(directCross.routeKey, "cross_sectional");
  assert.equal(directCross.journalProfile.profileId, "bmj_open_cross_sectional");

  const thesisProf = phase1.loadJournalProfile("thesis");
  assert.equal(thesisProf.sourceUrl, "https://www.rguhs.ac.in/");
  assert.doesNotMatch(thesisProf.sourceCircularOrSection, /RGUHSB\/RRAC/);

  const exOrcid = phase1.validateEmailAndOrcid("dr.a@hosp.org", "0000-0002-1825-0097");
  assert.equal(exOrcid.ok, false);
  assert.ok(exOrcid.issues.some((i) => i.code === "example_or_shared_orcid"));

  const dupOrcid = phase1.validateEmailAndOrcid("dr.a@hosp.org", "", { authorOrcids: ["0000-0001-5109-3700", "0000-0001-5109-3700"] });
  assert.equal(dupOrcid.ok, false);
  assert.ok(dupOrcid.issues.some((i) => i.code === "example_or_shared_orcid"));

  const messySr = phase1.ingestMessySpreadsheet([
    ["Systematic Review Extraction Sheet"],
    ["study_id", "year", "arm_event_tx", "arm_n_tx", "arm_event_ctrl", "arm_n_ctrl", "rob2_overall", "rob2_overall", "extracted_date", ""],
    ["S01", "2020", "14 cases", "100", "28 cases", "100", "Low", "Low", "04/05/2026", ""],
    ["S02", "2021", "9 cases", "80", "21 cases", "80", "Low", "Low", "23/05/2026", ""]
  ].map((r) => r.join(",")).join("\n"), { confirmedDateFormat: "DD/MM/YYYY" });
  assert.equal(messySr.unitSuffixedCells.length, 4);
  assert.ok(messySr.cleanedCsv.includes("study_id,year,arm_event_tx,arm_n_tx,arm_event_ctrl,arm_n_ctrl,rob2_overall,extracted_date"));
  assert.ok(messySr.cleanedCsv.includes("S01,2020,14,100,28,100,Low,2026-05-04"));
  assert.ok(messySr.cleanupDiff.length >= 6);

  // v32: case-control duplicate check must not false-collide distinct pairs sharing only case_age + case_sex
  const ccMessy = phase1.ingestMessySpreadsheet([
    ["Cardiology Matched Pairs"],
    ["pair_id", "case_age", "ctrl_age", "case_sex", "ctrl_sex", "case_tfa_pct", "ctrl_tfa_pct"],
    ["P1", "55", "54", "1", "1", "4.2", "2.1"],
    ["P2", "55", "55", "1", "1", "3.8", "1.9"],
    ["P1_DUP", "55", "54", "1", "1", "4.2", "2.1"]
  ].map((r) => r.join(",")).join("\n"));
  assert.equal(ccMessy.duplicatePatientRows.length, 1);
  assert.equal(ccMessy.cleanedRowCount, 2);

  // v33: guideline capture domain must match target journal profile domain
  const bmjProf = phase1.loadJournalProfile("cross_sectional");
  const badDom = phase1.checkGuidelineCaptureDomain(bmjProf, { capturedUrl: "https://journals.plos.org/plosone/s/submission-guidelines" });
  assert.equal(badDom.ok, false);
  assert.ok(badDom.issues.some((i) => i.code === "guideline_capture_domain_mismatch"));
  const okDom = phase1.checkGuidelineCaptureDomain(bmjProf, { capturedUrl: "https://bmjopen.bmj.com/pages/authors/#research" });
  assert.equal(okDom.ok, true);

  // v34: checkGuidelineExcerptInCapture must mark 403/homepage UNVERIFIED (AMBER) and RED when strict/asserted verified
  const blocked403 = phase1.checkGuidelineExcerptInCapture(bmjProf, {
    captureStatus: "BLOCKED_BY_HTTP_403",
    capturedPlainText: "403 Forbidden Cloudflare bot check"
  });
  assert.equal(blocked403.excerptVerified, false);
  assert.equal(blocked403.limitsVerifiedStatus, "UNVERIFIED");
  assert.equal(blocked403.limitsVerifiedDate, null);
  assert.equal(blocked403.ok, true);
  assert.ok(blocked403.warnings.some((w) => w.code === "guideline_limits_unverified_check_live"));

  const strict403 = phase1.checkGuidelineExcerptInCapture(bmjProf, {
    captureStatus: "BLOCKED_BY_HTTP_403",
    capturedPlainText: "403 Forbidden",
    strictRequireVerified: true
  });
  assert.equal(strict403.ok, false);
  assert.ok(strict403.issues.some((i) => i.code === "guideline_excerpt_not_in_capture"));

  // v35: checkJournalLimits with UNVERIFIED profile must return PASS_UNVERIFIED, never plain PASS
  const unvProf = phase1.loadJournalProfile("cross_sectional");
  unvProf.limitsVerifiedStatus = "UNVERIFIED";
  unvProf.limitsVerifiedDate = null;
  const unvLim = phase1.checkJournalLimits({ mainWords: 1200, abstractWords: 200, referencesCount: 12, tablesAndFiguresCount: 2 }, unvProf);
  assert.equal(unvLim.withinLimitsStatus, "PASS_UNVERIFIED");
  assert.equal(unvLim.withinLimitsVerified, false);
  assert.ok(unvLim.withinLimitsQualifier && /UNVERIFIED/i.test(unvLim.withinLimitsQualifier));
  assert.ok(unvLim.comparisons.every((c) => c.status === "PASS_UNVERIFIED"));
  assert.ok(unvProf.excerptHashNote && /NOT live capture/i.test(unvProf.excerptHashNote));

  // v36: checkGuidelineExcerptHashConsistency & verifyUserUploadedGuidelineCapture
  const badHash = phase1.checkGuidelineExcerptHashConsistency(unvProf, {
    journalExcerptText: "Different text",
    journalExcerptSha256: "deadbeef",
    reportingExcerptText: "STROBE text",
    reportingExcerptSha256: "abcd"
  });
  assert.equal(badHash.ok, false);
  assert.ok(badHash.issues.some((i) => i.code === "guideline_excerpt_hash_mismatch"));

  const okHash = phase1.checkGuidelineExcerptHashConsistency(unvProf, {
    journalExcerptText: unvProf.guidelineExcerpt,
    journalExcerptSha256: unvProf.guidelineExcerptSha256,
    reportingExcerptText: "STROBE Statement checklist items",
    reportingExcerptSha256: "1234"
  });
  assert.equal(okHash.ok, true);

  const userUp = phase1.verifyUserUploadedGuidelineCapture(unvProf, {
    fileName: "rguhs-circular-2025.pdf",
    fileSha256: "a".repeat(64),
    extractedText: "Rajiv Gandhi University of Health Sciences dissertation guidelines: maximum 25000 words, abstract 500 words.",
    realUserUpload: true,
    provenance: { uploadedBy: "Dr. Meera Nair", sessionId: "sess_real_01", uploadedAt: "2026-12-17T09:59:00Z" },
    confirmedByUser: true,
    confirmedBy: "Dr. Meera Nair",
    confirmedAt: "2026-12-17T10:00:00Z"
  });
  assert.equal(userUp.ok, true);
  assert.equal(userUp.limitsVerifiedStatus, "VERIFIED_BY_USER_UPLOAD");
  const verLim = phase1.checkJournalLimits({ mainWords: 1200, abstractWords: 200, referencesCount: 12, tablesAndFiguresCount: 2 }, userUp.profile);
  assert.equal(verLim.withinLimitsStatus, "PASS");
  assert.equal(verLim.withinLimitsVerified, true);

  // v37: generated stub guideline upload must be rejected (UNVERIFIED + generated_guideline_stub_rejected)
  const stubUp = phase1.verifyUserUploadedGuidelineCapture(unvProf, {
    fileName: "pilot_1_rguhs_circular.pdf",
    fileSha256: "b".repeat(64),
    extractedText: "QA_GENERATED_GUIDELINE_FIXTURE RGUHS circular stub",
    isQaGeneratedStub: true,
    realUserUpload: false,
    confirmedByUser: true,
    confirmedBy: "Dr. Meera Nair",
    confirmedAt: "2026-12-17T10:00:00Z"
  });
  assert.equal(stubUp.ok, false);
  assert.equal(stubUp.limitsVerifiedStatus, "UNVERIFIED");
  assert.ok(stubUp.issues.some((i) => i.code === "generated_guideline_stub_rejected"));

  // v37: derivePilotPersonaOutcome derives RED/wouldPay=false when fixture screening is active
  const fixDerived = phase1.derivePilotPersonaOutcome([
    { stepId: 1, promptShown: "Route", messyInput: "sr", errorTriggered: false, guidanceUsed: null, completedAction: "selected_sr", timestamp: "2026-12-17T10:00:00Z", viewportWidthPx: 390 },
    { stepId: 2, promptShown: "PROSPERO", messyInput: "none", errorTriggered: true, guidanceUsed: "unverified_prospero_id_in_manuscript", completedAction: "omitted_id", timestamp: "2026-12-17T10:01:00Z", viewportWidthPx: 390 },
    { stepId: 3, promptShown: "Screen", messyInput: "fixture", errorTriggered: false, guidanceUsed: null, completedAction: "reviewed_fixture", timestamp: "2026-12-17T10:02:00Z", viewportWidthPx: 390 },
    { stepId: 4, promptShown: "Ethics", messyInput: "waiver", errorTriggered: false, guidanceUsed: null, completedAction: "confirmed", timestamp: "2026-12-17T10:03:00Z", viewportWidthPx: 390 },
    { stepId: 5, promptShown: "Sign", messyInput: "sign", errorTriggered: false, guidanceUsed: null, completedAction: "signed", timestamp: "2026-12-17T10:04:00Z", viewportWidthPx: 390 }
  ], { light: "AMBER", submissionBlocked: false, red: [], amber: [{}] }, { screeningDerivedMode: "fixture_or_unverified_screening" });
  assert.equal(fixDerived.readiness, "RED");
  assert.equal(fixDerived.submissionBlocked, true);
  assert.equal(fixDerived.wouldPay, null);

  // v38: boundPackage QA_SIMULATED forces RED + wouldPay=false even with explicit would_pay_prompt step
  const qaBoundDerived = phase1.derivePilotPersonaOutcome([
    { stepId: 1, promptShown: "Route", messyInput: "thesis", errorTriggered: false, guidanceUsed: null, completedAction: "selected", timestamp: "2026-12-17T09:04:17Z", viewportWidthPx: 390 },
    { stepId: 2, promptShown: "Ethics", messyInput: "iec", errorTriggered: false, guidanceUsed: null, completedAction: "confirmed", timestamp: "2026-12-17T09:10:42Z", viewportWidthPx: 390 },
    { stepId: 3, promptShown: "Data", messyInput: "csv", errorTriggered: false, guidanceUsed: null, completedAction: "cleaned", timestamp: "2026-12-17T09:16:11Z", viewportWidthPx: 390 },
    { stepId: 4, promptShown: "Sign", messyInput: "qa_sim", errorTriggered: false, guidanceUsed: null, completedAction: "signed", timestamp: "2026-12-17T09:22:38Z", viewportWidthPx: 390 },
    { stepId: "would_pay_prompt", explicitWouldPayStep: true, wouldPayAnswer: true, promptShown: "Would you pay for this export?", messyInput: "yes_if_unlocked", errorTriggered: false, guidanceUsed: null, completedAction: "answered_would_pay", timestamp: "2026-12-17T09:26:14Z", viewportWidthPx: 390 }
  ], { light: "AMBER", submissionBlocked: false, red: [], amber: [{}] }, { boundPackage: { readiness: "RED", submissionBlocked: true, qaSimulatedReadiness: true, signingVerificationBasis: "QA_SIMULATED_AUTHENTICATED_SESSION" } });
  assert.equal(qaBoundDerived.readiness, "RED");
  assert.equal(qaBoundDerived.submissionBlocked, true);
  assert.equal(qaBoundDerived.wouldPay, false);

  // Orchestrator: verifyManualGuidelinePaste & real per-tap >=1s signing
  const profCoh = phase1.loadJournalProfile("cohort");
  const goodPaste = phase1.verifyManualGuidelinePaste(profCoh, {
    pastedText: "Original Investigation word limit 3000 words, structured abstract max 350 words, max 5 tables and figures combined.",
    confirmedBy: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>",
    sessionId: "sess_real_tap_1",
    confirmedAt: "2026-12-17T10:00:00Z"
  });
  assert.equal(goodPaste.ok, true);
  assert.equal(goodPaste.limitsVerifiedStatus, "VERIFIED_BY_USER_UPLOAD");

  const stubPaste = phase1.verifyManualGuidelinePaste(profCoh, {
    pastedText: "QA_GENERATED_GUIDELINE_FIXTURE stub limits maximum 3000 words",
    confirmedBy: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>",
    sessionId: "sess_real_tap_1",
    confirmedAt: "2026-12-17T10:00:00Z"
  });
  assert.equal(stubPaste.ok, false);
  assert.equal(stubPaste.limitsVerifiedStatus, "UNVERIFIED");
  assert.ok(stubPaste.issues.some((i) => i.code === "generated_guideline_stub_rejected" && i.guidance));

  const shortPaste = phase1.verifyManualGuidelinePaste(profCoh, {
    pastedText: "too short",
    confirmedBy: "Dr. Kavya Deshpande",
    sessionId: "sess_real_tap_1"
  });
  assert.equal(shortPaste.ok, false);
  assert.ok(shortPaste.issues.some((i) => i.code === "generated_guideline_stub_rejected" && i.guidance));

  const validNameShortPaste = phase1.verifyUserUploadedGuidelineCapture(profCoh, {
    fileName: "cohort-manual-paste.txt",
    fileSha256: "c".repeat(64),
    extractedText: "too short",
    realUserUpload: true,
    isQaGeneratedStub: false,
    provenance: { uploadedBy: "Dr. Kavya Deshpande", sessionId: "sess_real_tap_1", uploadedAt: "2026-12-17T10:00:00Z" },
    confirmedByUser: true,
    confirmedBy: "Dr. Kavya Deshpande",
    confirmedAt: "2026-12-17T10:00:00Z"
  });
  assert.equal(validNameShortPaste.ok, false);
  assert.ok(validNameShortPaste.issues.some((i) => i.code === "guideline_excerpt_not_in_capture" && i.guidance));

  const realTapSign = phase1.validateSignedDeclarations({
    funding: { statement: "None.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:00:00.000Z" },
    coi: { statement: "None.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-17T10:00:01.350Z" },
    credit: { statement: "Both.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:00:02.900Z" },
    dataAvailability: { statement: "CSV.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-17T10:00:04.200Z" },
    aiUse: { statement: "Binding.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:00:05.800Z" }
  }, { title: "Cohort" }, {
    signerIdentity: "Dr. Kavya Deshpande <kavya@jss.edu>",
    sessionId: "rmd_sess_123",
    signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION"
  });
  assert.equal(realTapSign.ok, true);
  assert.equal(realTapSign.distinctTimestamps, true);

  // v45: Local SR screening wizard TA count, self-adjudication guard, and QA provenance honesty
  globalThis.SMD_RESEARCH = globalThis.SMD_RESEARCH || {};
  globalThis.SMD_RESEARCH.gates = require(path.join(ROOT, "research-submission-gates.js"));
  globalThis.SMD_RESEARCH.datasetEngine = require(path.join(ROOT, "research-dataset-engine.js"));
  require(path.join(ROOT, "research-screen-screening.js"));
  const scrMod = globalThis.SMD_RESEARCH.screens.screening;
  scrMod.initLocalWizard([
    { record_id: "R1", consensus_stage: "excluded_title_abstract", disagreement: "no" },
    { record_id: "R2", consensus_stage: "excluded_title_abstract", disagreement: "yes" },
    { record_id: "R3", consensus_stage: "fulltext_excluded", disagreement: "no" },
    { record_id: "R4", consensus_stage: "included", disagreement: "yes" }
  ], {
    reviewerName: "Dr. Ananya Subramanian",
    adjudicatorName: "Dr. Ananya Subramanian",
    searchExports: [{ database: "PubMed", sourceType: "database", records: [{ pmid: "1001" }, { pmid: "1002" }, { pmid: "1003" }, { pmid: "1004" }] }],
    isScriptedQaRun: true
  });
  scrMod.recordLocalDecision("R2", "excluded_title_abstract", "Off-topic");
  scrMod.recordLocalDecision("R4", "included", "");
  const selfSnap = scrMod.getLocalWizardState();
  assert.equal(selfSnap.records.find((r) => r.record_id === "R4").adjudicator_id, "");
  assert.equal(selfSnap.records.find((r) => r.record_id === "R4").single_reviewer_resolution, true);
  assert.equal(selfSnap.screeningProvenance.distinctAdjudicatorUsed, false);
  assert.equal(selfSnap.screeningProvenance.provenanceMode, "QA_SIMULATED_AUTHENTICATED_SESSION");
  assert.equal(selfSnap.screeningProvenance.isFixtureScreening, true);
  assert.equal(selfSnap.screeningProvenance.authenticatedSessionId, "");
  assert.equal(selfSnap.screeningProvenance.reviewers.some((r) => /Authenticated/i.test(r.role)), false);
  assert.match(selfSnap.screeningProvenance.requiredClinicianScope, /1 automated-only TA exclusions out of 2 total TA/);
  assert.ok((selfSnap.derivedPrisma?.recordsIdentified || 0) > 0);
  assert.equal(selfSnap.derivedPrisma?.arithmeticClosed, true);
  assert.equal(typeof selfSnap.derivedPrisma?.crossSourceDuplicatesRemoved, "number");
  assert.ok(selfSnap.derivedPrisma?.equations?.dedupCheck);

  const spacedQaDeriv = gates.deriveScreeningProvenance([
    { record_id: "R1", consensus_stage: "excluded_title_abstract", disagreement: "no" },
    { record_id: "R2", consensus_stage: "excluded_title_abstract", disagreement: "yes" },
    { record_id: "R3", consensus_stage: "fulltext_excluded", disagreement: "no" },
    { record_id: "R4", consensus_stage: "included", disagreement: "yes" }
  ], {
    isScriptedQaRun: true,
    provenanceMode: "QA_SIMULATED_AUTHENTICATED_SESSION",
    clinicianWizardEvents: [
      { record_id: "R2", timestamp: "2026-12-17T10:00:00Z" },
      { record_id: "R3", timestamp: "2026-12-17T10:00:23Z" },
      { record_id: "R4", timestamp: "2026-12-17T10:00:54Z" }
    ]
  }, "2026-12-17T09:00:00Z");
  assert.equal(spacedQaDeriv.isQaSimulated, true);
  assert.equal(spacedQaDeriv.hasAuthSession, false);
  assert.equal(spacedQaDeriv.derivedMode, "qa_simulated_wizard_events");

  // v46: Real per-author non-QA signing + completed manual guideline paste -> GREEN, while QA-simulated flips RED
  const realProf = phase1.loadJournalProfile("cohort");
  const manualPasteOk = phase1.verifyManualGuidelinePaste(realProf, {
    pastedText: "JAMA Network Open Original Investigation limits: main text maximum 3000 words, structured abstract max 350 words, up to 5 tables and figures combined.",
    confirmedBy: "Dr. Kavya Deshpande <kavya@jss.edu>",
    sessionId: "rmd_sess_real_doctor_1",
    confirmedAt: "2026-12-17T10:05:00.000Z"
  }, { title: "CKD Pathway Cohort Study" });
  assert.equal(manualPasteOk.ok, true);
  assert.equal(manualPasteOk.limitsVerifiedStatus, "VERIFIED_BY_USER_UPLOAD");
  const realLimCheck = phase1.checkJournalLimits({ mainWords: 2050, abstractWords: 280, referencesCount: 18, tablesCount: 2, figuresCount: 2, tablesAndFiguresCount: 4 }, manualPasteOk.profile, { studyType: "cohort" });
  assert.equal(realLimCheck.withinLimits, true);

  const realDecls = {
    funding: { statement: "Institutional seed grant.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:06:00.000Z" },
    coi: { statement: "None declared.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:06:01.350Z" },
    credit: { statement: "All authors contributed.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-17T10:06:02.900Z" },
    dataAvailability: { statement: "De-identified CSV attached.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-17T10:06:04.200Z" },
    aiUse: { statement: "Statistical binding only.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya@jss.edu>", signedAt: "2026-12-17T10:06:05.800Z" }
  };
  const realIdOk = phase1.validateIdentityEthicsConsent({
    title: "CKD Pathway Cohort Study",
    studyType: "cohort",
    authorsText: "Dr. Kavya Deshpande, Prof. Rajeshwari Gowda",
    affiliations: "Department of Nephrology, JSS Medical College, Mysuru",
    correspondingEmail: "kavya.deshpande@jss.edu",
    hasEthicsOrWaiver: true,
    expectedIecNumber: "IEC/JSS/2023/209",
    ethicsText: "IEC/JSS/2023/209 approved 14/12/2023.",
    ethicsExtractionConfirmation: { confirmedByUser: true, confirmedBy: "Dr. Kavya Deshpande", confirmedAt: "2026-12-17T10:04:00Z" },
    hasConsent: true,
    declarations: realDecls,
    signingMeta: { signerIdentity: "Dr. Kavya Deshpande <kavya@jss.edu>", sessionId: "rmd_sess_real_doctor_1", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION" }
  }, { title: "CKD Pathway Cohort Study" });
  const genuineGreen = phase1.evaluatePhase1Readiness({
    intake: { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Prof. Rajeshwari Gowda", institution: "JSS Mysuru" },
    journalCheck: realLimCheck,
    guidelineCaptureCheck: manualPasteOk,
    identityCheck: realIdOk,
    signingProvenance: { signerIdentity: "Dr. Kavya Deshpande <kavya@jss.edu>", sessionId: "rmd_sess_real_doctor_1", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION" }
  });
  assert.equal(genuineGreen.light, "GREEN");
  assert.equal(genuineGreen.submissionBlocked, false);

  const qaBlocked = phase1.evaluatePhase1Readiness({
    intake: { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Prof. Rajeshwari Gowda", institution: "JSS Mysuru" },
    journalCheck: realLimCheck,
    guidelineCaptureCheck: manualPasteOk,
    identityCheck: realIdOk,
    signingProvenance: { signerIdentity: "Dr. Kavya Deshpande <kavya@jss.edu>", sessionId: "qa_sim_sess_1", signingProvenanceMode: "QA_SIMULATED_AUTHENTICATED_SESSION" }
  });
  assert.equal(qaBlocked.light, "RED");
  assert.equal(qaBlocked.submissionBlocked, true);
});

test("v47 phase1: buildSigningAttestationReceipt, coauthor_attestation_incomplete, and real per-author signing + manual 403 guideline completion -> GREEN", () => {
  const realProf = phase1.loadJournalProfile("cohort");
  const manualPasteOk = phase1.verifyManualGuidelinePaste(realProf, {
    fileName: "cohort-manual-guideline-limits.txt",
    pastedText: "JAMA Network Open Original Investigation: Abstract <= 350 words (structured), Main Body <= 3,000 words, up to 5 tables/figures combined, STROBE checklist required.",
    confirmedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>",
    confirmedAt: "2026-12-18T00:10:00Z",
    sessionId: "rmd_sess_real_doctor_v47"
  }, { title: "CKD Pathway Cohort Study", studyType: "cohort" });
  assert.equal(manualPasteOk.ok, true);
  assert.equal(manualPasteOk.limitsVerifiedStatus, "VERIFIED_BY_USER_UPLOAD");

  const realLimCheck = phase1.checkJournalLimits({
    mainWords: 2073,
    abstractWords: 280,
    totalPdfWords: 2570,
    referencesCount: 18,
    tablesAndFiguresCount: 4
  }, manualPasteOk.profile, { title: "CKD Pathway Cohort Study", studyType: "cohort" });
  assert.equal(realLimCheck.withinLimitsStatus, "PASS");

  // Single signer on 2-author manuscript when requireAllAuthorsSigned=true must fail with coauthor_attestation_incomplete
  const singleSignerDecls = {
    funding: { statement: "None declared.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", signedAt: "2026-12-18T00:11:00.000Z" },
    coi: { statement: "None declared.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", signedAt: "2026-12-18T00:11:01.300Z" },
    credit: { statement: "Equal contribution.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", signedAt: "2026-12-18T00:11:02.600Z" },
    dataAvailability: { statement: "CSV attached.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", signedAt: "2026-12-18T00:11:03.900Z" },
    aiUse: { statement: "Deterministic engine.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", signedAt: "2026-12-18T00:11:05.200Z" }
  };
  const missingCoRes = phase1.validateSignedDeclarations(
    singleSignerDecls,
    { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Dr. Arjun Menon" },
    { signerIdentity: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", sessionId: "rmd_sess_real_doctor_v47", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION", requireAllAuthorsSigned: true, datasetHash: "a".repeat(64) }
  );
  assert.equal(missingCoRes.ok, false);
  assert.ok(missingCoRes.issues.some((i) => i.code === "coauthor_attestation_incomplete" && Array.isArray(i.missingCoAuthors) && i.missingCoAuthors.includes("Dr. Arjun Menon") && i.guidance));

  // Two distinct co-author signers with >=1s timestamps -> receiptSha256 + GREEN readiness
  const multiSignerDecls = Object.assign({}, singleSignerDecls, {
    credit: { statement: "Equal contribution.", confirmedByUser: true, signedBy: "Dr. Arjun Menon", signedAt: "2026-12-18T00:11:02.600Z" },
    aiUse: { statement: "Deterministic engine.", confirmedByUser: true, signedBy: "Dr. Arjun Menon", signedAt: "2026-12-18T00:11:05.200Z" }
  });
  const realIdOk = phase1.validateIdentityEthicsConsent({
    title: "CKD Pathway Cohort Study",
    studyType: "cohort",
    authorsText: "Dr. Kavya Deshpande, Dr. Arjun Menon",
    affiliations: "Department of Nephrology, JSS Medical College, Mysuru",
    correspondingEmail: "kavya.deshpande@jss.edu",
    hasEthicsOrWaiver: true,
    expectedIecNumber: "IEC/JSS/2023/209",
    ethicsText: "IEC/JSS/2023/209 approved 14/12/2023.",
    ethicsExtractionConfirmation: { confirmedByUser: true, confirmedBy: "Dr. Kavya Deshpande", confirmedAt: "2026-12-18T00:10:30Z" },
    hasConsent: true,
    declarations: multiSignerDecls,
    signingMeta: { signerIdentity: "Dr. Kavya Deshpande <kavya.deshpande@jss.edu>", sessionId: "rmd_sess_real_doctor_v47", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION", requireAllAuthorsSigned: true, datasetHash: "a".repeat(64) }
  }, { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Dr. Arjun Menon" });
  assert.equal(realIdOk.ok, true);
  assert.equal(realIdOk.declarationsSummary.attestationReceipt.allListedAuthorsSigned, true);
  assert.equal(realIdOk.declarationsSummary.attestationReceipt.distinctSignerCount, 2);
  assert.match(realIdOk.declarationsSummary.attestationReceipt.receiptSha256, /^[0-9a-f]{64}$/);

  const genuineGreen = phase1.evaluatePhase1Readiness({
    intake: { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Dr. Arjun Menon", institution: "JSS Mysuru" },
    journalCheck: realLimCheck,
    guidelineCaptureCheck: manualPasteOk,
    identityCheck: realIdOk,
    signingProvenance: realIdOk.declarationsSummary.signingProvenance
  });
  assert.equal(genuineGreen.light, "GREEN");
  assert.equal(genuineGreen.submissionBlocked, false);
});

test("v48 phase1: recomputable attestationReceipt canonical payload + unbound_signer_identity enforcement", () => {
  const unboundDecls = {
    funding: { statement: "None declared.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>", signedAt: "2026-12-18T00:20:00.000Z" },
    coi: { statement: "None declared.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>", signedAt: "2026-12-18T00:20:04.500Z" },
    credit: { statement: "Equal contribution.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-18T00:20:09.100Z" },
    dataAvailability: { statement: "CSV attached.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda", signedAt: "2026-12-18T00:20:14.200Z" },
    aiUse: { statement: "Deterministic engine.", confirmedByUser: true, signedBy: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>", signedAt: "2026-12-18T00:20:19.000Z" }
  };
  const failRes = phase1.validateSignedDeclarations(
    unboundDecls,
    { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Prof. Rajeshwari Gowda", correspondingEmail: "kavya.deshpande@jssmed.edu.in" },
    { signerIdentity: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>", sessionId: "rmd_sess_v48", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION", requireAllAuthorsSigned: true, requireBoundSignerIdentities: true, datasetHash: "b".repeat(64) }
  );
  assert.equal(failRes.ok, false);
  assert.ok(failRes.issues.some((i) => i.code === "unbound_signer_identity" && i.unboundSigners.includes("Prof. Rajeshwari Gowda")));

  const boundDecls = Object.assign({}, unboundDecls, {
    credit: { statement: "Equal contribution.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda <rajeshwari.gowda@jssmed.edu.in>", signedAt: "2026-12-18T00:20:09.100Z" },
    dataAvailability: { statement: "CSV attached.", confirmedByUser: true, signedBy: "Prof. Rajeshwari Gowda <rajeshwari.gowda@jssmed.edu.in>", signedAt: "2026-12-18T00:20:14.200Z" }
  });
  const okRes = phase1.validateSignedDeclarations(
    boundDecls,
    { title: "CKD Pathway Cohort Study", authorsText: "Dr. Kavya Deshpande, Prof. Rajeshwari Gowda", correspondingEmail: "kavya.deshpande@jssmed.edu.in" },
    { signerIdentity: "Dr. Kavya Deshpande <kavya.deshpande@jssmed.edu.in>", sessionId: "rmd_sess_v48", signingProvenanceMode: "AUTHENTICATED_CLINICIAN_SESSION", requireAllAuthorsSigned: true, requireBoundSignerIdentities: true, datasetHash: "b".repeat(64) }
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.attestationReceipt.allSignersHaveBoundEmail, true);
  assert.equal(okRes.attestationReceipt.unboundSigners.length, 0);
  assert.equal(phase1.getSha256(okRes.attestationReceipt.canonicalReceiptPayload), okRes.attestationReceipt.receiptSha256);
  for (const k of Object.keys(okRes.attestationReceipt.perDeclarationReceipts)) {
    const p = okRes.attestationReceipt.perDeclarationReceipts[k];
    assert.ok(p.signerEmail && p.canonicalInput);
    assert.equal(phase1.getSha256(p.canonicalInput), p.attestationSha256);
  }
});

test("v50 phase1: pilot invite onboarding, rescue recorder, and real-session pass vs QA/rescue blocks", () => {
  const invite = phase1.createPilotInviteLink({
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    baseUrl: "https://stewardmd.in/index.html",
    invitedBy: "ResearchMD Lead"
  });
  assert.match(invite.inviteId, /^rmd_inv_[0-9a-f]{12}$/);
  assert.ok(invite.inviteUrl.includes("rmd_pilot_invite=" + invite.inviteId));
  assert.ok(Array.isArray(invite.onboardingChecklist) && invite.onboardingChecklist.length >= 3);

  const qaSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "",
    authenticatedUser: "",
    isScriptedQaRun: true
  });
  assert.equal(qaSess.isFixture, true, "Empty or QA session must keep isFixture=true");
  const qaFinal = phase1.finalizePilotSessionBundle(
    qaSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION" }
  );
  assert.equal(qaFinal.isGenuineUnaidedPass, false);

  const rescuedSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "uid_dr_kavya_real_2026",
    authenticatedUser: "Dr. Kavya Deshpande",
    authenticatedEmail: "kavya.deshpande@jssmed.edu.in"
  });
  assert.equal(rescuedSess.isFixture, false);
  for (let i = 1; i <= 5; i++) {
    phase1.recordPilotStep(rescuedSess, { stepId: "step_" + i, completedAction: "done_" + i, viewportWidthPx: 390 });
  }
  phase1.recordPilotRescue(rescuedSess, { stepId: "step_3", reason: "Clarified CSV header", assistedBy: "Support", minutesLost: 4 });
  phase1.recordPilotWouldPay(rescuedSess, true, "Very useful once explained", "INR 999");
  const rescuedFinal = phase1.finalizePilotSessionBundle(
    rescuedSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION" }
  );
  assert.equal(rescuedFinal.totalRescues, 1);
  assert.equal(rescuedFinal.derivedOutcome.wouldPay, false, "Rescue must force wouldPay=false");
  assert.equal(rescuedFinal.isGenuineUnaidedPass, false, "Any recorded rescue must block genuine unaided pass");

  const unaidedSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "uid_dr_kavya_real_2026",
    authenticatedUser: "Dr. Kavya Deshpande",
    authenticatedEmail: "kavya.deshpande@jssmed.edu.in"
  });
  for (let i = 1; i <= 5; i++) {
    phase1.recordPilotStep(unaidedSess, { stepId: "step_" + i, completedAction: "done_" + i, viewportWidthPx: 390 });
  }
  phase1.recordPilotWouldPay(unaidedSess, true, "Completed from messy Excel to PDF unaided", "INR 999");
  const fakePkgHash = phase1.getSha256("real_cohort_pkg_payload_v51");
  const unaidedFinal = phase1.finalizePilotSessionBundle(
    unaidedSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION", finalPackageSha256: fakePkgHash }
  );
  assert.equal(unaidedFinal.isFixture, false);
  assert.equal(unaidedFinal.totalRescues, 0);
  assert.equal(unaidedFinal.derivedOutcome.wouldPay, true);
  assert.equal(unaidedFinal.isGenuineUnaidedPass, true);
  assert.equal(unaidedFinal.finalPackageSha256, fakePkgHash);
  assert.equal(phase1.getSha256(unaidedFinal.canonicalBundlePayload), unaidedFinal.bundleSha256);

  // v51 negative tests: unit/contract proofs, empty finalPackageSha256, and synthetic test identity MUST fail as genuine evidence
  const unitSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "uid_real_looking_sess",
    authenticatedUser: "Dr. Real Looking Name",
    authenticatedEmail: "doctor@jssmed.edu.in",
    isUnitProof: true
  });
  assert.equal(unitSess.isFixture, true);
  assert.equal(unitSess.provenanceMode, "QA_SIMULATED");
  for (let i = 1; i <= 5; i++) {
    phase1.recordPilotStep(unitSess, { stepId: "step_" + i, completedAction: "done_" + i, viewportWidthPx: 390 });
  }
  phase1.recordPilotWouldPay(unitSess, true, "Simulated contract check", "INR 999");
  const unitFinal = phase1.finalizePilotSessionBundle(
    unitSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION", finalPackageSha256: fakePkgHash }
  );
  assert.equal(unitFinal.isFixture, true);
  assert.equal(unitFinal.provenanceMode, "QA_SIMULATED");
  assert.equal(unitFinal.isGenuineUnaidedPass, false);
  assert.equal(unitFinal.derivedOutcome.readiness, "RED");
  assert.equal(unitFinal.derivedOutcome.submissionBlocked, true);
  assert.equal(unitFinal.derivedOutcome.wouldPay, false);
  assert.ok(unitFinal.rejectionReasons.includes("unit_or_harness_proof_rejected"));

  const emptyHashSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "uid_dr_kavya_real_2026",
    authenticatedUser: "Dr. Kavya Deshpande",
    authenticatedEmail: "kavya.deshpande@jssmed.edu.in"
  });
  for (let i = 1; i <= 5; i++) {
    phase1.recordPilotStep(emptyHashSess, { stepId: "step_" + i, completedAction: "done_" + i, viewportWidthPx: 390 });
  }
  phase1.recordPilotWouldPay(emptyHashSess, true, "No package hash supplied", "INR 999");
  const emptyHashFinal = phase1.finalizePilotSessionBundle(
    emptyHashSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION", finalPackageSha256: "" }
  );
  assert.equal(emptyHashFinal.isGenuineUnaidedPass, false);
  assert.equal(emptyHashFinal.derivedOutcome.readiness, "RED");
  assert.equal(emptyHashFinal.derivedOutcome.wouldPay, false);
  assert.ok(emptyHashFinal.rejectionReasons.includes("missing_or_invalid_final_package_sha256"));

  const synthSess = phase1.startRealPilotSession({
    inviteId: invite.inviteId,
    personaRole: "faculty_cohort",
    routeKey: "cohort",
    authenticatedSessionId: "uid_contract_test_only",
    authenticatedUser: "Dr. Contract Test",
    authenticatedEmail: "test@example.edu"
  });
  for (let i = 1; i <= 5; i++) {
    phase1.recordPilotStep(synthSess, { stepId: "step_" + i, completedAction: "done_" + i, viewportWidthPx: 390 });
  }
  phase1.recordPilotWouldPay(synthSess, true, "Synthetic test identity", "INR 999");
  const synthFinal = phase1.finalizePilotSessionBundle(
    synthSess,
    { light: "GREEN", submissionBlocked: false },
    { readiness: "GREEN", submissionBlocked: false, signingVerificationBasis: "AUTHENTICATED_CLINICIAN_SESSION", finalPackageSha256: fakePkgHash }
  );
  assert.equal(synthFinal.isFixture, true);
  assert.equal(synthFinal.isGenuineUnaidedPass, false);
  assert.ok(synthFinal.rejectionReasons.includes("synthetic_or_test_identity_rejected"));

  const genuineCount = phase1.countGenuinePilotPasses([qaFinal, rescuedFinal, unitFinal, emptyHashFinal, synthFinal]);
  assert.equal(genuineCount.genuinePasses, 0, "Any mixture of QA/unit/empty-hash/synthetic bundles must count 0 genuine passes");
  assert.equal(genuineCount.rejectedCount, 5);
});

test("v52 tutorial & UI guards: persistent TUTORIAL EXAMPLE watermark, consistent IEC waiver/example ref, strict ES5", () => {
  const tutSrc = fs.readFileSync(path.join(ROOT, "research-tutorial.js"), "utf8");
  const iecSrc = fs.readFileSync(path.join(ROOT, "research-screen-iec.js"), "utf8");
  const chkSrc = fs.readFileSync(path.join(ROOT, "research-screen-checklist.js"), "utf8");
  const rmdSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");

  assert.equal(/IEC\/RMD\/2026\/041/.test(tutSrc), false, "Tutorial must not use realistic fake IEC/RMD/2026/041 ref");
  assert.match(tutSrc, /EXAMPLE-IEC\/PRACTICE\/001/);
  assert.match(tutSrc, /key === "case" \? "waiver" : "approved"/);
  assert.match(tutSrc, /data-rmd-tut-watermark="1"/);
  assert.match(iecSrc, /data-rmd-iec-mismatch="1"/);
  assert.match(iecSrc, /box-sizing:\s*border-box/);
  assert.match(rmdSrc, /input\[type=date\].*min-width:\s*0/);
  assert.match(chkSrc, /var remReq = remainingRequiredCount\(\)/);
  assert.match(chkSrc, /item needs you\./);
  assert.match(chkSrc, /items need you\./);
  assert.match(rmdSrc, /rmd-shell-tabs-wrap/);
  assert.match(rmdSrc, /updateTabScrollCues/);
  assert.match(rmdSrc, /data-rmd-ready-heading="1"/);
  assert.match(rmdSrc, /Not ready yet - /);
  assert.equal(/<h3>Ready to submit<\/h3>/.test(rmdSrc), false, "Submit heading must derive from gate state, never static Ready to submit");
  assert.match(rmdSrc, /\.rmd-tabs-cue\s*\{\s*position:\s*static;/);
  assert.match(rmdSrc, /\.rmd-step-text\s*\{\s*flex:\s*1 1 100%;[^}]*overflow:\s*visible;/);

  for (const [name, src] of [["research.js", rmdSrc], ["research-tutorial.js", tutSrc], ["research-screen-iec.js", iecSrc], ["research-screen-checklist.js", chkSrc]]) {
    assert.equal(/\u2013|\u2014/.test(src), false, `${name} must contain no em/en dashes`);
    assert.doesNotThrow(() => new vm.Script(src));
  }
});

test("v56 Submit ethics gate + Master Chart prepare-only upload lock + strict ES5", () => {
  const rmdSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  const mcSrc = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");

  assert.match(rmdSrc, /G\.RMDStore\.get\(proj\.id,\s*"iec",\s*"iec"\)/);
  assert.match(rmdSrc, /Ethics status is \\"Not submitted\\" while an approval reference is filled/);
  assert.match(rmdSrc, /Ethics committee approval or waiver is not recorded yet\./);
  assert.match(rmdSrc, /firstMissing === "iec" \? "Record ethics approval"/);

  assert.match(mcSrc, /function isPatientUploadLocked\(\)/);
  assert.match(mcSrc, /data-rmd-mc-iec-gate="1"/);
  assert.match(mcSrc, /data-rmd-mc="upload-locked"/);
  assert.match(mcSrc, /Patient data upload locked until ethics approval/);

  for (const [name, src] of [["research.js", rmdSrc], ["research-screen-masterchart.js", mcSrc]]) {
    assert.equal(/\u2013|\u2014/.test(src), false, `${name} must contain no em/en dashes`);
    assert.doesNotThrow(() => new vm.Script(src));
  }
});
