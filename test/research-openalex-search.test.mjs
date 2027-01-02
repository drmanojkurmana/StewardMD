import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as openalex from "../functions/api/research/_connectors/openalex.js";
import { findStudies } from "../functions/api/research/_auto_studies.js";

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ "content-type": "application/json" }, headers),
  });
}

function fakeCache() {
  const store = new Map();
  return {
    async match(key) {
      const hit = store.get(String(key));
      return hit ? new Response(hit, { headers: { "content-type": "application/json" } }) : undefined;
    },
    async put(key, res) {
      store.set(String(key), await res.text());
    },
  };
}

function mockWork(idNum, doi, pmid, title) {
  return {
    id: "https://openalex.org/W" + idNum,
    doi: "https://doi.org/" + doi,
    ids: pmid ? { pmid: "https://pubmed.ncbi.nlm.nih.gov/" + pmid } : {},
    title,
    publication_year: 2021,
    authorships: [{ author: { display_name: "Aronson JD" } }],
    primary_location: { source: { display_name: "Journal of Trials" } },
    open_access: { is_oa: true, oa_status: "gold", oa_url: "https://example.org/oa.pdf" },
    best_oa_location: { pdf_url: "https://example.org/oa.pdf" },
    abstract_inverted_index: { BCG: [0], vaccine: [1], trial: [2] },
  };
}

test("openalex.searchWorks & search pass api_key server-side only, strip from outputs, and cache 24h", async () => {
  const cache = fakeCache();
  const seenUrls = [];
  const secretKey = "oa-test-secret-key-991";
  const fetchMock = async (url) => {
    seenUrls.push(String(url));
    const u = new URL(url);
    assert.equal(u.searchParams.get("api_key"), secretKey);
    return jsonResponse({
      meta: { count: 1 },
      results: [mockWork("101", "10.1000/bcg1", "18891458", "BCG Vaccine Controlled Trial")],
    });
  };

  const res1 = await openalex.searchWorks("bcg tuberculosis trial", {
    apiKey: secretKey,
    contactEmail: "support@stewardmd.in",
    limit: 10,
    cache,
    fetch: fetchMock,
    now: () => Date.parse("2026-12-17T10:00:00Z"),
  });
  assert.equal(res1.ok, true);
  assert.equal(res1.cached, false);
  assert.equal(res1.items.length, 1);
  assert.equal(res1.items[0].doi, "10.1000/bcg1");
  assert.equal(res1.items[0].abstract, "BCG vaccine trial");
  assert.ok(!JSON.stringify(res1).includes(secretKey), "returned payload must never expose api_key");
  assert.equal(seenUrls.length, 1);

  const res2 = await openalex.searchWorks("bcg tuberculosis trial", {
    apiKey: secretKey,
    contactEmail: "support@stewardmd.in",
    limit: 10,
    cache,
    fetch: fetchMock,
    now: () => Date.parse("2026-12-17T10:05:00Z"),
  });
  assert.equal(res2.ok, true);
  assert.equal(res2.cached, true);
  assert.equal(seenUrls.length, 1, "2nd identical searchWorks call must hit 24h cache with 0 network calls");

  const s1 = await openalex.search("bcg phase2 query", {}, null, {
    apiKey: secretKey,
    contactEmail: "support@stewardmd.in",
    limit: 10,
    cache,
    fetch: fetchMock,
    now: () => Date.parse("2026-12-17T10:10:00Z"),
  });
  assert.deepEqual(s1.ids, ["W101"]);
  assert.ok(!JSON.stringify(s1).includes(secretKey));
  assert.equal(seenUrls.length, 2);

  const recs = await openalex.fetchRecords(["W101"], { apiKey: secretKey, cache, fetch: fetchMock });
  assert.equal(recs.length, 1);
  assert.equal(seenUrls.length, 2, "fetchRecords must read from 7-day cache populated by search()");

  const s2 = await openalex.search("bcg phase2 query", {}, null, {
    apiKey: secretKey,
    contactEmail: "support@stewardmd.in",
    limit: 10,
    cache,
    fetch: fetchMock,
    now: () => Date.parse("2026-12-17T10:15:00Z"),
  });
  assert.equal(s2.cached, true);
  assert.equal(seenUrls.length, 2, "2nd Phase-2 search() must hit 24h cache with 0 network calls");
});

test("openalex search rejects missing apiKey with 0 network calls", async () => {
  let called = 0;
  await assert.rejects(
    () => openalex.searchWorks("bcg", { fetch: async () => { called++; return jsonResponse({}); } }),
    (err) => err && err.code === "unavailable"
  );
  assert.equal(called, 0);
});

