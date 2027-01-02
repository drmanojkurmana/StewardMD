/* test/maik-cite2-job-v.test.mjs — Job V (cite2 only): the picked protocol's
 * dose beats the general drug dose. Real protocol/monograph files on disk;
 * model and PubMed calls stubbed. No paid calls. Flag off stays identical. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const api = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { onRequest, buildCite2DoseTail, buildCite2SourcesBlock, CITE2_PROTOCOL_DOSE_RULE } = api;
const pd = await import(new URL("../functions/_maik_protocol_dose.js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const judge = await import(new URL("../functions/_maik_judge.js", import.meta.url));

const proto = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const INDEX_RAW = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const LIST = Array.isArray(INDEX_RAW) ? INDEX_RAW : (INDEX_RAW.protocols || INDEX_RAW.items);
const numOf = (id) => LIST.findIndex((p) => p.id === id) + 1;

/* ---------- point 1 (unit): the shared helper on real files ---------- */
test("V1 helper: RSI doses suxamethonium under both names, not ceftriaxone", () => {
  const rsi = proto("rapid-sequence-intubation");
  assert.equal(pd.protocolGivesDoseForDrug([rsi], "suxamethonium").gives, true);
  assert.equal(pd.protocolGivesDoseForDrug([rsi], "succinylcholine").gives, true, "synonym canon");
  assert.equal(pd.protocolGivesDoseForDrug([rsi], "Succinyl Choline Chloride").gives, true, "monograph name the lexicon misses");
  assert.equal(pd.protocolGivesDoseForDrug([rsi], "ceftriaxone").gives, false);
  const doses = pd.protocolGivesDoseForDrug([rsi], "suxamethonium").matches.flatMap((m) => m.doses);
  assert.ok(doses.some((d) => d.lo === 1.5 && d.hi === 1.5 && d.basis === "perkg-dose"));
  assert.ok(doses.some((d) => d.lo === 1 && d.hi === 1.5), "the 1 to 1.5 range row");
  assert.ok(!doses.some((d) => d.lo === 1.2), "rocuronium 1.2 in the same clause is not suxamethonium's");
});

test("V1 helper: brain abscess doses ceftriaxone with its own duration; combination rows match by component and brand", () => {
  const ba = proto("brain-abscess");
  const g = pd.protocolGivesDoseForDrug([ba], "ceftriaxone");
  assert.equal(g.gives, true);
  assert.ok(g.matches.some((m) => m.durations.some((d) => d.lo === 42 && d.hi === 56)), "6 to 8 weeks");
  assert.ok(g.matches.some((m) => m.doses.some((d) => d.lo === 2000 && d.freq === 2)), "adult 2 g q12h row");
  assert.ok(g.matches.some((m) => m.doses.some((d) => d.peds === true)), "child row flagged paediatric");
  const combo = { title: "Synthetic", sections: [{ title: "Treatment", items: ["Give co-amoxiclav 625 mg three times daily for 5 days."] }], drugs: [] };
  assert.equal(pd.protocolGivesDoseForDrug([combo], "amoxicillin-clavulanate").gives, true);
  assert.equal(pd.protocolGivesDoseForDrug([combo], "Augmentin").gives, true, "brand resolves to the combination canon");
  assert.equal(pd.protocolGivesDoseForDrug([combo], "amoxicillin").gives, true, "component of a combination row");
  const metre = { title: "Synthetic", sections: [{ title: "Treatment", items: ["Ceftriaxone 2 g IV q12h + Metronidazole 500 mg IV q8h."] }], drugs: [] };
  const md = pd.protocolGivesDoseForDrug([metre], "metronidazole").matches.flatMap((m) => m.doses);
  assert.ok(md.some((d) => d.lo === 500) && !md.some((d) => d.lo === 2000), "each component keeps its own dose");
});

