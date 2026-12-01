/* test/maik-web-polish-server.test.mjs — server tests for /api/ai/research snippetsOnly + fetchTop.
 *
 * TinyFish search + fetch are mocked via globalThis.fetch. Verifies:
 * - snippetsOnly + fetchTop calls tinyfishFetch on top trusted URL, cleans & trims ~2000 chars at sentence boundary
 * - zero Gemini calls and zero quota consumption
 * - tinyfishFetch failure or empty text falls back to cleaned snippet
 * - snippetsOnly without fetchTop keeps the legacy { sources } response and does not call tinyfishFetch
 * - identifier stripping applies before TinyFish search
 * - pass-1 empty + pass-2 untrusted sites never become `top` (untrusted marked, trusted kept)
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

async function callResearch(body, fetchStub) {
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
      env: { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", TINYFISH_API_KEY: "tf" },
      params: { path: ["research"] },
      waitUntil: () => {}
    });
    return { status: res.status, json: await res.json() };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("snippetsOnly + fetchTop fetches top trusted URL, cleans HTML/markdown/boilerplate, trims ~2000 chars at sentence boundary, zero Gemini", async () => {
  const calls = { search: [], fetch: [], gemini: [] };
  const bodySentence = "For acute community-acquired pneumonia in outpatients without comorbidities, amoxicillin 1 g three times daily for 5 days is recommended. ";
  const dirtyPage = [
    "Skip to main content",
    "Accept all cookies",
    "<script>window.x=1;</script>",
    "## Clinical Guidance &amp; Dosing",
    bodySentence.repeat(20),
    "See [IDSA guidelines](https://www.idsociety.org/cap) for details...",
    "Privacy policy"
  ].join("\n");

  const { status, json } = await callResearch(
    { question: "UHID 4481123 outpatient CAP amoxicillin dose patient name Ramesh Kumar", snippetsOnly: true, fetchTop: true },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        calls.search.push(new URL(u).searchParams.get("query"));
        return new Response(JSON.stringify({
          results: [
            { title: "IDSA CAP", snippet: "Amoxicillin 1 g TID...", url: "https://www.idsociety.org/cap-guide", site_name: "idsociety.org" },
            { title: "CDC CAP", snippet: "Supportive care", url: "https://www.cdc.gov/cap", site_name: "cdc.gov" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        const b = JSON.parse(init.body);
        calls.fetch.push(b);
        return new Response(JSON.stringify({
          results: [{ url: b.urls[0], final_url: b.urls[0], title: "IDSA CAP", text: dirtyPage }],
          errors: []
        }), { status: 200 });
      }
      if (u.indexOf("generateContent") >= 0) calls.gemini.push(u);
      return new Response("{}", { status: 200 });
    }
  );

  assert.equal(status, 200);
  assert.equal(calls.gemini.length, 0, "no Gemini call");
  assert.equal(calls.fetch.length, 1);
  assert.deepEqual(calls.fetch[0].urls, ["https://www.idsociety.org/cap-guide", "https://www.cdc.gov/cap"]);
  assert.ok(!calls.search[0].includes("4481123") && !calls.search[0].includes("Kumar"), "identifiers stripped before TinyFish");
  assert.equal(json.sources.length, 2);
  assert.ok(json.top && json.top.url === "https://www.idsociety.org/cap-guide");
  assert.equal(json.top.site, "idsociety.org");
  assert.ok(json.top.text.length <= 1200 && json.top.text.length >= 600, "trimmed to ~1200 chars: " + json.top.text.length);
  assert.ok(json.top.text.endsWith("."), "ended on sentence boundary");
  assert.ok(!/<script|Accept all cookies|Skip to main content|&amp;|##/.test(json.top.text));
});

test("tinyfishFetch failure falls back to cleaned snippet for top", async () => {
  const { status, json } = await callResearch(
    { question: "septic shock vasopressor", snippetsOnly: true, fetchTop: true },
    async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [{ title: "SSC", snippet: "<p>Norepinephrine is the <b>first-line</b> vasopressor...</p>", url: "https://www.sccm.org/ssc", site_name: "sccm.org" }]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") return new Response("err", { status: 502 });
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.deepEqual(json.top, {
    url: "https://www.sccm.org/ssc",
    title: "SSC",
    site: "sccm.org",
    text: "Norepinephrine is the first-line vasopressor"
  });
});

test("snippetsOnly without fetchTop keeps old shape and never calls tinyfishFetch", async () => {
  let fetched = 0;
  const { status, json } = await callResearch(
    { question: "asthma exacerbation", snippetsOnly: true },
    async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({ results: [{ title: "GINA", snippet: "SABA + ICS", url: "https://ginasthma.org/x", site_name: "ginasthma.org" }] }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") fetched++;
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(status, 200);
  assert.equal(fetched, 0);
  assert.equal("top" in json, false);
  assert.equal(json.sources.length, 1);
});

test("pass-1 empty + pass-2 untrusted-only results never populate top; mixed retry picks only trusted", async () => {
  let pass = 0;
  const untrustedOnly = await callResearch(
    { question: "obscure symptom", snippetsOnly: true, fetchTop: true },
    async (url) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        pass++;
        return new Response(JSON.stringify({
          results: pass === 1 ? [] : [{ title: "Reddit", snippet: "try tea", url: "https://www.reddit.com/r/med/1", site_name: "reddit.com" }]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") throw new Error("must not fetch untrusted URL");
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(untrustedOnly.status, 200);
  assert.equal(untrustedOnly.json.top, null);
  assert.deepEqual(untrustedOnly.json.sources, []);

  // Even if pass 1 leaks an untrusted result first and a trusted result second, top picks the trusted one
  let fetchedUrl = null;
  const mixed = await callResearch(
    { question: "melena workup", snippetsOnly: true, fetchTop: true },
    async (url, init) => {
      const u = String(url);
      if (u.startsWith("https://api.search.tinyfish.ai")) {
        return new Response(JSON.stringify({
          results: [
            { title: "Blog", snippet: "bad", url: "https://randomblog.example.com/melena", site_name: "randomblog.example.com" },
            { title: "AASLD", snippet: "Upper endoscopy within 24h", url: "https://www.aasld.org/melena", site_name: "aasld.org" }
          ]
        }), { status: 200 });
      }
      if (u === "https://api.fetch.tinyfish.ai") {
        fetchedUrl = JSON.parse(init.body).urls[0];
        return new Response(JSON.stringify({ results: [{ url: fetchedUrl, title: "AASLD", text: "Upper endoscopy within 24 hours." }] }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    }
  );
  assert.equal(fetchedUrl, "https://www.aasld.org/melena");
  assert.equal(mixed.json.top.url, "https://www.aasld.org/melena");
});