test("openalex 429 Retry-After=24491 fails fast, calculates exact UTC midnight, and uses calm guide-dont-block copy", async () => {
  const sleepCalls = [];
  let fetchCount = 0;
  const nowMs = Date.parse("2026-12-17T17:15:00Z");
  const out = await openalex.searchWorks("bcg quota check", {
    apiKey: "oa-key",
    cache: null,
    guideDontBlock: true,
    now: () => nowMs,
    sleep: async (ms) => { sleepCalls.push(ms); },
    fetch: async () => {
      fetchCount++;
      return new Response(JSON.stringify({ error: "Insufficient budget" }), {
        status: 429,
        headers: { "retry-after": "24491" },
      });
    },
  });
  assert.equal(fetchCount, 1, "must fail fast on daily Retry-After > 120s without retry storm");
  assert.equal(sleepCalls.length, 0);
  assert.equal(out.ok, false);
  assert.equal(out.quotaExhausted, true);
  assert.equal(out.retryAfterUtc, "2026-12-18T00:00:00.000Z");
  const g = out.guidance;
  assert.ok(g && g.userGuidance);
  assert.match(g.userGuidance, /00:00 UTC/);
  assert.ok(!/\b429\b|quota error|api[\s_-]?key/i.test(g.userGuidance), "never expose raw HTTP 429 / quota error / API key wording to doctor");
});

test("findStudies integrates OpenAlex when OPENALEX_API_KEY is set and guides without failing when OpenAlex hits daily 429", async () => {
  const api = {
    json: (payload, status = 200) => ({ status, payload }),
    err: (status, code, message) => ({ status, payload: { error: { code, message } } }),
    projectGate: async () => ({ role: "owner" }),
    gateErr: (g) => g,
  };
  const origFetch = globalThis.fetch;
  let openalexMode = "ok";
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("esearch.fcgi")) {
      return jsonResponse({ esearchresult: { idlist: ["18891458"] } });
    }
    if (u.includes("esummary.fcgi")) {
      return jsonResponse({ result: { uids: ["18891458"], "18891458": { uid: "18891458", title: "Aronson Trial", authors: [{ name: "Aronson JD" }], pubdate: "1948", fulljournalname: "Am Rev Tuberc", articleids: [{ idtype: "doi", value: "10.1000/pm1" }] } } });
    }
    if (u.includes("efetch.fcgi")) {
      return new Response("<PubmedArticleSet/>", { status: 200 });
    }
    if (u.includes("europepmc")) {
      return jsonResponse({ resultList: { result: [] } });
    }
    if (u.includes("api.crossref.org")) {
      return jsonResponse({ message: { items: [] } });
    }
    if (u.includes("api.openalex.org")) {
      assert.ok(u.includes("api_key=srv-key-only"), "server must append OPENALEX_API_KEY");
      if (openalexMode === "429") {
        return new Response("{}", { status: 429, headers: { "retry-after": "24491" } });
      }
      return jsonResponse({
        meta: { count: 1 },
        results: [mockWork("555", "10.1000/oa-only", "", "OpenAlex Exclusive BCG Trial")],
      });
    }
    return new Response("{}", { status: 404 });
  };
  try {
    const okRes = await findStudies(
      { env: { RESEARCH_CONTACT_EMAIL: "support@stewardmd.in", OPENALEX_API_KEY: "srv-key-only" }, db: {}, uid: "u1", requestId: "req1", api, cache: null },
      "proj_1",
      { q: "bcg tuberculosis", limit: 20 }
    );
    assert.equal(okRes.status, 200);
    assert.ok(okRes.payload.results.some((r) => r.doi === "10.1000/oa-only"));
    assert.ok(!JSON.stringify(okRes).includes("srv-key-only"));

    openalexMode = "429";
    const quotaRes = await findStudies(
      { env: { RESEARCH_CONTACT_EMAIL: "support@stewardmd.in", OPENALEX_API_KEY: "srv-key-only" }, db: {}, uid: "u1", requestId: "req2", api, cache: null },
      "proj_1",
      { q: "bcg tuberculosis quota fallback", limit: 20 }
    );
    assert.equal(quotaRes.status, 200);
    assert.ok(!quotaRes.payload.failedSources, "daily OpenAlex deferral must not appear as failedSources: " + JSON.stringify(quotaRes.payload));
    assert.ok(Array.isArray(quotaRes.payload.sourceGuidance) && quotaRes.payload.sourceGuidance.length === 1);
    assert.match(quotaRes.payload.sourceGuidance[0].userGuidance, /00:00 UTC/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("client JS and HTML files never contain hardcoded OPENALEX_API_KEY or api.openalex.org api_key URLs", () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const files = fs.readdirSync(repoRoot).filter((f) => (/^research.*\.js$/.test(f) || f === "index.html"));
  assert.ok(files.length >= 10);
  for (const f of files) {
    const txt = fs.readFileSync(path.join(repoRoot, f), "utf8");
    assert.ok(!/https?:\/\/api\.openalex\.org[^\s"'`]*[?&]api_key=/i.test(txt), `${f} must not contain api.openalex.org api_key URL`);
    assert.ok(!/\bOPENALEX_API_KEY\s*[:=]\s*["'][A-Za-z0-9_-]{6,}/i.test(txt), `${f} must not assign OPENALEX_API_KEY`);
    if (f !== "research-submission-gates.js") {
      assert.ok(!/\bOPENALEX_API_KEY\b/.test(txt), `${f} must not reference OPENALEX_API_KEY`);
    }
  }
});
