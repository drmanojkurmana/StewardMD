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
