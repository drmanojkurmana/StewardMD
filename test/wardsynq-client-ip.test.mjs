/* wardsynq.com forwards /api/* from one Cloudflare address. The real worker's request is fed to the real
 * limiter here: two people behind it must not share a limit, and nobody may choose their own address. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../wardsynq/site/_worker.js";
import { ipHit, signedClientIp, resetMemory } from "../functions/_wardsynq/rate-limit.js";

const KEY = "k".repeat(40), EDGE = "2a06:98c0:3600::103";
beforeEach(() => resetMemory());

async function through(ip, siteEnv, extra) {
  const old = globalThis.fetch; let seen;
  globalThis.fetch = async (url, init) => { seen = new Headers(init.headers); return new Response("{}"); };
  try { await worker.fetch(new Request("https://wardsynq.com/api/queue/auth/pin", { method: "POST", body: "{}", headers: { "cf-connecting-ip": ip, ...(extra || {}) } }), siteEnv); }
  finally { globalThis.fetch = old; }
  seen.set("cf-connecting-ip", EDGE);                  // what the API's own edge writes
  return new Request("https://stewardmd.in/api/queue/auth/pin", { headers: seen });
}
const apiEnv = () => ({ WSQ_CLIENT_IP_KEY: KEY });
const allowed = async (env, req) => (await ipHit(env, req, "auth", 2, 60000)).allowed;

test("one person using up the limit does not lock out another on wardsynq.com", async () => {
  const env = apiEnv(), a = await through("203.0.113.5", apiEnv()), b = await through("2001:db8::7", apiEnv());
  assert.equal(await signedClientIp(env, b), "2001:db8::7");
  assert.deepEqual([await allowed(env, a), await allowed(env, a), await allowed(env, a)], [true, true, false]);
  assert.equal(await allowed(env, b), true);
});
test("with no key on either side, nothing changes", async () => {
  const none = await through("203.0.113.5", {});
  assert.equal(none.headers.get("x-wsq-client"), null);
  assert.equal(await signedClientIp(apiEnv(), none), "");
  assert.equal(await signedClientIp({}, await through("203.0.113.5", apiEnv())), "");
  assert.deepEqual([await allowed({}, none), await allowed({}, none), await allowed({}, none)], [true, true, false]);
});
test("a header the caller typed, altered, or kept is never trusted", async () => {
  const good = (await through("203.0.113.5", apiEnv())).headers.get("x-wsq-client");
  const at = (h) => new Request("https://stewardmd.in/api/x", { headers: { "x-wsq-client": h, "cf-connecting-ip": "198.51.100.1" } });
  assert.equal(await signedClientIp(apiEnv(), at(good)), "203.0.113.5");
  for (const h of ["9.9.9.9", good.replace("203.0.113.5", "9.9.9.9"), Date.now() + "|9.9.9.9|" + "0".repeat(64)]) assert.equal(await signedClientIp(apiEnv(), at(h)), "");
  assert.equal(await signedClientIp({ WSQ_CLIENT_IP_KEY: "x".repeat(40) }, at(good)), "", "another key");
  assert.equal(await signedClientIp({ WSQ_CLIENT_IP_KEY: "" }, at(good)), "");
  const now = Date.now; Date.now = () => now() + 61000;
  try { assert.equal(await signedClientIp(apiEnv(), at(good)), "", "a minute later"); } finally { Date.now = now; }
  // A browser cannot make the worker pass its own header on, or sign an address it chose.
  assert.equal((await through("203.0.113.5", {}, { "x-wsq-client": good })).headers.get("x-wsq-client"), null);
  assert.equal(await signedClientIp(apiEnv(), await through("203.0.113.5", apiEnv(), { "x-forwarded-for": "9.9.9.9" })), "203.0.113.5");
});
test("the API can hold the key in WSQ_RL_KV, where it costs no text binding", async () => {
  let reads = 0;
  const env = { WSQ_RL_KV: { get: async (k) => { if (k !== "WSQ_CLIENT_IP_KEY") return null; reads++; return KEY + "\n"; }, put: async () => {} } };
  const r = await through("203.0.113.5", apiEnv());
  assert.equal(await signedClientIp(env, r), "203.0.113.5"); assert.equal(await signedClientIp(env, r), "203.0.113.5");
  assert.equal(reads, 1, "read once, then kept");
});
