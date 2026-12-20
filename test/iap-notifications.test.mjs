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
  verifyGooglePlayRtdn,
  APPLE_ROOT_CA_G3_SHA256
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
    "-days", "1", "-subj", "/CN=StewardMD-Test-Cert",
    "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"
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

  // A duplicated self-signed leaf is NOT a trusted chain: the last cert is
  // not the pinned Apple Root CA - G3, so it is rejected before signature
  // verification (previously this wrongly passed).
  const jwsChain = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64, leaf.certB64] },
    { notificationType: "SUBSCRIBED" },
    leaf.privateKey
  );
  const okRes = await verifyJwsEs256(jwsChain);
  assert.equal(okRes.ok, false);
  assert.equal(okRes.status, 401);
  assert.equal(okRes.reason, "untrusted-x5c-root");

  // Forged signature signed by a different key -> 401 rejected (untrusted root wins)
  const forged = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64, leaf.certB64] },
    { notificationType: "SUBSCRIBED" },
    other.privateKey
  );
  const badRes = await verifyJwsEs256(forged);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.status, 401);
  assert.equal(badRes.reason, "untrusted-x5c-root");
});

test("Apple Root CA - G3 fingerprint constant is the pinned official value", () => {
  assert.equal(APPLE_ROOT_CA_G3_SHA256, "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179");
  assert.match(APPLE_ROOT_CA_G3_SHA256, /^[0-9a-f]{64}$/);
});

