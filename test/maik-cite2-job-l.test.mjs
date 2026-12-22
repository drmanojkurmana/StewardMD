/* test/maik-cite2-job-l.test.mjs — Job L (MaiK online to a measurable bar), all stubbed fetch:
 * 1) dose corpus built file up to date, ASSETS load, package-line fallback, not in phone bundle
 * 2) one-value-per-threshold prompt rule + free contradiction detector + payload + client banner
 * 3) Danger signs always present and first for emergency topics (server + client)
 * 4) repeat inheritance (free) + focused re-judge of marked statements vs 3 closest passages
 * 5) readable references: ≤2 sentences, ≤3 per source, no overlap/repeats, most-used first
 * 6) evidence strength: KB guideline names (capitals only) + counts line + badge
 * 7) papers by topic name + aliases, 10-year meta window, KV 7d metadata-only cache,
 *    late papers reach the checker as a second source
 * 8) timings on /cite (flag-gated) and in the e2e script
 * Flag off (no cite2) must add nothing: asserted where the surface is shared.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = fileURLToPath(new URL("../", import.meta.url)).replace(/\/?$/, "/");
const { onRequest, buildCite2DoseTail, CITE2_RULE } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { detectThresholdConflicts, ensureDangerSignsFirst, isEmergencyTopic, evidenceStrength, answerStrength, splitAnswerSections, createDangerFirstFilter } = await import(new URL("../functions/_maik_cite.js", import.meta.url));
const { extractQuotePassage, pickClosestPassages, splitSourceItems } = await import(new URL("../functions/_maik_judge.js", import.meta.url));
const { loadOwnedDoseCorpus, loadDoseCorpusFromAssets, inheritRepeatSources } = await import(new URL("../functions/_maik_dose_sources.js", import.meta.url));
const { buildDoseCorpus, serializeDoseCorpus } = await import(new URL("../scripts/build-dose-corpus.mjs", import.meta.url));
const { buildEvidenceQuery, last10YearMinYear, fetchEvidencePapers, paperMetaOnly } = await import(new URL("../functions/_maik_evidence.js", import.meta.url));
const Proof = require("../maik-proof.js");

/* ---------- 1. Dose corpus ---------- */

test("dose corpus file is up to date with protocols + treatments (rebuild equals file)", async () => {
  const data = await buildDoseCorpus(rootDir);
  const onDisk = readFileSync(new URL("../kb/dist/dose-corpus.json", import.meta.url), "utf8");
  assert.equal(serializeDoseCorpus(data), onDisk, "rebuild must reproduce kb/dist/dose-corpus.json byte for byte");
  const lines = data.groups.reduce((n, g) => n + g.lines.length, 0);
  assert.ok(lines > 10000, "corpus carries the owned lines: " + lines);
});

