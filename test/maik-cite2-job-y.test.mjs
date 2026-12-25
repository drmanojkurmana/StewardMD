/* test/maik-cite2-job-y.test.mjs — Job Y (cite2 only): the right line reaches
 * the writer. 1: the protocol equalling the first named condition goes
 * first and a counterpart twin never takes a needed place. 2: a line naming
 * a named condition is an early, marked exception from any picked protocol.
 * 3: every drug named in the question (max 4) keeps its monograph state
 * line. 4: a dose for a not-covered / do-not-use drug warns at /cite with
 * the line as reason (never on "do not give"). 5: pickedConditions echoes
 * through the app like pickedProtocols; the echoed protocol limit is 3.
 * Real protocol/monograph files; stubbed fetch; no paid calls. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const api = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { onRequest, explainMonoDrugNames, cite2MonoSources, buildCite2DoseTail } = api;
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const pdose = await import(new URL("../functions/_maik_protocol_dose.js", import.meta.url));

const P_INDEX = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const PLIST = Array.isArray(P_INDEX) ? P_INDEX : (P_INDEX.protocols || P_INDEX.items);
const numOf = (id) => PLIST.findIndex((p) => p.id === id) + 1;

function stubAssets() {
  return {
    fetch: async (req) => {
      const u = String((req && req.url) || req || "");
      const path = u.replace(/^https:\/\/[^/]+/, "").split("?")[0].replace(/^\//, "");
      try {
        return new Response(readFileSync(join(repo, path), "utf8"), { status: 200, headers: { "Content-Type": "application/json" } });
      } catch (e) {
        return new Response("not found", { status: 404 });
      }
    }
  };
}

function openAiReply(content) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: String(content) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 }
  }));
}

function parseJudgePrompt(userText) {
  const srcBlock = userText.split("<<<BEGIN UNTRUSTED>>>")[1].split("<<<END UNTRUSTED>>>")[0];
  const sources = [];
  srcBlock.split("\n").forEach((ln) => {
    const m = /^\[(\d+)\]\s+(.*)$/.exec(ln);
    if (m) sources.push({ n: Number(m[1]), line: m[2], text: m[2] });
  });
  const sentBlock = userText.split(/\nSENTENCES\n/)[1] || "";
  const sentences = [];
  sentBlock.split("\n").filter(Boolean).forEach((ln) => {
    const m = /^(\d+)\.\s+(.*)$/.exec(ln);
    if (m) sentences.push({ i: Number(m[1]), text: m[2].replace(/(\s*\[[^\]]*\]\s*)+$/, "") });
  });
  return { sources, sentences, userText };
}

function makeFetch(opts) {
  opts = opts || {};
  const calls = { pick: [], judge: [], explain: [], pickCount: 0 };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const sys = body.messages && body.messages[0] && body.messages[0].role === "system" ? String(body.messages[0].content || "") : "";
      const userText = body.messages.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      if (sys.includes("You match a doctor's question")) {
        calls.pickCount++;
        calls.pick.push({ body, sys, userText });
        return openAiReply(JSON.stringify({ p: opts.pickP || [], d: opts.pickD || [] }));
      }
      if (userText.includes("<<<BEGIN UNTRUSTED>>>")) {
        const parsed = parseJudgePrompt(userText);
        calls.judge.push(parsed);
        const rows = parsed.sentences.map((s) => {
          if (opts.judgeNeedle) {
            const hit = parsed.sources.find((x) => (x.text || "").includes(opts.judgeNeedle) || (x.line || "").includes(opts.judgeNeedle));
            if (hit) return { i: s.i, s: hit.n, q: opts.judgeNeedle, v: "supported" };
          }
          return { i: s.i, s: 0, q: "", v: "not_stated" };
        });
        return openAiReply(JSON.stringify({ r: rows }));
      }
      calls.explain.push(userText);
      return openAiReply("Stub answer.");
    }
    if (u.includes("generateContent")) {
      calls.explain.push(init && init.body ? String(init.body) : "");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Stub answer." }] } }] }));
    }
    if (u.includes("eutils.ncbi") || u.includes("europepmc.org")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      if (u.includes("efetch")) return new Response("<PubmedArticleSet></PubmedArticleSet>");
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    return new Response("{}", { status: 200 });
  };
  return { fetchImpl, calls };
}

async function callApi(path, body, fetchImpl) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-joby" },
        body: JSON.stringify(body)
      }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() },
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally {
    globalThis.fetch = real;
  }
}

function sourcesBlock(prompt) {
  return (prompt.split("=== SOURCES (numbered")[1] || "");
}

function numberOfNeedle(prompt, needle) {
  const chunks = prompt.split(/\n\n(?=\[\d+\] )/);
  for (const ch of chunks) {
    const m = /^\[(\d+)\] /.exec(ch.trimStart()) || /\[(\d+)\] /.exec(ch.slice(0, 12));
    if (m && ch.includes(needle)) return Number(m[1]);
  }
  const lines = prompt.split("\n");
  let cur = null;
  for (const ln of lines) {
    const m = /^\[(\d+)\]\s+/.exec(ln);
    if (m) cur = Number(m[1]);
    if (cur != null && ln.includes(needle)) return cur;
  }
  return null;
}

/* ---------- Fault 1: first-condition protocol first, twin deferred ---------- */
test("Y1: real index — SAM protocol goes before the dehydration twin pair", () => {
  const existing = ["paediatric-dehydration-diarrhoea", "paediatric-dehydration-diarrhoea-india"];
  assert.deepEqual(
    pick.orderPickedWithConditions(existing, ["Severe acute malnutrition: inpatient care"], PLIST),
    ["severe-acute-malnutrition", "paediatric-dehydration-diarrhoea", "paediatric-dehydration-diarrhoea-india"]);
  assert.deepEqual(
    pick.orderPickedWithConditions([], ["SAM"], PLIST),
    ["severe-acute-malnutrition"], "an alias of the first condition resolves the same way");
  assert.deepEqual(
    pick.orderPickedWithConditions(existing, [], PLIST), existing, "no named condition: picks unchanged");
  assert.deepEqual(
    pick.orderPickedWithConditions(existing, ["No such condition xyz"], PLIST), existing,
    "a condition resolving nowhere: picks unchanged");
});

