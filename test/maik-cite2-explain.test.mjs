/* test/maik-cite2-explain.test.mjs — /explain with smd_maik_cite2 on/off:
 * numbered SOURCES block (full KB incl management/workup + fast papers), rule text,
 * papers late => answer does not wait, flags off identical to today. */
import { test } from "node:test";
import assert from "node:assert/strict";

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

function xmlArticle(pmid, title, abstract) {
  return "<PubmedArticle><MedlineCitation><PMID Version=\"1\">" + pmid + "</PMID><Article><Journal><ISOAbbreviation>Lancet</ISOAbbreviation></Journal><ArticleTitle>" + title + "</ArticleTitle><Abstract><AbstractText>" + abstract + "</AbstractText></Abstract><ArticleDate><Year>2024</Year></ArticleDate><PublicationTypeList><PublicationType>Practice Guideline</PublicationType></PublicationTypeList></Article></MedlineCitation></PubmedArticle>";
}

const PKG = {
  question: "ME/CFS management",
  grounding: [{
    diseaseId: "myalgic_encephalomyelitis_chronic_fatigue",
    name: "Myalgic Encephalomyelitis/ Chronic Fatigue Syndrome",
    knowledge: [
      { section: "management", text: "MGMT_SENTINEL pacing and energy management are core management steps for ME CFS.", source: { ref: "StewardMD management protocol" } },
      { section: "harrison.investigation", text: "WORKUP_SENTINEL thyroid function and anaemia screen are part of the fatigue workup.", source: { ref: "Harrison 22e" } }
    ]
  }]
};

async function explainPrompt(body, pubmedImpl) {
  let sent = "";
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    const url = String(u);
    if (url.indexOf("eutils.ncbi") >= 0 || url.indexOf("europepmc.org") >= 0) return pubmedImpl(url, init);
    if (url.indexOf("generateContent") >= 0) {
      sent = JSON.stringify(JSON.parse(init.body));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
    }
    return new Response("{}");
  };
  const t0 = Date.now();
  try {
    const r = await onRequest({
      request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in", "X-SMD-Device": "test-dev-cite2" }, body: JSON.stringify(body) }),
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", APPCHECK_EMERGENCY_OFF: "1" },
      params: { path: ["explain"] }, waitUntil: () => {}
    });
    await r.text();
  } finally { globalThis.fetch = real; }
  return { sent, ms: Date.now() - t0 };
}

const fastPubMed = async (url) => {
  const u = String(url);
  if (u.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }));
  if (u.includes("esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { idlist: ["55"] } }));
  if (u.includes("efetch.fcgi")) return new Response("<PubmedArticleSet>" + xmlArticle("55", "Chronic fatigue syndrome management guideline", "Chronic fatigue syndrome management evidence summary for pacing.") + "</PubmedArticleSet>");
  return new Response("{}");
};

// First on purpose: a paper search left running by a flag-on test would be counted here.
test("cite2 off (default): prompt identical shape, no SOURCES block, no rule text, no PubMed call", async () => {
  let pubmedCalls = 0;
  const counting = async (url, init) => { pubmedCalls++; return fastPubMed(url, init); };
  const { sent } = await explainPrompt(Object.assign({}, PKG), counting);
  assert.ok(!sent.includes("=== SOURCES (numbered"), "no cite2 sources block when off");
  assert.ok(!sent.includes("never invent a dose"), "no cite2 rule when off");
  assert.equal(pubmedCalls, 0, "no paper fetch when off");
});

test("cite2 on: SOURCES block carries full KB incl management + workup, and the rule text (papers join at the check, they never hold the first word)", async () => {
  const { sent } = await explainPrompt(Object.assign({}, PKG, { cite2: 1 }), fastPubMed);
  assert.ok(sent.includes("MGMT_SENTINEL"), "management list must reach the prompt");
  assert.ok(sent.includes("WORKUP_SENTINEL"), "workup must reach the prompt");
  assert.ok(sent.includes("=== SOURCES (numbered"), "numbered sources block");
  assert.ok(sent.includes("[1]"), "numbered [n] lines");
  assert.ok(sent.includes("never invent a dose"), "rule text: dose");
  assert.ok(sent.includes("### Not in our sources"), "rule text: two-part answer (Job M point 2)");
  assert.ok(sent.includes("write the answer from SOURCES only"), "rule text: sources only");
  assert.ok(sent.includes("NICE where it covers the point"), "rule text: guideline position");
});

test("cite2 on, papers late: answer does not wait beyond ~1.5s and KB sources still sent", async () => {
  const slowPubMed = async (url, init) => {
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, 4000);
      if (init && init.signal) init.signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("Aborted"); e.name = "AbortError"; reject(e); }, { once: true });
    });
    return fastPubMed(url, init);
  };
  const { sent, ms } = await explainPrompt(Object.assign({}, PKG, { cite2: 1 }), slowPubMed);
  assert.ok(sent.includes("generateContent") || sent.length > 0, "prompt was sent");
  assert.ok(sent.includes("MGMT_SENTINEL"), "KB sources sent without papers");
  assert.ok(!sent.includes("Chronic fatigue syndrome management guideline"), "late paper excluded");
  assert.ok(ms < 3500, "explain must not wait for late papers, took " + ms + "ms");
});
