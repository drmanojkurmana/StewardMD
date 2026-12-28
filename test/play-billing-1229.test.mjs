// Google Play Billing for the ResearchMD plans (2026-12-29): one-time verify, acknowledge/consume after the
// grant, a retry when the acknowledge failed, and no second grant for the same token.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import * as realAuth from "../functions/_fbauth.js";
import * as realIap from "../functions/_iap.js";
import * as realEnt from "../functions/_entitlements.js";

async function rsaPem() {
  const k = await globalThis.crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = await globalThis.crypto.subtle.exportKey("pkcs8", k.privateKey);
  return "-----BEGIN PRIVATE KEY-----\n" + Buffer.from(new Uint8Array(der)).toString("base64") + "\n-----END PRIVATE KEY-----";
}
const playEnv = async () => ({ GOOGLE_PLAY_SA_JSON: JSON.stringify({ client_email: "sa@x.iam", private_key: await rsaPem() }), GOOGLE_PLAY_PACKAGE: "in.stewardmd.app" });
const oauth = { ok: true, status: 200, json: async () => ({ access_token: "AT" }) };

test("Play one-time product: Thesis pass verifies through purchases.products, purchased = valid", async () => {
  const env = await playEnv(); const calls = [];
  const fetchFn = async (url) => { calls.push(url); return url.includes("oauth2") ? oauth : { ok: true, status: 200, json: async () => ({ purchaseState: 0, acknowledgementState: 0, consumptionState: 0 }) }; };
  const r = await realIap.verifyPurchase(env, { platform: "google", productId: "in.stewardmd.rmd.thesis", purchaseToken: "tok-1" }, { fetch: fetchFn });
  assert.equal(r.valid, true); assert.equal(r.kind, "product"); assert.equal(r.acknowledged, false); assert.equal(r.expiresAt, null);
  assert.ok(calls[1].includes("/purchases/products/in.stewardmd.rmd.thesis/tokens/tok-1"), calls[1]);
});

test("Play one-time product: cancelled or pending purchase is not valid", async () => {
  const env = await playEnv();
  for (const state of [1, 2]) {
    const fetchFn = async (url) => url.includes("oauth2") ? oauth : { ok: true, status: 200, json: async () => ({ purchaseState: state }) };
    const r = await realIap.verifyPurchase(env, { platform: "google", productId: "in.stewardmd.rmd.thesis", purchaseToken: "t" }, { fetch: fetchFn });
    assert.equal(r.valid, false, "state " + state);
  }
});

