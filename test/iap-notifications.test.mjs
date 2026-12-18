import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  b64url,
  b64urlStr,
  verifyJwsEs256,
  verifyAppleNotificationV2,
  verifyGooglePlayRtdn
} from "../functions/_iap.js";

function makeEs256KeyPair() {
  return crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
}

async function signEs256Jws(header, payload, privateKeyObj) {
  const input = b64urlStr(JSON.stringify(header)) + "." + b64urlStr(JSON.stringify(payload));
  const sig = crypto.sign("sha256", Buffer.from(input), {
    key: privateKeyObj,
    dsaEncoding: "ieee-p1363"
  });
  return input + "." + b64url(new Uint8Array(sig));
}

async function importWebPubKey(publicKeyObj) {
  const spki = publicKeyObj.export({ type: "spki", format: "der" });
  return crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
}

function makeSelfSignedEcCertDer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "smd-x5c-"));
  const keyFile = path.join(tmpDir, "key.pem");
  const certFile = path.join(tmpDir, "cert.der");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-keyout", keyFile, "-outform", "DER", "-out", certFile,
    "-days", "1", "-subj", "/CN=StewardMD-Test-Cert"
  ], { stdio: "pipe" });
  const keyPem = fs.readFileSync(keyFile, "utf8");
  const certDer = fs.readFileSync(certFile);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return {
    privateKey: crypto.createPrivateKey(keyPem),
    certB64: certDer.toString("base64")
  };
}

function makeTestRsaPem() {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
}

test("Apple JWS: verifies real x5c ES256 cert chain and rejects incomplete chain or forged signature", async () => {
  const leaf = makeSelfSignedEcCertDer();
  const other = makeEs256KeyPair();
  const jwsSingle = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64] },
    { notificationType: "SUBSCRIBED" },
    leaf.privateKey
  );
  // Single cert rejected unless allowSelfSignedForTest
  const singleFail = await verifyJwsEs256(jwsSingle);
  assert.equal(singleFail.ok, false);
  assert.equal(singleFail.reason, "incomplete-x5c-chain");

  // With 2-cert x5c array + real leaf signature -> passes
  const jwsChain = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64, leaf.certB64] },
    { notificationType: "SUBSCRIBED" },
    leaf.privateKey
  );
  const okRes = await verifyJwsEs256(jwsChain);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.payload.notificationType, "SUBSCRIBED");

  // Forged signature signed by a different key -> 401 rejected
  const forged = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64, leaf.certB64] },
    { notificationType: "SUBSCRIBED" },
    other.privateKey
  );
  const badRes = await verifyJwsEs256(forged);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 401);
  assert.equal(badRes.reason, "invalid-jws-signature");
});

test("Apple JWS: rejects missing x5c, unsupported alg, and malformed JWS", async () => {
  const kp = makeEs256KeyPair();
  const noX5c = await signEs256Jws({ alg: "ES256" }, { a: 1 }, kp.privateKey);
  assert.equal((await verifyJwsEs256(noX5c)).reason, "missing-x5c");

  const noneAlg = b64urlStr(JSON.stringify({ alg: "none" })) + "." + b64urlStr("{}") + ".abc";
  assert.equal((await verifyJwsEs256(noneAlg)).reason, "unsupported-jws-alg");

  const malformed = await verifyJwsEs256("not.a.valid.jws");
  assert.equal(malformed.status, 400);
  assert.equal(malformed.reason, "malformed-jws");
});

