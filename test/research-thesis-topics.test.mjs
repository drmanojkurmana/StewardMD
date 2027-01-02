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
  buildTopUpPrompt, dedupeCandidates, verifyPapersAgainstPubmed, generateVerifiedTopics,
  buildRefinePrompt, refineVerifiedTopics, refineMode, relevantRecords, queryWords,
  checkLiterature,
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

test("the top-up prompt adds missing topics without repeating any title", () => {
  const intake = sanitizeIntake({ speciality: "Surgery", monthlyCases: 40, monthsLeft: 18 });
  const prompt = buildTopUpPrompt(intake, ["Accepted one"], ["Dropped two"], 2);
  assert.match(prompt, /Propose exactly 2 new feasible thesis topics/);
  assert.match(prompt, /Already accepted: Accepted one/);
  assert.match(prompt, /Rejected by the paper check: Dropped two/);
  assert.match(prompt, /Do not name any paper, author, journal, DOI or PMID/);
  assert.match(prompt, /2 to 5 plain literature keywords/);
});

test("candidates with the same title, even with punctuation or case changes, are not checked twice", () => {
  const kept = dedupeCandidates([
    { title: "Oxygen timing in severe pneumonia!" },
    { title: "oxygen TIMING in severe pneumonia" },
    { title: "Vitamin D and pneumonia" },
  ], ["Oxygen timing in severe pneumonia"]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].title, "Vitamin D and pneumonia");
});

test("every PMID must exist in PubMed esummary before a topic is shown", () => {
  const papers = [
    { pmid: "30000001" }, { pmid: "30000002" }, { pmid: "30000003" },
  ];
  const both = verifyPapersAgainstPubmed(papers, [{ uid: "30000001" }, { uid: "30000002" }]);
  assert.equal(both.hits, 2);
  assert.deepEqual(both.papers.map((p) => p.pubmedVerified), [true, true, false]);
  const none = verifyPapersAgainstPubmed(papers, []);
  assert.equal(none.hits, 0);
  assert.ok(none.papers.every((p) => p.pubmedVerified === false));
});

test("the topic quote covers a possible second AI pass", () => {
  const q = quoteTaskPricing({}, "thesis_topics", 900);
  assert.ok(q.maxMt >= q.minMt * 2, "two passes are inside the quoted range");
  const refine = quoteTaskPricing({}, "thesis_refine", 900);
  assert.ok(refine.minMt >= 1 && refine.maxMt >= refine.minMt, "refine has a real quoted range");
});

function intakeFixture() {
  return sanitizeIntake({ speciality: "Paediatrics", monthlyCases: 60, monthsLeft: 24 });
}
function topicFixture(title) {
  return {
    title, design: "cross-sectional", searchQuery: "children pneumonia oxygen", gap: "Local data are scarce.",
    why: "It fits your ward.", population: "Children with pneumonia", outcome: "Length of stay",
    primaryOutcome: "Length of stay", monthsNeeded: 12, ethicsRisk: "low", costRisk: "low",
    sample: { kind: "singleProportion", p: 0.2, precision: 0.05 },
  };
}
function evidenceFixture(papers) {
  return {
    total: 50, last5: 5, india: 1, pmidCheck: "pubmed", pubmedChecked: true, pubmedHits: papers,
    papers: Array.from({ length: papers }, (_, i) => ({ pmid: String(40000000 + i) })),
  };
}

test("one failed literature check triggers one top-up call and no duplicate titles", async () => {
  const prompts = [];
  const replies = [
    JSON.stringify({ topics: [topicFixture("Topic A"), topicFixture("Topic B"), topicFixture("Topic C")] }),
    JSON.stringify({ topics: [topicFixture("Topic A"), topicFixture("Topic B"), topicFixture("Topic D")] }),
  ];
  const out = await generateVerifiedTopics(intakeFixture(), {
    uuid: (p) => p + "1",
    runAi: async (prompt) => { prompts.push(prompt); return { text: replies[prompts.length - 1], model: "t1", costInr: 7, costMt: 70 }; },
    check: async (topic) => (topic.title === "Topic B" ? evidenceFixture(1) : evidenceFixture(2)),
  });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Propose exactly 2 new feasible thesis topics/);
  assert.match(prompts[1], /Rejected by the paper check: Topic B/);
  assert.equal(out.passes, 2);
  assert.equal(out.topics.length, 3);
  assert.deepEqual(out.topics.map((t) => t.title), ["Topic A", "Topic C", "Topic D"]);
  assert.equal(out.dropped.length, 1);
  assert.equal(out.costMt, 140);
  assert.equal(out.proposed, 4);
});

