/* test/maik-cite2-job-s.test.mjs — Job S (flag smd_maik_cite2): the answer fits
 * THIS patient. Deterministic modifiers, verbatim fit lines from the full
 * picked protocol records, one extra protocol (the modifier disease's own)
 * numbered right after the picked ones in both /explain and /cite, the prompt
 * tail next to the dose rule, and a failed citation check reported as failed
 * (retried once), never as every statement uncited.
 * Model/PubMed calls stubbed; protocol files served from disk. No paid calls. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const { onRequest, buildCite2DoseTail } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));
const judge = await import(new URL("../functions/_maik_judge.js", import.meta.url));

const kinds = (q, pc) => fit.patientModifiers(q, pc || {}).map((m) => m.kind);
const proto = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const INDEX_RAW = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const LIST = Array.isArray(INDEX_RAW) ? INDEX_RAW : (INDEX_RAW.protocols || INDEX_RAW.items);
const numOf = (id) => LIST.findIndex((p) => p.id === id) + 1;

/* ---------- point 1a: every modifier, and its negation ---------- */
test("S1a: each modifier kind is detected, with detail where stated", () => {
  assert.ok(kinds("24 weeks pregnant, UTI treatment?").includes("pregnancy"));
  assert.equal(fit.patientModifiers("24 weeks pregnant, UTI treatment?")[0].detail, "24 weeks");
  assert.ok(kinds("in her second trimester, fever treatment?").includes("pregnancy"));
  assert.ok(kinds("breastfeeding mother with mastitis, treatment?").includes("breastfeeding"));
  assert.ok(kinds("6-year-old child, paracetamol dose?").includes("child"));
  assert.ok(kinds("child weighing 18 kg, antibiotic dose?").includes("child"));
  assert.ok(kinds("dose?", { age: 4 }).includes("child"));
  assert.ok(kinds("dose?", { age: 81 }).includes("older_adult"));
  assert.ok(kinds("elderly patient, statin dose?").includes("older_adult"));
  assert.ok(kinds("CKD stage 3, metformin dose?").includes("renal"));
  assert.ok(kinds("eGFR 34, contrast dose?").includes("renal"));
  assert.ok(kinds("on haemodialysis, antibiotic dose?").includes("renal"));
  assert.ok(kinds("liver cirrhosis, diuretic dose?").includes("liver"));
  assert.ok(kinds("hepatic impairment, drug dose?").includes("liver"));
  assert.ok(kinds("COPD exacerbation, treatment?").includes("copd"));
  assert.ok(kinds("known CO2 retainer, oxygen?").includes("copd"));
  assert.ok(kinds("known asthma, inhaler dose?").includes("asthma"));
  assert.ok(kinds("heart failure with reduced EF, diuretic?").includes("heart_failure"));
  assert.ok(kinds("patient in shock, fluids?").includes("shock"));
  assert.ok(kinds("BP 88/54, HR 124, treatment?").includes("shock"), "systolic <100 with HR >100");
  assert.ok(kinds("shock index 1.3 after resuscitation, next step?").includes("shock"));
  assert.ok(kinds("on apixaban for AF, procedure planned").includes("anticoagulant"));
  assert.ok(kinds("taking clopidogrel, bleeding risk?").includes("anticoagulant"));
  const al = fit.patientModifiers("allergic to penicillin, antibiotic choice?");
  assert.ok(al.some((m) => m.kind === "allergy" && m.detail === "penicillin"));
  assert.ok(kinds("immunosuppressed patient, fever workup?").includes("immunosuppression"));
  assert.ok(kinds("neutropenic patient, fever?").includes("immunosuppression"));
  assert.ok(kinds("G6PD deficient, antimalarial choice?").includes("g6pd"));
});

test("S1a: negation and other people never fire a modifier", () => {
  assert.deepEqual(kinds("not pregnant, treatment?"), []);
  assert.deepEqual(kinds("no CKD, drug dose?"), []);
  assert.deepEqual(kinds("No CKD, eGFR 88, metformin dose?"), [], "eGFR at/above 60 alone is not impairment");
  assert.deepEqual(kinds("no allergy to penicillin, antibiotic?"), []);
  assert.deepEqual(kinds("his wife is pregnant, his methotrexate dose?"), [], "another person");
  assert.deepEqual(kinds("family history of COPD, his cough workup?"), [], "family history");
  assert.deepEqual(kinds("75 year old man, dose?", {}), ["older_adult"], "age 75 boundary fires, no extras");
  assert.deepEqual(kinds("BP 118/70, HR 88, fluids?"), [], "normal vitals are not shock");
});

