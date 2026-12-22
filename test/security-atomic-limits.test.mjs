// KV serves stale reads under a burst, so emailed-code guesses and reset requests are counted atomically in D1.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { atomicCount, strictLimit, hitLimit } from "../functions/_ratelimit.js";
import * as auth from "../functions/api/auth/[[path]].js";

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    first: async () => db.prepare(sql).get(...args) || null,
  });
  return { prepare: (sql) => stmt(sql) };
}
// A KV that always answers with what it held at the start: the worst stale read.
function staleKV(seed) {
  const frozen = new Map(Object.entries(seed || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  return { get: async (k, t) => (frozen.has(k) ? (t === "json" ? JSON.parse(frozen.get(k)) : frozen.get(k)) : null), put: async () => {}, delete: async () => {} };
}

test("atomic count is exact across a parallel burst, and restarts after the window", async () => {
  const env = { UPDATES_DB: d1() };
  const got = await Promise.all(Array.from({ length: 30 }, () => atomicCount(env, "k", 600, 1000_000)));
  assert.deepEqual(got.sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(await atomicCount(env, "k", 600, 1000_000 + 601_000), 1);
  assert.equal(await atomicCount({}, "k", 600), null);
});

test("strictLimit refuses past the limit on a stale KV; hitLimit alone holds within one isolate", async () => {
  const env = { UPDATES_DB: d1() }, kv = staleKV();
  const r = [];
  for (let i = 0; i < 7; i++) r.push((await strictLimit(env, kv, "b", "ip", 5, 600)).ok);
  assert.deepEqual(r, [true, true, true, true, true, false, false]);
  const s = staleKV(), h = [];
  for (let i = 0; i < 7; i++) h.push((await hitLimit(s, "b", "ip", 5, 600)).ok);
  assert.deepEqual(h, [true, true, true, true, true, false, false]);
});

test("a reset code takes five guesses even when KV never shows the earlier ones", async () => {
  const email = "a@example.invalid", exp = Math.floor(Date.now() / 1000) + 600;
  const env = { UPDATES_DB: d1(), CASES_KV: staleKV({ ["reset:otp:" + email]: { code: "123456", uid: "u", exp, tries: 0 } }) };
  const codes = [];
  for (let i = 0; i < 8; i++) {
    const res = await auth.onRequestPost({ request: new Request("https://x/api/auth/reset-verify", { method: "POST", body: JSON.stringify({ email, code: "000000", newPassword: "longenough1" }) }), env, params: { path: ["reset-verify"] } });
    codes.push(res.status);
  }
  assert.deepEqual(codes, [400, 400, 400, 400, 400, 429, 429, 429]);
});
