/* test/maik-cite2-job-aa.test.mjs — Job AA (flag smd_maik_cite2):
 * 1) section titles count as part of their lines when matching a patient state;
 * 2) sister protocols of the same disease family fill missing state lines with matching [n];
 * 3) /cite checks "not covered" / "check locally" claims against picked and sister protocols.
 * Real protocol files, stubbed fetch, no paid calls. Flag off stays byte-identical. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const fit = await import(new URL("../functions/_maik_patient_fit.js", import.meta.url));
const pick = await import(new URL("../functions/_maik_protocol_pick.js", import.meta.url));

const proto = (id) => JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/" + id + ".json"), "utf8"));
const INDEX_RAW = JSON.parse(readFileSync(join(repo, "kb/clinical-protocols/index.json"), "utf8"));
const LIST = Array.isArray(INDEX_RAW) ? INDEX_RAW : (INDEX_RAW.protocols || INDEX_RAW.items);
const numOf = (id) => LIST.findIndex((p) => p.id === id) + 1;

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
function sourceOf(id) {
  const p = proto(id);
  const pws = pick.protocolPartsWithSections(p);
  return {
    title: p.title,
    url: "", pmid: "", site: "", year: "", pubtype: "", pubTypes: [],
    kind: "protocol",
    protocolId: id,
    refs: [],
    population: p.population || "",
    aliases: Array.isArray(p.aliases) ? p.aliases : [],
    fullParts: pws.map((x) => x.text),
    partSections: pws.map((x) => x.title),
    text: pick.protocolSourceText(p, "", { cap: 6000 })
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
  const calls = { pickCount: 0, explain: [], judge: [] };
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
        calls.judge.push(parsed);
        const rows = opts.judge ? opts.judge(parsed) : parsed.sentences.map((s) => ({ i: s.i, s: 0, q: "", v: "not_stated" }));
        return openAiReply(JSON.stringify({ r: rows }));
      }
      calls.explain.push(userText);
      return openAiReply(opts.answer || "Stub answer.");
    }
    if (u.includes("generateContent")) {
      calls.explain.push(init && init.body ? String(init.body) : "");
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: opts.answer || "Stub answer." }] } }] }));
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
        headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-jobaa" },
        body: JSON.stringify(body)
      }),
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: stubAssets() }, envExtra || {}),
      params: { path: [path] },
      waitUntil: () => {}
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch (e) {}
    return { status: res.status, text, data };
  } finally { globalThis.fetch = real; }
}

const HSV_Q = "26f 37 wk pregnant, first painful genital blisters, wait for normal delivery?";
const TBM_Q = "Child-Pugh B cirrhosis with TB meningitis, start standard HRZE?";

/* ---------- Fault 1: section title + pregnancy line words ---------- */
test("AA1: HSV Pregnancy section line matches and ranks first with its section title", () => {
  const mods = fit.patientModifiers(HSV_Q);
  assert.ok(mods.some((m) => m.kind === "pregnancy"), JSON.stringify(mods));

  const rawRec = Object.assign({ n: 1 }, proto("herpes-simplex-infections"));
  const srcRec = Object.assign({ n: 1 }, sourceOf("herpes-simplex-infections"));

  for (const rec of [rawRec, srcRec]) {
    const lines = fit.patientFitLines(mods, [rec], { question: HSV_Q });
    assert.ok(lines.length > 0);
    const thirdTri = lines.find((l) => l.line.includes("First episode in the third trimester"));
    assert.ok(thirdTri, "third-trimester caesarean line found: " + JSON.stringify(lines.map((l) => l.line)));
    assert.ok(thirdTri.line.startsWith("Pregnancy: "), "section title shown with the line: " + thirdTri.line);
    assert.ok(thirdTri.line.includes("caesarean is usually advised"));
    assert.ok(lines[0].line.includes("Pregnancy"), "Pregnancy-section line ranks first: " + lines[0].line);
    const passingIdx = lines.findIndex((l) => l.line.includes("hepatitis in pregnancy"));
    const secIdx = lines.findIndex((l) => l.line.includes("onset of labour"));
    assert.ok(secIdx >= 0, "labour line under Pregnancy section matched");
    if (passingIdx >= 0) assert.ok(secIdx < passingIdx, "Pregnancy section line outranks passing mention");
  }
});