test("loadDoseCorpusFromAssets: fake ASSETS serves the grouped file, cached per isolate", async () => {
  let hits = 0;
  const env = { ASSETS: { fetch: async (req) => {
    hits++;
    assert.ok(String(req.url).includes("kb/dist/dose-corpus.json"), "assets url: " + req.url);
    return new Response(JSON.stringify({ v: 1, groups: [{ t: "Diabetic ketoacidosis (adult)", k: "protocol", s: "diabetic ketoacidosis dka", lines: ["Check potassium BEFORE insulin. K below 3.5 mmol/L: hold insulin."] }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  } } };
  const first = await loadDoseCorpusFromAssets(env);
  const second = await loadDoseCorpusFromAssets(env);
  assert.equal(hits, 1, "second load served from the per-isolate cache");
  assert.equal(first, second);
  assert.equal(first.length, 1);
  assert.equal(first[0].title, "Diabetic ketoacidosis (adult)");
  assert.match(first[0].line, /Check potassium BEFORE insulin/);
});

test("loadOwnedDoseCorpus with ASSETS: built lines plus package lines; ASSETS failure falls back to package lines only", async () => {
  const pkg = { protocol: { title: "Pkg protocol", lines: ["Package-only line about insulin dosing here."] } };
  const okEnv = { ASSETS: { fetch: async () => new Response(JSON.stringify({ groups: [{ t: "Built protocol", k: "protocol", s: "built topic", lines: ["Built corpus insulin line for built topic."] }] }), { status: 200 }) } };
  const withBuilt = await loadOwnedDoseCorpus(pkg, { env: okEnv });
  assert.ok(withBuilt.some((e) => e.line.includes("Built corpus insulin line")), "built line present");
  assert.ok(withBuilt.some((e) => e.line.includes("Package-only line")), "package line present");
  assert.ok(withBuilt.length < 100, "fake assets corpus only, not the real one: " + withBuilt.length);

  const badEnv = { ASSETS: { fetch: async () => new Response("nope", { status: 404 }) } };
  const fallback = await loadOwnedDoseCorpus(pkg, { env: badEnv });
  assert.equal(fallback.length, 1, "assets failure falls back to package lines only");
  assert.match(fallback[0].line, /Package-only line/);
});

test("dose corpus is not needed in the phone bundle (build-www copies kb/dist by name, dose-corpus unlisted)", () => {
  const buildSh = readFileSync(new URL("../scripts/build-www.sh", import.meta.url), "utf8");
  assert.ok(!buildSh.includes("dose-corpus"), "build-www.sh never copies dose-corpus.json");
  const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  assert.ok(!home.includes("dose-corpus"), "home.js (phone bundle) never references the server corpus file");
});

/* ---------- 2. No contradiction ---------- */

const DKA_UNITS = [
  { text: "Replace once K⁺ <5.5 mmol/L and urine output is adequate; withhold if K⁺ >5.5 or anuric" },
  { text: "K⁺ >5.0 mmol/L: no potassium" },
  { text: "K⁺ 3.5–5.0 mmol/L: add 20–30 mmol per litre of IV fluid" },
  { text: "K⁺ <3.5 mmol/L: give 10–20 mmol/h IV and hold insulin" }
];

test("detectThresholdConflicts: DKA potassium 5.5 (withhold, top) vs 5.0 (steps) is flagged with the exact message", () => {
  const conflicts = detectThresholdConflicts(DKA_UNITS);
  assert.equal(conflicts.length, 1, JSON.stringify(conflicts));
  assert.equal(conflicts[0].measure, "potassium");
  assert.deepEqual(conflicts[0].values, [5.5, 5]);
  assert.equal(conflicts[0].message, "Two different limits are given for potassium. Check your local protocol.");
});

test("detectThresholdConflicts: same limit twice and complementary bands are not conflicts", () => {
  assert.deepEqual(detectThresholdConflicts([
    { text: "Withhold potassium if K⁺ >5.5 mmol/L." },
    { text: "Do not give potassium when K⁺ is above 5.5 mmol/L." }
  ]), []);
  assert.deepEqual(detectThresholdConflicts([
    { text: "Replace potassium once K⁺ <5.5 mmol/L." },
    { text: "K⁺ <3.5 mmol/L: give 10–20 mmol/h IV." }
  ]), [], "replace<5.5 and give<3.5 are complementary bands, different acts");
});

test("prompt: one value per threshold, named guideline wins and is named, other mentioned once (DKA K 5.5 JBDS)", () => {
  assert.match(CITE2_RULE, /ONE VALUE PER THRESHOLD/);
  assert.match(CITE2_RULE, /use the named guideline's value, name that guideline, and mention the other value once only/);
  assert.match(CITE2_RULE, /potassium in DKA use 5\.5 mmol\/L \(JBDS\)/);
  const tail = buildCite2DoseTail("DKA fluids insulin potassium", {});
  assert.match(tail, /One value per threshold/);
  assert.match(tail, /DKA potassium: 5\.5 mmol\/L, JBDS/);
});

/* ---------- 3. Danger signs first ---------- */

test("ensureDangerSignsFirst: moves Danger signs before Answer; inserts for emergency when missing; leaves non-emergency unchanged", () => {
  const reordered = ensureDangerSignsFirst("Assumed: adult\n\n### Answer\nDo the thing.\n\n### Danger signs\n- Worsening breathlessness.\n\n### Steps\nGo.", {});
  assert.ok(reordered.indexOf("### Danger signs") > -1 && reordered.indexOf("### Danger signs") < reordered.indexOf("### Answer"), reordered);
  assert.ok(reordered.indexOf("Assumed:") < reordered.indexOf("### Danger signs"), "after the Assumed line");

  const inserted = ensureDangerSignsFirst("Assumed: adult\n\n### Answer\nGive fluids.", { emergency: true });
  assert.ok(inserted.indexOf("### Danger signs") < inserted.indexOf("### Answer"), inserted);
  assert.match(inserted, /Escalate urgently/);

  const plain = "Assumed: adult\n\n### Answer\nGive fluids.";
  assert.equal(ensureDangerSignsFirst(plain, { emergency: false }), plain);
  assert.equal(isEmergencyTopic("DKA fluids insulin potassium"), true);
  assert.equal(isEmergencyTopic("ME/CFS management"), false);
});

test("client parseClinicalStructure: Danger first only when dangerFirst (cite2) is passed", () => {
  const md = "### Answer\nDo the thing.\n\n### Danger signs\n- Worsening breathlessness.";
  const off = Proof.parseClinicalStructure(md);
  assert.equal(off.sections[0].kind, "answer", "flag off: model order unchanged");
  const on = Proof.parseClinicalStructure(md, { dangerFirst: true });
  assert.equal(on.sections[0].kind, "danger", "cite2: Danger signs leads");
});

/* ---------- stubbed /cite + /explain helpers ---------- */

function judgeSourcesOf(user) {
  const m = /\n<<<BEGIN UNTRUSTED>>>\n([\s\S]*?)\n<<<END UNTRUSTED>>>/.exec(user || "");
  const block = m ? m[1] : "";
  return block.split(/\n(?=\[\d+\] )/g).map((part) => {
    const mm = /^\[(\d+)\] ([\s\S]*)$/.exec(part.trim());
    return mm ? { n: Number(mm[1]), text: mm[2] } : null;
  }).filter(Boolean);
}
function supportedRow(user, needle, i) {
  const hit = judgeSourcesOf(user).find((s) => s.text.toLowerCase().includes(needle.toLowerCase()));
  if (!hit) return null;
  // Quote from the needle onward (Job N dose gate: the quote must carry the figure).
  const t = hit.text.replace(/\s+/g, " ").trim();
  const at = Math.max(0, t.toLowerCase().indexOf(needle.toLowerCase()));
  return { i: i || 1, s: hit.n, q: t.slice(at, at + 90), v: "supported" };
}
function xmlArticle(pmid, title, abstract) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID><Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal><ArticleTitle>" + title + "</ArticleTitle><Abstract><AbstractText>" + abstract + "</AbstractText></Abstract><ArticleDate><Year>2024</Year></ArticleDate><PublicationTypeList><PublicationType>Meta-Analysis</PublicationType></PublicationTypeList></Article></MedlineCitation></PubmedArticle>";
}
async function callCite({ pkg, answer, question, topic, judgeReply, cite2, paperImpl }) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }));
    if (u.includes("eutils.ncbi")) {
      if (paperImpl) return paperImpl(u);
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response("<PubmedArticleSet></PubmedArticleSet>");
    }
    if (u.includes("api.runware.ai")) {
      const msgs = JSON.parse(init.body).messages;
      if (msgs[0] && String(msgs[0].content || "").includes("You match a doctor's question")) {
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ p: [] }) }, finish_reason: "stop" }] }));
      }
      const user = msgs[1].content;
      calls.push(user);
      const content = judgeReply(calls.length, user);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }] }));
    }
    return new Response("{}");
  };
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/cite", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobl" }, body: JSON.stringify({ answer, question, topic, cite2, package: pkg }) }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["cite"] }, waitUntil: () => {}
    });
    return { data: await res.json(), calls };
  } finally { globalThis.fetch = real; }
}
async function explainJson(body, answerText) {
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.indexOf("eutils.ncbi") >= 0 || url.indexOf("europepmc.org") >= 0) {
      if (url.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response(JSON.stringify({ resultList: { result: [] } }));
    }
    if (url.indexOf("generateContent") >= 0) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: answerText }] } }] }));
    }
    return new Response("{}");
  };
  try {
    const r = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobl2" }, body: JSON.stringify(body) }),
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["explain"] }, waitUntil: () => {}
    });
    return await r.json();
  } finally { globalThis.fetch = real; }
}

