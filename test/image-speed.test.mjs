/* test/image-speed.test.mjs - the picture pipeline fixes of 2026-12-16 (owner: "None of the image loads in 1s takes
 * 10 seconds everywhere").
 *   1. Gated pictures are served from Cloudflare's edge cache after the gate passes (key = bank path, no signature),
 *      and the phone still gets a private Cache-Control.
 *   2. The rate check reads its KV keys together, not one after another.
 *   3. The bank client uses a live session at once and refreshes one that is about to run out in the background.
 *   4. remote-media.js loads 8 pictures at a time and starts the sign-in work when a picture is first claimed. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const bank = await import("../functions/api/prep/bank/[[path]].js");
const gate = await import("../functions/_prep_bank_gate.js");

function streamOf(text) {
  return new Response(text).body;
}
function fakeEdge() {
  const store = new Map();
  return {
    store,
    puts: 0,
    async match(req) {
      const hit = store.get(req.url);
      return hit ? new Response(hit.body, { status: 200, headers: hit.headers }) : undefined;
    },
    async put(req, resp) {
      this.puts++;
      store.set(req.url, { body: await resp.text(), headers: new Headers(resp.headers) });
    },
  };
}

test("edge cache: a miss streams from R2 and stores a public copy keyed without the signature; a hit skips R2", async () => {
  let r2Reads = 0;
  const env = {
    PREP_BANK_R2: {
      get: async (k) => {
        r2Reads++;
        return k === "prep-bank/app/clinix/media/skills/skill-x.webp" ? { body: streamOf("WEBPBYTES"), httpEtag: '"e1"', size: 9 } : null;
      },
    },
  };
  const edge = fakeEdge();
  const pending = [];
  const waitUntil = (pr) => pending.push(pr);
  const p = "app/clinix/media/skills/skill-x.webp";
  const req = new Request("https://stewardmd.in/api/prep/bank/" + p + "?s=ps_1&exp=123&sig=abc", { headers: { Origin: "capacitor://localhost" } });

  const miss = await bank._serveGatedMedia(env, p, req, "private, max-age=300", waitUntil, edge);
  assert.equal(miss.status, 200);
  assert.equal(await miss.text(), "WEBPBYTES");
  assert.equal(miss.headers.get("Cache-Control"), "private, max-age=300");
  assert.equal(miss.headers.get("X-SMD-Edge"), "miss");
  assert.equal(miss.headers.get("Access-Control-Allow-Origin"), "capacitor://localhost");
  await Promise.all(pending);
  assert.equal(edge.puts, 1);
  const key = bank.edgeImageKeyUrl(req.url, p);
  assert.equal(key, "https://stewardmd.in/api/prep/bank/" + p + "?edge=img1");
  assert.doesNotMatch(key, /sig=|[?&]s=/, "the cache key never carries the signature");
  assert.match(edge.store.get(key).headers.get("Cache-Control"), /^public, max-age=604800$/);

  const req2 = new Request("https://stewardmd.in/api/prep/bank/" + p + "?s=ps_2&exp=456&sig=def", { headers: { Origin: "capacitor://localhost" } });
  const hit = await bank._serveGatedMedia(env, p, req2, "private, max-age=300", waitUntil, edge);
  assert.equal(hit.status, 200);
  assert.equal(await hit.text(), "WEBPBYTES");
  assert.equal(hit.headers.get("X-SMD-Edge"), "hit");
  assert.equal(hit.headers.get("Cache-Control"), "private, max-age=300", "the phone never sees the public edge header");
  assert.match(hit.headers.get("Vary"), /Authorization/);
  assert.match(hit.headers.get("Vary"), /Origin/);
  assert.equal(edge.store.get(key).headers.get("Access-Control-Allow-Origin"), null, "no per-origin CORS header is stored at the edge");
  assert.equal(r2Reads, 1, "second view did not read R2");
});

test("edge cache: Range requests and a missing file bypass the cache", async () => {
  const env = { PREP_BANK_R2: { get: async (k) => (k.endsWith("clip.mp4") ? { body: streamOf("MP4"), size: 3 } : null) } };
  const edge = fakeEdge();
  const p = "app/media/anim/clip.mp4";
  const ranged = new Request("https://stewardmd.in/api/prep/bank/" + p, { headers: { Range: "bytes=0-1" } });
  const r = await bank._serveGatedMedia(env, p, ranged, "private, max-age=300", null, edge);
  assert.equal(r.status, 200);
  assert.equal(edge.puts, 0);
  const gone = await bank._serveGatedMedia(env, "app/media/anim/none.mp4", new Request("https://stewardmd.in/x"), "private, max-age=300", null, edge);
  assert.equal(gone.status, 404);
  assert.equal(edge.puts, 0);
});

test("edge cache: a signed picture through the real route is still private to the phone (no Cache API in node)", async () => {
  gate.resetBankGateMemory();
  const env = { PREP_BANK_ENFORCE: "1", PREP_BANK_R2: { get: async () => ({ body: streamOf("RIFF"), size: 4 }) } };
  const sess = await gate.mintBankSession({ id: "fb:u-a" }, env);
  const p = "app/clinix/media/skills/skill-y.webp";
  const q = await gate.signImagePath(sess.sessionKey, sess.sessionId, p, 300);
  const r = await bank.onRequestGet({ env, params: { path: p.split("/") }, request: new Request("https://stewardmd.in/api/prep/bank/" + p + "?" + q) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Cache-Control"), "private, max-age=300");
  assert.equal(await r.text(), "RIFF");
});

test("rate check: the three counters are read at the same time", async () => {
  gate.resetBankGateMemory();
  const m = new Map();
  let inFlight = 0, peak = 0;
  const store = {
    get: async (k) => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return m.has(k) ? m.get(k) : null;
    },
    put: async (k, v) => { m.set(k, v); },
  };
  const env = { MAIK_KV: store };
  const user = { id: "fb:u-par" };
  const now = Date.now();
  const r = await gate.checkBankRateLimits(env, user, "app/clinix/media/skills/a.webp", null, now);
  assert.equal(r.ok, true);
  assert.ok(peak >= 3, "three KV reads in flight together, got " + peak);
  const counters = [...m.keys()].filter((k) => k.startsWith("rl:"));
  assert.equal(counters.length, 3, "minute, hour and day counters each bumped once");
  assert.ok(counters.every((k) => m.get(k) === "1"));
});

function loadClient(fetchImpl, now) {
  const src = fs.readFileSync(new URL("../prep-bank-client.js", import.meta.url), "utf8");
  const G = { SMD_IDTOKEN: () => "tok", fetch: fetchImpl, Date: { now: () => now.t } };
  const ctx = vm.createContext({ window: G, Math, Promise, Error, Array, String, Number, JSON, parseInt, encodeURIComponent, setTimeout, clearTimeout, Date: { now: () => now.t } });
  vm.runInContext(src, ctx);
  return Object.assign(G.PREP_BANK_CLIENT, { _G: G });
}

test("bank client: a session with under 2 minutes left is used at once while a new one is minted in the background", async () => {
  const now = { t: 1_000_000_000 };
  let mints = 0;
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/api/prep/session")) {
      mints++;
      const sec = Math.floor(now.t / 1000);
      return { ok: true, status: 200, json: async () => ({ sessionId: "s" + mints, sessionKey: "k" + mints, expiresAt: sec + 600 }) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const C = loadClient(fetchImpl, now);
  const s1 = await C.getSession();
  assert.equal(s1.sessionId, "s1");
  now.t += 500 * 1000;                      // 100 s left: still usable, refresh starts behind it
  const s2 = await C.getSession();
  assert.equal(s2.sessionId, "s1", "the live session was returned without waiting");
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mints, 2, "a fresh session was minted in the background");
  assert.equal((await C.getSession()).sessionId, "s2");
  now.t += 590 * 1000;                      // past expiry: waits for a new one
  assert.equal((await C.getSession()).sessionId, "s3");
});

test("remote-media: eight pictures in flight and sign-in work started when a picture is claimed", () => {
  const src = fs.readFileSync(new URL("../remote-media.js", import.meta.url), "utf8");
  assert.match(src, /var MAX_PARALLEL = 8;/);
  assert.match(src, /applySwap\(el, "loading"\);\s*\n\s*warm\(\);/);
  assert.match(src, /function warm\(\)/);
});

test("bank client: pictures go to the near host first, and change over when it fails", async () => {
  const now = { t: Date.now() };
  const C = loadClient(async () => ({ ok: true, status: 200, json: async () => ({ sessionId: "s1", sessionKey: "k1", expiresAt: Math.floor(now.t / 1000) + 600 }) }), now);
  assert.deepEqual([...C.mediaHosts()], [""], "nothing changes outside the app");
  C._G.SMD_API_BASE = "https://stewardmd.in";
  assert.deepEqual([...C.mediaHosts()], ["https://stewardmd.pages.dev", "https://stewardmd.in"]);
  await C.getSession();
  const u = "https://stewardmd.in/api/prep/bank/v90/img/a.webp";
  assert.match(C.signImageUrl(u), /^https:\/\/stewardmd\.pages\.dev\/api\/prep\/bank\/v90\/img\/a\.webp\?s=s1&/);
  C.mediaHostFailed("https://stewardmd.pages.dev");
  assert.match(C.signImageUrl(u), /^https:\/\/stewardmd\.in\//);
  C.clearSession("older");
  assert.equal((await C.getSession()).sessionId, "s1", "a refusal of an older session keeps the new one");
  C._G.localStorage = { getItem: (k) => (k === "smd_media_host" ? "0" : null) };
  assert.deepEqual([...C.mediaHosts()], ["https://stewardmd.in"]);
});
