/* research-read-any-paper.test.mjs - ResearchMD "Read Any Paper" (admin only).
 * SCI-Bot free search/browse proxy: admin gate, validation, URL
 * normalisation, friendly upstream failure. The route file wires the real
 * ownerOK + shared rate limiter; here the handler factory gets fakes. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const {
  makeScibotHandler, validateScibotInput, scibotUrl,
  normalizeSearchResults, normalizeBrowseResults
} = await import(new URL("../functions/api/research/_scibot.js", import.meta.url));

const req = (body, headers) => new Request("https://stewardmd.in/api/research/read-any-paper", {
  method: "POST",
  headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
  body: JSON.stringify(body)
});
const okFetch = async () => new Response(JSON.stringify({
  ok: true,
  results: [{ handle: "sglt2-heart-failure-a1", question: "SGLT2 in heart failure?",
    score: 0.91, url: "/sglt2-heart-failure-a1", at: "2026-12-01T00:00:00Z", coverage: 4 }]
}), { status: 200, headers: { "Content-Type": "application/json" } });

test("anonymous and non-admin callers get no data", async () => {
  let upstreamCalled = false;
  const handle = makeScibotHandler({
    ownerOK: async () => false,
    fetchFn: async () => { upstreamCalled = true; return okFetch(); }
  });
  const r = await handle({ request: req({ action: "search", query: "heart failure" }), env: {} });
  assert.equal(r.status, 401);
  const body = await r.json();
  assert.equal(body.ok, false);
  assert.equal(body.results, undefined);
  assert.equal(upstreamCalled, false, "upstream must not be called for non-admin");
});

test("admin search returns normalised absolute SCI-Bot links", async () => {
  let seen = null;
  const handle = makeScibotHandler({
    ownerOK: async () => true,
    fetchFn: async (url, init) => { seen = { url, init }; return okFetch(); }
  });
  const r = await handle({ request: req({ action: "search", query: "heart failure" }), env: {} });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.ok, true);
  assert.equal(body.results.length, 1);
  assert.equal(body.results[0].url, "https://sci-bot.ru/sglt2-heart-failure-a1");
  assert.equal(body.results[0].title, "SGLT2 in heart failure?");
  assert.equal(seen.url, "https://sci-bot.ru/api/qsearch");
  assert.deepEqual(JSON.parse(seen.init.body), { query: "heart failure", langs: null });
});

test("admin browse paginates with the topic allowlist", async () => {
  const handle = makeScibotHandler({
    ownerOK: async () => true,
    fetchFn: async () => new Response(JSON.stringify({
      ok: true,
      results: [{ handle: "neuro-paper-1", question: "A neuro paper",
        answeredAt: "2026-11-20T00:00:00Z", topic: "neuro", topics: ["neuro"] }]
    }), { status: 200 })
  });
  const r = await handle({ request: req({ action: "browse", topic: "neuro", offset: 32 }), env: {} });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.nextOffset, 33);
  assert.equal(body.results[0].url, "https://sci-bot.ru/neuro-paper-1");
  const bad = await handle({ request: req({ action: "browse", topic: "secret" }), env: {} });
  assert.equal(bad.status, 400);
});

test("validation rejects empty and over-long searches in plain words", async () => {
  assert.ok(validateScibotInput({ action: "search", query: " " }).error);
  assert.ok(validateScibotInput({ action: "search", query: "x".repeat(301) }).error);
  assert.ok(validateScibotInput(null).error);
  assert.equal(validateScibotInput({ action: "search", query: "  sepsis  " }).query, "sepsis");
  const handle = makeScibotHandler({ ownerOK: async () => true, fetchFn: okFetch });
  const r = await handle({ request: req({ action: "search", query: "" }), env: {} });
  assert.equal(r.status, 400);
  assert.doesNotMatch((await r.json()).error.message, /HTTP|\d{3}|code/i);
});

test("only SCI-Bot URLs survive normalisation", () => {
  assert.equal(scibotUrl("/a-paper-1"), "https://sci-bot.ru/a-paper-1");
  assert.equal(scibotUrl("https://sci-bot.ru/a-paper-1"), "https://sci-bot.ru/a-paper-1");
  assert.equal(scibotUrl("https://evil.example/a"), "");
  assert.equal(scibotUrl("//evil.example/a"), "");
  assert.equal(scibotUrl("", "a-paper-1"), "https://sci-bot.ru/a-paper-1");
  assert.equal(scibotUrl("", "../etc"), "");
  const rows = normalizeSearchResults({ results: [
    { handle: "ok-1", question: "Good", url: "/ok-1" },
    { handle: "bad", question: "Bad host", url: "https://evil.example/x" }
  ] });
  assert.equal(rows.length, 1);
  assert.equal(normalizeBrowseResults({ items: [] }).length, 0);
});

test("upstream failure is a friendly generic error, no raw detail", async () => {
  for (const fetchFn of [
    async () => { throw new Error("ECONNRESET sci-bot 429 challenge"); },
    async () => new Response("challenge", { status: 429 }),
    async () => new Response(JSON.stringify({ ok: false }), { status: 200 })
  ]) {
    const handle = makeScibotHandler({ ownerOK: async () => true, fetchFn });
    const r = await handle({ request: req({ action: "search", query: "sepsis" }), env: {} });
    assert.equal(r.status, 502);
    const body = await r.json();
    assert.match(body.error.message, /Check your connection and try again/);
    assert.doesNotMatch(body.error.message, /429|ECONN|challenge|HTTP/i);
  }
});

test("rate limit refuses bursts with a plain message", async () => {
  const handle = makeScibotHandler({
    ownerOK: async () => true,
    hitLimit: async () => ({ ok: false }),
    clientIp: () => "1.2.3.4",
    fetchFn: okFetch
  });
  const r = await handle({ request: req({ action: "search", query: "sepsis" }), env: {} });
  assert.equal(r.status, 429);
  assert.match((await r.json()).error.message, /Wait a moment/);
});

test("route file wires the real owner gate and shared limiter", () => {
  const route = readFileSync(new URL("../functions/api/research/read-any-paper.js", import.meta.url), "utf8");
  assert.match(route, /ownerOK.*_adminauth\.js/);
  assert.match(route, /hitLimit.*_ratelimit\.js/);
  const screen = readFileSync(new URL("../research-screen-readpaper.js", import.meta.url), "utf8");
  assert.match(screen, /Read any paper/);
  assert.match(screen, /Admin only/);
  assert.doesNotMatch(screen, /api\/mcp/, "paid SCI-Bot API must not be faked in the client");
});
