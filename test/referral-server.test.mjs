// Unit tests for two-sided referral (functions/_referral.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../functions/_referral.js";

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

function makeDeps(kv, opts) {
  opts = opts || {};
  const proGrants = [];
  const prepGrants = [];
  const claimsMap = Object.assign({}, opts.claims || {});
  const usersMap = Object.assign({}, opts.users || {});
  const lcMap = Object.assign({}, opts.lifecycle || {});
  const prepUsers = new Set(opts.prepUsers || []);

  const deps = {
    kv,
    proGrants,
    prepGrants,
    claimsMap,
    usersMap,
    lcMap,
    getUserClaims: async (_env, uid) => claimsMap[uid] || {},
    lookupUser: async (_env, uid) => usersMap[uid] || null,
    getLifecycle: async (_env, uid) => lcMap[uid] || null,
    isPrepUser: async (_env, uid) => prepUsers.has(uid),
    grantPro: async (_env, uid, o) => {
      proGrants.push({ uid, opts: o });
      return { ok: true, uid, forever: false, proExp: NOW + (o.days || 30) * 86400000 };
    },
    grantPrep: async (_env, uid, o) => {
      prepGrants.push({ uid, opts: o });
      return { ok: true, uid, prepPro: { active: true, until: NOW + (o.days || 30) * 86400000, source: o.source } };
    },
  };
  return deps;
}

test("canonicalEmail catches +tags, Gmail dots, googlemail, and Apple mail domain aliases without false-positives", () => {
  assert.equal(R.canonicalEmail("Dr.Smith+ref1@gmail.com"), "drsmith@gmail.com");
  assert.equal(R.canonicalEmail("drsmith@googlemail.com"), "drsmith@gmail.com");
  assert.equal(R.canonicalEmail("alice+1@me.com"), "alice@icloud.com");
  assert.equal(R.canonicalEmail("alice@mac.com"), "alice@icloud.com");
  assert.equal(R.canonicalEmail("dr.a+test@apollohospitals.com"), "dr.a@apollohospitals.com");
  assert.notEqual(R.canonicalEmail("dr.a@apollohospitals.com"), R.canonicalEmail("dr.b@apollohospitals.com"));
});

test("personal invite code: one unambiguous code per uid, idempotent", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, { users: { u1: { uid: "u1", email: "doc1@hospital.org" }, u2: { uid: "u2", email: "doc2@hospital.org" } } });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };

  const s1 = await R.getReferralStatus(env, "u1", { now: NOW }, deps);
  const s2 = await R.getReferralStatus(env, "u1", { now: NOW + 1000 }, deps);
  const s3 = await R.getReferralStatus(env, "u2", { now: NOW + 2000 }, deps);

  assert.equal(s1.ok, true);
  assert.equal(s1.code.length, 8);
  assert.match(s1.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
  assert.equal(s2.code, s1.code, "idempotent per uid");
  assert.notEqual(s3.code, s1.code, "distinct users get distinct codes");
  assert.equal(s1.maxPerMonth, 10);
  assert.equal(s1.rewardDays, 30);
});

test("claim happy path: verified invitee (phone + doctor or trainee) rewards BOTH with 30 days grantPro", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: {
      ref1: { phoneVerified: true, verified: true },
      u2: { phoneVerified: true, verified: true },
      u3: { phoneVerified: true, traineeVerified: true },
    },
    users: {
      ref1: { uid: "ref1", email: "senior@aiims.edu" },
      u2: { uid: "u2", email: "junior@aiims.edu" },
      u3: { uid: "u3", email: "intern@aiims.edu" },
    },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const refStatus = await R.getReferralStatus(env, "ref1", { now: NOW }, deps);

  const c1 = await R.claimReferral(env, "u2", { code: refStatus.code.toLowerCase() }, { now: NOW }, deps);
  assert.equal(c1.ok, true);
  assert.equal(c1.already, false);
  assert.equal(c1.days, 30);
  assert.equal(c1.rewardType, "pro");
  assert.equal(c1.referrerRewarded, true);
  assert.equal(c1.refereeRewarded, true);
  assert.deepEqual(deps.proGrants, [
    { uid: "u2", opts: { days: 30, source: "referral" } },
    { uid: "ref1", opts: { days: 30, source: "referral" } },
  ]);

  const c2 = await R.claimReferral(env, "u3", { code: refStatus.code }, { now: NOW + 1000 }, deps);
  assert.equal(c2.ok, true);
  assert.equal(deps.proGrants.length, 4);

  const after = await R.getReferralStatus(env, "ref1", { now: NOW + 2000 }, deps);
  assert.equal(after.count, 2);
  assert.equal(after.daysEarned, 60);
  assert.equal(after.monthCount, 2);
});

