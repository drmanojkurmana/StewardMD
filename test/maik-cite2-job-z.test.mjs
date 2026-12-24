/* test/maik-cite2-job-z.test.mjs — Job Z (flag smd_maik_cite2): age shorthand
 * ("19m" is a 19-year-old man, not a 19-month-old) and the picked protocol's
 * own kidney dose limit reaching the writer and the /cite gate. Real protocol
 * files, stubbed fetch, no paid calls. Flag off stays inert. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const safety = await import(new URL("../functions/_maik_safety_read.js", import.meta.url));
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));

const proto = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const INDEX_RAW = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const LIST = Array.isArray(INDEX_RAW) ? INDEX_RAW : (INDEX_RAW.protocols || INDEX_RAW.items);
const numOf = (id) => LIST.findIndex((p) => p.id === id) + 1;
const kinds = (q, pc) => fit.patientModifiers(q, pc || {}).map((m) => m.kind);

/* ---------- point 1: shorthand years ---------- */
test("Z1: <n>m/<n>f at the start is years + sex, never a toddler", () => {
  const cases = [
    ["19m day 2 chemo for Burkitt lymphoma, Cr 2.4", "19-year-old male"],
    ["58m, fever with cough", "58-year-old male"],
    ["34f, UTI treatment?", "34-year-old female"],
    ["23m testis pain", "23-year-old male"]
  ];
  for (const [q, line] of cases) {
    const r = fit.patientAgeReading(q);
    assert.equal(r.shorthand, true, q);
    assert.equal(r.text, line, q);
    assert.equal(r.months, null, q);
    assert.ok(!kinds(q).includes("child"), q + " must not be a child");
    assert.equal(fit.patientIsAdult(q, {}), true, q);
    const tail = fit.buildPatientFitTail(fit.patientModifiers(q), []);
    assert.ok(tail.includes("Patient: " + line), q + " tail: " + tail.slice(0, 120));
    assert.ok(!/19-month|58-month|34-month|23-month/.test(tail), q);
  }
  assert.ok(kinds("19m day 2 chemo for Burkitt lymphoma, Cr 2.4").includes("renal"), "Cr 2.4 shorthand is raised creatinine");
  const built = safety.buildSafetyRead({ question: "19m day 2 chemo for Burkitt lymphoma, Cr 2.4", modifiers: fit.patientModifiers("19m day 2 chemo for Burkitt lymphoma, Cr 2.4"), fitLines: [], units: [{ text: "Give dose X." }] });
  assert.ok(built.user.includes("19-year-old male") && !built.user.includes("19-month"), "safety read-through carries the same reading");
  assert.equal(fit.patientAgeReading("58m crea 3.9 haemoptysis").text, "58-year-old male");
});

/* ---------- point 1: shorthand months when a small child is shown ---------- */
test("Z1: <n>m is months only with a small-child clue", () => {
  const cases = [
    ["11m baby loose stools", "11-month-old child"],
    ["18m child 10 kg", "18-month-old child"],
    ["19m, 9 kg", "19-month-old child"],
    ["19mo boy", "19-month-old child"],
    ["2m old infant", "2-month-old child"]
  ];
  for (const [q, line] of cases) {
    const r = fit.patientAgeReading(q);
    assert.equal(r.shorthand, true, q);
    assert.equal(r.text, line, q);
    assert.equal(r.years, null, q);
    assert.ok(kinds(q).includes("child"), q);
    assert.equal(fit.patientIsAdult(q, {}), false, q);
    const mods = fit.patientModifiers(q);
    const child = mods.find((m) => m.kind === "child");
    assert.ok(/months old/.test(child.detail), q + " detail: " + child.detail);
    const tail = fit.buildPatientFitTail(mods, []);
    assert.ok(tail.includes("Patient: " + line), q);
    assert.ok(!/\b11 years old\b|\b18 years old\b|\b19 years old\b|\b2 years old\b/.test(JSON.stringify(mods) + tail), q + " must never read as years");
  }
});