test("three verified topics stop after the first call", async () => {
  let calls = 0;
  const out = await generateVerifiedTopics(intakeFixture(), {
    uuid: (p) => p + "1",
    runAi: async () => {
      calls++;
      return { text: JSON.stringify({ topics: [topicFixture("Topic A"), topicFixture("Topic B"), topicFixture("Topic C")] }), costMt: 50 };
    },
    check: async () => evidenceFixture(2),
  });
  assert.equal(calls, 1);
  assert.equal(out.passes, 1);
  assert.equal(out.topics.length, 3);
});

test("a failed top-up call keeps the topics already verified", async () => {
  let calls = 0;
  const out = await generateVerifiedTopics(intakeFixture(), {
    uuid: (p) => p + "1",
    runAi: async () => {
      calls++;
      if (calls === 2) return { error: { status: 402 } };
      return { text: JSON.stringify({ topics: [topicFixture("Topic A"), topicFixture("Topic B")] }), costMt: 40 };
    },
    check: async (topic) => (topic.title === "Topic B" ? evidenceFixture(1) : evidenceFixture(2)),
  });
  assert.equal(calls, 2);
  assert.equal(out.passes, 1);
  assert.equal(out.topics.length, 1);
  assert.equal(out.costMt, 40);
});

test("a PubMed miss drops a topic even when Europe PMC returned two PMIDs", async () => {
  const out = await generateVerifiedTopics(intakeFixture(), {
    uuid: (p) => p + "1",
    runAi: async () => ({ text: JSON.stringify({ topics: [topicFixture("Topic A")] }), costMt: 10 }),
    check: async () => ({ total: 50, last5: 5, india: 1, pmidCheck: "europepmc", pubmedChecked: true, pubmedHits: 1, papers: [{ pmid: "1" }, { pmid: "2" }] }),
  });
  assert.equal(out.topics.length, 0);
  assert.equal(out.dropped.length, 1);
  assert.match(out.dropped[0].reason, /PubMed did not confirm/);
});

test("the reading list only keeps records that match the question, not unrelated top hits", () => {
  assert.deepEqual(queryWords("acute abdomen delayed presentation"), ["acute", "abdomen", "delayed", "presentation"]);
  const records = [
    { pmid: "1", title: "Supportive care and mortality in suspected sepsis in Bamako" },
    { pmid: "2", title: "Acute abdomen caused by a broad ligament hernia: a case report" },
    { pmid: "3", title: "Delayed presentation of retrocecal appendicitis in a low-resource setting" },
    { pmid: "4", title: "Acute abdomen due to spontaneous splenic rupture" },
    { pmid: "5", title: "Delayed presentation and acute abdomen outcomes: a cohort study" },
  ];
  const kept = relevantRecords("acute abdomen delayed presentation", records);
  assert.deepEqual(kept.map((r) => r.pmid), ["5", "2", "3", "4"]);
  assert.ok(kept.every((r) => /acute|abdomen|delayed|presentation/i.test(r.title)));
  assert.equal(relevantRecords("neonatal jaundice phototherapy", records).length, 0);
});

test("a topic that needs more patients than the time allows is dropped before the card", async () => {
  const intake = sanitizeIntake({ speciality: "Community medicine", monthlyCases: 10, monthsLeft: 2 });
  let calls = 0;
  const out = await generateVerifiedTopics(intake, {
    uuid: (p) => p + "1",
    runAi: async (prompt) => {
      calls++;
      assert.match(prompt, /You can see about 20 patients in 2 months/);
      assert.match(prompt, /Do not propose a sample that needs more than that/);
      assert.match(prompt, /less than 6 months left/);
      return { text: JSON.stringify({ topics: [topicFixture("Topic A")] }), costMt: 10 };
    },
    check: async () => evidenceFixture(2),
  });
  assert.equal(calls, 2, "top-up is attempted once");
  assert.equal(out.topics.length, 0);
  assert.ok(out.dropped.every((d) => /Needs 274 patients but only 20/.test(d.reason)), JSON.stringify(out.dropped));
});

