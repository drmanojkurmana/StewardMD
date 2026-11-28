/* test/research-thesis-topics.test.mjs - ResearchMD thesis topic finder.
 * The finder must quote a server-priced task, reuse the Plan screen's
 * sample-size formulas, and never accept a topic without verified PMIDs.
 * These are the deterministic parts; the live PubMed/Europe PMC leg is
 * exercised in the persona run, not here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  sanitizeIntake, intakeProblem, buildPrompt, sampleSizeFor, studyTypeFor,
  noveltyScore, feasibilityScore, pickJournals, scoreTopic, AI_SYSTEM,
} from "../functions/api/research/_thesis_topics.js";
import { quoteTaskPricing, researchPricingView } from "../functions/api/research/_credits.js";
import sampleSize from "../research-samplesize.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("thesis_topics is a priced server task with a real token range", () => {
  const view = researchPricingView({});
  const q = view.tasks.thesis_topics;
  assert.ok(q, "pricing catalogue has thesis_topics");
  assert.ok(q.maxMt > q.minMt, "a range, not one token");
  assert.ok(q.minMt >= 1);
  const scaled = quoteTaskPricing({}, "thesis_topics", 900);
  assert.ok(scaled.maxMt >= q.minMt);
});

test("intake validation keeps only known fields and requires the feasibility inputs", () => {
  const intake = sanitizeIntake({
    course: "MBBS 2nd year",
    speciality: "  Paediatrics ",
    monthlyCases: "55",
    monthsLeft: "24",
    resources: { lab: true, funding: "small", extra: "drop me" },
    exposure: ["Wards (inpatients)", 7, "OPD (outpatients)"],
    freeText: "x".repeat(900),
  });
  assert.equal(intake.speciality, "Paediatrics");
  assert.equal(intake.monthlyCases, 55);
  assert.equal(intake.monthsLeft, 24);
  assert.equal(intake.resources.lab, true);
  assert.equal(intake.resources.funding, "small");
  assert.equal(intake.resources.extra, undefined);
  assert.deepEqual(intake.exposure, ["Wards (inpatients)", "OPD (outpatients)"]);
  assert.equal(intake.freeText.length, 600);
  assert.equal(intakeProblem(intake), "");
  assert.match(intakeProblem(sanitizeIntake({ speciality: "Surgery", monthsLeft: 6 })), /patients/);
});

test("the prompt asks for candidates, not citations or PMIDs", () => {
  const intake = sanitizeIntake({ speciality: "Surgery", monthlyCases: 40, monthsLeft: 18 });
  const prompt = buildPrompt(intake);
  assert.match(prompt, /Do not name any paper, author, journal, DOI or PMID/);
  assert.match(AI_SYSTEM, /Never invent a citation/);
  assert.doesNotMatch(prompt, /PMID:\s*\d/);
});

test("sample size uses the same module as the Plan screen", () => {
  const a = sampleSizeFor({ kind: "singleProportion", p: 0.2, precision: 0.05 });
  const direct = sampleSize.singleProportion({ p: 0.2, precision: 0.05, dropout: 0.1 });
  assert.equal(a.needed, direct.totalWithDropout);
  assert.equal(a.paragraph, direct.paragraph);

  const b = sampleSizeFor({ kind: "twoProportions", p1: 0.3, p2: 0.15 });
  const directB = sampleSize.twoProportions({ p1: 0.3, p2: 0.15, dropout: 0.1 });
  assert.equal(b.needed, directB.totalWithDropout);

  assert.equal(sampleSizeFor({ kind: "singleProportion", p: 2, precision: 0.05 }), null);
});

test("design maps to the existing project study types and journeys", () => {
  assert.equal(studyTypeFor("cross-sectional"), "Observational Study");
  assert.equal(studyTypeFor("case-control"), "Case-control study");
  assert.equal(studyTypeFor("cohort"), "Cohort study");
  assert.equal(studyTypeFor("randomised trial"), "Randomized Controlled Trial");
});

test("fewer recent studies score as more novel, more patients score as more feasible", () => {
  assert.ok(noveltyScore(1) > noveltyScore(20));
  assert.ok(noveltyScore(20) > noveltyScore(300));
  assert.ok(feasibilityScore(100, 500) > feasibilityScore(400, 500));
  assert.ok(feasibilityScore(400, 500) > feasibilityScore(900, 500));
});

test("journal suggestions are real seed names matched by design", () => {
  const names = pickJournals("cohort", { speciality: "Surgery", subInterest: "wound care", freeText: "" }, "surgical site infection");
  assert.ok(names.length >= 1 && names.length <= 3);
  assert.ok(names.every((n) => typeof n === "string" && n.length > 3));
});

test("a scored topic carries the feasibility numbers and a sample paragraph", () => {
  const intake = sanitizeIntake({
    speciality: "Paediatrics", monthlyCases: 60, monthsLeft: 24,
    resources: { lab: true, imaging: true, followUp: true, statistician: false, funding: "small" },
  });
  const topic = {
    design: "cross-sectional", monthsNeeded: 12, ethicsRisk: "low", costRisk: "low",
    vulnerable: false, intervention: false, gap: "local data are scarce",
    sample: { kind: "singleProportion", p: 0.2, precision: 0.05 },
  };
  const evidence = { total: 120, last5: 8, india: 2, papers: [1, 2, 3].map((n) => ({ pmid: String(30000000 + n) })) };
  const out = scoreTopic(topic, evidence, intake);
  assert.equal(out.sampleSize.capacity, 1440);
  assert.ok(out.sampleSize.needed > 0);
  assert.equal(out.sampleSize.feasible, true);
  assert.ok(out.scores.overall >= 1 && out.scores.overall <= 100);
  assert.match(out.sampleSize.paragraph, /significance/);
});

test("the client screen stays ES5, has no em dash, and is wired into index.html", () => {
  const src = fs.readFileSync(path.join(root, "research-screen-topic.js"), "utf8");
  assert.doesNotMatch(src, /[\u2014\u2013]/, "no em or en dash");
  assert.doesNotMatch(src, /\b(const|let)\s+[A-Za-z_$]/, "ES5 only");
  assert.doesNotMatch(src, /=>/, "no arrow functions");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /research-screen-topic\.js\?v=scip1/);
});