test("/explain cite2: emergency answer gains Danger signs first; without cite2 the text is untouched", async () => {
  const pkg = {
    question: "DKA fluids insulin potassium",
    grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", knowledge: [
      { section: "management", text: "Check potassium before insulin in diabetic ketoacidosis.", source: { ref: "StewardMD clinical protocol" } }
    ] }]
  };
  const modelText = "Assumed: adult.\n\n### Answer\nGive fluids first [1].";
  const on = await explainJson({ package: pkg, depth: "concise", cite2: 1 }, modelText);
  assert.ok(on.text.indexOf("### Danger signs") > -1, "danger section present: " + on.text);
  assert.ok(on.text.indexOf("### Danger signs") < on.text.indexOf("### Answer"), "danger first: " + on.text);
  const off = await explainJson({ package: pkg, depth: "concise" }, modelText);
  assert.ok(!off.text.includes("Danger signs"), "flag off: no inserted section");
});

/* ---------- 4. Repeats + focused re-judge ---------- */

test("inheritRepeatSources: repeated fluid line (same measure, numbers, direction) takes the cited source", () => {
  const units = [
    { text: "Give fluids: saline 500 to 1000 mL/h for the first 2 to 4 hours." },
    { text: "Give fluids at 500 to 1000 mL/h for the first 2 to 4 hours, then titrate." },
    { text: "Never give insulin without replacing potassium first." }
  ];
  const verdicts = [
    { status: "cited", source: 2, quote: "saline 500 to 1000 mL/h", sources: [{ source: 2, quote: "saline 500 to 1000 mL/h", status: "supported" }] },
    { status: "uncited", source: 0, quote: "", sources: [] },
    { status: "uncited", source: 0, quote: "", sources: [] }
  ];
  const out = inheritRepeatSources(units, verdicts);
  assert.equal(out[1].status, "cited");
  assert.equal(out[1].sources[0].source, 2, "repeat inherits source 2");
  assert.equal(out[2].status, "uncited", "different claim (insulin/potassium, no shared numbers) does not inherit");
});

test("pickClosestPassages: potassium-before-insulin passage ranks first for the insulin statement", () => {
  const sources = [
    { text: "Insulin infusion dosing and titration schedules for glycaemic control in hospital." },
    { text: "Check potassium before insulin. If potassium is below 3.5 mmol/L, hold insulin and give potassium." },
    { text: "Tea and toast diets after discharge are discussed in the nursing notes section." }
  ];
  const picks = pickClosestPassages(sources, "Never give insulin to a hypokalaemic patient without replacing potassium first.", 3);
  assert.equal(picks.length, 3);
  assert.equal(picks[0].source, 2, "closest passages come from the potassium/insulin source");
  assert.match(picks.map((p) => p.passage).join(" "), /Check potassium before insulin/, "the check-potassium sentence is among the 3 closest");
  assert.ok(picks.filter((p) => p.source === 2).length >= 2, "both potassium/insulin items are in the closest 3");
});

