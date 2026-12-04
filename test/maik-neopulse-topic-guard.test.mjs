/* NeoPulse must not answer one condition from pages about another (iPhone 2026-12-02: "first line
 * antibiotic for outpatient CAP in adults" was answered with nitrofurantoin from two UTI pages). */
import { test } from "node:test";
import assert from "node:assert/strict";

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));
const { expandClinicalAbbr, pageOnTopic } = await import(new URL("../functions/_search.js", import.meta.url));

async function callResearch(body, fetchStub) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const req = new Request("https://stewardmd.in/api/ai/research", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    const res = await onRequest({
      request: req,
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", TINYFISH_API_KEY: "tf" },
      params: { path: ["research"] }, waitUntil: () => {}
    });
    return { status: res.status, json: await res.json() };
  } finally { globalThis.fetch = realFetch; }
}

const UTI = "Nitrofurantoin, trimethoprim/sulfamethoxazole and fosfomycin are appropriate first-line agents for acute uncomplicated cystitis in healthy adult women. ".repeat(6);
const CDC_CAP = "For outpatient adults with community-acquired pneumonia and no comorbidities, amoxicillin 1 g three times daily or doxycycline 100 mg twice daily is recommended. ".repeat(6);

function stub(calls, cdcText) {
  return async (url, init) => {
    const u = String(url);
    if (u.startsWith("https://api.search.tinyfish.ai")) {
      calls.search.push(new URL(u).searchParams.get("query"));
      return new Response(JSON.stringify({ results: [
        { title: "Acute Uncomplicated UTIs in Adults: Rapid Evidence Review", snippet: "cystitis", url: "https://www.aafp.org/pubs/afp/issues/2024/uti.html", site_name: "aafp.org" },
        { title: "Outpatient Clinical Care for Adults", snippet: "outpatient care", url: "https://www.cdc.gov/antibiotic-use/hcp/clinical-care/adult-outpatient.html", site_name: "cdc.gov" }
      ] }), { status: 200 });
    }
    if (u === "https://api.fetch.tinyfish.ai") {
      const b = JSON.parse(init.body);
      return new Response(JSON.stringify({ results: b.urls.map((x) => ({
        url: x, final_url: x, title: x.indexOf("aafp") >= 0 ? "Acute Uncomplicated UTIs in Adults" : "Outpatient Clinical Care for Adults",
        text: "<p>" + (x.indexOf("aafp") >= 0 ? UTI : cdcText) + "</p>"
      })), errors: [] }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };
}

test("CAP is spelled out before the web search", () => {
  assert.match(expandClinicalAbbr("first line antibiotic for outpatient CAP in adults"), /community acquired pneumonia/);
});

test("the UTI page is dropped; the CDC page is kept only when it covers pneumonia", async () => {
  const calls = { search: [] };
  const r = await callResearch({ question: "first line antibiotic for outpatient CAP in adults", snippetsOnly: true, fetchTop: 2 }, stub(calls, CDC_CAP));
  assert.equal(r.status, 200);
  assert.match(calls.search[0] || "", /pneumonia/i, "the search query names the disease");
  const tops = Array.isArray(r.json.top) ? r.json.top : (r.json.tops || []);
  assert.equal(tops.length, 1);
  assert.match(tops[0].url, /cdc\.gov/);
  assert.doesNotMatch(JSON.stringify(tops), /nitrofurantoin|cystitis/i);
});

test("when every page is about another condition, nothing is passed to the model", async () => {
  const calls = { search: [] };
  const r = await callResearch({ question: "first line antibiotic for outpatient CAP in adults", snippetsOnly: true, fetchTop: 2 }, stub(calls, UTI));
  const tops = Array.isArray(r.json.top) ? r.json.top : (r.json.tops || []);
  assert.equal(tops.length, 0);
});

test("a question with no condition word keeps its sources (no false drop)", () => {
  assert.equal(pageOnTopic("latest FDA approval", "FDA news", "anything"), true);
});

// Evidence level for decisions (iPhone 2026-12-02): "esbl bacteremia meropenem vs pip taz" was answered
// "similar outcomes" from a numbered conference abstract, against MERINO and IDSA.
test("for a treatment comparison, a guideline body outranks a numbered conference abstract", async () => {
  const { rankTrustedResults } = await import(new URL("../functions/_search.js", import.meta.url));
  const r = rankTrustedResults([
    { title: "182. Piperacillin/tazobactam (P/T) versus meropenem (Mero) for treatment of ESBL bacteremia - PMC", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1/" },
    { title: "IDSA Guidance on the Treatment of Antimicrobial-Resistant Gram-Negative Infections", url: "https://www.idsociety.org/practice-guideline/amr-guidance/" }
  ], "esbl bacteremia meropenem vs pip taz");
  assert.match(r[0].url, /idsociety\.org/);
});

test("a non-decision question keeps relevance order (no guideline boost)", async () => {
  const { rankTrustedResults } = await import(new URL("../functions/_search.js", import.meta.url));
  const r = rankTrustedResults([
    { title: "Hippocrates", url: "https://www.nih.gov/hippocrates", snippet: "father of medicine" },
    { title: "WHO History", url: "https://www.who.int/history", snippet: "ancient medicine" }
  ], "Who is father of medicine?");
  assert.match(r[0].url, /nih\.gov/);
});

// The same page twice (cdc.gov and www.cdc.gov) must not fill both slots (iPhone 2026-12-02, dengue).
test("duplicate pages are fetched once, so the second slot goes to a different page", async () => {
  let fetched = [];
  const r = await callResearch({ question: "dengue warning signs and fluid mx", snippetsOnly: true, fetchTop: 2 }, async (url, init) => {
    const u = String(url);
    if (u.startsWith("https://api.search.tinyfish.ai")) return new Response(JSON.stringify({ results: [
      { title: "Clinical Care of Dengue", snippet: "dengue warning signs", url: "https://www.cdc.gov/dengue/hcp/clinical-signs/index.html", site_name: "cdc.gov" },
      { title: "Clinical Care of Dengue", snippet: "dengue warning signs", url: "https://cdc.gov/dengue/hcp/clinical-signs/index.html", site_name: "cdc.gov" },
      { title: "Dengue fluids in adults", snippet: "dengue crystalloid fluids", url: "https://www.ncbi.nlm.nih.gov/books/dengue-fluids", site_name: "ncbi" }
    ] }), { status: 200 });
    if (u === "https://api.fetch.tinyfish.ai") {
      const b = JSON.parse(init.body); fetched = fetched.concat(b.urls);
      return new Response(JSON.stringify({ results: b.urls.map((x) => ({ url: x, final_url: x, title: "Dengue", text: "Dengue warning signs need crystalloid fluids at 5 to 7 mL/kg/h for dengue with warning signs. ".repeat(5) })), errors: [] }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  });
  assert.equal(r.status, 200);
  assert.equal(fetched.filter((x) => /cdc\.gov\/dengue/.test(x)).length, 1, "the CDC page is fetched once");
  assert.ok(fetched.some((x) => /ncbi\.nlm\.nih\.gov/.test(x)), "the second slot goes to a different page");
});

// Case-style question (iPhone 2026-12-04): searched by its age/history words, a case report ranked first and the
// answer said the sources "did not include the treatment details".
test("a long case question is searched by its markers and its ask; case reports rank down", async () => {
  const { caseQuestionFirst, rankTrustedResults } = await import(new URL("../functions/_search.js", import.meta.url));
  const q = "66-year-old man has metastatic gastric adenocarcinoma of intestinal type. Immunohistochemistry shows strong, complete membranous HER2 staining in most tumor cells. Which targeted agent is standard to add to platinum and fluoropyrimidine chemotherapy for first-line treatment?";
  const a = caseQuestionFirst(q);
  assert.match(a, /^HER2 Which targeted agent/);
  assert.doesNotMatch(a, /66-year-old|\bman\b/);
  assert.equal(caseQuestionFirst("first line antibiotic for outpatient CAP in adults"), "first line antibiotic for outpatient CAP in adults", "short questions unchanged");
  const r = rankTrustedResults([
    { title: "A 66-Year-Old Man Presenting with Port-Site Metastatic Gastric Adenocarcinoma - PMC", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC1/" },
    { title: "New developments in the treatment of metastatic gastric cancer: focus on trastuzumab", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC2/" }
  ], a);
  assert.match(r[0].title, /trastuzumab/);
});