test("AA1: trimester, weeks, delivery, labour and postpartum match inside a protocol line for pregnant patients", () => {
  const mods = [{ kind: "pregnancy", label: "pregnant", detail: "" }];
  const fake = {
    title: "Test proto", protocolId: "test-proto", kind: "protocol", n: 1,
    fullParts: [
      "Give drug X in the second trimester.",
      "Review suppression at 36 weeks.",
      "Plan elective delivery with obstetrics.",
      "Stop drug Y at onset of labour.",
      "Restart standard therapy postpartum.",
      "Treat for 2 weeks, then review."
    ],
    partSections: ["General", "General", "General", "General", "General", "General"]
  };
  const got = fit.patientFitLines(mods, [fake], { question: "pregnant patient, drug?" }).map((l) => l.line);
  assert.equal(got.length, 5, JSON.stringify(got));
  assert.ok(!got.some((l) => /for 2 weeks/.test(l)), "a treatment length is not a pregnancy line");
});

test("AA1: non-pregnant patient does not get Pregnancy section first; patient with no state behaves as today", () => {
  const rec = Object.assign({ n: 1 }, sourceOf("herpes-simplex-infections"));
  const nonPregQ = "26f, first painful genital blisters, antiviral treatment?";
  const nonPregMods = fit.patientModifiers(nonPregQ);
  assert.ok(!nonPregMods.some((m) => m.kind === "pregnancy"));
  assert.deepEqual(fit.patientFitLines(nonPregMods, [rec], { question: nonPregQ }), []);
  assert.deepEqual(fit.patientFitLines([], [rec], { question: "first painful genital blisters, treatment?" }), []);

  // Mixed state section ("Neutropenia, organ dysfunction and pregnancy") keeps unrelated state lines out.
  const candRec = Object.assign({ n: 1 }, sourceOf("candidaemia"));
  const pregCand = fit.patientFitLines(fit.patientModifiers("pregnant woman with candidaemia"), [candRec], { question: "pregnant woman with candidaemia" }).map((l) => l.line);
  assert.equal(pregCand[0], "Pregnancy: avoid fluconazole, especially at high dose and in the first trimester; lipid amphotericin B is preferred; seek specialist advice.");
  assert.ok(pregCand.every((l) => !/^Renal impairment:|^Hepatic impairment:/.test(l)), "other state lines excluded: " + JSON.stringify(pregCand));
});