test("/cite: repeated fluid statement inherits its source with NO extra judge call", async () => {
  const pkg = { grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", knowledge: [
    { section: "management", text: "Fluids: 0.9% saline at 500 to 1000 mL/h for the first 2 to 4 hours, then titrate to hydration.", source: { ref: "StewardMD clinical protocol" } }
  ] }] };
  const answer = "Give fluids: saline 500 to 1000 mL/h for the first 2 to 4 hours.\nGive fluids at 500 to 1000 mL/h for the first 2 to 4 hours, then titrate to hydration.";
  const { data, calls } = await callCite({
    pkg, answer, question: "DKA fluids", topic: "Diabetic ketoacidosis", cite2: 1,
    judgeReply: (n, user) => {
      const row1 = supportedRow(user, "500 to 1000 mL/h for the first 2 to 4 hours", 1);
      assert.ok(row1, "first judge call carries the fluids passage");
      return { r: [row1, { i: 2, s: row1.s, q: row1.q, v: "not_stated" }] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(calls.length, 1, "inheritance is free: exactly one judge call, got " + calls.length);
  assert.equal(data.sentences[0].supported, true);
  assert.equal(data.sentences[1].supported, true, "repeat took the cited source");
  assert.deepEqual(data.sentences[1].sources, data.sentences[0].sources);
});

test("/cite: insulin-potassium statement re-judged once against only its 3 closest passages", async () => {
  const pkg = { grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", knowledge: [
    { section: "management", text: "Check potassium before insulin. If potassium is below 3.5 mmol/L, hold insulin and give potassium chloride until potassium is above 3.5 mmol/L.", source: { ref: "StewardMD clinical protocol" } },
    { section: "overview", text: "DKA is a hyperglycaemic emergency with ketonaemia and metabolic acidosis.", source: { ref: "StewardMD clinical protocol" } }
  ] }] };
  const answer = "Never give insulin to a hypokalaemic patient without replacing potassium first.";
  const { data, calls } = await callCite({
    pkg, answer, question: "insulin and potassium in DKA", topic: "Diabetic ketoacidosis", cite2: 1,
    judgeReply: (n, user) => {
      if (n === 1) return { r: [{ i: 1, s: 1, q: "Check potassium before insulin", v: "not_stated" }] };
      const srcs = judgeSourcesOf(user);
      assert.ok(srcs.length <= 3, "focused pass sees at most 3 passages, got " + srcs.length + ": " + user.slice(0, 400));
      const sentLine = /SENTENCES\n([\s\S]*)$/.exec(user)[1];
      const cites = (sentLine.match(/\[\d+\]/g) || []).length;
      assert.ok(cites <= 3, "statement annotated with at most its 3 passages: " + sentLine);
      const row = supportedRow(user, "Check potassium before insulin", 1) || supportedRow(user, "hold insulin", 1);
      assert.ok(row, "closest passage reached the focused judge: " + user.slice(0, 500));
      return { r: [row] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(calls.length, 2, "first pass + one focused re-judge, got " + calls.length);
  assert.equal(data.sentences[0].supported, true, "statement now sourced from the closest passage");
  assert.equal(data.sentences[0].warn, false);
});

/* ---------- 5. Readable references ---------- */

function sentenceCountOf(text) {
  return splitSourceItems(text).length > 0 ? (String(text).match(/[.!?](?=\s|$)/g) || []).length : 0;
}

test("extractQuotePassage: one sentence holding the quote; run-together list items split at borders", () => {
  const filler = "Background enrollment criteria and ethics approval notes filled this hospital cohort description. ".repeat(10);
  const abs = "Introductory line about trial setup. " + filler + "Dexamethasone lowered 28-day mortality to 22.9% versus 25.7% with usual care. " + filler + "Conclusion notes from authors.";
  const passage = extractQuotePassage(abs, "Dexamethasone lowered 28-day mortality to 22.9%");
  assert.equal(passage, "Dexamethasone lowered 28-day mortality to 22.9% versus 25.7% with usual care.", "exactly the holding sentence");
  assert.ok(!passage.includes("Conclusion notes"), "no tail sentences");

  const listSrc = "Give fluids first. Apixaban: 5 mg twice daily; Rivaroxaban: 15 mg twice daily for 21 days; Warfarin: 5 mg daily. Monitor for bleeding.";
  const item = extractQuotePassage(listSrc, "Rivaroxaban: 15 mg twice daily");
  assert.match(item, /Rivaroxaban: 15 mg twice daily/);
  assert.ok(!/Apixaban/.test(item) && !/Warfarin/.test(item), "only the rivaroxaban item, not the whole run-together list: " + item);
});

test("/cite references: at most 3 passages per source, no overlapping sentences, most-used passage first", async () => {
  const sents = [
    "Alpha therapy reduced events in the first cohort analysis.",
    "Bravo therapy lowered mortality in the second cohort analysis.",
    "Gamma therapy improved recovery in the third cohort analysis.",
    "Delta therapy shortened stay in the fourth cohort analysis.",
    "Echo therapy cut complications in the fifth cohort analysis."
  ];
  const pkg = { grounding: [{ diseaseId: "x", name: "Cohort conditions", knowledge: [
    { section: "management", text: sents.join(" "), source: { ref: "StewardMD clinical protocol" } }
  ] }] };
  const needles = ["Bravo therapy lowered mortality", "Alpha therapy reduced events", "Alpha therapy reduced events", "Gamma therapy improved recovery", "Delta therapy shortened stay"];
  const answer = needles.map((n) => n + " in practice.").join("\n");
  const { data } = await callCite({
    pkg, answer, question: "cohort therapies", topic: "Cohort conditions", cite2: 1,
    judgeReply: (n, user) => ({
      r: needles.map((needle, i) => {
        const row = supportedRow(user, needle, i + 1);
        assert.ok(row, "quote source present for " + needle);
        return row;
      })
    })
  });
  assert.equal(data.ok, true);
  assert.equal(data.proofSources.length, 1);
  const passages = data.proofSources[0].passages;
  assert.ok(passages.length <= 3, "at most 3 passages per source, got " + passages.length);
  assert.match(passages[0].text, /Alpha therapy/, "most-used passage (Alpha x2) first");
  const seenSentences = new Set();
  passages.forEach((p) => {
    assert.ok(sentenceCountOf(p.text) <= 2, "at most 2 sentences per passage: " + p.text);
    splitSourceItems(p.text).forEach((item) => {
      assert.ok(!seenSentences.has(item), "no overlapping/repeated block: " + item);
      seenSentences.add(item);
    });
  });
});

/* ---------- 6. Evidence strength ---------- */

test("evidenceStrength: KB passage naming NICE/JBDS (capitals only) counts as Guideline with year; lowercase never counts", () => {
  assert.deepEqual(
    evidenceStrength({ title: "StewardMD Knowledge Base", kind: "kb", text: "Per NICE NG185 (2021), fluids should be..." }),
    { level: 1, label: "Guideline", detail: "NICE 2021" }
  );
  const jbds = evidenceStrength({ title: "StewardMD Knowledge Base", kind: "protocol", refs: ["JBDS-IP guideline 2023"] });
  assert.equal(jbds.label, "Guideline");
  assert.equal(jbds.detail, "JBDS 2023");
  assert.deepEqual(
    evidenceStrength({ title: "StewardMD Knowledge Base", kind: "kb", text: "a nice summary of care" }),
    { level: null, label: "StewardMD Knowledge Base" },
    "lowercase nice is not a guideline body"
  );
  const ans = answerStrength({
    sentences: [{ text: "A", sources: [1], supported: true }, { text: "B", sources: [2], supported: true }, { text: "C", sources: [3], supported: true }],
    sources: [
      { id: 1, title: "StewardMD Knowledge Base", kind: "kb", text: "NICE guidance 2021 applies here." },
      { id: 2, title: "StewardMD Knowledge Base", kind: "kb", text: "NICE guidance applies here too." },
      { id: 3, title: "Meta paper", pubtype: "Meta-Analysis" }
    ]
  });
  assert.deepEqual(ans.counts, { Guideline: 2, "Meta-analysis": 1 });
  assert.equal(ans.label, "Guideline");
});

test("client: Best evidence line shows counts Guideline (2), Meta-analysis (1); badge text passes through", () => {
  const html = Proof.renderBestEvidenceHTML({ label: "Guideline", counts: { Guideline: 2, "Meta-analysis": 1 } });
  const text = html.replace(/<[^>]+>/g, " ");
  assert.ok(text.includes("Best evidence: Guideline (2), Meta-analysis (1)"), text);
});

/* ---------- 7. Papers ---------- */

test("buildEvidenceQuery minYear: last-10-years window reaches both PubMed and Europe PMC queries", () => {
  assert.equal(last10YearMinYear(new Date("2026-06-01T00:00:00Z")), 2016);
  const q = buildEvidenceQuery({ phrases: ["diabetic ketoacidosis"], focus: "management" }, undefined, 2016);
  assert.ok(q.pubmed.includes('"2016"[dp]'), q.pubmed);
  assert.ok(q.epmc.includes("PUB_YEAR:[2016 TO 3000]"), q.epmc);
  const legacy = buildEvidenceQuery({ phrases: ["diabetic ketoacidosis"], focus: "" }, undefined);
  assert.ok(legacy.pubmed.includes('"2013"[dp]'), "default window unchanged for non-cite2 callers");
});

test("fetchEvidencePapers KV cache: metadata only for 7 days, abstracts re-fetched by PMID, no second search", async () => {
  const store = new Map();
  const puts = [];
  const kv = {
    get: async (k) => (store.has(k) ? store.get(k) : null),
    put: async (k, v, opts) => { puts.push({ k, v, opts }); store.set(k, v); }
  };
  let searchCalls = 0, efetchCalls = 0;
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const url = String(u);
    if (url.includes("europepmc")) { searchCalls++; return new Response(JSON.stringify({ resultList: { result: [] } })); }
    if (url.includes("esearch")) { searchCalls++; return new Response(JSON.stringify({ esearchresult: { idlist: ["77"] } })); }
    if (url.includes("efetch")) {
      efetchCalls++;
      return new Response("<PubmedArticleSet>" + xmlArticle("77", "Diabetic ketoacidosis management guideline", "Diabetic ketoacidosis management evidence for fluids and insulin.") + "</PubmedArticleSet>");
    }
    return new Response("{}");
  };
  const opts = { kv, question: "DKA management", kbTopic: "Diabetic ketoacidosis", aliases: ["dka"], limit: 6, budgetMs: 5000, minYear: 2016 };
  try {
    const first = await fetchEvidencePapers({}, "diabetic ketoacidosis", opts);
    assert.ok(first.length >= 1 && first[0].abstract.includes("Diabetic ketoacidosis management"), "first call returns abstract");
    assert.equal(puts.length, 1, "one KV put");
    assert.equal(puts[0].opts.expirationTtl, 7 * 24 * 60 * 60, "7 day TTL");
    const stored = JSON.parse(puts[0].v);
    assert.ok(stored.papers[0].title && stored.papers[0].pmid && stored.papers[0].url, "titles/ids/links stored");
    assert.ok(!("abstract" in stored.papers[0]), "abstracts are NOT stored in KV");
    assert.equal(paperMetaOnly(first)[0].abstract, undefined);

    const searchesAfterFirst = searchCalls;
    const second = await fetchEvidencePapers({}, "diabetic ketoacidosis", opts);
    assert.equal(searchCalls, searchesAfterFirst, "KV hit: no new search calls");
    assert.ok(efetchCalls >= 2, "abstract re-fetched by PMID (edge-cached in prod)");
    assert.ok(second.length >= 1 && second[0].abstract.includes("evidence for fluids"), "second call still returns the abstract");
  } finally { globalThis.fetch = real; }
});

test("/cite: a paper arriving after writing joins as a second source for the sentence", async () => {
  const pkg = { grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", aliases: "dka ketoacidosis", knowledge: [
    { section: "management", text: "Fluids first in diabetic ketoacidosis resuscitation.", source: { ref: "StewardMD clinical protocol" } }
  ] }] };
  const paperImpl = async (u) => {
    if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: ["55"] } }));
    if (u.includes("efetch")) return new Response("<PubmedArticleSet>" + xmlArticle("55", "Diabetic ketoacidosis fluids meta-analysis", "Diabetic ketoacidosis fluids evidence shows balanced crystalloid improves outcomes.") + "</PubmedArticleSet>");
    return new Response("{}");
  };
  const { data } = await callCite({
    pkg, answer: "Balanced crystalloid fluids improve outcomes in diabetic ketoacidosis.", question: "DKA fluids", topic: "Diabetic ketoacidosis", cite2: 1, paperImpl,
    judgeReply: (n, user) => {
      // Job N: papers no longer join the first check; the separate small second
      // call adds the paper as the second source.
      if (n === 1) {
        const kbRow = supportedRow(user, "Fluids first in diabetic ketoacidosis", 1);
        assert.ok(kbRow, "KB present in first judge call: " + user.slice(0, 400));
        assert.ok(!/balanced crystalloid improves outcomes/i.test(user), "no paper text in the first check");
        return { r: [kbRow] };
      }
      const paperRow = supportedRow(user, "balanced crystalloid improves outcomes", 1);
      assert.ok(paperRow, "paper present in the second-source call: " + user.slice(0, 400));
      return { r: [paperRow] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(data.sentences[0].supported, true);
  assert.equal(data.sentences[0].sources.length, 2, "two sources for the sentence");
  const titles = data.proofSources.map((s) => s.title);
  assert.ok(titles.some((t) => t.includes("meta-analysis")), "paper in references: " + titles.join(" | "));
});

/* ---------- 8. Timings + payload gating ---------- */

test("/cite payload: conflicts + timings only under cite2; flag off adds nothing", async () => {
  const pkg = { grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", knowledge: [
    { section: "management", text: "Check potassium before insulin in diabetic ketoacidosis.", source: { ref: "StewardMD clinical protocol" } }
  ] }] };
  const answer = "Withhold potassium if K⁺ >5.5 mmol/L.\nK⁺ >5.0 mmol/L: no potassium.";
  const judgeReply = (n, user) => ({ r: [] });
  const on = await callCite({ pkg, answer, question: "DKA potassium", topic: "Diabetic ketoacidosis", cite2: 1, judgeReply });
  assert.equal(on.data.ok, true);
  assert.ok(Array.isArray(on.data.conflicts) && on.data.conflicts.length === 1, JSON.stringify(on.data.conflicts));
  assert.equal(on.data.conflicts[0].message, "Two different limits are given for potassium. Check your local protocol.");
  assert.equal(typeof on.data.timings.papersMs, "number");
  assert.equal(typeof on.data.timings.judgeMs, "number");
  assert.equal(typeof on.data.timings.totalMs, "number");

  const off = await callCite({ pkg, answer, question: "DKA potassium", topic: "Diabetic ketoacidosis", cite2: undefined, judgeReply });
  assert.equal(off.data.ok, true);
  assert.equal(off.data.conflicts, undefined, "no conflicts field when cite2 off");
  assert.equal(off.data.timings, undefined, "no timings field when cite2 off");
});