test("claim happy path (prep): product='prep' awards 30 days grantPrep to BOTH", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: { ref1: { phoneVerified: true, traineeVerified: true }, u2: { phoneVerified: true, traineeVerified: true } },
    users: { ref1: { uid: "ref1", email: "a@gmail.com" }, u2: { uid: "u2", email: "b@gmail.com" } },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const refStatus = await R.getReferralStatus(env, "ref1", { now: NOW }, deps);

  const res = await R.claimReferral(env, "u2", { code: refStatus.code, product: "prep" }, { now: NOW }, deps);
  assert.equal(res.ok, true);
  assert.equal(res.rewardType, "prep");
  assert.equal(deps.proGrants.length, 0);
  assert.equal(deps.prepGrants.length, 2);
  assert.deepEqual(deps.prepGrants.map((g) => [g.uid, g.opts.days, g.opts.source]), [
    ["u2", 30, "referral"],
    ["ref1", 30, "referral"],
  ]);
});

test("double claim: same code is idempotent (no extra reward); different code returns 409; concurrent race rewards once", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: { u2: { phoneVerified: true, verified: true }, u3: { phoneVerified: true, verified: true } },
    users: {
      ref1: { uid: "ref1", email: "r1@gmail.com" },
      ref2: { uid: "ref2", email: "r2@gmail.com" },
      u2: { uid: "u2", email: "u2@gmail.com" },
      u3: { uid: "u3", email: "u3@gmail.com" },
    },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const s1 = await R.getReferralStatus(env, "ref1", { now: NOW }, deps);
  const s2 = await R.getReferralStatus(env, "ref2", { now: NOW }, deps);

  const r1 = await R.claimReferral(env, "u2", { code: s1.code }, { now: NOW }, deps);
  assert.equal(r1.ok, true);
  assert.equal(deps.proGrants.length, 2);

  // Replay same code -> already:true, zero new grants
  const r2 = await R.claimReferral(env, "u2", { code: s1.code }, { now: NOW + 1000 }, deps);
  assert.equal(r2.ok, true);
  assert.equal(r2.already, true);
  assert.equal(deps.proGrants.length, 2);

  // Different referrer code -> 409 already-claimed, zero new grants
  const r3 = await R.claimReferral(env, "u2", { code: s2.code }, { now: NOW + 2000 }, deps);
  assert.equal(r3.ok, false);
  assert.equal(r3.error, "already-claimed");
  assert.equal(r3.status, 409);
  assert.equal(deps.proGrants.length, 2);

  // Concurrent race for u3
  const [ra, rb] = await Promise.all([
    R.claimReferral(env, "u3", { code: s1.code }, { now: NOW + 3000 }, deps),
    R.claimReferral(env, "u3", { code: s1.code }, { now: NOW + 3000 }, deps),
  ]);
  assert.equal([ra, rb].filter((x) => x.ok && !x.already).length, 1);
  assert.equal([ra, rb].filter((x) => x.ok && x.already).length, 1);
  assert.equal(deps.proGrants.length, 4);
  assert.equal((await R.getReferralStatus(env, "ref1", { now: NOW + 4000 }, deps)).count, 2);
});

test("self-referral rejected: own code and same verified phone", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: { u1: { phoneVerified: true, verified: true }, u2: { phoneVerified: true, verified: true } },
    users: { u1: { uid: "u1", email: "a@gmail.com" }, u2: { uid: "u2", email: "b@gmail.com" } },
    lifecycle: { u1: { phone: "919876543210" }, u2: { phone: "+919876543210" } },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const s1 = await R.getReferralStatus(env, "u1", { now: NOW }, deps);

  const self = await R.claimReferral(env, "u1", { code: s1.code }, { now: NOW }, deps);
  assert.equal(self.ok, false);
  assert.equal(self.error, "self-referral");
  assert.equal(self.status, 400);

  const samePhone = await R.claimReferral(env, "u2", { code: s1.code }, { now: NOW }, deps);
  assert.equal(samePhone.ok, false);
  assert.equal(samePhone.error, "self-referral");
  assert.equal(deps.proGrants.length, 0);
});