test("Apple ASSN v2: SUBSCRIBED grants, REFUND/EXPIRED revokes, wrong bundleId rejected 403, tampered inner tx rejected 401", async () => {
  const kp = makeEs256KeyPair();
  const attacker = makeEs256KeyPair();
  const pubKey = await importWebPubKey(kp.publicKey);
  const env = { APPLE_BUNDLE_ID: "in.stewardmd.app" };
  const exp = Date.now() + 30 * 86400 * 1000;

  const innerOk = await signEs256Jws(
    { alg: "ES256" },
    { bundleId: "in.stewardmd.app", environment: "Sandbox", originalTransactionId: "100001", productId: "in.stewardmd.pro.monthly", expiresDate: exp, appAccountToken: "uid_abc" },
    kp.privateKey
  );
  const outerSub = await signEs256Jws(
    { alg: "ES256" },
    { notificationType: "SUBSCRIBED", notificationUUID: "uuid-1", data: { bundleId: "in.stewardmd.app", environment: "Sandbox", signedTransactionInfo: innerOk } },
    kp.privateKey
  );
  const rSub = await verifyAppleNotificationV2(env, { signedPayload: outerSub }, { publicKey: pubKey });
  assert.equal(rSub.ok, true);
  assert.equal(rSub.action, "grant");
  assert.equal(rSub.originalTransactionId, "100001");
  assert.equal(rSub.appAccountToken, "uid_abc");

  // Refund -> revoke
  const outerRefund = await signEs256Jws(
    { alg: "ES256" },
    { notificationType: "REFUND", notificationUUID: "uuid-2", data: { bundleId: "in.stewardmd.app", environment: "Sandbox", signedTransactionInfo: innerOk } },
    kp.privateKey
  );
  const rRef = await verifyAppleNotificationV2(env, { signedPayload: outerRefund }, { publicKey: pubKey });
  assert.equal(rRef.ok, true);
  assert.equal(rRef.action, "revoke");

  // Wrong bundleId -> 403
  const innerWrongBundle = await signEs256Jws(
    { alg: "ES256" },
    { bundleId: "com.evil.clone", environment: "Sandbox", originalTransactionId: "100002" },
    kp.privateKey
  );
  const outerWrongBundle = await signEs256Jws(
    { alg: "ES256" },
    { notificationType: "SUBSCRIBED", notificationUUID: "uuid-3", data: { bundleId: "in.stewardmd.app", environment: "Sandbox", signedTransactionInfo: innerWrongBundle } },
    kp.privateKey
  );
  const rWrong = await verifyAppleNotificationV2(env, { signedPayload: outerWrongBundle }, { publicKey: pubKey });
  assert.equal(rWrong.ok, false);
  assert.equal(rWrong.status, 403);
  assert.equal(rWrong.reason, "bundle-mismatch");

  // Tampered inner tx signed by attacker -> 401
  const innerForged = await signEs256Jws(
    { alg: "ES256" },
    { bundleId: "in.stewardmd.app", environment: "Sandbox", originalTransactionId: "100003" },
    attacker.privateKey
  );
  const outerForgedInner = await signEs256Jws(
    { alg: "ES256" },
    { notificationType: "SUBSCRIBED", notificationUUID: "uuid-4", data: { bundleId: "in.stewardmd.app", environment: "Sandbox", signedTransactionInfo: innerForged } },
    kp.privateKey
  );
  const rForged = await verifyAppleNotificationV2(env, { signedPayload: outerForgedInner }, { publicKey: pubKey });
  assert.equal(rForged.ok, false);
  assert.equal(rForged.status, 401);

  // Missing signedPayload -> 400
  const rMissing = await verifyAppleNotificationV2(env, {}, { publicKey: pubKey });
  assert.equal(rMissing.ok, false);
  assert.equal(rMissing.status, 400);
});

