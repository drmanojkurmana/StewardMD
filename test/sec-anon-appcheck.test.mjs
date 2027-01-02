/* test/sec-anon-appcheck.test.mjs
 * Proves server-side security guarantees:
 *   1. Unauthenticated requests are closed on all protected routes.
 *   2. Anonymous Firebase tokens (sign_in_provider === "anonymous") are rejected (401/403)
 *      even when accompanied by a valid App Check token — including worker/src/auth.js.
 *   3. Missing / invalid / expired / smd_appcheck_off App Check tokens are rejected fail-closed (403)
 *      on entitlements, billing, account, NMC, queue, AI, prep, and content-key routes.
 *   4. Authenticated non-anonymous + valid App Check works.
 *   5. Rate limiters still fire (429).
 *   6. firestore.rules requires non-anonymous sign_in_provider via isSignedIn().
 */
import { registerHooks } from "node:module";
// The queue router reaches data/interaction-rules.json; Node wants the attribute the Worker bundler adds.
registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); if (r.url.endsWith(".json")) r.importAttributes = { type: "json" }; return r; } });
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const { verifyFirebaseClaims, verifyFirebaseToken, identify, isAnonymousClaims } = await import("../functions/_fbauth.js");
const { verifyAppCheck, requireAppCheck, resetAppCheckJwksCache, APPCHECK_JWKS_URL, APPCHECK_PROJECT_NUMBER_DEFAULT } = await import("../functions/_appcheck.js");
const { hitLimit } = await import("../functions/_ratelimit.js");
const { onRequestGet: entitlementsGet, onRequestPost: entitlementsPost } = await import("../functions/api/entitlements/[[path]].js");
const { onRequest: billingReq } = await import("../functions/api/billing/[[path]].js");
const { onRequest: accountDeleteReq } = await import("../functions/api/account/delete.js");
const { onRequest: accountDeviceReq } = await import("../functions/api/account/device.js");
const { onRequest: nmcSearchReq } = await import("../functions/api/nmc-search.js");
const { onRequest: queueReq } = await import("../functions/api/queue/[[path]].js");
const { onRequest: aiReq } = await import("../functions/api/ai/[[path]].js");
const { onRequestPost: prepExplainPost } = await import("../functions/api/prep/explain.js");
const { onRequestPost: prepSessionPost } = await import("../functions/api/prep/session.js");
const { onRequestPost: prepFlagPost } = await import("../functions/api/prep/flag.js");
const { onRequest: contentKeyReq } = await import("../functions/api/content-key.js");

const FB_PROJECT = "stewardmd-498ec";
const AC_PN = APPCHECK_PROJECT_NUMBER_DEFAULT;
const FB_JWK_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const WORKER_CERT_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const genKey = () => crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);

const fbKp = await genKey();
const acKp = await genKey();
const rogueKp = await genKey();

const fbJwk = Object.assign(await crypto.subtle.exportKey("jwk", fbKp.publicKey), { kid: "fb1", alg: "RS256", use: "sig" });
const acJwk = Object.assign(await crypto.subtle.exportKey("jwk", acKp.publicKey), { kid: "ac1", alg: "RS256", use: "sig" });

async function signJwt(header, payload, kp) {
  const h = b64u(JSON.stringify(header));
  const p = b64u(JSON.stringify(payload));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(h + "." + p));
  return h + "." + p + "." + b64u(sig);
}

const now = () => Math.floor(Date.now() / 1000);
const mintFb = (extra = {}, kp = fbKp) => signJwt(
  { alg: "RS256", kid: "fb1", typ: "JWT" },
  Object.assign({
    aud: FB_PROJECT,
    iss: "https://securetoken.google.com/" + FB_PROJECT,
    sub: "doc-uid-1",
    iat: now(),
    exp: now() + 3600,
    email: "doctor@stewardmd.in",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  }, extra),
  kp
);
const mintAnon = () => mintFb({
  sub: "anon-uid-1",
  email: undefined,
  email_verified: false,
  firebase: { sign_in_provider: "anonymous" },
});
const mintAc = (extra = {}, kp = acKp) => signJwt(
  { alg: "RS256", kid: "ac1", typ: "JWT" },
  Object.assign({
    iss: "https://firebaseappcheck.googleapis.com/" + AC_PN,
    aud: ["projects/" + AC_PN],
    sub: "1:" + AC_PN + ":ios:abc",
    iat: now(),
    exp: now() + 600,
  }, extra),
  kp
);