test("Y1: a counterpart twin never takes a place a different protocol needs", () => {
  const synth = [
    { id: "alpha", title: "Alpha care", aliases: [], counterpart: "alpha-india" },
    { id: "alpha-india", title: "Alpha care India", aliases: [], counterpart: "alpha" },
    { id: "beta", title: "Beta care", aliases: [], counterpart: null },
    { id: "gamma", title: "Gamma care", aliases: [], counterpart: null }
  ];
  assert.deepEqual(
    pick.orderPickedWithConditions(["alpha", "alpha-india"], ["Beta care", "Gamma care"], synth),
    ["beta", "alpha", "gamma"], "first condition first, twin pushed past the second condition protocol");
  assert.deepEqual(
    pick.orderPickedWithConditions(["alpha", "alpha-india"], ["Beta care"], synth),
    ["beta", "alpha", "alpha-india"], "twin keeps a leftover place when nothing needs it");
});

test("Y1+Y5: validatePickedIds caps the model pick at 2 but an echoed list at 3", () => {
  const ids = ["severe-acute-malnutrition", "paediatric-dehydration-diarrhoea", "paediatric-dehydration-diarrhoea-india"];
  assert.deepEqual(pick.validatePickedIds(ids, PLIST), ids.slice(0, 2));
  assert.deepEqual(pick.validatePickedIds(ids, PLIST, { limit: 3 }), ids);
});

test("Y1: /explain puts the antibiotics-for-all SAM line first among three protocols", async () => {
  const q = "18-month-old, oedema, flaky skin, MUAC 10.8 cm, 4 watery stools. What do I do?";
  const pkg = { question: q, grounding: [] };
  const { fetchImpl, calls } = makeFetch({
    pickP: [numOf("paediatric-dehydration-diarrhoea"), numOf("paediatric-dehydration-diarrhoea-india")],
    pickD: ["Severe acute malnutrition: inpatient care"]
  });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pickedProtocols,
    ["severe-acute-malnutrition", "paediatric-dehydration-diarrhoea", "paediatric-dehydration-diarrhoea-india"]);
  const block = sourcesBlock(calls.explain.join("\n"));
  assert.equal(numberOfNeedle(block, "Give antibiotics to every child on admission"), 1,
    "the named condition's protocol is source [1]");
});

