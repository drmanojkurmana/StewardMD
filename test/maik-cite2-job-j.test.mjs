/* test/maik-cite2-job-j.test.mjs — Job J steps 2-5 with stubbed fetch:
 * treatment dosing reaches the checker as its own block (600-char passage cap),
 * no false "Reference disagrees" (same drug/measure + number/route/direction),
 * cite2 prompt rule (sourced doses only, no repeats, ~20 statements),
 * papers: 24h edge cache on every search/fetch, raceFirst takes the first
 * answering source for /explain while the default merge still completes. */
import { test } from "node:test";
import assert from "node:assert/strict";

const { onRequest, CITE2_RULE, buildCite2DoseTail } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { cleanPhrase, fetchEvidencePapers } = await import(new URL("../functions/_maik_evidence.js", import.meta.url));
const { readJudge, isRealConflict } = await import(new URL("../functions/_maik_judge.js", import.meta.url));

test("cleanPhrase drops trailing adult/india/international framing words only", () => {
  assert.equal(cleanPhrase("Diabetic ketoacidosis (adult)"), "diabetic ketoacidosis");
  assert.equal(cleanPhrase("sepsis management in India"), "sepsis management in");
  assert.equal(cleanPhrase("international sepsis guideline"), "international sepsis guideline");
  assert.equal(cleanPhrase("adult sepsis adult"), "adult sepsis");
  assert.equal(cleanPhrase("Septic Shock"), "septic shock");
});

test("isRealConflict: same drug/measure AND a differing number, route or direction", () => {
  // The lead's DKA false positive: quote never mentions bicarbonate or pH.
  assert.equal(isRealConflict(
    "Do not use bicarbonate routinely — only consider in severe acidaemia (pH < 6.9) and even then cautiously.",
    "Give balanced crystalloid fluids before insulin in diabetic ketoacidosis with a large fluid deficit."
  ), false);
  // Genuine dose disagreement on the same drug.
  assert.equal(isRealConflict(
    "Use ceftriaxone 2 g IV daily for community sepsis.",
    "Use ceftriaxone 1 g IV twice daily for community sepsis."
  ), true);
  // Identical figures: no disagreement.
  assert.equal(isRealConflict(
    "Give vancomycin 1 g IV every 12 hours.",
    "Give vancomycin 1 g IV every 12 hours."
  ), false);
  // Same dose, different route.
  assert.equal(isRealConflict(
    "Give salbutamol 5 mg nebulised for acute severe asthma.",
    "Give salbutamol 5 mg orally for acute severe asthma."
  ), true);
  // Threshold disagreement on the same measure.
  assert.equal(isRealConflict(
    "Withhold insulin until potassium is above 3.3 mmol/L.",
    "If serum potassium is below 3.5 mmol/L, withhold insulin and replace potassium first."
  ), true);
});

test("readJudge downgrades a contradicted row that is not a real conflict to uncited", () => {
  const sources = ["Give balanced crystalloid fluids before insulin in diabetic ketoacidosis with a large fluid deficit. Use ceftriaxone 1 g IV twice daily for community sepsis."];
  const sentences = [
    "Do not use bicarbonate routinely — only consider in severe acidaemia (pH < 6.9).",
    "Use ceftriaxone 2 g IV daily for community sepsis."
  ];
  const reply = JSON.stringify({ r: [
    { i: 1, s: 1, q: "Give balanced crystalloid fluids before insulin", v: "contradicted" },
    { i: 2, s: 1, q: "Use ceftriaxone 1 g IV twice daily for community sepsis", v: "contradicted" }
  ] });
  const out = readJudge(reply, sources, sentences);
  assert.equal(out[0].status, "uncited", "bicarbonate sentence: quote does not contradict it");
  assert.equal(out[1].status, "conflict", "ceftriaxone dose differs: real conflict survives");
});

function xmlArticle(pmid, title, abstract) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID><Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal><ArticleTitle>" + title + "</ArticleTitle><Abstract><AbstractText>" + abstract + "</AbstractText></Abstract><ArticleDate><Year>2024</Year></ArticleDate><PublicationTypeList><PublicationType>Practice Guideline</PublicationType></PublicationTypeList></Article></MedlineCitation></PubmedArticle>";
}