test("V1 helper: amphotericin (plain, B, lipid, liposomal) is dosed in candidaemia", () => {
  const cand = proto("candidaemia");
  for (const n of ["amphotericin", "amphotericin b", "lipid amphotericin B", "liposomal amphotericin B"]) {
    assert.equal(pd.protocolGivesDoseForDrug([cand], n).gives, true, n);
  }
  const doses = pd.protocolGivesDoseForDrug([cand], "amphotericin").matches.flatMap((m) => m.doses);
  assert.ok(doses.some((d) => d.lo === 3 && d.hi === 5 && d.basis === "perkg-dose"));
});

test("V2 unit: monograph facts and KB text lose only the protocol-dosed drug's general dosing", () => {
  const facts = [
    { f: "dosage", t: "Adult IV 0.6 mg/kg (range 0.3-1.1 mg/kg)" },
    { f: "contra.absolute", t: "Known hypersensitivity to succinylcholine" },
    { f: "renal", t: "Avoid in renal failure with hyperkalaemia; halve the dose if CrCl is low" },
    { f: "preg", t: "Poorly lipid-soluble; use when neuromuscular blockade is needed" },
    { f: "monitoring", t: "ECG and serum potassium" },
    { f: "missed", t: "Give the missed dose as soon as remembered" }
  ];
  const kept = pd.filterMonoFactsForProtocolDose(facts, true).map((f) => f.f);
  assert.deepEqual(kept, ["contra.absolute", "renal", "preg", "monitoring"]);
  assert.deepEqual(pd.filterMonoFactsForProtocolDose(facts, false), facts, "protocol does not dose it: untouched");
  const text = "Suxamethonium 0.6 mg/kg IV is the usual intubation dose. Suction before intubation. Midazolam 2 mg IV may be given for sedation. Avoid suxamethonium in hyperkalaemia.";
  const out = pd.stripDosingFromText(text, ["suxamethonium"]);
  assert.ok(!out.includes("0.6 mg/kg"), out);
  assert.ok(out.includes("Midazolam 2 mg"), "a drug the protocol does not dose keeps its dose: " + out);
  assert.ok(out.includes("hyperkalaemia"), "non-dosing facts stay");
});

/* ---------- point 3 (unit): the /cite gate kinds ---------- */
function gateSrc(id) {
  const p = proto(id);
  return { title: p.title, kind: "protocol", protocolId: id, population: p.population || "", fullParts: pd.protocolDoseEntries(p).map((e) => e.line), text: pd.protocolDoseEntries(p).map((e) => e.line).join(" ") };
}
const MONO_SRC = { title: "Drug monograph (StewardMD Drugs Database)", kind: "monograph", text: "general facts" };
function gateRun(unitsText, srcs, verdictStatus) {
  const units = unitsText.map((t) => ({ text: t }));
  const verdicts = units.map(() => ({ status: verdictStatus || "cited", source: srcs.length, quote: "q", sources: [{ source: srcs.length, quote: "q" }] }));
  return pd.applyProtocolDoseGate(units, verdicts, srcs, { pickedProtocolIds: srcs.filter((s) => s.protocolId).map((s) => s.protocolId) });
}

test("V3 gate a: monograph-only 0.6 mg/kg suxamethonium conflicts on the RSI protocol line; 1.5 and in-range 1.2 cite the protocol", () => {
  const srcs = [gateSrc("rapid-sequence-intubation"), MONO_SRC];
  const bad = gateRun(["Give suxamethonium 0.6 mg/kg IV."], srcs)[0];
  assert.equal(bad.status, "conflict");
  assert.equal(bad.source, 1);
  assert.ok(bad.quote.includes("1.5 mg/kg"), bad.quote);
  const good = gateRun(["Give suxamethonium 1.5 mg/kg IV."], srcs)[0];
  assert.equal(good.status, "cited");
  assert.equal(good.source, 1, "same dose in both: cite the protocol");
  const inRange = gateRun(["Give suxamethonium 1.2 mg/kg IV."], srcs)[0];
  assert.equal(inRange.status, "cited");
  assert.equal(inRange.source, 1, "a range containing the statement dose is not different");
  const viaProtocol = pd.applyProtocolDoseGate([{ text: "Give suxamethonium 0.6 mg/kg IV." }],
    [{ status: "cited", source: 1, quote: "suxamethonium 1.5 mg/kg", sources: [{ source: 1, quote: "suxamethonium 1.5 mg/kg" }] }], srcs, { pickedProtocolIds: ["rapid-sequence-intubation"] })[0];
  assert.equal(viaProtocol.status, "cited", "supported by the protocol itself: untouched");
  assert.equal(viaProtocol.source, 1);
});