/* ---------- Fault 2: named-condition exception line, early and marked ---------- */
test("Y2: unit — the starvation line is a named exception from a single protocol", async () => {
  const sources = await pick.pickedProtocolSources({}, ["bradycardia-with-pulse"], "bradycardia manage", { index: PLIST });
  assert.ok(sources.length === 1, "real bradycardia protocol loaded");
  const rec = Object.assign({}, sources[0], { n: 1 });
  const q = "17-year-old, BMI 13.8, HR 44, BP 90/60, how to manage";
  const named = { question: q, namedConditions: ["Anorexia nervosa", "Refeeding syndrome"] };
  const lines = fit.patientFitLines([], [rec], named);
  assert.ok(lines.length >= 1 && lines[0].named === true && lines[0].line.includes("Severe starvation"),
    "named-condition line first, marked named: " + JSON.stringify(lines[0] && lines[0].line));
  const exc = fit.exceptionLines([rec], named);
  assert.ok(exc.some((x) => x.named && x.line.includes("anorexia nervosa")), "exceptionLines carries it too");
  assert.deepEqual(fit.patientFitLines([], [rec], { question: q }), [], "no named conditions: as today");
  assert.deepEqual(fit.patientFitLines([], [rec], { question: q, namedConditions: ["Unrelated condition"] }), [],
    "a named condition the line never mentions adds nothing");
});

test("Y2: /explain marks the starvation exception for this case, conditions stay a search aid", async () => {
  const q = "17-year-old, BMI 13.8, HR 44, BP 90/60, how to manage";
  const pkg = { question: q, grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [numOf("bradycardia-with-pulse")], pickD: ["Anorexia nervosa", "Refeeding syndrome"] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  const prompt = calls.explain.join("\n");
  assert.ok(prompt.includes("EXCEPTION FOR THIS CASE: Severe starvation"), "exception rides first in its protocol block");
  assert.ok(/THIS CASE:[\s\S]{0,400}Severe starvation/.test(prompt), "and in the THIS CASE lines");
  assert.ok(!/the diagnosis is/i.test(prompt), "conditions never stated as the diagnosis");
});

test("Y2: no named condition behaves as today (no starvation exception)", async () => {
  const q = "17-year-old, BMI 13.8, HR 44, BP 90/60, how to manage";
  const pkg = { question: q, grounding: [] };
  const { fetchImpl, calls } = makeFetch({ pickP: [numOf("bradycardia-with-pulse")], pickD: [] });
  const r = await callApi("explain", { package: pkg, cite2: 1 }, fetchImpl);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.pickedProtocols, ["bradycardia-with-pulse"]);
  assert.ok(!calls.explain.join("\n").includes("EXCEPTION FOR THIS CASE: Severe starvation"));
});

/* ---------- Fault 3: question-named drugs keep their state line ---------- */
test("Y3: methotrexate is not crowded out by the psoriasis protocol's drug list", async () => {
  const q = "Exclusively breastfeeding mother with psoriasis. Low dose methotrexate ya acitretin, which is better?";
  const proto = await pick.loadProtocolById({}, "psoriasis");
  assert.ok(proto && Array.isArray(proto.drugs), "real psoriasis protocol");
  const pkg = {
    question: q,
    protocol: {
      title: proto.title, summary: proto.summary,
      lines: (proto.sections || []).flatMap((s) => s.items || []).join("\n"),
      drugs: proto.drugs
    }
  };
  const names = explainMonoDrugNames(pkg);
  assert.ok(names.indexOf("methotrexate") >= 0 && names.indexOf("methotrexate") < 4,
    "question-named methotrexate in the first 4: " + names.join(","));
  assert.ok(names.indexOf("acitretin") >= 0 && names.indexOf("acitretin") < 4, "acitretin too: " + names.join(","));
  const protoSources = await pick.pickedProtocolSources({}, ["psoriasis"], q, { index: PLIST });
  assert.ok(pdose.protocolGivesDoseForDrug(protoSources, "methotrexate").gives, "the protocol doses methotrexate (filter active)");
  const srcs = await cite2MonoSources({}, pkg, { protocolSources: protoSources });
  const mtx = srcs.find((s) => /methotrexate/i.test(s.title));
  assert.ok(mtx, "methotrexate monograph loaded");
  assert.ok(mtx.text.includes("NOT to breastfeed during treatment with methotrexate"),
    "the real lactation line rides even with dosing filtered out");
  assert.ok(mtx.text.indexOf("Lact (Methotrexate)") >= 0 &&
    mtx.text.indexOf("Lact (Methotrexate)") < (mtx.text.indexOf("Dosage (Methotrexate)") >= 0 ? mtx.text.indexOf("Dosage (Methotrexate)") : Infinity),
    "state line first in the monograph source");
});

