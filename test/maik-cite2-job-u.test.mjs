/* test/maik-cite2-job-u.test.mjs — Job U (cite2 only): the medium-tier writer
 * (deepseek:v4.1@flash-1214, reasoning low, +2,500 hidden-thinking tokens),
 * exception lines between two picked protocols, population in the source block,
 * the age-group dose rule + think-before-writing sentence, and the /cite
 * child-dose gate. Model/PubMed calls stubbed; protocol files served from disk.
 * No paid calls. Flag-off requests must stay byte-identical. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const { onRequest, buildCite2DoseTail, buildCite2SourcesBlock, CITE2_AGE_DOSE_RULE, CITE2_THINK_RULE, CITE2_DONOT_RULE } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const tiers = await import(new URL("../functions/_maik_tiers.js", import.meta.url));
const rw = await import(new URL("../functions/_runware.js", import.meta.url));
const ssep = await import(new URL("../functions/_sse_parse.js", import.meta.url));

const proto = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const INDEX_RAW = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const LIST = Array.isArray(INDEX_RAW) ? INDEX_RAW : (INDEX_RAW.protocols || INDEX_RAW.items);
const numOf = (id) => LIST.findIndex((p) => p.id === id) + 1;
const recOf = (id, n) => { const r = LIST.find((p) => p.id === id); return Object.assign(proto(id), { n, aliases: r.aliases, population: r.population }); };
const lineOf = (id, re) => {
  const p = proto(id);
  for (const s of (p.sections || [])) for (const it of (s.items || [])) if (re.test(it)) return { section: s.title, text: it };
  throw new Error("line not found in " + id);
};


/* ---------- point 1 (unit): writer resolution per tier + overrides ---------- */
test("U1 writer: medium gets the 1214 writer at reasoning low; high keeps its model + low; low and flag-off stay present", () => {
  const m = tiers.cite2Writer({}, "medium", true);
  assert.equal(m.model, "deepseek:v4.1@flash-1214");
  assert.equal(m.reasoning, "low");
  assert.equal(m.presentModel, "deepseek:v4@flash");
  const h = tiers.cite2Writer({}, "high", true);
  assert.equal(h.model, "deepseek:v4.1@flash-1214", "high keeps its (same) model");
  assert.equal(h.reasoning, "low");
  assert.equal(tiers.cite2Writer({}, "low", true), null, "low keeps model and reasoning entirely");
  assert.equal(tiers.cite2Writer({}, "medium", false), null, "cite2 off: present path");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2: "0" }, "medium", false), null);
});

test("U1 writer overrides: MAIK_CITE2_WRITER model / 0 = present; MAIK_CITE2_REASONING none|low|medium; anything else refused to present", () => {
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_WRITER: "0" }, "medium", true).model, "deepseek:v4@flash", "0 = present tier model");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_WRITER: "0" }, "medium", true).reasoning, "low", "reasoning still applies");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_WRITER: "custom:model@1" }, "medium", true).model, "custom:model@1");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_WRITER: "custom:model@1" }, "high", true).model, "deepseek:v4.1@flash-1214", "high keeps its model under a medium writer override");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_REASONING: "none" }, "medium", true).reasoning, "none");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_REASONING: "medium" }, "high", true).reasoning, "medium");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_REASONING: "extreme" }, "medium", true), null, "refused reasoning value -> present path");
  assert.equal(tiers.cite2Writer({ MAIK_CITE2_REASONING: "extreme" }, "high", true), null);
});