/* ---------- points 1b/3: the four proven cases, lines from the real files ---------- */
test("S-case candidaemia in pregnancy: verbatim pregnancy line from candidaemia.json is chosen", () => {
  const q = "Pregnant woman with candidaemia, first-line treatment?";
  const mods = fit.patientModifiers(q);
  const rec = Object.assign({ n: 2 }, proto("candidaemia"));
  const lines = fit.patientFitLines(mods, [rec], { question: q });
  assert.ok(lines.length >= 1);
  assert.equal(lines[0].line, "Pregnancy: avoid fluconazole, especially at high dose and in the first trimester; lipid amphotericin B is preferred; seek specialist advice.");
  assert.equal(lines[0].n, 2);
  const tail = fit.buildPatientFitTail(mods, lines);
  assert.ok(tail.includes("THIS PATIENT: pregnant."));
  assert.ok(tail.includes("[2] Pregnancy: avoid fluconazole"));
  assert.ok(tail.includes("first line of the answer must already fit this patient"));
});

test("S-case COPD with influenza: extra protocol copd-exacerbation gives the 88-92% oxygen line", () => {
  const q = "COPD patient with influenza, SpO2 91% on air, oxygen target?";
  const mods = fit.patientModifiers(q);
  assert.ok(mods.some((m) => m.kind === "copd"));
  assert.equal(fit.deriveExtraProtocolId(mods, LIST, ["influenza"]), "copd-exacerbation", "not already picked -> loaded");
  assert.equal(fit.deriveExtraProtocolId(mods, LIST, ["copd-exacerbation"]), null, "already picked -> no extra");
  const lines = fit.extraProtocolLines(mods, pick.protocolFullParts(proto("copd-exacerbation")), q);
  const joined = lines.join(" ");
  assert.ok(joined.includes("target SpO2 of 88 to 92%"), joined.slice(0, 200));
  assert.ok(joined.length <= 600);
});

test("S-case lower GI bleed in shock: unstable-bleed lines chosen, stable threshold line not a fit line", () => {
  const q = "Lower GI bleed in shock, BP 84/52 HR 118, transfusion threshold?";
  const mods = fit.patientModifiers(q);
  assert.ok(mods.some((m) => m.kind === "shock"));
  const rec = Object.assign({ n: 1 }, proto("lower-gi-bleeding"));
  const lines = fit.patientFitLines(mods, [rec], { question: q }).map((f) => f.line);
  assert.ok(lines.some((l) => l.includes("Shock index (heart rate divided by systolic BP) above 1")));
  assert.ok(lines.some((l) => /Unstable/.test(l) && l.includes("CT angiography")));
  const joined = lines.join(" ");
  assert.ok(!joined.includes("Transfuse red cells at Hb below 7"), "stable-patient threshold must not be presented as the fit line");
  assert.ok(joined.length <= 1500);
});

test("S-case pregnant infected eczema: pregnancy detected; our lines offer no clarithromycin", () => {
  const q = "Pregnant woman with infected eczema, clarithromycin or alternative?";
  const mods = fit.patientModifiers(q);
  assert.ok(mods.some((m) => m.kind === "pregnancy"));
  const lines = fit.patientFitLines(mods, [Object.assign({ n: 1 }, proto("cellulitis-skin-soft-tissue"))], { question: q }).map((f) => f.line);
  assert.ok(lines.some((l) => l.startsWith("Pregnancy: cephalexin")), lines.join(" | "));
  assert.ok(lines.every((l) => !/clarithromycin/i.test(l)), "no source line endorses the unsuitable alternative");
  const tail = fit.buildPatientFitTail(mods, lines.map((line) => ({ line, n: 1 })));
  assert.ok(tail.includes("Never offer an alternative drug that is unsuitable for this patient"));
});

