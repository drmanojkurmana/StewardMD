import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchEvidencePapers,
  pubTypeTier,
  resolveEvidenceQuery,
  buildEvidenceQuery,
} from "../functions/_maik_evidence.js";

function xmlArticle({ pmid, title, abstract = "", doi = "", journal = "Lancet", year = "2024", pubTypes = ["Systematic Review"] }) {
  const ptXml = pubTypes.map((p) => `<PublicationType>${p}</PublicationType>`).join("");
  const doiXml = doi ? `<ArticleId IdType="doi">${doi}</ArticleId>` : "";
  return `<PubmedArticle><MedlineCitation><PMID Version="1">${pmid}</PMID><Article><Journal><ISOAbbreviation>${journal}</ISOAbbreviation></Journal><ArticleTitle>${title}</ArticleTitle>${abstract ? `<Abstract><AbstractText>${abstract}</AbstractText></Abstract>` : ""}<ArticleDate><Year>${year}</Year><Month>05</Month><Day>01</Day></ArticleDate><PublicationTypeList>${ptXml}</PublicationTypeList></Article></MedlineCitation><PubmedData><ArticleIdList>${doiXml}</ArticleIdList></PubmedData></PubmedArticle>`;
}
function xmlDoc(articles) { return `<?xml version="1.0"?><PubmedArticleSet>${articles.join("")}</PubmedArticleSet>`; }
function epmcResp(results) { return new Response(JSON.stringify({ resultList: { result: results } }), { status: 200 }); }
function esearchResp(ids) { return new Response(JSON.stringify({ esearchresult: { idlist: ids } })); }

test("ME/CFS management: full quoted phrase + KB aliases + focus word", async () => {
  const r = await resolveEvidenceQuery({}, "", {
    kbTopic: "myalgic_encephalomyelitis_chronic_fatigue",
    question: "ME/CFS management",
  });
  assert.ok(r.phrases.includes("myalgic encephalomyelitis chronic fatigue syndrome"), JSON.stringify(r.phrases));
  assert.ok(r.phrases.includes("chronic fatigue syndrome"), JSON.stringify(r.phrases));
  assert.equal(r.focus, "management");
  const q = buildEvidenceQuery(r);
  assert.ok(q.pubmed.includes('"myalgic encephalomyelitis chronic fatigue syndrome"[tiab]'), q.pubmed);
  assert.ok(q.pubmed.includes('"chronic fatigue syndrome"[tiab] OR'), q.pubmed);
  assert.ok(q.pubmed.includes('"management"[tiab]'), q.pubmed);
  assert.ok(q.epmc.includes('TITLE_ABS:"myalgic encephalomyelitis chronic fatigue syndrome"'), q.epmc);
});

test("caller query {condition, aliases, focus} is used verbatim as quoted phrases", async () => {
  const r = await resolveEvidenceQuery({}, "ignored", {
    query: { condition: "Acromegaly", aliases: ["Acromegalic"], focus: "pegvisomant" },
    question: "acromegaly pegvisomant",
  });
  assert.deepEqual(r.phrases, ["acromegaly", "acromegalic"]);
  assert.equal(r.focus, "pegvisomant");
});

test("no digits or patient words reach PubMed/EuropePMC phrase parts", async () => {
  const realFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(decodeURIComponent(u));
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) return esearchResp(["1"]);
    if (u.includes("efetch.fcgi")) return new Response(xmlDoc([xmlArticle({ pmid: "1", title: "Acromegaly guideline", abstract: "Acromegaly pegvisomant guidance." })]));
    return new Response("{}");
  };
  try {
    await fetchEvidencePapers({}, "acromegaly", {
      kbTopic: "acromegaly",
      question: "52-year-old Mr Ramesh bed 12, acromegaly, BP 148/96, pegvisomant 500 mg daily?",
      limit: 6,
    });
  } finally { globalThis.fetch = realFetch; }
  assert.ok(urls.length >= 2);
  for (const u of urls) {
    const term = new URL(u).searchParams.get("term") || new URL(u).searchParams.get("query") || "";
    const phrasePart = term.split(" AND (")[0].split(" AND English")[0];
    assert.ok(!/\d/.test(phrasePart), "digit in phrase part: " + phrasePart);
    assert.ok(!/\b(ramesh|bed|bp)\b/i.test(phrasePart), "patient word leaked: " + phrasePart);
  }
});