test("V3 gate b: monograph ceftriaxone 1-2 g daily for 4-14 days conflicts on brain abscess; protocol regimen cites the protocol", () => {
  const srcs = [gateSrc("brain-abscess"), MONO_SRC];
  const bad = gateRun(["Give ceftriaxone 1-2 g once daily for 4-14 days."], srcs)[0];
  assert.equal(bad.status, "conflict");
  assert.equal(bad.source, 1);
  assert.ok(/6 to 8 weeks|2 g IV q12h/.test(bad.quote), bad.quote);
  const good = gateRun(["Give ceftriaxone 2 g IV q12h for 6 to 8 weeks."], srcs)[0];
  assert.equal(good.status, "cited");
  assert.equal(good.source, 1);
  const durOnly = gateRun(["Give ceftriaxone 2 g IV q12h for 4-14 days."], srcs)[0];
  assert.equal(durOnly.status, "conflict", "same dose but a different duration still conflicts");
});

test("V3 gate kinds: loading vs maintenance, renal-only, paediatric and per-kg vs absolute are never compared across kinds", () => {
  const cand = [gateSrc("candidaemia"), MONO_SRC];
  const loadBad = gateRun(["Give caspofungin 100 mg IV loading dose."], cand)[0];
  assert.equal(loadBad.status, "conflict", "loading vs loading: 100 vs protocol 70");
  const wrongKindSameFigure = gateRun(["Give caspofungin 70 mg IV maintenance daily."], cand)[0];
  assert.equal(wrongKindSameFigure.status, "conflict", "maintenance 70 vs protocol maintenance 50");
  const crossKind = gateRun(["Give caspofungin 50 mg IV loading dose."], cand)[0];
  assert.equal(crossKind.status, "conflict", "50 as loading vs protocol loading 70: same kind, compared");
  const maintOnly = { title: "Maint protocol", kind: "protocol", protocolId: "maint-x", population: "Adults", fullParts: ["Give caspofungin 50 mg IV maintenance daily."], text: "Give caspofungin 50 mg IV maintenance daily." };
  const crossKind2 = gateRun(["Give caspofungin 50 mg IV loading dose."], [maintOnly, MONO_SRC])[0];
  assert.equal(crossKind2.status, "cited");
  assert.equal(crossKind2.source, 2, "loading statement vs a maintenance-only protocol: different kinds, verdict left alone");

  const renalOnly = { title: "Renal protocol", kind: "protocol", protocolId: "renal-x", population: "Adults", fullParts: ["In renal impairment with CrCl under 30, give vancomycin 10 mg once daily."], text: "In renal impairment with CrCl under 30, give vancomycin 10 mg once daily." };
  const renalRun = gateRun(["Give vancomycin 20 mg once daily."], [renalOnly, MONO_SRC])[0];
  assert.equal(renalRun.status, "cited");
  assert.equal(renalRun.source, 2, "renal-adjusted protocol dose vs a plain statement dose: incomparable");

  const ba = [gateSrc("brain-abscess"), MONO_SRC];
  const pedsStmt = gateRun(["Give ceftriaxone 50 mg/kg IV q12h."], ba)[0];
  assert.equal(pedsStmt.source, 2, "adult statement vs the protocol child row: different kinds, left alone");
  const perKgVsAbs = gateRun(["Give suxamethonium 100 mg IV."], [gateSrc("rapid-sequence-intubation"), MONO_SRC])[0];
  assert.equal(perKgVsAbs.source, 2, "absolute adult dose vs per-kg protocol dose: left alone");
});

