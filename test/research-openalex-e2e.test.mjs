import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { search, fetchRecords, normalise, searchWorks, buildQuotaGuidance } from "../functions/api/research/_connectors/openalex.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("v54 OpenAlex E2E: search -> 24h cache hit -> fetchRecords/normalise -> quota 429 guide-dont-block & zero client key leak", async () => {
  const cacheMap = new Map();
  const mockCache = {
    async match(key) {
      return cacheMap.has(key)
        ? new Response(cacheMap.get(key), { headers: { "content-type": "application/json" } })
        : null;
    },
    async put(key, res) {
      cacheMap.set(key, await res.text());
    },
  };

  let networkCalls = 0;
  let lastUrl = "";
  const sampleRaw = {
    id: "https://openalex.org/W2145981234",
    doi: "https://doi.org/10.1001/archinternmed.2008.1",
    ids: { pmid: "https://pubmed.ncbi.nlm.nih.gov/18891458" },
    title: "Long-term efficacy of BCG vaccine in a controlled trial",
    publication_year: 1948,
    authorships: [{ author: { display_name: "Joseph D. Aronson" } }],
    primary_location: { source: { display_name: "American Review of Tuberculosis" } },
    open_access: { is_oa: true },
    abstract_inverted_index: { Efficacy: [0], of: [1], BCG: [2], vaccine: [3] },
  };

  const mockFetch = async (url) => {
    networkCalls++;
    lastUrl = String(url);
    return new Response(
      JSON.stringify({ meta: { count: 1 }, results: [sampleRaw] }),
      { status: 200, headers: { "content-type": "application/json" } }
    );
  };

  const apiKey = "oa_server_only_secret_v54";
  const r1 = await search("bcg tuberculosis controlled trial", {}, null, {
    apiKey,
    cache: mockCache,
    fetch: mockFetch,
  });
  assert.deepEqual(r1.ids, ["W2145981234"]);
  assert.equal(Boolean(r1.cached), false);
  assert.equal(networkCalls, 1);
  assert.match(lastUrl, /api_key=oa_server_only_secret_v54/);

  const r2 = await search("bcg tuberculosis controlled trial", {}, null, {
    apiKey,
    cache: mockCache,
    fetch: mockFetch,
  });
  assert.equal(r2.cached, true);
  assert.equal(networkCalls, 1, "Repeat query must hit cache without second upstream OpenAlex call");

  const recs = await fetchRecords(r2.ids, { apiKey, cache: mockCache, fetch: mockFetch });
  assert.equal(recs.length, 1);
  assert.equal(networkCalls, 1, "fetchRecords must hit cached openalex_id record written during search");
  const norm = normalise(recs[0]);
  assert.equal(norm.pmid, "18891458");
  assert.equal(norm.extra.abstract, "Efficacy of BCG vaccine");

  const quotaOut = await searchWorks("forced quota limit query", {
    apiKey,
    cache: mockCache,
    guideDontBlock: true,
    maxRetries: 0,
    fetch: async () => new Response(JSON.stringify({ error: "Daily budget exceeded" }), {
      status: 429,
      headers: { "content-type": "application/json" },
    }),
  });
  assert.equal(quotaOut.ok, false);
  assert.equal(quotaOut.quotaExhausted, true);
  assert.ok(quotaOut.guidance);
  assert.deepEqual(quotaOut.guidance.fallbackDatabases, ["pubmed", "europe_pmc", "crossref"]);

  const wwwDir = path.join(ROOT, "www");
  if (fs.existsSync(wwwDir)) {
    const jsFiles = fs.readdirSync(wwwDir).filter((f) => f.endsWith(".js"));
    for (const f of jsFiles) {
      const txt = fs.readFileSync(path.join(wwwDir, f), "utf8");
      assert.equal(
        /\bOPENALEX_API_KEY\s*[:=]\s*["']?[A-Za-z0-9_-]{6,}|api\.openalex\.org[^\s"']*api_key=|oa_server_only_secret/i.test(txt),
        false,
        `Client bundle ${f} must never carry OpenAlex secret or signed api_key URL`
      );
    }
  }
});