test("Z1: a breastfeeding mother and her baby never make the patient a child; 7yo unchanged", () => {
  const q = "28f breastfeeding her 4m baby, mastitis treatment?";
  const r = fit.patientAgeReading(q);
  assert.equal(r.text, "28-year-old female");
  assert.ok(kinds(q).includes("breastfeeding"), "the mother is breastfeeding");
  assert.ok(!kinds(q).includes("child"), "her baby is not the patient");
  assert.equal(fit.patientIsAdult(q, {}), true);
  const tail = fit.buildPatientFitTail(fit.patientModifiers(q), []);
  assert.ok(tail.includes("Patient: 28-year-old female"), tail.slice(0, 120));

  const r7 = fit.patientAgeReading("7yo 22 kg, fever?");
  assert.equal(r7.shorthand, false, "yo is not the m/f shorthand");
  assert.ok(kinds("7yo 22 kg, fever?").includes("child"));
  assert.equal(fit.patientIsAdult("7yo 22 kg, fever?", {}), false);
  assert.ok(!fit.buildPatientFitTail(fit.patientModifiers("7yo 22 kg, fever?"), []).includes("Patient: 7-"), "no Patient line without shorthand");
});

test("Z1: kidney words fire renal (oliguria, AKI, anuria, Cr shorthand)", () => {
  assert.ok(kinds("tumour lysis, oliguria, allopurinol dose?").includes("renal"));
  assert.ok(kinds("sepsis with AKI, antibiotic dose?").includes("renal"));
  assert.ok(kinds("anuria after surgery, drug dose?").includes("renal"));
  assert.ok(kinds("Cr 2.4, contrast dose?").includes("renal"));
  assert.ok(!kinds("Cr 0.9, contrast dose?").includes("renal"), "normal creatinine alone is not impairment");
});

/* ---------- point 2: the protocol's own kidney limit ---------- */
const TLS_Q = "Tumour lysis syndrome, established TLS, oliguria, Cr 2.4, rasburicase contraindicated, allopurinol dose?";
const TLS_Q_NORMAL = "Tumour lysis syndrome, Cr 0.9, allopurinol dose?";
const LIMIT_TEXT = "Allopurinol: 100 to 200 mg once daily if CrCl below 20 mL/min";
function tlsSource() {
  const p = proto("tumour-lysis-syndrome");
  return {
    title: p.title, kind: "protocol", protocolId: "tumour-lysis-syndrome", population: p.population || "",
    text: p.summary || "",
    fullParts: pick.protocolFullParts(p),
    partSections: pick.protocolPartsWithSections(p).map((x) => x.title)
  };
}

test("Z2: the allopurinol kidney limit rides beside the 800 mg/day dose line under THIS PATIENT", () => {
  const mods = fit.patientModifiers(TLS_Q);
  assert.ok(mods.some((m) => m.kind === "renal"));
  const rec = Object.assign({ n: 1 }, proto("tumour-lysis-syndrome"));
  const limits = fit.protocolDrugLimits(mods, [rec], { question: TLS_Q });
  assert.ok(limits.some((l) => l.text === LIMIT_TEXT), JSON.stringify(limits.map((l) => l.text)));
  const lines = fit.patientFitLines(mods, [rec], { question: TLS_Q });
  const joined = lines.map((l) => l.line).join(" ");
  assert.ok(joined.includes("allopurinol up to 800 mg/day"), joined.slice(0, 300));
  assert.ok(joined.includes(LIMIT_TEXT), "limit entry shown");
  const line800 = lines.map((l) => l.line).find((l) => l.includes("up to 800 mg/day"));
  assert.ok(line800 && line800.includes(LIMIT_TEXT), "limit right beside the 800 dose line: " + line800);
  assert.ok(line800.indexOf(LIMIT_TEXT) > line800.indexOf("up to 800 mg/day"), "limit follows its dose line");
  const tail = fit.buildPatientFitTail(mods, lines);
  assert.ok(/THIS PATIENT:[\s\S]*100 to 200 mg once daily if CrCl below 20 mL\/min/.test(tail), "listed under THIS PATIENT");
  // Same pairing from a picked-protocol source shape (fullParts + sections).
  const lines2 = fit.patientFitLines(mods, [Object.assign({ n: 1 }, tlsSource())], { question: TLS_Q }).map((l) => l.line).join(" ");
  assert.ok(lines2.includes(LIMIT_TEXT), "source-shape record pairs too");
});

