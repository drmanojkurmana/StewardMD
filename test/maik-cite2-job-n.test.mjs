/* test/maik-cite2-job-n.test.mjs — Job N: staged cite2 /cite (flag smd_maik_cite2).
 * Own sources first (dose/monograph prelookup, parts of 5), papers only in the
 * second check (parts of 6, second-source adds), per-stage timings, and the
 * dose-coverage gate for compound lines. All model/PubMed calls stubbed. */
import { test } from "node:test";
import assert from "node:assert/strict";
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url).href);
const { dosesCoveredByQuotes, applyDoseCoverageGate } = await import(new URL("../functions/_maik_judge.js", import.meta.url));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function xmlArticle({ pmid, title, abstract }) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID>" +
    "<Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal>" +
    "<ArticleTitle>" + title + "</ArticleTitle>" +
    "<Abstract><AbstractText>" + abstract + "</AbstractText></Abstract>" +
    "<ArticleDate><Year>2024</Year><Month>02</Month><Day>01</Day></ArticleDate>" +
    "<PublicationTypeList><PublicationType>Practice Guideline</PublicationType></PublicationTypeList>" +
    "</Article></MedlineCitation></PubmedArticle>";
}

function parseJudgePrompt(userText) {
  const srcBlock = userText.split("<<<BEGIN UNTRUSTED>>>")[1].split("<<<END UNTRUSTED>>>")[0];
  const sources = [];
  srcBlock.split("\n").forEach((ln) => {
    const m = /^\[(\d+)\] (.*)$/.exec(ln);
    if (m) sources.push({ n: Number(m[1]), line: m[2], text: m[2] });
  });
  const sentBlock = userText.split(/\nSENTENCES\n/)[1] || "";
  const sentences = [];
  sentBlock.split("\n").filter(Boolean).forEach((ln) => {
    const m = /^(\d+)\.\s+(.*)$/.exec(ln);
    if (m) sentences.push({ i: Number(m[1]), raw: m[2], text: m[2].replace(/(\s*\[[^\]]*\]\s*)+$/, "") });
  });
  return { sources, sentences };
}

function judgeReply(rows) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ r: rows }) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }
  }));
}

// Stub fetch factory. judgeHandler(parsed, model) -> rows. Records every judge
// call as {model, sentences, sources, userText}. Papers: esearch id + efetch XML.
function makeFetch(opts) {
  const calls = { judge: [], papers: 0 };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const userText = body.messages[1].content;
      const parsed = parseJudgePrompt(userText);
      calls.judge.push({ model: body.model, sentences: parsed.sentences, sources: parsed.sources, userText });
      const rows = opts.judge(parsed, body.model);
      return judgeReply(rows);
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov") || u.includes("europepmc.org")) {
      calls.papers++;
      if (opts.papersDelayMs) await sleep(opts.papersDelayMs);
      if (u.includes("esearch")) {
        return new Response(JSON.stringify({ esearchresult: { idlist: opts.paperPmid ? [opts.paperPmid] : [] } }));
      }
      if (u.includes("efetch")) {
        return new Response("<?xml version=\"1.0\"?><PubmedArticleSet>" +
          xmlArticle({ pmid: opts.paperPmid || "888", title: opts.paperTitle || "Diabetic ketoacidosis guideline 2024", abstract: opts.paperAbstract || "" }) +
          "</PubmedArticleSet>");
      }
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    return new Response("{}");
  };
  return { fetchImpl, calls };
}

async function callCite(body, fetchImpl) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  const t0 = Date.now();
  try {
    const req = new Request("https://stewardmd.in/api/ai/cite", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-jobn" },
      body: JSON.stringify(body)
    });
    const res = await onRequest({
      request: req,
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["cite"] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json(), ms: Date.now() - t0 };
  } finally {
    globalThis.fetch = real;
  }
}

function srcNum(sources, needle) {
  const s = sources.find((x) => x.text.toLowerCase().includes(needle.toLowerCase()));
  return s ? s.n : 0;
}