test("client: contradiction banner renders the exact top message; empty list renders nothing", () => {
  const html = Proof.renderContradictionHTML([{ measure: "potassium", message: "Two different limits are given for potassium. Check your local protocol." }]);
  assert.ok(html.includes("Two different limits are given for potassium. Check your local protocol."));
  assert.ok(html.includes("maik-proof-contradiction"));
  assert.equal(Proof.renderContradictionHTML([]), "");
  assert.equal(Proof.renderContradictionHTML(null), "");
});

test("e2e script prints per-stage timings (first word, full answer, papers, check)", () => {
  const script = readFileSync(new URL("../scripts/maik-online-e2e.mjs", import.meta.url), "utf8");
  for (const needle of ["firstWordMs", "fullAnswerMs", "papersMs", "judgeMs", "checkMs", "postStreamExplain", "numbersAfterLastWordMs", "lastWordToNumbersMs"]) {
    assert.ok(script.includes(needle), "e2e script mentions " + needle);
  }
});

/* ---------- Job L follow-up: live stream danger-first + per-section checking ---------- */

function feedChunks(filter, text, size) {
  let out = "";
  for (let i = 0; i < text.length; i += size) out += filter.push(text.slice(i, i + size));
  return out + filter.flush();
}

test("splitAnswerSections + danger streaming filter: late Danger swaps ahead of held Answer under arbitrary chunking", () => {
  const md = ["Assumed: adult.", "", "### Answer", "Give fluids first in care.", "", "### Danger signs", "- Worsening now.", "", "### Steps", "Monitor hourly.", ""].join("\n");
  const secs = splitAnswerSections(md);
  assert.deepEqual(secs.map((s) => s.kind), ["preamble", "answer", "danger", "steps"]);
  const out = feedChunks(createDangerFirstFilter({ emergency: true }), md, 7);
  assert.ok(out.indexOf("### Danger signs") < out.indexOf("### Answer"), "danger emitted first:\n" + out);
  assert.ok(out.includes("Give fluids first in care.") && out.includes("Monitor hourly."), "no content lost");
  assert.ok(out.indexOf("Assumed:") < out.indexOf("### Danger signs"), "preamble stays on top");
});

