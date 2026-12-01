/* test/maik-neopulse-server.test.mjs — server tests for multi-URL fetchTop, follow-up query building, and guest parity. */
import { test } from "node:test";
import assert from "node:assert/strict";

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

function fakeKv() {
  const m = new Map();
  return {
    _m: m,
    get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v) => { m.set(k, typeof v === "string" ? v : JSON.stringify(v)); },
    list: async () => ({ keys: [], list_complete: true })
  };
}

async function callResearch(body, fetchStub, extraEnv = {}) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const req = new Request("https://stewardmd.in/api/ai/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const res = await onRequest({
      request: req,
      env: Object.assign({ AI_PROVIDER: "developer", GEMINI_API_KEY: "k", TINYFISH_API_KEY: "tf" }, extraEnv),
      params: { path: ["research"] },
      waitUntil: () => {}
    });
    return { status: res.status, json: await res.json() };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("snippetsOnly + fetchTop: 3 fetches top 3 trusted URLs in ONE tinyfishFetch call and drops untrusted domains", async () => {
  const calls = { search: [], fetch: [], gemini: [] };
  const s1 = "Amoxicillin 500 mg three times daily for 5 days is recommended for mild outpatient CAP. ".repeat(15);
  const s2 = "Doxycycline 100 mg twice daily for 7 days is an alternative in penicillin allergy. ".repeat(15);
  const s3 = "Reassess clinical response within 48 to 72 hours of starting oral therapy. ".repeat(15);

  const { status, json } = await callResearch(
    { question: "outpatient CAP treatment", snippetsOnly: true, fetchTop: 3 },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        calls.search.push(new URL(u).searchParams.get("query"));
        return new Response(JSON.stringify({
          results: [
            { title: "Untrusted Blog", snippet: "bad", url: "https://randomblog.example.com/cap", site_name: "randomblog" },
            { title: "CDC CAP", snippet: "Amoxicillin 500 mg TID", url: "https://www.cdc.gov/cap", site_name: "CDC" },
            { title: "NICE CAP", snippet: "Doxycycline 100 mg BD", url: "https://www.nice.org.uk/cap", site_name: "NICE" },
            { title: "IDSA CAP", snippet: "Reassess at 48 hours", url: "https://www.idsociety.org/cap", site_name: "IDSA" },
            { title: "WHO CAP", snippet: "Extra 4th", url: "https://www.who.int/cap", site_name: "WHO" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        calls.fetch.push(b);
        return new Response(JSON.stringify({
          results: [
            { url: "https://www.cdc.gov/cap", final_url: "https://www.cdc.gov/cap", title: "CDC CAP", text: "<p>" + s1 + "</p>" },
            { url: "https://www.nice.org.uk/cap", final_url: "https://www.nice.org.uk/cap", title: "NICE CAP", text: s2 },
            // Redirect to untrusted domain -> falls back to cleaned trusted snippet rather than untrusted body
            { url: "https://www.idsociety.org/cap", final_url: "https://untrusted-redirect.example.com/x", title: "Bad", text: "Evil text 9999 mg" }
          ],
          errors: []
        }), { status: 200 });
      }
      if (u.indexOf("generateContent") >= 0) calls.gemini.push(u);
      return new Response("{}", { status: 200 });
    }
  );

  assert.equal(status, 200);
  assert.equal(calls.gemini.length, 0);
  assert.equal(calls.fetch.length, 1, "ONE tinyfishFetch call for up to 3 URLs");
  assert.deepEqual(calls.fetch[0].urls, [
    "https://www.cdc.gov/cap",
    "https://www.nice.org.uk/cap",
    "https://www.idsociety.org/cap"
  ]);
  assert.ok(Array.isArray(json.top));
  assert.equal(json.top.length, 3);
  assert.equal(json.top[0].site, "CDC");
  assert.equal(json.top[1].site, "NICE");
  assert.ok(json.top[0].text.length <= 900 && json.top[0].text.length >= 600, "trimmed ~800-900 chars: " + json.top[0].text.length);
  assert.ok(!json.top[2].text.includes("Evil text"), "untrusted redirect body rejected");
  assert.match(json.top[2].text, /Reassess at 48 hours/);
});

test("snippetsOnly + fetchTop:true + topCount:3 keeps single top object AND returns tops array", async () => {
  const { status, json } = await callResearch(
    { question: "CAP treatment", snippetsOnly: true, fetchTop: true, topCount: 3 },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [
            { title: "CDC CAP", snippet: "Amoxicillin 500 mg", url: "https://www.cdc.gov/cap", site_name: "CDC" },
            { title: "NICE CAP", snippet: "Doxycycline 100 mg", url: "https://www.nice.org.uk/cap", site_name: "NICE" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        return new Response(JSON.stringify({
          results: b.urls.map((x, idx) => ({ url: x, final_url: x, text: idx === 0 ? "Amoxicillin 500 mg TID." : "Doxycycline 100 mg BD." }))
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.ok(json.top && !Array.isArray(json.top) && json.top.site === "CDC", "top stays single object for #2888 compat");
  assert.ok(Array.isArray(json.tops) && json.tops.length === 2, "tops array carries all fetched trusted items");
});

test("snippetsOnly follow-up query builds search from history via researchTopic and strips identifiers", async () => {
  const seen = [];
  const { status, json } = await callResearch(
    {
      question: "which is better?",
      history: [
        { q: "UHID 88991122 carvedilol vs propranolol for esophageal varices patient name John Doe", a: "Both are non-selective beta-blockers." }
      ],
      snippetsOnly: true,
      fetchTop: 2
    },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        seen.push(decodeURIComponent(new URL(u).searchParams.get("query")));
        return new Response(JSON.stringify({
          results: [{ title: "AASLD Varices", snippet: "Carvedilol reduces portal pressure effectively.", url: "https://www.aasld.org/varices", site_name: "AASLD" }]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        return new Response(JSON.stringify({
          results: [{ url: "https://www.aasld.org/varices", text: "Carvedilol achieves greater portal pressure reduction than propranolol." }]
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.ok(seen.length >= 1);
  assert.match(seen[0], /carvedilol/i);
  assert.match(seen[0], /propranolol/i);
  assert.match(seen[0], /varices/i);
  assert.ok(!seen[0].includes("88991122") && !seen[0].includes("John Doe"), "history identifiers stripped");
  assert.ok(json.top.length === 1);
});

test("guests are allowed on snippetsOnly and do not burn daily maik AI quota", async () => {
  const kv = fakeKv();
  const { status, json } = await callResearch(
    { question: "sepsis fluids", snippetsOnly: true, fetchTop: 2 },
    async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [{ title: "SSC", snippet: "Give 30 mL/kg crystalloid.", url: "https://www.sccm.org/ssc", site_name: "SCCM" }]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        return new Response(JSON.stringify({ results: [{ url: "https://www.sccm.org/ssc", text: "Give 30 mL/kg crystalloid within 3 hours." }] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    },
    { MAIK_KV: kv }
  );
  assert.equal(status, 200);
  assert.equal(json.top.length, 1);
  // Check that no daily module counter ("aiu:mod:") was incremented for snippetsOnly
  const modKeys = [...kv._m.keys()].filter((k) => k.indexOf("aiu:mod:") >= 0);
  assert.equal(modKeys.length, 0, "snippetsOnly must not consume maik daily module quota");
});

test("snippetsOnly follow-up 'When did that happen' after ESBL turn produces search topic containing ESBL", async () => {
  const seen = [];
  const { status, json } = await callResearch(
    {
      question: "When did that happen",
      history: [
        { q: "What is ESBL?", a: "Extended-spectrum beta-lactamases are enzymes conferring resistance to penicillins and cephalosporins." }
      ],
      snippetsOnly: true,
      fetchTop: true,
      topCount: 3
    },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        seen.push(decodeURIComponent(new URL(u).searchParams.get("query")));
        return new Response(JSON.stringify({
          results: [{ title: "CDC ESBL", snippet: "ESBL enzymes were first described in the 1980s.", url: "https://www.cdc.gov/esbl", site_name: "CDC" }]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        return new Response(JSON.stringify({
          results: [{ url: "https://www.cdc.gov/esbl", text: "Extended-spectrum beta-lactamase (ESBL) producing Enterobacterales were first identified in Europe in 1983." }]
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.ok(seen.length >= 1, "TinyFish search called");
  assert.match(seen[0], /\besbl\b/i, "search query must contain ESBL (got: " + seen[0] + ")");
  assert.match(json.query || "", /\besbl\b/i);
  assert.ok(json.tops.length === 1);
});

test("snippetsOnly server cleanWebText drops Hippocrates bibliography and selects father-of-medicine sentence", async () => {
  const bibBlob = [
    "Aphorismorum Hippocrates sectiones septem. Translated and edited by Francois Rabelais. Lyon, 1543.",
    "Printed for the Sydenham Society, London, 1849. ".repeat(15),
    "Hippocrates of Kos is traditionally known as the father of medicine in clinical history."
  ].join("\n");
  const { status, json } = await callResearch(
    { question: "Who is father of medicine?", snippetsOnly: true, fetchTop: true, topCount: 3 },
    async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [
            { title: "NIH Hippocrates", snippet: "Hippocrates biography", url: "https://www.nih.gov/hippocrates", site_name: "NIH" },
            { title: "WHO History", snippet: "Ancient medicine", url: "https://www.who.int/history", site_name: "WHO" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        return new Response(JSON.stringify({
          results: [
            { url: "https://www.nih.gov/hippocrates", text: bibBlob },
            { url: "https://www.who.int/history", text: "Ancient Greek medicine evolved over centuries." }
          ]
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.match(json.tops[0].text, /father of medicine/i);
  assert.ok(!/Sydenham|Rabelais|1543|1849/i.test(json.tops[0].text), "bibliography excluded from server top text");
});
