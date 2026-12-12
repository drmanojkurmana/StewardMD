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

let verifyOverride = null;
let who = "fb:u1";
mock.module("../functions/_fbauth.js", { namedExports: Object.assign({}, realAuth, { identify: async () => who }) });
mock.module("../functions/_iap.js", { namedExports: Object.assign({}, realIap, {
  verifyPurchase: (...a) => (verifyOverride ? verifyOverride(...a) : realIap.verifyPurchase(...a)),
}) });

test("IAP verify: the same consumable receipt credits once; another user cannot claim it", async () => {
  who = "fb:u1";
  verifyOverride = async () => ({ configured: true, valid: true, expiresAt: null });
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

test("IAP verify (Apple consumable): verifies via /transactions/{id}, checks bundleId/productId, dedupes replays", async () => {
  who = "fb:u3";
  verifyOverride = null;   // exercise real functions/_iap.js verifyPurchase
  const k = await globalThis.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = await globalThis.crypto.subtle.exportKey("pkcs8", k.privateKey);
  const pem = "-----BEGIN PRIVATE KEY-----\n" + Buffer.from(new Uint8Array(der)).toString("base64") + "\n-----END PRIVATE KEY-----";
  const jws = (p) => "eyJhbGciOiJFUzI1NiJ9." + Buffer.from(JSON.stringify(p)).toString("base64url") + ".sig";

  const { onRequest } = await import("../functions/api/billing/[[path]].js?iap-apple-cons");
  const env = {
    MAIK_KV: fakeKv(), QUOTA_ON: "1",
    APPLE_ASC_KEY: pem, APPLE_ASC_KEY_ID: "KID", APPLE_ASC_ISSUER: "ISS", APPLE_BUNDLE_ID: "in.stewardmd.app",
  };
  const calls = [];
  let jwsPayload = { transactionId: "9001", bundleId: "in.stewardmd.app", productId: "in.stewardmd.scribe.250", type: "Consumable" };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ signedTransactionInfo: jws(jwsPayload) }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const post = (body) => onRequest({ env, request: new Request("https://stewardmd.in/api/billing/iap/verify", { method: "POST", body: JSON.stringify(body) }) });

    // Mismatched productId fails closed (402) and credits nothing
    const badProd = await post({ platform: "apple", productId: "in.stewardmd.scribe.50", purchaseToken: "9001" });
    assert.equal(badProd.status, 402);
    assert.equal((await badProd.json()).reason, "product-mismatch");
    assert.ok(calls[0].includes("/inApps/v1/transactions/9001"));

    // Valid consumable credits once
    const ok1 = await post({ platform: "apple", productId: "in.stewardmd.scribe.250", purchaseToken: "9001" });
    const ok1Json = await ok1.json();
    assert.equal(ok1.status, 200, JSON.stringify(ok1Json));
    assert.equal(ok1Json.valid, true);
    assert.equal(ok1Json.units, 250);

    // Re-post on app-start unfinished recovery returns 200 already:true without double-crediting
    const ok2 = await post({ platform: "apple", productId: "in.stewardmd.scribe.250", purchaseToken: "9001" });
    const ok2Json = await ok2.json();
    assert.equal(ok2.status, 200);
    assert.equal(ok2Json.already, true);
    assert.equal(ok2Json.units, undefined);
  } finally {
    globalThis.fetch = origFetch;
  }
});
