/* test/maik-cite-route.test.mjs — route + client helper tests for /api/ai/cite and smd_maik_cite2 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { sourceTitle } = await import(new URL("../functions/_maik_proof.js", import.meta.url));
const ProofFlags = require("../maik-proof-flags.js");
const MaiKProof = require("../maik-proof.js");

function makeKv() {
  const map = new Map();
  return {
    map,
    async get(key, type) {
      const v = map.get(key);
      if (v === undefined) return null;
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(key, value) {
      map.set(key, String(value));
    },
    async delete(key) {
      map.delete(key);
    }
  };
}

function xmlArticle({ pmid, title, abstract, journal = "Lancet", year = "2024", pubtype = "Practice Guideline" }) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID>" +
    "<Article><Journal><ISOAbbreviation>" + journal + "</ISOAbbreviation></Journal>" +
    "<ArticleTitle>" + title + "</ArticleTitle>" +
    "<Abstract><AbstractText>" + abstract + "</AbstractText></Abstract>" +
    "<ArticleDate><Year>" + year + "</Year><Month>02</Month><Day>01</Day></ArticleDate>" +
    "<PublicationTypeList><PublicationType>" + pubtype + "</PublicationType></PublicationTypeList>" +
    "</Article></MedlineCitation></PubmedArticle>";
}

function xmlDoc(articles) {
  return "<?xml version=\"1.0\"?><PubmedArticleSet>" + articles.join("") + "</PubmedArticleSet>";
}

async function callCite(body, env, fetchImpl) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const req = new Request("https://stewardmd.in/api/ai/cite", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-cite" },
      body: JSON.stringify(body)
    });
    const res = await onRequest({
      request: req,
      env: Object.assign({ AI_PROVIDER: "runware", RUNWARE_API_KEY: "rw-test", APPCHECK_EMERGENCY_OFF: "1" }, env || {}),
      params: { path: ["cite"] },
      waitUntil: () => {}
    });
    return { status: res.status, data: await res.json() };
  } finally {
    globalThis.fetch = real;
  }
}

test("POST /api/ai/cite merges KB + stewardship + overlay + PubMed, renumbers 1..n, excludes whole abstracts, strips digits from PubMed", async () => {
  const kv = makeKv();
  const unusedTail = "UNUSED_ABSTRACT_TAIL_SENTINEL_998877";
  const filler = "Methodological background filler sentence regarding trial recruitment and ethics approvals. ".repeat(10);
  const pubmedUrls = [];
  let judgeReqBody = null;

  const pkg = {
    grounding: [{
      diseaseId: "sepsis",
      name: "Sepsis",
      knowledge: [{
        section: "harrison.pearl",
        text: "Measure serum lactate and obtain blood cultures before antimicrobials in suspected sepsis.",
        source: { ref: "Harrison 22e" }
      }]
    }],
    refs: {
      stewardship: [{
        title: "Hospital Antibiogram Stewardship",
        deescalation: "De-escalate empiric piperacillin-tazobactam once blood cultures return.",
        regimens: [{ drugs: [{ drug: "piperacillin-tazobactam", dose: "4.5 g", route: "IV", frequency: "q6h" }] }]
      }]
    },
    treatment: {
      overlayApplied: true,
      overlay: { title: "Local Ward Overlay", recommendation: "Use ceftriaxone 1 g IV twice daily for community sepsis." }
    }
  };

  const answer = [
    "2. **Initial Plan:**",
    "Measure serum lactate and obtain blood cultures before antimicrobials.",
    "De-escalate empiric piperacillin-tazobactam once cultures return.",
    "Use ceftriaxone 2 g IV daily for community sepsis.",
    "Norepinephrine is the first-line vasopressor in septic shock.",
    "Keep patients reassured about recovery timelines."
  ].join("\n");

  const { status, data } = await callCite(
    { answer, question: "45 year old man Mr Ramesh bed 12 septic shock management", topic: "septic shock 2024", package: pkg },
    { MAIK_KV: kv },
    async (url, init) => {
      const u = String(url);
      if (u.includes("eutils.ncbi.nlm.nih.gov") || u.includes("europepmc.org")) {
        pubmedUrls.push(decodeURIComponent(u));
        if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: ["777"] } }));
        if (u.includes("efetch")) {
          return new Response(xmlDoc([xmlArticle({
            pmid: "777",
            title: "Surviving Sepsis Campaign guideline",
            abstract: filler + "Norepinephrine is the first-line vasopressor in septic shock, targeting MAP 65 mmHg. " + filler + unusedTail + ".",
            journal: "Intensive Care Med",
            year: "2024",
            pubtype: "Practice Guideline"
          })]));
        }
        return new Response(JSON.stringify({ resultList: { result: [] } }));
      }
      if (u.includes("api.runware.ai")) {
        judgeReqBody = JSON.parse(init.body);
        const userText = judgeReqBody.messages[1].content;
        assert.ok(userText.includes("De-escalate empiric piperacillin-tazobactam"), "stewardship passed to judge");
        assert.ok(userText.includes("Use ceftriaxone 1 g IV twice daily"), "hospital overlay passed to judge");
        assert.ok(userText.includes("Norepinephrine is the first-line vasopressor"), "PubMed abstract passed to judge");
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                r: [
                  { i: 1, s: 1, q: "Measure serum lactate and obtain blood cultures", v: "supported" },
                  { i: 2, s: 2, q: "De-escalate empiric piperacillin-tazobactam once blood cultures return", v: "supported" },
                  { i: 3, s: 3, q: "Use ceftriaxone 1 g IV twice daily for community sepsis", v: "contradicted" },
                  { i: 4, s: 4, q: "Norepinephrine is the first-line vasopressor in septic shock", v: "supported" },
                  { i: 5, s: 0, q: "", v: "not_stated" }
                ]
              })
            },
            finish_reason: "stop"
          }],
          usage: { prompt_tokens: 400, completion_tokens: 120, total_tokens: 520 }
        }));
      }
      return new Response("{}");
    }
  );

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(judgeReqBody.model, "openai:gpt@6-luna");
  assert.equal(judgeReqBody.temperature, 0);
  assert.equal(judgeReqBody.reasoning_effort, "none");
  assert.deepEqual(judgeReqBody.response_format, { type: "json_object" });

  // PubMed request holds no patient names or digits from the question/topic.
  const searchUrls = pubmedUrls.filter((u) => u.includes("esearch") || u.includes("europepmc.org"));
  assert.ok(searchUrls.length >= 1);
  for (const su of searchUrls) {
    const qPart = (new URL(su)).searchParams.get("term") || (new URL(su)).searchParams.get("query") || "";
    assert.ok(!/\b(?:ramesh|bed|45|2024)\b/i.test(qPart), "PubMed query leaked digits or patient words: " + qPart);
  }

  // Heading "2. **Initial Plan:**" was dropped -> 5 claim sentences.
  assert.equal(data.sentences.length, 5);
  assert.equal(data.sentences[0].status, "cited");
  assert.deepEqual(data.sentences[0].sources, [1]);
  assert.equal(data.sentences[2].status, "conflict");
  assert.equal(data.sentences[2].warn, true);
  assert.equal(data.sentences[4].status, "uncited");
  assert.equal(data.sentences[4].warn, false);

  // Renumbered 1..n in order of first use, with KB real ref names preserved; a Harrison ref
  // shows its neutral sourceTitle name (Job K step 6), other named refs stay as they are.
  assert.deepEqual(data.proofSources.map((s) => s.id), [1, 2, 3, 4]);
  assert.equal(data.proofSources[0].title, "Harrison's Principles of Internal Medicine");   // real names (owner, 2026-12-27)
  assert.equal(data.proofSources[1].title, "Hospital Antibiogram Stewardship");
  assert.equal(data.proofSources[2].title, "Local Ward Overlay");
  assert.equal(data.proofSources[3].title, "Surviving Sepsis Campaign guideline");
  assert.equal(data.strength.label, "Guideline");

  // No whole abstract in reply or KV cache.
  const serialized = JSON.stringify(data);
  assert.ok(!serialized.includes(unusedTail), "unused abstract tail must not appear in reply");
  const citeKeys = Array.from(kv.map.keys()).filter((k) => k.startsWith("maik:cite:"));
  assert.equal(citeKeys.length, 1);
  assert.ok(!kv.map.get(citeKeys[0]).includes(unusedTail), "unused abstract tail must not appear in KV cache");

  // Does not consume a question count from maik daily module usage.
  const modKeys = Array.from(kv.map.keys()).filter((k) => k.includes(":maik:") || k.includes("module:maik"));
  assert.equal(modKeys.length, 0, "must not increment daily maik question count");
});

test("POST /api/ai/cite skips caching when patient context is present", async () => {
  const kv = makeKv();
  const { status, data } = await callCite(
    {
      answer: "Measure serum lactate in suspected sepsis.",
      question: "sepsis",
      topic: "sepsis",
      package: {
        history: [{ q: "earlier turn", a: "reply" }],
        grounding: [{ name: "Sepsis", knowledge: [{ text: "Measure serum lactate in suspected sepsis." }] }]
      }
    },
    { MAIK_KV: kv },
    async (url) => {
      if (String(url).includes("api.runware.ai")) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ r: [{ i: 1, s: 1, q: "Measure serum lactate in suspected sepsis", v: "supported" }] }) }, finish_reason: "stop" }]
        }));
      }
      return new Response("{}");
    }
  );
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(Array.from(kv.map.keys()).filter((k) => k.startsWith("maik:cite:")).length, 0);
});

test("POST /api/ai/cite renumbers only used sources 1..n in order of first use", async () => {
  const { status, data } = await callCite(
    {
      answer: "Third claim first. First claim second.",
      question: "sepsis",
      topic: "sepsis",
      package: {
        grounding: [
          { name: "S1", knowledge: [{ text: "First claim second matches here.", source: { ref: "Source One" } }] },
          { name: "S2", knowledge: [{ text: "Unused source text entirely.", source: { ref: "Source Two" } }] },
          { name: "S3", knowledge: [{ text: "Third claim first matches here.", source: { ref: "Source Three" } }] }
        ]
      }
    },
    {},
    async (url) => {
      if (String(url).includes("api.runware.ai")) {
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                r: [
                  { i: 1, s: 3, q: "Third claim first matches here", v: "supported" },
                  { i: 2, s: 1, q: "First claim second matches here", v: "supported" }
                ]
              })
            },
            finish_reason: "stop"
          }]
        }));
      }
      return new Response("{}");
    }
  );
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.deepEqual(data.proofSources.map((s) => [s.id, s.title]), [[1, "Source Three"], [2, "Source One"]]);
  assert.deepEqual(data.sentences.map((s) => s.sources), [[1], [2]]);
});

test("POST /api/ai/cite returns ok:false on judge failure and when MAIK_CITE='0'", async () => {
  const offRes = await callCite({ answer: "Sepsis test.", question: "sepsis" }, { MAIK_CITE: "0" }, async () => { throw new Error("should not fetch"); });
  assert.equal(offRes.status, 200);
  assert.deepEqual(offRes.data, { ok: false });

  const failRes = await callCite(
    { answer: "Give vancomycin 1 g IV.", question: "sepsis", topic: "sepsis", package: { grounding: [{ name: "Sepsis", knowledge: [{ text: "Give vancomycin 1 g IV." }] }] } },
    {},
    async (url) => {
      if (String(url).includes("api.runware.ai")) return new Response("error", { status: 500 });
      return new Response("{}");
    }
  );
  assert.equal(failRes.status, 200);
  assert.deepEqual(failRes.data, { ok: false });
});

test("POST /api/ai/cite checks every [n]: multi-source sentence, partial shown cited", async () => {
  const pkg = {
    grounding: [{
      diseaseId: "me_cfs", name: "ME CFS",
      knowledge: [
        { section: "management", text: "Energy management helps patients stay within their limits and avoid relapses.", source: { ref: "Source One" } },
        { section: "management", text: "Activity pacing with rest breaks is advised for fatigue management.", source: { ref: "Source Two" } },
        { section: "overview", text: "Sleep regularity may improve daytime functioning over several weeks.", source: { ref: "Source Three" } }
      ]
    }]
  };
  const answer = "Energy management helps patients avoid relapses. [1][2]\nSleep regularity may improve daytime functioning. [3]";
  const { status, data } = await callCite(
    { answer, question: "ME/CFS management", topic: "chronic fatigue syndrome", package: pkg },
    {},
    async (url) => {
      const u = String(url);
      if (u.includes("europepmc") || u.includes("eutils.ncbi")) {
        if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
        return new Response(JSON.stringify({ resultList: { result: [] } }));
      }
      if (u.includes("api.runware.ai")) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ r: [
            { i: 1, s: 1, q: "Energy management helps patients stay within their limits", v: "supported" },
            { i: 1, s: 2, q: "Activity pacing with rest breaks is advised", v: "partial" },
            { i: 2, s: 3, q: "Sleep regularity may improve daytime functioning over several weeks", v: "partial" }
          ] }) }, finish_reason: "stop" }]
        }));
      }
      return new Response("{}");
    }
  );
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.sentences[0].status, "cited");
  assert.deepEqual(data.sentences[0].sources, [1, 2], "both checked sources renumbered for the sentence");
  assert.equal(data.sentences[1].status, "partial");
  assert.equal(data.sentences[1].supported, true, "partial shown as cited");
  assert.equal(data.sentences[1].warn, false);
  assert.deepEqual(data.proofSources.map((s) => s.id), [1, 2, 3]);
});

test("POST /api/ai/cite splits >8 sentences into 2 parallel judge calls", async () => {
  const words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf", "hotel", "india", "juliet"];
  const sents = words.map((w) => "Pacing claim " + w + " helps fatigue levels daily.");
  const kbText = sents.join(" ");
  let judgeCalls = 0;
  const { status, data } = await callCite(
    {
      answer: sents.join(" "),
      question: "ME/CFS management", topic: "chronic fatigue syndrome",
      package: { grounding: [{ diseaseId: "me_cfs", name: "ME CFS", knowledge: [{ section: "management", text: kbText, source: { ref: "Source One" } }] }] }
    },
    {},
    async (url, init) => {
      const u = String(url);
      if (u.includes("europepmc") || u.includes("eutils.ncbi")) {
        if (u.includes("esearch")) return new Response(JSON.stringify({ esearchresult: { idlist: [] } }));
        return new Response(JSON.stringify({ resultList: { result: [] } }));
      }
      if (u.includes("api.runware.ai")) {
        judgeCalls++;
        const body = JSON.parse(init.body);
        const userText = body.messages[1].content;
        const lines = userText.split("\nSENTENCES\n")[1].split("\n").filter(Boolean);
        const rows = lines.map((ln) => {
          const m = /^(\d+)\.\s+(.*)$/.exec(ln);
          return { i: Number(m[1]), s: 1, q: m[2].replace(/\s*\[[^\]]*\]\s*$/, ""), v: "supported" };
        });
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ r: rows }) }, finish_reason: "stop" }] }));
      }
      return new Response("{}");
    }
  );
  assert.equal(status, 200);
  assert.equal(judgeCalls, 2, "two parallel judge calls for 10 sentences");
  assert.equal(data.sentences.length, 10);
  assert.ok(data.sentences.every((s) => s.status === "cited"), JSON.stringify(data.sentences.map((s) => s.status)));
});

test("client helpers: flag on by default (owner, 2026-12-27), late reply guard, warn/conflict helpers, KB title, Best evidence", () => {
  assert.equal(ProofFlags.defs().smd_maik_cite2.def, true);
  assert.equal(ProofFlags.cite2On(), true);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", engine: "cloud" }, { cite2On: () => false }), false);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", engine: "local" }, { cite2On: () => true }), false);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", mode: "kb", kb: true }, { cite2On: () => true }), false);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", engine: "drugdb" }, { cite2On: () => true }), false);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", mode: "clinix-tutor" }, { cite2On: () => true }), false);
  assert.equal(MaiKProof.shouldRunCite2({ text: "Answer", engine: "cloud" }, { cite2On: () => true }), true);

  // Late reply guard ignores cancelled or different-thread responses.
  assert.equal(MaiKProof.shouldApplyCite2Reply({ convId: "c1", cancelled: false }, "c1", false), true);
  assert.equal(MaiKProof.shouldApplyCite2Reply({ convId: "c1", cancelled: true }, "c1", false), false);
  assert.equal(MaiKProof.shouldApplyCite2Reply({ convId: "c1", cancelled: false }, "c2", false), false);
  assert.equal(MaiKProof.shouldApplyCite2Reply({ convId: "c1", cancelled: false }, "c1", true), false);

  // KB title never returns bare "Clinical reference".
  assert.equal(MaiKProof.cite2KbTitle("StewardMD Knowledge Base", "NICE NG206"), "NICE NG206");
  assert.equal(MaiKProof.cite2KbTitle("Clinical reference", ""), "StewardMD Knowledge Base");
  assert.equal(MaiKProof.formatSection("harrison.pearl"), "");

  // Best evidence omitted when only KB or null; no GRADE/proven.
  assert.equal(MaiKProof.renderBestEvidenceHTML(null), "");
  assert.equal(MaiKProof.renderBestEvidenceHTML({ label: "StewardMD Knowledge Base", counts: { "StewardMD Knowledge Base": 1 } }), "");
  const be = MaiKProof.renderBestEvidenceHTML({ label: "Guideline", counts: { Guideline: 1 } });
  const beText = be.replace(/<[^>]+>/g, " ");
  assert.ok(beText.includes("Best evidence: Guideline"));
  assert.ok(!/\b(?:GRADE|proven)\b/i.test(beText));

  // Partial verdict: cited sup plus a small "partly" note.
  const fakeEl = () => ({ className: "", textContent: "", setAttribute() {} });
  const fakeDoc = { createElement: () => fakeEl() };
  const pNodes = MaiKProof.createCiteNodes(fakeDoc, 0, { supported: true, sources: [1], status: "partial" }, true);
  assert.equal(pNodes.length, 2);
  assert.equal(pNodes[0].textContent, "1");
  assert.ok(pNodes[1].className.includes("is-partly"));
  assert.equal(pNodes[1].textContent, "partly");
  const cNodes = MaiKProof.createCiteNodes(fakeDoc, 0, { supported: true, sources: [1], status: "cited" }, true);
  assert.equal(cNodes.length, 1, "no partly note on a fully cited sentence");

  // Source link label: PubMed only with a pmid, otherwise "Open reference".
  const proofSrc = readFileSync(new URL("../maik-proof.js", import.meta.url), "utf8");
  assert.ok(proofSrc.includes('src.pmid ? "Open on PubMed" : "Open reference"'));

  // Harrison/textbooks keep the existing neutral sourceTitle name.
  assert.equal(sourceTitle("Harrison 22e", "harrison.pearl"), "Standard internal-medicine reference");
});