test("papers: 24h edge cache headers, raceFirst returns the fast source, default merge waits for both", async () => {
  const inits = [];
  const delay = (ms, init) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (init && init.signal) init.signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("Aborted"); e.name = "AbortError"; reject(e); }, { once: true });
  });
  const stub = async (url, init) => {
    inits.push(init || {});
    const u = String(url);
    if (u.includes("europepmc")) {
      return new Response(JSON.stringify({ resultList: { result: [{
        title: "Septic shock hour-1 bundle guideline", pmid: "9101", doi: "10.1/x", pubYear: 2024,
        pubTypeList: { pubType: ["Practice Guideline"] },
        journalInfo: { journal: { medlineAbbreviation: "Intensive Care Med" } },
        abstractText: "Septic shock management bundle: cultures, lactate, broad-spectrum antimicrobials within one hour, crystalloid and vasopressors to MAP 65."
      }] } }));
    }
    if (u.includes("esearch.fcgi")) { await delay(1500, init); return new Response(JSON.stringify({ esearchresult: { idlist: ["9102"] } })); }
    if (u.includes("efetch.fcgi")) return new Response("<PubmedArticleSet>" + xmlArticle("9102", "Septic shock international guideline", "Septic shock international guideline abstract on early antibiotics and vasopressors.") + "</PubmedArticleSet>");
    return new Response("{}");
  };
  const real = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    const t0 = Date.now();
    const fast = await fetchEvidencePapers({}, "septic shock", { kbTopic: "septic_shock", question: "septic shock first hour", limit: 6, budgetMs: 4000, raceFirst: true });
    const fastMs = Date.now() - t0;
    assert.ok(fast.length >= 1 && /Septic shock/.test(fast[0].title), "raceFirst returns the fast Europe PMC paper");
    assert.ok(fastMs < 1200, "raceFirst does not wait for slow PubMed, took " + fastMs + "ms");

    const t1 = Date.now();
    const merged = await fetchEvidencePapers({}, "septic shock", { kbTopic: "septic_shock", question: "septic shock first hour", limit: 6, budgetMs: 4000 });
    assert.ok(Date.now() - t1 >= 1400, "default merge still waits for the slow source (checker completeness)");
    assert.ok(merged.some((p) => p.pmid === "9101") && merged.some((p) => p.pmid === "9102"), "default merge contains both sources");
  } finally { globalThis.fetch = real; }
  assert.ok(inits.length >= 3, "paper fetches happened");
  inits.forEach((init) => assert.equal(init.cf && init.cf.cacheTtl, 86400, "every paper fetch carries the 24h edge cache"));
});

test("cite2 prompt rule: sourced doses only (END-of-prompt tail, Job K), no repeats, about 20 statements unless Detailed", () => {
  const tail = buildCite2DoseTail("apixaban dose in AF", {});
  assert.ok(tail.includes("ONLY when a numbered source above states that figure"), "dose figures need a numbered source");
  assert.ok(tail.includes("dose: check local protocol"), "unsourced figure -> name drug, defer to local protocol");
  assert.ok(tail.includes("Good:") && tail.includes("Bad:"), "one good and one bad example");
  assert.ok(tail.includes("20 statements at most"), "statement cap");
  assert.ok(tail.includes("unless Detailed was chosen"), "cap lifts for Detailed");
  assert.ok(CITE2_RULE.includes("NO REPEATS"), "no-repeat instruction stays in the system rule");
  assert.ok(CITE2_RULE.includes("must not restate a step already given"), "detail must not repeat the short part");
  assert.ok(CITE2_RULE.includes("never invent a dose"), "original dose rule retained");
});

async function callCiteJudge(pkg, answer) {
  let judgeUser = "";
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("europepmc") || u.includes("eutils.ncbi")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    if (u.includes("api.runware.ai")) {
      judgeUser = JSON.parse(init.body).messages[1].content;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ r: [{ i: 1, s: 1, q: "Apixaban is an oral anticoagulant for atrial fibrillation", v: "supported" }] }) }, finish_reason: "stop" }] }));
    }
    return new Response("{}");
  };
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/cite", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobj" }, body: JSON.stringify({ answer, question: "apixaban dose in AF", topic: "atrial fibrillation", package: pkg }) }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["cite"] }, waitUntil: () => {}
    });
    return { data: await res.json(), judgeUser };
  } finally { globalThis.fetch = real; }
}

test("/cite checker receives treatment dosing figures even when steps overflow the 600-char passage cap", async () => {
  const longSteps = Array.from({ length: 8 }, (_, i) => "Step " + (i + 1) + ": assess stroke risk and bleeding risk carefully before starting anticoagulation in atrial fibrillation patients everywhere.").join(" ");
  const pkg = {
    grounding: [{ diseaseId: "atrial_fib", name: "Atrial fibrillation", knowledge: [
      { section: "overview", text: "Apixaban is an oral anticoagulant for atrial fibrillation stroke prevention.", source: { ref: "StewardMD Drug Index / protocol" } }
    ] }],
    treatment: { default: {
      line: "management", steps: [longSteps], source: "Guideline X",
      dosing: [{ drug: "apixaban", dose: "5 mg twice daily (2.5 mg twice daily if criteria met)", route: "oral", freq: "twice daily", duration: null, why: "DOAC for stroke prevention" }]
    } }
  };
  const { data, judgeUser } = await callCiteJudge(pkg, "Apixaban is an oral anticoagulant for atrial fibrillation.");
  assert.equal(data.ok, true);
  assert.ok(judgeUser.includes("apixaban: 5 mg twice daily"), "dosing figure reaches the judge as its own source text: " + judgeUser.slice(0, 400));
  assert.ok(judgeUser.includes("2.5 mg twice daily"), "dose-reduction figure reaches the judge too");
});
