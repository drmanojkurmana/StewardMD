/* test/maik-cite2-job-m.test.mjs — Job M (sourced answer first, general knowledge apart), stubbed fetch:
 * 1) monograph shards built from worker/data/gold, ASSETS load, fields per question,
 *    /explain + /cite monograph sources, Drug label badge never Guideline
 * 2) two-part answer: ### Not in our sources uncounted/unmarked unless it carries a dose
 * 3) not statements: closing doctor question, lead-ins ending ":", "One of:" lines
 * 4) same check same result: sorted statements, ≤8 relevant sources (cited always in), re-check once
 * Flag off (no cite2): no monograph source in /explain, prompt rule absent.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const rootDir = fileURLToPath(new URL("../", import.meta.url)).replace(/\/?$/, "/");
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { splitCited, evidenceStrength, textHasDose } = await import(new URL("../functions/_maik_cite.js", import.meta.url));
const { selectJudgeSources, judgeSourceKey } = await import(new URL("../functions/_maik_judge.js", import.meta.url));
const { findMonographs, loadMonographShard, fieldsForQuestion, selectMonoFacts, monographTitle } = await import(new URL("../functions/_maik_monographs.js", import.meta.url));
const { buildMonographShards, serializeShard } = await import(new URL("../scripts/build-monograph-shards.mjs", import.meta.url));
const Proof = require("../maik-proof.js");

const shardA = readFileSync(new URL("../kb/dist/monographs/A.json", import.meta.url), "utf8");
const shardL = readFileSync(new URL("../kb/dist/monographs/L.json", import.meta.url), "utf8");
function assetsStub(hits) {
  return { fetch: async (req) => {
    const url = String(req.url);
    if (hits) hits.push(url);
    if (url.includes("/monographs/A.json")) return new Response(shardA, { status: 200, headers: { "Content-Type": "application/json" } });
    if (url.includes("/monographs/L.json")) return new Response(shardL, { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response("nope", { status: 404 });
  } };
}

/* ---------- 1. Monograph shards + loader ---------- */

test("monograph shards reproduce worker/data/gold byte for byte (24 letters, 1554 drugs)", async () => {
  const shards = await buildMonographShards(rootDir);
  assert.equal(shards.size, 24, "one file per first letter present");
  let drugs = 0;
  for (const [letter, shard] of shards) {
    const onDisk = readFileSync(new URL("../kb/dist/monographs/" + letter + ".json", import.meta.url), "utf8");
    assert.equal(serializeShard(shard), onDisk, letter + ".json rebuild equals file");
    drugs += shard.drugs.length;
  }
  assert.equal(drugs, 1554);
  const a = shards.get("A");
  const api = a.drugs.find((d) => d.n === "Apixaban");
  assert.ok(api, "Apixaban monograph present");
  assert.ok(api.facts.some((f) => f[0].startsWith("missed")), "missed field copied");
  assert.ok(api.facts.some((f) => f[1].includes("do not double the dose")), "missed wording verbatim");
  assert.deepEqual(api.refs[0][0].includes("FDA"), true, "refs kept as given");
});

test("loadMonographShard via stubbed ASSETS: only the needed shard, cached per isolate", async () => {
  const hits = [];
  const env = { ASSETS: assetsStub(hits) };
  const found = await findMonographs(env, ["apixaban", "levetiracetam", "notarealdrugzz"]);
  assert.deepEqual(found.map((x) => x.mono.name), ["Apixaban", "Levetiracetam"]);
  assert.ok(hits.length >= 2 && hits.every((u) => u.includes("/kb/dist/monographs/")), "shard urls: " + hits.join(","));
  const again = await loadMonographShard(env, "A");
  assert.ok(again && again.length > 50);
  assert.equal(hits.filter((u) => u.includes("/A.json")).length, 1, "second load from memory");
  assert.equal(found[0].mono.official, true, "FDA refs -> official label");
  assert.equal(monographTitle(found[0].mono.name), "Apixaban monograph (StewardMD Drugs Database)");
});

test("fieldsForQuestion: dose question gets the dose field set; missed/surgery pick theirs", () => {
  assert.deepEqual(fieldsForQuestion("apixaban dose in AF"), ["dosage", "contra", "renal", "hepatic", "interactions", "missed"]);
  assert.ok(fieldsForQuestion("what if a dose is missed").includes("missed"));
  const surg = fieldsForQuestion("holding apixaban before surgery");
  assert.ok(surg.includes("admin") && surg.includes("contra"), "surgery: " + surg.join(","));
  assert.ok(fieldsForQuestion("UTI in pregnancy").includes("preg"));
});