test("a topic with no usable sample size is dropped instead of showing a guessed number", async () => {
  const bad = Object.assign(topicFixture("Bad sample"), { sample: { kind: "singleProportion", p: 2, precision: 0.05 } });
  const out = await generateVerifiedTopics(intakeFixture(), {
    uuid: (p) => p + "1",
    runAi: async () => ({ text: JSON.stringify({ topics: [bad] }), costMt: 10 }),
    check: async () => evidenceFixture(2),
  });
  assert.equal(out.topics.length, 0);
  assert.ok(out.dropped.every((d) => /No usable sample size/.test(d.reason)), JSON.stringify(out.dropped));
});

test("a topic that needs a lab test or imaging the person lacks is dropped", async () => {
  const intake = sanitizeIntake({
    speciality: "Surgery", monthlyCases: 60, monthsLeft: 18,
    resources: { lab: false, imaging: false, funding: "none" },
  });
  const lab = Object.assign(topicFixture("Lab topic"), { dataToCollect: ["Serum marker", "Wound score"] });
  const imaging = Object.assign(topicFixture("Imaging topic"), { dataToCollect: ["Ultrasound report", "Pain score"] });
  const clean = Object.assign(topicFixture("Clean topic"), { dataToCollect: ["Pain score", "Wound at 30 days"] });
  const out = await generateVerifiedTopics(intake, {
    uuid: (p) => p + "1",
    runAi: async () => ({ text: JSON.stringify({ topics: [lab, imaging, clean] }), costMt: 10 }),
    check: async () => evidenceFixture(2),
  });
  assert.equal(out.topics.length, 1);
  assert.equal(out.topics[0].title, "Clean topic");
  const reasons = out.dropped.map((d) => d.reason).join(" ");
  assert.match(reasons, /lab test/);
  assert.match(reasons, /imaging/);
});

test("the prompt states the patient ceiling and the missing resources", () => {
  const noLab = sanitizeIntake({
    speciality: "Surgery", monthlyCases: 40, monthsLeft: 18,
    resources: { lab: false, imaging: false, funding: "none" },
  });
  const prompt = buildPrompt(noLab);
  assert.match(prompt, /You can see about 720 patients in 18 months/);
  assert.match(prompt, /No lab tests are available/);
  assert.match(prompt, /No imaging is available/);
  assert.match(prompt, /There is no funding/);
  assert.doesNotMatch(prompt, /[\u2014\u2013]/);
});

