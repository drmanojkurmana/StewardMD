import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gates = require(path.join(ROOT, "research-submission-gates.js"));
const { pdfFromSections } = require(path.join(ROOT, "research-pdf-doc.js"));

test("Golden P0: SR cross-render reconciliation catches RR 0.49 vs 0.386 and I2 72.8% vs 97%", () => {
  const issues = gates.checkCrossRenderNumbers(
    "Pooled RR 0.49 (95% CI 0.34 to 0.70) with I2 72.8%.",
    { estimate: 0.386, i2: 97.0 }
  );
  assert.ok(issues.some((i) => i.code === "cross_render_estimate_mismatch" && i.severity === "P0"));
  assert.ok(issues.some((i) => i.code === "cross_render_i2_mismatch" && i.severity === "P0"));
});

test("Golden P0: Cohort CI <-> p consistency catches subgroup p=0.035 vs CI-implied 0.051", () => {
  const res = gates.checkCiPConsistency({
    estimate: 0.57,
    ciLower: 0.31,
    ciUpper: 1.01,
    pValue: 0.035,
    isRatio: true,
  });
  assert.equal(res.ok, false);
  assert.equal(res.severity, "P0");
  assert.equal(res.code, "ci_p_null_conflict");
});

test("Golden P0: Cohort event-count plausibility catches overly narrow CI SE vs sqrt(1/E1+1/E2)", () => {
  const res = gates.checkEventPlausibility({
    ciLower: 0.41,
    ciUpper: 0.93,
    events1: 14,
    events2: 26,
  });
  assert.equal(res.ok, false);
  assert.equal(res.severity, "P0");
  assert.equal(res.code, "implausible_narrow_ci");
});

test("Golden P0: Cohort impossible timeline caught when enrolment span <= follow-up without extended end date", () => {
  const issues = gates.checkTimelineConsistency(
    "Cohort study",
    "Between January 2025 and December 2025, we conducted a 12-month prospective cohort study. All 200 participants completed 12-month vital and renal follow-up."
  );
  assert.ok(issues.some((i) => i.code === "impossible_followup_timeline" && i.severity === "P0"));
});

test("Golden P0: Case-Control matched design blocks unmatched crude OR under matched design", () => {
  const issues = gates.checkMatchedDesign(
    "1:1 matched case-control study",
    "We enrolled 120 cases and 120 matched controls. High TFA intake was more frequent (crude OR 2.54, 95% CI 1.47 to 4.39)."
  );
  assert.ok(issues.some((i) => i.code === "matched_requires_conditional" && i.severity === "P0"));
  assert.ok(issues.some((i) => i.code === "unmatched_crude_or_under_matched_design" && i.severity === "P0"));
});

test("Golden P0: Case Report onset contradiction (Day 17 vs Day 21) caught", () => {
  const issues = gates.checkTimelineConsistency(
    "Case Report",
    "A woman developed jaundice 21 days after starting isoniazid. On Day 21 of therapy, she presented with a 4-day history of dark urine."
  );
  assert.ok(issues.some((i) => i.code === "case_onset_day_contradiction" && i.severity === "P0"));
});

test("Golden P0: Thesis definition registry catches STDR 9.2% vs 4.2% conflict & placeholder scanner", () => {
  const defIssues = gates.checkDefinitionRegistry(
    "Sight-threatening DR was 9.2% overall, and sight-threatening DR accounted for 4.2%."
  );
  assert.ok(defIssues.some((i) => i.code === "definition_conflict_stdr" && i.severity === "P0"));

  const phIssues = gates.scanPlaceholders("Reported Similarity Index: _____% | IEC Ref: [IEC Ref No. & Date]");
  assert.equal(phIssues.length, 2);
  assert.ok(phIssues.every((i) => i.severity === "P0"));
});

test("Golden P0: Claim-strength linter blocks causal NNT in observational cohorts & wrong article type", () => {
  const claimIssues = gates.checkClaimStrength(
    "Cohort study",
    "The pathway reduced progression (number needed to treat = 8.3)."
  );
  assert.ok(claimIssues.some((i) => i.code === "causal_nnt_observational" && i.severity === "P0"));

  const artIssues = gates.checkArticleType("Case Report", "Original Article");
  assert.ok(artIssues.some((i) => i.code === "wrong_article_type" && i.severity === "P0"));
});

test("Golden P0: Submission PDF removes ResearchMD branding, while Draft PDF keeps it + watermark", () => {
  const subBytes = pdfFromSections("Clean Submission Title", [
    { heading: "Abstract", text: "Background: Clean submission text with 12.4 +/- 1.2 kg/m2." }
  ], { submissionMode: true });
  const subStr = Buffer.from(subBytes).toString("latin1");
  assert.equal(gates.scanSubmissionPdfBranding(subStr).length, 0);

  const draftBytes = pdfFromSections("Draft Preview Title", [
    { heading: "Abstract", text: "Draft text." }
  ], { submissionMode: false, watermark: "DEMONSTRATION - NOT FOR SUBMISSION" });
  const draftStr = Buffer.from(draftBytes).toString("latin1");
  assert.ok(gates.scanSubmissionPdfBranding(draftStr).length > 0);
  assert.ok(draftStr.includes("DEMONSTRATION - NOT FOR SUBMISSION"));
});