test("Z2: normal creatinine shows no limit and warns on nothing", () => {
  const mods = fit.patientModifiers(TLS_Q_NORMAL);
  assert.ok(!mods.some((m) => m.kind === "renal"));
  const rec = Object.assign({ n: 1 }, proto("tumour-lysis-syndrome"));
  assert.deepEqual(fit.protocolDrugLimits(mods, [rec], { question: TLS_Q_NORMAL }), []);
  const joined = fit.patientFitLines(mods, [rec], { question: TLS_Q_NORMAL }).map((l) => l.line).join(" ");
  assert.ok(!joined.includes("100 to 200 mg once daily if CrCl"), "no kidney limit pair");
});

test("Z2 gate (unit): 800 mg/day warns with the entry and a CrCl check; within-limit, reduced, known-CrCl and normal cases do not", () => {
  const src = tlsSource();
  const mkV = () => [{ status: "cited", source: 1, quote: "allopurinol up to 800 mg/day", sources: [{ source: 1, quote: "allopurinol up to 800 mg/day", status: "cited" }] }];
  const hi = [{ text: "If rasburicase is contraindicated, give allopurinol up to 800 mg/day in 2 to 3 divided doses." }];
  const out = fit.applyProtocolDrugLimitGate(hi, mkV(), [src], { question: TLS_Q, patientCase: {} });
  assert.equal(out[0].warn, true, "higher dose warns");
  assert.ok(out[0].warnReason.includes(LIMIT_TEXT), out[0].warnReason);
  assert.ok(out[0].warnReason.includes("check creatinine clearance"), "CrCl unknown: " + out[0].warnReason);

  const within = fit.applyProtocolDrugLimitGate([{ text: "Give allopurinol 100 mg once daily." }], mkV(), [src], { question: TLS_Q, patientCase: {} });
  assert.notEqual(within[0].warn, true, "within-limit dose is plain");

  const reduced = fit.applyProtocolDrugLimitGate([{ text: "Give allopurinol up to 800 mg/day, reduced for renal impairment." }], mkV(), [src], { question: TLS_Q, patientCase: {} });
  assert.notEqual(reduced[0].warn, true, "a stated reduction is not warned");

  const normal = fit.applyProtocolDrugLimitGate(hi, mkV(), [src], { question: TLS_Q_NORMAL, patientCase: {} });
  assert.notEqual(normal[0].warn, true, "normal creatinine: no warning");

  const knownLow = fit.applyProtocolDrugLimitGate(hi, mkV(), [src], { question: "Tumour lysis, oliguria, CrCl 12 mL/min, allopurinol dose?", patientCase: {} });
  assert.equal(knownLow[0].warn, true, "known CrCl below the limit still warns");
  assert.ok(knownLow[0].warnReason.includes(LIMIT_TEXT));
  assert.ok(!knownLow[0].warnReason.includes("check creatinine clearance"), "CrCl known: the entry applies as written");

  const knownOk = fit.applyProtocolDrugLimitGate(hi, mkV(), [src], { question: "Tumour lysis, oliguria, CrCl 45 mL/min, allopurinol dose?", patientCase: {} });
  assert.notEqual(knownOk[0].warn, true, "known CrCl above the limit condition: limit does not fit");
});