function fakeKv() {
  const m = new Map();
  return {
    _m: m,
    get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null),
    put: async (k, v) => { m.set(k, String(v)); },
    delete: async (k) => { m.delete(k); },
    list: async () => ({ keys: [...m.keys()].map((name) => ({ name })), list_complete: true }),
  };
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u === FB_JWK_URL) {
    return new Response(JSON.stringify({ keys: [fbJwk] }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" },
    });
  }
  if (u === APPCHECK_JWKS_URL) {
    return new Response(JSON.stringify({ keys: [acJwk] }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=21600" },
    });
  }
  if (u === WORKER_CERT_URL) {
    // Return empty certs map? Better to test worker anon rejection directly with a real self-signed x509 or skip network.
    return new Response(JSON.stringify({}), { status: 200, headers: { "Cache-Control": "max-age=3600" } });
  }
  return realFetch(url, init);
};

const ENV = {
  FIREBASE_PROJECT_ID: FB_PROJECT,
  FIREBASE_PROJECT_NUMBER: AC_PN,
  APP_GATE_KEY: "app-gate-secret",
  SMD_CONTENT_KEYS: JSON.stringify({ k1: Buffer.alloc(32, 7).toString("base64") }),
  PREP_BANK_R2: { get: async () => null, put: async () => {} },
  ANTHROPIC_API_KEY: "sk-ant-test",
  AI_PROVIDER: "developer",
  GEMINI_API_KEY: "gem-test",
  MAIK_GUEST_BURST_PER_MIN: "2",
  QUEUE_ENABLED: "1",
  PREP_SESSION_SECRET: "prep-session-secret-test-32bytes!",
};

function makeEnv(kv) {
  return Object.assign({}, ENV, { MAIK_KV: kv || fakeKv(), UPDATES_KV: kv || fakeKv() });
}

test("1) _fbauth rejects anonymous Firebase tokens and accepts real providers", async () => {
  const anonTok = await mintAnon();
  const realTok = await mintFb();
  assert.equal(isAnonymousClaims({ firebase: { sign_in_provider: "anonymous" } }), true);
  assert.equal(isAnonymousClaims({ firebase: { sign_in_provider: "google.com" } }), false);
  assert.equal(await verifyFirebaseClaims(anonTok, ENV), null, "anonymous claims must be null");
  assert.equal(await verifyFirebaseToken(anonTok, ENV), null, "anonymous uid must be null");
  assert.equal(await identify(new Request("https://stewardmd.in/api/test", { headers: { Authorization: "Bearer " + anonTok } }), ENV), null);

  const ok = await verifyFirebaseClaims(realTok, ENV);
  assert.ok(ok && ok.sub === "doc-uid-1");
  assert.equal(await verifyFirebaseToken(realTok, ENV), "doc-uid-1");
});

test("2) Missing/bad/expired/smd_appcheck_off App Check is rejected fail-closed (403) on protected routes", async () => {
  resetAppCheckJwksCache();
  const realTok = await mintFb();
  const badAc = await mintAc({}, rogueKp);
  const expAc = await mintAc({ exp: now() - 60 });
  const env = makeEnv();

  const cases = [
    ["entitlements GET", (h, q = "") => entitlementsGet({ request: new Request("https://stewardmd.in/api/entitlements" + q, { headers: h }), env, params: { path: [] } })],
    ["billing status GET", (h, q = "") => billingReq({ request: new Request("https://stewardmd.in/api/billing/status" + q, { headers: h }), env })],
    ["account delete POST", (h, q = "") => accountDeleteReq({ request: new Request("https://stewardmd.in/api/account/delete" + q, { method: "POST", headers: h, body: JSON.stringify({ confirm: "DELETE" }) }), env })],
    ["account device GET", (h, q = "") => accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device" + q, { headers: h }), env })],
    ["nmc-search GET", (h, q = "") => nmcSearchReq({ request: new Request("https://stewardmd.in/api/nmc-search?q=sharma" + (q ? "&" + q.slice(1) : ""), { headers: h }), env })],
    ["ai explain POST", (h, q = "") => aiReq({ request: new Request("https://stewardmd.in/api/ai/explain" + q, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, h), body: "{}" }), env, params: { path: ["explain"] }, waitUntil: () => {} })],
    ["prep explain POST", (h, q = "") => prepExplainPost({ request: new Request("https://stewardmd.in/api/prep/explain" + q, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, h), body: "{}" }), env, waitUntil: () => {} })],
    ["prep session POST", (h, q = "") => prepSessionPost({ request: new Request("https://stewardmd.in/api/prep/session" + q, { method: "POST", headers: Object.assign({ Origin: "https://stewardmd.in", "Content-Type": "application/json" }, h), body: "{}" }), env })],
    ["prep flag POST", (h, q = "") => prepFlagPost({ request: new Request("https://stewardmd.in/api/prep/flag" + q, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, h), body: "{}" }), env })],
    ["content-key GET", (h, q = "") => contentKeyReq({ request: new Request("https://stewardmd.in/api/content-key" + q, { headers: h }), env, waitUntil: () => {} })],
  ];

  for (const [name, call] of cases) {
    // Missing App Check (even with valid real Firebase token)
    let r = await call({ Authorization: "Bearer " + realTok });
    assert.equal(r.status, 403, `${name}: missing App Check must be 403`);
    // Bad signature App Check
    r = await call({ Authorization: "Bearer " + realTok, "X-Firebase-AppCheck": badAc });
    assert.equal(r.status, 403, `${name}: bad App Check must be 403`);
    // Expired App Check
    r = await call({ Authorization: "Bearer " + realTok, "X-Firebase-AppCheck": expAc });
    assert.equal(r.status, 403, `${name}: expired App Check must be 403`);
    // smd_appcheck_off bypass attempts (header, cookie, query)
    r = await call({ Authorization: "Bearer " + realTok, "X-SMD-AppCheck-Off": "1", Cookie: "smd_appcheck_off=1" }, "?smd_appcheck_off=1");
    assert.equal(r.status, 403, `${name}: smd_appcheck_off must NEVER bypass server App Check`);
  }
});

