import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_LIMIT,
  EVPROOF_PROMPT_ABSTRACT_CHARS,
  abstractHasMust,
  abstractNamesPageCondition,
  buildAnswerEnv,
  checkSpendGuard,
  estimateCostUsd,
  estimatePlannedCostUsd,
  formatAnswerSummary,
  formatRetrievalSummary,
  isHinglish,
  median,
  parseArgs,
  percentile,
  runAnswerBench,
  runRetrievalBench,
  scoreWithRewardPy,
  selectQuestions,
  splitDataset,
  summarizeAnswers,
  summarizeRetrieval,
} from "../scripts/maik-online-bench.mjs";

const FIXTURE_ROWS = [
  {
    qid: "q1",
    page: "acromegaly",
    q: "ring shoe size badh gaya, random GH bheju ya IGF-1?",
    type: "short",
    must: [{ text: "serum IGF-1", alts: ["IGF-1"] }],
    must_not: [{ text: "random serum GH", why: "pulsatile" }],
  },
  {
    qid: "q2",
    page: "asthma",
    q: "Severe acute asthma magnesium sulfate dose in adults",
    type: "full",
    must: [
      { text: "magnesium sulfate 2 g IV", alts: ["MgSO4 2 g"] },
      { text: "inhaled salbutamol", alts: ["albuterol"] },
    ],
    must_not: [],
  },
  {
    qid: "q3",
    page: "sepsis",
    q: "Septic shock initial vasopressor guideline choice",
    type: "full",
    must: [{ text: "norepinephrine", alts: ["noradrenaline"] }],
    must_not: [],
  },
];

function xmlArticle(pmid, title, abstractText) {
  return `<PubmedArticle>
    <MedlineCitation>
      <PMID>${pmid}</PMID>
      <Article>
        <Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal>
        <ArticleTitle>${title}</ArticleTitle>
        ${abstractText ? `<Abstract><AbstractText>${abstractText}</AbstractText></Abstract>` : ""}
        <PublicationTypeList><PublicationType>Guideline</PublicationType></PublicationTypeList>
      </Article>
    </MedlineCitation>
  </PubmedArticle>`;
}

test("parseArgs parses defaults and explicit flags", () => {
  const def = parseArgs([]);
  assert.equal(def.mode, "retrieval");
  assert.equal(def.search, "new");
  assert.equal(def.split, "all");
  assert.equal(def.limit, DEFAULT_LIMIT);
  assert.equal(def.n, null);
  assert.equal(def.seed, null);
  assert.equal(def.evproof, false);
  assert.equal(def.yesSpend, false);
  assert.equal(def.maxUsd, null);

  const parsed = parseArgs([
    "--mode", "answer",
    "--search", "old",
    "--split", "dev",
    "--n", "10",
    "--seed", "42",
    "--limit", "8",
    "--evproof",
    "--yes-spend",
    "--max-usd", "1.5",
    "--out", "out.json",
  ]);
  assert.equal(parsed.mode, "answer");
  assert.equal(parsed.search, "old");
  assert.equal(parsed.split, "dev");
  assert.equal(parsed.n, 10);
  assert.equal(parsed.seed, 42);
  assert.equal(parsed.limit, 8);
  assert.equal(parsed.evproof, true);
  assert.equal(parsed.yesSpend, true);
  assert.equal(parsed.maxUsd, 1.5);
  assert.equal(parsed.out, "out.json");

  assert.throws(() => parseArgs(["--mode", "invalid"]), /Invalid --mode/);
  assert.throws(() => parseArgs(["--search", "bogus"]), /Invalid --search/);
  assert.throws(() => parseArgs(["--split", "half"]), /Invalid --split/);
  assert.throws(() => parseArgs(["--n", "0"]), /Invalid --n/);
  assert.throws(() => parseArgs(["--limit", "-2"]), /Invalid --limit/);
  assert.throws(() => parseArgs(["--max-usd", "0"]), /Invalid --max-usd/);
  assert.throws(() => parseArgs(["--unknown"]), /Unknown argument/);
  assert.throws(() => parseArgs(["--out"]), /Missing value/);
});