/* ---------- Fault 4: not-covered dose warns, "do not give" never does ---------- */
test("Y4: writer rule says no dose when safety here is not covered", () => {
  assert.ok(buildCite2DoseTail("breastfeeding methotrexate dose?", {}).includes("give no dose for that drug"));
});

test("Y4: gate warns a dose after 'not covered' and from the loaded lactation line", async () => {
  const q = "Exclusively breastfeeding mother with psoriasis. Low dose methotrexate ya acitretin, which is better?";
  const proto = await pick.loadProtocolById({}, "psoriasis");
  const pkg = {
    question: q,
    protocol: {
      title: proto.title, summary: proto.summary,
      lines: (proto.sections || []).flatMap((s) => s.items || []).join("\n"), drugs: proto.drugs
    }
  };
  const monoSrcs = await cite2MonoSources({}, pkg);
  const mtx = monoSrcs.find((s) => /methotrexate/i.test(s.title));
  assert.ok(mtx && mtx.text.includes("NOT to breastfeed"), "real monograph lactation source loaded");
  const sources = [mtx];
  const cited = (source) => ({ status: "cited", source, quote: "", sources: [{ source, quote: "", status: "cited" }] });
  const units = [
    { text: "Our sources do not cover methotrexate safety in breastfeeding." },
    { text: "Methotrexate 5 to 10 mg weekly, titrated to 25 mg." },
    { text: "Do not give methotrexate 10 mg weekly." },
    { text: "Give folic acid 5 mg daily." }
  ];
  const out = pdose.applyNotCoveredDoseGate(units, units.map(() => cited(1)), sources, { question: q });
  assert.equal(out[1].warn, true, "the dose after 'do not cover' warns");
  assert.ok(/not cover|NOT to breastfeed/i.test(String(out[1].warnReason || "")), "reason line carried: " + out[1].warnReason);
  assert.ok(!out[2].warn, "'do not give methotrexate' gets no warning");
  assert.ok(!out[3].warn, "an unflagged drug's dose is untouched");
  const out2 = pdose.applyNotCoveredDoseGate(units.slice(1), units.slice(1).map(() => cited(1)), sources, { question: q });
  assert.equal(out2[0].warn, true, "loaded lactation line alone flags the dose (no 'not covered' sentence needed)");
  assert.ok(String(out2[0].warnReason || "").includes("NOT to breastfeed"), "reason is the lactation line: " + out2[0].warnReason);
  const out3 = pdose.applyNotCoveredDoseGate(units, units.map(() => cited(1)), sources, { question: "psoriasis methotrexate dose?" });
  assert.ok(!out3[1].warnReason || !/NOT to breastfeed/.test(String(out3[1].warnReason)),
    "not breastfeeding: the lactation line alone does not flag");
});

/* ---------- Fault 5: echo, numbering, client wiring, flag off ---------- */
test("Y5: /explain and /cite number three protocols the same when conditions echo", async () => {
  const q = "18-month-old, oedema, flaky skin, MUAC 10.8 cm, 4 watery stools. What do I do?";
  const pkg = { question: q, grounding: [] };
  const a = makeFetch({
    pickP: [numOf("paediatric-dehydration-diarrhoea"), numOf("paediatric-dehydration-diarrhoea-india")],
    pickD: ["Severe acute malnutrition: inpatient care"]
  });
  const r1 = await callApi("explain", { package: pkg, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200);
  assert.equal(r1.data.pickedProtocols.length, 3);
  const nExplain = numberOfNeedle(sourcesBlock(a.calls.explain.join("\n")), "Give antibiotics to every child on admission");
  assert.equal(nExplain, 1);

  // A re-pick here would return something else entirely; the echo must win.
  // The judge cites the verdict source holding the antibiotics line by its
  // /cite-local number; the proof title coming back is what proves the
  // numbering translated to the same [1] source /explain used.
  const b = makeFetch({
    pickP: [numOf("bradycardia-with-pulse")], pickD: ["Anorexia nervosa"],
    judgeNeedle: "Give antibiotics to every child on admission"
  });
  const r2 = await callApi("cite", {
    answer: "Give antibiotics to every child on admission.",
    question: q, topic: "severe acute malnutrition", package: pkg, cite2: 1,
    pickedProtocols: r1.data.pickedProtocols, pickedConditions: r1.data.pickedConditions
  }, b.fetchImpl);
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 300));
  assert.equal(b.calls.pickCount, 0, "echoed ids + conditions: no re-pick in /cite");
  const judgeText = b.calls.judge.map((c) => c.userText).join("\n");
  assert.ok(judgeText.includes("ICMR 4-hour ORS volumes"), "third echoed (India) protocol's lines reach the checker");
  const sent0 = (r2.data.sentences || [])[0];
  assert.ok(sent0 && Array.isArray(sent0.sources) && sent0.sources.length >= 1, "antibiotics statement cited: " + JSON.stringify(r2.data.sentences));
  const proof = (r2.data.proofSources || [])[sent0.sources[0] - 1];
  assert.ok(proof && String(proof.title || "").includes("Severe acute malnutrition"),
    "cite numbering lands on the same [1] SAM source explain used; proof title: " + (proof && proof.title));
  assert.ok(JSON.stringify(proof.passages || []).includes("Give antibiotics to every child on admission"), "proof passage is the SAM line");
});