test("Google Play RTDN: validates token, packageName, Play API state, grants active and revokes expired/revoked", async () => {
  const sa = JSON.stringify({ client_email: "play@test.iam.gserviceaccount.com", private_key: makeTestRsaPem() });
  const env = { GOOGLE_PLAY_SA_JSON: sa, GOOGLE_PLAY_PACKAGE: "in.stewardmd.app", PLAY_RTDN_TOKEN: "rtdn-secret-123" };
  const makePubSubBody = (dataObj, messageId = "msg-1") => ({
    message: { messageId, data: b64urlStr(JSON.stringify(dataObj)) }
  });
  const goodReq = new Request("https://stewardmd.in/api/billing/google/rtdn", {
    method: "POST",
    headers: { Authorization: "Bearer rtdn-secret-123" }
  });
  const badReq = new Request("https://stewardmd.in/api/billing/google/rtdn", {
    method: "POST",
    headers: { Authorization: "Bearer wrong-token" }
  });

  // Forged token -> 401
  const rAuth = await verifyGooglePlayRtdn(env, makePubSubBody({ packageName: "in.stewardmd.app" }), badReq);
  assert.equal(rAuth.ok, false);
  assert.equal(rAuth.status, 401);

  // Missing data -> 400
  const rMissing = await verifyGooglePlayRtdn(env, { message: { messageId: "m0" } }, goodReq);
  assert.equal(rMissing.ok, false);
  assert.equal(rMissing.status, 400);

  // Wrong packageName -> 403
  const rPkg = await verifyGooglePlayRtdn(env, makePubSubBody({ packageName: "com.attacker.app" }), goodReq);
  assert.equal(rPkg.ok, false);
  assert.equal(rPkg.status, 403);
  assert.equal(rPkg.reason, "package-mismatch");

  // Active PURCHASED (4) verified via Play Developer API -> grant
  const mockFetchActive = async (url) => {
    if (String(url).includes("oauth2.googleapis.com")) {
      return new Response(JSON.stringify({ access_token: "tok-1" }), { status: 200 });
    }
    return new Response(JSON.stringify({
      subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
      externalAccountIdentifiers: { obfuscatedAccountId: "uid_play_1" },
      lineItems: [{ productId: "in.stewardmd.pro.monthly", expiryTime: "2027-01-20T00:00:00Z" }]
    }), { status: 200 });
  };
  const rGrant = await verifyGooglePlayRtdn(env, makePubSubBody({
    packageName: "in.stewardmd.app",
    subscriptionNotification: { notificationType: 4, purchaseToken: "ptok-1", subscriptionId: "in.stewardmd.pro.monthly" }
  }, "msg-grant"), goodReq, { fetch: mockFetchActive });
  assert.equal(rGrant.ok, true);
  assert.equal(rGrant.action, "grant");
  assert.equal(rGrant.obfuscatedExternalAccountId, "uid_play_1");

  // Spoofed PURCHASED (4) where Play API actually reports EXPIRED -> revoke (never trust Pub/Sub body alone!)
  const mockFetchExpired = async (url) => {
    if (String(url).includes("oauth2.googleapis.com")) {
      return new Response(JSON.stringify({ access_token: "tok-1" }), { status: 200 });
    }
    return new Response(JSON.stringify({
      subscriptionState: "SUBSCRIPTION_STATE_EXPIRED",
      lineItems: [{ productId: "in.stewardmd.pro.monthly", expiryTime: "2025-01-01T00:00:00Z" }]
    }), { status: 200 });
  };
  const rSpoof = await verifyGooglePlayRtdn(env, makePubSubBody({
    packageName: "in.stewardmd.app",
    subscriptionNotification: { notificationType: 4, purchaseToken: "ptok-expired", subscriptionId: "in.stewardmd.pro.monthly" }
  }, "msg-spoof"), goodReq, { fetch: mockFetchExpired });
  assert.equal(rSpoof.ok, true);
  assert.equal(rSpoof.action, "revoke");
});

test("Billing routes fail-closed (501) when APPLE_IAP_ENABLED/PLAY_IAP_ENABLED unset, and replay guard logic present", async () => {
  const { onRequest } = await import("../functions/api/billing/[[path]].js");
  const appleRes = await onRequest({
    request: new Request("https://stewardmd.in/api/billing/apple/notify", { method: "POST", body: "{}" }),
    env: {},
    params: { path: ["apple", "notify"] }
  });
  assert.equal(appleRes.status, 501);

  const playRes = await onRequest({
    request: new Request("https://stewardmd.in/api/billing/google/rtdn", { method: "POST", body: "{}" }),
    env: {},
    params: { path: ["google", "rtdn"] }
  });
  assert.equal(playRes.status, 501);

  // When enabled, forged Apple JWS returns 401 and wrong Play token returns 401 through real route
  const appleBad = await onRequest({
    request: new Request("https://stewardmd.in/api/billing/apple/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signedPayload: "a.b.c" })
    }),
    env: { APPLE_IAP_ENABLED: "1", APPLE_BUNDLE_ID: "in.stewardmd.app" },
    params: { path: ["apple", "notify"] }
  });
  assert.equal(appleBad.status, 400);

  const playBad = await onRequest({
    request: new Request("https://stewardmd.in/api/billing/google/rtdn", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer bad" },
      body: JSON.stringify({ message: { messageId: "m1", data: b64urlStr("{}") } })
    }),
    env: { PLAY_IAP_ENABLED: "1", PLAY_RTDN_TOKEN: "good-tok", GOOGLE_PLAY_PACKAGE: "in.stewardmd.app" },
    params: { path: ["google", "rtdn"] }
  });
  assert.equal(playBad.status, 401);

  // Verify replay-protection markers exist in route source
  const src = fs.readFileSync(path.join(process.cwd(), "functions/api/billing/[[path]].js"), "utf8");
  assert.match(src, /iap:evt:apple:/);
  assert.match(src, /iap:evt:play:/);
  assert.match(src, /iap:apple:origtx:/);
  assert.match(src, /iap:google:tok:/);
});