test("spend guard refuses paid mode without --yes-spend and positive --max-usd", () => {
  assert.doesNotThrow(() => checkSpendGuard({ mode: "retrieval" }));
  assert.throws(() => checkSpendGuard({ mode: "answer", yesSpend: false, maxUsd: 1 }), /--yes-spend/);
  assert.throws(() => checkSpendGuard({ mode: "answer", yesSpend: true, maxUsd: null }), /--max-usd/);
  assert.throws(() => checkSpendGuard({ mode: "answer", yesSpend: true, maxUsd: 0 }), /--max-usd/);
  assert.throws(() => checkSpendGuard({ mode: "answer", yesSpend: true, maxUsd: -1 }), /--max-usd/);
  assert.doesNotThrow(() => checkSpendGuard({ mode: "answer", yesSpend: true, maxUsd: 0.5 }));
});

test("selectQuestions applies repeatable seed sampling and limit", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ qid: `q${i}` }));
  const a = selectQuestions(rows, { n: 5, seed: 123 }).map((r) => r.qid);
  const b = selectQuestions(rows, { n: 5, seed: 123 }).map((r) => r.qid);
  const c = selectQuestions(rows, { n: 5, seed: 999 }).map((r) => r.qid);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.length, 5);
  assert.deepEqual(selectQuestions(rows, { n: 3 }).map((r) => r.qid), ["q0", "q1", "q2"]);
});

test("isHinglish detects Hinglish clinical questions without matching English", () => {
  assert.equal(isHinglish(FIXTURE_ROWS[0].q), true);
  assert.equal(isHinglish("28f headache, pehle kya du?"), true);
  assert.equal(isHinglish(FIXTURE_ROWS[1].q), false);
  assert.equal(isHinglish("Patient on warfarin with INR 9 and active bleed"), false);
});