/* ---------- integration harness (stubbed, from Job S) ---------- */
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
  const calls = { pickCount: 0, explain: [] };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes("api.runware.ai")) {
      const body = JSON.parse(init.body);
      const sys = body.messages && body.messages[0] && body.messages[0].role === "system" ? String(body.messages[0].content || "") : "";
      const userText = body.messages.map((m) => typeof m.content === "string" ? m.content : JSON.stringify(m.content)).join("\n");
      if (sys.includes("You match a doctor's question")) {
        calls.pickCount++;
        return openAiReply(JSON.stringify({ p: opts.pickP || [] }));
      }
      if (userText.includes("<<<BEGIN UNTRUSTED>>>")) {
        const parsed = parseJudgePrompt(userText);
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
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-jobz" },
        body: JSON.stringify(body)
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally { globalThis.fetch = real; }
}

test("Z integration /explain: Patient line for 19m chemo, kidney limit beside the dose for TLS; flag off inert", async () => {
  const a = makeFetch({ pickP: [] });
  const r1 = await callApi("explain", { package: { question: "19m day 2 chemo for Burkitt lymphoma, Cr 2.4", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r1.status, 200);
  const p1 = a.calls.explain.join("\n");
  assert.ok(p1.includes("Patient: 19-year-old male"), "writer gets the years reading");
  assert.ok(!p1.includes("19-month-old"), "writer never gets the toddler reading");

  const b = makeFetch({ pickP: [numOf("tumour-lysis-syndrome")] });
  const r2 = await callApi("explain", { package: { question: TLS_Q, grounding: [] }, cite2: 1 }, b.fetchImpl);
  assert.equal(r2.status, 200);
  const p2 = b.calls.explain.join("\n");
  assert.ok(p2.includes(LIMIT_TEXT), "the limit entry reaches the writer");
  const tailStart = p2.lastIndexOf("THIS PATIENT:");
  assert.ok(tailStart >= 0, "THIS PATIENT tail present");
  const tailP = p2.slice(tailStart);
  assert.ok(tailP.includes(LIMIT_TEXT), "limit listed under THIS PATIENT in the prompt");
  const at800 = tailP.indexOf("up to 800 mg/day");
  assert.ok(at800 >= 0 && tailP.indexOf(LIMIT_TEXT, at800) > at800 && tailP.indexOf(LIMIT_TEXT, at800) - at800 < 400, "limit beside the 800 line in the tail");

  const c = makeFetch({ pickP: [numOf("tumour-lysis-syndrome")] });
  const r3 = await callApi("explain", { package: { question: TLS_Q, grounding: [] } }, c.fetchImpl);
  assert.equal(r3.status, 200);
  assert.equal(c.calls.pickCount, 0, "flag off: no pick");
  const p3 = c.calls.explain.join("\n");
  assert.ok(!p3.includes("THIS PATIENT") && !p3.includes("Patient: 19-") && !p3.includes(LIMIT_TEXT), "flag off: no patient-fit tail (byte-identical path)");

  const d = makeFetch({ pickP: [numOf("tumour-lysis-syndrome")] });
  const r4 = await callApi("explain", { package: { question: TLS_Q, grounding: [] }, cite2: 1 }, d.fetchImpl, { MAIK_CITE2: "0" });
  assert.equal(r4.status, 200);
  assert.ok(!d.calls.explain.join("\n").includes("THIS PATIENT"), "env flag off: no tail");
});

test("Z integration /cite: 800 mg/day warns for the oliguric patient, not for normal creatinine", async () => {
  const answer = "If rasburicase is contraindicated, give allopurinol up to 800 mg/day in 2 to 3 divided doses [1].";
  const judge = (parsed) => parsed.sentences.map((s) => {
    const src = parsed.sources.find((x) => x.text.includes("up to 800 mg/day"));
    return src ? { i: s.i, s: src.n, q: "allopurinol up to 800 mg/day", v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
  });
  const a = makeFetch({ judge });
  const r1 = await callApi("cite", {
    answer, question: TLS_Q, topic: "tumour lysis syndrome",
    package: { question: TLS_Q, grounding: [] },
    cite2: 1, pickedProtocols: ["tumour-lysis-syndrome"]
  }, a.fetchImpl);
  assert.equal(r1.data.ok, true, JSON.stringify(r1.data).slice(0, 300));
  assert.equal(r1.data.sentences[0].warn, true, "800 mg/day warns for Cr 2.4 + oliguria");
  assert.ok(String(r1.data.sentences[0].warnReason || "").includes("100 to 200 mg once daily if CrCl below 20 mL/min"), r1.data.sentences[0].warnReason);
  assert.ok(String(r1.data.sentences[0].warnReason || "").includes("check creatinine clearance"), r1.data.sentences[0].warnReason);

  const b = makeFetch({ judge });
  const r2 = await callApi("cite", {
    answer, question: TLS_Q_NORMAL, topic: "tumour lysis syndrome",
    package: { question: TLS_Q_NORMAL, grounding: [] },
    cite2: 1, pickedProtocols: ["tumour-lysis-syndrome"]
  }, b.fetchImpl);
  assert.equal(r2.data.ok, true, JSON.stringify(r2.data).slice(0, 300));
  assert.notEqual(r2.data.sentences[0].warn, true, "normal creatinine: no kidney warning");

  const c = makeFetch({ judge });
  const r3 = await callApi("cite", {
    answer, question: TLS_Q, topic: "tumour lysis syndrome",
    package: { question: TLS_Q, grounding: [] },
    pickedProtocols: ["tumour-lysis-syndrome"]
  }, c.fetchImpl);
  assert.equal(r3.data.ok, true, JSON.stringify(r3.data).slice(0, 300));
  assert.ok(!(r3.data.sentences[0].warnReason || "").includes("check creatinine clearance"), "flag off: no Job Z gate reason");
});

test("an affected relative or a pending G6PD test is kept as not known, never as the diagnosis", async () => {
  const F = await import("../functions/_maik_patient_fit.js");
  const g = (q) => F.patientModifiers(q, {}).find((m) => m.kind === "g6pd");
  const unknown = g("19m day 2 chemo for Burkitt lymphoma. brother known G6PD def, patient screen pending. rasburicase stat?");
  assert.match(unknown.detail, /not known/);
  assert.match(F.buildPatientFitTail([unknown], []), /Never open with a plain yes/);
  assert.match(g("28f vivax, G6PD report awaited, start primaquine?").detail, /not known/);
  const known = g("24m vivax, known G6PD deficiency, primaquine?");
  assert.equal(known.detail || "", "");
  assert.doesNotMatch(F.buildPatientFitTail([known], []), /Never open with a plain yes/);
  assert.equal(g("58m chest pain"), undefined);
});

test("the specific-beats-general rule rides with cite2 only", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../functions/api/ai/[[path]].js", import.meta.url), "utf8");
  const uses = src.split("CITE2_SPECIFIC_RULE").length - 1;
  assert.equal(uses, 2, "declared once, used once, beside the other cite2 dose rules");
  assert.match(src, /CITE2_NOT_COVERED_RULE \+ " " \+ CITE2_SPECIFIC_RULE/);
});

test("a duration in months or a weight change never turns an adult into a small child", () => {
  // 2026-12-25: "24m ... call in 1 month?" was read as a 24-month-old and got a child's dose.
  const adults = ["30m cough for 3 months, wt loss", "28m on tenofovir 6 months, creat 1.8", "24m ear discharge x 2 yrs, call in 1 month?",
    "19m seizure free 24 months, stop valproate?", "35m HRZE completed 2 months, sputum +ve", "20m low back pain 3 months",
    "30m lost 8 kg in 3 months", "32m weight loss 10 kg, night sweats", "27m wt loss of 6.5 kg", "26m 12 kg weight loss"];
  for (const q of adults) assert.equal(fit.patientAgeReading(q, {}).text, parseInt(q, 10) + "-year-old male", q);
  for (const q of ["6m, 6 months, fever", "9m loose stools, weight 8 kg", "18m baby cough for 2 months", "11m 8.2 kg watery stools", "10m 7 kg, lost 1 kg in 3 days"]) {
    assert.equal(fit.patientAgeReading(q, {}).text, parseInt(q, 10) + "-month-old child", q);
  }
});

test("kidney impairment tells the writer: no NSAID, and no general dose for this kidney function", () => {
  const tail = (q) => fit.buildPatientFitTail(fit.patientModifiers(q, {}), []);
  for (const q of ["82-year-old, dehydrated, parotid swelling, eGFR 36", "77 year old man on apixaban, creatinine 3.9 mg/dL", "62f esrd on hd, thigh ulcers"]) assert.match(tail(q), /KIDNEY IMPAIRMENT: do not offer an NSAID/, q);
  for (const q of ["30f 10 weeks pregnant, headache", "64m tremor, asthma, eGFR 92"]) assert.doesNotMatch(tail(q), /KIDNEY IMPAIRMENT/, q);
});

test("a rising creatinine is read at its latest value", () => {
  const renal = (q) => fit.patientModifiers(q, {}).some((m) => m.kind === "renal");
  for (const q of ["serum creatinine rose from 1.3 to 3.9 mg/dL", "creatinine 1 to 3.2 in two days", "cr went from 90 to 240", "creat 1.1 -> 2.8"]) assert.ok(renal(q), q);
  for (const q of ["creatinine fell from 3.1 to 1.0", "creatinine 0.8 to 1.1", "creatinine clearance 80 to 95", "creatinine 0.9, start 2 to 4 tablets"]) assert.ok(!renal(q), q);
});