test("selectMonoFacts: at most 8, missed fact included for a missed-dose statement", async () => {
  const found = await findMonographs({ ASSETS: assetsStub(null) }, ["apixaban"]);
  const facts = selectMonoFacts(found[0].mono, "If a dose of apixaban is missed, take it as soon as possible on the same day", { cap: 8 });
  assert.ok(facts.length <= 8);
  const missed = facts.find((f) => f.f === "missed");
  assert.ok(missed, "missed fact selected: " + facts.map((f) => f.f).join(","));
  assert.match(missed.t, /do not double the dose/);
});

test("evidenceStrength: monograph is Drug label only with official refs, never Guideline", () => {
  assert.deepEqual(
    evidenceStrength({ title: "Apixaban monograph (StewardMD Drugs Database)", kind: "monograph", refs: [["FDA Label - Apixaban (openFDA)", "https://x"]] }),
    { level: null, label: "Drug label" });
  assert.equal(evidenceStrength({ title: "X monograph (StewardMD Drugs Database)", kind: "monograph", refs: [["Some textbook reference", "https://x"]] }).label, "StewardMD Knowledge Base");
  assert.notEqual(evidenceStrength({ title: "X monograph (StewardMD Drugs Database)", kind: "monograph", refs: [["NICE guideline summary", "https://x"]] }).label, "Guideline");
  assert.equal(textHasDose("Apixaban 5 mg twice daily"), true);
  assert.equal(textHasDose("Take it as soon as possible the same day"), false);
});

test("monograph shards stay out of the phone bundle", () => {
  const buildSh = readFileSync(new URL("../scripts/build-www.sh", import.meta.url), "utf8");
  assert.ok(!buildSh.includes("dist/monographs"), "build-www.sh never copies kb/dist/monographs");
  const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  assert.ok(!home.includes("dist/monographs"), "home.js never references the server shards");
});

/* ---------- 2+3. Two-part split + not statements ---------- */

test("splitCited: Not in our sources section tags its units", () => {
  const md = [
    "### Answer",
    "Apixaban is a factor Xa inhibitor [1].",
    "",
    "### Not in our sources",
    "- Local clinic stock may differ this week.",
    "- Review the renal dose again at follow-up."
  ].join("\n");
  const units = splitCited(md);
  assert.equal(units.length, 3);
  assert.equal(units[0].section, "Answer");
  assert.equal(units[1].section, "Not in our sources");
  assert.equal(units[2].section, "Not in our sources");
});

test("splitCited: closing doctor question, One of: line and colon lead-in are not statements", () => {
  const md = [
    "### Answer",
    "Give aspirin 300 mg orally as a loading dose [1].",
    "Give the following maintenance doses:",
    "- Aspirin 75 mg once daily.",
    "One of:",
    "- Clopidogrel 75 mg once daily.",
    "Do you want the renal dosing detail as well?"
  ].join("\n");
  const units = splitCited(md);
  assert.ok(units.every((u) => !/do you want/i.test(u.text)), "closing question dropped: " + JSON.stringify(units.map((u) => u.text)));
  assert.ok(units.every((u) => !/^one of/i.test(u.text)), "One of: line dropped");
  assert.ok(units.every((u) => !/:$/.test(u.text)), "no lead-in ending in colon is a unit");
  assert.ok(units.length >= 3, "kept statements + list items: " + units.map((u) => u.text).join(" | "));
});

/* ---------- 4. Deterministic judge selection ---------- */

test("selectJudgeSources: at most 8, cited always in, same pick whatever the input order", () => {
  const mk = (i, extra) => ({ title: "Source " + i, text: "Filling text number " + i + " about topic " + i + ". " + (extra || "") });
  const sources = [];
  for (let i = 1; i <= 12; i++) sources.push(mk(i, i === 3 ? "Apixaban dose warfarin bleeding." : "Unrelated ward notes filler."));
  const sents = [{ text: "Give apixaban 5 mg twice daily.", cites: [12] }];
  const a = selectJudgeSources(sources, sents, 8);
  assert.ok(a.sources.length <= 8, "at most 8 sources");
  assert.ok(a.sources.includes(sources[11]), "cited source always included even when irrelevant");
  assert.ok(a.sources.includes(sources[2]), "drug-sharing source included");
  const shuffled = sources.slice().reverse();
  const b = selectJudgeSources(shuffled, [{ text: "Give apixaban 5 mg twice daily.", cites: [1] }], 8);
  assert.deepEqual(b.sources.map(judgeSourceKey), a.sources.map(judgeSourceKey), "fixed order regardless of arrival order");
});