test("Apple x5c: root DER SHA-256 via Node crypto matches the chain verifier trust pin", async () => {
  const chain = makeEcCaChain();
  const rootDer = Buffer.from(chain.rootB64, "base64");
  const nodeHex = crypto.createHash("sha256").update(rootDer).digest("hex");
  assert.match(nodeHex, /^[0-9a-f]{64}$/);
  assert.equal(nodeHex, chain.rootSha256);
  const jws = await signEs256Jws(
    { alg: "ES256", x5c: [chain.leafB64, chain.intB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const res = await verifyJwsEs256(jws, { trustedRootCertSha256List: [nodeHex] });
  assert.equal(res.ok, true);
});

function makeEcCaChain() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "smd-x5c-chain-"));
  const run = (args) => execFileSync("openssl", args, { stdio: "pipe", cwd: tmpDir });
  const certDerB64 = (pemName) => {
    const derName = pemName.replace(/\.pem$/, ".der");
    run(["x509", "-in", pemName, "-outform", "DER", "-out", derName]);
    return fs.readFileSync(path.join(tmpDir, derName));
  };
  try {
    run(["req", "-x509", "-sha256", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "root.key", "-out", "root.pem", "-days", "3650", "-subj", "/CN=StewardMD Test Root",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);
    run(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "int.key", "-out", "int.csr", "-subj", "/CN=StewardMD Test Intermediate"]);
    fs.writeFileSync(path.join(tmpDir, "int.ext"), "basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n");
    run(["x509", "-req", "-sha256", "-in", "int.csr", "-CA", "root.pem", "-CAkey", "root.key",
      "-CAcreateserial", "-days", "1825", "-out", "int.pem", "-extfile", "int.ext"]);
    run(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "int2.key", "-out", "int2.csr", "-subj", "/CN=StewardMD Wrong Intermediate"]);
    run(["x509", "-req", "-sha256", "-in", "int2.csr", "-CA", "root.pem", "-CAkey", "root.key",
      "-CAcreateserial", "-days", "1825", "-out", "int2.pem", "-extfile", "int.ext"]);
    run(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=StewardMD Test Leaf"]);
    fs.writeFileSync(path.join(tmpDir, "leaf.ext"), "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n");
    run(["x509", "-req", "-sha256", "-in", "leaf.csr", "-CA", "int.pem", "-CAkey", "int.key",
      "-CAcreateserial", "-days", "825", "-out", "leaf.pem", "-extfile", "leaf.ext"]);
    const rootDer = certDerB64("root.pem");
    return {
      leafPrivateKey: crypto.createPrivateKey(fs.readFileSync(path.join(tmpDir, "leaf.key"), "utf8")),
      leafB64: certDerB64("leaf.pem").toString("base64"),
      intB64: certDerB64("int.pem").toString("base64"),
      intWrongB64: certDerB64("int2.pem").toString("base64"),
      rootB64: rootDer.toString("base64"),
      rootSha256: crypto.createHash("sha256").update(rootDer).digest("hex")
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("Apple x5c: 3-cert EC chain anchored to an injected test root verifies; untrusted, tampered and expired chains rejected", async () => {
  const chain = makeEcCaChain();
  const x5c = [chain.leafB64, chain.intB64, chain.rootB64];
  const jws = await signEs256Jws({ alg: "ES256", x5c }, { notificationType: "SUBSCRIBED" }, chain.leafPrivateKey);

  const okRes = await verifyJwsEs256(jws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.payload.notificationType, "SUBSCRIBED");

  const untrusted = await verifyJwsEs256(jws);
  assert.equal(untrusted.ok, false);
  assert.equal(untrusted.status, 401);
  assert.equal(untrusted.reason, "untrusted-x5c-root");

  const tamperedJws = await signEs256Jws(
    { alg: "ES256", x5c: [chain.leafB64, chain.intWrongB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const tampered = await verifyJwsEs256(tamperedJws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.status, 401);
  assert.equal(tampered.reason, "invalid-x5c-chain-signature");

  const expired = await verifyJwsEs256(jws, {
    trustedRootCertSha256List: [chain.rootSha256],
    nowMs: Date.now() + 20 * 365 * 86400 * 1000
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.status, 401);
  assert.equal(expired.reason, "x5c-cert-expired");

  // Forged self-signed 2-cert chain claiming the app bundle id is not trusted.
  const leaf = makeSelfSignedEcCertDer();
  const forged = await signEs256Jws(
    { alg: "ES256", x5c: [leaf.certB64, leaf.certB64] },
    { bundleId: "in.stewardmd.app", notificationType: "SUBSCRIBED" },
    leaf.privateKey
  );
  const forgedRes = await verifyJwsEs256(forged);
  assert.equal(forgedRes.ok, false);
  assert.equal(forgedRes.status, 401);
  assert.equal(forgedRes.reason, "untrusted-x5c-root");
});

test("Apple ASSN v2: trustedRootCertSha256List and nowMs thread through to outer and inner JWS verification", async () => {
  const chain = makeEcCaChain();
  const x5c = [chain.leafB64, chain.intB64, chain.rootB64];
  const env = { APPLE_BUNDLE_ID: "in.stewardmd.app" };
  const exp = Date.now() + 30 * 86400 * 1000;
  const inner = await signEs256Jws(
    { alg: "ES256", x5c },
    { bundleId: "in.stewardmd.app", environment: "Sandbox", originalTransactionId: "200001", productId: "in.stewardmd.pro.monthly", expiresDate: exp },
    chain.leafPrivateKey
  );
  const outer = await signEs256Jws(
    { alg: "ES256", x5c },
    { notificationType: "SUBSCRIBED", notificationUUID: "uuid-chain-1", data: { bundleId: "in.stewardmd.app", environment: "Sandbox", signedTransactionInfo: inner } },
    chain.leafPrivateKey
  );
  const okRes = await verifyAppleNotificationV2(env, { signedPayload: outer }, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.action, "grant");

  const untrusted = await verifyAppleNotificationV2(env, { signedPayload: outer }, {});
  assert.equal(untrusted.ok, false);
  assert.equal(untrusted.reason, "untrusted-x5c-root");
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

function makeNonCaIntermediateChain() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "smd-x5c-nonca-"));
  const run = (args) => execFileSync("openssl", args, { stdio: "pipe", cwd: tmpDir });
  const certDerB64 = (pemName) => {
    const derName = pemName.replace(/\.pem$/, ".der");
    run(["x509", "-in", pemName, "-outform", "DER", "-out", derName]);
    return fs.readFileSync(path.join(tmpDir, derName));
  };
  try {
    run(["req", "-x509", "-sha256", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "root.key", "-out", "root.pem", "-days", "3650", "-subj", "/CN=StewardMD Test Root",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign"]);
    run(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "int.key", "-out", "int.csr", "-subj", "/CN=StewardMD Non-CA Intermediate"]);
    fs.writeFileSync(path.join(tmpDir, "int.ext"), "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,keyCertSign,cRLSign\n");
    run(["x509", "-req", "-sha256", "-in", "int.csr", "-CA", "root.pem", "-CAkey", "root.key",
      "-CAcreateserial", "-days", "1825", "-out", "int.pem", "-extfile", "int.ext"]);
    run(["req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
      "-nodes", "-keyout", "leaf.key", "-out", "leaf.csr", "-subj", "/CN=StewardMD Test Leaf"]);
    fs.writeFileSync(path.join(tmpDir, "leaf.ext"), "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n");
    run(["x509", "-req", "-sha256", "-in", "leaf.csr", "-CA", "int.pem", "-CAkey", "int.key",
      "-CAcreateserial", "-days", "825", "-out", "leaf.pem", "-extfile", "leaf.ext"]);
    const rootDer = certDerB64("root.pem");
    return {
      leafPrivateKey: crypto.createPrivateKey(fs.readFileSync(path.join(tmpDir, "leaf.key"), "utf8")),
      leafB64: certDerB64("leaf.pem").toString("base64"),
      intB64: certDerB64("int.pem").toString("base64"),
      rootB64: rootDer.toString("base64"),
      rootSha256: crypto.createHash("sha256").update(rootDer).digest("hex")
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test("Apple x5c DER strictness: trailing garbage, truncated DER, Dec 32 date, non-CA intermediate and over-long chains rejected", async () => {
  const chain = makeEcCaChain();
  const leafDer = Buffer.from(chain.leafB64, "base64");

  const garbageB64 = Buffer.concat([leafDer, Buffer.from("GARBAGE!")]).toString("base64");
  const garbageJws = await signEs256Jws(
    { alg: "ES256", x5c: [garbageB64, chain.intB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const garbageRes = await verifyJwsEs256(garbageJws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(garbageRes.ok, false);
  assert.equal(garbageRes.status, 401);
  assert.equal(garbageRes.reason, "invalid-x5c-cert");

  const truncB64 = Buffer.from([0x30]).toString("base64");
  const truncJws = await signEs256Jws(
    { alg: "ES256", x5c: [truncB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const truncRes = await verifyJwsEs256(truncJws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(truncRes.ok, false);
  assert.equal(truncRes.status, 401);
  assert.equal(truncRes.reason, "invalid-x5c-cert");

  const latin = leafDer.toString("latin1").slice(0, 600);
  const timeMatch = latin.match(/\d{12}Z/);
  assert.ok(timeMatch, "leaf DER validity UTCTime not found");
  const mutated = Buffer.from(leafDer);
  mutated[timeMatch.index + 4] = 0x33;
  mutated[timeMatch.index + 5] = 0x32;
  const dec32Jws = await signEs256Jws(
    { alg: "ES256", x5c: [mutated.toString("base64"), chain.intB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const dec32Res = await verifyJwsEs256(dec32Jws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(dec32Res.ok, false);
  assert.equal(dec32Res.status, 401);
  assert.equal(dec32Res.reason, "invalid-x5c-cert");

  const longJws = await signEs256Jws(
    { alg: "ES256", x5c: [chain.leafB64, chain.intB64, chain.rootB64, chain.rootB64, chain.rootB64, chain.rootB64, chain.rootB64] },
    { notificationType: "SUBSCRIBED" },
    chain.leafPrivateKey
  );
  const longRes = await verifyJwsEs256(longJws, { trustedRootCertSha256List: [chain.rootSha256] });
  assert.equal(longRes.ok, false);
  assert.equal(longRes.status, 401);
  assert.equal(longRes.reason, "x5c-chain-too-long");

  const nonCa = makeNonCaIntermediateChain();
  const nonCaJws = await signEs256Jws(
    { alg: "ES256", x5c: [nonCa.leafB64, nonCa.intB64, nonCa.rootB64] },
    { notificationType: "SUBSCRIBED" },
    nonCa.leafPrivateKey
  );
  const nonCaRes = await verifyJwsEs256(nonCaJws, { trustedRootCertSha256List: [nonCa.rootSha256] });
  assert.equal(nonCaRes.ok, false);
  assert.equal(nonCaRes.status, 401);
  assert.equal(nonCaRes.reason, "invalid-x5c-ca-constraint");
});