test("fewer than 3 papers drops the focus word; one efetch only", async () => {
  const realFetch = globalThis.fetch;
  let esearchCalls = 0, efetchCalls = 0;
  const terms = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) {
      esearchCalls++;
      terms.push(decodeURIComponent(new URL(u).searchParams.get("term") || ""));
      return esearchResp(esearchCalls === 1 ? ["10"] : ["10", "11", "12"]);
    }
    if (u.includes("efetch.fcgi")) {
      efetchCalls++;
      const ids = decodeURIComponent(u.match(/id=([^&]+)/)[1]).split(",");
      return new Response(xmlDoc(ids.map((id) => xmlArticle({ pmid: id, title: `Melasma review ${id}`, abstract: "Melasma overview." }))));
    }
    return new Response("{}");
  };
  try {
    const papers = await fetchEvidencePapers({}, "melasma", {
      query: { condition: "melasma", aliases: [], focus: "hydroquinone" },
      question: "pregnant melasma hydroquinone tretinoin", limit: 6,
    });
    assert.equal(esearchCalls, 2, "focus search then no-focus retry");
    assert.ok(terms[0].includes('"hydroquinone"[tiab]'), terms[0]);
    assert.ok(!terms[1].includes("hydroquinone"), terms[1]);
    assert.equal(efetchCalls, 1);
    assert.equal(papers.length, 3);
  } finally { globalThis.fetch = realFetch; }
});

test("duplicates merge by PMID then DOI; Europe PMC failure tolerated", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) {
      return epmcResp([
        { source: "MED", pmid: "100", doi: "10.1000/a", title: "Acromegaly guideline", abstractText: "Acromegaly long abstract with full pegvisomant guidance.", pubYear: "2024", pubTypeList: { pubType: ["Practice Guideline"] } },
        { source: "MED", pmid: "", doi: "10.1000/B", title: "Acromegaly consensus", abstractText: "Acromegaly consensus recommendations.", pubYear: "2023", pubTypeList: { pubType: ["Guideline"] } },
        { source: "MED", pmid: "300", doi: "10.1000/c", title: "Acromegaly review", abstractText: "Acromegaly meta-analysis of therapies.", pubYear: "2022", pubTypeList: { pubType: ["Systematic Review"] } },
      ]);
    }
    if (u.includes("esearch.fcgi")) return esearchResp(["100", "200"]);
    if (u.includes("efetch.fcgi")) return new Response(xmlDoc([
      xmlArticle({ pmid: "100", doi: "10.1000/a", title: "Acromegaly guideline", abstract: "Short.", pubTypes: ["Guideline"] }),
      xmlArticle({ pmid: "200", doi: "10.1000/b", title: "Acromegaly consensus", abstract: "Acromegaly consensus.", pubTypes: ["Guideline"] }),
    ]));
    return new Response("{}");
  };
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly pegvisomant", limit: 6 });
    assert.equal(papers.length, 3);
    const p100 = papers.find((p) => p.pmid === "100");
    assert.ok(p100.abstract.includes("long abstract"), "merged paper keeps richer abstract");
  } finally { globalThis.fetch = realFetch; }

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return new Response("boom", { status: 500 });
    if (u.includes("esearch.fcgi")) return esearchResp(["400"]);
    if (u.includes("efetch.fcgi")) return new Response(xmlDoc([xmlArticle({ pmid: "400", title: "Acromegaly therapy review", abstract: "Acromegaly pegvisomant therapy." })]));
    return new Response("{}");
  };
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly pegvisomant", limit: 6 });
    assert.deepEqual(papers.map((p) => p.pmid), ["400"]);
  } finally { globalThis.fetch = realFetch; }
});

