// Phone codes cost money and reach real people: simultaneous requests must not get past the send limits.
// Also the doctor-search (NMC) per-account limit. No network: delivery and the register are stubbed.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { atomicCount, atomicRelease } from "../functions/_ratelimit.js";
import { phoneStart, DAILY_CAP } from "../functions/_phone_otp.js";

const realUsage = await import("../functions/_usage.js");
const realAC = await import("../functions/_appcheck.js");
const realNmc = await import("../functions/api/_nmc.js");
mock.module("../functions/_usage.js", { namedExports: { ...realUsage, identify: async () => ({ id: "fb:doc", guest: false }) } });
mock.module("../functions/_appcheck.js", { namedExports: { ...realAC, requireAppCheck: async () => null } });
mock.module("../functions/api/_nmc.js", { namedExports: { ...realNmc, nmcQuery: async () => [] } });
const nmc = await import("../functions/api/nmc-search.js");

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args); return {}; }, first: async () => db.prepare(sql).get(...args) || null });
  return { prepare: (sql) => stmt(sql) };
}
const frozenKV = () => ({ get: async () => null, put: async () => {}, delete: async () => {} });   // every read is stale
function deps(env, sent, ok = true) {
  return { store: frozenKV(), deliver: async (phone) => { sent.push(phone); return ok ? { ok: true, channel: "whatsapp" } : { ok: false }; },
    count: (k, w) => atomicCount(env, k, w), release: (k) => atomicRelease(env, k) };
}
const start = (env, sent, uid, ok, channel) => phoneStart({ uid }, { phone: "+919999999999", channel }, deps(env, sent, ok));

test("simultaneous requests from one account send one code", async () => {
  const env = { UPDATES_DB: d1() }, sent = [];
  const r = await Promise.all(Array.from({ length: 20 }, () => start(env, sent, "u1")));
  assert.equal(sent.length, 1);
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.ok(r.filter((x) => !x.ok).every((x) => x.error === "too-soon" && x.status === 429));
});

test("many accounts cannot push one number past its daily cap", async () => {
  const env = { UPDATES_DB: d1() }, sent = [];
  await Promise.all(Array.from({ length: 20 }, (_, i) => start(env, sent, "u" + i)));
  assert.equal(sent.length, DAILY_CAP);
});

test("a failed delivery gives the wait back, so the SMS retry works at once", async () => {
  const env = { UPDATES_DB: d1() }, sent = [];
  assert.equal((await start(env, sent, "u1", false)).error, "send-failed");
  assert.equal((await start(env, sent, "u1", true, "sms")).ok, true);
});

test("without a database the existing checks still send", async () => {
  const sent = [];
  assert.equal((await start({}, sent, "u1")).ok, true);
});

test("doctor search allows 30 a minute per account, then 429", async () => {
  const kv = { get: async () => null, put: async () => {} }, env = { MAIK_KV: kv, USAGE_KV: kv, GHIS_KV: kv };
  const codes = [];
  for (let i = 0; i < 32; i++) {
    const res = await nmc.onRequest({ request: new Request("https://x/api/nmc-search?q=sharma"), env, waitUntil: () => {} });
    codes.push(res.status);
  }
  assert.deepEqual([codes.filter((c) => c === 200).length, codes.at(-1)], [30, 429]);
});
