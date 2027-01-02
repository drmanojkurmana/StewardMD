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

test("snippetsOnly + fetchTop: 3 is capped at 2 trusted URLs in ONE tinyfishFetch call and drops untrusted domains", async () => {
  const calls = { search: [], fetch: [], gemini: [] };
  const s1 = "Amoxicillin 500 mg three times daily for 5 days is recommended for mild outpatient CAP. ".repeat(20);
  const s2 = "Doxycycline 100 mg twice daily for 7 days is an alternative in penicillin allergy. ".repeat(20);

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
            // Redirect to untrusted domain -> falls back to cleaned trusted snippet rather than untrusted body
            { url: "https://www.nice.org.uk/cap", final_url: "https://untrusted-redirect.example.com/x", title: "Bad", text: "Evil text 9999 mg" }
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
  assert.equal(calls.fetch.length, 1, "ONE tinyfishFetch call for top 2 URLs");
  assert.deepEqual(calls.fetch[0].urls, [
    "https://www.cdc.gov/cap",
    "https://www.nice.org.uk/cap"
  ]);
  assert.ok(Array.isArray(json.top));
  assert.equal(json.top.length, 2);
  assert.equal(json.top[0].site, "CDC");
  assert.equal(json.top[1].site, "NICE");
  assert.ok(json.top[0].text.length <= 1200 && json.top[0].text.length >= 600, "trimmed ~1200 chars: " + json.top[0].text.length);
  assert.ok(!json.top[1].text.includes("Evil text"), "untrusted redirect body rejected");
  assert.match(json.top[1].text, /Doxycycline 100 mg BD/);
});

test("snippetsOnly + fetchTop:true + topCount:2 keeps single top object AND returns tops array (capped at 2)", async () => {
  const { status, json } = await callResearch(
    { question: "CAP treatment", snippetsOnly: true, fetchTop: true, topCount: 3 },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [
            { title: "CDC CAP", snippet: "Amoxicillin 500 mg", url: "https://www.cdc.gov/cap", site_name: "CDC" },
            { title: "NICE CAP", snippet: "Doxycycline 100 mg", url: "https://www.nice.org.uk/cap", site_name: "NICE" },
            { title: "IDSA CAP", snippet: "Azithromycin 500 mg", url: "https://www.idsociety.org/cap", site_name: "IDSA" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        assert.equal(b.urls.length, 2, "server caps topCount at 2");
        return new Response(JSON.stringify({
          results: b.urls.map((x, idx) => ({ url: x, final_url: x, text: idx === 0 ? "Amoxicillin 500 mg TID." : "Doxycycline 100 mg BD." }))
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.ok(json.top && !Array.isArray(json.top) && json.top.site === "CDC", "top stays single object for #2888 compat");
  assert.ok(Array.isArray(json.tops) && json.tops.length === 2, "tops array carries top 2 fetched trusted items");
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
        // A real Surviving Sepsis Campaign page names sepsis; the topic guard (2026-12-02) requires it.
        return new Response(JSON.stringify({ results: [{ url: "https://www.sccm.org/ssc", text: "For sepsis-induced hypoperfusion, give 30 mL/kg crystalloid within 3 hours." }] }), { status: 200 });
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

test("Task 9: rejects PMC browser-check interstitial and bot/error pages, falling back to snippet or next trusted result", async () => {
  const pmcInterstitial = "Checking your browser before accessing pmc.ncbi.nlm.nih.gov ... Click here if you are not automatically redirected after 5 seconds";
  const { status, json } = await callResearch(
    { question: "paracetamol dose for fever in an adult", snippetsOnly: true, fetchTop: true, topCount: 2 },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [
            { title: "PMC Adult Paracetamol", snippet: pmcInterstitial, url: "https://pmc.ncbi.nlm.nih.gov/articles/1", site_name: "pmc.ncbi.nlm.nih.gov" },
            { title: "NICE Paracetamol Adult", snippet: "Paracetamol 500 mg to 1 g every 4 to 6 hours in adults.", url: "https://www.nice.org.uk/paracetamol", site_name: "nice.org.uk" },
            { title: "NHS/MHRA Adult Dosing", snippet: "Maximum 4 g per 24 hours in adults.", url: "https://www.mhra.gov.uk/paracetamol", site_name: "mhra.gov.uk" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        return new Response(JSON.stringify({
          results: b.urls.map((x) => {
            if (x.includes("pmc.ncbi")) return { url: x, final_url: x, text: pmcInterstitial };
            if (x.includes("nice.org.uk")) return { url: x, final_url: x, text: "403 Forbidden. Access Denied. Enable JavaScript and cookies are disabled." };
            return { url: x, final_url: x, text: "Adults: paracetamol 500 mg to 1 g orally every 4 to 6 hours, max 4 g daily." };
          })
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.equal(json.tops.length, 2);
  for (const t of json.tops) {
    assert.ok(!/Checking your browser|not automatically redirected|Access Denied|403 Forbidden/i.test(t.text), "interstitial leaked: " + t.text);
  }
  assert.match(json.tops[0].text, /500 mg to 1 g/);
  assert.match(json.tops[1].text, /500 mg to 1 g|4 g/);
});

test("Task 10: drops paediatric results for adult query, shapes search query, and boosts drug/dose sentences over table intro", async () => {
  const searchQueries = [];
  const cdcPage = [
    "The table below outlines the most recent guidance for outpatient community-acquired pneumonia in adults.",
    "Additional background statistics cover annual outpatient visit counts and surveillance reports.",
    "First-line therapy for healthy adults with outpatient CAP is amoxicillin 1 g orally three times daily or doxycycline 100 mg twice daily."
  ].join(" ");
  const { status, json } = await callResearch(
    { question: "first-line antibiotic for CAP in adults treated as outpatients", snippetsOnly: true, fetchTop: true, topCount: 2 },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        searchQueries.push(new URL(u).searchParams.get("query"));
        return new Response(JSON.stringify({
          results: [
            { title: "Pediatric CAP dosing in children", snippet: "Amoxicillin 90 mg/kg/day in children.", url: "https://www.aap.org/pediatric-cap", site_name: "aap.org" },
            { title: "CDC Adult Outpatient CAP", snippet: "Outpatient guidance for adults.", url: "https://www.cdc.gov/pneumonia/adult-cap", site_name: "cdc.gov", date: "2026-11-10" },
            { title: "NICE CAP Adult Guidance", snippet: "Amoxicillin 500 mg TDS.", url: "https://www.nice.org.uk/guidance/ng250", site_name: "nice.org.uk" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        assert.ok(!b.urls.some((x) => x.includes("pediatric")), "pediatric URL dropped for adult question");
        return new Response(JSON.stringify({
          results: [
            { url: "https://www.cdc.gov/pneumonia/adult-cap", final_url: "https://www.cdc.gov/pneumonia/adult-cap", text: cdcPage, published_date: "2026-12-02" },
            { url: "https://www.nice.org.uk/guidance/ng250", final_url: "https://www.nice.org.uk/guidance/ng250", text: "Offer amoxicillin 500 mg three times a day for 5 days." }
          ]
        }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.match(searchQueries[0], /\badults?\b/i, "adult population word kept in search query");
  assert.match(searchQueries[0], /first-line|regimen|treatment/i, "treatment intent words shaped into search query");
  assert.equal(json.tops.length, 2);
  assert.match(json.tops[0].text, /amoxicillin 1 g/i, "regimen sentence selected alongside/over intro");
  assert.equal(json.tops[0].date, "2 Dec 2026");
});