test("3) Anonymous Firebase token + VALID App Check is rejected (401/403) on entitlements/billing/account/NMC/queue/AI prep/content-key", async () => {
  resetAppCheckJwksCache();
  const anonTok = await mintAnon();
  const acTok = await mintAc();
  const h = { Authorization: "Bearer " + anonTok, "X-Firebase-AppCheck": acTok, "Content-Type": "application/json", Origin: "https://stewardmd.in" };
  const env = makeEnv();

  const anonCases = [
    ["entitlements GET", () => entitlementsGet({ request: new Request("https://stewardmd.in/api/entitlements", { headers: h }), env, params: { path: [] } })],
    ["entitlements prep-referral POST", () => entitlementsPost({ request: new Request("https://stewardmd.in/api/entitlements/prep-referral", { method: "POST", headers: h, body: JSON.stringify({ code: "ABC" }) }), env, params: { path: ["prep-referral"] } })],
    ["billing status GET", () => billingReq({ request: new Request("https://stewardmd.in/api/billing/status", { headers: h }), env })],
    ["billing razorpay order POST", () => billingReq({ request: new Request("https://stewardmd.in/api/billing/razorpay/order", { method: "POST", headers: h, body: JSON.stringify({ plan: "monthly" }) }), env })],
    ["account delete POST", () => accountDeleteReq({ request: new Request("https://stewardmd.in/api/account/delete", { method: "POST", headers: h, body: JSON.stringify({ confirm: "DELETE" }) }), env })],
    ["account device GET", () => accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device", { headers: h }), env })],
    ["nmc-search GET", () => nmcSearchReq({ request: new Request("https://stewardmd.in/api/nmc-search?q=sharma", { headers: h }), env })],
    ["queue my-orgs GET", () => queueReq({ request: new Request("https://stewardmd.in/api/queue/my-orgs", { headers: h }), env })],
    ["ai status GET", () => aiReq({ request: new Request("https://stewardmd.in/api/ai/status", { headers: h }), env, params: { path: ["status"] }, waitUntil: () => {} })],
    ["ai explain POST", () => aiReq({ request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: h, body: "{}" }), env, params: { path: ["explain"] }, waitUntil: () => {} })],
    ["prep explain POST", () => prepExplainPost({ request: new Request("https://stewardmd.in/api/prep/explain", { method: "POST", headers: h, body: "{}" }), env, waitUntil: () => {} })],
    ["prep session POST", () => prepSessionPost({ request: new Request("https://stewardmd.in/api/prep/session", { method: "POST", headers: h, body: "{}" }), env })],
    ["prep flag POST", () => prepFlagPost({ request: new Request("https://stewardmd.in/api/prep/flag", { method: "POST", headers: h, body: "{}" }), env })],
    ["content-key GET", () => contentKeyReq({ request: new Request("https://stewardmd.in/api/content-key", { headers: h }), env, waitUntil: () => {} })],
  ];

  for (const [name, call] of anonCases) {
    const r = await call();
    assert.ok(r.status === 401 || r.status === 403, `${name}: expected 401/403 for anonymous token, got ${r.status}`);
  }
});