test("same-device and same-email-domain-alias tricks rejected", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: {
      u2: { phoneVerified: true, verified: true },
      u3: { phoneVerified: true, verified: true },
      u4: { phoneVerified: true, verified: true },
      u5: { phoneVerified: true, verified: true },
    },
    users: {
      ref1: { uid: "ref1", email: "dr.mehta@gmail.com" },
      u2: { uid: "u2", email: "other@gmail.com" },
      u3: { uid: "u3", email: "drmehta+alt@gmail.com" },
      u4: { uid: "u4", email: "d.r.m.e.h.t.a@googlemail.com" },
      u5: { uid: "u5", email: "realcolleague@gmail.com" },
    },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const reqRef = new Request("https://stewardmd.in/api/referral", { headers: { "X-SMD-HW": "hw-device-1111" } });
  const s1 = await R.getReferralStatus(env, "ref1", { request: reqRef, now: NOW }, deps);

  // Same device header as referrer
  const reqSameDev = new Request("https://stewardmd.in/api/referral/claim", { headers: { "X-SMD-HW": "hw-device-1111" } });
  const dBlock = await R.claimReferral(env, "u2", { code: s1.code }, { request: reqSameDev, now: NOW }, deps);
  assert.equal(dBlock.ok, false);
  assert.equal(dBlock.error, "same-device");
  assert.equal(dBlock.status, 403);

  // +tag email alias
  const eBlock1 = await R.claimReferral(env, "u3", { code: s1.code }, { now: NOW }, deps);
  assert.equal(eBlock1.ok, false);
  assert.equal(eBlock1.error, "same-email-alias");

  // Gmail dot + googlemail alias
  const eBlock2 = await R.claimReferral(env, "u4", { code: s1.code }, { now: NOW }, deps);
  assert.equal(eBlock2.ok, false);
  assert.equal(eBlock2.error, "same-email-alias");

  // Distinct colleague succeeds, and device reuse by u2 on a different uid is also blocked
  const reqU5 = new Request("https://stewardmd.in/api/referral/claim", { headers: { "X-SMD-Device": "dev-u5-9999" } });
  const ok = await R.claimReferral(env, "u5", { code: s1.code }, { request: reqU5, now: NOW }, deps);
  assert.equal(ok.ok, true);

  const reqReuse = new Request("https://stewardmd.in/api/referral/claim", { headers: { "X-SMD-Device": "dev-u5-9999" } });
  const dReuse = await R.claimReferral(env, "u2", { code: s1.code }, { request: reqReuse, now: NOW }, deps);
  assert.equal(dReuse.ok, false);
  assert.equal(dReuse.error, "same-device");
});

test("monthly cap per referrer: enforces REFERRAL_MAX_PER_MONTH and resets next month", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: {
      u1: { phoneVerified: true, verified: true },
      u2: { phoneVerified: true, verified: true },
      u3: { phoneVerified: true, verified: true },
    },
    users: {
      ref1: { uid: "ref1", email: "r@h.org" },
      u1: { uid: "u1", email: "u1@h.org" },
      u2: { uid: "u2", email: "u2@h.org" },
      u3: { uid: "u3", email: "u3@h.org" },
    },
  });
  const env = { REFERRAL2_ON: "1", REFERRAL_MAX_PER_MONTH: "2", MAIK_KV: kv };
  const s = await R.getReferralStatus(env, "ref1", { now: NOW }, deps);

  assert.equal((await R.claimReferral(env, "u1", { code: s.code }, { now: NOW }, deps)).ok, true);
  assert.equal((await R.claimReferral(env, "u2", { code: s.code }, { now: NOW + 1000 }, deps)).ok, true);

  const capped = await R.claimReferral(env, "u3", { code: s.code }, { now: NOW + 2000 }, deps);
  assert.equal(capped.ok, false);
  assert.equal(capped.error, "referrer-cap-reached");
  assert.equal(capped.status, 429);
  assert.equal(capped.cap, 2);

  // Next month allows u3 to claim
  const nextMonth = Date.parse("2027-01-05T10:00:00Z");
  const okNext = await R.claimReferral(env, "u3", { code: s.code }, { now: nextMonth }, deps);
  assert.equal(okNext.ok, true);
  assert.equal((await R.getReferralStatus(env, "ref1", { now: nextMonth }, deps)).count, 3);
});

test("unverified invitee rejected: needs BOTH phoneVerified AND doctor/trainee verification", async () => {
  const kv = fakeKv();
  const deps = makeDeps(kv, {
    claims: {
      noBoth: {},
      phoneOnly: { phoneVerified: true },
      docOnly: { verified: true },
      pendingOnly: { phoneVerified: true, provUntil: NOW + 86400000 },
    },
    users: {
      ref1: { uid: "ref1", email: "r@h.org" },
      noBoth: { uid: "noBoth", email: "n@h.org" },
      phoneOnly: { uid: "phoneOnly", email: "p@h.org" },
      docOnly: { uid: "docOnly", email: "d@h.org" },
      pendingOnly: { uid: "pendingOnly", email: "pn@h.org" },
    },
  });
  const env = { REFERRAL2_ON: "1", MAIK_KV: kv };
  const s = await R.getReferralStatus(env, "ref1", { now: NOW }, deps);

  const r1 = await R.claimReferral(env, "noBoth", { code: s.code }, { now: NOW }, deps);
  assert.equal(r1.ok, false);
  assert.equal(r1.error, "verification-required");
  assert.equal(r1.status, 403);
  assert.equal(r1.needsPhone, true);
  assert.equal(r1.needsClinician, true);

  const r2 = await R.claimReferral(env, "phoneOnly", { code: s.code }, { now: NOW }, deps);
  assert.equal(r2.ok, false);
  assert.equal(r2.needsPhone, false);
  assert.equal(r2.needsClinician, true);

  const r3 = await R.claimReferral(env, "docOnly", { code: s.code }, { now: NOW }, deps);
  assert.equal(r3.ok, false);
  assert.equal(r3.needsPhone, true);
  assert.equal(r3.needsClinician, false);

  const r4 = await R.claimReferral(env, "pendingOnly", { code: s.code }, { now: NOW }, deps);
  assert.equal(r4.ok, false);
  assert.equal(r4.error, "verification-required");
  assert.equal(deps.proGrants.length, 0);
});