/* ---------- Fault 2: sister protocol in the same disease family ---------- */
test("AA2: deriveExtraProtocolId misses TB family; sister-protocol lookup finds pulmonary-tuberculosis-international", async () => {
  const mods = fit.patientModifiers(TBM_Q);
  assert.ok(mods.some((m) => m.kind === "liver"));
  // Root cause: EXTRA_IDS.liver hardcodes acute-variceal-bleeding instead of checking TB family protocols.
  assert.equal(fit.deriveExtraProtocolId(mods, LIST, ["tb-meningitis"]), "acute-variceal-bleeding");

  const tbm = sourceOf("tb-meningitis");
  assert.equal(fit.protocolHasStateLine([tbm], "liver"), false, "tb-meningitis has no liver line");

  const env = { ASSETS: stubAssets() };
  const res = await fit.loadPatientExtraSources(env, mods, [tbm], ["tb-meningitis"], TBM_Q, { index: LIST });
  assert.ok(res.sisterSrc, "sister protocol added");
  assert.equal(res.extraSrc, null, "irrelevant acute-variceal-bleeding skipped once sister covers liver");
  assert.equal(res.sisterSrc.sisterState, true);
  assert.equal(res.sisterSrc.protocolId, "pulmonary-tuberculosis-international");
  assert.equal(res.sisterSrc.title, "Pulmonary tuberculosis, drug-susceptible (WHO)");
  assert.ok(res.sisterSrc.fullParts.length >= 1 && res.sisterSrc.fullParts.length <= 2, "at most 2 sister state lines");
  assert.ok(res.sisterSrc.fullParts[0].includes("Child-Pugh score"), res.sisterSrc.fullParts[0]);
  assert.ok(res.sisterSrc.fullParts[0].includes("8 to 10, only one hepatotoxic drug, preferably rifampicin"), res.sisterSrc.fullParts[0]);
  assert.ok(res.sisterSrc.fullParts.every((l) => !/^Baseline:/.test(l)), "passing baseline LFT line not dragged in");

  // Already picked a protocol with liver lines: no sister source added.
  const ptb = sourceOf("pulmonary-tuberculosis-international");
  const already = await fit.loadPatientExtraSources(env, mods, [tbm, ptb], ["tb-meningitis", "pulmonary-tuberculosis-international"], TBM_Q, { index: LIST });
  assert.equal(already.sisterSrc, null);

  // Patient with no state: nothing added.
  const none = await fit.loadPatientExtraSources(env, [], [tbm], ["tb-meningitis"], "TB meningitis treatment?", { index: LIST });
  assert.equal(none.sisterSrc, null);
  assert.equal(none.extraSrc, null);
});

test("AA2 integration: /explain and /cite give the added sister protocol the exact same [n]", async () => {
  const explainFetch = makeFetch({ pickP: [numOf("tb-meningitis")] });
  const rExplain = await callApi("explain", { package: { question: TBM_Q, grounding: [] }, cite2: 1 }, explainFetch.fetchImpl);
  assert.equal(rExplain.status, 200);
  const prompt = explainFetch.calls.explain.join("\n");
  assert.ok(prompt.includes("[1] TB meningitis"), "picked protocol is [1]");
  assert.ok(prompt.includes("[2] Pulmonary tuberculosis, drug-susceptible (WHO)"), "sister protocol is [2]: " + prompt.slice(prompt.indexOf("=== SOURCES"), prompt.indexOf("=== SOURCES") + 600));
  assert.ok(prompt.includes("8 to 10, only one hepatotoxic drug, preferably rifampicin"));
  assert.ok(!prompt.includes("[2] Acute variceal bleeding"), "no variceal bleeding noise");

  const citeFetch = makeFetch({ pickP: [numOf("tb-meningitis")] });
  const rCite = await callApi("cite", {
    answer: "Whether to start standard HRZE in Child-Pugh B cirrhosis is not covered in our sources [2].",
    question: TBM_Q,
    topic: "tb meningitis",
    package: { question: TBM_Q, grounding: [] },
    cite2: 1,
    pickedProtocols: ["tb-meningitis"]
  }, citeFetch.fetchImpl);
  assert.equal(rCite.data.ok, true);
  assert.ok(citeFetch.calls.judge.length >= 1);
  // Judge prompt keeps the sister protocol's Child-Pugh line when [2] is cited.
  const allJudgeText = citeFetch.calls.judge.map((j) => j.sources.map((s) => s.text).join("\n")).join("\n");
  assert.ok(allJudgeText.includes("8 to 10, only one hepatotoxic drug, preferably rifampicin"), "cite judge sees sister protocol Child-Pugh line");
  // Verify exact pre-pruning [n] parity: /explain and /cite call the same loader and concat in the same order.
  const tbm = sourceOf("tb-meningitis");
  const px = await fit.loadPatientExtraSources({ ASSETS: stubAssets() }, fit.patientModifiers(TBM_Q), [tbm], ["tb-meningitis"], TBM_Q, { index: LIST });
  const explainOrder = [tbm].concat(px.extraSrc ? [px.extraSrc] : [], px.sisterSrc ? [px.sisterSrc] : []);
  assert.equal(explainOrder.findIndex((s) => s.protocolId === "tb-meningitis") + 1, 1);
  assert.equal(explainOrder.findIndex((s) => s.protocolId === "pulmonary-tuberculosis-international") + 1, 2);
  const s0 = rCite.data.sentences[0];
  assert.equal(s0.warn, true);
  assert.ok(String(s0.warnReason || "").startsWith("Our protocol does cover this: "), s0.warnReason);
  assert.ok(String(s0.warnReason || "").includes("8 to 10, only one hepatotoxic drug, preferably rifampicin"), s0.warnReason);
  assert.equal(s0.sources.length, 1);
  const citedProof = rCite.data.proofSources.find((ps) => ps.id === s0.sources[0]);
  assert.ok(citedProof && citedProof.title === "Pulmonary tuberculosis, drug-susceptible (WHO)", JSON.stringify(rCite.data.proofSources));
});