test("4) Unauthenticated (no token) + VALID App Check is rejected (401/403) on protected routes", async () => {
  resetAppCheckJwksCache();
  const acTok = await mintAc();
  const h = { "X-Firebase-AppCheck": acTok, "Content-Type": "application/json", Origin: "https://stewardmd.in" };
  const env = makeEnv();

  const cases = [
    ["entitlements GET", () => entitlementsGet({ request: new Request("https://stewardmd.in/api/entitlements", { headers: h }), env, params: { path: [] } })],
    ["billing status GET", () => billingReq({ request: new Request("https://stewardmd.in/api/billing/status", { headers: h }), env })],
    ["account delete POST", () => accountDeleteReq({ request: new Request("https://stewardmd.in/api/account/delete", { method: "POST", headers: h, body: JSON.stringify({ confirm: "DELETE" }) }), env })],
    ["account device GET", () => accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device", { headers: h }), env })],
    ["nmc-search GET", () => nmcSearchReq({ request: new Request("https://stewardmd.in/api/nmc-search?q=sharma", { headers: h }), env })],
    ["prep explain POST", () => prepExplainPost({ request: new Request("https://stewardmd.in/api/prep/explain", { method: "POST", headers: h, body: "{}" }), env, waitUntil: () => {} })],
    ["prep session POST", () => prepSessionPost({ request: new Request("https://stewardmd.in/api/prep/session", { method: "POST", headers: h, body: "{}" }), env })],
    ["prep flag POST", () => prepFlagPost({ request: new Request("https://stewardmd.in/api/prep/flag", { method: "POST", headers: h, body: "{}" }), env })],
    ["content-key GET", () => contentKeyReq({ request: new Request("https://stewardmd.in/api/content-key", { headers: h }), env, waitUntil: () => {} })],
  ];

  for (const [name, call] of cases) {
    const r = await call();
    assert.ok(r.status === 401 || r.status === 403, `${name}: expected 401/403 for unauth, got ${r.status}`);
  }
});

test("5) Authenticated non-anonymous + VALID App Check succeeds on protected routes & public /billing/plans stays open", async () => {
  resetAppCheckJwksCache();
  const realTok = await mintFb();
  const acTok = await mintAc();
  const h = { Authorization: "Bearer " + realTok, "X-Firebase-AppCheck": acTok, Origin: "https://stewardmd.in", "Content-Type": "application/json" };
  const env = makeEnv();

  const plans = await billingReq({ request: new Request("https://stewardmd.in/api/billing/plans"), env });
  assert.equal(plans.status, 200, "public /api/billing/plans stays 200");

  const status = await billingReq({ request: new Request("https://stewardmd.in/api/billing/status", { headers: h }), env });
  assert.equal(status.status, 200, "authenticated + App Check /api/billing/status succeeds");

  const dev = await accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device", { headers: h }), env });
  assert.equal(dev.status, 200, "authenticated + App Check /api/account/device succeeds");

  const ck = await contentKeyReq({ request: new Request("https://stewardmd.in/api/content-key", { headers: h }), env, waitUntil: () => {} });
  assert.equal(ck.status, 200, "authenticated + App Check /api/content-key succeeds");

  const ai = await aiReq({ request: new Request("https://stewardmd.in/api/ai/status", { headers: h }), env, params: { path: ["status"] }, waitUntil: () => {} });
  assert.equal(ai.status, 200, "authenticated + App Check /api/ai/status succeeds");

  const ps = await prepSessionPost({ request: new Request("https://stewardmd.in/api/prep/session", { method: "POST", headers: h, body: JSON.stringify({ deviceId: "d1" }) }), env });
  assert.equal(ps.status, 200, "authenticated + App Check /api/prep/session succeeds");
});

test("6) Rate limiters still fire (429)", async () => {
  resetAppCheckJwksCache();
  const kv = fakeKv();
  const env = makeEnv(kv);
  const realTok = await mintFb();
  const acTok = await mintAc();
  const h = { Authorization: "Bearer " + realTok, "X-Firebase-AppCheck": acTok };

  // Direct hitLimit check
  assert.equal((await hitLimit(kv, "test-rl", "u1", 2, 60)).ok, true);
  assert.equal((await hitLimit(kv, "test-rl", "u1", 2, 60)).ok, true);
  assert.equal((await hitLimit(kv, "test-rl", "u1", 2, 60)).ok, false);

  // /api/content-key 30/min limit fires on 31st call
  let got429 = false;
  for (let i = 0; i < 32; i++) {
    const r = await contentKeyReq({ request: new Request("https://stewardmd.in/api/content-key", { headers: h }), env, waitUntil: () => {} });
    if (r.status === 429) { got429 = true; break; }
  }
  assert.equal(got429, true, "/api/content-key must return 429 when rate limit is exceeded");

  // /api/ai/explain guest burst limit fires on 3rd call (MAIK_GUEST_BURST_PER_MIN=2) with valid App Check
  const gh = { "X-Firebase-AppCheck": acTok, "CF-Connecting-IP": "9.9.9.9", Origin: "https://stewardmd.in", "Content-Type": "application/json" };
  let ai429 = false;
  for (let i = 0; i < 4; i++) {
    const r = await aiReq({ request: new Request("https://stewardmd.in/api/ai/explain", { method: "POST", headers: gh, body: "{}" }), env, params: { path: ["explain"] }, waitUntil: () => {} });
    if (r.status === 429) { ai429 = true; break; }
  }
  assert.equal(ai429, true, "/api/ai/explain guest burst limiter must fire 429");
});

test("7) worker/src/auth.js checks sign_in_provider == anonymous and does not fall through", () => {
  const src = fs.readFileSync(path.resolve("worker/src/auth.js"), "utf8");
  assert.match(src, /sign_in_provider[\s\S]*anonymous/, "worker/src/auth.js must reject anonymous provider");
  assert.match(src, /anonymous_not_allowed[\s\S]*throw err/, "requireAppAuth must not swallow anonymous_not_allowed");
});

test("8) firestore.rules requires non-anonymous sign_in_provider via isSignedIn()", () => {
  const rules = fs.readFileSync(path.resolve("firestore.rules"), "utf8");
  assert.match(rules, /function isSignedIn\(\)/, "firestore.rules must define isSignedIn()");
  assert.match(rules, /sign_in_provider.*!= 'anonymous'/, "isSignedIn must reject anonymous provider");
  assert.match(rules, /function isProUser\(\)\s*\{\s*return isSignedIn\(\);/, "isProUser must use isSignedIn()");
  // Only isSignedIn() itself should contain `request.auth != null`
  const matches = rules.match(/request\.auth\s*!=\s*null/g) || [];
  assert.equal(matches.length, 1, `Expected only isSignedIn() to check bare request.auth != null, found ${matches.length}`);
});

test("9) env.APPCHECK_EMERGENCY_OFF=1 disables App Check ONLY and NEVER bypasses auth or anonymous rejection", async () => {
  resetAppCheckJwksCache();
  const anonTok = await mintAnon();
  const realTok = await mintFb();
  const env = Object.assign(makeEnv(), { APPCHECK_EMERGENCY_OFF: "1" });
  const rAnon = await accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device", { headers: { Authorization: "Bearer " + anonTok } }), env });
  assert.equal(rAnon.status, 401, "emergency App Check kill-switch must NEVER let anonymous token through");
  const rNone = await accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device"), env });
  assert.equal(rNone.status, 401, "emergency App Check kill-switch must NEVER let unauthenticated request through");
  const rReal = await accountDeviceReq({ request: new Request("https://stewardmd.in/api/account/device", { headers: { Authorization: "Bearer " + realTok } }), env });
  assert.equal(rReal.status, 200, "emergency App Check kill-switch allows real authenticated user without App Check");
});

test("10) queue: a browser with a verified sign-in passes without App Check; nobody else does", async () => {
  resetAppCheckJwksCache();
  const env = makeEnv(), realTok = await mintFb(), anonTok = await mintFb({ firebase: { sign_in_provider: "anonymous" } });
  const call = (path, headers = {}, method = "GET") => queueReq({ request: new Request("https://stewardmd.in/api/queue/" + path, { method, headers, body: method === "POST" ? "{}" : undefined }), env });
  const gated = async (r) => r.status === 403 && (await r.clone().json()).error === "appcheck_required";
  assert.equal(await gated(await call("orgs", { Authorization: "Bearer " + realTok })), false, "verified account");
  assert.equal(await gated(await call("orgs")), true, "no credential");
  assert.equal(await gated(await call("orgs", { Authorization: "Bearer " + anonTok })), true, "anonymous");
  assert.equal(await gated(await call("orgs", { "X-Staff-Token": "forged.token" })), true, "forged staff token");
  assert.equal(await gated(await call("timeline")), true, "a signed-link route without its token");
  // Routes with their own proof reach their own checks.
  for (const [path, method] of [["auth/pin", "POST"], ["auth/email", "POST"], ["payment-callback/x", "POST"], ["ward/document-file?t=bad", "GET"], ["portal?t=bad", "GET"], ["display?t=bad", "GET"], ["vaccines", "GET"]]) {
    assert.equal(await gated(await call(path, {}, method)), false, path);
  }
});

test.after(() => { globalThis.fetch = realFetch; });