test("Y5: client echoes conditions capped at 2x120, protocols at 3, caches bumped", () => {
  const reasoning = readFileSync(join(repo, "reasoning.js"), "utf8");
  assert.ok(reasoning.includes("pickedConditions: (Array.isArray(pl.pickedConditions)"), "cite body carries pickedConditions");
  assert.ok(/pickedConditions\.slice\(0, 2\)\.map\(function \(x\) \{ return String\(x\)\.slice\(0, 120\)/.test(reasoning), "2 strings of 120 chars");
  assert.ok(/pickedProtocols\.slice\(0, 3\)/.test(reasoning), "protocol echo limit 3");
  assert.ok((reasoning.match(/pickedConditions: donePickedConditions/g) || []).length >= 3, "stream paths capture and settle conditions");
  const home = readFileSync(join(repo, "home.js"), "utf8");
  assert.equal((home.match(/pickedConditions: \(r && r\.pickedConditions\)/g) || []).length, 2, "both SMD_AI.cite calls pass conditions");
  const indexHtml = readFileSync(join(repo, "index.html"), "utf8");
  assert.ok(/reasoning\.js\?v=[^"]*-joby1"/.test(indexHtml), "reasoning token appended");
  assert.ok(/home\.js\?v=[^"]*-joby1"/.test(indexHtml), "home token appended");
  const sw = readFileSync(join(repo, "sw.js"), "utf8");
  assert.ok(/-joby1"/.test(sw), "CACHE marker appended");
});

test("flag off: no pick, no fields, no gate text (byte-identical behaviour)", async () => {
  const q = "18-month-old, oedema, flaky skin, MUAC 10.8 cm, 4 watery stools. What do I do?";
  const pkg = { question: q, grounding: [] };
  const { fetchImpl, calls } = makeFetch({
    pickP: [numOf("paediatric-dehydration-diarrhoea")],
    pickD: ["Severe acute malnutrition: inpatient care"]
  });
  const r = await callApi("explain", { package: pkg }, fetchImpl);
  assert.equal(r.status, 200);
  assert.equal(calls.pickCount, 0, "flag off: no pick ran");
  assert.equal(r.data.pickedProtocols, undefined);
  assert.equal(r.data.pickedConditions, undefined);
  assert.ok(!calls.explain.join("\n").includes("give no dose for that drug"), "writer rule is cite2-only");
});

test("a condition matches the words before the colon in a protocol title, never an ambiguous one", async () => {
  const P = await import("../functions/_maik_protocol_pick.js");
  const index = await P.loadProtocolIndex({}, {});
  // The picker's real reply for the malnourished child with diarrhoea.
  const ids = P.orderPickedWithConditions(["paediatric-dehydration-diarrhoea", "paediatric-dehydration-diarrhoea-india"], ["severe acute malnutrition", "acute diarrhoea with dehydration"], index);
  assert.equal(ids[0], "severe-acute-malnutrition");
  const two = [{ id: "a", title: "Asthma: attack", aliases: [] }, { id: "b", title: "Asthma: long-term care", aliases: [] }];
  assert.equal(P.conditionProtocolId("asthma", two), null);
});