/* ---------- stubbed /explain + /cite helpers ---------- */

function judgeSourcesOf(user) {
  const m = /<<<BEGIN UNTRUSTED>>>\n([\s\S]*?)\n<<<END UNTRUSTED>>>/.exec(user || "");
  const block = m ? m[1] : "";
  return block.split(/\n(?=\[\d+\] )/g).map((part) => {
    const mm = /^\[(\d+)\] ([\s\S]*)$/.exec(part.trim());
    return mm ? { n: Number(mm[1]), text: mm[2] } : null;
  }).filter(Boolean);
}
function judgeSentencesOf(user) {
  const m = /SENTENCES\n([\s\S]*)$/.exec(user || "");
  if (!m) return [];
  return m[1].split("\n").map((line) => {
    const mm = /^(\d+)\.\s+(.*)$/.exec(line.trim());
    return mm ? { i: Number(mm[1]), text: mm[2] } : null;
  }).filter(Boolean);
}
function supportedRowFor(user, sentNeedle, quoteNeedle) {
  const sent = judgeSentencesOf(user).find((s) => s.text.toLowerCase().includes(sentNeedle.toLowerCase()));
  const hit = judgeSourcesOf(user).find((s) => s.text.toLowerCase().includes(quoteNeedle.toLowerCase()));
  if (!sent || !hit) return null;
  return { i: sent.i, s: hit.n, q: quoteNeedle, v: "supported" };
}
async function callCiteM({ pkg, answer, question, topic, judgeReply, cite2 }) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }));
    if (u.includes("eutils.ncbi")) {
      if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
      return new Response("<PubmedArticleSet></PubmedArticleSet>");
    }
    if (u.includes("api.runware.ai")) {
      const user = JSON.parse(init.body).messages[1].content;
      calls.push(user);
      const content = judgeReply(calls.length, user);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }] }));
    }
    return new Response("{}");
  };
  try {
    const res = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/cite", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobm" }, body: JSON.stringify({ answer, question, topic, cite2, package: pkg }) }),
      env: { AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1", ASSETS: assetsStub(null) },
      params: { path: ["cite"] }, waitUntil: () => {}
    });
    return { data: await res.json(), calls };
  } finally { globalThis.fetch = real; }
}
async function explainPromptM(body) {
  let sent = "";
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.indexOf("europepmc") >= 0) return new Response(JSON.stringify({ resultList: { result: [] } }));
    if (url.indexOf("eutils.ncbi") >= 0) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
    if (url.indexOf("generateContent") >= 0) {
      sent = JSON.stringify(JSON.parse(init.body));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    }
    return new Response("{}");
  };
  try {
    const r = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-jobm2" }, body: JSON.stringify(body) }),
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1", ASSETS: assetsStub(null) },
      params: { path: ["explain"] }, waitUntil: () => {}
    });
    await r.text();
  } finally { globalThis.fetch = real; }
  return sent;
}

test("/explain cite2 on: apixaban monograph joins the numbered sources; flag off: absent", async () => {
  const pkg = {
    question: "apixaban dose in AF",
    grounding: [{ diseaseId: "atrial_fibrillation", name: "Atrial fibrillation", knowledge: [
      { section: "management", text: "AF stroke prevention needs anticoagulation assessment.", source: { ref: "StewardMD management protocol" } }
    ] }]
  };
  const on = await explainPromptM(Object.assign({}, { package: pkg, depth: "concise" }, { cite2: 1 }));
  assert.ok(on.includes("Apixaban monograph (StewardMD Drugs Database)"), "monograph source title in prompt");
  assert.ok(on.includes("5 mg twice daily"), "dosage fact reached the prompt");
  assert.ok(on.includes("do not double the dose"), "missed fact reached the prompt (dose field set)");
  const off = await explainPromptM({ package: pkg, depth: "concise" });
  assert.ok(!off.includes("monograph (StewardMD Drugs Database)"), "flag off: no monograph source");
});

