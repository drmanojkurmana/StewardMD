import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fetchEvidencePapers,
  pubTypeTier,
  searchSteps,
} from "../functions/_maik_evidence.js";

function xmlArticle({ pmid, title, abstract = "", doi = "", journal = "Lancet", year = "2024", pubTypes = ["Systematic Review"] }) {
  const ptXml = pubTypes.map((p) => `<PublicationType>${p}</PublicationType>`).join("");
  const doiXml = doi ? `<ArticleId IdType="doi">${doi}</ArticleId>` : "";
  return `<PubmedArticle>
    <MedlineCitation>
      <PMID Version="1">${pmid}</PMID>
      <Article>
        <Journal><ISOAbbreviation>${journal}</ISOAbbreviation></Journal>
        <ArticleTitle>${title}</ArticleTitle>
        ${abstract ? `<Abstract><AbstractText>${abstract}</AbstractText></Abstract>` : ""}
        <ArticleDate><Year>${year}</Year><Month>05</Month><Day>01</Day></ArticleDate>
        <PublicationTypeList>${ptXml}</PublicationTypeList>
      </Article>
    </MedlineCitation>
    <PubmedData><ArticleIdList>${doiXml}</ArticleIdList></PubmedData>
  </PubmedArticle>`;
}

function xmlDoc(articles) {
  return `<?xml version="1.0"?><PubmedArticleSet>${articles.join("")}</PubmedArticleSet>`;
}

function epmcResp(results) {
  return new Response(JSON.stringify({ resultList: { result: results } }), { status: 200 });
}

test("searchSteps: long case, short question, and Hinglish contain no digits, ages, or full sentences", () => {
  const cases = [
    {
      name: "long case",
      input: {
        question: "52-year-old woman with acromegaly has persistent IGF-1 elevation after transsphenoidal surgery, BP 148/96 mmHg, K+ 4.2 mEq/L, hemoglobin 6.8 g/dL, given 500 mg daily. What first-line medical therapy options and which specialists should be involved?",
        topic: "acromegaly persistent IGF-1 transsphenoidal surgery",
      },
    },
    {
      name: "short question",
      input: {
        question: "pph 600ml carbetocin prophylaxis given, can repete for treatment?",
      },
    },
    {
      name: "Hinglish question",
      input: {
        question: "CCB overdose me HIET chal raha hai K+ 4.2 mEq/L hai, hypokalaemia rokne ke liye KCl replacement shuru kar du kya?",
      },
    },
  ];

  for (const c of cases) {
    const steps = searchSteps(c.input);
    assert.ok(steps.length >= 2 && steps.length <= 4, `${c.name}: expected 2-4 steps, got ${steps.length}`);
    for (const s of steps) {
      assert.doesNotMatch(s, /\d/, `${c.name}: step contains digit: "${s}"`);
      assert.doesNotMatch(s, /\b(?:year|old|woman|man|male|female|mmhg|meq|ml|mg)\b/i, `${c.name}: step leaks age/sex/unit: "${s}"`);
      assert.doesNotMatch(s, /[.?;:,]/, `${c.name}: step looks like a sentence: "${s}"`);
      assert.ok(s.split(/\s+/).length <= 7, `${c.name}: step too long (${s})`);
      assert.doesNotMatch(s, /\b(?:kya|hai|raha|shuru|kar|du|ke|liye|mein)\b/i, `${c.name}: step leaks Hinglish filler: "${s}"`);
    }
  }
});

test("searchSteps: uses kbTopic first when supplied", () => {
  const steps = searchSteps({
    question: "44M ring shoe size badh gaya, random GH bheju ya IGF-1?",
    kbTopic: "acromegaly",
  });
  assert.ok(steps.some((s) => /\bacromegaly\b/i.test(s)), `expected acromegaly in ${JSON.stringify(steps)}`);
  assert.ok(steps.every((s) => !/\d/.test(s)));
});

