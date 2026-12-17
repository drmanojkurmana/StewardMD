import test from "node:test";
import assert from "node:assert/strict";
import { searchWorks, buildQuotaGuidance } from "../functions/api/research/_connectors/openalex.js";

test("v50 OpenAlex server connector: missing apiKey fails closed without touching network", async () => {
  let called = false;
  await assert.rejects(
    () => searchWorks("bcg tuberculosis", {
      apiKey: "",
      fetch: async () => {
        called = true;
        throw new Error("should not fetch");
      }
    }),
    (err) => err && err.code === "unavailable"
  );
  assert.equal(called, false);
});

test("v50 OpenAlex server connector: searchWorks uses server-side key, 24h Cache API, and guide-dont-block quota fallback", async () => {
  const memCache = new Map();
  const mockCache = {
    async match(key) {
      return memCache.has(key) ? new Response(memCache.get(key), { headers: { "content-type": "application/json" } }) : null;
    },
    async put(key, res) {
      memCache.set(key, await res.text());
    }
  };
  let fetchCalls = 0;
  let capturedUrl = "";
  const mockFetch = async (url) => {
    fetchCalls++;
    capturedUrl = String(url);
    return new Response(JSON.stringify({
      meta: { count: 1 },
      results: [
        {
          id: "https://openalex.org/W123456",
          doi: "https://doi.org/10.1001/archinternmed.2008.1",
          ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/18891458" },
          title: "Aronson BCG Controlled Trial",
          publication_year: 1948,
          authorships: [{ author: { display_name: "Joseph D Aronson" } }],
          primary_location: { source: { display_name: "Am Rev Tuberc" } },
          open_access: { is_oa: false }
        }
      ]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const first = await searchWorks("bcg tuberculosis", {
    apiKey: "server_only_secret_oa_key_123",
    cache: mockCache,
    fetch: mockFetch
  });
  assert.equal(first.ok, true);
  assert.equal(first.cached, false);
  assert.equal(first.items.length, 1);
  assert.equal(fetchCalls, 1);
  assert.match(capturedUrl, /api_key=server_only_secret_oa_key_123/);
  assert.equal(/server_only_secret_oa_key_123|api_key=/.test(JSON.stringify(first)), false, "Returned items must never leak apiKey");

  const second = await searchWorks("bcg tuberculosis", {
    apiKey: "server_only_secret_oa_key_123",
    cache: mockCache,
    fetch: mockFetch
  });
  assert.equal(second.ok, true);
  assert.equal(second.cached, true);
  assert.equal(fetchCalls, 1, "Second identical query must hit 24h cache without hitting network");

  const g = buildQuotaGuidance(Date.parse("2026-12-18T10:15:00Z"));
  assert.equal(g.code, "openalex_quota_exhausted");
  assert.equal(g.retryAfterUtc, "2026-12-19T00:00:00.000Z");
  assert.deepEqual(g.fallbackDatabases, ["pubmed", "europe_pmc", "crossref"]);
  assert.match(g.userGuidance, /00:00 UTC/);

  const quotaRes = await searchWorks("uncached rate limited query", {
    apiKey: "server_only_secret_oa_key_123",
    cache: mockCache,
    guideDontBlock: true,
    maxRetries: 0,
    fetch: async () => new Response(JSON.stringify({ error: "Insufficient budget / daily rate limit" }), {
      status: 429,
      headers: { "content-type": "application/json" }
    })
  });
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.quotaExhausted, true);
  assert.match(quotaRes.retryAfterUtc, /T00:00:00\.000Z$/);
  assert.ok(quotaRes.guidance && quotaRes.guidance.fallbackDatabases.includes("pubmed"));
});