test("/cite: unsourced missed-dose statement is sourced from the monograph on the one re-check", async () => {
  const pkg = { grounding: [{ diseaseId: "atrial_fibrillation", name: "Atrial fibrillation", knowledge: [
    { section: "overview", text: "Atrial fibrillation is an irregularly irregular pulse condition.", source: { ref: "StewardMD notes" } }
  ] }] };
  const answer = "If a dose of apixaban is missed, take it as soon as possible on the same day and do not double the dose.";
  const { data, calls } = await callCiteM({
    pkg, answer, question: "apixaban missed dose", topic: "Atrial fibrillation", cite2: 1,
    judgeReply: (n, user) => {
      if (n === 1) return { r: [{ i: 1, s: 1, q: "", v: "not_stated" }] };
      const row = supportedRowFor(user, "apixaban is missed", "take it as soon as possible on the same day");
      assert.ok(row, "monograph missed fact reached the re-judge: " + user.slice(0, 600));
      return { r: [row] };
    }
  });
  assert.equal(data.ok, true);
  assert.equal(calls.length, 2, "first pass + exactly one re-check, got " + calls.length);
  assert.equal(data.sentences[0].supported, true, "statement sourced from the monograph");
  assert.equal(data.sentences[0].warn, false);
  const mono = (data.proofSources || []).find((s) => s.title.includes("monograph"));
  assert.ok(mono, "monograph proof source present: " + JSON.stringify(data.proofSources));
  assert.equal(mono.strength, "Drug label", "official refs badge, never Guideline");
  assert.ok(Array.isArray(mono.refs) && mono.refs[0][0].includes("FDA"), "refs shown as given");
});

test("/cite: Not in our sources lines are general (uncounted, unmarked) unless they carry a dose", async () => {
  const pkg = { grounding: [{ diseaseId: "atrial_fibrillation", name: "Atrial fibrillation", knowledge: [
    { section: "management", text: "KB_QUOTE anticoagulation assessment guides stroke prevention in atrial fibrillation.", source: { ref: "StewardMD management protocol" } }
  ] }] };
  const answer = [
    "### Answer",
    "Anticoagulation assessment guides stroke prevention in atrial fibrillation.",
    "",
    "### Not in our sources",
    "- Clinic stock of the tablets may vary this week.",
    "- Apixaban 5 mg twice daily was usually enough last month."
  ].join("\n");
  const { data } = await callCiteM({
    pkg, answer, question: "apixaban dose in AF", topic: "Atrial fibrillation", cite2: 1,
    judgeReply: (n, user) => {
      assert.ok(judgeSourcesOf(user).length <= 8, "judge call sees at most 8 sources");
      const row = supportedRowFor(user, "Anticoagulation assessment guides", "KB_QUOTE anticoagulation assessment");
      return { r: row ? [row] : [] };
    }
  });
  assert.equal(data.ok, true, JSON.stringify(data));
  assert.equal(data.sentences[0].supported, true);
  const general = data.sentences.filter((s) => s.status === "general");
  assert.equal(general.length, 2, "both Not in our sources lines are general: " + JSON.stringify(data.sentences));
  assert.equal(general[0].warn, false, "plain general line: no amber mark");
  assert.equal(general[1].warn, true, "general line carrying a dose keeps the amber mark");
});

/* ---------- client display ---------- */

test("client: Not in our sources shows last with the general-knowledge line; coverage excludes it", () => {
  const md = "### Not in our sources\n- Clinic stock may vary.\n\n### Answer\nAnticoagulation assessment guides care.";
  const parsed = Proof.parseClinicalStructure(md, { dangerFirst: true });
  assert.equal(parsed.sections[parsed.sections.length - 1].kind, "general", "general section last");
  const html = Proof.renderStructuredHTML(md, (x) => "<p>" + x + "</p>", { dangerFirst: true });
  assert.ok(html.includes("From general knowledge. Check before use."), "quiet line rendered");
  assert.ok(html.indexOf("From general knowledge") > html.indexOf("Anticoagulation assessment guides") || html.indexOf("maik-sec--general") > html.indexOf("maik-sec--answer"), "general section after Answer: " + html.slice(0, 400));
  const cov = Proof.computeCoverage([
    { text: "A", supported: true },
    { text: "B", supported: false, status: "general", warn: false },
    { text: "C", supported: false, status: "general", warn: true }
  ]);
  assert.equal(cov.total, 2, "general non-dose line not counted; dose line counts");
  assert.equal(cov.supported, 1);
});