test("dose coverage: every dose in the line must sit inside a quote", () => {
  assert.equal(dosesCoveredByQuotes("Give vancomycin 15 mg/kg IV every 12 hours.", ["vancomycin 15 mg/kg IV every 12 hours"]), true);
  assert.equal(dosesCoveredByQuotes("Give vancomycin 15 mg/kg IV every 12 hours.", ["Give vancomycin IV guided by levels"]), false, "dose in no quote");
  assert.equal(dosesCoveredByQuotes("Ceftriaxone 2 g daily plus azithromycin 500 mg daily.",
    ["ceftriaxone 2 g IV once daily", "azithromycin 500 mg orally once daily"]), true, "compound line over two quotes");
  assert.equal(dosesCoveredByQuotes("Ceftriaxone 2 g daily plus azithromycin 500 mg daily.",
    ["ceftriaxone 2 g IV once daily", "azithromycin orally once daily"]), false, "second dose missing");
  assert.equal(dosesCoveredByQuotes("Fluids 500 to 1000 mL/h for 2 to 4 hours.", ["saline at 500 to 1000 mL/h for the first 2 to 4 hours"]), true, "range");
  assert.equal(dosesCoveredByQuotes("Check potassium before insulin.", ["check potassium before insulin"]), true, "no dose figure");
  const gated = applyDoseCoverageGate(
    [{ text: "Give vancomycin 999 mg IV." }],
    [{ status: "cited", source: 1, quote: "Give vancomycin IV", sources: [{ source: 1, quote: "Give vancomycin IV" }] }]
  );
  assert.equal(gated[0].status, "uncited", "supported verdict without the dose in its quote is downgraded");
});