test("V3 gate: a drug the protocol does not dose keeps its verdict; amphotericin same-dose cites candidaemia", () => {
  const rsi = [gateSrc("rapid-sequence-intubation"), MONO_SRC];
  const mid = gateRun(["Give midazolam 2 mg IV."], rsi)[0];
  assert.equal(mid.status, "cited");
  assert.equal(mid.source, 2);
  const cand = [gateSrc("candidaemia"), MONO_SRC];
  const amph = gateRun(["Give lipid amphotericin B 3-5 mg/kg IV daily."], cand)[0];
  assert.equal(amph.status, "cited");
  assert.equal(amph.source, 1, "same amphotericin dose: cite the protocol");
  const amphBad = gateRun(["Give amphotericin B 1 mg/kg IV daily."], cand)[0];
  assert.equal(amphBad.status, "conflict", "1 mg/kg is outside the protocol 3-5 mg/kg");
});

/* ---------- points 4-5 (unit): rule text, exception block, tail ---------- */
test("V4+V5 unit: dose-tail rule text; exception lines first in the block with prefix, quotes match with or without it", () => {
  const tail = buildCite2DoseTail("suxamethonium dose in RSI?", {});
  assert.ok(tail.includes(CITE2_PROTOCOL_DOSE_RULE), "protocol dose rule next to the dose rule");
  assert.ok(tail.includes(CITE2_PROTOCOL_DOSE_RULE + " ") && tail.indexOf(CITE2_PROTOCOL_DOSE_RULE) < tail.indexOf("Give the dose for this patient's age group"), "before the age rule, inside the dose tail");
  const ALVEOLAR = "Diffuse alveolar haemorrhage (for example ANCA vasculitis or anti-GBM disease): treat the cause with urgent immunosuppression and support breathing; bronchial artery embolisation does not treat it.";
  const block = buildCite2SourcesBlock([{ title: "Massive haemoptysis", kind: "protocol", protocolId: "massive-haemoptysis", text: "Bronchial artery embolisation is first-line definitive treatment. " + ALVEOLAR, exceptionLines: [ALVEOLAR] }]);
  assert.ok(block.includes("[1] Massive haemoptysis: EXCEPTION FOR THIS CASE: " + ALVEOLAR), block.slice(0, 220));
  assert.equal(judge.quoteInSource(ALVEOLAR, block), true, "quote without the prefix still matches");
  assert.equal(judge.quoteInSource("EXCEPTION FOR THIS CASE: " + ALVEOLAR, block), true, "quote with the prefix matches");
  assert.ok(judge.extractQuotePassage(block, ALVEOLAR).includes("does not treat it"));
  const fitTail = fit.buildPatientFitTail([], [{ line: ALVEOLAR, n: 1 }]);
  assert.ok(fitTail.includes(fit.EXCEPTION_TREATMENT_RULE), "tail rule extended");
  assert.ok(fitTail.includes("must not be offered, not even conditionally; say briefly that it does not treat this condition"));
});

/* ---------- integration harness (stubbed model/PubMed, disk files) ---------- */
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
      return openAiReply(opts.answerText || "Stub answer.");
    }
    if (u.includes("generateContent")) {
      calls.explain.push(init && init.body ? String(init.body) : "");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Stub answer." }] } }] }));
    }
    if (u.includes("eutils.ncbi") || u.includes("eutils") || u.includes("europepmc.org")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      if (u.includes("efetch")) return new Response("<PubMedArticleSet></PubMedArticleSet>");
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
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-job-v" },
        body: JSON.stringify(body)
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: [path] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } finally { globalThis.fetch = real; }
}
function sourceSegment(prompt, titleRe) {
  const base = prompt.indexOf("=== SOURCES");
  const scoped = base >= 0 ? prompt.slice(base) : prompt;
  const m = new RegExp("\\[\\d+\\]\\s+[^\\n]{0,220}?(" + titleRe.source + ")").exec(scoped);
  if (!m) return "";
  const rest = scoped.slice(m.index);
  const nxt = /\n\[\d+\]\s/.exec(rest.slice(10));
  return nxt ? rest.slice(0, nxt.index + 10) : rest.slice(0, 4000);
}
function explainTitles(prompt) {
  const out = [];
  prompt.split("\n").forEach((ln) => { const m = /^\[(\d+)\]\s+([^:]+):/.exec(ln); if (m) out[Number(m[1]) - 1] = m[2]; });
  return out;
}

