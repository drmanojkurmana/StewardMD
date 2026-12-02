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