test("first stage: dose prelookup before the first check, papers never delay the first numbers", async () => {
  const answer = "Start fixed-rate IV insulin 0.1 units/kg/h; reduce to 0.05 units/kg/h when glucose <250 mg/dL (13.9 mmol/L).";
  const pkg = {
    grounding: [{
      diseaseId: "dka", name: "Diabetic ketoacidosis",
      knowledge: [{ section: "overview", text: "Diabetic ketoacidosis care covers fluids, insulin and potassium in hospital.", source: { ref: "DKA overview" } }]
    }]
  };
  const { fetchImpl, calls } = makeFetch({
    papersDelayMs: 900,
    paperPmid: "888",
    paperAbstract: "Fixed-rate insulin infusion 0.1 units/kg/h in diabetic ketoacidosis clears ketones. PAPER_ABS_SENTINEL",
    judge(parsed) {
      return parsed.sentences.map((s) => {
        const needle = "0.1 units/kg/h IV; reduce to 0.05 units/kg/h when glucose is below 250 mg/dL (13.9 mmol/L)";
        const n = srcNum(parsed.sources, needle);
        if (n) return { i: s.i, s: n, q: needle, v: "supported" };
        const pn = srcNum(parsed.sources, "Fixed-rate insulin infusion 0.1 units/kg/h in diabetic ketoacidosis");
        return pn
          ? { i: s.i, s: pn, q: "Fixed-rate insulin infusion 0.1 units/kg/h in diabetic ketoacidosis clears ketones", v: "supported" }
          : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const first = await callCite({ answer, question: "DKA fluids insulin potassium", topic: "diabetic ketoacidosis", package: pkg, cite2: 1, stage: "first" }, fetchImpl);
  assert.equal(first.status, 200);
  assert.equal(first.data.ok, true);
  assert.equal(first.data.partial, true, "first stage is partial");
  assert.ok(first.ms < 600, "first numbers did not wait for the 900ms paper search, took " + first.ms + "ms");
  assert.equal(calls.papers, 0, "papers were not fetched at all for the first stage");
  const firstPrompt = calls.judge.map((c) => c.userText).join("\n");
  assert.ok(firstPrompt.includes("0.1 units/kg/h"), "dose line reached the first check (prelookup)");
  assert.ok(!firstPrompt.includes("PAPER_ABS_SENTINEL"), "no paper text in the first check");
  assert.equal(first.data.sentences[0].supported, true, "dose statement cited at first stage");
  assert.equal(first.data.sentences[0].status, "cited");
  assert.ok(first.data.citeState && first.data.citeState.fp, "citeState returned for stage two");
  for (const k of ["sourcesMs", "papersMs", "doseMonoMs", "firstCheckMs", "secondCheckMs", "judgeMs", "totalMs"]) {
    assert.equal(typeof first.data.timings[k], "number", "timings." + k);
  }

  const second = await callCite({ answer, question: "DKA fluids insulin potassium", topic: "diabetic ketoacidosis", package: pkg, cite2: 1, stage: "second", citeState: first.data.citeState }, fetchImpl);
  assert.equal(second.data.ok, true);
  assert.equal(second.data.complete, true);
  assert.equal(second.data.sentences[0].supported, true);
  assert.equal(second.data.sentences[0].sources.length, 2, "paper added as second source in the second check");
  assert.ok(second.data.proofSources.some((s) => s.pmid === "888"), "paper source in final references");
  for (const k of ["sourcesMs", "papersMs", "doseMonoMs", "firstCheckMs", "secondCheckMs", "judgeMs", "totalMs"]) {
    assert.equal(typeof second.data.timings[k], "number", "final timings." + k);
  }
});

test("monograph prelookup: a statement that never names its drug is sourced at first stage", async () => {
  const answer = "Apixaban is given twice daily for stroke prevention in atrial fibrillation. Do not use in severe hepatic impairment (Child-Pugh C).";
  const pkg = {
    grounding: [{
      diseaseId: "atrial_fibrillation", name: "Atrial fibrillation",
      knowledge: [{ section: "management", text: "Apixaban twice daily stroke prevention atrial fibrillation anticoagulation.", source: { ref: "AF protocol" } }]
    }]
  };
  const { fetchImpl, calls } = makeFetch({
    judge(parsed) {
      return parsed.sentences.map((s) => {
        if (/Child-Pugh C/.test(s.text)) {
          const n = srcNum(parsed.sources, "contraindicated/avoided in severe (Child-Pugh C)");
          return n ? { i: s.i, s: n, q: "contraindicated/avoided in severe (Child-Pugh C) impairment", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
        }
        const n = srcNum(parsed.sources, "Apixaban twice daily");
        return n ? { i: s.i, s: n, q: "Apixaban twice daily stroke prevention", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const first = await callCite({ answer, question: "apixaban dose in AF", topic: "atrial fibrillation", package: pkg, cite2: 1, stage: "first" }, fetchImpl);
  assert.equal(first.data.ok, true);
  const prompt = calls.judge.map((c) => c.userText).join("\n");
  assert.ok(prompt.includes("Child-Pugh C"), "monograph hepatic fact reached the first check");
  assert.equal(first.data.sentences.length, 2);
  assert.ok(first.data.sentences.every((s) => s.supported), JSON.stringify(first.data.sentences));
  assert.ok(first.data.proofSources.some((s) => /monograph/i.test(s.title)), "monograph among first-stage references");
});

test("chunk sizes: first check parts of at most 5, second check one call per 6", async () => {
  const words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet", "kilo", "lima"];
  const sents = words.map((w) => "Pacing claim " + w + " helps fatigue levels daily.");
  let mode = "miss";
  const { fetchImpl, calls } = makeFetch({
    judge(parsed) {
      if (mode === "miss") return parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
      return parsed.sentences.map((s) => {
        const n = srcNum(parsed.sources, s.text.replace(/\.$/, "").slice(0, 30));
        return n ? { i: s.i, s: n, q: s.text.replace(/\.$/, ""), v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const pkg = { grounding: [{ diseaseId: "me_cfs", name: "ME CFS", knowledge: [{ section: "management", text: sents.join(" "), source: { ref: "Source One" } }] }] };
  const body = { answer: sents.join(" "), question: "ME/CFS management", topic: "chronic fatigue syndrome", package: pkg, cite2: 1 };
  const first = await callCite(Object.assign({}, body, { stage: "first" }), fetchImpl);
  assert.equal(first.data.ok, true);
  assert.equal(first.data.sentences.length, 12);
  const firstCalls = calls.judge.slice();
  assert.equal(firstCalls.length, 3, "12 statements in parts of 5 = 3 parallel calls");
  assert.ok(firstCalls.every((c) => c.sentences.length <= 5), "first check parts at most 5: " + firstCalls.map((c) => c.sentences.length).join(","));

  mode = "hit";
  const before = calls.judge.length;
  const second = await callCite(Object.assign({}, body, { stage: "second", citeState: first.data.citeState }), fetchImpl);
  assert.equal(second.data.ok, true);
  assert.ok(second.data.sentences.every((s) => s.supported), JSON.stringify(second.data.sentences.map((s) => s.status)));
  const secondCalls = calls.judge.slice(before);
  assert.ok(secondCalls.length >= 2, "second check ran: " + secondCalls.length);
  assert.ok(secondCalls.every((c) => c.sentences.length <= 6), "second check one call per 6: " + secondCalls.map((c) => c.sentences.length).join(","));
  assert.ok(secondCalls.every((c) => c.model === "deepseek:v4.1@flash-1214"), "second check model: " + secondCalls.map((c) => c.model).join(","));
});

test("dose in no quote keeps the line unsourced, first and final", async () => {
  const pkg = { grounding: [{ diseaseId: "sepsis", name: "Sepsis", knowledge: [{ section: "management", text: "Give vancomycin IV guided by measured levels and renal function.", source: { ref: "Sepsis protocol" } }] }] };
  const { fetchImpl } = makeFetch({
    judge(parsed, model) {
      if (model === "deepseek:v4.1@flash-1214") return parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
      return parsed.sentences.map((s) => {
        const n = srcNum(parsed.sources, "Give vancomycin IV guided by measured levels");
        return { i: s.i, s: n, q: "Give vancomycin IV guided by measured levels", v: "supported" };
      });
    }
  });
  const body = { answer: "Give vancomycin 15 mg/kg IV.", question: "sepsis vancomycin dose", topic: "sepsis", package: pkg, cite2: 1 };
  const first = await callCite(Object.assign({}, body, { stage: "first" }), fetchImpl);
  assert.equal(first.data.sentences[0].status, "uncited", "judge said supported but the quote carries no dose");
  const second = await callCite(Object.assign({}, body, { stage: "second", citeState: first.data.citeState }), fetchImpl);
  assert.equal(second.data.sentences[0].status, "uncited");
  assert.equal(second.data.sentences[0].supported, false);
});

test("compound line rests on two sources; a dose outside every quote sinks it", async () => {
  const pkg = {
    grounding: [{
      diseaseId: "cap", name: "Community pneumonia",
      knowledge: [
        { section: "management", text: "Ceftriaxone 2 g IV once daily for inpatient community pneumonia.", source: { ref: "CAP protocol" } },
        { section: "management", text: "Azithromycin 500 mg orally once daily as the macrolide partner.", source: { ref: "CAP macrolide note" } }
      ]
    }]
  };
  const answer = "Inpatient treatment is ceftriaxone 2 g IV once daily plus azithromycin 500 mg orally once daily.";
  async function run(withSecond) {
    const { fetchImpl } = makeFetch({
      judge(parsed) {
        return parsed.sentences.map((s) => {
          const rows = [];
          const n1 = srcNum(parsed.sources, "Ceftriaxone 2 g IV once daily");
          if (n1) rows.push({ i: s.i, s: n1, q: "Ceftriaxone 2 g IV once daily", v: "supported" });
          if (withSecond) {
            const n2 = srcNum(parsed.sources, "Azithromycin 500 mg orally once daily");
            if (n2) rows.push({ i: s.i, s: n2, q: "Azithromycin 500 mg orally once daily", v: "supported" });
          }
          return rows.length ? rows : { i: s.i, s: 0, q: "", v: "not_stated" };
        }).flat();
      }
    });
    return callCite({ answer, question: "community pneumonia empiric antibiotics", topic: "community pneumonia", package: pkg, cite2: 1, stage: "first" }, fetchImpl);
  }
  const both = await run(true);
  assert.equal(both.data.sentences[0].status, "cited", JSON.stringify(both.data.sentences));
  assert.equal(both.data.sentences[0].sources.length, 2, "two sources together cover the compound line");
  const missing = await run(false);
  assert.equal(missing.data.sentences[0].status, "uncited", "azithromycin dose in no quote");
});

test("bogus citeState is ignored and the first check reruns; flag off adds nothing", async () => {
  const pkg = { grounding: [{ diseaseId: "sepsis", name: "Sepsis", knowledge: [{ section: "management", text: "Measure serum lactate in suspected sepsis.", source: { ref: "Sepsis protocol" } }] }] };
  const { fetchImpl, calls } = makeFetch({
    judge(parsed) {
      return parsed.sentences.map((s) => {
        const n = srcNum(parsed.sources, "Measure serum lactate in suspected sepsis");
        return n ? { i: s.i, s: n, q: "Measure serum lactate in suspected sepsis", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const body = { answer: "Measure serum lactate in suspected sepsis.", question: "sepsis", topic: "sepsis", package: pkg, cite2: 1 };
  const first = await callCite(Object.assign({}, body, { stage: "first" }), fetchImpl);
  assert.equal(first.data.ok, true);
  const before = calls.judge.length;
  const second = await callCite(Object.assign({}, body, { stage: "second", citeState: { v: 1, fp: "bogus", verdicts: first.data.citeState.verdicts } }), fetchImpl);
  assert.equal(second.data.ok, true);
  assert.ok(calls.judge.length > before, "first check reran when the state fingerprint did not match");
  assert.equal(second.data.sentences[0].supported, true);

  const off = await callCite({ answer: body.answer, question: "sepsis", topic: "sepsis", package: pkg }, fetchImpl);
  assert.equal(off.data.ok, true);
  assert.equal(off.data.timings, undefined, "no timings when cite2 is off");
  assert.equal(off.data.partial, undefined, "no staged fields when cite2 is off");
  assert.equal(off.data.citeState, undefined);
});



test("the dose may sit in the sentence that holds a short quote, but never in a different unit or not at all", () => {
  const src = [{ title: "PE", text: "Rivaroxaban 15 mg twice daily for 21 days, then 20 mg once daily with food. Replace potassium once K <5.5 and urine output is adequate. Give enoxaparin 40 mg once daily." }];
  const gate = (text, quote) => applyDoseCoverageGate([{ text }], [{ status: "cited", source: 1, quote, sources: [{ source: 1, quote }] }], src)[0].status;
  assert.equal(gate("Rivaroxaban 15 mg twice daily for 21 days, then 20 mg once daily.", "Rivaroxaban 15 mg twice daily"), "cited");
  assert.equal(gate("Rivaroxaban 15 mg twice daily for 21 days, then 40 mg once daily.", "Rivaroxaban 15 mg twice daily"), "uncited", "40 mg belongs to enoxaparin, two sentences away");
  assert.equal(gate("Replace potassium once K <5.5 mmol/L.", "Replace potassium once K <5.5"), "cited", "our note leaves the unit out");
  assert.equal(gate("Give enoxaparin 40 mcg once daily.", "Give enoxaparin 40 mg once daily"), "uncited", "same figure, other unit");
});

test("every drug given with a dose must be in the proof, not only its number", () => {
  const src = [{ title: "Amlodipine", text: "Amlodipine: 5 to 10 mg once daily." }, { title: "Lisinopril", text: "Lisinopril: 5 mg once daily to start." }];
  const line = [{ text: "Give amlodipine 10 mg and lisinopril 5 mg once daily." }];
  const a = { source: 1, quote: "Amlodipine: 5 to 10 mg once daily" }, l = { source: 2, quote: "Lisinopril: 5 mg once daily" };
  assert.equal(applyDoseCoverageGate(line, [{ status: "cited", ...a, sources: [a] }], src)[0].status, "uncited");
  assert.equal(applyDoseCoverageGate(line, [{ status: "cited", ...a, sources: [a, l] }], src)[0].status, "cited");
});

test("partly supported never covers an interval the source does not give", () => {
  const src = [{ title: "Amikacin", text: "Amikacin: reduce the dose or extend the interval by creatinine clearance and serum levels." }];
  const c = { source: 1, quote: "extend the interval by creatinine clearance" };
  assert.equal(applyDoseCoverageGate([{ text: "Extend amikacin to every 36-48 hours in renal impairment." }], [{ status: "partial", ...c, sources: [c] }], src)[0].status, "uncited");
  assert.equal(applyDoseCoverageGate([{ text: "Extend the amikacin interval in renal impairment." }], [{ status: "partial", ...c, sources: [c] }], src)[0].status, "partial");
});