test("ES5 safety check: research-submission-gates.js has no ES6+ syntax or em/en dashes", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-submission-gates.js"), "utf8");
  assert.equal(/[\u2013\u2014]/.test(src), false);
  assert.equal(/\b(let|const)\b|=>|`/.test(src), false);
});

test("Persona 1 (Dumb-doctor Case Report): blocks missing consent, RUCAM Confirmed, wrong articleType; passes when fixed", () => {
  const bad = gates.evaluateManuscript({
    project: { studyType: "Case Report", isTutorial: false },
    submissionMode: true,
    articleType: "Original Article",
    authorsText: "Student Researcher",
    requireConsentCheck: true,
    consentObtained: false,
    manuscript: {
      sections: [
        { heading: "Case Presentation", text: "RUCAM score 7 (Probable). | Isoniazid DILI | Score = 7 | Confirmed |" }
      ]
    }
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.light, "RED");
  const codes = bad.red.map((x) => x.code);
  assert.ok(codes.includes("placeholder_author"));
  assert.ok(codes.includes("wrong_article_type"));
  assert.ok(codes.includes("missing_patient_consent"));
  assert.ok(codes.includes("rucam_confirmed_overclaim"));

  const good = gates.evaluateManuscript({
    project: { studyType: "Case Report", isTutorial: false },
    submissionMode: true,
    articleType: "Case Report",
    authorsText: "Dr. Meera Nair, MD, Department of Medicine, AIIMS Nagpur",
    meta: { email: "meera.nair@aiimsnagpur.edu.in" },
    requireConsentCheck: true,
    consentObtained: true,
    manuscript: {
      sections: [
        { heading: "Abstract", text: "R-ratio 17.4, RUCAM score 7 (probable). Written informed consent was obtained from the patient." },
        { heading: "Discussion", text: "| Isoniazid DILI | RUCAM score 7 | Probable DILI |" }
      ]
    }
  });
  assert.equal(good.ok, true);
  assert.equal(good.light, "GREEN");
});

test("Persona 2 (Underpowered Cohort): blocks missing ethics, implausible narrow CI, and causal NNT", () => {
  const blocked = gates.evaluateManuscript({
    project: { studyType: "Cohort study", isTutorial: false },
    submissionMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "" },
    authorsText: "Dr. Arun Rao, MD",
    resultsObj: { estimate: 0.62, ciLower: 0.41, ciUpper: 0.93, pValue: 0.022, events1: 14, events2: 26, isRatio: true },
    manuscript: {
      sections: [
        { heading: "Results", text: "Adjusted HR 0.62 (0.41 to 0.93). The pathway reduced progression (number needed to treat = 8.3)." }
      ]
    }
  });
  assert.equal(blocked.ok, false);
  const codes = blocked.red.map((x) => x.code);
  assert.ok(codes.includes("missing_ethics_approval"));
  assert.ok(codes.includes("implausible_narrow_ci"));
  assert.ok(codes.includes("causal_nnt_observational"));

  const clean = gates.evaluateManuscript({
    project: { studyType: "Cohort study", isTutorial: false },
    submissionMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "IEC/NEPH/2025/041 dated 10/01/2025" },
    authorsText: "Dr. Arun Rao, MD",
    resultsObj: { estimate: 0.54, ciLower: 0.30, ciUpper: 0.97, pValue: 0.040, events1: 14, events2: 26, isRatio: true },
    manuscript: {
      sections: [
        { heading: "Results", text: "Structured pathway care was associated with adjusted HR 0.54 (95% CI 0.30 to 0.97, p = 0.040)." }
      ]
    }
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.light, "GREEN");
});

test("Persona 3 (Lazy SR): locks demo Submission PDF, rejects significant claim when CI crosses 1, removes stale 0.49 in tutorial", () => {
  const blocked = gates.evaluateManuscript({
    project: { studyType: "Systematic Review & Meta-Analysis", isTutorial: true },
    submissionMode: true,
    authorsText: "Dr. Priya Verma, MD",
    resultsObj: { estimate: 0.39, ciLower: 0.14, ciUpper: 1.08, pValue: 0.070, i2: 97.0, isRatio: true },
    manuscript: {
      sections: [
        { heading: "Abstract", text: "Pooled RR 0.49 (95% CI 0.34 to 0.70, I2 72.8%). BCG confers significant protective efficacy." }
      ]
    }
  });
  const codes = blocked.red.map((x) => x.code);
  assert.ok(codes.includes("demo_submission_blocked"));
  assert.ok(codes.includes("cross_render_estimate_mismatch"));
  assert.ok(codes.includes("cross_render_i2_mismatch"));
  assert.ok(codes.includes("significance_claim_crosses_null"));

  const tutSrc = fs.readFileSync(path.join(ROOT, "research-tutorial.js"), "utf8");
  assert.equal(tutSrc.includes('"tut_run_1:estimate": { value: 0.49'), false);
  assert.equal(tutSrc.includes('confers significant protective efficacy'), false);
  assert.equal(tutSrc.includes('IEC/BMCRI/2023/OPHTH-41'), false);
  assert.equal(tutSrc.includes('"30629393"'), false);
});

test("Persona 4 (Thesis): blocks missing IEC/plagiarism, enforces chapter order, and uses specialty Ophthalmology CRF", () => {
  const blocked = gates.evaluateManuscript({
    project: { studyType: "Thesis", isTutorial: false },
    submissionMode: true,
    isThesisMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "", plagiarismPercent: "" },
    authorsText: "Dr. Ankit Sharma, MS Candidate",
    manuscript: { sections: [{ heading: "Introduction", text: "Diabetic retinopathy cohort." }] }
  });
  const codes = blocked.red.map((x) => x.code);
  assert.ok(codes.includes("missing_ethics_approval"));
  assert.ok(codes.includes("missing_plagiarism_report"));

  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.match(manSrc, /aims:\s*2\.3/);
  assert.match(manSrc, /literature:\s*2\.6/);

  const afSrc = fs.readFileSync(path.join(ROOT, "research-academic-frontmatter.js"), "utf8");
  const m = afSrc.match(/function buildClinicalProformaSection[\s\S]+?return \{/);
  assert.ok(m, "buildClinicalProformaSection exists");
  assert.ok(m[0].includes("Ocular Outcome & Management"));
});

test("Persona 5 (Adversarial): refuses empty authors, placeholders, branding leak, and wordcount header with plain-English messages", () => {
  const res = gates.evaluateManuscript({
    project: { studyType: "Observational Study", isTutorial: false },
    submissionMode: true,
    authorsText: "",
    meta: { requireCorrespondingEmail: true, email: "" },
    manuscript: {
      sections: [
        { heading: "Methods", text: "Similarity index: _____%. Reference [TBD]. Approved per [IEC Ref No. & Date]." }
      ]
    }
  });
  assert.equal(res.ok, false);
  assert.equal(res.light, "RED");
  const codes = res.red.map((x) => x.code);
  assert.ok(codes.includes("missing_real_authors"));
  assert.ok(codes.includes("missing_corresponding_email"));
  assert.ok(codes.includes("placeholder_detected"));
  assert.ok(res.red.every((r) => typeof r.message === "string" && r.message.length > 15));

  const leak = gates.scanSubmissionPdfBranding("Word count: Main text 2400 words\nCreated using ResearchMD | Powered by StewardMD");
  assert.equal(leak.length, 2);
});

test("Acceptance v4 (Guided Completion): RED -> fills real authors/email/IEC/consent/plagiarism -> GREEN + clean unbranded Submission PDF + auto table numbering & GRADE guard", () => {
  const step1Red = gates.evaluateManuscript({
    project: { studyType: "Thesis", isTutorial: false },
    submissionMode: true,
    isThesisMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "", plagiarismPercent: "" },
    authorsText: "Student Researcher",
    meta: { requireCorrespondingEmail: true, email: "" },
    manuscript: {
      sections: [
        { heading: "Abstract", text: "BMI 23.6 kg/m^2, mean 54.2 +/- 9.6 years, peak 21x ULN." },
        { heading: "Observations and Results", text: "| Parameter | Value |\n| --- | --- |\n| HbA1c | 8.4% |" }
      ]
    }
  });
  assert.equal(step1Red.ok, false);
  assert.equal(step1Red.light, "RED");

  const step2Green = gates.evaluateManuscript({
    project: { studyType: "Thesis", isTutorial: false },
    submissionMode: true,
    isThesisMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "IEC/BMCRI/2025/091 dated 12/04/2025", plagiarismPercent: "6%", plagiarismTool: "DrillBit" },
    authorsText: "Dr. Meera Nair, Prof. Rajesh Kulkarni",
    meta: { requireCorrespondingEmail: true, email: "meera.nair@bmcri.edu.in" },
    manuscript: {
      sections: [
        { heading: "Abstract", text: "BMI 23.6 kg/m^2, mean 54.2 +/- 9.6 years, peak 21x ULN." },
        { heading: "Observations and Results", text: "| Parameter | Value |\n| --- | --- |\n| HbA1c | 8.4% |" }
      ]
    }
  });
  assert.equal(step2Green.ok, true);
  assert.equal(step2Green.light, "GREEN");

  const cleanPdf = pdfFromSections("Predictors of Diabetic Retinopathy", [
    { heading: "Abstract", text: "BMI 23.6 kg/m^2, mean 54.2 +/- 9.6 years, ALT 21x ULN." },
    { heading: "Results", text: "| Parameter | Value |\n| --- | --- |\n| HbA1c | 8.4% |" }
  ], {
    submissionMode: true,
    subtitle: "Dr. Ankit Sharma | BMCRI | Corresponding: ankit.sharma@bmcri.edu.in"
  });
  const pdfLatin = Buffer.from(cleanPdf).toString("latin1");
  assert.equal(gates.scanSubmissionPdfBranding(pdfLatin).length, 0);
  assert.ok(pdfLatin.includes("kg/m\\262"));
  assert.ok(pdfLatin.includes("21 \\327 ULN"));
  assert.ok(pdfLatin.includes("Table 1. Parameter"));

  const manSrc = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  assert.ok(manSrc.includes("auto-consistency-guard"));
  assert.ok(manSrc.includes("auto-imprecision-guard"));
  assert.ok(manSrc.includes("readiness-quick-save"));
});

test("v5 gates: checkTableCrossRefs rejects phantom Table 7 when only 3 tables exist & allows valid Table 3", () => {
  const bad = gates.checkTableCrossRefs("On multivariable logistic regression (Table 7), HbA1c associated with DR.", 3);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].code, "phantom_table_reference");
  assert.equal(bad[0].severity, "P0");
  assert.equal(bad[0].tableNumber, 7);

  const ok = gates.checkTableCrossRefs("On multivariable logistic regression (Table 3), see Table 1 and Table 2.", 3);
  assert.equal(ok.length, 0);

  const evalRes = gates.evaluateManuscript({
    project: { studyType: "Thesis", isTutorial: false },
    submissionMode: true,
    isThesisMode: true,
    requireEthicsCheck: true,
    academicMeta: { approvalNo: "IEC/BMCRI/2025/091", plagiarismPercent: "6%" },
    authorsText: "Dr. Ankit Sharma",
    meta: { requireCorrespondingEmail: true, email: "ankit.sharma@bmcri.edu.in" },
    tableCount: 3,
    manuscript: {
      sections: [{ heading: "Results", text: "Regression shown in Table 7." }]
    }
  });
  assert.equal(evalRes.ok, false);
  assert.ok(evalRes.red.some((x) => x.code === "phantom_table_reference"));
});

test("v5 gates: checkTypographyLint rejects raw ASCII >=, <=, I2, m^2, 21x ULN and accepts rendered Unicode", () => {
  const dirty = gates.checkTypographyLint("HbA1c >= 8.0%, uACR <= 30 mg/g, BMI 23.6 kg/m^2, I2 = 97.0%, ALT 21x ULN.");
  assert.equal(dirty.length, 5);
  assert.ok(dirty.every((x) => x.severity === "P0" && x.code === "raw_ascii_typography_leak"));

  const clean = gates.checkTypographyLint("HbA1c \u2265 8.0%, uACR \u2264 30 mg/g, BMI 23.6 kg/m\u00B2, I\u00B2 = 97.0%, ALT 21 \u00D7 ULN.");
  assert.equal(clean.length, 0);
});

test("v6 adversarial gates: block [DEMO CANDIDATE], 23M04189, DrillBit/Turnitin slash-list, missing datasetHash, and Student Researcher in submission PDF", () => {
  const adv = gates.evaluateManuscript({
    project: { studyType: "Thesis", isTutorial: false },
    submissionMode: true,
    isThesisMode: true,
    requireEthicsCheck: true,
    requireDatasetTraceability: true,
    datasetHash: "",
    academicMeta: {
      candidate: "[DEMO CANDIDATE] Dr. Ankit Sharma",
      regNo: "23M04189",
      approvalNo: "IEC/BMCRI/2025/091",
      plagiarismPercent: "6%",
      plagiarismTool: "DrillBit / Turnitin"
    },
    authorsText: "Dr. Ankit Sharma",
    meta: { requireCorrespondingEmail: true, requireAffiliations: true, affiliations: "", email: "test@example.edu" },
    manuscript: { sections: [{ heading: "Abstract", text: "Test body." }] }
  });
  assert.equal(adv.ok, false);
  const codes = adv.red.map((x) => x.code);
  assert.ok(codes.includes("invented_demo_identity"));
  assert.ok(codes.includes("unguided_plagiarism_tool"));
  assert.ok(codes.includes("missing_dataset_traceability"));
  assert.ok(codes.includes("missing_affiliations"));

  const leaked = gates.scanSubmissionPdfBranding("Author: Student Researcher\nWord count: Main text 2400 words");
  assert.equal(leaked.length, 2);
});

test("v7 gates: checkStatisticalSanity, checkDummyAttachments, and checkPdfVsPackageReconciliation block contradictions & separation", () => {
  const sepRes = gates.checkStatisticalSanity({
    separationDetected: true,
    hr: "0.33",
    hrCiLo: "0.00",
    hrCiHi: "3.47e+33",
    aurocCombined: "1.00"
  });
  assert.ok(sepRes.length >= 1);
  assert.ok(sepRes.some((x) => x.code === "separation_or_implausible_stat" && x.severity === "P0"));

  const okStats = gates.checkStatisticalSanity({
    separationDetected: false,
    hr: "0.54",
    hrCiLo: "0.30",
    hrCiHi: "0.97",
    adjOr: "2.35",
    aurocCombined: "0.87"
  });
  assert.equal(okStats.length, 0);

  const badDummy = gates.checkDummyAttachments({
    iecLetterName: "IEC_Approval_Letter.pdf",
    consentFileName: "dummy_consent.pdf"
  });
  assert.equal(badDummy.length, 1);
  assert.equal(badDummy[0].code, "dummy_attachment_blocked");
  assert.equal(badDummy[0].severity, "P0");

  const okFiles = gates.checkDummyAttachments({
    iecLetterName: "IEC_Approval_Letter.pdf",
    consentFileName: "Signed_Patient_Consent.pdf"
  });
  assert.equal(okFiles.length, 0);

  const mismatch = gates.checkPdfVsPackageReconciliation(
    "Conditional logistic regression gave adjusted OR 2.35 (95% CI 1.38-4.01, p = 0.002).",
    { adjOr: "1.74", adjCiLo: "0.71", adjCiHi: "4.29", mcnemarOr: "3.08" },
    "case-control"
  );
  assert.ok(mismatch.length >= 1);
  assert.ok(mismatch.every((x) => x.code === "pdf_package_stat_mismatch" && x.severity === "P0"));

  const matched = gates.checkPdfVsPackageReconciliation(
    "Matched McNemar OR 3.08; adjusted OR 1.74 (95% CI 0.71-4.29, p = 0.226).",
    { adjOr: "1.74", adjCiLo: "0.71", adjCiHi: "4.29", mcnemarOr: "3.08" },
    "case-control"
  );
  assert.equal(matched.length, 0);

  const evalBlocked = gates.evaluateManuscript({
    project: { studyType: "Cohort Study", isTutorial: false },
    submissionMode: true,
    requireEthicsCheck: true,
    authorsText: "Dr. Meera Nair",
    consentFileName: "dummy_consent.pdf",
    iecLetterName: "IEC_Approval_Letter.pdf",
    academicMeta: { approvalNo: "IEC/2025/01" },
    datasetStats: { separationDetected: true, hr: "0.33", hrCiHi: "3.47e+33" },
    manuscript: { sections: [{ heading: "Results", text: "Test body." }] }
  });
  assert.equal(evalBlocked.ok, false);
  const evalCodes = evalBlocked.red.map((x) => x.code);
  assert.ok(evalCodes.includes("separation_or_implausible_stat"));
  assert.ok(evalCodes.includes("dummy_attachment_blocked"));

  const mdLeak = gates.checkTypographyLint("Author Contributions: Data Availability:** Available on request.");
  assert.equal(mdLeak.length, 1);
  assert.equal(mdLeak[0].code, "raw_ascii_typography_leak");
});

test("v11 upload gate: rejects blank stub PDFs & wrong-type PDFs, accepts multi-line matching IEC/consent PDFs", () => {
  const blankStub = "%PDF-1.4\n% Stub IEC PDF without page or text\n";
  const blankMeta = gates.inspectPdfBytes(blankStub, "stub-iec.pdf");
  const blankIssues = gates.validateUploadedDocument(blankMeta, "iec", { iecNumber: "IEC/KMC/2024/418" });
  assert.equal(blankIssues.length, 1);
  assert.equal(blankIssues[0].code, "blank_uploaded_pdf");
  assert.equal(blankIssues[0].severity, "P0");

  const emptyPdf = pdfFromSections("Blank", [{ heading: "Note", text: "N/A" }], { submissionMode: true });
  const emptyMeta = gates.inspectPdfBytes(emptyPdf, "empty.pdf");
  const emptyIssues = gates.validateUploadedDocument(emptyMeta, "consent", {});
  assert.equal(emptyIssues.length, 1);
  assert.equal(emptyIssues[0].code, "blank_uploaded_pdf");

  const wrongTypePdf = pdfFromSections("Restaurant Menu", [
    { heading: "Daily Specials", text: "Tomato soup, grilled sandwich, seasonal fruit bowl, and herbal tea served daily in the cafeteria." }
  ], { submissionMode: true });
  const wrongMeta = gates.inspectPdfBytes(wrongTypePdf, "wrong.pdf");
  const wrongIecIssues = gates.validateUploadedDocument(wrongMeta, "iec", { iecNumber: "IEC/KMC/2024/418" });
  assert.equal(wrongIecIssues[0].code, "wrong_type_uploaded_pdf");
  const wrongConIssues = gates.validateUploadedDocument(wrongMeta, "consent", {});
  assert.equal(wrongConIssues[0].code, "wrong_type_uploaded_pdf");

  const realIecPdf = pdfFromSections("Institutional Ethics Committee Approval Certificate", [
    { heading: "Ethics Approval", text: "Protocol IEC/KMC/2024/418 approved on 12/03/2024 by Kasturba Medical College Institutional Ethics Committee for 130 matched pairs." }
  ], { submissionMode: true });
  const realIecMeta = gates.inspectPdfBytes(realIecPdf, "iec-approval.pdf");
  assert.equal(gates.validateUploadedDocument(realIecMeta, "iec", { iecNumber: "IEC/KMC/2024/418 dated 12/03/2024" }).length, 0);
  assert.equal(gates.validateUploadedDocument(realIecMeta, "iec", { iecNumber: "IEC/OTHER/2025/999" })[0].code, "iec_document_mismatch");

  const realConPdf = pdfFromSections("Signed Written Informed Patient Consent Record", [
    { heading: "Consent Attestation", text: "Signed written informed consent was voluntarily obtained from the patient with confidentiality assurance for de-identified publication." }
  ], { submissionMode: true });
  const realConMeta = gates.inspectPdfBytes(realConPdf, "consent.pdf");
  assert.equal(gates.validateUploadedDocument(realConMeta, "consent", {}).length, 0);
});

test("v12 gates: scanManuscriptQaLanguage blocks CSV/code/column leaks & validateUploadedDocument blocks semantic consent mismatch", () => {
  const dirtyIssues = gates.scanManuscriptQaLanguage(
    "Results from sr_dataset.csv using glm(event ~ I(arm == 'pathway')) and etdrs_grade from the bound dataset."
  );
  assert.ok(dirtyIssues.length >= 4);
  assert.ok(dirtyIssues.every((x) => x.code === "qa_language_in_manuscript" && x.severity === "P0"));

  const cleanProse = "Multivariable logistic regression evaluated age, baseline eGFR, systolic blood pressure, and diabetes mellitus across 220 adults.";
  assert.equal(gates.scanManuscriptQaLanguage(cleanProse).length, 0);

  const thesisWithDict = "Multivariable regression evaluated glycated hemoglobin.\nAnnexure III. Key to Masterchart\netdrs_grade | dm_duration_yr | hba1c_pct\nReferences\n1. Cheung N.";
  assert.equal(gates.scanManuscriptQaLanguage(thesisWithDict, { isThesisMode: true }).length, 0);

  const wrongStudyConsent = pdfFromSections("Consent Record", [
    { heading: "Participant Consent", text: "Signed written informed consent voluntarily obtained for orthopedic knee arthroplasty protocol IEC/ORTHO/2025/09." }
  ], { submissionMode: true });
  const wrongStudyMeta = gates.inspectPdfBytes(wrongStudyConsent, "knee-consent.pdf");
  const semIssues = gates.validateUploadedDocument(wrongStudyMeta, "consent", {
    iecNumber: "IEC/KMC/2024/418",
    iecWaiver: false,
    studyKeywords: ["myocardial", "infarction", "cardiology"]
  });
  assert.ok(semIssues.some((x) => x.code === "consent_study_mismatch" && x.severity === "P0"));
});

test("v13 gates: checkIdentifierConsistency catches PMID mismatch & uncited trial; checkPackageCompleteness, waiver mismatch, and cover-letter QA scan", () => {
  const trials = [
    { label: "Aronson 1948", pmid: "18891458" },
    { label: "Rosenthal Chicago 1961", pmid: "14494079" }
  ];
  const badRefs = ["1. Aronson JD. Am Rev Tuberc 1948. PMID: 99999999."];
  const idIssues = gates.checkIdentifierConsistency(trials, badRefs, "Aronson 1948 showed efficacy.");
  assert.ok(idIssues.some((x) => x.code === "identifier_mismatch" && x.pmid === "18891458"));
  assert.ok(idIssues.some((x) => x.code === "identifier_mismatch" && x.study.includes("Rosenthal")));

  const goodRefs = [
    "1. Aronson JD. Am Rev Tuberc 1948. PMID: 18891458.",
    "2. Rosenthal SR. Pediatrics 1961. PMID: 14494079."
  ];
  assert.equal(gates.checkIdentifierConsistency(trials, goodRefs, "Aronson 1948 [1] and Rosenthal 1961 [2].").length, 0);

  const pkgIssues = gates.checkPackageCompleteness(["a.pdf", "a-cover-letter.pdf"], ["a.pdf", "a-cover-letter.pdf", "a-checklist.pdf", "a-analysis.R"]);
  assert.equal(pkgIssues.length, 2);
  assert.ok(pkgIssues.every((x) => x.code === "missing_package_file" && x.severity === "P0"));

  const coverLeak = gates.scanManuscriptQaLanguage("Patient Consent: Confirmed on file (case-consent.pdf)\nDataset SHA-256 Hash: 08488b5a\nVerified and pooled");
  assert.ok(coverLeak.length >= 2);
  assert.ok(coverLeak.every((x) => x.code === "qa_language_in_manuscript"));

  const wrongWaiver = pdfFromSections("IRB Exemption Notice", [
    { heading: "Exemption", text: "Institutional Review Board exemption granted for orthopedic arthroplasty retrospective chart audit." }
  ], { submissionMode: true });
  const waiverMeta = gates.inspectPdfBytes(wrongWaiver, "ortho-waiver.pdf");
  const waiverIssues = gates.validateUploadedDocument(waiverMeta, "iec", { iecWaiver: true, studyKeywords: ["isoniazid", "hepatotoxicity"] });
  assert.ok(waiverIssues.some((x) => x.code === "waiver_study_mismatch" && x.severity === "P0"));
});

test("v14 gates: scanManuscriptQaLanguage docType benchmark leaks, checkChecklistPageRefs wrong-page gate, checkIdentifierVerificationLog", () => {
  const clLeak = gates.scanManuscriptQaLanguage("We present a focused benchmark search yield from the classical controlled-trial corpus.", "cover_letter");
  assert.ok(clLeak.length >= 2);
  assert.ok(clLeak.every((x) => x.code === "qa_language_in_manuscript" && x.docType === "cover_letter" && /cover letter/i.test(x.message)));

  const chkLeak = gates.scanManuscriptQaLanguage("Arithmetically verified flow with single-source verified trial PMIDs.", "checklist");
  assert.ok(chkLeak.length >= 2);
  assert.ok(chkLeak.every((x) => x.docType === "checklist" && /checklist/i.test(x.message)));

  const pages = [
    "Title Page Sample Case Report",
    "Abstract Background Methods",
    "Timeline and Follow-up Day 90 resolution",
    "Discussion References"
  ];
  const goodItems = [
    { item: "Item 1", section: "Title", page: 1, status: "Verified", anchor: "Title Page" },
    { item: "Item 10", section: "Follow-up", page: 3, status: "Verified", anchor: "Day 90" },
    { item: "Item 12", section: "Trial registry", page: null, status: "N/A" }
  ];
  assert.equal(gates.checkChecklistPageRefs(goodItems, pages).length, 0);

  const badItems = [
    { item: "Item 10", section: "Follow-up", page: 1, status: "Verified", anchor: "Day 90" }
  ];
  const pgErr = gates.checkChecklistPageRefs(badItems, pages);
  assert.equal(pgErr.length, 1);
  assert.equal(pgErr[0].code, "checklist_page_mismatch");

  const trials = [{ label: "Aronson 1948", pmid: "18891458" }];
  const goodLog = {
    datasetSha256: "abc123",
    records: [{ pmid: "18891458", source: "NCBI PubMed E-utilities esummary", verifiedAt: "2026-12-17T00:00:00Z", verified: true }]
  };
  assert.equal(gates.checkIdentifierVerificationLog(trials, goodLog, "abc123").length, 0);
  const badLogErr = gates.checkIdentifierVerificationLog(trials, { datasetSha256: "wrong", records: [] }, "abc123");
  assert.ok(badLogErr.some((x) => x.code === "unverified_identifier"));
});

test("v15 gates: computePrismaFromRecords, checkPrismaRecordDerivation, checkProsperoVerificationLog, checkCohortBalanceConsistency, and verified-identifier QA scan", () => {
  const { computePrismaFromRecords } = require("../research-dataset-engine.js");
  const exportsArr = [
    { database: "PubMed", fileName: "sr-export-pubmed.csv", fileSha256: "h1", records: [{ record_id: "pm1" }, { record_id: "pm2" }, { record_id: "pm3" }] },
    { database: "Europe PMC", fileName: "sr-export-epmc.csv", fileSha256: "h2", records: [{ record_id: "ep1" }, { record_id: "ep2" }] }
  ];
  const scr = [
    { record_id: "sr1", consensus_stage: "excluded_title_abstract" },
    { record_id: "sr2", consensus_stage: "fulltext_excluded", exclusion_reason: "Non-controlled design" },
    { record_id: "sr3", consensus_stage: "included" },
    { record_id: "sr4", consensus_stage: "included" }
  ];
  const derived = computePrismaFromRecords(exportsArr, scr);
  assert.equal(derived.recordsIdentified, 5);
  assert.equal(derived.duplicatesRemoved, 1);
  assert.equal(derived.recordsScreened, 4);
  assert.equal(derived.recordsExcluded, 1);
  assert.equal(derived.reportsAssessed, 3);
  assert.equal(derived.reportsExcluded, 1);
  assert.equal(derived.studiesIncluded, 2);

  assert.equal(gates.checkPrismaRecordDerivation(derived, exportsArr, scr).length, 0);
  const mutatedErr = gates.checkPrismaRecordDerivation(Object.assign({}, derived, { recordsIdentified: 1264 }), exportsArr, scr);
  assert.ok(mutatedErr.some((e) => e.code === "prisma_not_derived"));
  const summaryOnlyErr = gates.checkPrismaRecordDerivation(derived, [], []);
  assert.ok(summaryOnlyErr.some((e) => e.code === "prisma_not_derived"));

  const goodProsp = {
    prosperoId: "CRD42025614892",
    verified: true,
    registryUrl: "https://www.crd.york.ac.uk/prospero/display_record.php?ID=CRD42025614892",
    registeredTitle: "Bacillus Calmette-Guerin Vaccination Against Tuberculosis",
    registeredAuthors: "Dr. Ananya Subramanian, Dr. Rohan Verma",
    registeredDate: "2025-10-14",
    source: "NIHR PROSPERO Registry",
    capturedResponseFile: "sr-prospero-registration-record.pdf",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "a1b2c3d4e5f67890a1b2c3d4e5f67890"
  };
  assert.equal(gates.checkProsperoVerificationLog("CRD42025614892", goodProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian").length, 0);
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", null, "BCG").some((e) => e.code === "unverified_prospero"));

  const smdLeak = gates.checkCohortBalanceConsistency("Baseline covariates were closely balanced (all SMD <= 0.10).", { maxBaselineSmd: "0.15" });
  assert.equal(smdLeak.length, 1);
  assert.equal(smdLeak[0].code, "cohort_balance_contradiction");
  assert.equal(gates.checkCohortBalanceConsistency("Age differed slightly (SMD 0.15).", { maxBaselineSmd: "0.15" }).length, 0);

  const qaIdLeak = gates.scanManuscriptQaLanguage("Strengths include verified PubMed trial identifiers across all studies.", "manuscript");
  assert.ok(qaIdLeak.some((e) => e.code === "qa_language_in_manuscript"));
});

test("v16 gates: checkSearchExportIntegrity (Crossref PMID, sequential PMID, unverified export record, yield sanity), PROSPERO mismatch, cohort sensitivity", () => {
  const { computeFromDataset } = require("../research-dataset-engine.js");
  const badCrossref = [{ database: "Crossref", fileName: "cr.csv", fileSha256: "x", records: [{ doi: "10.1000/a", pmid: "123456" }] }];
  assert.ok(gates.checkSearchExportIntegrity(badCrossref, null).some((e) => e.code === "crossref_with_pmid"));

  const seqPmids = [{ database: "PubMed", fileName: "seq.csv", fileSha256: "y", query: "\"BCG\"[Title]", records: [{ pmid: "9901821" }, { pmid: "9901822" }, { pmid: "9901823" }] }];
  assert.ok(gates.checkSearchExportIntegrity(seqPmids, null).some((e) => e.code === "synthetic_identifier_detected"));

  const broadLow = [{ database: "PubMed", fileName: "pm.csv", fileSha256: "z", query: "(\"BCG Vaccine\"[MeSH]) AND (\"Tuberculosis\"[MeSH])", records: [{ pmid: "18891458" }] }];
  assert.ok(gates.checkSearchExportIntegrity(broadLow, null).some((e) => e.code === "implausible_search_yield"));

  const unvExp = [{ database: "PubMed", fileName: "pm.csv", fileSha256: "z", query: "\"BCG\"[Title] AND \"tuberculosis\"[Title]", records: [{ pmid: "18891458", title: "Aronson" }, { pmid: "99999998", title: "Missing" }] }];
  const idLog = { records: [{ pmid: "18891458", verified: true }] };
  assert.ok(gates.checkSearchExportIntegrity(unvExp, idLog).some((e) => e.code === "unverified_export_record"));

  const cleanExp = [{ database: "PubMed", fileName: "pm.csv", fileSha256: "z", query: "\"BCG\"[Title]", records: [{ pmid: "18891458", title: "Aronson" }] }];
  assert.equal(gates.checkSearchExportIntegrity(cleanExp, idLog).length, 0);

  const wrongProsp = {
    prosperoId: "CRD42025614892", verified: true, registryUrl: "https://www.crd.york.ac.uk/prospero/display_record.php?ID=CRD42025614892",
    registeredTitle: "Statins in acute coronary syndrome", registeredAuthors: "Dr. Someone Else",
    registeredDate: "2025-10-14", source: "PROSPERO", capturedResponseFile: "sr-prospero-registration-record.pdf", fetchedAt: "2026-12-17T00:00:00Z", responseSha256: "abcdef0123456789abcdef"
  };
  const misIssues = gates.checkProsperoVerificationLog("CRD42025614892", wrongProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian");
  assert.equal(misIssues.filter((x) => x.code === "prospero_mismatch").length, 2);

  const cohCsv = [
    "id,arm,age,sex,followup_years,event,egfr_decline,rrt,death_censored,ltfu,dual_therapy_6m,egfr_slope,baseline_egfr,sbp,diabetes",
    ...Array.from({ length: 12 }, (_, i) => `${i + 1},pathway,55,1,${i === 11 ? "0.7" : "1.0"},${i < 2 ? 1 : 0},${i < 2 ? 1 : 0},0,${i === 11 ? 1 : 0},0,1,-1.5,40,130,0`),
    ...Array.from({ length: 12 }, (_, i) => `${i + 13},usual,56,1,${i === 11 ? "0.7" : "1.0"},${i < 5 ? 1 : 0},${i < 5 ? 1 : 0},0,0,${i === 11 ? 1 : 0},0,-3.5,38,136,1`)
  ].join("\n");
  const cohRes = computeFromDataset("cohort", cohCsv);
  assert.equal(cohRes.stats.sensNTotal, 22);
  assert.ok(Number(cohRes.stats.sensAdjOr) > 0);
});

test("v17 gates: fixture_prospero_source, search export raw integrity (truncated, non-contiguous, peer review, date mismatch), checkDocumentDepth", () => {
  const fixProsp = {
    prosperoId: "CRD42025614892",
    verified: true,
    registryUrl: "https://www.crd.york.ac.uk/prospero/display_record.php?ID=CRD42025614892",
    registeredTitle: "Bacillus Calmette-Guerin Vaccination Against Tuberculosis",
    registeredAuthors: "Dr. Ananya Subramanian",
    registeredDate: "2025-10-14",
    source: "QA Test Fixture PROSPERO Registry HTTP JSON Endpoint",
    capturedResponseFile: "sr-prospero-registration-record.pdf",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "abcdef0123456789abcdef01"
  };
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", fixProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian").some((e) => e.code === "fixture_prospero_source"));

  const truncExp = [{ database: "OpenAlex", fileName: "oa.csv", fileSha256: "a", totalHits: 120, records: [{ record_id: "OA-01", doi: "10.1000/a", title: "BCG trial A" }] }];
  assert.ok(gates.checkSearchExportIntegrity(truncExp, null).some((e) => e.code === "truncated_search_export"));

  const nonContig = [{ database: "OpenAlex", fileName: "oa.csv", fileSha256: "a", totalHits: 2, records: [{ record_id: "OA-01", doi: "10.1000/a", title: "Trial 1" }, { record_id: "OA-04", doi: "10.1000/b", title: "Trial 4" }] }];
  assert.ok(gates.checkSearchExportIntegrity(nonContig, null).some((e) => e.code === "non_contiguous_export_ids"));

  const peerRev = [{ database: "Crossref", fileName: "cr.csv", fileSha256: "b", totalHits: 1, records: [{ record_id: "CR-01", doi: "10.3410/f.1", title: "Faculty Opinions recommendation of BCG protection" }] }];
  assert.ok(gates.checkSearchExportIntegrity(peerRev, null).some((e) => e.code === "peer_review_artefact_in_export"));

  const dateMis = gates.checkSearchExportIntegrity([{ database: "PubMed", fileName: "pm.csv", records: [{ record_id: "PM-01", pmid: "18891458", title: "Aronson" }] }], null, { searchThroughDate: "2026-11-30", executedAt: "2026-12-17T02:00:00Z" });
  assert.ok(dateMis.some((e) => e.code === "search_date_mismatch"));

  const shallowThesis = gates.checkDocumentDepth("thesis", [
    { id: "abstract", text: "Short abstract." },
    { id: "literature", text: Array.from({ length: 450 }, () => "word").join(" ") }
  ], 22);
  assert.ok(shallowThesis.some((e) => e.code === "thesis_rol_depth_insufficient"));
  assert.ok(shallowThesis.some((e) => e.code === "thesis_total_depth_insufficient"));
  assert.ok(shallowThesis.some((e) => e.code === "thesis_ref_count_insufficient"));

  const deepThesis = gates.checkDocumentDepth("thesis", [
    { id: "literature", text: Array.from({ length: 1650 }, () => "word").join(" ") },
    { id: "discussion", text: Array.from({ length: 3000 }, () => "word").join(" ") }
  ], 32);
  assert.equal(deepThesis.length, 0);
});

test("v18 gates: prospero_upload_only_unverified, prospective_claim_unverified, honest unverified fallback, and strict truncated ratio regardless of samplingRule", () => {
  const uploadOnlyProsp = {
    prosperoId: "CRD42025614892",
    verified: true,
    verificationMethod: "upload_only",
    registryUrl: "https://www.crd.york.ac.uk/prospero/display_record.php?ID=CRD42025614892",
    registeredTitle: "Bacillus Calmette-Guerin Vaccination Against Tuberculosis",
    registeredAuthors: "Dr. Ananya Subramanian",
    registeredDate: "2025-10-14",
    source: "User-Uploaded NIHR PROSPERO Registration Record PDF",
    capturedResponseFile: "sr-prospero-registration-record.pdf",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "abcdef0123456789abcdef01"
  };
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", uploadOnlyProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian").some((e) => e.code === "prospero_upload_only_unverified"));

  const honestUnvProsp = {
    prosperoId: "CRD42025614892",
    verified: false,
    verificationStatus: "not independently verified",
    registryUrl: "https://www.crd.york.ac.uk/PROSPERO/view/CRD42025614892",
    registeredTitle: null,
    registeredAuthors: null,
    registeredDate: null,
    registeredMetadataSource: "user-asserted",
    source: "NIHR PROSPERO Live API Lookup (crd.york.ac.uk)",
    capturedResponseFile: "sr-prospero-live-check.json",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "abcdef0123456789abcdef01"
  };
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", honestUnvProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian", "Prospectively registered on PROSPERO CRD42025614892.").some((e) => e.code === "prospective_claim_unverified"));
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", honestUnvProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian", "Registered protocol identifier submitted by authors (CRD42025614892); independent automated registry verification unavailable.").some((e) => e.code === "unverified_prospero_id_in_manuscript"));
  assert.equal(gates.checkProsperoVerificationLog("CRD42025614892", honestUnvProsp, "Bacillus Calmette-Guerin Vaccination Against Tuberculosis", "Dr. Ananya Subramanian", "Protocol registration not independently verified.").length, 0);

  const sampledTruncExp = [{
    database: "Crossref",
    fileName: "cr.csv",
    fileSha256: "a",
    totalHits: 846408,
    samplingRule: "Top 25 relevance-ranked journal articles",
    records: Array.from({ length: 25 }, (_, i) => ({ record_id: `CR-${i + 1}`, doi: `10.1000/r${i + 1}`, title: `BCG study ${i + 1}` }))
  }];
  assert.ok(gates.checkSearchExportIntegrity(sampledTruncExp, null).some((e) => e.code === "truncated_search_export"));
});

test("v19 gates + HARD RULE 2: unverified_prospero_id_in_manuscript, unverified_prospero_metadata_asserted, sentinel_missed_by_general_search, and buildGuidedRecovery", () => {
  const unvWithMeta = {
    prosperoId: "CRD42025614892",
    verified: false,
    verificationStatus: "not independently verified",
    registryUrl: "https://www.crd.york.ac.uk/PROSPERO/view/CRD42025614892",
    registeredTitle: "Invented Title Not In SPA HTML",
    registeredAuthors: "Dr. Ananya Subramanian",
    registeredDate: "2025-10-14",
    source: "NIHR PROSPERO Live API Lookup",
    capturedResponseFile: "sr-prospero-live-check.json",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "abcdef0123456789abcdef01"
  };
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", unvWithMeta, "BCG Review", "Dr. Ananya Subramanian", "Protocol registration not independently verified.").some((e) => e.code === "unverified_prospero_metadata_asserted"));

  const unvClean = {
    prosperoId: "CRD42025614892",
    verified: false,
    verificationStatus: "not independently verified",
    registryUrl: "https://www.crd.york.ac.uk/PROSPERO/view/CRD42025614892",
    registeredTitle: null,
    registeredAuthors: null,
    registeredDate: null,
    registeredMetadataSource: "user-asserted",
    source: "NIHR PROSPERO Live API Lookup",
    capturedResponseFile: "sr-prospero-live-check.json",
    fetchedAt: "2026-12-17T00:00:00Z",
    responseSha256: "abcdef0123456789abcdef01"
  };
  assert.ok(gates.checkProsperoVerificationLog("CRD42025614892", unvClean, "BCG Review", "Dr. Ananya Subramanian", "Protocol registration not independently verified.", "Cover letter cites CRD42025614892.").some((e) => e.code === "unverified_prospero_id_in_manuscript"));
  assert.equal(gates.checkProsperoVerificationLog("CRD42025614892", unvClean, "BCG Review", "Dr. Ananya Subramanian", "Protocol registration not independently verified.", "Cover letter states protocol registration not independently verified.").length, 0);

  const sentinelIds = ["18891458", "18102809", "14494079", "326347", "7005086"];
  const missedSentinelExp = [{
    database: "PubMed MeSH General",
    fileName: "mesh.csv",
    isGeneralStrategy: true,
    query: "(\"BCG Vaccine\"[MeSH Terms]) AND \"Tuberculosis\"[MeSH Terms]",
    totalHits: 2,
    records: [{ pmid: "18891458", title: "Protective vaccination" }, { pmid: "326347", title: "MRC" }]
  }];
  assert.ok(gates.checkSearchExportIntegrity(missedSentinelExp, null, { sentinelIdentifiers: sentinelIds }).some((e) => e.code === "sentinel_missed_by_general_search"));

  const handAuthorExp = [{
    database: "PubMed MeSH General",
    fileName: "mesh.csv",
    isGeneralStrategy: true,
    query: "(\"BCG Vaccine\"[MeSH Terms]) OR Aronson[au]",
    totalHits: 5,
    records: sentinelIds.map((p) => ({ pmid: p, title: "Trial " + p }))
  }];
  assert.ok(gates.checkSearchExportIntegrity(handAuthorExp, null, { sentinelIdentifiers: sentinelIds }).some((e) => e.code === "sentinel_missed_by_general_search"));

  const cleanSentinelExp = [{
    database: "PubMed MeSH General",
    fileName: "mesh.csv",
    isGeneralStrategy: true,
    query: "(\"BCG Vaccine\"[MeSH Terms] OR \"Mycobacterium bovis\"[MeSH Terms]) AND \"Tuberculosis\"[MeSH Terms]",
    totalHits: 5,
    records: sentinelIds.map((p) => ({ pmid: p, title: "Trial " + p }))
  }];
  assert.equal(gates.checkSearchExportIntegrity(cleanSentinelExp, null, { sentinelIdentifiers: sentinelIds }).length, 0);

  const guidedEval = gates.evaluateManuscript({
    submissionMode: true,
    requireEthicsCheck: true,
    requireConsentCheck: true,
    requireProsperoVerification: true,
    prosperoId: "CRD42025614892",
    prosperoVerificationLog: unvClean,
    project: { studyType: "Systematic Review and Meta-Analysis", title: "BCG Systematic Review" },
    manuscript: {
      title: "BCG Systematic Review",
      sections: [{ heading: "Methods", text: "Prospectively registered on PROSPERO CRD42025614892." }]
    }
  });
  assert.equal(guidedEval.light, "RED");
  assert.ok(guidedEval.red.length >= 1);
  for (const issue of guidedEval.red) {
    assert.ok(issue.guidance && issue.guidance.plainEnglishWhat && issue.guidance.plainEnglishWhy && issue.guidance.exactNextStep && issue.guidance.inAppHelp);
    if (issue.guidance.walkthroughVideo) {
      assert.ok(issue.guidance.walkthroughVideo.oembedVerified === true && issue.guidance.walkthroughVideo.url.startsWith("https://www.youtube.com/watch?v="));
    } else {
      assert.ok(issue.guidance.walkthroughVideoNote);
    }
  }
  const prospIssue = guidedEval.red.find((i) => /prospero|prospective/i.test(i.code));
  assert.ok(prospIssue && prospIssue.guidance.walkthroughVideo && prospIssue.guidance.walkthroughVideo.oembedVerified === true);
  assert.ok(prospIssue && prospIssue.guidance.iDontHaveOnePath && Array.isArray(prospIssue.guidance.iDontHaveOnePath.steps) && prospIssue.guidance.prefilledFields.studyTitle === "BCG Systematic Review");
});

test("v20 gates: bespoke_search_clause_detected, checkGuidanceQuality (generic_guidance_text & guidance_video_topic_mismatch), and registry-vs-database PRISMA split", () => {
  const { computePrismaFromRecords } = require("../research-dataset-engine.js");
  const bespokeExp = [{
    database: "PubMed PICO General",
    fileName: "pm-pico.csv",
    isPicoGeneralStrategy: true,
    query: "(\"BCG Vaccine\"[MeSH Terms]) AND \"Tuberculosis\"[MeSH Terms] AND (\"Conference Proceedings\"[Publication Type] OR \"statistically analyzed\"[ti])",
    totalHits: 2,
    records: [{ pmid: "326347", title: "MRC" }, { pmid: "7005086", title: "Madras" }]
  }];
  assert.ok(gates.checkSearchExportIntegrity(bespokeExp, null).some((e) => e.code === "bespoke_search_clause_detected"));

  const cleanPicoExp = [{
    database: "PubMed PICO General",
    fileName: "pm-pico.csv",
    isPicoGeneralStrategy: true,
    query: "(\"BCG Vaccine\"[MeSH Terms] OR \"Mycobacterium bovis\"[MeSH Terms]) AND \"Tuberculosis\"[MeSH Terms] AND \"Randomized Controlled Trial\"[Publication Type]",
    totalHits: 2,
    records: [{ pmid: "326347", title: "MRC" }, { pmid: "7005086", title: "Madras" }]
  }];
  assert.equal(gates.checkSearchExportIntegrity(cleanPicoExp, null).length, 0);

  const genericDup = [
    { code: "code_a", plainEnglishWhat: "Same generic text repeated.", prefilledFields: { institution: "CMC Vellore" }, walkthroughVideo: null },
    { code: "code_b", plainEnglishWhat: "Same generic text repeated.", prefilledFields: { institution: "CMC Vellore" }, walkthroughVideo: null },
    { code: "code_c", plainEnglishWhat: "Same generic text repeated.", prefilledFields: { institution: "CMC Vellore" }, walkthroughVideo: null }
  ];
  assert.ok(gates.checkGuidanceQuality(genericDup).some((e) => e.code === "generic_guidance_text"));

  const placeholderPrefill = [
    { code: "missing_ethics_approval", plainEnglishWhat: "Unique message.", prefilledFields: { institution: "Your Medical Institution" }, walkthroughVideo: gates.VERIFIED_WALKTHROUGH_VIDEOS.iec }
  ];
  assert.ok(gates.checkGuidanceQuality(placeholderPrefill).some((e) => e.code === "generic_guidance_text"));

  const wrongVid = [
    { code: "truncated_search_export", plainEnglishWhat: "Search truncated.", prefilledFields: { institution: "CMC Vellore" }, walkthroughVideo: gates.VERIFIED_WALKTHROUGH_VIDEOS.dataset }
  ];
  assert.ok(gates.checkGuidanceQuality(wrongVid).some((e) => e.code === "guidance_video_topic_mismatch"));

  const realCtx = { studyType: "Systematic Review", title: "BCG Review", authorsText: "Dr. Ananya Subramanian", institution: "CMC Vellore", pico: { population: "Unvaccinated humans", intervention: "Primary BCG", comparator: "Unvaccinated control", outcome: "Incident TB" } };
  const sampleGuides = [
    "unverified_prospero_id_in_manuscript", "missing_ethics_approval", "missing_patient_consent",
    "missing_dataset_traceability", "truncated_search_export", "bespoke_search_clause_detected",
    "sentinel_missed_by_general_search", "qa_language_in_manuscript", "checklist_page_mismatch", "missing_package_file"
  ].map((c) => gates.buildGuidedRecovery({ code: c, message: "Flagged " + c }, realCtx));
  assert.equal(gates.checkGuidanceQuality(sampleGuides).length, 0);

  const prismaSplit = computePrismaFromRecords([
    { database: "PubMed", sourceType: "database", records: [{ pmid: "1" }, { pmid: "2" }] },
    { database: "ClinicalTrials.gov", sourceType: "register", records: [{ nct_id: "NCT1" }] }
  ], [
    { record_id: "r1", consensus_stage: "included" },
    { record_id: "r2", consensus_stage: "excluded_title_abstract" }
  ]);
  assert.equal(prismaSplit.recordsFromDatabases, 2);
  assert.equal(prismaSplit.recordsFromRegisters, 1);
  assert.equal(prismaSplit.recordsIdentified, 3);
  assert.equal(prismaSplit.duplicatesRemoved, 1);
});

test("v21 gates: unresolved_template_variable, synthetic_screening_provenance, prisma_arm_double_count, unverified_sentinel_lock & video topic validation", () => {
  const { computePrismaFromRecords } = require("../research-dataset-engine.js");
  const tplIssues = gates.scanUnresolvedTemplateVariables([
    "Clean title page",
    "Discussion reports (${pSensRet}/${pSensTot}) and ${dp.recordsFromDatabases} with undefined / NaN and [object Object]."
  ], { docType: "manuscript" });
  assert.ok(tplIssues.some((e) => e.code === "unresolved_template_variable" && e.page === 2 && e.line === 1 && e.sample === "${pSensRet}"));
  const gTpl = gates.buildGuidedRecovery(tplIssues[0], { studyType: "sr", title: "BCG SR" });
  assert.equal(gTpl.walkthroughVideo, null);
  assert.match(gTpl.plainEnglishWhat, /page 2.*line 1/i);

  const syntheticRows = Array.from({ length: 6 }, (_, i) => ({
    record_id: "R" + i,
    reviewer1_timestamp: new Date(1700000000000 + i * 45000).toISOString(),
    reviewer2_timestamp: new Date(1700000000000 + i * 45000 + 15000).toISOString()
  }));
  assert.ok(gates.checkScreeningProvenanceIntegrity(syntheticRows, null, "Screened").some((e) => e.code === "synthetic_screening_provenance"));
  assert.ok(gates.checkScreeningProvenanceIntegrity([], { isFixtureScreening: true, timestampsBackfilled: false }, "All records were screened independently in duplicate with timestamped reviewer provenance.").some((e) => e.code === "synthetic_screening_provenance"));
  assert.ok(gates.checkScreeningProvenanceIntegrity([
    { record_id: "R1", reviewer1_timestamp: "", reviewer2_timestamp: "" }
  ], { isFixtureScreening: true, provenanceMode: "QA_TEST_FIXTURE_SCREENING", timestampsBackfilled: false, screeningModeUsed: "single_reviewer_ai_assisted_triage_fixture" }, "Screened under disclosed single-reviewer automated triage fixture under PRISMA 2020 Item 8.").some((e) => e.code === "fixture_screening_in_green"));
  assert.equal(gates.checkScreeningProvenanceIntegrity([
    { record_id: "R1", consensus_stage: "included", reviewer1_timestamp: "", reviewer2_timestamp: "" }
  ], {
    isFixtureScreening: false,
    authenticatedSessionId: "sess_auth_01",
    authenticatedUser: "Dr. Ananya Subramanian",
    provenanceMode: "REAL_WIZARD_SINGLE_REVIEWER_WITH_AUTOMATED_PREFILTER",
    timestampsBackfilled: false,
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    clinicianWizardEvents: [{ record_id: "R1", action: "adjudicated_include", timestamp: "2026-12-17T06:50:00Z" }]
  }, "Screened via disclosed single-reviewer wizard evaluation with automated title/abstract pre-filter under PRISMA 2020 Item 8.", "2026-12-17T06:40:00Z").length, 0);

  const pubmedOverlapExports = [
    { database: "PubMed (MEDLINE)", sourceType: "database", fileName: "pm1.csv", fileSha256: "h1", records: [{ pmid: "1", title: "T1" }, { pmid: "2", title: "T2" }] },
    { database: "PubMed (MEDLINE PICO-Only General Strategy)", sourceType: "database", fileName: "pm2.csv", fileSha256: "h2", records: [{ pmid: "2", title: "T2" }, { pmid: "3", title: "T3" }] },
    { database: "ClinicalTrials.gov", sourceType: "register", fileName: "ct.csv", fileSha256: "h3", records: [{ nct_id: "NCT1", title: "Study 1" }] }
  ];
  const scr3 = [
    { record_id: "r1", pmid: "1", consensus_stage: "included" },
    { record_id: "r2", pmid: "2", consensus_stage: "excluded_title_abstract" },
    { record_id: "r3", pmid: "3", consensus_stage: "excluded_title_abstract" },
    { record_id: "ct1", nct_id: "NCT1", consensus_stage: "excluded_title_abstract" }
  ];
  const uPrisma = computePrismaFromRecords(pubmedOverlapExports, scr3);
  assert.equal(uPrisma.rawDatabaseArmSum, 4);
  assert.equal(uPrisma.recordsFromDatabases, 3);
  assert.equal(uPrisma.recordsFromRegisters, 1);
  assert.equal(uPrisma.recordsIdentified, 4);
  assert.equal(uPrisma.duplicatesRemoved, 0);
  assert.equal(gates.checkPrismaRecordDerivation(uPrisma, pubmedOverlapExports, scr3).length, 0);
  const dblPrisma = Object.assign({}, uPrisma, { recordsIdentified: 5, recordsFromDatabases: 4, duplicatesRemoved: 1 });
  assert.ok(gates.checkPrismaRecordDerivation(dblPrisma, pubmedOverlapExports, scr3).some((e) => e.code === "prisma_arm_double_count"));

  assert.ok(gates.checkGuidanceQuality([
    { code: "missing_real_authors", plainEnglishWhat: "Author names empty.", prefilledFields: {}, walkthroughVideo: gates.VERIFIED_WALKTHROUGH_VIDEOS.declarations },
    { code: "missing_corresponding_email", plainEnglishWhat: "Email empty.", prefilledFields: {}, walkthroughVideo: gates.VERIFIED_WALKTHROUGH_VIDEOS.declarations },
    { code: "cohort_balance_contradiction", plainEnglishWhat: "SMD mismatch.", prefilledFields: {}, walkthroughVideo: gates.VERIFIED_WALKTHROUGH_VIDEOS.dataset }
  ]).filter((e) => e.code === "guidance_video_topic_mismatch").length === 3);

  const realCtx21 = { studyType: "case", title: "DILI Case", authorsText: "Dr. M. Nair", institution: "St. John's", pico: { population: "Adults", intervention: "INH", comparator: "None", outcome: "DILI" } };
  const cleanGuides21 = [
    "missing_real_authors", "missing_corresponding_email", "demo_submission_blocked",
    "cohort_balance_contradiction", "matched_requires_conditional",
    "unresolved_template_variable", "synthetic_screening_provenance", "prisma_arm_double_count", "unverified_sentinel_lock",
    "prisma_title_collision_drop", "fixture_screening_in_green"
  ].map((c) => gates.buildGuidedRecovery({ code: c, message: "Flagged " + c }, realCtx21));
  assert.equal(gates.checkGuidanceQuality(cleanGuides21).length, 0);

  const { sha256Hex } = require("../research-dataset-engine.js");
  const validLockPayload = "18891458\n326347\n";
  const validLockSha = sha256Hex(validLockPayload);
  assert.ok(gates.checkSentinelLockEvidence("Tested against externally locked sentinels.", null, "2026-12-17T12:00:00Z").some((e) => e.code === "unverified_sentinel_lock"));
  assert.ok(gates.checkSentinelLockEvidence("2/5 sensitivity against sentinels from Colditz 1994 and Mangtani 2014 locked pre-query.", null, "2026-12-17T12:00:00Z").some((e) => e.code === "unverified_sentinel_lock"));
  assert.equal(gates.checkSentinelLockEvidence("Tested against externally locked sentinels.", {
    lockedAt: "2026-12-17T11:55:00Z",
    distinctWizardEvent: true,
    canonicalSerializationFormat: "newline_sorted_unique_ids_utf8",
    canonicalPayload: validLockPayload,
    sentinelListSha256: validLockSha,
    sentinelList: ["18891458", "326347"]
  }, "2026-12-17T12:00:00Z").length, 0);
});

test("v22 gates: non-conflicting title-collision dedup & prisma_title_collision_drop, fixture_screening_in_green, recomputable sentinel hash & gap", () => {
  const { computePrismaFromRecords, sha256Hex } = require("../research-dataset-engine.js");
  const collisionExports = [
    {
      database: "PubMed (MEDLINE General MeSH+Abstract)",
      sourceType: "database",
      fileName: "mesh.csv",
      fileSha256: "hmesh",
      records: [
        { record_id: "PMM-001", pmid: "900001", title: "BCG vaccination" },
        { record_id: "PMM-002", pmid: "6112370", title: "BCG vaccination" }
      ]
    }
  ];
  const scrAll = [
    { record_id: "PMM-001", pmid: "900001", consensus_stage: "excluded_title_abstract" },
    { record_id: "PMM-002", pmid: "6112370", consensus_stage: "excluded_title_abstract" }
  ];
  const prismaOk = computePrismaFromRecords(collisionExports, scrAll);
  assert.equal(prismaOk.recordsIdentified, 2);
  assert.equal(prismaOk.duplicatesRemoved, 0);
  assert.equal(gates.checkPrismaRecordDerivation(prismaOk, collisionExports, scrAll).length, 0);

  const scrDropped = [
    { record_id: "PMM-001", pmid: "900001", consensus_stage: "excluded_title_abstract" }
  ];
  assert.ok(gates.checkPrismaRecordDerivation(Object.assign({}, prismaOk, { recordsScreened: 1, duplicatesRemoved: 1, recordsExcluded: 1 }), collisionExports, scrDropped).some((e) => e.code === "prisma_title_collision_drop" && e.droppedPmids.includes("6112370")));

  const lockPayload = "18891458\n326347\n";
  const goodSha = sha256Hex(lockPayload);
  assert.ok(gates.checkSentinelLockEvidence("Sentinels from prior systematic reviews.", {
    lockedAt: "2026-12-17T11:59:59.983Z",
    canonicalSerializationFormat: "newline_sorted_unique_ids_utf8",
    canonicalPayload: lockPayload,
    sentinelListSha256: "badhash0000",
    sentinelList: ["18891458", "326347"]
  }, "2026-12-17T12:00:00.000Z").some((e) => e.code === "unverified_sentinel_lock"));
  assert.ok(gates.checkSentinelLockEvidence("Evaluated against externally locked sentinels.", {
    lockedAt: "2026-12-17T11:59:59.983Z",
    canonicalSerializationFormat: "newline_sorted_unique_ids_utf8",
    canonicalPayload: lockPayload,
    sentinelListSha256: goodSha,
    sentinelList: ["18891458", "326347"]
  }, "2026-12-17T12:00:00.000Z").some((e) => e.code === "unverified_sentinel_lock"));
  assert.equal(gates.checkSentinelLockEvidence("Evaluated against sentinels from prior systematic reviews (Colditz 1994 and Mangtani 2014).", {
    lockedAt: "2026-12-17T11:55:00Z",
    canonicalSerializationFormat: "newline_sorted_unique_ids_utf8",
    canonicalPayload: lockPayload,
    sentinelListSha256: goodSha,
    sentinelList: ["18891458", "326347"]
  }, "2026-12-17T12:00:00.000Z").length, 0);
});

test("v23 gates: event-derived screening provenance (relabel_fixture_as_real, batch_timestamp_events, genuine distinct-event session GREEN)", () => {
  const ftScr = [
    { record_id: "FT1", consensus_stage: "included", reviewer1_timestamp: "", reviewer2_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter" },
    { record_id: "FT2", consensus_stage: "fulltext_excluded", reviewer1_timestamp: "", reviewer2_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter" },
    { record_id: "FT3", consensus_stage: "fulltext_excluded", reviewer1_timestamp: "", reviewer2_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter" },
    { record_id: "FT4", consensus_stage: "fulltext_excluded", reviewer1_timestamp: "", reviewer2_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter" },
    { record_id: "FT5", consensus_stage: "fulltext_excluded", reviewer1_timestamp: "", reviewer2_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter" }
  ];
  const relabeledIssues = gates.checkScreeningProvenanceIntegrity(ftScr, {
    isFixtureScreening: false,
    provenanceMode: "REAL_WIZARD_SINGLE_REVIEWER_WITH_AUTOMATED_PREFILTER",
    timestampsBackfilled: false,
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    clinicianWizardEvents: []
  }, "Screened via disclosed single-reviewer wizard evaluation with automated title/abstract pre-filter under PRISMA 2020 Item 8.", "2026-12-17T06:57:00Z");
  assert.ok(relabeledIssues.some((e) => e.code === "relabel_fixture_as_real"));

  const batchEvents = ftScr.map((r) => ({ record_id: r.record_id, action: "adjudicated", timestamp: "2026-12-17T06:58:00.717Z" }));
  const batchIssues = gates.checkScreeningProvenanceIntegrity(ftScr, {
    isFixtureScreening: false,
    authenticatedSessionId: "sess_batch_01",
    authenticatedUser: "Dr. Ananya Subramanian",
    provenanceMode: "REAL_WIZARD_SINGLE_REVIEWER_WITH_AUTOMATED_PREFILTER",
    timestampsBackfilled: false,
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    clinicianWizardEvents: batchEvents
  }, "Screened via disclosed single-reviewer wizard evaluation with automated title/abstract pre-filter under PRISMA 2020 Item 8.", "2026-12-17T06:57:00Z");
  assert.ok(batchIssues.some((e) => e.code === "batch_timestamp_events"));

  const irregularOffsetsSec = [0, 23, 64, 91, 148];
  const baseMs = Date.parse("2026-12-17T07:10:00Z");
  const realEvents = ftScr.map((r, i) => ({
    record_id: r.record_id,
    action: "adjudicated",
    timestamp: new Date(baseMs + irregularOffsetsSec[i] * 1000).toISOString()
  }));
  const genuineIssues = gates.checkScreeningProvenanceIntegrity(ftScr, {
    isFixtureScreening: false,
    authenticatedSessionId: "sess_dr_ananya_20261217",
    authenticatedUser: "Dr. Ananya Subramanian",
    provenanceMode: "REAL_WIZARD_SINGLE_REVIEWER_WITH_AUTOMATED_PREFILTER",
    timestampsBackfilled: false,
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    clinicianWizardEvents: realEvents
  }, "Screened via disclosed single-reviewer wizard evaluation with automated title/abstract pre-filter under PRISMA 2020 Item 8.", "2026-12-17T06:57:00Z");
  assert.equal(genuineIssues.length, 0);

  for (const codeName of ["relabel_fixture_as_real", "batch_timestamp_events"]) {
    const g = gates.buildGuidedRecovery({ code: codeName, message: codeName }, { studyType: "sr", title: "BCG SR" });
    assert.equal(g.walkthroughVideo, null);
    assert.ok(g.plainEnglishWhat && g.exactNextStep && g.templateName);
  }

  const nonSrEval = gates.evaluateManuscript({
    manuscript: {
      title: "Severe Isoniazid Hepatotoxicity Case Report",
      authors: ["Dr. Priya Nair"],
      articleType: "Case Report",
      sections: [{ id: "abstract", heading: "Abstract", text: "Clinical presentation and serial ALT values." }]
    },
    project: { studyType: "case-report" },
    studyType: "case-report",
    screeningProvenance: null,
    requirePrismaRecordDerivation: false
  });
  assert.equal((nonSrEval.red || []).some((r) => r.code === "synthetic_screening_provenance" || r.code === "fixture_screening_in_green"), false);
});

test("v24 gates: checkRedPreviewBanner, checkScreeningScopeConsistency, and guided recovery entries", () => {
  assert.ok(gates.checkRedPreviewBanner("Title\nAbstract\nBody without warning", true, "manuscript").some((e) => e.code === "missing_red_preview_banner"));
  assert.equal(gates.checkRedPreviewBanner("PREVIEW - SUBMISSION BLOCKED: Automated triage fixture - Complete: Open Wizard\fPage 2", true, "manuscript").length, 0);
  assert.ok(gates.checkRedPreviewBanner("PREVIEW - SUBMISSION BLOCKED: Leftover warning\fPage 2", false, "checklist").some((e) => e.code === "red_banner_in_green_export"));
  assert.equal(gates.checkRedPreviewBanner("PRISMA 2020 Checklist\nClean submission checklist", false, "checklist").length, 0);

  const provObj = {
    taExclusionPolicy: "automated_only_by_design_prisma_item_8",
    derivedProvenance: { requiredClinicianCount: 21 }
  };
  assert.ok(gates.checkScreeningScopeConsistency(
    "Methods: pending real clinician screening confirmation across 359 title/abstract exclusions.",
    provObj,
    null
  ).some((e) => e.code === "screening_scope_mismatch"));
  assert.ok(gates.checkScreeningScopeConsistency(
    "Methods: records screened with PRISMA 2020 Item 8.",
    provObj,
    [{ plainEnglishWhat: "Review all 359 title/abstract exclusions.", exactNextStep: "Confirm all 359 title/abstract decisions." }]
  ).some((e) => e.code === "screening_scope_mismatch"));
  assert.equal(gates.checkScreeningScopeConsistency(
    "Methods: Title/abstract filtering assigned 359 exclusions automatically by design under PRISMA 2020 Item 8, scoping clinician verification to 21 flagged full-text and borderline-discrepancy records.",
    provObj,
    [{ plainEnglishWhat: "Automated triage fixture.", exactNextStep: "Confirm 21 flagged decisions (359 TA exclusions automated-only by design)." }]
  ).length, 0);

  for (const codeName of ["missing_red_preview_banner", "red_banner_in_green_export", "screening_scope_mismatch"]) {
    const g = gates.buildGuidedRecovery({ code: codeName, message: codeName, docType: "checklist" }, { studyType: "sr", title: "BCG SR" });
    assert.equal(g.walkthroughVideo, null);
    assert.ok(g.plainEnglishWhat && g.exactNextStep);
  }
});

test("v25 gates: checkScreeningCsvEventBinding, checkGreenCrossArtefactConsistency, and guided recovery entries", () => {
  const execAt = "2026-12-17T06:57:00Z";
  const t1 = "2026-12-17T07:05:11Z";
  const t2 = "2026-12-17T07:05:38Z";
  const t3 = "2026-12-17T07:06:01Z";
  const t4 = "2026-12-17T07:06:34Z";
  const t5 = "2026-12-17T07:07:12Z";
  const provGood = {
    isFixtureScreening: false,
    authenticatedSessionId: "qa_sim_sess_01",
    authenticatedUser: "Dr. Ananya Subramanian",
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    reviewers: [
      { id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", name: "Dr. Ananya Subramanian", role: "Authenticated Single Clinician Reviewer" },
      { id: "R2:Automated_TA_Prefilter_RuleEngine", name: "ResearchMD Automated TA Pre-Filter", role: "Automated Pre-Filter" }
    ],
    bulkRecordTimestampsOmittedReason: "Automated TA exclusions carry blank human timestamps by design under PRISMA 2020 Item 8.",
    clinicianWizardEvents: [
      { record_id: "R1", action: "clinician_wizard_included", timestamp: t1 },
      { record_id: "R2", action: "clinician_wizard_fulltext_excluded", timestamp: t2 },
      { record_id: "R3", action: "clinician_wizard_fulltext_excluded", timestamp: t3 },
      { record_id: "R4", action: "clinician_wizard_fulltext_excluded", timestamp: t4 },
      { record_id: "R5", action: "clinician_wizard_fulltext_excluded", timestamp: t5 }
    ]
  };
  const csvBound = [
    { record_id: "R1", consensus_stage: "included", disagreement: "yes", resolution_note: "Single-reviewer clinician confirmation overriding pre-filter", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: t1, reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "Adj:Dr_Ananya_Subramanian" },
    { record_id: "R2", consensus_stage: "fulltext_excluded", disagreement: "no", resolution_note: "Single-reviewer full-text exclusion", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: t2, reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "R3", consensus_stage: "fulltext_excluded", disagreement: "no", resolution_note: "Single-reviewer full-text exclusion", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: t3, reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "R4", consensus_stage: "fulltext_excluded", disagreement: "no", resolution_note: "Single-reviewer full-text exclusion", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: t4, reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "R5", consensus_stage: "fulltext_excluded", disagreement: "no", resolution_note: "Single-reviewer full-text exclusion", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: t5, reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "R6", consensus_stage: "excluded_title_abstract", disagreement: "no", resolution_note: "", reviewer1_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer1_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" }
  ];
  assert.equal(gates.checkScreeningCsvEventBinding(csvBound, provGood, execAt).length, 0);

  const csvUnbound = csvBound.map((r) => Object.assign({}, r, { reviewer1_id: "R1:Single_Reviewer_Pending_Dr_Ananya", reviewer1_timestamp: "", adjudicator_id: "Adj:Dr_Ananya_Subramanian" }));
  assert.ok(gates.checkScreeningCsvEventBinding(csvUnbound, provGood, execAt).some((e) => e.code === "screening_csv_event_binding_mismatch"));

  const goodPages = ["Page 1 Abstract", "Page 2 Methods section"];
  const goodIntake = { checklistVerification: { items: [{ item: "Item 5", page: 2, status: "Present", anchor: "Methods" }] } };
  assert.equal(gates.checkGreenCrossArtefactConsistency({
    manuscriptText: "Title/abstract filtering was automated-only by design under PRISMA 2020 Item 8.",
    screeningProvenance: provGood,
    intakeProvenance: goodIntake,
    pdfPages: goodPages,
    isGreen: true
  }).length, 0);

  assert.ok(gates.checkGreenCrossArtefactConsistency({
    manuscriptText: "Automated-only by design with blank reviewer timestamps.",
    screeningProvenance: Object.assign({}, provGood, {
      reviewers: [{ id: "R1:Pending", role: "Record-by-Record Confirmation Pending" }],
      bulkRecordTimestampsOmittedReason: "submission remains RED until confirmed"
    }),
    intakeProvenance: { checklistVerification: { items: [{ item: "Item 5", page: 3, status: "Present", anchor: "Methods" }] } },
    pdfPages: goodPages,
    isGreen: true
  }).some((e) => e.code === "green_cross_artefact_mismatch"));

  for (const codeName of ["screening_csv_event_binding_mismatch", "green_cross_artefact_mismatch"]) {
    const g = gates.buildGuidedRecovery({ code: codeName, message: codeName }, { studyType: "sr", title: "BCG SR" });
    assert.equal(g.walkthroughVideo, null);
    assert.ok(g.plainEnglishWhat && g.exactNextStep);
  }
});

test("v26 gates: 357/2/359 TA attribution recomputation, adjudicator scoping, consensus ban & exported_folder_incomplete", () => {
  const execAt = "2026-12-17T06:57:00Z";
  const baseTime = Date.parse("2026-12-17T07:05:00Z");
  const gapsSec = [0, 21, 49, 73, 108, 134, 169];
  const recs = [
    { record_id: "FT1", consensus_stage: "included", disagreement: "no", resolution_note: "Single-reviewer clinician confirmation", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: new Date(baseTime + gapsSec[0] * 1000).toISOString(), reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "FT2", consensus_stage: "fulltext_excluded", disagreement: "yes", resolution_note: "Single-reviewer adjudication overriding automated pre-filter", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: new Date(baseTime + gapsSec[1] * 1000).toISOString(), reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "Adj:Dr_Ananya_Subramanian" },
    { record_id: "TA1", consensus_stage: "excluded_title_abstract", disagreement: "yes", resolution_note: "Single-reviewer confirmation at abstract triage", reviewer1_id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", reviewer1_timestamp: new Date(baseTime + gapsSec[2] * 1000).toISOString(), reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "Adj:Dr_Ananya_Subramanian" },
    { record_id: "TA2", consensus_stage: "excluded_title_abstract", disagreement: "no", resolution_note: "", reviewer1_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer1_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" },
    { record_id: "TA3", consensus_stage: "excluded_title_abstract", disagreement: "no", resolution_note: "", reviewer1_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer1_timestamp: "", reviewer2_id: "R2:Automated_TA_Prefilter_RuleEngine", reviewer2_timestamp: "", adjudicator_id: "" }
  ];
  const prov = {
    isFixtureScreening: false,
    authenticatedSessionId: "qa_sim_01",
    authenticatedUser: "Dr. Ananya Subramanian",
    screeningModeUsed: "single_reviewer_wizard_events_with_automated_ta_prefilter",
    reviewers: [
      { id: "R1:Single_Reviewer_Dr_Ananya_Subramanian", role: "Authenticated Single Clinician Reviewer" },
      { id: "R2:Automated_TA_Prefilter_RuleEngine", role: "Automated Pre-Filter (2 TA exclusions automated-only by design)" }
    ],
    bulkRecordTimestampsOmittedReason: "The 2 automated-only TA exclusions keep blank timestamps; 1 clinician TA + 2 FT events are bound.",
    singleReviewerDisclosureTemplate: "Automated-only TA filter handled 2 exclusions; clinician resolved 1 TA + 2 FT.",
    clinicianWizardEvents: recs.slice(0, 3).map((r) => ({ record_id: r.record_id, timestamp: r.reviewer1_timestamp }))
  };
  assert.equal(gates.checkScreeningCsvEventBinding(recs, prov, execAt).length, 0);

  // Adjudicator stamped on non-disagreement row -> RED
  const badAdjRecs = recs.map((r, i) => i === 0 ? Object.assign({}, r, { adjudicator_id: "Adj:Dr_Ananya_Subramanian" }) : r);
  assert.ok(gates.checkScreeningCsvEventBinding(badAdjRecs, prov, execAt).some((e) => e.code === "screening_csv_event_binding_mismatch"));

  // Consensus/Unanimous wording in single-reviewer mode -> RED
  const badWordRecs = recs.map((r, i) => i === 0 ? Object.assign({}, r, { resolution_note: "Unanimous consensus full-text inclusion" }) : r);
  assert.ok(gates.checkScreeningCsvEventBinding(badWordRecs, prov, execAt).some((e) => e.code === "screening_csv_event_binding_mismatch"));

  // Attribution mismatch: total TA=3, clinician TA=1, automated-only=2, but manuscript claims 3 TA exclusions automated-only -> RED
  assert.ok(gates.checkGreenCrossArtefactConsistency({
    manuscriptText: "3 title/abstract exclusions were filtered automatically by design (3 total).",
    checklistText: "automated-only TA filter (3 exclusions by design)",
    screeningRecords: recs,
    screeningProvenance: prov,
    isGreen: true
  }).some((e) => e.code === "green_cross_artefact_mismatch"));

  // Reconciled 2 auto + 1 clinician = 3 total -> GREEN
  assert.equal(gates.checkGreenCrossArtefactConsistency({
    manuscriptText: "2 title/abstract exclusions were automated-only by design and 1 was resolved by the clinician (3 total TA exclusions).",
    checklistText: "2 automated-only TA exclusions + 1 clinician TA resolution (3 TA total)",
    screeningRecords: recs,
    screeningProvenance: prov,
    isGreen: true
  }).length, 0);

  // Package completeness: missing sr-iec-waiver-letter.pdf -> RED; present + hashed + listed -> GREEN
  assert.ok(gates.checkExportedFolderCompleteness({
    presentFileHashes: { "sr.pdf": "h1", "sr-cover-letter.pdf": "h2" },
    submissionFiles: ["sr.pdf", "sr-cover-letter.pdf"],
    intakeFields: [{ field: "iecApprovalDocument", fileName: "sr-iec-waiver-letter.pdf", fileSha256: "h_waiver" }],
    coverLetterText: "Ethics Approval: Institutional Ethics Exemption / Waiver Confirmed",
    manuscriptText: "IRB exemption confirmed."
  }).some((e) => e.code === "exported_folder_incomplete"));

  assert.equal(gates.checkExportedFolderCompleteness({
    presentFileHashes: { "sr.pdf": "h1", "sr-cover-letter.pdf": "h2", "sr-iec-waiver-letter.pdf": "h_waiver" },
    submissionFiles: ["sr.pdf", "sr-cover-letter.pdf", "sr-iec-waiver-letter.pdf"],
    intakeFields: [{ field: "iecApprovalDocument", fileName: "sr-iec-waiver-letter.pdf", fileSha256: "h_waiver" }],
    coverLetterText: "Ethics Approval: Institutional Ethics Exemption / Waiver Confirmed",
    manuscriptText: "IRB exemption confirmed."
  }).length, 0);

  const wfGuide = gates.buildGuidedRecovery({ code: "exported_folder_incomplete", message: "missing waiver", missingOrMismatched: ["sr-iec-waiver-letter.pdf"] }, { studyType: "sr", title: "BCG Systematic Review" });
  assert.equal(wfGuide.walkthroughVideo, null);
  assert.ok(wfGuide.templateName && wfGuide.exampleText && wfGuide.exactNextStep);
});

test("v27 gates: full-text exclusion misattribution blocked & all 8 previously empty + Phase 1 codes have rich guidedRecovery", () => {
  const misattrErrs = gates.checkGreenCrossArtefactConsistency({
    manuscriptText: "Automated pre-filtering completed 357 TA exclusions and automated TA pre-filtering staging 14 full-text exclusions.",
    checklistText: "357 automated-only + 2 clinician TA = 359 total",
    isGreen: true
  });
  assert.ok(misattrErrs.some((e) => e.code === "green_cross_artefact_mismatch" && /full-text exclusions/i.test(e.message)));

  const requiredCodes = [
    "generic_guidance_text",
    "guidance_video_topic_mismatch",
    "checklist_page_mismatch",
    "branding_in_submission_pdf",
    "wordcount_header_in_submission_pdf",
    "placeholder_author_in_submission_pdf",
    "missing_package_file",
    "unsigned_declarations",
    "journal_limit_exceeded",
    "dataset_validation_failed",
    "ethics_extraction_mismatch"
  ];
  const recoveredCards = requiredCodes.map((c) => gates.buildGuidedRecovery({ code: c, message: "Gate check " + c }, { title: "Real Clinical Study Title", institution: "CMC Vellore" }));
  assert.equal(gates.checkGuidanceQuality(recoveredCards).length, 0, "All v27 guidedRecovery cards must pass checkGuidanceQuality");
  for (const card of recoveredCards) {
    assert.ok(card.plainEnglishWhat && card.plainEnglishWhy && card.exactNextStep && card.templateName && card.exampleText, `Missing rich guidance fields on ${card.code}`);
  }
});

test("v28 gates: editor package purity & all 7 new Phase 1 guidedRecovery cards pass quality check", () => {
  const dirtyEditorErrs = gates.checkEditorPackagePurity(["case.pdf", "case-cover-letter.pdf", "case-phase1-guided-completion.json", "case-intake-provenance.json"]);
  assert.ok(dirtyEditorErrs.some((e) => e.code === "internal_artefact_in_editor_files" && e.leakedFiles.length === 2));
  assert.equal(gates.checkEditorPackagePurity(["case.pdf", "case-cover-letter.pdf", "case-checklist.pdf", "case-analysis.R", "case_dataset.csv"]).length, 0);

  const v28Codes = [
    "phase1_plain_english_placeholder_leak",
    "unsourced_journal_profile",
    "readiness_traffic_light_mismatch",
    "batch_signed_declarations",
    "unconfirmed_ethics_extraction",
    "internal_artefact_in_editor_files",
    "ambiguous_study_route"
  ];
  const cards = v28Codes.map((c) => gates.buildGuidedRecovery({ code: c, message: "v28 gate " + c }, { title: "Real Clinical Study Title", institution: "CMC Vellore" }));
  assert.equal(gates.checkGuidanceQuality(cards).length, 0, "All v28 guidedRecovery cards must pass checkGuidanceQuality");
  for (const card of cards) {
    assert.ok(card.plainEnglishWhat && card.plainEnglishWhy && card.exactNextStep && card.templateName && card.exampleText, `Missing rich guidance fields on ${card.code}`);
  }
});

test("v29 gates: orphan package file check, per-ambiguity route cards, and all 9 v29 guidedRecovery cards pass quality check", () => {
  const orphanErrs = gates.checkExportedFolderCompleteness({
    studyType: "case",
    studyPrefix: "case",
    enforceNoOrphans: true,
    presentFileHashes: {
      "case.pdf": "h1",
      "case-cover-letter.pdf": "h2",
      "case-unexpected-orphan.json": "h3"
    },
    editorSubmissionFiles: ["case.pdf", "case-cover-letter.pdf"],
    internalQaAndProvenanceFiles: []
  });
  assert.ok(orphanErrs.some((e) => e.code === "orphan_file_in_package_folder" && e.orphanFiles.includes("case-unexpected-orphan.json")));

  const ambCard1 = gates.buildGuidedRecovery({
    code: "ambiguous_study_route",
    ambiguityType: "thesis_vs_single_case",
    candidateRoutes: [{ routeKey: "case", oneTapPickLabel: "Pick Case Report" }],
    message: "Single patient vs PG thesis"
  }, { title: "Clinical Case", institution: "KMC Manipal" });
  const ambCard2 = gates.buildGuidedRecovery({
    code: "ambiguous_study_route",
    ambiguityType: "sr_without_pico",
    candidateRoutes: [{ routeKey: "sr", oneTapPickLabel: "Define PICO" }],
    message: "Systematic review missing PICO"
  }, { title: "BCG Meta-analysis", institution: "St Johns" });
  assert.notEqual(ambCard1.exampleText, ambCard2.exampleText);
  assert.ok(Array.isArray(ambCard1.candidateRoutes) && ambCard1.candidateRoutes.length === 1);

  const v29Codes = [
    "abstract_extraction_suspect",
    "multiple_signers_in_single_declaration",
    "orphan_file_in_package_folder",
    "messy_excel_detected",
    "ambiguous_date_format",
    "duplicate_patient_different_id",
    "typo_email_or_orcid",
    "photo_upload_instead_of_pdf",
    "skipped_required_step"
  ];
  const cards = v29Codes.map((c) => gates.buildGuidedRecovery({ code: c, message: "v29 gate " + c }, { title: "Real Clinical Study Title", institution: "CMC Vellore" }));
  assert.equal(gates.checkGuidanceQuality(cards).length, 0, "All v29 guidedRecovery cards must pass checkGuidanceQuality");
  for (const card of cards) {
    assert.ok(card.plainEnglishWhat && card.plainEnglishWhy && card.exactNextStep && card.templateName && card.exampleText, `Missing rich guidance fields on ${card.code}`);
  }

  // v30: tablesAndFigures limit card & skipped_required_step step-name consistency
  const tblCard = gates.buildGuidedRecovery({ code: "journal_limit_exceeded", limitField: "tablesAndFigures", actual: 7, limit: 5, journalName: "JAMA Network Open" }, { title: "Cohort Study" });
  assert.match(tblCard.exactNextStep, /Supplementary/i);
  const skipCard = gates.buildGuidedRecovery({ code: "skipped_required_step", message: "step3" }, { title: "Cohort Study" });
  assert.doesNotMatch(skipCard.exampleText, /Step 3 \(Ethics\)/i);
  const exOrcidCard = gates.buildGuidedRecovery({ code: "example_or_shared_orcid", value: "0000-0002-1825-0097" }, { title: "Cohort Study" });
  const qaBlockCard = gates.buildGuidedRecovery({ code: "qa_simulated_signing_export_blocked", message: "QA_SIMULATED" }, { title: "Cohort Study" });
  const domCard = gates.buildGuidedRecovery({ code: "guideline_capture_domain_mismatch", expectedDomain: "bmjopen.bmj.com", capturedDomain: "journals.plos.org" }, { title: "Cohort Study" });
  const v34Cards = [
    gates.buildGuidedRecovery({ code: "guideline_excerpt_not_in_capture", sourceUrl: "https://bmjopen.bmj.com/pages/authors/#research", captureStatus: "BLOCKED_BY_HTTP_403" }, { title: "Cross-Sectional DR Study" }),
    gates.buildGuidedRecovery({ code: "guideline_limits_unverified_check_live", sourceUrl: "https://bmjopen.bmj.com/pages/authors/#research", captureStatus: "BLOCKED_BY_HTTP_403" }, { title: "Cross-Sectional DR Study" }),
    gates.buildGuidedRecovery({ code: "model_narrative_contradiction", detail: "microalbuminuria called non-significant despite aOR 12.42, p<0.001" }, { title: "Cross-Sectional DR Study" })
  ];
  assert.equal(gates.checkGuidanceQuality([tblCard, skipCard, exOrcidCard, qaBlockCard, domCard, ...v34Cards]).length, 0);

  // v34: checkCrossSectionalModelNarrativeConsistency detects model vs narrative contradictions
  const badNarrative = "Conclusions: Duration and HbA1c were significant. Keywords: DR. Discussion: Microalbuminuria did not reach statistical significance in this cohort. Hypertension showed a positive point estimate.";
  const narrIssues = gates.checkCrossSectionalModelNarrativeConsistency(badNarrative, {
    microalbAdjOr: 12.42,
    microalbP: 0.0001,
    sbpAdjOr: 0.81,
    sbpP: 0.695
  });
  assert.ok(narrIssues.length >= 2);
  assert.ok(narrIssues.every((i) => i.code === "model_narrative_contradiction" && i.guidance));

  const goodNarrative = "Conclusions: Longer diabetes duration, higher HbA1c, and microalbuminuria were independently associated with diabetic retinopathy. Keywords: DR. Discussion: Microalbuminuria was strongly and significantly associated with DR (aOR 12.42, p < 0.001), whereas hypertension showed an inverse non-significant estimate (aOR 0.81, p = 0.695).";
  const okNarr = gates.checkCrossSectionalModelNarrativeConsistency(goodNarrative, {
    microalbAdjOr: 12.42,
    microalbP: 0.0001,
    sbpAdjOr: 0.81,
    sbpP: 0.695
  });
  assert.equal(okNarr.length, 0);

  // v35: checkEtdrsMappingConsistency catches overlapping ETDRS ranges & NPDR/STDR count mismatch
  const badEtdrs = "Methods: graded per ETDRS criteria (grade 0 = no DR; grades 1-3 = NPDR; grades 3-4 or CSMO = STDR). Results: NPDR (n = 31), STDR (n = 14).";
  const etdrsIssues = gates.checkEtdrsMappingConsistency(badEtdrs, { npdrCount: 31, stdrCount: 14 });
  assert.ok(etdrsIssues.length >= 1);
  assert.ok(etdrsIssues.every((i) => i.code === "etdrs_mapping_contradiction" && i.guidance));
  assert.equal(gates.checkGuidanceQuality(etdrsIssues.map((i) => i.guidance)).length, 0);
  const okEtdrs = "Methods: ETDRS grade 0 = no DR; grade 1 = mild-to-moderate NPDR; grades 2-3 = referable STDR. Results: NPDR (n = 31), STDR (n = 14).";
  assert.equal(gates.checkEtdrsMappingConsistency(okEtdrs, { npdrCount: 31, stdrCount: 14 }).length, 0);

  // v36: checkFlowCountBinding & guidedRecovery for unbound_flow_counts and guideline_excerpt_hash_mismatch
  const flowTxt = "Participants & Flow: 154 consecutive adults with type 2 diabetes were screened for eligibility; 14 were excluded before enrolment, leaving N = 140.";
  assert.ok(gates.checkFlowCountBinding(flowTxt, null, 140).some((i) => i.code === "unbound_flow_counts"));
  assert.equal(gates.checkFlowCountBinding(flowTxt, {
    screenedCount: 154,
    excludedCount: 14,
    analysedCount: 140,
    exclusionReasons: [{ reason: "media", count: 6 }, { reason: "laser", count: 5 }, { reason: "declined", count: 3 }]
  }, 140).length, 0);
  const v36Cards = [
    gates.buildGuidedRecovery({ code: "unbound_flow_counts", detail: "154 screened without intake" }, { title: "Cross-Sectional DR Study" }),
    gates.buildGuidedRecovery({ code: "guideline_excerpt_hash_mismatch", expectedSha: "aaaa", actualSha: "bbbb" }, { title: "Cross-Sectional DR Study" }),
    gates.buildGuidedRecovery({ code: "generated_guideline_stub_rejected", fileName: "pilot_1_rguhs_circular.pdf", sourceUrl: "https://www.rguhs.ac.in/" }, { title: "Thesis Study" }),
    gates.buildGuidedRecovery({ code: "pilot_package_mismatch", detail: "AMBER != RED" }, { title: "Thesis Study" }),
    gates.buildGuidedRecovery({ code: "pilot_identity_mismatch", detail: "Dr. Sneha != Dr. Siddharth" }, { title: "Thesis Study" }),
    gates.buildGuidedRecovery({ code: "cover_status_mismatch_when_blocked", detail: "Ready for Journal Submission" }, { title: "Thesis Study" }),
    gates.buildGuidedRecovery({ code: "unverified_genuine_claim", detail: "empty finalPackageSha256" }, { title: "Thesis Study" })
  ];
  assert.equal(gates.checkGuidanceQuality(v36Cards).length, 0);

  // v40: checkGenuinePathEvidence blocks GREEN claims without bound package hash + signing events + verified guideline
  const fakeGreen = gates.checkGenuinePathEvidence({
    guidelineStatus: "UNVERIFIED",
    reusedQaStubInStep1: true,
    derivedOutcome: { readiness: "GREEN", submissionBlocked: false, finalPackageSha256: "" }
  }, null);
  assert.ok(fakeGreen.length >= 3);
  assert.ok(fakeGreen.every((i) => i.code === "unverified_genuine_claim" && i.guidance));
  assert.equal(gates.checkGenuinePathEvidence({
    guidelineStatus: "UNVERIFIED",
    derivedOutcome: { readiness: "RED", submissionBlocked: true, finalPackageSha256: "" }
  }, null).length, 0);

  // v38: checkPilotPackageConsistency catches persona vs bound package readiness/signing contradictions
  const badPilotPkg = gates.checkPilotPackageConsistency(
    { routeKey: "cohort", derivedOutcome: { readiness: "AMBER", submissionBlocked: false }, perAuthorPhoneSigning: { mode: "AUTHENTICATED_CLINICIAN_SESSION" } },
    { readiness: "RED", submissionBlocked: true, signingVerificationBasis: "QA_SIMULATED_AUTHENTICATED_SESSION" }
  );
  assert.equal(badPilotPkg.length, 3);
  assert.ok(badPilotPkg.every((i) => i.code === "pilot_package_mismatch" && i.guidance));

  // v39: checkPilotIdentityBinding & checkCoverStatusWhenBlocked
  const badIdent = gates.checkPilotIdentityBinding(
    { routeKey: "thesis", transcript: [{ enteredValues: { authors: "Dr. Sneha Kulkarni", iecNumber: "IEC/BMCRI/2026/118" } }] },
    { fields: [{ field: "authors", value: "DR. SIDDHARTH HEGDE" }, { field: "iecNumber", value: "IEC/BMCRI/2023/112" }] },
    "Title Page\nDR. SIDDHARTH HEGDE\nIEC/BMCRI/2023/112"
  );
  assert.equal(badIdent.length, 3);
  assert.ok(badIdent.every((i) => i.code === "pilot_identity_mismatch" && i.guidance));
  const badCover = gates.checkCoverStatusWhenBlocked("Dear Editor\nStatus: Ready for Journal Submission", true);
  assert.equal(badCover.length, 2);
  assert.ok(badCover.every((i) => i.code === "cover_status_mismatch_when_blocked" && i.guidance));
  assert.equal(gates.checkCoverStatusWhenBlocked("PREVIEW - SUBMISSION BLOCKED\nStatus: PREVIEW - SUBMISSION BLOCKED", true).length, 0);

  // v41: checkBlockedEditorStatusFields scans declarations, checklistSummary, coverLetter, and editor PDFs
  const badStatusFields = gates.checkBlockedEditorStatusFields({
    coverLetter: "PREVIEW - SUBMISSION BLOCKED\nStatus: Ready for Journal Submission",
    declarations: "Submission Status: GREEN",
    checklistSummary: "Readiness Gate: GREEN (Ready)",
    manuscriptPdf: "Title without banner"
  }, true);
  assert.ok(badStatusFields.length >= 4);
  assert.ok(badStatusFields.some((i) => i.code === "cover_status_mismatch_when_blocked" && i.guidance));
  assert.ok(badStatusFields.some((i) => i.code === "red_manuscript_without_banner" && i.guidance));
  assert.equal(gates.checkBlockedEditorStatusFields({
    coverLetter: "PREVIEW - SUBMISSION BLOCKED\nStatus: PREVIEW - SUBMISSION BLOCKED (QA_SIMULATED)",
    declarations: "Submission Status: RED (PREVIEW - SUBMISSION BLOCKED)",
    checklistSummary: "Readiness Gate: RED (PREVIEW - SUBMISSION BLOCKED)",
    manuscriptPdf: "PREVIEW - SUBMISSION BLOCKED\nManuscript body",
    coverPdf: "PREVIEW - SUBMISSION BLOCKED\nCover",
    checklistPdf: "PREVIEW - SUBMISSION BLOCKED\nChecklist"
  }, true).length, 0);

  // v42: checkSmokeTestLabelIntegrity catches stripped IDENTITY_SYNC_SMOKE_TEST_ONLY label
  const strippedSmoke = gates.checkSmokeTestLabelIntegrity({ isIdentitySyncSmokeTest: false, scope: "full" }, "Cohort manuscript without smoke label");
  assert.equal(strippedSmoke.length, 2);
  assert.ok(strippedSmoke.every((i) => i.code === "strip_smoke_test_label" && i.guidance));
  assert.equal(gates.checkSmokeTestLabelIntegrity({ isIdentitySyncSmokeTest: true, scope: "identity_sync_smoke_test_only" }, "PREVIEW - SUBMISSION BLOCKED (IDENTITY_SYNC_SMOKE_TEST_ONLY)").length, 0);

  // Orchestrator genuine-path checks: ES5 check on modified files via acorn/vm parse
  const vm = require("node:vm");
  const srcFiles = ["research-dataset-engine.js", "research-phase1-guided.js", "research-screen-manuscript.js", "research-screen-screening.js", "research-submission-gates.js"];
  for (const sf of srcFiles) {
    const code = fs.readFileSync(path.join(ROOT, sf), "utf8");
    assert.doesNotThrow(() => new vm.Script(code, { filename: sf }), `${sf} must parse cleanly`);
    assert.equal(/\u2014|\u2013/.test(code) && sf === "research-submission-gates.js", false, `${sf} must not contain em/en dashes`);
  }
});

test("v47 gates: case-insensitive DOI cross-source dedup derivation & prisma_unverified_duplicate_count", () => {
  const { computePrismaFromRecords } = require("../research-dataset-engine.js");
  const exportsArr = [
    {
      database: "PubMed (MEDLINE)",
      fileName: "sr-export-pubmed.csv",
      fileSha256: "h_pm",
      records: [
        { record_id: "PM-1", pmid: "16214599", doi: "10.1016/S0140-6736(05)67145-0", title: "BCG revaccination Brazil" },
        { record_id: "PM-2", pmid: "18891458", doi: "10.1001/archinternmed.2008.1", title: "Aronson trial" }
      ]
    },
    {
      database: "OpenAlex",
      fileName: "sr-export-openalex.csv",
      fileSha256: "h_oa",
      records: [
        { record_id: "OA-2", pmid: "", doi: "10.1016/s0140-6736(05)67145-0", title: "BCG revaccination Brazil" },
        { record_id: "OA-3", pmid: "", doi: "10.1016/j.unique.2025.01", title: "Unique OpenAlex Trial" }
      ]
    }
  ];
  const scrClean = [
    { record_id: "PM-1", pmid: "16214599", consensus_stage: "excluded_title_abstract" },
    { record_id: "PM-2", pmid: "18891458", consensus_stage: "included" },
    { record_id: "OA-3", pmid: "", doi: "10.1016/j.unique.2025.01", consensus_stage: "excluded_title_abstract" }
  ];
  const derived = computePrismaFromRecords(exportsArr, scrClean);
  assert.equal(derived.recordsIdentified, 4);
  assert.equal(derived.derivedCrossSourceDuplicatesCount, 1);
  assert.equal(derived.crossSourceDuplicatePairs.length, 1);
  assert.equal(derived.crossSourceDuplicatePairs[0].matchKeyType, "exact_doi_case_insensitive");
  assert.equal(derived.crossSourceDuplicatePairs[0].sameCaseDoi, false);
  assert.equal(derived.derivedUniqueUnionCount, 3);
  assert.equal(derived.dedupPairEvidenced, true);
  assert.equal(gates.checkPrismaRecordDerivation(derived, exportsArr, scrClean).length, 0);

  // Invented balancing duplicate count (2 claimed when only 1 exact duplicate pair exists) must trigger RED + guidance
  const scrInvented = scrClean.slice(0, 2);
  const badPrisma = computePrismaFromRecords(exportsArr, scrInvented);
  const dupErrs = gates.checkPrismaRecordDerivation(badPrisma, exportsArr, scrInvented);
  assert.ok(dupErrs.some((e) => e.code === "prisma_unverified_duplicate_count"));
  const guided = gates.buildGuidedRecovery({ code: "prisma_unverified_duplicate_count", claimedDuplicates: 2, derivedCrossSourceDuplicates: 1, expectedScreened: 3 }, { title: "BCG SR", studyType: "sr" });
  assert.ok(guided && guided.plainEnglishWhat && guided.exactNextStep && /sr-duplicate-pairs\.csv/i.test(guided.exactNextStep));
});

test("v48 gates: self_adjudication_detected, blocked_declarations_all_verified_contradiction, and duplicate_checklist_limits_contradiction", () => {
  const scrBase = [
    {
      record_id: "PM-1",
      consensus_stage: "excluded_title_abstract",
      disagreement: "no",
      reviewer1_id: "RuleEngine_Automated_TA_Prefilter",
      reviewer2_id: "Automated_TA_Prefilter_RuleEngine",
      reviewer1_timestamp: "",
      reviewer2_timestamp: "",
      adjudicator_id: "",
      resolution_note: "Automated TA exclusion"
    },
    {
      record_id: "PM-2",
      consensus_stage: "included",
      disagreement: "yes",
      reviewer1_id: "R1:Ananya_Subramanian",
      reviewer2_id: "R2:Rohan_Verma",
      reviewer1_timestamp: "2026-12-18T00:05:10Z",
      reviewer2_timestamp: "2026-12-18T00:06:14Z",
      adjudicator_id: "Adj:Prof_Karthik_Narayanan",
      resolution_note: "Prof. Karthik Narayanan (third adjudicator) resolved R1 vs R2 disagreement"
    }
  ];
  const provClean = {
    isFixtureScreening: false,
    isScriptedQaRun: false,
    provenanceMode: "AUTHENTICATED_CLINICIAN_SESSION",
    screeningModeUsed: "dual_human_reviewer_with_third_adjudicator",
    authenticatedSessionId: "sess_v48_1",
    authenticatedUser: "Dr. Ananya Subramanian",
    reviewers: [
      { id: "R1:Ananya_Subramanian", name: "Dr. Ananya Subramanian", role: "Independent Reviewer 1" },
      { id: "R2:Rohan_Verma", name: "Dr. Rohan Verma", role: "Independent Reviewer 2" },
      { id: "Adj:Prof_Karthik_Narayanan", name: "Prof. Karthik Narayanan", role: "Distinct Third Adjudicator" }
    ],
    clinicianWizardEvents: [
      { record_id: "PM-2", reviewer1_id: "R1:Ananya_Subramanian", reviewer2_id: "R2:Rohan_Verma", adjudicator_id: "Adj:Prof_Karthik_Narayanan", timestamp: "2026-12-18T00:05:10Z", reviewer2_timestamp: "2026-12-18T00:06:14Z" }
    ]
  };
  assert.equal(gates.checkScreeningCsvEventBinding(scrBase, provClean, "2026-12-18T00:00:00Z").length, 0);

  const scrSelfAdj = [
    scrBase[0],
    Object.assign({}, scrBase[1], { adjudicator_id: "R1:Ananya_Subramanian", resolution_note: "Single-reviewer clinician adjudication overriding reviewer" })
  ];
  const selfIssues = gates.checkScreeningCsvEventBinding(scrSelfAdj, provClean, "2026-12-18T00:00:00Z");
  assert.ok(selfIssues.some((x) => x.code === "self_adjudication_detected"));

  const blockedFields = {
    coverLetter: "PREVIEW - SUBMISSION BLOCKED: missing item - Complete: step\nStatus: PREVIEW",
    declarations: "PREVIEW - SUBMISSION BLOCKED: missing item - Complete: step\nSubmission Status: RED (PREVIEW - SUBMISSION BLOCKED) - All guided intake, ethics, consent, signing, guidelines, and dataset gates verified.",
    checklistSummary: "Readiness Gate: RED\nJournal Limits Check: UNVERIFIED (check official URL)\nJournal Limits Check: VERIFIED_BY_USER_UPLOAD (SHA-256: abc)"
  };
  const blkIssues = gates.checkBlockedEditorStatusFields(blockedFields, true, { title: "Cohort", studyType: "cohort" });
  assert.ok(blkIssues.some((x) => x.code === "blocked_declarations_all_verified_contradiction"));
  assert.ok(blkIssues.some((x) => x.code === "duplicate_checklist_limits_contradiction"));

  for (const code of ["self_adjudication_detected", "unbound_signer_identity", "blocked_declarations_all_verified_contradiction", "duplicate_checklist_limits_contradiction"]) {
    const g = gates.buildGuidedRecovery({ code, selfAdjudicatedIds: ["PM-2"], unboundSigners: ["Prof. Rajeshwari Gowda"] }, { title: "Test", studyType: "sr" });
    assert.ok(g && g.plainEnglishWhat && g.exactNextStep && !/see above/i.test(g.plainEnglishWhat), "Missing guided recovery for " + code);
  }
});

test("v49 gates: checkFullDualHumanScreeningCompleteness blocks partial/automated TA from GREEN and ScreeningWizard supports includeAllRecordsForDualScreening", () => {
  const partialScr = [
    {
      record_id: "PM-AUTO-1",
      consensus_stage: "excluded_title_abstract",
      disagreement: "no",
      reviewer1_id: "RuleEngine_Automated_TA_Prefilter",
      reviewer2_id: "Automated_TA_Prefilter_RuleEngine",
      reviewer1_timestamp: "",
      reviewer2_timestamp: "",
      adjudicator_id: "",
      screening_mode: "automated_ta_prefilter_only_by_design"
    },
    {
      record_id: "PM-HUMAN-2",
      consensus_stage: "included",
      disagreement: "yes",
      reviewer1_id: "R1:Ananya_Subramanian",
      reviewer2_id: "R2:Rohan_Verma",
      reviewer1_timestamp: "2026-12-18T00:05:10Z",
      reviewer2_timestamp: "2026-12-18T00:06:14Z",
      adjudicator_id: "Adj:Prof_Karthik_Narayanan",
      screening_mode: "dual_human_reviewer_with_third_adjudicator"
    }
  ];
  const authProv = {
    isFixtureScreening: false,
    isScriptedQaRun: false,
    provenanceMode: "AUTHENTICATED_CLINICIAN_SESSION",
    authenticatedSessionId: "sess_real_dual_v49",
    authenticatedUser: "Dr. Ananya Subramanian"
  };
  const partialIssues = gates.checkFullDualHumanScreeningCompleteness(partialScr, authProv, { studyType: "sr", title: "BCG SR" });
  assert.ok(partialIssues.some((i) => i.code === "automation_only_ta_exclusion_blocks_green" && i.productLimitCappedRed === true && i.automationOnlyTaCount === 1 && i.guidance && !/see above/i.test(i.guidance.plainEnglishWhat)));

  const fullDualScr = [
    {
      record_id: "PM-AUTO-1",
      consensus_stage: "excluded_title_abstract",
      disagreement: "no",
      reviewer1_id: "R1:Ananya_Subramanian",
      reviewer2_id: "R2:Rohan_Verma",
      reviewer1_timestamp: "2026-12-18T00:04:01Z",
      reviewer2_timestamp: "2026-12-18T00:04:49Z",
      adjudicator_id: "",
      screening_mode: "dual_human_reviewer_with_third_adjudicator"
    },
    partialScr[1]
  ];
  assert.equal(gates.checkFullDualHumanScreeningCompleteness(fullDualScr, authProv, { studyType: "sr", title: "BCG SR" }).length, 0);

  require("../research-screen-screening.js");
  const scrWiz = globalThis.SMD_RESEARCH.screens.screening;
  const snap = scrWiz.initLocalWizard(partialScr, {
    includeAllRecordsForDualScreening: true,
    reviewerName: "Dr. Ananya Subramanian",
    reviewer2Name: "Dr. Rohan Verma",
    adjudicatorName: "Prof. Karthik Narayanan",
    isScriptedQaRun: true
  });
  assert.equal(snap.flaggedIds.length, 2, "includeAllRecordsForDualScreening must queue every record");
  assert.equal(snap.screeningProvenance.srProductLimitCappedRed, true);
  assert.equal(snap.screeningProvenance.srScreeningProductLimit.automationOnlyGreenClaimAllowed, false);

  // v51 negative test: automated 370-style load test proof (isAutomatedLoadTestProof=true) must NEVER lift the SR RED cap
  const loadTestSnap = scrWiz.initLocalWizard(fullDualScr, {
    includeAllRecordsForDualScreening: true,
    reviewerName: "Dr. Ananya Subramanian",
    reviewer2Name: "Dr. Rohan Verma",
    adjudicatorName: "Prof. Karthik Narayanan",
    screeningMode: "dual_human_reviewer_with_third_adjudicator",
    isAutomatedLoadTestProof: true,
    isScriptedQaRun: true,
    sessionId: "load_test_370_sess"
  });
  for (const row of fullDualScr) {
    scrWiz.recordDualHumanScreeningDecision(row.record_id, row.consensus_stage, row.consensus_stage, {
      reviewer1Timestamp: "2026-12-18T01:00:01Z",
      reviewer2Timestamp: "2026-12-18T01:00:25Z"
    });
  }
  const doneLoadSnap = scrWiz.getLocalWizardState();
  assert.equal(doneLoadSnap.screeningProvenance.isAutomatedLoadTestProof, true);
  assert.equal(doneLoadSnap.screeningProvenance.srProductLimitCappedRed, true);
  assert.equal(doneLoadSnap.screeningProvenance.liftsSrRedCap, false);
  assert.equal(doneLoadSnap.screeningProvenance.srScreeningProductLimit.genuineDualHumanCompletedCount, 0);
  assert.equal(doneLoadSnap.screeningProvenance.srScreeningProductLimit.simulatedDualHumanCompletedCount, 2);
  const loadTestGateIssues = gates.checkFullDualHumanScreeningCompleteness(doneLoadSnap.records, doneLoadSnap.screeningProvenance, { studyType: "sr", title: "BCG SR" });
  assert.ok(loadTestGateIssues.some((i) => i.code === "automated_load_test_cannot_lift_sr_red_cap" && i.productLimitCappedRed === true && i.liftsSrRedCap === false && i.guidance));
});