test("danger streaming filter: emergency insert when no Danger arrives; non-emergency never inserts", () => {
  const md = "Assumed: adult.\n\n### Answer\nGive fluids.\n\n### Steps\nMonitor.\n";
  const em = feedChunks(createDangerFirstFilter({ emergency: true }), md, 5);
  assert.ok(em.indexOf("### Danger signs") < em.indexOf("### Answer"), em);
  assert.match(em, /Escalate urgently/);
  const plain = feedChunks(createDangerFirstFilter({ emergency: false }), md, 5);
  assert.ok(!plain.includes("Danger signs"), "no insert when not emergency: " + plain);
  assert.ok(plain.includes("Give fluids.") && plain.includes("Monitor."), "content preserved");
});

const LIVE_SENTS = {
  answer: [
    "Start balanced fluids at once for resuscitation in diabetic ketoacidosis care.",
    "Check venous gas and capillary ketones before the insulin infusion starts.",
    "Replace potassium cautiously once urine output is established and levels fall.",
    "Run fixed rate insulin after fluids and potassium checks are complete.",
    "Add dextrose when glucose falls below the safe threshold during infusion.",
    "Reassess hydration and breathing at frequent intervals during treatment."
  ],
  danger: [
    "Watch for deep rapid breathing and reduced consciousness during resuscitation.",
    "Escalate immediately for severe dehydration or a falling level of consciousness."
  ],
  steps: [
    "Measure capillary glucose hourly while the infusion is running.",
    "Measure blood ketones hourly until they have cleared fully.",
    "Check electrolytes and venous pH at regular intervals during care.",
    "Record fluid balance and urine output every hour on the chart.",
    "Search for infection as the precipitant whenever DKA presents acutely.",
    "Plan the switch to subcutaneous insulin once ketones have resolved."
  ],
  donot: [
    "Do not stop the insulin infusion while ketones remain raised.",
    "Do not give potassium as a rapid intravenous bolus push.",
    "Do not delay fluids while waiting for every laboratory result.",
    "Do not use bicarbonate routinely in diabetic ketoacidosis care.",
    "Do not miss euglycaemic presentations in patients on SGLT2 inhibitors.",
    "Do not discharge until eating and drinking normally again."
  ]
};
const LIVE_MD = [
  "Assumed: adult, normal renal function.",
  "",
  "### Answer",
  ...LIVE_SENTS.answer,
  "",
  "### Danger signs",
  ...LIVE_SENTS.danger.map((s) => "- " + s),
  "",
  "### Steps",
  ...LIVE_SENTS.steps.map((s, i) => (i + 1) + ". " + s),
  "",
  "### Do not",
  ...LIVE_SENTS.donot.map((s) => "- " + s),
  ""
].join("\n");
const LIVE_CHUNKS = [
  "Assumed: adult, normal renal function.\n\n### Answer\n" + LIVE_SENTS.answer.slice(0, 3).join("\n") + "\n",
  LIVE_SENTS.answer.slice(3).join("\n") + "\n\n### Danger signs\n",
  LIVE_SENTS.danger.map((s) => "- " + s).join("\n") + "\n\n### Steps\n",
  LIVE_SENTS.steps.slice(0, 3).map((s, i) => (i + 1) + ". " + s).join("\n") + "\n",
  LIVE_SENTS.steps.slice(3).map((s, i) => (i + 4) + ". " + s).join("\n") + "\n\n### Do not\n",
  LIVE_SENTS.donot.map((s) => "- " + s).join("\n") + "\n"
];