/* ---------- point 1 (unit): chatBody reasoning + token budget ---------- */
test("U1 chatBody: explicit reasoning with thinking:true is honoured for deepseek and adds 2,500 tokens; every other caller unchanged", () => {
  const w = rw.chatBody("deepseek:v4.1@flash-1214", [{ text: "q" }], { reasoning: "low", thinking: true, maxTokens: 2560 });
  assert.equal(w.reasoning_effort, "low");
  assert.equal(w.max_completion_tokens, 5060, "2560 + 2500 hidden-thinking budget");
  const med = rw.chatBody("deepseek:v4.1@flash-1214", [{ text: "q" }], { reasoning: "medium", thinking: true, maxTokens: 1100 });
  assert.equal(med.reasoning_effort, "medium");
  assert.equal(med.max_completion_tokens, 3600);
  const none = rw.chatBody("deepseek:v4.1@flash-1214", [{ text: "q" }], { reasoning: "none", thinking: true, maxTokens: 2560 });
  assert.equal(none.reasoning_effort, "none");
  assert.equal(none.max_completion_tokens, 2560, "reasoning none: no bump");
  const present = rw.chatBody("deepseek:v4@flash", [{ text: "q" }], { reasoning: "none", maxTokens: 2560 });
  assert.equal(present.reasoning_effort, "none");
  assert.equal(present.max_completion_tokens, 2560, "present medium body byte-identical");
  const noThink = rw.chatBody("deepseek:v4@flash", [{ text: "q" }], { reasoning: "low", maxTokens: 2560 });
  assert.equal(noThink.reasoning_effort, "none", "deepseek stays forced none without thinking:true");
  assert.equal(noThink.max_completion_tokens, 2560);
  const luna = rw.chatBody("openai:gpt@6-luna", [{ text: "q" }], { reasoning: "none", maxTokens: 1100 });
  assert.equal(luna.reasoning_effort, "none");
  assert.equal(luna.max_completion_tokens, 1100);
});

test("U1 per-tier sent shape (writer resolution composed with chatBody)", () => {
  const shape = (tier) => {
    const w = tiers.cite2Writer({}, tier, true);
    const present = tiers.tierModel({}, tier);
    return rw.chatBody(w ? w.model : present, [{ text: "q" }], { maxTokens: 2560, reasoning: w ? w.reasoning : "none", thinking: w ? true : undefined });
  };
  const med = shape("medium");
  assert.equal(med.model, "deepseek:v4.1@flash-1214");
  assert.equal(med.reasoning_effort, "low");
  assert.equal(med.max_completion_tokens, 5060);
  const hi = shape("high");
  assert.equal(hi.model, "deepseek:v4.1@flash-1214");
  assert.equal(hi.reasoning_effort, "low");
  assert.equal(hi.max_completion_tokens, 5060);
  const lo = shape("low");
  assert.equal(lo.model, "openai:gpt@6-luna");
  assert.equal(lo.reasoning_effort, "none");
  assert.equal(lo.max_completion_tokens, 2560);
});