test("sample size uses the same module as the Plan screen", () => {
  const a = sampleSizeFor({ kind: "singleProportion", p: 0.2, precision: 0.05 });
  const direct = sampleSize.singleProportion({ p: 0.2, precision: 0.05, dropout: 0.1 });
  assert.equal(a.needed, direct.totalWithDropout);
  assert.equal(a.paragraph, direct.paragraph);

  const b = sampleSizeFor({ kind: "twoProportions", p1: 0.3, p2: 0.15 });
  const directB = sampleSize.twoProportions({ p1: 0.3, p2: 0.15, dropout: 0.1 });
  assert.equal(b.needed, directB.totalWithDropout);

  const c = sampleSizeFor({ kind: "diagnosticAccuracy", sensitivity: 0.85, specificity: 0.80, prevalence: 0.30, precision: 0.05 });
  const directC = sampleSize.diagnosticAccuracy({ sensitivity: 0.85, specificity: 0.80, prevalence: 0.30, precision: 0.05, dropout: 0.1 });
  assert.equal(c.needed, directC.totalWithDropout);
  assert.match(c.paragraph, /Buderer/);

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

test("journal suggestions are realistic Indian outlets, not top-tier general journals", () => {
  const names = pickJournals("cohort", { speciality: "Surgery", subInterest: "wound care", freeText: "" }, "surgical site infection");
  assert.ok(names.length >= 1 && names.length <= 3);
  assert.ok(names.every((n) => typeof n === "string" && n.length > 3));
  assert.ok(!names.some((n) => /New England|JAMA|The BMJ|Lancet|Annals of Internal/.test(n)), names.join(", "));
  assert.equal(pickJournals("cohort", { speciality: "Paediatrics", subInterest: "Newborn care", monthsLeft: 24 }, "neonatal jaundice phototherapy")[0], "Indian Pediatrics");
  assert.equal(pickJournals("cohort", { speciality: "General Surgery", subInterest: "Emergency surgery", monthsLeft: 18 }, "emergency laparotomy delay mortality")[0], "Indian Journal of Surgery");
  assert.equal(pickJournals("cross-sectional", { speciality: "Community Medicine", subInterest: "Adolescent health", monthsLeft: 2 }, "adolescent smartphone sleep")[0], "Indian Journal of Community Medicine (IJCM)");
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

test("a refine prompt changes one thing and still asks for no citations", () => {
  const intake = intakeFixture();
  const topic = topicFixture("Oxygen timing in severe pneumonia");
  const narrow = buildRefinePrompt(intake, topic, "narrower", "");
  assert.match(narrow, /Current topic: Oxygen timing in severe pneumonia/);
  assert.match(narrow, /Make it narrower/);
  assert.match(narrow, /Do not name any paper, author, journal, DOI or PMID/);
  const outcome = buildRefinePrompt(intake, topic, "outcome", "time to feed without a tube");
  assert.match(outcome, /replace the primary outcome with: time to feed without a tube/);
  assert.equal(refineMode("narrower"), "narrower");
  assert.equal(refineMode("broader"), "broader");
  assert.equal(refineMode("outcome"), "outcome");
  assert.equal(refineMode("sideways"), "");
});

test("a refine call reuses the literature gate and charges its own AI call", async () => {
  const prompts = [];
  const out = await refineVerifiedTopics(intakeFixture(), topicFixture("Old topic"), "narrower", "", {
    uuid: (p) => p + "1",
    runAi: async (prompt) => {
      prompts.push(prompt);
      return {
        text: JSON.stringify({ topics: [topicFixture("Old topic"), topicFixture("Refined weak"), topicFixture("Refined good")] }),
        model: "t1", costInr: 5, costMt: 50,
      };
    },
    check: async (t) => (t.title === "Refined good" ? evidenceFixture(2) : evidenceFixture(1)),
  });
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Propose 1 or 2 refined topics/);
  assert.equal(out.topics.length, 1);
  assert.equal(out.topics[0].title, "Refined good");
  assert.equal(out.dropped.length, 1);
  assert.equal(out.costMt, 50);
  assert.equal(out.costInr, 5);
});

test("the client screen stays ES5, has no em dash, and is wired into index.html", () => {
  const src = fs.readFileSync(path.join(root, "research-screen-topic.js"), "utf8");
  assert.doesNotMatch(src, /[\u2014\u2013]/, "no em or en dash");
  assert.doesNotMatch(src, /\b(const|let)\s+[A-Za-z_$]/, "ES5 only");
  assert.doesNotMatch(src, /=>/, "no arrow functions");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(html, /research-screen-topic\.js\?v=scip5/);
  assert.match(html, /research-timeline\.js\?v=scip4/);
  assert.match(html, /research-screen-timeline\.js\?v=scip4/);
});

test("checkLiterature falls back to PubMed esearch + esummary when Europe PMC fails", async () => {
  let epmcCalls = 0;
  let pmCalls = 0;
  const state = {};
  const pmRecords = [
    {
      uid: "36867730",
      title: "Intermittent phototherapy versus continuous phototherapy for neonatal jaundice.",
      source: "Cochrane Database Syst Rev",
      pubdate: "2023 Mar 10",
      authors: [{ name: "Bhatia J" }, { name: "Rao S" }],
      articleids: [{ idtype: "doi", value: "10.1002/14651858.CD008168.pub2" }],
    },
    {
      uid: "27057645",
      title: "Phototherapy for neonatal jaundice and phototherapy duration outcomes.",
      source: "Indian Pediatr",
      pubdate: "2016 Apr",
      authors: [{ name: "Kumar A" }],
      articleids: [],
    },
  ];
  const io = {
    epmcCountAndTop: async () => {
      epmcCalls++;
      throw new Error("timeout");
    },
    pmCountAndTop: async (q, filters, _opts, top) => {
      pmCalls++;
      if (top === 0 && filters && filters.dateFrom) return { totalCount: 18, records: [] };
      if (top === 0 && q.includes("India[Affiliation]")) return { totalCount: 4, records: [] };
      return { totalCount: 120, records: pmRecords };
    },
  };
  const topic = { searchQuery: "neonatal jaundice phototherapy duration" };
  const ev1 = await checkLiterature(topic, { RESEARCH_CONTACT_EMAIL: "test@example.com" }, state, io);
  assert.equal(epmcCalls, 1);
  assert.equal(pmCalls, 3);
  assert.equal(state.epmcDown, true);
  assert.equal(ev1.total, 120);
  assert.equal(ev1.last5, 18);
  assert.equal(ev1.india, 4);
  assert.equal(ev1.pmidCheck, "pubmed_only");
  assert.equal(ev1.pubmedChecked, true);
  assert.equal(ev1.pubmedHits, 2);
  assert.ok(ev1.papers.every((p) => p.pubmedVerified === true));

  // Second candidate in same request skips Europe PMC immediately.
  const ev2 = await checkLiterature(topic, { RESEARCH_CONTACT_EMAIL: "test@example.com" }, state, io);
  assert.equal(epmcCalls, 1, "Europe PMC is skipped once marked down in the request");
  assert.equal(ev2.pubmedHits, 2);
});

test("generateVerifiedTopics preserves relaxed verified topics and skips top-up when deadline is tight", async () => {
  const calls = [];
  const strictIntake = sanitizeIntake({
    course: "MD/MS/DNB resident",
    speciality: "Neurosurgery",
    subInterest: "Post Craniotomy",
    monthlyCases: 30,
    monthsLeft: 12,
    resources: { lab: false, imaging: false, followUp: false, statistician: false, funding: "none" },
  });
  const candidate = {
    title: "Serum biomarkers after post craniotomy decompression",
    searchQuery: "post craniotomy neurosurgery biomarker",
    gap: "Local neurosurgical outcomes remain poorly quantified.",
    design: "prospective cohort",
    population: "Post craniotomy patients",
    exposure: "Serum CRP level and blood test timing",
    comparator: "Uncomplicated recovery",
    outcome: "30-day infection",
    dataToCollect: ["Serum CRP level", "Blood test timing"],
    monthsNeeded: 10,
    sample: { kind: "singleProportion", p: 0.2, precision: 0.08 },
  };
  const evOk = {
    total: 42,
    last5: 15,
    india: 2,
    pmidCheck: "pubmed",
    pubmedChecked: true,
    pubmedHits: 2,
    papers: [
      { pmid: "39111111", title: "Post craniotomy cohort study" },
      { pmid: "39222222", title: "Outcomes in neurosurgery decompression" },
    ],
  };
  const tight = await generateVerifiedTopics(strictIntake, {
    deadlineAt: Date.now() + 2000,
    uuid: (p) => p + "t",
    runAi: async (prompt) => {
      calls.push(prompt);
      return { text: JSON.stringify({ topics: [candidate] }), model: "m1", costInr: 1, costMt: 10 };
    },
    check: async () => evOk,
  });
  assert.equal(calls.length, 1, "Pass 2 top-up is skipped when deadline leaves < 6s");
  assert.equal(tight.passes, 1);
  assert.equal(tight.topics.length, 0);
  assert.equal(tight.relaxed.length, 1, "Verified candidate blocked only by optional lab/imaging toggle is preserved in relaxed");
  assert.equal(tight.relaxed[0].title, candidate.title);
});