async function callExplainLive({ cite2 }) {
  const judgeCalls = [];
  const chunkTimes = [];
  const real = globalThis.fetch;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }));
    if (u.includes("eutils.ncbi")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response("<PubmedArticleSet></PubmedArticleSet>");
    }
    if (u.includes("streamGenerateContent")) {
      let idx = 0;
      const body = new ReadableStream({
        async pull(c) {
          if (idx >= LIVE_CHUNKS.length) { c.close(); return; }
          await sleep(150);
          const frame = "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: LIVE_CHUNKS[idx] }] } }] }) + "\r\n\r\n";
          idx++;
          chunkTimes.push(Date.now());
          c.enqueue(new TextEncoder().encode(frame));
        }
      });
      return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    if (u.includes("generateContent")) {
      const body = JSON.parse(init.body);
      const raw = JSON.stringify(body);
      if (raw.includes("check citations")) {
        const user = body.contents[0].parts[0].text;
        const srcs = judgeSourcesOf(user);
        const sentBlock = /SENTENCES\n([\s\S]*)$/.exec(user)[1];
        const n = splitAnswerSections("").length && sentBlock.split("\n").filter((l) => /^\d+\./.test(l.trim())).length;
        judgeCalls.push({ t: Date.now(), sentences: n });
        const q = srcs.length ? srcs[0].text.replace(/\s+/g, " ").trim().slice(0, 60) : "";
        const rows = [];
        for (let i = 1; i <= n; i++) rows.push({ i, s: 1, q, v: "supported" });
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ r: rows }) }] } }] }));
      }
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    }
    return new Response("{}");
  };
  const pkg = {
    question: "DKA fluids insulin potassium",
    grounding: [{ diseaseId: "dka", name: "Diabetic ketoacidosis", aliases: "dka ketoacidosis", knowledge: [
      { section: "management", text: "Diabetic ketoacidosis fluids insulin potassium protocol care guidance for adults.", source: { ref: "StewardMD clinical protocol" } }
    ] }]
  };
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain?stream=1", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "text/event-stream", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobl-live" }, body: JSON.stringify({ package: pkg, depth: "concise", cite2 }) }),
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1", MAIK_LIVE_STREAM: "1" },
      params: { path: ["explain"] }, waitUntil: () => {}
    });
    const raw = await res.text();
    let deltas = "", doneEv = null;
    raw.split("\n").forEach((line) => {
      if (!line.startsWith("data:")) return;
      let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch { return; }
      if (ev && ev.delta) deltas += ev.delta;
      if (ev && ev.done) doneEv = ev;
    });
    return { deltas, doneEv, judgeCalls, chunkTimes, status: res.status };
  } finally { globalThis.fetch = real; }
}

