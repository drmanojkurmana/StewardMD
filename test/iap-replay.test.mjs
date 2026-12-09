// Audit 2026-12-09: one store receipt must credit once. Re-posting it used to re-credit packs every time.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import * as realAuth from "../functions/_fbauth.js";
import * as realIap from "../functions/_iap.js";

function fakeKv() {
  const m = new Map();
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : (t === "json" ? JSON.parse(v) : v); },
    put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [] }) };
}

test("IAP verify: the same consumable receipt credits once; another user cannot claim it", async () => {
  let who = "fb:u1";
  mock.module("../functions/_fbauth.js", { namedExports: Object.assign({}, realAuth, { identify: async () => who }) });
  mock.module("../functions/_iap.js", { namedExports: Object.assign({}, realIap, {
    verifyPurchase: async () => ({ configured: true, valid: true, expiresAt: null }) }) });
  const { onRequest } = await import("../functions/api/billing/[[path]].js?iap-replay");
  const env = { MAIK_KV: fakeKv(), QUOTA_ON: "1" };
  const post = () => onRequest({ env, request: new Request("https://stewardmd.in/api/billing/iap/verify", { method: "POST",
    body: JSON.stringify({ platform: "google", productId: "in.stewardmd.scribe.250", purchaseToken: "tok-abc" }) }) });
  const r1 = await post(); const j1 = await r1.json();
  assert.equal(r1.status, 200, JSON.stringify(j1));
  assert.ok(j1.units > 0, "first post credits the pack");
  const r2 = await post(); const j2 = await r2.json();
  assert.equal(j2.already, true, "replay is a no-op");
  assert.equal(j2.units, undefined, "replay credits nothing");
  who = "fb:u2";
  const r3 = await post();
  assert.equal(r3.status, 409, "a second account cannot claim the same receipt");
});