/* ---------- point 1 (unit): reasoning never shown; usage counts it ---------- */
test("U1 stream parser drops reasoning_content and reasoning deltas; usage counts reasoning tokens as output", () => {
  assert.equal(ssep.sseFrameText('data: {"choices":[{"delta":{"reasoning_content":"secret think"}}]}'), "");
  assert.equal(ssep.sseFrameText('data: {"choices":[{"delta":{"reasoning":"secret think"}}]}'), "");
  assert.equal(ssep.sseFrameText('data: {"choices":[{"delta":{"content":"visible"}}]}'), "visible");
  assert.equal(ssep.sseFrameReasoning('data: {"choices":[{"delta":{"reasoning_content":"secret think"}}]}'), "secret think");
  assert.equal(ssep.sseFrameReasoning('data: {"choices":[{"delta":{"reasoning":"secret think"}}]}'), "secret think");
  assert.equal(ssep.sseFrameReasoning('data: {"choices":[{"delta":{"content":"visible"}}]}'), "");
  const g = rw.runwareToGemini({
    choices: [{ message: { content: "answer", reasoning_content: "must not appear" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 140, total_tokens: 240, completion_tokens_details: { reasoning_tokens: 40 } }
  });
  assert.equal(g.candidates[0].content.parts[0].text, "answer");
  assert.equal(g.usageMetadata.candidatesTokenCount, 140);
  assert.equal(g.usageMetadata.thoughtsTokenCount, 40, "reasoning tokens ride usageMetadata, billed as output with candidates");
});

test("U1 first-token guard: a reasoning delta is a life sign and never aborts the thinking call", async () => {
  const enc = new TextEncoder();
  const frame = (obj) => "data: " + JSON.stringify(obj) + "\n\n";
  const stream = new ReadableStream({
    start(c) {
      const put = (ms, obj, close) => setTimeout(() => { try { close ? c.close() : c.enqueue(enc.encode(frame(obj))); } catch (e) {} }, ms);
      // Reasoning at 90ms (inside the 200ms guard), content at 260ms (past it): without
      // the life-sign fix the guard fires at 200ms and aborts; with it, only silence aborts.
      put(90, { choices: [{ delta: { reasoning_content: "thinking" } }] });
      put(260, { choices: [{ delta: { content: "final answer" } }] });
      put(285, { choices: [{ delta: {}, finish_reason: "stop" }] });
      put(300, null, true);
    }
  });
  const fakeFetch = async () => new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  const r = await rw.runwareGenerate({ RUNWARE_API_KEY: "rk" }, [{ text: "q" }], { model: "deepseek:v4.1@flash-1214", reasoning: "low", thinking: true, firstTokenMs: 200 }, fakeFetch);
  assert.equal(r.data.candidates[0].content.parts[0].text, "final answer", "reasoning text never reaches the answer");
  assert.equal(r.model, "deepseek:v4.1@flash-1214");
});

/* ---------- point 2 (unit): exception lines between two picked protocols ---------- */
const ANCA_Q = "ANCA vasculitis with haemoptysis, first-line control?";
const ALVEOLAR = "Diffuse alveolar haemorrhage (for example ANCA vasculitis or anti-GBM disease): treat the cause with urgent immunosuppression and support breathing; bronchial artery embolisation does not treat it.";

test("U2 real pair: massive-haemoptysis + ANCA vasculitis puts the alveolar haemorrhage line in the tail, THIS CASE with no modifier", () => {
  const mods = fit.patientModifiers(ANCA_Q);
  assert.deepEqual(mods, [], "no patient modifier in this question");
  const records = [recOf("massive-haemoptysis", 1), recOf("anca-vasculitis", 2)];
  const lines = fit.patientFitLines(mods, records, { question: ANCA_Q });
  assert.ok(lines.some((l) => l.line === ALVEOLAR && l.n === 1), "alveolar exception line, from source [1]: " + lines.map((l) => l.line.slice(0, 60)).join(" | "));
  const tail = fit.buildPatientFitTail(mods, lines);
  assert.ok(tail.startsWith("\nTHIS CASE:"), tail.slice(0, 80));
  assert.ok(tail.includes("[1] " + ALVEOLAR), "numbered exception line in the prompt tail");
  assert.ok(tail.length < 4000, "inside the cap with framing");
  const joinedLen = lines.map((l) => l.line).join(" ").length;
  assert.ok(joinedLen <= 1500, "exception lines inside the 1,500 char cap: " + joinedLen);
});

test("U2 one-protocol case unchanged: no exception lines from a single protocol", () => {
  const one = [recOf("massive-haemoptysis", 1)];
  assert.deepEqual(fit.exceptionLines(one, { question: ANCA_Q }), []);
  assert.deepEqual(fit.patientFitLines([], one, { question: ANCA_Q }), []);
  assert.equal(fit.buildPatientFitTail([], []), "", "nothing found: prompt unchanged");
});

test("U2 direct instructions rank before MISTAKE lines; other-protocol names use the usableNames length rule", () => {
  const a = { n: 1, title: "Massive haemoptysis", protocolId: "massive-haemoptysis", aliases: ["haemoptysis"], fullParts: [
    "MISTAKE TO AVOID: bronchial artery embolisation first for ANCA vasculitis bleeding",
    "Diffuse alveolar haemorrhage (for example ANCA vasculitis or anti-GBM disease): embolisation does not treat it"
  ] };
  const b = { n: 2, title: "ANCA vasculitis", protocolId: "anca-vasculitis", aliases: ["GPA", "MPA"], fullParts: [
    "Give pulse methylprednisolone for ANCA vasculitis with diffuse alveolar haemorrhage"
  ] };
  const lines = fit.patientFitLines([], [a, b], { question: "ANCA vasculitis haemoptysis control?" });
  const texts = lines.map((l) => l.line);
  const directIdx = texts.findIndex((t) => t.startsWith("Diffuse alveolar"));
  const mistakeIdx = texts.findIndex((t) => t.startsWith("MISTAKE TO AVOID"));
  assert.ok(directIdx >= 0 && mistakeIdx >= 0, texts.join(" | "));
  assert.ok(directIdx < mistakeIdx, "direct instruction before the MISTAKE line");
  // Short aliases (GPA/MPA) do not count while a long name exists (usableNames rule):
  const c = { n: 1, title: "Granulomatosis clinic", protocolId: "x", fullParts: ["Always send GPA serology before embolisation"] };
  const d = { n: 2, title: "ANCA vasculitis", protocolId: "y", aliases: ["GPA"], fullParts: ["Treat the vasculitis cause first"] };
  const none = fit.exceptionLines([c, d], { question: "embolisation control?" });
  assert.ok(!none.some((l) => l.line.includes("GPA serology")), "short alias GPA ignored while long names exist");
});

test("U2 with a modifier present, exception lines join THIS PATIENT lines in the same cap", () => {
  const q = "Pregnant woman with ANCA vasculitis and haemoptysis, control?";
  const mods = fit.patientModifiers(q);
  assert.ok(mods.some((m) => m.kind === "pregnancy"));
  const records = [recOf("massive-haemoptysis", 1), recOf("anca-vasculitis", 2)];
  const lines = fit.patientFitLines(mods, records, { question: q });
  const tail = fit.buildPatientFitTail(mods, lines);
  assert.ok(tail.includes("THIS PATIENT: pregnant"), tail.slice(0, 120));
  assert.ok(tail.includes("embolisation does not treat it"), "exception line rides with the fit lines");
  assert.ok(lines.map((l) => l.line).join(" ").length <= 1500);
});

/* ---------- point 3 (unit): child-dose gate ---------- */
function gateSrc(id, line) {
  const p = proto(id);
  return { title: p.title, kind: "protocol", protocolId: id, population: p.population || "", text: line.text, fullParts: [line.text], partSections: [line.section] };
}
const PREG_Q = "24 weeks pregnant, ear infection treatment?";

test("U3 child-dose gate: both real child-protocol mg/kg/day lines warn for a pregnant adult", () => {
  const amox = lineOf("acute-otitis-media", /amoxicillin 80 to 90 mg\/kg\/day/);
  const cef = lineOf("childhood-pneumonia", /ceftriaxone 50 to 80 mg\/kg/);
  const u1 = [{ text: "Give high-dose amoxicillin 80-90 mg/kg/day in 2 divided doses." }];
  const v1 = [{ status: "cited", source: 1, quote: "amoxicillin 80 to 90 mg/kg/day", sources: [{ source: 1, quote: "amoxicillin 80 to 90 mg/kg/day", status: "cited" }] }];
  assert.equal(fit.applyChildDoseGate(u1, v1, [gateSrc("acute-otitis-media", amox)], { question: PREG_Q, patientCase: {} })[0].warn, true, "amoxicillin line warns (" + amox.section + ")");
  const u2 = [{ text: "Give ceftriaxone 50-75 mg/kg/day IV." }];
  const v2 = [{ status: "cited", source: 1, quote: "ceftriaxone 50 to 80 mg/kg", sources: [{ source: 1, quote: "ceftriaxone 50 to 80 mg/kg", status: "cited" }] }];
  assert.equal(fit.applyChildDoseGate(u2, v2, [gateSrc("childhood-pneumonia", cef)], { question: "pregnant woman with pneumonia, antibiotic?", patientCase: {} })[0].warn, true, "ceftriaxone line warns (" + cef.section + ")");
});

test("U3 true adult mg/kg doses are untouched (amphotericin 3-5 mg/kg does not warn)", () => {
  const amph = lineOf("candidaemia", /amphotericin B 3 to 5 mg\/kg/);
  const u = [{ text: "Give lipid amphotericin B 3-5 mg/kg IV daily." }];
  const v = [{ status: "cited", source: 1, quote: "amphotericin B 3 to 5 mg/kg", sources: [{ source: 1, quote: "amphotericin B 3 to 5 mg/kg", status: "cited" }] }];
  assert.notEqual(fit.applyChildDoseGate(u, v, [gateSrc("candidaemia", amph)], { question: PREG_Q, patientCase: {} })[0].warn, true);
  // Even phrased mg/kg/day, an Adults population never warns on the unit alone.
  const u2 = [{ text: "Give lipid amphotericin B 3-5 mg/kg/day IV." }];
  assert.notEqual(fit.applyChildDoseGate(u2, v, [gateSrc("candidaemia", amph)], { question: PREG_Q, patientCase: {} })[0].warn, true);
});

test("U3 gate decides by line words, section title, or population — never the unit alone; child patients untouched", () => {
  const dose = "Give drug x 10 mg/kg/day.";
  const mk = (src) => fit.applyChildDoseGate([{ text: dose }], [{ status: "cited", source: 1, quote: "drug x 10 mg/kg/day", sources: [{ source: 1, quote: "drug x 10 mg/kg/day", status: "cited" }] }], [src], { question: PREG_Q, patientCase: {} })[0].warn === true;
  assert.equal(mk({ title: "T", text: "Children: drug x 10 mg/kg/day", fullParts: ["Children: drug x 10 mg/kg/day"], partSections: [""] }), true, "child words in the source line");
  assert.equal(mk({ title: "T", text: "drug x 10 mg/kg/day", fullParts: ["drug x 10 mg/kg/day"], partSections: ["Paediatric dosing"] }), true, "child words in the section title");
  assert.equal(mk({ title: "T", population: "Children", text: "drug x 10 mg/kg/day", fullParts: ["drug x 10 mg/kg/day"], partSections: ["Dosing"] }), true, "children-only population");
  assert.equal(mk({ title: "T", population: "Adults and children", text: "drug x 10 mg/kg/day", fullParts: ["drug x 10 mg/kg/day"], partSections: ["Dosing"] }), false, "mixed population with a neutral line is not children-only");
  assert.equal(mk({ title: "T", population: "Adults and children", text: "Children: drug x 10 mg/kg/day", fullParts: ["Children: drug x 10 mg/kg/day"], partSections: [""] }), true, "a line itself scoped to children warns even in a mixed protocol");
  assert.equal(mk({ title: "T", population: "Adults", text: "drug x 10 mg/kg/day", fullParts: ["drug x 10 mg/kg/day"], partSections: ["Dosing"] }), false, "adult protocol: no warn on unit alone");
  const childPatient = fit.applyChildDoseGate([{ text: dose }], [{ status: "cited", source: 1, quote: "drug x 10 mg/kg/day", sources: [{ source: 1, quote: "drug x 10 mg/kg/day", status: "cited" }] }], [{ title: "T", population: "Children", text: "drug x 10 mg/kg/day", fullParts: ["drug x 10 mg/kg/day"], partSections: ["Children"] }], { question: "6-year-old child, ear infection dose?", patientCase: {} });
  assert.notEqual(childPatient[0].warn, true, "a child patient keeps the plain citation");
  assert.equal(fit.patientIsAdult(PREG_Q, {}), true, "pregnant = adult");
  assert.equal(fit.patientIsAdult("dose?", { age: 34 }), true, "age 34 = adult");
  assert.equal(fit.patientIsAdult("adult with ear infection?", {}), true, "question states an adult, no child modifier");
  assert.equal(fit.patientIsAdult("6-year-old child, dose?", {}), false);
  assert.equal(fit.patientIsAdult("ear infection treatment?", {}), false, "unstated age: no gate");
});

test("U3 dose tail + think rule: age sentence and think-before-writing ride at the end of the cite2 dose tail", () => {
  const tail = buildCite2DoseTail("amoxicillin dose?", {});
  assert.ok(tail.includes(CITE2_AGE_DOSE_RULE));
  assert.ok(tail.includes(CITE2_THINK_RULE) && CITE2_THINK_RULE.includes("more dangerous diagnosis") && CITE2_THINK_RULE.includes("not the preventive"), "think rule verbatim, with the real-diagnosis clause");
  assert.ok(tail.trim().endsWith(CITE2_DONOT_RULE), "Job W do-not rule is the prompt-tail end, after the think rule");
  const block = buildCite2SourcesBlock([{ title: "Acute otitis media", population: "Children", text: "amoxicillin line" }, { title: "Paper", text: "abstract" }]);
  assert.ok(block.includes("[1] Acute otitis media (Population: Children): amoxicillin line"), block.slice(0, 200));
  assert.ok(block.includes("[2] Paper: abstract"), "no population, no suffix");
});

/* ---------- integration harness (stubbed model/PubMed, disk protocols) ---------- */
function stubAssets() {
  return {
    fetch: async (req) => {
      const u = String((req && req.url) || req || "");
      const path = u.replace(/^https:\/\/[^/]+/, "").split("?")[0].replace(/^\//, "");
      try {
        return new Response(readFileSync(join(repo, path), "utf8"), { status: 200, headers: { "Content-Type": "application/json" } });
      } catch (e) { return new Response("not found", { status: 404 }); }
    }
  };
}
function openAiReply(content) {
  return new Response(JSON.stringify({ choices: [{ message: { content: String(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }));
}
function parseJudgePrompt(userText) {
  const srcBlock = userText.split("<<<BEGIN UNTRUSTED>>>")[1].split("<<<END UNTRUSTED>>>")[0];
  const sources = [];
  srcBlock.split("\n").forEach((ln) => { const m = /^\[(\d+)\]\s+(.*)$/.exec(ln); if (m) sources.push({ n: Number(m[1]), line: m[2], text: m[2] }); });
  const sentBlock = userText.split(/\nSENTENCES\n/)[1] || "";
  const sentences = [];
  sentBlock.split("\n").filter(Boolean).forEach((ln) => { const m = /^(\d+)\.\s+(.*)$/.exec(ln); if (m) sentences.push({ i: Number(m[1]), text: m[2].replace(/(\s*\[[^\]]*\]\s*)+$/, "") }); });
  return { sources, sentences, userText };
}
function makeFetch(opts) {
  opts = opts || {};
  const calls = { pick: [], judge: [], explain: [], explainBodies: [], pickCount: 0, judgeCount: 0 };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const sys = body.messages && body.messages[0] && body.messages[0].role === "system" ? String(body.messages[0].content || "") : "";
      const userText = body.messages.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      if (sys.includes("You match a doctor's question")) {
        calls.pickCount++;
        calls.pick.push({ body, sys, userText });
        return openAiReply(JSON.stringify({ p: opts.pickP || [] }));
      }
      if (userText.includes("<<<BEGIN UNTRUSTED>>>")) {
        calls.judgeCount++;
        const parsed = parseJudgePrompt(userText);
        calls.judge.push(parsed);
        const rows = opts.judge ? opts.judge(parsed) : parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
        return openAiReply(JSON.stringify({ r: rows }));
      }
      calls.explain.push(userText);
      calls.explainBodies.push(body);
      if (opts.failWriterModel && body.model === opts.failWriterModel) {
        return new Response(JSON.stringify({ error: { message: "reasoning_effort unsupported for this model" } }), { status: 400, headers: { "content-type": "application/json" } });
      }
      return openAiReply(opts.answerText || "Stub answer.");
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
async function callApi(path, body, fetchImpl, envExtra) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-job-u" },
        body: JSON.stringify(body)
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally { globalThis.fetch = real; }
}

const DOSE_Q = "What is the dose of amoxicillin in acute otitis media?";

test("U1 integration medium cite2: sent body is the 1214 writer at reasoning low with the +2,500 budget; flag off byte-identical present body", async () => {
  const a = makeFetch({ pickP: [numOf("acute-otitis-media")] });
  const r1 = await callApi("explain", { package: { question: DOSE_Q, grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200, JSON.stringify(r1.data).slice(0, 300));
  const b1 = a.calls.explainBodies[a.calls.explainBodies.length - 1];
  assert.equal(b1.model, "deepseek:v4.1@flash-1214", "medium cite2 writer sent");
  assert.equal(b1.reasoning_effort, "low");
  assert.equal(b1.max_completion_tokens, 5060, "2560 nonstream cap + 2500 thinking budget");
  const prompt1 = a.calls.explain.join("\n");
  assert.ok(prompt1.includes(CITE2_AGE_DOSE_RULE), "age dose rule in prompt");
  assert.ok(prompt1.includes("Before writing, settle silently"), "think rule in prompt");
  assert.ok(prompt1.includes("(Population: Children)"), "population shown after picked title: " + prompt1.slice(prompt1.indexOf("[1]"), prompt1.indexOf("[1]") + 140));
  assert.equal(r1.data.tierInfo && r1.data.tierInfo.model, "deepseek:v4.1@flash-1214", "usage/tier record uses the real writer model");

  const b = makeFetch({ pickP: [numOf("acute-otitis-media")] });
  const r2 = await callApi("explain", { package: { question: DOSE_Q, grounding: [] } }, b.fetchImpl);
  assert.equal(r2.status, 200);
  const b2 = b.calls.explainBodies[b.calls.explainBodies.length - 1];
  assert.equal(b2.model, "deepseek:v4@flash", "flag off: present medium model");
  assert.equal(b2.reasoning_effort, "none", "flag off: present reasoning");
  assert.equal(b2.max_completion_tokens, 2560, "flag off: present token budget");
  const prompt2 = b.calls.explain.join("\n");
  assert.ok(!prompt2.includes("Before writing, settle silently"), "flag off: no think rule");
  assert.ok(!prompt2.includes("Never give a child's mg/kg dose"), "flag off: no age dose rule");
  assert.ok(!prompt2.includes("(Population:"), "flag off: no population suffix");
  assert.equal(b.calls.pickCount, 0, "flag off: no pick ran");
});

test("U1 integration overrides: MAIK_CITE2_WRITER=0 keeps present model with reasoning low; bad reasoning env stays present", async () => {
  const a = makeFetch({ pickP: [] });
  const r1 = await callApi("explain", { package: { question: DOSE_Q, grounding: [] }, cite2: 1 }, a.fetchImpl, { MAIK_CITE2_WRITER: "0" });
  assert.equal(r1.status, 200);
  const b1 = a.calls.explainBodies[a.calls.explainBodies.length - 1];
  assert.equal(b1.model, "deepseek:v4@flash");
  assert.equal(b1.reasoning_effort, "low");
  assert.equal(b1.max_completion_tokens, 5060);
  const b = makeFetch({ pickP: [] });
  const r2 = await callApi("explain", { package: { question: DOSE_Q, grounding: [] }, cite2: 1 }, b.fetchImpl, { MAIK_CITE2_REASONING: "extreme" });
  assert.equal(r2.status, 200);
  const b2 = b.calls.explainBodies[b.calls.explainBodies.length - 1];
  assert.equal(b2.model, "deepseek:v4@flash", "refused reasoning: present model");
  assert.equal(b2.reasoning_effort, "none", "refused reasoning: present reasoning");
  assert.equal(b2.max_completion_tokens, 2560);
});

test("U1 integration fallback: a writer model error falls back once to the present path", async () => {
  const a = makeFetch({ pickP: [], failWriterModel: "deepseek:v4.1@flash-1214" });
  const r1 = await callApi("explain", { package: { question: DOSE_Q, grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200, JSON.stringify(r1.data).slice(0, 300));
  const writerCalls = a.calls.explainBodies.filter((b) => String(b.model || "").indexOf("deepseek:") === 0);
  assert.equal(writerCalls.length, 2, "writer attempt + one present-path retry");
  assert.equal(writerCalls[0].model, "deepseek:v4.1@flash-1214");
  assert.equal(writerCalls[0].reasoning_effort, "low");
  assert.equal(writerCalls[1].model, "deepseek:v4@flash", "present model on fallback");
  assert.equal(writerCalls[1].reasoning_effort, "none");
  assert.equal(writerCalls[1].max_completion_tokens, 2560, "no thinking bump on the present path");
  assert.equal(r1.data.tierInfo && r1.data.tierInfo.model, "deepseek:v4@flash", "recorded model is the model that answered");
});

test("U2 integration: ANCA + haemoptysis prompt tail carries the alveolar line; /cite numbering still resolves [1]", async () => {
  const a = makeFetch({ pickP: [numOf("massive-haemoptysis"), numOf("anca-vasculitis")] });
  const r1 = await callApi("explain", { package: { question: ANCA_Q, grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200, JSON.stringify(r1.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.ok(prompt.includes("THIS CASE:"), "no modifier: THIS CASE label");
  assert.ok(prompt.includes("[1] " + ALVEOLAR), "alveolar exception line in the prompt tail");
  assert.ok(prompt.indexOf("THIS CASE:") > prompt.indexOf("=== SOURCES"), "exception tail after the sources");

  const ci = makeFetch({
    judge(parsed) {
      return parsed.sentences.map((s) => {
        const src = parsed.sources.find((x) => x.text.includes("alveolar haemorrhage (for example ANCA"));
        return src ? { i: s.i, s: src.n, q: "Diffuse alveolar haemorrhage (for example ANCA vasculitis or anti-GBM disease): treat the cause with urgent immunosuppression", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const r2 = await callApi("cite", {
    answer: "Diffuse alveolar haemorrhage needs urgent immunosuppression [1].",
    question: ANCA_Q, topic: "ANCA vasculitis", package: { question: ANCA_Q, grounding: [] },
    cite2: 1, pickedProtocols: ["massive-haemoptysis", "anca-vasculitis"]
  }, ci.fetchImpl);
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 300));
  assert.equal(r2.data.sentences[0].supported, true);
  assert.ok((r2.data.proofSources || []).some((s) => /haemoptysis/i.test(s.title)), "cite [1] resolves to the same first picked protocol explain numbered");
});

test("U3 integration /cite: pregnant adult citing the AOM amoxicillin mg/kg/day line gets warn, keeping its citation", async () => {
  const judge = (parsed) => parsed.sentences.map((s) => {
    const src = parsed.sources.find((x) => x.text.includes("amoxicillin 80 to 90 mg/kg/day"));
    return src ? { i: s.i, s: src.n, q: "amoxicillin 80 to 90 mg/kg/day", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
  });
  const a = makeFetch({ judge });
  const r1 = await callApi("cite", {
    answer: "Give high-dose amoxicillin 80-90 mg/kg/day in 2 divided doses [1].",
    question: PREG_Q, topic: "acute otitis media", package: { question: PREG_Q, grounding: [] },
    cite2: 1, pickedProtocols: ["acute-otitis-media"]
  }, a.fetchImpl);
  assert.equal(r1.data.ok, true, JSON.stringify(r1.data).slice(0, 300));
  const s0 = r1.data.sentences[0];
  assert.equal(s0.supported, true, "citation kept");
  assert.equal(s0.warn, true, "child-dose gate warn on the cited line");
  assert.ok((s0.sources || []).length >= 1, "sources retained alongside warn");

  const b = makeFetch({ judge });
  const r2 = await callApi("cite", {
    answer: "Give high-dose amoxicillin 80-90 mg/kg/day in 2 divided doses [1].",
    question: "6-year-old child with ear infection, treatment?", topic: "acute otitis media", package: { question: "6-year-old child with ear infection, treatment?", grounding: [] },
    cite2: 1, pickedProtocols: ["acute-otitis-media"]
  }, b.fetchImpl);
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 300));
  assert.notEqual(r2.data.sentences[0].warn, true, "child patient: plain citation, no warn");
});

test("thinking that eats the whole budget: the retry writes without thinking, so the answer is never blank", async () => {
  const a = makeFetch({ pickP: [] });
  const writers = [];
  const spy = async (u, o) => {
    if (String(u).includes("chat/completions") && o && o.body) {
      const b = JSON.parse(o.body);
      if (b.model === "deepseek:v4.1@flash-1214" && !b.response_format) {
        writers.push(b);
        const thinking = b.reasoning_effort !== "none";
        const text = thinking ? "" : "### Answer\nGive dexamethasone 0.6 mg/kg orally as a single dose and nebulised adrenaline for stridor at rest.";
        const finish = thinking ? "length" : "stop";
        if (b.stream) {
          const f = (x) => "data: " + JSON.stringify(x) + "\n\n";
          return new Response(f({ choices: [{ delta: { content: text } }] }) + f({ choices: [{ delta: {}, finish_reason: finish }] }) + "data: [DONE]\n\n", { status: 200, headers: { "content-type": "text/event-stream" } });
        }
        return new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: finish }] }), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
    return a.fetchImpl(u, o);
  };
  const r = await callApi("explain", { package: { question: DOSE_Q, grounding: [] }, cite2: 1 }, spy);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  assert.ok(String(r.data.text || "").includes("dexamethasone 0.6 mg/kg"), "answer is not blank: " + JSON.stringify(r.data).slice(0, 200));
  assert.equal(writers[0].reasoning_effort, "low");
  assert.equal(writers[writers.length - 1].reasoning_effort, "none", "last attempt does not think");
});
