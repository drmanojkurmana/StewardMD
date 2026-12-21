// Run: node --test --experimental-test-module-mocks test/security-owner-email-otp.test.mjs
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const realAuth = await import("../functions/_fbauth.js");
const realAdmin = await import("../functions/_fbadmin.js");
const realEmail = await import("../functions/_email.js");

const OWNER = "drmanojkurmana@gmail.com";
let CLAIMS = null;           // claims the mocked verifier returns for any bearer token
let SENT = 0;
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth,
  verifyFirebaseClaims: async () => CLAIMS,
} });
mock.module("../functions/_fbadmin.js", { namedExports: { ...realAdmin,
  lookupUidByEmail: async () => ({ uid: "u1" }),
} });
mock.module("../functions/_email.js", { namedExports: { ...realEmail,
  emailResetCode: async () => { SENT++; return { ok: true }; },
} });

const { isOwnerClaims } = await import("../functions/_entitlement.js");
const cohort = await import("../functions/_prep-cohort.js");
const verifications = await import("../functions/api/verifications/[[path]].js");
const auth = await import("../functions/api/auth/[[path]].js");

function memKV() {
  const m = new Map();
  return {
    async get(k, t) { const v = m.get(k); if (v == null) return null; return t === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [], list_complete: true }; },
    _m: m,
  };
}

test("an unverified owner address is not an owner", () => {
  for (const fn of [isOwnerClaims, cohort.isOwnerClaims]) {
    assert.equal(fn({}, { email: OWNER, email_verified: false }), false);
    assert.equal(fn({}, { email: OWNER }), false);
    assert.equal(fn({}, { email: OWNER, email_verified: true }), true);
  }
});

test("verifications admin refuses an unverified owner address", async () => {
  const env = { CASES_KV: memKV(), VERIFY_ADMIN_TOKEN: "t" };
  const list = () => verifications.onRequest({
    request: new Request("https://x/api/verifications", { headers: { Authorization: "Bearer x" } }),
    env, params: { path: [] }, waitUntil: () => {},
  });
  CLAIMS = { sub: "u9", email: OWNER, email_verified: false };
  assert.ok([401, 403].includes((await list()).status));
  CLAIMS = { sub: "u9", email: OWNER, email_verified: true };
  assert.equal((await list()).status, 200);
});

const reset = (env, email, ip, action = "reset-request") => auth.onRequestPost({
  request: new Request("https://x/api/auth/" + action, { method: "POST", headers: { "CF-Connecting-IP": ip },
    body: JSON.stringify({ email, code: "000000", newPassword: "longenough1" }) }),
  env, params: { path: [action] },
});

test("reset codes are capped per address per day", async () => {
  const store = memKV(), env = { CASES_KV: store };
  SENT = 0;
  for (let i = 0; i < auth.CODES_PER_DAY + 3; i++) {
    store._m.delete("reset:rl:a@b.co");   // step over the 60 s resend throttle
    const r = await reset(env, "a@b.co", "10.0.0." + i);
    assert.equal(r.status, 200);          // same answer over the cap: nothing to enumerate
  }
  assert.equal(SENT, auth.CODES_PER_DAY);
});

test("reset routes are capped per IP", async () => {
  for (const action of ["reset-request", "reset-verify"]) {
    const env = { CASES_KV: memKV() };
    let last;
    for (let i = 0; i <= auth.RESET_IP_PER_10MIN; i++) last = await reset(env, "u" + i + "@b.co", "1.2.3.4", action);
    assert.equal(last.status, 429, action);
  }
});
