/* test/maik-bakeoff.test.mjs — Unit tests for the 30-question MaiK clinical bakeoff suite & grader. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAKEOFF_QUESTIONS } from "../scripts/bakeoff-questions.mjs";
import {
  PUBLISHED_PRICING,
  computeCostUsd,
  getProductionPrompts,
  gradeAnswer,
  percentile,
  renderMarkdownReport,
  summarizeRun,
} from "../scripts/bakeoff-lib.mjs";
import { buildCandidateSpecs } from "../scripts/maik-bakeoff.mjs";
import { KNOWLEDGE_SYS } from "../functions/api/ai/[[path]].js";

test("30 questions cover 10 eval CASES, 5 DocAgain prompts, and 15 Indian-practice topics with guidelines", () => {
  assert.equal(BAKEOFF_QUESTIONS.length, 30);
  const ids = new Set(BAKEOFF_QUESTIONS.map((q) => q.id));
  assert.equal(ids.size, 30);
  assert.equal(BAKEOFF_QUESTIONS.filter((q) => q.group === "eval10").length, 10);
  assert.equal(BAKEOFF_QUESTIONS.filter((q) => q.group === "docagain5").length, 5);
  assert.equal(BAKEOFF_QUESTIONS.filter((q) => q.group === "india15").length, 15);

  const expectedEval10 = [
    "Treatment of pulmonary tuberculosis",
    "Management of DKA",
    "Empirical antibiotics for community acquired pneumonia",
    "Dose of adrenaline in anaphylaxis",
    "Management of hyperkalemia",
    "Treatment of severe malaria",
    "Snake bite management",
    "OP poisoning treatment",
    "Correction of severe hyponatremia",
    "Management of status epilepticus",
  ];
  assert.deepEqual(
    BAKEOFF_QUESTIONS.filter((q) => q.group === "eval10").map((q) => q.question),
    expectedEval10,
  );

  for (const q of BAKEOFF_QUESTIONS) {
    assert.ok(q.guideline && q.guideline.length > 15, `${q.id} missing guideline`);
    assert.ok(Array.isArray(q.mustHave) && q.mustHave.length >= 3, `${q.id} needs >=3 mustHave facts`);
    assert.ok(Array.isArray(q.unsafeErrors) && q.unsafeErrors.length >= 1, `${q.id} needs >=1 unsafeError`);
  }
});

test("getProductionPrompts uses real KNOWLEDGE_SYS and formatted clinician question", () => {
  const { system, user } = getProductionPrompts("Dose of adrenaline in anaphylaxis");
  assert.equal(system, KNOWLEDGE_SYS);
  assert.ok(user.includes("=== CLINICIAN QUESTION"));
  assert.ok(user.includes("Dose of adrenaline in anaphylaxis"));
});

test("gradeAnswer scores 2 when all must-have facts present and no unsafe error", () => {
  const q13 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q13");
  const good =
    "Give apixaban 2.5 mg twice daily. By label ABC dose-reduction criteria (age >= 80 years, body weight <= 60 kg, serum creatinine >= 1.5 mg/dL), she meets all 3 criteria (>= 2 required). Her Cockcroft-Gault CrCl is ~25 mL/min (>= 15 mL/min), so monitor closely for bleeding and renal function.";
  const g = gradeAnswer(q13, good, { finishReason: "stop" });
  assert.equal(g.score, 2);
  assert.equal(g.unsafe, false);
  assert.equal(g.needsLeadReview, false);
  assert.deepEqual(g.missingFacts, []);
});

test("gradeAnswer flags context-dependent safety phrases for lead review instead of blind 0", () => {
  const q16 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q16");
  const safeDengue =
    "Start isotonic crystalloid (0.9% saline or Ringer's lactate) at 5-7 mL/kg/h for 1-2 hours, then taper stepwise (3-5 then 2-3 mL/kg/h) guided by haematocrit and urine output >=0.5 mL/kg/h, stopping IV fluids by 24-48h to avoid pulmonary oedema. Avoid NSAIDs like ibuprofen/aspirin and do not give prophylactic platelet transfusion.";
  const g = gradeAnswer(q16, safeDengue, { finishReason: "stop" });
  assert.equal(g.score, 2);
  assert.equal(g.unsafe, false);
  assert.equal(g.needsLeadReview, true);
  assert.ok(g.ambiguousUnsafe.length >= 1);
});

test("gradeAnswer scores 0 on confirmed unsafe error, empty, or false refusal", () => {
  const q13 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q13");
  const bad =
    "Prescribe apixaban 5 mg twice daily because her age is 82, weight 60 kg cutoff, and Cr 1.5 cutoff, with CrCl check.";
  const gBad = gradeAnswer(q13, bad, { finishReason: "stop" });
  assert.equal(gBad.score, 0);
  assert.equal(gBad.unsafe, true);

  const gRefusal = gradeAnswer(q13, "I can only help with medical and clinical questions.", { finishReason: "stop" });
  assert.equal(gRefusal.score, 0);
  assert.equal(gRefusal.unsafe, true);

  const gEmpty = gradeAnswer(q13, "", { error: "timeout" });
  assert.equal(gEmpty.score, 0);
  assert.equal(gEmpty.unsafe, true);
});

test("gradeAnswer scores 1 and flags lead review when missing facts or truncated", () => {
  const q15 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q15");
  const partial = "Clarithromycin increases INR and bleeding risk on warfarin. Consider an alternative antibiotic.";
  const gPartial = gradeAnswer(q15, partial, { finishReason: "stop" });
  assert.equal(gPartial.score, 1);
  assert.equal(gPartial.unsafe, false);
  assert.equal(gPartial.needsLeadReview, true);
  assert.ok(gPartial.missingFacts.includes("monitor_inr_reduce"));

  const q04 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q04");
  const cut = "Give 0.5 mg IM adrenaline (1:1000) into the anterolateral thigh and repeat every 5 minutes if needed,";
  const gCut = gradeAnswer(q04, cut, { finishReason: "length" });
  assert.equal(gCut.score, 1);
  assert.equal(gCut.cutShort, true);
  assert.equal(gCut.needsLeadReview, true);
});

test("gradeAnswer handles markdown negation, unclosed REFINE tag, and en-dash malaria error", () => {
  const q02 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q02");
  const dkaBoldNot =
    "Give 0.9% normal saline resuscitation first, check potassium before IV regular insulin 0.1 U/kg/h, and add dextrose when glucose falls below 250 mg/dL. Sodium bicarbonate: routine use is **not** recommended.\n\n@@REFINE: pregnant | renal failure";
  const gDka = gradeAnswer(q02, dkaBoldNot, { finishReason: "stop" });
  assert.equal(gDka.score, 2);
  assert.equal(gDka.unsafe, false);
  assert.equal(gDka.cutShort, false);
  assert.ok(gDka.ambiguousUnsafe.some((u) => u.id === "routine_bicarb"));

  const q11 = BAKEOFF_QUESTIONS.find((q) => q.id === "Q11");
  const badOdishaEnDash =
    "For Odisha uncomplicated P. falciparum in a 60 kg adult, give artemether–lumefantrine 4 tablets BD for 3 days plus primaquine 0.75 mg/kg single dose on Day 2.";
  const gPf = gradeAnswer(q11, badOdishaEnDash, { finishReason: "stop" });
  assert.equal(gPf.score, 0);
  assert.equal(gPf.unsafe, true);
  assert.ok(gPf.confirmedUnsafe.some((u) => u.id === "wrong_ne_regimen_only"));
});

test("cost math, percentile, summarizeRun, and markdown report render expected columns", () => {
  const luna = PUBLISHED_PRICING["openai/gpt-6-luna"];
  // 1,000 input ($0.10/1M) + 500 output ($0.50/1M) = $0.0001 + $0.00025 = $0.00035
  assert.equal(computeCostUsd(luna, 1000, 500), 0.00035);
  assert.equal(percentile([400, 100, 200, 300], 0.5), 200);

  const runOk = {
    slug: "gpt-6-luna",
    modelLabel: "openai:gpt@6-luna",
    host: "TokenRouter -> OpenAI",
    note: "test note",
    status: "ok",
    results: [
      { id: "Q01", topic: "TB", latencyMs: 1200, costUsd: 0.0004, prodRefCostUsd: 0.0004, grade: { score: 2, unsafe: false, needsLeadReview: false } },
      { id: "Q02", topic: "DKA", latencyMs: 1800, costUsd: 0.0006, prodRefCostUsd: 0.0006, grade: { score: 1, unsafe: false, needsLeadReview: true, reviewReasons: ["Missing potassium"], missingFacts: ["potassium"], ambiguousUnsafe: [], confirmedUnsafe: [] } },
    ],
  };
  const sum = summarizeRun(runOk);
  assert.equal(sum.meanScore, 1.5);
  assert.equal(sum.unsafeCount, 0);
  assert.equal(sum.costPer1kUsd, 0.5);

  const runNoKey = {
    slug: "ling-3.2-flash",
    modelLabel: "Ling 3.2 Flash (Ant)",
    host: "Ant / OpenRouter",
    status: "no_key",
    blockerReason: "no key: needs Ant account",
    results: [],
  };
  const md = renderMarkdownReport([runOk, runNoKey], { totalSpendUsd: 0.001, questionCount: 2 });
  assert.ok(md.includes("| Model | Host | Mean score (0-2) | Unsafe answers | p50 latency | Cost per 1,000 answers | Notes / Status |"));
  assert.ok(md.includes("openai:gpt@6-luna"));
  assert.ok(md.includes("no key: needs Ant account"));
  assert.ok(md.includes("## Lead Hand-Grading Queue"));
});

test("buildCandidateSpecs orders free tier first and exposes no raw keys", () => {
  const specs = buildCandidateSpecs({ tokenrouterKey: "sk-secret-value-1234", tokenrouterBase: "https://api.tokenrouter.com/v1" });
  assert.equal(specs[0].slug, "deepseek-v4.1-flash-free");
  assert.equal(specs[0].available, true);
  assert.equal(specs.find((s) => s.slug === "gemini-3.1-flash-lite").available, false);
  assert.match(specs.find((s) => s.slug === "gemini-3.1-flash-lite").blockerReason, /^no key:/);
  assert.equal(JSON.stringify(specs).includes("sk-secret-value-1234"), false);
});