/* ---------- Fault 3: "not covered" / "check locally" check ---------- */
test("AA3 unit: flags contradicted 'not covered' and 'check locally' statements with source number and line", () => {
  const hsv = sourceOf("herpes-simplex-infections");
  const u1 = [{ text: "Mode of delivery (vaginal vs caesarean) is not covered in our sources." }];
  const v1 = [{ status: "uncited", source: 0, quote: "", sources: [] }];
  const out1 = fit.applyNotCoveredProtocolCheck(u1, v1, [hsv], { question: HSV_Q });
  assert.equal(out1[0].warn, true);
  assert.equal(out1[0].source, 1);
  assert.ok(out1[0].warnReason.startsWith("Our protocol does cover this: Pregnancy: "), out1[0].warnReason);
  assert.ok(/caesarean/i.test(out1[0].warnReason));

  const tbm = sourceOf("tb-meningitis");
  const ptb = sourceOf("pulmonary-tuberculosis-international");
  const sister = Object.assign({}, ptb, {
    sisterState: true,
    fullParts: ["Chronic liver disease (Child-Pugh score): 7 or less, 2 months of HRE then 7 months of HR (no pyrazinamide); 8 to 10, only one hepatotoxic drug, preferably rifampicin; 11 or more, no hepatotoxic drugs. Manage with a specialist."],
    partSections: ["HIV and special situations"]
  });
  const u2 = [
    { text: "Whether to start standard HRZE in Child-Pugh B cirrhosis is not covered." },
    { text: "Rifampicin choice in Child-Pugh B liver disease: check locally." }
  ];
  const v2 = [
    { status: "uncited", source: 0, quote: "", sources: [] },
    { status: "uncited", source: 0, quote: "", sources: [] }
  ];
  const out2 = fit.applyNotCoveredProtocolCheck(u2, v2, [tbm, sister], { question: TBM_Q });
  assert.equal(out2[0].warn, true);
  assert.equal(out2[0].source, 2);
  assert.ok(out2[0].warnReason.startsWith("Our protocol does cover this: Chronic liver disease (Child-Pugh score): "), out2[0].warnReason);
  assert.equal(out2[1].warn, true);
  assert.equal(out2[1].source, 2);
  assert.ok(out2[1].warnReason.includes("preferably rifampicin"));

  // Not in our sources section also checked without changing untouched lines.
  const u3 = [{ text: "Whether caesarean delivery is advised is not in our sources.", section: "Not in our sources" }];
  const out3 = fit.applyNotCoveredProtocolCheck(u3, [{ status: "uncited", source: 0, quote: "", sources: [] }], [hsv], { question: HSV_Q });
  assert.equal(out3[0].warn, true);
  assert.equal(out3[0].source, 1);

  // Asked-drug matching works even with no patient modifier.
  const u4 = [{ text: "Aciclovir renal dose adjustment is not covered in our sources." }];
  const out4 = fit.applyNotCoveredProtocolCheck(u4, [{ status: "uncited", source: 0, quote: "", sources: [] }], [hsv], { question: "Aciclovir dose for genital herpes?" });
  assert.equal(out4[0].warn, true);
  assert.equal(out4[0].source, 1);
  assert.ok(/renal/i.test(out4[0].warnReason), out4[0].warnReason);
});