test("broader esearch step runs only when fewer than 6 ids are found, and efetch runs once", async () => {
  const realFetch = globalThis.fetch;
  let esearchCalls = 0;
  let efetchCalls = 0;

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) {
      esearchCalls++;
      return new Response(JSON.stringify({ esearchresult: { idlist: ["1", "2", "3", "4", "5", "6"] } }), { status: 200 });
    }
    if (u.includes("efetch.fcgi")) {
      efetchCalls++;
      return new Response(xmlDoc(
        ["1", "2", "3", "4", "5", "6"].map((id) =>
          xmlArticle({ pmid: id, title: `Acromegaly pegvisomant guideline ${id}`, abstract: "Acromegaly pegvisomant treatment guidance." })
        )
      ));
    }
    return new Response("{}");
  };

  try {
    const papers = await fetchEvidencePapers({}, "acromegaly pegvisomant", {
      question: "acromegaly pegvisomant treatment",
      limit: 6,
    });
    assert.equal(esearchCalls, 1, "should stop after 1 esearch when 6 ids found");
    assert.equal(efetchCalls, 1, "should run exactly 1 efetch");
    assert.equal(papers.length, 6);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("sparse first step widens up to 3 esearch calls and unions unique ids into one efetch", async () => {
  const realFetch = globalThis.fetch;
  let esearchCalls = 0;
  let efetchCalls = 0;
  let efetchIds = [];

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) {
      esearchCalls++;
      if (esearchCalls === 1) return new Response(JSON.stringify({ esearchresult: { idlist: ["10", "11"] } }));
      if (esearchCalls === 2) return new Response(JSON.stringify({ esearchresult: { idlist: ["11", "12", "13"] } }));
      return new Response(JSON.stringify({ esearchresult: { idlist: ["13", "14", "15"] } }));
    }
    if (u.includes("efetch.fcgi")) {
      efetchCalls++;
      const m = u.match(/id=([^&]+)/);
      efetchIds = m ? decodeURIComponent(m[1]).split(",") : [];
      return new Response(xmlDoc(
        efetchIds.map((id) =>
          xmlArticle({ pmid: id, title: `Melasma review ${id}`, abstract: "Melasma overview." })
        )
      ));
    }
    return new Response("{}");
  };

  try {
    const papers = await fetchEvidencePapers({}, "pregnant melasma", {
      question: "pregnant melasma hydroquinone tretinoin",
      limit: 6,
    });
    assert.equal(esearchCalls, 3, "should run at most 3 esearch calls when sparse");
    assert.equal(efetchCalls, 1, "should run exactly 1 efetch");
    assert.deepEqual(efetchIds, ["10", "11", "12", "13", "14", "15"]);
    assert.equal(papers.length, 6);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("duplicates across NCBI and Europe PMC merge by PMID then DOI, and Europe PMC failure is tolerated", async () => {
  const realFetch = globalThis.fetch;

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) {
      return epmcResp([
        {
          source: "MED",
          pmid: "100",
          doi: "10.1000/a",
          title: "Acromegaly guideline",
          abstractText: "Acromegaly long abstract with full pegvisomant guidance and details.",
          pubYear: "2024",
          pubTypeList: { pubType: ["Practice Guideline", "Journal Article"] },
        },
        {
          source: "MED",
          pmid: "",
          doi: "10.1000/B",
          title: "Acromegaly consensus",
          abstractText: "Acromegaly consensus recommendations.",
          pubYear: "2023",
          pubTypeList: { pubType: ["Guideline"] },
        },
        {
          source: "MED",
          pmid: "300",
          doi: "10.1000/c",
          title: "Acromegaly Europe PMC only review",
          abstractText: "Acromegaly meta-analysis of medical therapies.",
          pubYear: "2022",
          pubTypeList: { pubType: ["Systematic Review"] },
        },
      ]);
    }
    if (u.includes("esearch.fcgi")) {
      return new Response(JSON.stringify({ esearchresult: { idlist: ["100", "200"] } }));
    }
    if (u.includes("efetch.fcgi")) {
      return new Response(xmlDoc([
        xmlArticle({ pmid: "100", doi: "10.1000/a", title: "Acromegaly guideline", abstract: "Short.", pubTypes: ["Journal Article", "Guideline"] }),
        xmlArticle({ pmid: "200", doi: "10.1000/b", title: "Acromegaly consensus", abstract: "Acromegaly consensus.", pubTypes: ["Guideline"] }),
      ]));
    }
    return new Response("{}");
  };

  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly pegvisomant", limit: 6 });
    assert.equal(papers.length, 3, "PMID 100 and DOI 10.1000/b should merge cleanly");
    const p100 = papers.find((p) => p.pmid === "100");
    assert.ok(p100);
    assert.ok(p100.abstract.includes("long abstract"), "merged paper keeps richer abstract");
    assert.ok(Array.isArray(p100.pubTypes) && p100.pubTypes.length >= 2);
  } finally {
    globalThis.fetch = realFetch;
  }

  // Now verify Europe PMC HTTP 500 is tolerated.
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return new Response("boom", { status: 500 });
    if (u.includes("esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { idlist: ["400"] } }));
    if (u.includes("efetch.fcgi")) {
      return new Response(xmlDoc([
        xmlArticle({ pmid: "400", title: "Acromegaly therapy review", abstract: "Acromegaly pegvisomant therapy.", pubTypes: ["Systematic Review"] }),
      ]));
    }
    return new Response("{}");
  };
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly pegvisomant", limit: 6 });
    assert.equal(papers.length, 1);
    assert.equal(papers[0].pmid, "400");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("off-topic paper is dropped when condition is absent from title and abstract", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { idlist: ["1", "2"] } }));
    if (u.includes("efetch.fcgi")) {
      return new Response(xmlDoc([
        xmlArticle({ pmid: "1", title: "Migraine prophylaxis review", abstract: "Topiramate reduced monthly migraine days." }),
        xmlArticle({ pmid: "2", title: "Acromegaly diagnosis guideline", abstract: "Measure serum IGF-1 in suspected acromegaly." }),
      ]));
    }
    return new Response("{}");
  };

  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly screening test", limit: 6 });
    assert.deepEqual(papers.map((p) => p.pmid), ["2"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("order is guideline > review > trial at equal relevance, and pubTypes array is kept", async () => {
  const realFetch = globalThis.fetch;
  const sameTitle = "Acromegaly clinical update";
  const sameAbs = "Acromegaly pegvisomant efficacy outcomes in adults.";
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("europepmc")) return epmcResp([]);
    if (u.includes("esearch.fcgi")) return new Response(JSON.stringify({ esearchresult: { idlist: ["10", "20", "30"] } }));
    if (u.includes("efetch.fcgi")) {
      return new Response(xmlDoc([
        xmlArticle({ pmid: "10", title: sameTitle, abstract: sameAbs, year: "2024", pubTypes: ["Journal Article", "Randomized Controlled Trial"] }),
        xmlArticle({ pmid: "20", title: sameTitle, abstract: sameAbs, year: "2024", pubTypes: ["Journal Article", "Systematic Review"] }),
        xmlArticle({ pmid: "30", title: sameTitle, abstract: sameAbs, year: "2024", pubTypes: ["Journal Article", "Practice Guideline"] }),
      ]));
    }
    return new Response("{}");
  };

  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly pegvisomant", limit: 6 });
    assert.deepEqual(papers.map((p) => p.pmid), ["30", "20", "10"]);
    assert.equal(papers[0].pubtype, "Practice Guideline");
    assert.deepEqual(papers[0].pubTypes, ["Journal Article", "Practice Guideline"]);
    assert.ok(pubTypeTier(papers[0].pubTypes) > pubTypeTier(papers[1].pubTypes));
    assert.ok(pubTypeTier(papers[1].pubTypes) > pubTypeTier(["Review"]));
    assert.ok(pubTypeTier(["Review"]) > pubTypeTier(papers[2].pubTypes));
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("budgetMs time limit is respected and returns promptly", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(new Response(JSON.stringify({ esearchresult: { idlist: [] } }))), 5000);
      if (init && init.signal) {
        if (init.signal.aborted) {
          clearTimeout(t);
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
          return;
        }
        init.signal.addEventListener("abort", () => {
          clearTimeout(t);
          const err = new Error("Aborted");
          err.name = "AbortError";
          reject(err);
        }, { once: true });
      }
    });
  };

  const t0 = Date.now();
  try {
    const papers = await fetchEvidencePapers({}, "acromegaly", { question: "acromegaly", budgetMs: 120 });
    const elapsed = Date.now() - t0;
    assert.deepEqual(papers, []);
    assert.ok(elapsed < 1000, `expected prompt abort within budget, took ${elapsed} ms`);
  } finally {
    globalThis.fetch = realFetch;
  }
});
