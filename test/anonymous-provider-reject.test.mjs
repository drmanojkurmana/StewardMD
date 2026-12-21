/* test/anonymous-provider-reject.test.mjs — Firebase Anonymous Auth is not a signed-in clinician.
 *
 * An anonymous ID token is a fully valid RS256 Firebase token (sign_in_provider "anonymous", no
 * email/phone) minted for anyone who asks. It used to pass verifyFirebaseClaims, so it counted as
 * signed-in on every protected surface funnelled through _fbauth.js: AI authorise(), billing,
 * queue identify(), NMC search, pglog, entitlements. Now the one central verifier rejects it, so
 * an anonymous token behaves exactly like no token. Real providers are untouched.
 * Also pins: no smd_appcheck_off client kill-switch, worker auth rejects anonymous too,
 * firestore.rules isRealUser() outside the guest sharedCases surface, NMC/billing rate limits.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { verifyFirebaseClaims, verifyFirebaseToken, identify as fbIdentify, isAnonymousClaims } from "../functions/_fbauth.js";
import { identify as usageIdentify } from "../functions/_usage.js";
import { onRequest as nmcOnRequest } from "../functions/api/nmc-search.js";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
const jwkFb = Object.assign({}, pub, { kid: "f1", alg: "RS256", use: "sig" });
async function sign(claims) {
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "f1", typ: "JWT" }));
  const p = b64u(JSON.stringify(claims));
  return h + "." + p + "." + b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(h + "." + p)));
}
const now = () => Math.floor(Date.now() / 1000);
const fbJwt = (claims) => sign(Object.assign({
  aud: "stewardmd-498ec", iss: "https://securetoken.google.com/stewardmd-498ec",
  sub: "u1", iat: now(), exp: now() + 600,
}, claims || {}));
const anonJwt = () => fbJwt({ sub: "anon1", firebase: { identities: {}, sign_in_provider: "anonymous" } });
const googleJwt = () => fbJwt({ email: "doc@example.com", email_verified: true, firebase: { identities: { email: ["doc@example.com"] }, sign_in_provider: "google.com" } });
const phoneJwt = () => fbJwt({ phone_number: "+919999999999", firebase: { identities: { phone: ["+919999999999"] }, sign_in_provider: "phone" } });

const realFetch = globalThis.fetch;
globalThis.fetch = async (u, i) => {
  if (String(u).indexOf("securetoken@system.gserviceaccount.com") >= 0) {
    return new Response(JSON.stringify({ keys: [jwkFb] }), { headers: { "Cache-Control": "public, max-age=3600" } });
  }
  return realFetch(u, i);
};
const ENV = {};
const reqWith = async (tok) => new Request("https://stewardmd.in/api/nmc-search?q=test", { headers: { Authorization: "Bearer " + tok } });

test("isAnonymousClaims: only the anonymous provider", () => {
  assert.equal(isAnonymousClaims({ firebase: { sign_in_provider: "anonymous" } }), true);
  assert.equal(isAnonymousClaims({ firebase: { sign_in_provider: "google.com" } }), false);
  assert.equal(isAnonymousClaims({ firebase: { sign_in_provider: "phone" } }), false);
  assert.equal(isAnonymousClaims({}), false);
  assert.equal(isAnonymousClaims(null), false);
});

test("verifyFirebaseClaims/Token: anonymous rejected, real providers accepted", async () => {
  assert.equal(await verifyFirebaseClaims(await anonJwt(), ENV), null, "anonymous claims");
  assert.equal(await verifyFirebaseToken(await anonJwt(), ENV), null, "anonymous uid");
  assert.equal((await verifyFirebaseClaims(await googleJwt(), ENV)).sub, "u1", "google still works");
  assert.equal((await verifyFirebaseClaims(await phoneJwt(), ENV)).sub, "u1", "phone (no email) still works");
});

test("identify(): anonymous is nobody / guest, never signed-in", async () => {
  assert.equal(await fbIdentify(await reqWith(await anonJwt()), ENV), null, "billing/queue identify");
  const who = await usageIdentify(await reqWith(await anonJwt()), ENV);
  assert.equal(who.guest, true, "AI/NMC usage identify buckets anonymous as guest");
  const real = await usageIdentify(await reqWith(await googleJwt()), ENV);
  assert.equal(real.guest, false, "google user is signed-in");
});

test("NMC search: anonymous token gets 401/403 like a guest", async () => {
  const res = await nmcOnRequest({ request: await reqWith(await anonJwt()), env: {}, waitUntil: () => {} });
  assert.ok(res.status === 401 || res.status === 403, `expected 401/403, got ${res.status}`);
});

test("no client App Check kill-switch; server gates fail closed", () => {
  const client = fs.readFileSync(path.resolve("app-check-init.js"), "utf8");
  assert.doesNotMatch(client, /getItem\("smd_appcheck_off"\)/, "kill-switch read must be gone");
  assert.match(client, /removeItem\("smd_appcheck_off"\)/, "stale key cleared and ignored");
  const worker = fs.readFileSync(path.resolve("worker/src/auth.js"), "utf8");
  assert.match(worker, /sign_in_provider === "anonymous"/, "worker rejects anonymous");
  const rules = fs.readFileSync(path.resolve("firestore.rules"), "utf8");
  assert.match(rules, /function isRealUser\(\)/, "firestore isRealUser");
  assert.match(rules, /sign_in_provider.*!= 'anonymous'/, "firestore rejects anonymous outside sharedCases");
});

test("NMC + billing writes are rate limited (webhooks exempt)", () => {
  const nmc = fs.readFileSync(path.resolve("functions/api/nmc-search.js"), "utf8");
  assert.match(nmc, /hitLimit\(usageKv\(env\), "nmc-search"/);
  assert.match(nmc, /hitLimit\(usageKv\(env\), "nmc-search-ip"/);
  const billing = fs.readFileSync(path.resolve("functions/api/billing/[[path]].js"), "utf8");
  assert.match(billing, /hitLimit\(usageKv\(env\), "billing-post"/);
  assert.match(billing, /isProviderHook/, "provider webhooks exempt from the burst cap");
});