test("AA3 unit: five statements that must NOT match (zero false alarms)", () => {
  const hsv = sourceOf("herpes-simplex-infections");
  const tbm = sourceOf("tb-meningitis");
  const sister = Object.assign({}, sourceOf("pulmonary-tuberculosis-international"), {
    sisterState: true,
    fullParts: ["Chronic liver disease (Child-Pugh score): 7 or less, 2 months of HRE then 7 months of HR (no pyrazinamide); 8 to 10, only one hepatotoxic drug, preferably rifampicin; 11 or more, no hepatotoxic drugs. Manage with a specialist."],
    partSections: ["HIV and special situations"]
  });
  const baseV = () => [{ status: "uncited", source: 0, quote: "", sources: [] }];

  const nonMatches = [
    ["1. unrelated drug in pregnancy", HSV_Q, [hsv], "Paracetamol dosing in pregnancy is not covered in our sources."],
    ["2. MRI safety in pregnancy", HSV_Q, [hsv], "MRI contrast safety in pregnancy is not covered; check local radiology policy."],
    ["3. hepatic + liver collapse to one token", TBM_Q, [tbm, sister], "Hepatic toxicity monitoring frequency and liver biopsy criteria are not in our sources."],
    ["4. uncovered IV infusion detail for asked drug", "Aciclovir dose for genital herpes?", [hsv], "Aciclovir IV infusion rate is not covered in our sources."],
    ["5. caesarean statement with non-pregnant patient", "26f, first painful genital blisters, treatment?", [hsv], "Whether to perform caesarean delivery is not covered."],
    ["6. generic clinic logistics", HSV_Q, [hsv], "Insurance coverage and clinic hours are not covered; check locally."]
  ];

  for (const [label, q, srcs, text] of nonMatches) {
    const out = fit.applyNotCoveredProtocolCheck([{ text }], baseV(), srcs, { question: q });
    assert.notEqual(out[0].warn, true, label + " should not warn: " + JSON.stringify(out[0]));
    assert.equal(out[0].warnReason, undefined, label + " should not carry warnReason");
  }
});

test("AA3 integration /cite: HSV 'mode of delivery (vaginal vs caesarean) is not covered' warns with Pregnancy line", async () => {
  const f = makeFetch({ pickP: [numOf("herpes-simplex-infections")] });
  const r = await callApi("cite", {
    answer: "Mode of delivery (vaginal vs caesarean) is not covered in our sources.",
    question: HSV_Q,
    topic: "herpes simplex",
    package: { question: HSV_Q, grounding: [] },
    cite2: 1,
    pickedProtocols: ["herpes-simplex-infections"]
  }, f.fetchImpl);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.sentences[0].warn, true);
  assert.equal(r.data.sentences[0].supported, false);
  assert.ok(String(r.data.sentences[0].warnReason || "").startsWith("Our protocol does cover this: Pregnancy: "), r.data.sentences[0].warnReason);
  assert.ok(/caesarean/i.test(r.data.sentences[0].warnReason));
  assert.equal(r.data.sentences[0].sources.length, 1);
});