/* ---------- point 5 (unit): a dead judge reply is a failed check ---------- */
test("S5 unit: judgeRowsOf refuses null, empty and garbage replies; readJudge verdicts stay awaited by callers", () => {
  assert.equal(judge.judgeRowsOf("not json {{{"), null);
  assert.deepEqual(judge.judgeRowsOf(JSON.stringify({ r: [] })), [], "well-formed empty reply is a completed check, not a failure");
  assert.equal(judge.judgeRowsOf(""), null);
  assert.deepEqual(judge.judgeRowsOf(JSON.stringify({ r: [{ i: 1, s: 1, q: "x", v: "supported" }] })), [{ i: 1, s: 1, q: "x", v: "supported" }]);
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
  const calls = { pick: [], judge: [], explain: [], pickCount: 0, judgeCount: 0 };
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
        if (opts.judgeRaw != null) return openAiReply(opts.judgeRaw);
        if (opts.judgeGarbageFirst && calls.judgeCount === 1) return openAiReply("{\"r\":[{\"i\":1,\"s\":1,\"q\":\"cut off mid-qu");
        const rows = opts.judge ? opts.judge(parsed) : parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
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
async function callApi(path, body, fetchImpl, envExtra) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-jobs" },
        body: JSON.stringify(body)
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally { globalThis.fetch = real; }
}

const COPD_Q = "COPD patient with influenza, SpO2 91% on air, oxygen target?";

test("S2 numbering: explain numbers the extra COPD protocol [2]; /cite rebuilds it there", async () => {
  const ex = makeFetch({ pickP: [numOf("influenza")] });
  const r1 = await callApi("explain", { package: { question: COPD_Q, grounding: [] }, cite2: 1 }, ex.fetchImpl);
  assert.equal(r1.status, 200);
  const prompt = ex.calls.explain.join("\n");
  const srcBlock = prompt.split("=== SOURCES (numbered")[1] || "";
  assert.ok(srcBlock.includes("[1] Seasonal influenza"), srcBlock.slice(0, 300));
  assert.ok(srcBlock.includes("[2] COPD exacerbation (adult)"), srcBlock.slice(0, 600));
  assert.ok(srcBlock.indexOf("[2] COPD exacerbation") < srcBlock.indexOf("88 to 92%"));
  assert.ok(prompt.includes("THIS PATIENT: COPD/CO2 retention."));
  assert.ok(prompt.includes("override the general rule: [2] Controlled oxygen to a target SpO2 of 88 to 92%") || /THIS PATIENT:[\s\S]{0,400}88 to 92% \[2\]|THIS PATIENT:[\s\S]{0,400}\[2\]/.test(prompt), prompt.slice(prompt.indexOf("THIS PATIENT"), prompt.indexOf("THIS PATIENT") + 500));

  const ci = makeFetch({
    judge(parsed) {
      return parsed.sentences.map((s) => {
        const src = parsed.sources.find((x) => x.text.includes("88 to 92%"));
        return src ? { i: s.i, s: src.n, q: "target SpO2 of 88 to 92%", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
      });
    }
  });
  const r2 = await callApi("cite", {
    answer: "Oxygen target SpO2 88 to 92% in COPD [2].",
    question: COPD_Q, topic: "influenza", package: { question: COPD_Q, grounding: [] },
    cite2: 1, pickedProtocols: ["influenza"]
  }, ci.fetchImpl);
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 300));
  assert.ok(ci.calls.judge.map((c) => c.userText).join("\n").includes("88 to 92%"), "extra protocol source reaches the checker");
  assert.equal(r2.data.sentences[0].supported, true);
  assert.equal(r2.data.proofSources[0] && r2.data.proofSources[0].title, "COPD exacerbation (adult)", "cite resolves [2] to the same extra protocol explain numbered");
});