test("live cite2 stream: Danger signs emitted before Answer even though the model wrote Answer first", async () => {
  const { deltas, doneEv, status } = await callExplainLive({ cite2: 1 });
  assert.equal(status, 200);
  assert.ok(deltas.indexOf("### Danger signs") > -1 && deltas.indexOf("### Danger signs") < deltas.indexOf("### Answer"), "danger first in emitted deltas:\n" + deltas.slice(0, 600));
  assert.ok(deltas.includes("Watch for deep rapid breathing"), "danger content preserved");
  assert.ok(doneEv && doneEv.cite2Proof === true, "done event carries cite2Proof: " + JSON.stringify(doneEv).slice(0, 300));
});

test("live cite2 stream: checking starts per section mid-stream; numbers ride the done event within 3s of the last word", async () => {
  const { doneEv, judgeCalls, chunkTimes } = await callExplainLive({ cite2: 1 });
  assert.ok(doneEv && doneEv.cite2Proof === true);
  assert.ok(judgeCalls.length >= 2, "judge parts ran: " + judgeCalls.length);
  assert.ok(judgeCalls[0].t < chunkTimes[chunkTimes.length - 1], "first judge part started (" + judgeCalls[0].t + ") before the last upstream chunk (" + chunkTimes[chunkTimes.length - 1] + ")");
  assert.ok(judgeCalls.length <= 5, "judge calls within today's binary-halves baseline (4 for 20 statements) plus one: " + judgeCalls.length);
  assert.equal(doneEv.sentences.length, 20, "all statements judged: " + doneEv.sentences.length);
  assert.ok(doneEv.sentences.every((s) => s.supported), "every statement sourced in the done payload");
  assert.equal(typeof doneEv.timings.lastWordToNumbersMs, "number");
  assert.ok(doneEv.timings.lastWordToNumbersMs < 3000, "numbers within 3s after last word: " + doneEv.timings.lastWordToNumbersMs + "ms");
  assert.ok(doneEv.timings.parts >= 2, "parts started during stream + final: " + doneEv.timings.parts);
});

test("live stream without cite2: model order preserved, no judge proof, no judge calls (flag off = no change)", async () => {
  const { deltas, doneEv, judgeCalls } = await callExplainLive({ cite2: undefined });
  assert.ok(deltas.indexOf("### Answer") < deltas.indexOf("### Danger signs"), "flag off keeps model order");
  assert.ok(!doneEv || !doneEv.cite2Proof, "no cite2Proof on done");
  assert.equal(judgeCalls.length, 0, "no judge calls when cite2 off");
});

test("client wiring: reasoning passes cite2Proof/strength/conflicts through; home applies live proof without a second /cite post", () => {
  const reasoning = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
  assert.ok(reasoning.includes("sawCite2Proof") && reasoning.includes("cite2Proof: sawCite2Proof || undefined"), "XHR stream handler passes cite2Proof");
  assert.ok(reasoning.includes("sawCite2Proof2"), "fetch stream handler passes cite2Proof");
  const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  assert.ok(home.includes("r.cite2Proof && Array.isArray(r.sentences)"), "home applies live proof directly");
  assert.ok(home.includes('SMD_AI.cite({ answer: md, question: question, topic: _cTopic, package: pkg, stage: "first", pickedProtocols:'), "fallback /cite post (staged, Job N; Job P picked ids echoed) only when no live proof");
});