/* ---------- Flag off: byte-identical ---------- */
test("AA flag off: /explain and /cite stay byte-identical with no AA behaviour", async () => {
  const a = makeFetch({ pickP: [numOf("herpes-simplex-infections")] });
  const r1 = await callApi("explain", { package: { question: HSV_Q, grounding: [] } }, a.fetchImpl);
  const b = makeFetch({ pickP: [numOf("herpes-simplex-infections")] });
  const r2 = await callApi("explain", { package: { question: HSV_Q, grounding: [] }, cite2: 1 }, b.fetchImpl, { MAIK_CITE2: "0" });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(a.calls.pickCount, 0);
  assert.equal(b.calls.pickCount, 0);
  assert.equal(r1.text, r2.text);
  assert.ok(!a.calls.explain.join("\n").includes("THIS PATIENT"));

  const c = makeFetch({});
  const r3 = await callApi("cite", {
    answer: "Mode of delivery (vaginal vs caesarean) is not covered in our sources.",
    question: HSV_Q,
    topic: "herpes simplex",
    package: { question: HSV_Q, grounding: [] },
    pickedProtocols: ["herpes-simplex-infections"]
  }, c.fetchImpl);
  const d = makeFetch({});
  const r4 = await callApi("cite", {
    answer: "Mode of delivery (vaginal vs caesarean) is not covered in our sources.",
    question: HSV_Q,
    topic: "herpes simplex",
    package: { question: HSV_Q, grounding: [] },
    cite2: 1,
    pickedProtocols: ["herpes-simplex-infections"]
  }, d.fetchImpl, { MAIK_CITE2: "0" });
  assert.equal(r3.text, r4.text, "flag off and env off produce byte-identical /cite replies");
  assert.equal(r3.data.sentences[0].warnReason, undefined);
});

test("a plain prohibition is never taken for a \"not covered\" claim", async () => {
  const q = "24f G1 33 wks, eclamptic fit, cr 1.9, urine 15 ml in last hr. MgSO4 maintenance?";
  const src = Object.assign({ n: 1 }, sourceOf("pre-eclampsia-eclampsia-india"));
  const units = ["Do not give standard MgSO4 maintenance if urine output is below 30 mL/h or patellar reflexes are absent.",
    "Magnesium sulphate maintenance in oliguria is not covered in our sources."].map((text) => ({ text }));
  const out = fit.applyNotCoveredProtocolCheck(units, units.map(() => ({ status: "cited" })), [src], { question: q });
  assert.ok(!out[0].warn, JSON.stringify(out[0]));
  assert.match(String(out[1].warnReason), /Our protocol does cover this/);
});

test("pregnancy is read the way doctors type it, and other weeks are not pregnancy", () => {
  const preg = (q) => (fit.patientModifiers(q, {}).find((m) => m.kind === "pregnancy") || {}).detail;
  assert.match(preg("26f 37 wk prgnant, painful grouped blisters"), /37 weeks/);
  assert.match(preg("24f G1 33 wks, 1 min generalized fit"), /33 weeks/);
  assert.match(preg("28f G3P2L2 at 30 weeks, breathless"), /30 weeks/);
  assert.match(preg("26f 37 wks painful blisters"), /37 weeks/);
  assert.match(preg("32f 30 wks POG itching"), /30 weeks/);
  for (const q of ["28 yr pregnent 12 weeks fever", "30f pragnant bp high", "27f primi 20wk vomiting", "22f preg 9wk bleeding", "25f 7 wks amenorrhoea lower abd pain"]) assert.notEqual(preg(q), undefined, q);
  for (const q of ["45m 3 wks cough", "6 wk old baby fever", "30f, cough 8 wks", "60f fracture 6 wks back", "34f 16 wks back had TB", "28f G2P2 6 wks postpartum, breast pain", "30f g6pd deficiency, 20 wks cough", "35f 6 wks cough", "29f primi delivered 3 days ago"]) assert.equal(preg(q), undefined, q);
});

test("every chosen protocol is loaded in full, even when the app attached its short copy", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../functions/api/ai/[[path]].js", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("async function resolvePickedProtocols"), src.indexOf("function dropCarriedCopy"));
  assert.doesNotMatch(body, /id !== carried/, "the attached page must not be skipped");
  assert.equal(src.split("dropCarriedCopy(").length - 1, 3, "declared once, called in /explain and in /cite");
  assert.ok(sourceOf("herpes-simplex-infections").fullParts.some((l) => /caesarean is usually advised/.test(l)));
});