test("S3: no modifier -> prompt ends with the dose tail byte for byte; flag off -> inert", async () => {
  const q = "What is the dose of apixaban in atrial fibrillation?";
  const a = makeFetch({ pickP: [] });
  const r1 = await callApi("explain", { package: { question: q, grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200);
  const prompt = a.calls.explain.join("\n");
  assert.ok(!prompt.includes("THIS PATIENT"), "no modifier, no tail");
  assert.ok(prompt.endsWith(buildCite2DoseTail(q, { unlimited: false }).trim()), "dose tail is the prompt end, unchanged");

  const b = makeFetch({ pickP: [numOf("candidaemia")] });
  const r2 = await callApi("explain", { package: { question: "Pregnant woman with candidaemia, treatment?", grounding: [] } }, b.fetchImpl);
  assert.equal(r2.status, 200);
  assert.equal(b.calls.pickCount, 0, "flag off: no pick");
  assert.ok(!b.calls.explain.join("\n").includes("THIS PATIENT"), "flag off: no patient-fit tail");

  const c = makeFetch({ pickP: [numOf("candidaemia")] });
  const r3 = await callApi("explain", { package: { question: "Pregnant woman with candidaemia, treatment?", grounding: [] }, cite2: 1 }, c.fetchImpl, { MAIK_CITE2: "0" });
  assert.equal(r3.status, 200);
  assert.ok(!c.calls.explain.join("\n").includes("THIS PATIENT"), "env flag off: no tail");
});

test("S5: a garbage first judge reply is retried once, then succeeds; always-garbage is check-failed, not uncited", async () => {
  const answer = "Give polyvalent ASV 10 vials IV for systemic envenoming.";
  const judge = (parsed) => parsed.sentences.map((s) => {
    const src = parsed.sources.find((x) => x.text.includes("10 vials"));
    return src ? { i: s.i, s: src.n, q: "10 vials", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
  });
  const a = makeFetch({ judgeGarbageFirst: true, judge });
  const r1 = await callApi("cite", {
    answer, question: "snakebite ASV dose", topic: "snakebite",
    package: { question: "snakebite ASV dose", grounding: [] },
    cite2: 1, pickedProtocols: ["snakebite-envenomation"]
  }, a.fetchImpl);
  assert.equal(r1.data.ok, true, "retry recovers");
  assert.ok(a.calls.judgeCount >= 2, "first-stage judge retried once, calls=" + a.calls.judgeCount);
  assert.equal(r1.data.sentences[0].supported, true);

  const b = makeFetch({ judgeRaw: "{\"r\":[{\"i\":1,\"s\":1,\"q\":\"cut off" });
  const r2 = await callApi("cite", {
    answer, question: "snakebite ASV dose", topic: "snakebite",
    package: { question: "snakebite ASV dose", grounding: [] },
    cite2: 1, pickedProtocols: ["snakebite-envenomation"]
  }, b.fetchImpl);
  assert.equal(r2.data.ok, false, "still-failing check returns the failed state");
  assert.equal(r2.data.sentences, undefined, "never reported as uncited statements");
  assert.ok(b.calls.judgeCount >= 2, "retried once before failing, calls=" + b.calls.judgeCount);
});

test("durations, lactate, Child-Pugh and hay fever are not patient facts", async () => {
  const { patientModifiers: pm } = await import("../functions/_maik_patient_fit.js");
  const kinds = (q) => pm(q, {}).map((m) => m.kind);
  assert.deepEqual(kinds("45-year-old man, diabetes for 5 years, HbA1c 9"), []);
  assert.deepEqual(kinds("Diabetes for 5 years, which drug next?"), []);
  assert.deepEqual(kinds("Sepsis, lactate 4, MAP 70"), []);
  assert.deepEqual(kinds("Child-Pugh B cirrhosis, paracetamol dose?"), ["liver"]);
  assert.deepEqual(kinds("Allergic rhinitis, which spray?"), []);
  assert.deepEqual(kinds("GI bleed, shock index 0.6"), []);
  assert.ok(kinds("5 yr old boy with fever").includes("child"));
  assert.ok(kinds("6 year girl, 20 kg, seizure").includes("child"));
  assert.ok(kinds("8-year-old girl, PEA arrest").includes("child"));
  assert.ok(kinds("if cirrhotic how often ultrasound").includes("liver"));
  assert.ok(kinds("diltiazem overdose HR 42 BP 78/45").includes("shock"));
  assert.ok(kinds("58f crea 3.9 haemoptysis").includes("renal"));
  assert.deepEqual(kinds("creatinine 88, BP 128/76"), []);
  assert.ok(kinds("80F with UTI").includes("older_adult"));
  assert.ok(kinds("lactating mother with mastitis").includes("breastfeeding"));
  assert.ok(kinds("LGIB, BP 95/60, HR 115").includes("shock"));
  assert.ok(kinds("penicillin allergy, cellulitis").includes("allergy"));
});