test("off-topic paper dropped; rank phrase-in-title > guideline > meta > trial, newer first", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) return esearchResp(["1", "10", "20", "30", "40"]);
    if (u.includes("efetch.fcgi")) return new Response(xmlDoc([
      xmlArticle({ pmid: "1", title: "Migraine prophylaxis review", abstract: "Topiramate reduced monthly migraine days." }),
      xmlArticle({ pmid: "10", title: "Acromegaly update in adults", abstract: "Pegvisomant outcomes.", year: "2024", pubTypes: ["Randomized Controlled Trial"] }),
      xmlArticle({ pmid: "20", title: "Acromegaly update in adults", abstract: "Pegvisomant outcomes.", year: "2024", pubTypes: ["Systematic Review"] }),
      xmlArticle({ pmid: "30", title: "Acromegaly update in adults", abstract: "Pegvisomant outcomes.", year: "2023", pubTypes: ["Practice Guideline"] }),
      xmlArticle({ pmid: "40", title: "Therapy outcomes in adults", abstract: "Acromegaly pegvisomant outcomes in adults.", year: "2025", pubTypes: ["Practice Guideline"] }),
    ]));
    return new Response("{}");
  };
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", {
      query: { condition: "acromegaly", aliases: [], focus: "pegvisomant" }, limit: 6,
    });
    // Phrase-in-title group first (guideline 30 > meta 20 > trial 10); abstract-only guideline (40) last despite newer.
    assert.deepEqual(papers.map((p) => p.pmid), ["30", "20", "10", "40"]);
    assert.ok(pubTypeTier(["Practice Guideline"]) > pubTypeTier(["Meta-Analysis"]));
    assert.ok(pubTypeTier(["Meta-Analysis"]) > pubTypeTier(["Randomized Controlled Trial"]));
  } finally { globalThis.fetch = realFetch; }
});

test("budgetMs respected: slow esearch aborts promptly and returns []", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(esearchResp([])), 5000);
    const onAbort = () => { clearTimeout(t); const e = new Error("Aborted"); e.name = "AbortError"; reject(e); };
    if (init && init.signal) { if (init.signal.aborted) onAbort(); else init.signal.addEventListener("abort", onAbort, { once: true }); }
  });
  const t0 = Date.now();
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly", budgetMs: 200 });
    assert.deepEqual(papers, []);
    assert.ok(Date.now() - t0 < 1500, "took " + (Date.now() - t0) + "ms");
  } finally { globalThis.fetch = realFetch; }
});

test("AI query call only when no kbTopic/query: digits in reply rejected", async () => {
  const realFetch = globalThis.fetch;
  const terms = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) { terms.push(decodeURIComponent(new URL(u).searchParams.get("term") || "")); return esearchResp(["7"]); }
    if (u.includes("efetch.fcgi")) return new Response(xmlDoc([xmlArticle({ pmid: "7", title: "Acromegaly treatment review", abstract: "Acromegaly treatment summary." })]));
    return new Response("{}");
  };
  let genCalls = 0;
  const gen = async () => { genCalls++; return JSON.stringify({ condition: "acromegaly 52", aliases: ["acromegalic"], focus: "pegvisomant" }); };
  try {
    const papers = await fetchEvidencePapers({}, "", { question: "acromegaly treatment", gen, limit: 6 });
    assert.equal(genCalls, 1);
    // reply rejected (digits): falls back to the question phrase, focus still derived, no digit sent.
    // (A stray esearch from an earlier test's dangling retry may also land in `terms`.)
    const term = terms.find((t) => t.includes('"acromegaly treatment"[tiab]'));
    assert.ok(term, JSON.stringify(terms));
    assert.ok(!/\b52\b/.test(term.split(" AND (")[0]), term);
    assert.equal(papers.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test("a short alias never pulls in another disease's paper", async () => {
  const { usableNames, nameInText } = await import(new URL("../functions/_maik_evidence.js", import.meta.url));
  assert.deepEqual(usableNames(["acute gastroenteritis", "age", "dysentery"]), ["acute gastroenteritis", "dysentery"]);
  assert.deepEqual(usableNames(["gerd"]), ["gerd"], "kept when it is the only name");
  assert.equal(nameInText("age", "Management of acute pulmonary embolism"), false);
  assert.equal(nameInText("burn", "Outcomes of dermal substitutes in burns"), true);
  assert.equal(nameInText("thyroidism", "Hypothyroidism and hyperthyroidism"), false);
  assert.equal(nameInText("mecfs", "ME/CFS care"), false);
  assert.equal(nameInText("me/cfs", "Guideline on ME/CFS: diagnosis"), true);
});