test("Play subscription verify reports whether Google already has it acknowledged", async () => {
  const env = await playEnv();
  const fetchFn = async (url) => url.includes("oauth2") ? oauth : { ok: true, status: 200, json: async () => ({ subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING", lineItems: [{ productId: "in.stewardmd.rmd.publisher", expiryTime: "2027-01-29T00:00:00Z" }] }) };
  const r = await realIap.verifyPurchase(env, { platform: "google", productId: "in.stewardmd.rmd.publisher", purchaseToken: "t" }, { fetch: fetchFn });
  assert.equal(r.valid, true); assert.equal(r.kind, "subscription"); assert.equal(r.acknowledged, false);
});

test("acknowledge: subscriptions are acknowledged, the Thesis pass is consumed, failures never throw", async () => {
  const env = await playEnv(); const posts = [];
  let status = 204;
  const fetchFn = async (url, opts) => { if (url.includes("oauth2")) return oauth; posts.push({ url, method: opts && opts.method }); return { ok: status < 300, status }; };
  let r = await realIap.acknowledgeGooglePlay(env, { productId: "in.stewardmd.rmd.starter", purchaseToken: "s1" }, { fetch: fetchFn });
  assert.equal(r.ok, true);
  assert.ok(posts[0].url.endsWith("/purchases/subscriptions/in.stewardmd.rmd.starter/tokens/s1:acknowledge")); assert.equal(posts[0].method, "POST");
  r = await realIap.acknowledgeGooglePlay(env, { productId: "in.stewardmd.rmd.thesis", purchaseToken: "p1" }, { fetch: fetchFn });
  assert.ok(posts[1].url.endsWith("/purchases/products/in.stewardmd.rmd.thesis/tokens/p1:consume"));
  status = 500;
  r = await realIap.acknowledgeGooglePlay(env, { productId: "in.stewardmd.rmd.starter", purchaseToken: "s2" }, { fetch: fetchFn });
  assert.deepEqual(r, { ok: false, reason: "play-ack-500" });
  r = await realIap.acknowledgeGooglePlay(env, { productId: "x", purchaseToken: "s3" }, { fetch: async () => { throw new Error("net"); } });
  assert.equal(r.ok, false);
  r = await realIap.acknowledgeGooglePlay({}, { productId: "in.stewardmd.rmd.starter", purchaseToken: "s4" }, { fetch: fetchFn });
  assert.equal(r.reason, "not-configured");
});

// ---- the verify route ----
function fakeKv() {
  const m = new Map();
  return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : (t === "json" ? JSON.parse(v) : v); },
    put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [] }) };
}
let verifyResult = null, acks = [], grants = 0;
mock.module("../functions/_fbauth.js", { namedExports: Object.assign({}, realAuth, { identify: async () => "fb:u1" }) });
mock.module("../functions/_iap.js", { namedExports: Object.assign({}, realIap, {
  verifyPurchase: async () => verifyResult,
  acknowledgeGooglePlay: async (_env, p) => { acks.push(p); return { ok: true }; },
}) });
mock.module("../functions/_entitlements.js", { namedExports: Object.assign({}, realEnt, {
  recordTierPurchase: async () => { grants++; return { rmdPlan: "publisher", rmdPlanExp: Date.now() + 30 * 864e5 }; },
}) });

test("verify route: Play ResearchMD purchase grants once, acknowledges, and retries the acknowledge on replay", async () => {
  const { onRequest } = await import("../functions/api/billing/[[path]].js?play-1229");
  const env = { MAIK_KV: fakeKv(), RMD_PLANS_ON: "1", APPCHECK_EMERGENCY_OFF: "1" };
  const post = () => onRequest({ env, request: new Request("https://stewardmd.in/api/billing/iap/verify", { method: "POST",
    body: JSON.stringify({ platform: "google", productId: "in.stewardmd.rmd.publisher", purchaseToken: "tok-pub" }) }) });
  verifyResult = { configured: true, valid: true, expiresAt: Date.parse("2027-01-29T00:00:00Z"), kind: "subscription", acknowledged: false };
  const r1 = await post(); const j1 = await r1.json();
  assert.equal(r1.status, 200, JSON.stringify(j1)); assert.equal(j1.research, "publisher");
  assert.equal(grants, 1); assert.equal(acks.length, 1);
  assert.deepEqual(acks[0], { productId: "in.stewardmd.rmd.publisher", purchaseToken: "tok-pub" });
  // Google still says unacknowledged (the first acknowledge failed): the replay retries it, grants nothing.
  const j2 = await (await post()).json();
  assert.equal(j2.already, true); assert.equal(grants, 1); assert.equal(acks.length, 2);
  // Once Google has it acknowledged, a replay does not call Google again.
  verifyResult = Object.assign({}, verifyResult, { acknowledged: true });
  await post();
  assert.equal(grants, 1); assert.equal(acks.length, 2);
});

test("verify route: an Apple purchase is never sent to Google", async () => {
  const { onRequest } = await import("../functions/api/billing/[[path]].js?play-1229-apple");
  acks = []; grants = 0;
  verifyResult = { configured: true, valid: true, expiresAt: Date.now() + 30 * 864e5, acknowledged: false };
  const r = await onRequest({ env: { MAIK_KV: fakeKv(), RMD_PLANS_ON: "1", APPCHECK_EMERGENCY_OFF: "1" }, request: new Request("https://stewardmd.in/api/billing/iap/verify", { method: "POST",
    body: JSON.stringify({ platform: "apple", productId: "in.stewardmd.rmd.starter", purchaseToken: "9001" }) }) });
  assert.equal(r.status, 200); assert.equal(grants, 1); assert.equal(acks.length, 0);
});
