/* test/verifications-action.test.mjs — emailed verification action links (secvlink Finding 1).
 *
 * The emailed GET link must never change state (inbox link scanners and prefetchers fetch
 * links): it opens a confirm page whose POST does the approve/reject. The HMAC covers
 * uid|action|reg|exp (7-day expiry), so a tampered reg, a swapped action, an expired link
 * and old-format links (no exp, signed uid|action only) are all refused with no change.
 * Every value interpolated into the returned HTML is escaped.
 *
 * Signatures here are computed independently with node:crypto, pinning the payload format.
 * Firebase admin, auth and email are mocked (same pattern as trial-once-routes.test.mjs);
 * the KV is in memory. node --test --experimental-test-module-mocks test/verifications-action.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

const CLAIMS = new Map();
const realAdmin = await import("../functions/_fbadmin.js");
const realAuth = await import("../functions/_fbauth.js");
const realEmail = await import("../functions/_email.js");
mock.module("../functions/_fbadmin.js", { namedExports: { ...realAdmin,
  getUserClaims: async (env, uid) => ({ ...(CLAIMS.get(uid) || {}) }),
  mergeUserClaims: async (env, uid, patch) => {
    const c = { ...(CLAIMS.get(uid) || {}) };
    for (const k of Object.keys(patch)) { if (patch[k] === null) delete c[k]; else c[k] = patch[k]; }
    CLAIMS.set(uid, c);
  },
  lookupUidByEmail: async () => null, setUserPassword: async () => {}, serviceAccountToken: async () => "",
  setUserClaims: async () => {}, getUserRecord: async () => null, setUserDisabled: async () => {}, deleteUser: async () => {},
  lookupUserByUid: async () => null, summarizeUser: (u) => u,
} });
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth,
  verifyFirebaseToken: async (tok) => (String(tok).startsWith("tok-") ? String(tok).slice(4) : null),
  verifiedClaimsFor: async () => null,
} });
mock.module("../functions/_email.js", { namedExports: { ...realEmail,
  emailVerified: async () => {}, emailTraineeVerified: async () => {}, emailFailed: async () => {},
  emailOtp: async () => {}, emailResetCode: async () => {}, emailTempPassword: async () => {}, emailProConfirmation: async () => {},
} });

const verifications = await import("../functions/api/verifications/[[path]].js");

const SECRET = "admintok";
const DAY = 86400000;
function memKV(seed) {
  const m = new Map(Object.entries(seed || {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    _m: m,
    async get(k, t) { const v = m.get(k); if (v == null) return null; return t === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}
function env(store) {
  return { CASES_KV: store, MAIK_KV: store, TRIAL_PEPPER: "pep", TRIAL_ONCE_ON: "0", VERIFY_ADMIN_TOKEN: SECRET,
           GEMINI_API_KEY: "g", FIREBASE_SERVICE_ACCOUNT: "{}" };
}
// Independent signer: HMAC-SHA256 hex over uid|action|reg|exp.
const sign = (uid, action, reg, exp) => createHmac("sha256", SECRET).update(`${uid}|${action}|${reg}|${exp}`).digest("hex");
const oldSign = (uid, action) => createHmac("sha256", SECRET).update(`${uid}|${action}`).digest("hex");

function link(store, opts) {
  const o = Object.assign({ uid: "u1", do: "approve", reg: "REG1", exp: Date.now() + 7 * DAY }, opts || {});
  o.sig = o.sig || sign(o.uid, o.do, o.reg, o.exp);
  return o;
}
async function call(store, method, params, asForm) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ""));
  let req;
  if (method === "POST" && asForm) {
    req = new Request("https://x/api/verifications/action", { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: qs.toString() });
  } else {
    req = new Request("https://x/api/verifications/action?" + qs.toString(), { method });
  }
  const r = await verifications.onRequest({ request: req, env: env(store), params: { path: ["action"] } });
  return { status: r.status, text: await r.text() };
}
const seed = (extra) => memKV({ "icu:doctor:u1": Object.assign(
  { uid: "u1", email: "doc@x.in", status: "pending", role: "doctor", extractedRegNo: "REG1" }, extra || {}) });
const snapshot = (store) => JSON.stringify({ kv: [...store._m], claims: [...CLAIMS] });

test("GET valid link: confirm page with a POST form, and nothing changes", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const r = await call(store, "GET", link(store));
  assert.match(r.text, /Confirm verification action/);
  assert.match(r.text, /<form method="post" action="\/api\/verifications\/action">/);
  assert.match(r.text, /doc@x\.in/);
  assert.equal(snapshot(store), before, "GET must not approve, reject or claim anything");
  assert.notEqual(CLAIMS.get("u1")?.verified, true);
});

test("GET valid reject link: confirm page, nothing changes", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const r = await call(store, "GET", link(store, { do: "reject" }));
  assert.match(r.text, /Block this account/);
  assert.equal(snapshot(store), before);
});

test("POST valid approve (form body, as the confirm page sends): doctor verified", async () => {
  CLAIMS.clear();
  const store = seed();
  const r = await call(store, "POST", link(store), true);
  assert.match(r.text, /Doctor verified/);
  assert.equal(CLAIMS.get("u1").verified, true);
  assert.equal(CLAIMS.get("u1").regNo, "REG1");
  assert.equal(JSON.parse(store._m.get("icu:doctor:u1")).status, "verified");
});

test("POST valid approve (query string): works too", async () => {
  CLAIMS.clear();
  const store = seed();
  const r = await call(store, "POST", link(store), false);
  assert.match(r.text, /Doctor verified/);
  assert.equal(CLAIMS.get("u1").verified, true);
});

test("POST valid reject: account blocked", async () => {
  CLAIMS.clear();
  const store = seed();
  const r = await call(store, "POST", link(store, { do: "reject" }), true);
  assert.match(r.text, /Access blocked/);
  assert.equal(JSON.parse(store._m.get("icu:doctor:u1")).status, "rejected");
});

test("tampered reg number is refused on POST (reg is inside the HMAC)", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const good = link(store);
  const r = await call(store, "POST", { ...good, reg: "OTHER9" }, true);
  assert.match(r.text, /could not be verified/);
  assert.equal(snapshot(store), before, "nothing changed");
  assert.notEqual(CLAIMS.get("u1")?.verified, true);
});

test("tampered signature and swapped action are refused", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const good = link(store);
  let r = await call(store, "POST", { ...good, sig: "0".repeat(64) }, true);
  assert.match(r.text, /could not be verified/);
  r = await call(store, "POST", { ...good, do: "reject" }, true);   // approve sig reused for reject
  assert.match(r.text, /could not be verified/);
  assert.equal(snapshot(store), before);
});

test("expired link is refused on GET and POST", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const expired = link(store, { exp: Date.now() - 1000 });
  const g = await call(store, "GET", expired);
  assert.match(g.text, /could not be verified/);
  const p = await call(store, "POST", expired, true);
  assert.match(p.text, /could not be verified/);
  assert.equal(snapshot(store), before, "expired link changed nothing");
});

test("old-format link (no exp, uid|action signature) shows the expired page and does not act", async () => {
  CLAIMS.clear();
  const store = seed();
  const before = snapshot(store);
  const old = { uid: "u1", do: "approve", reg: "REG1", sig: oldSign("u1", "approve") };
  const g = await call(store, "GET", old);
  assert.match(g.text, /Link expired/);
  assert.match(g.text, /admin console/);
  const p = await call(store, "POST", old, true);
  assert.match(p.text, /Link expired/);
  assert.equal(snapshot(store), before, "old-format link changed nothing");
  assert.notEqual(CLAIMS.get("u1")?.verified, true);
});

test("confirm page escapes every interpolated value", async () => {
  CLAIMS.clear();
  const evilEmail = '"><script>alert(1)</script>@x.in';
  const evilReg = 'R<svg onload=alert(1)>';
  const store = seed({ email: evilEmail });
  const r = await call(store, "GET", link(store, { reg: evilReg }));
  assert.match(r.text, /Confirm verification action/);
  assert.ok(!r.text.includes("<script>alert(1)</script>"), "raw script tag leaked into the page");
  assert.ok(!r.text.includes(evilReg), "raw reg value leaked into the page");
  assert.match(r.text, /&lt;script&gt;/);
  assert.match(r.text, /&lt;svg/);
  assert.ok(!r.text.includes("&amp;lt;"), "reg number must be escaped once, not double-escaped, in the visible sentence");
});

test("result page escapes stored values", async () => {
  CLAIMS.clear();
  const evilReg = "R<img src=x onerror=alert(1)>";
  const store = seed();
  // Sign the hostile reg number itself, so the POST is valid and the reg lands in the record.
  const r = await call(store, "POST", link(store, { reg: evilReg }), true);
  assert.match(r.text, /Doctor verified/);
  assert.ok(!r.text.includes("<img src=x"), "raw reg value leaked into the result page");
  assert.match(r.text, /&lt;img/);
});