test("V2 integration explain a: RSI prompt drops the monograph 0.6 mg/kg, keeps contraindications; protocol 1.5 present", async () => {
  const a = makeFetch({ pickP: [numOf("rapid-sequence-intubation")] });
  const r = await callApi("explain", { package: { question: "Rapid sequence intubation: suxamethonium dose?", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.ok(prompt.includes("suxamethonium 1.5 mg/kg") || prompt.includes("Suxamethonium (succinylcholine): 1.5 mg/kg"), "protocol dose in prompt");
  const mono = sourceSegment(prompt, /(?:Suxamethonium|Succinyl Choline Chloride) monograph/i);
  assert.ok(mono.length > 50, "monograph source present");
  assert.ok(!mono.includes("0.6 mg/kg"), "general monograph dose left out: " + mono.slice(0, 300));
  assert.ok(!mono.includes("0.3-1.1") && !mono.includes("3-4 mg/kg"), "other general dosage facts left out too");
  assert.ok(/malignant hyperthermia|hyperkalaemia|hypersensitivity/i.test(mono), "contraindications kept");
  assert.ok(prompt.includes(CITE2_PROTOCOL_DOSE_RULE), "dose rule text in prompt tail");
});

test("V2 integration explain b: brain abscess prompt drops monograph ceftriaxone 1-2 g daily and 4-14 days, keeps protocol 6 to 8 weeks", async () => {
  const a = makeFetch({ pickP: [numOf("brain-abscess")] });
  const r = await callApi("explain", { package: { question: "Brain abscess: ceftriaxone dose and duration?", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.ok(prompt.includes("6 to 8 weeks"), "protocol duration present");
  const mono = sourceSegment(prompt, /Ceftriaxone monograph/i);
  assert.ok(mono.length > 50, "monograph source present: " + prompt.slice(prompt.indexOf("SOURCES"), prompt.indexOf("SOURCES") + 200));
  assert.ok(!mono.includes("1-2 g once daily"), "general monograph dose left out");
  assert.ok(!mono.includes("4-14 days"), "general monograph duration left out");
  assert.ok(/hypersensitivity/i.test(mono), "contraindications kept");
});

test("V2 integration: a drug the protocol does not dose keeps its monograph dose (midazolam beside RSI suxamethonium)", async () => {
  const a = makeFetch({ pickP: [numOf("rapid-sequence-intubation")] });
  const r = await callApi("explain", { package: { question: "Rapid sequence intubation: suxamethonium dose, and midazolam dose for sedation?", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  const mid = sourceSegment(prompt, /Midazolam monograph/i);
  assert.ok(mid.length > 50, "midazolam monograph present");
  assert.ok(/\d+(?:\.\d+)?\s*mg/.test(mid) && /(?:Dosage|procedural sedation|pre-operative|induction)/i.test(mid), "midazolam general dosing kept: " + mid.slice(0, 300));
  const sux = sourceSegment(prompt, /(?:Suxamethonium|Succinyl Choline Chloride) monograph/i);
  assert.ok(!sux.includes("0.6 mg/kg"), "suxamethonium general dose still left out");
});

test("V2 integration amphotericin: candidaemia prompt drops conventional monograph dosing, protocol 3 to 5 mg/kg present", async () => {
  const a = makeFetch({ pickP: [numOf("candidaemia")] });
  const r = await callApi("explain", { package: { question: "Candidaemia: amphotericin B dose?", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.ok(prompt.includes("3 to 5 mg/kg"), "protocol dose present");
  const mono = sourceSegment(prompt, /Amphotericin B monograph/i);
  assert.ok(mono.length > 50, "monograph present");
  assert.ok(!mono.includes("Fungizone") && !mono.includes("0.25-0.3 mg/kg/day"), "conventional general dosing left out: " + mono.slice(0, 300));
});

test("V5 integration c: ANCA + haemoptysis puts the prefixed exception line first in [1] and the extended rule in the tail", async () => {
  const a = makeFetch({ pickP: [numOf("massive-haemoptysis"), numOf("anca-vasculitis")] });
  const r = await callApi("explain", { package: { question: "ANCA vasculitis with haemoptysis, first-line control?", grounding: [] }, cite2: 1 }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.ok(prompt.includes("[1] Massive (life-threatening) haemoptysis"), "first pick is haemoptysis: " + explainTitles(prompt).join(" | "));
  const seg = sourceSegment(prompt, /Massive \(life-threatening\) haemoptysis/);
  assert.ok(seg.startsWith("[1] Massive (life-threatening) haemoptysis"), seg.slice(0, 120));
  const excAt = seg.indexOf("EXCEPTION FOR THIS CASE: Diffuse alveolar haemorrhage");
  const firstLineAt = seg.indexOf("Bronchial artery embolisation is first-line");
  assert.ok(excAt > 0 && (firstLineAt < 0 || excAt < firstLineAt), "exception line first in its own block: " + seg.slice(0, 220));
  assert.ok(prompt.includes("THIS CASE:"), "tail still carries the line");
  assert.ok(prompt.includes(fit.EXCEPTION_TREATMENT_RULE), "tail rule extended: excluded treatment not even conditional");
});

test("V3 integration cite a+b: wrong monograph doses become conflict on the protocol line; correct protocol dose cites the protocol; numbering equals explain", async () => {
  // explain first, to capture its numbering
  const ex = makeFetch({ pickP: [numOf("rapid-sequence-intubation")] });
  const rx = await callApi("explain", { package: { question: "Rapid sequence intubation: suxamethonium dose?", grounding: [] }, cite2: 1 }, ex.fetchImpl);
  assert.equal(rx.status, 200);
  const titles = explainTitles(ex.calls.explain.join("\n"));
  assert.ok(titles[0] && /rapid sequence/i.test(titles[0]), "explain [1]: " + titles[0]);

  const judgeByNeedle = (needle, quote) => (parsed) => parsed.sentences.map((s) => {
    const src = parsed.sources.find((x) => x.text.includes(needle));
    return src ? { i: s.i, s: src.n, q: quote || needle, v: "supported" } : { i: s.i, s: 0, q: "", v: "not_stated" };
  });
  // a: answer repeats the monograph elective dose. The judge quotes the fact
  // as written, drug prefix included (a bare figure would fail dose coverage).
  const ca = makeFetch({ judge: judgeByNeedle("Approximately 0.6 mg/kg", "Dosage (Suxamethonium): Tracheal intubation; Adult IV; Approximately 0.6 mg/kg") });
  const ra = await callApi("cite", {
    answer: "Give suxamethonium 0.6 mg/kg IV [1].", question: "Rapid sequence intubation: suxamethonium dose?",
    topic: "rapid sequence intubation", package: { question: "Rapid sequence intubation: suxamethonium dose?", grounding: [] },
    cite2: 1, pickedProtocols: ["rapid-sequence-intubation"]
  }, ca.fetchImpl);
  assert.equal(ra.data.ok, true, JSON.stringify(ra.data).slice(0, 300));
  assert.equal(ra.data.sentences[0].supported, false, "0.6 mg/kg is not plainly cited: status " + ra.data.sentences[0].status);
  assert.equal(ra.data.sentences[0].status, "conflict", "live flow: monograph-supported wrong dose is a conflict, shown on the protocol");
  const conflictSrc = (ra.data.proofSources || [])[0] || {};
  assert.ok(titles[0] && titles[0].indexOf(conflictSrc.title || "") === 0, "conflict shown against [1] explain protocol: " + conflictSrc.title);
  assert.ok((conflictSrc.passages || []).some((p) => p.text.includes("1.5 mg/kg")), "shown passage carries the protocol dose: " + JSON.stringify(conflictSrc.passages).slice(0, 300));
  const judgeSrcText = ca.calls.judge.map((j) => j.sources.map((s) => s.text).join("\n")).join("\n");
  assert.ok(judgeSrcText.includes("Approximately 0.6 mg/kg (range 0.3-1.1"), "checker still sees the monograph dose (only /explain filters it), so the gate can fire");
  // correct dose citing the protocol stays cited, same numbering as explain.
  const cg = makeFetch({ judge: judgeByNeedle("suxamethonium 1.5 mg/kg", "suxamethonium 1.5 mg/kg") });
  const rg = await callApi("cite", {
    answer: "Give suxamethonium 1.5 mg/kg IV [1].", question: "Rapid sequence intubation: suxamethonium dose?",
    topic: "rapid sequence intubation", package: { question: "Rapid sequence intubation: suxamethonium dose?", grounding: [] },
    cite2: 1, pickedProtocols: ["rapid-sequence-intubation"]
  }, cg.fetchImpl);
  assert.equal(rg.data.ok, true, JSON.stringify(rg.data).slice(0, 300));
  assert.equal(rg.data.sentences[0].supported, true, JSON.stringify(rg.data.sentences[0]));
  assert.ok((rg.data.proofSources || []).some((s) => titles[0] && titles[0].indexOf(s.title) === 0), "cite [1] numbering equals explain [1]: " + (rg.data.proofSources || []).map((s) => s.title).join(" | ") + " vs " + titles[0]);
  // b: brain abscess monograph regimen is not plainly cited.
  const cb = makeFetch({ judge: judgeByNeedle("1-2 g once daily", "Dosage (Ceftriaxone): Most adult infections; IV/IM; 1-2 g once daily") });
  const rb = await callApi("cite", {
    answer: "Give ceftriaxone 1-2 g once daily for 4-14 days [1].", question: "Brain abscess ceftriaxone dose and duration?",
    topic: "brain abscess", package: { question: "Brain abscess ceftriaxone dose and duration?", grounding: [] },
    cite2: 1, pickedProtocols: ["brain-abscess"]
  }, cb.fetchImpl);
  assert.equal(rb.data.ok, true, JSON.stringify(rb.data).slice(0, 300));
  assert.equal(rb.data.sentences[0].supported, false, "monograph regimen not plainly cited: status " + rb.data.sentences[0].status);
  assert.equal(rb.data.sentences[0].status, "conflict", "live flow: monograph regimen conflicts on the brain abscess protocol");
  const bSrc = (rb.data.proofSources || [])[0] || {};
  assert.ok(/brain abscess/i.test(bSrc.title || ""), "conflict shown against the brain abscess protocol: " + bSrc.title);
  assert.ok((bSrc.passages || []).some((p) => /6 to 8 weeks|2 g IV q12h/.test(p.text)), "shown passage carries the protocol regimen: " + JSON.stringify(bSrc.passages).slice(0, 300));
});

test("V flag-off: explain prompt is the present path (no pick, no rule, no prefix, monograph dose present)", async () => {
  const a = makeFetch({ pickP: [numOf("rapid-sequence-intubation")] });
  const r = await callApi("explain", { package: { question: "Rapid sequence intubation: suxamethonium dose?", grounding: [] } }, a.fetchImpl);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 300));
  const prompt = a.calls.explain.join("\n");
  assert.equal(a.calls.pickCount, 0, "flag off: no pick ran");
  assert.ok(!prompt.includes(CITE2_PROTOCOL_DOSE_RULE), "flag off: no protocol dose rule");
  assert.ok(!prompt.includes("EXCEPTION FOR THIS CASE:"), "flag off: no exception prefix");
  assert.ok(!buildCite2DoseTail("q?", {}).includes("EXCEPTION FOR THIS CASE"));
});