test("retrieval mode runs with stubbed fetch and counts failures explicitly", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("esearch.fcgi") && u.includes("acromegaly")) {
      return new Response(JSON.stringify({ esearchresult: { idlist: ["101", "102", "103"] } }), { status: 200 });
    }
    if (u.includes("efetch.fcgi") && u.includes("101")) {
      const xml =
        "<PubmedArticleSet>" +
        xmlArticle("101", "Acromegaly screening guideline", "Measure serum IGF-1 as the initial screening test.") +
        xmlArticle("102", "Acromegaly pituitary imaging", "MRI pituitary after elevated IGF-1.") +
        xmlArticle("103", "Acromegaly consensus update", "Detailed long-term follow-up guidance.") +
        "</PubmedArticleSet>";
      return new Response(xml, { status: 200 });
    }
    if (u.includes("esearch.fcgi") && u.includes("asthma")) {
      return new Response("upstream error", { status: 500 });
    }
    if (u.includes("esearch.fcgi")) {
      return new Response(JSON.stringify({ esearchresult: { idlist: [] } }), { status: 200 });
    }
    return new Response("", { status: 404 });
  };

  try {
    const res = await runRetrievalBench(
      [
        { ...FIXTURE_ROWS[0], q: "acromegaly screening badh gaya kya bheju?" },
        FIXTURE_ROWS[1],
        FIXTURE_ROWS[2],
      ],
      { limit: 6, search: "old" }
    );

    assert.equal(res.rows.length, 3);
    assert.equal(res.rows[0].failed, false);
    assert.equal(res.rows[0].paperCount, 3);
    assert.equal(res.rows[0].abstractCount, 3);
    assert.equal(res.rows[0].mustHit, 1);

    assert.equal(res.rows[1].failed, true);
    assert.match(res.rows[1].error, /500/);

    assert.equal(res.rows[2].failed, false);
    assert.equal(res.rows[2].paperCount, 0);

    const o = res.summary.overall;
    assert.equal(o.totalQuestions, 3);
    assert.equal(o.succeededQuestions, 2);
    assert.equal(o.failedQuestions, 1);
    assert.equal(o.zeroPapers, 1);
    assert.equal(o.zeroPaperShare, 0.5);
    assert.equal(o.atLeast3WithAbstractShare, 0.5);
    assert.equal(o.mustTotal, 2);
    assert.equal(o.mustHit, 1);
    assert.equal(o.mustInAbstractShare, 0.5);
    assert.match(formatRetrievalSummary(res.summary, { limit: 6 }), /1 failed/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("answer mode enforces cap, counts failures, records evproof and sentence support", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "maik-bench-"));
  const scorerFile = path.join(tmpDir, "mock_reward.py");
  fs.writeFileSync(
    scorerFile,
    [
      "def score(answer, row):",
      "    if not answer:",
      "        return -1.0",
      "    must = row.get('must') or []",
      "    if not must:",
      "        return 0.0",
      "    hits = sum(1 for m in must if m['text'].lower() in answer.lower())",
      "    return hits / len(must)",
    ].join("\n"),
    "utf8"
  );
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const seenBodies = [];
  const seenEnvs = [];
  let calls = 0;
  const mockOnRequest = async ({ request, env }) => {
    calls++;
    seenBodies.push(await request.json());
    seenEnvs.push(env);
    if (calls === 1) {
      return new Response(
        JSON.stringify({
          text: "Check serum IGF-1 first. Avoid random serum GH.",
          sources: [{ n: 1, title: "Acromegaly guideline" }],
          sentences: [
            { text: "Check serum IGF-1 first.", supported: true },
            { text: "Avoid random serum GH.", supported: false },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ error: "research-failed" }), { status: 502 });
  };

  const runNormal = await runAnswerBench(FIXTURE_ROWS.slice(0, 2), {
    evproof: true,
    yesSpend: true,
    maxUsd: 1.0,
    scorer: scorerFile,
    sysChars: 2000,
    env: { AI_PROVIDER: "runware", RUNWARE_MODEL: "openai:gpt@6-luna", APPCHECK_EMERGENCY_OFF: "1" },
    onRequest: mockOnRequest,
    log: () => {},
  });

  assert.equal(calls, 2);
  assert.equal(seenBodies[0].mode, "evidence-review");
  assert.equal(seenBodies[0].evproof, 1);
  assert.equal(seenEnvs[0].MAIK_KV, undefined);
  assert.equal(runNormal.rows[0].failed, false);
  assert.equal(runNormal.rows[0].score, 1);
  assert.equal(runNormal.rows[1].failed, true);
  assert.equal(runNormal.summary.overall.failedQuestions, 1);
  assert.equal(runNormal.summary.overall.sentenceSupportShare, 0.5);
  assert.match(formatAnswerSummary(runNormal.summary), /50\.0%/);

  // Now set a tiny cap so the run stops right after the first question.
  let capCalls = 0;
  const runCapped = await runAnswerBench(FIXTURE_ROWS, {
    evproof: false,
    yesSpend: true,
    maxUsd: 0.00001,
    scorer: scorerFile,
    sysChars: 2000,
    env: { AI_PROVIDER: "runware", RUNWARE_MODEL: "openai:gpt@6-luna", APPCHECK_EMERGENCY_OFF: "1" },
    onRequest: async () => {
      capCalls++;
      return new Response(JSON.stringify({ text: "Check serum IGF-1." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
    log: () => {},
  });

  assert.equal(capCalls, 1);
  assert.equal(runCapped.summary.stoppedByCap, true);
  assert.equal(runCapped.summary.notRunCount, 2);
  assert.equal(runCapped.rows.length, 1);

  const directScores = scoreWithRewardPy(
    [{ answer: "Check serum IGF-1", row: FIXTURE_ROWS[0] }],
    scorerFile
  );
  assert.deepEqual(directScores, [1]);
});

test("summary maths, abstract matching and buildAnswerEnv", () => {
  assert.equal(median([]), null);
  assert.equal(median([10, 30, 20]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 90), 90);
  assert.equal(estimateCostUsd(1_000_000, 1_000_000, "openai:gpt@6-luna"), 0.6);

  assert.equal(
    abstractHasMust(["Give magnesium sulfate 2 g IV slowly"], FIXTURE_ROWS[1].must[0]),
    true
  );
  assert.equal(
    abstractHasMust(["Give magnesium sulfate 4 g IV slowly"], FIXTURE_ROWS[1].must[0]),
    false
  );

  const env = buildAnswerEnv({
    RUNWARE_API_KEY: "test-key",
    MAIK_KV: "should-not-copy",
    APP_GATE_KEY: "should-not-copy",
    UNRELATED_VAR: "nope",
  });
  assert.equal(env.AI_PROVIDER, "runware");
  assert.equal(env.RUNWARE_API_KEY, "test-key");
  assert.equal(env.APPCHECK_EMERGENCY_OFF, "1");
  assert.equal(env.MAIK_KV, undefined);
  assert.equal(env.APP_GATE_KEY, undefined);
  assert.equal(env.UNRELATED_VAR, undefined);

  const retSum = summarizeRetrieval([
    { hinglish: false, failed: false, ms: 100, paperCount: 0, abstractCount: 0, rawPaperCount: 0, rawAbstractCount: 0, mustTotal: 2, mustHit: 0, rawMustHit: 0 },
    { hinglish: true, failed: false, ms: 300, paperCount: 3, abstractCount: 3, rawPaperCount: 3, rawAbstractCount: 3, mustTotal: 2, mustHit: 1, rawMustHit: 1 },
  ]);
  assert.equal(retSum.overall.medianMs, 200);
  assert.equal(retSum.overall.zeroPaperShare, 0.5);
  assert.equal(retSum.overall.atLeast3WithAbstractShare, 0.5);
  assert.equal(retSum.overall.mustInAbstractShare, 0.25);
  assert.equal(retSum.english.zeroPaperShare, 1);
  assert.equal(retSum.hinglish.atLeast3WithAbstractShare, 1);

  const ansSum = summarizeAnswers([
    { hinglish: false, failed: false, ms: 100, score: 1, estCostUsd: 0.001, sentences: [{ supported: true }, { supported: false }] },
    { hinglish: true, failed: false, ms: 300, score: 0.5, estCostUsd: 0.002, sentences: [{ supported: true }, { supported: true }] },
  ]);
  assert.equal(ansSum.overall.meanScore, 0.75);
  assert.equal(ansSum.overall.medianScore, 0.75);
  assert.equal(ansSum.overall.sentenceSupportShare, 0.75);
  assert.equal(ansSum.overall.meanQuestionSentenceSupportShare, 0.75);
  assert.equal(ansSum.overall.medianMs, 200);
  assert.equal(ansSum.estSpentUsd, 0.003);

  // Split dataset partitions cleanly without overlap.
  const ten = Array.from({ length: 10 }, (_, i) => ({ qid: `s${i}` }));
  const dev = splitDataset(ten, "dev", 42).map((r) => r.qid);
  const held = splitDataset(ten, "held", 42).map((r) => r.qid);
  assert.equal(dev.length, 5);
  assert.equal(held.length, 5);
  assert.equal(new Set([...dev, ...held]).size, 10);

  // Page condition matching derives simple UK/US and acronym synonyms from page slug.
  assert.equal(abstractNamesPageCondition("Management of PPH in adults.", "postpartum-haemorrhage-india"), true);
  assert.equal(abstractNamesPageCondition("Migraine prophylaxis guidance.", "postpartum-haemorrhage-india"), false);

  // Planned cost with evproof accounts for 6 x 3,000 abstract characters in prompt.
  const cOff = estimatePlannedCostUsd([{ q: "acromegaly" }], { evproof: false, model: "openai:gpt@6-luna" });
  const cOn = estimatePlannedCostUsd([{ q: "acromegaly" }], { evproof: true, model: "openai:gpt@6-luna" });
  const expectedDelta = (EVPROOF_PROMPT_ABSTRACT_CHARS / 4 / 1e6) * 0.10;
  assert.ok(cOn - cOff >= expectedDelta - 1e-6, `expected evproof cost delta >= ${expectedDelta}, got ${cOn - cOff}`);
});
