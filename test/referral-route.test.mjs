// HTTP route tests for functions/api/referral/[[path]].js (mocking auth, Firebase admin, and entitlement grants).
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import * as realAuth from "../functions/_fbauth.js";
import * as realAdmin from "../functions/_fbadmin.js";
import * as realEnt from "../functions/_entitlement.js";
import * as realPrep from "../functions/_prep_pro.js";

const NOW = Date.parse("2026-12-09T10:00:00Z");

function fakeKv() {
  const m = new Map();
  return {
    m,
    get: async (k, t) => {
      const v = m.get(k);
      return v == null ? null : (t === "json" ? JSON.parse(v) : v);
    },
    put: async (k, v) => { m.set(k, String(v)); },
    delete: async (k) => { m.delete(k); },
    list: async () => ({ keys: [...m.keys()].map((name) => ({ name })), list_complete: true }),
  };
}

test("HTTP route /api/referral/*: off by default (404), auth gate (401), pending + claim + reject paths", async () => {
  const kv = fakeKv();
  let caller = null;
  const grants = [];
  const claimsDb = {
    ref1: { phoneVerified: true, verified: true },
    u2: { phoneVerified: true, verified: true },
    unv: { phoneVerified: true },
  };
  const usersDb = {
    ref1: { uid: "ref1", email: "ref1@hospital.in" },
    u2: { uid: "u2", email: "u2@hospital.in" },
    unv: { uid: "unv", email: "unv@hospital.in" },
  };

  mock.module("../functions/_fbauth.js", {
    namedExports: Object.assign({}, realAuth, {
      identify: async () => (caller ? "fb:" + caller : null),
      verifiedClaimsFor: async () => (caller ? Object.assign({ sub: caller, email: usersDb[caller].email }, claimsDb[caller]) : null),
    }),
  });
  mock.module("../functions/_fbadmin.js", {
    namedExports: Object.assign({}, realAdmin, {
      getUserClaims: async (_env, uid) => claimsDb[uid] || {},
      lookupUserByUid: async (_env, uid) => usersDb[uid] || null,
    }),
  });
  mock.module("../functions/_entitlement.js", {
    namedExports: Object.assign({}, realEnt, {
      grantPro: async (_env, uid, o) => { grants.push({ uid, o }); return { ok: true, uid, proExp: NOW + 30 * 86400000 }; },
    }),
  });
  mock.module("../functions/_prep_pro.js", {
    namedExports: Object.assign({}, realPrep),
  });

  const { onRequest } = await import("../functions/api/referral/[[path]].js?route-test");

  // Flag OFF -> 404
  const offRes = await onRequest({
    env: { MAIK_KV: kv },
    params: { path: [] },
    request: new Request("https://stewardmd.in/api/referral"),
  });
  assert.equal(offRes.status, 404);

  const env = { MAIK_KV: kv, REFERRAL2_ON: "1" };

  // Unauthenticated -> 401
  const anonRes = await onRequest({
    env,
    params: { path: [] },
    request: new Request("https://stewardmd.in/api/referral"),
  });
  assert.equal(anonRes.status, 401);

  // Referrer gets personal code
  caller = "ref1";
  const getRes = await onRequest({
    env,
    params: { path: ["code"] },
    request: new Request("https://stewardmd.in/api/referral/code"),
  });
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.ok, true);
  assert.equal(getBody.code.length, 8);

  // Unverified invitee rejected with 403
  caller = "unv";
  const unvRes = await onRequest({
    env,
    params: { path: ["claim"] },
    request: new Request("https://stewardmd.in/api/referral/claim", {
      method: "POST",
      body: JSON.stringify({ code: getBody.code }),
    }),
  });
  assert.equal(unvRes.status, 403);
  assert.equal((await unvRes.json()).error, "verification-required");

  // Invitee saves pending then claims
  caller = "u2";
  const pendRes = await onRequest({
    env,
    params: { path: ["pending"] },
    request: new Request("https://stewardmd.in/api/referral/pending", {
      method: "POST",
      body: JSON.stringify({ code: getBody.code }),
    }),
  });
  assert.equal(pendRes.status, 200);
  assert.equal((await pendRes.json()).pending, true);

  const claimRes = await onRequest({
    env,
    params: { path: ["claim"] },
    request: new Request("https://stewardmd.in/api/referral/claim", {
      method: "POST",
      body: JSON.stringify({ code: getBody.code }),
    }),
  });
  assert.equal(claimRes.status, 200);
  const claimBody = await claimRes.json();
  assert.equal(claimBody.ok, true);
  assert.equal(claimBody.days, 30);
  assert.equal(grants.length, 2);

  // Double claim -> idempotent, no extra grants
  const claimRes2 = await onRequest({
    env,
    params: { path: ["claim"] },
    request: new Request("https://stewardmd.in/api/referral/claim", {
      method: "POST",
      body: JSON.stringify({ code: getBody.code }),
    }),
  });
  assert.equal(claimRes2.status, 200);
  assert.equal((await claimRes2.json()).already, true);
  assert.equal(grants.length, 2);
});
