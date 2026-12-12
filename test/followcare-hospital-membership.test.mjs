// FollowCare hospital membership (security fix, 2026-12-12) — a uid may bind to a hospital only as its
// owner/admin, as a member an owner/admin granted, or by creating a NEW hospital id. Settings reads need
// any membership; settings writes need owner/admin. Legacy pre-fix bindings are backfilled on first touch:
// the earliest-activity binder becomes owner, the rest become members (they keep working).
// Runs the REAL service layer AND the REAL route handler against an in-memory Firestore mock.
import { test, mock } from "node:test";
import assert from "node:assert";

const store = new Map();
let clock = 1;
const last = (p) => String(p).slice(String(p).lastIndexOf("/") + 1);

mock.module("../functions/_fbfirestore.js", { namedExports: {
  fsGet: async (_env, path) => { const d = store.get(String(path).replace(/^\/+/, "")); return d ? { id: last(path), name: path, fields: { ...d.fields }, updateTime: d.updateTime } : null; },
  fsQuery: async (_env, coll, opts = {}) => {
    const out = [];
    for (const [p, d] of store) {
      if (!p.startsWith(coll + "/")) continue;
      if (opts.where && opts.where.field && d.fields[opts.where.field] !== opts.where.value) continue;
      out.push({ id: last(p), name: p, fields: { ...d.fields }, updateTime: d.updateTime });
      if (opts.limit && out.length >= opts.limit) break;
    }
    return out;
  },
  fsCommit: async (_env, writes) => {
    for (const w of writes || []) {
      const cur = store.get(w.path);
      if (w.precond === "exists_false" && cur) throw Object.assign(new Error("pre"), { code: "precondition" });
      if (w.precond === "exists_true" && !cur) throw Object.assign(new Error("pre"), { code: "precondition" });
      if (w.precondUpdateTime && (!cur || cur.updateTime !== w.precondUpdateTime)) throw Object.assign(new Error("pre"), { code: "precondition" });
    }
    for (const w of writes || []) {
      if (w.op === "delete") { store.delete(w.path); continue; }
      const cur = store.get(w.path) || { fields: {}, updateTime: null };
      store.set(w.path, { fields: Object.assign({}, cur.fields, w.fields), updateTime: "t" + (clock++) });
    }
    return { ok: true };
  },
  wCreate: (_env, path, fields) => ({ op: "update", path: String(path), fields, precond: "exists_false" }),
  wUpdate: (_env, path, fields, opts = {}) => ({ op: "update", path: String(path), fields, precond: opts.exists ? "exists_true" : null, precondUpdateTime: opts.updateTime || null }),
  wDelete: (_env, path) => ({ op: "delete", path: String(path) }),
} });
mock.module("../functions/_followcare_sms.js", { namedExports: { sendSms: async () => ({ ok: true }), dltConfigured: () => false, sendDlt: async () => ({ ok: false, skipped: true }) } });
mock.module("../functions/_followcare_whatsapp.js", { namedExports: { sendWhatsApp: async () => ({ ok: true }), waConfigured: () => false } });
mock.module("../functions/_followcare_dispatch.js", { namedExports: { runScheduler: async () => ({}), sendPatientMessage: async () => ({ skipped: true }) } });
mock.module("../functions/_followcare_gpu.js", { namedExports: { startPod: async () => ({}) } });
mock.module("../functions/_nativepush.js", { namedExports: { sendNativeToAll: async () => {}, nativePushEnabled: () => false } });
mock.module("../functions/_quota.js", { namedExports: { quotaOn: () => false, quotaKv: () => null, consume: async () => ({ ok: true }), quotaRefusal: () => ({ error: "quota" }) } });
mock.module("../functions/_entitlements.js", { namedExports: { getEntitlement: async () => null } });
mock.module("../functions/_adminauth.js", { namedExports: {
  ownerOK: async (req) => req.headers.get("x-platform") === "1",
  ownerEmails: () => [], emailFromToken: () => "", tokenMatch: () => false,
} });
const TOKEN_UID = { "tok-owner": "owner1", "tok-member": "member1", "tok-stranger": "stranger1", "tok-boss": "boss1", "tok-junior": "junior1", "tok-newdoc": "newdoc1" };
const EMAIL_ACCOUNTS = {
  "owner@example.com": { uid: "owner1", name: "Olivia Owner" },
  "member@example.com": { uid: "member1", name: "Mira Member" },
  "newdoc@example.com": { uid: "newdoc1", name: "Nina Newdoc" },
  "boss@example.com": { uid: "boss1", name: "Bina Boss" },
  "junior@example.com": { uid: "junior1", name: "Jai Junior" },
  "deputy@example.com": { uid: "deputy1", name: "Dev Deputy" },
};
mock.module("../functions/_fbadmin.js", { namedExports: {
  serviceAccountToken: async () => "test-token",
  getUserClaims: async () => ({}),
  mergeUserClaims: async () => {},
  lookupUidByEmail: async (_env, email) => {
    const norm = String(email || "").trim().toLowerCase();
    const a = EMAIL_ACCOUNTS[norm];
    return a ? { uid: a.uid, email: norm, name: a.name } : null;
  },
  lookupUserByUid: async (_env, uid) => {
    for (const email of Object.keys(EMAIL_ACCOUNTS)) {
      if (EMAIL_ACCOUNTS[email].uid === uid) return { uid, email, name: EMAIL_ACCOUNTS[email].name };
    }
    return null;
  },
} });
mock.module("../functions/_fbauth.js", { namedExports: {
  verifyFirebaseToken: async (tok) => { const u = TOKEN_UID[tok]; if (!u) throw new Error("bad_token"); return u; },
  verifyFirebaseClaims: async () => null,
  verifiedClaimsFor: () => null,
  verifiedEmailOf: () => "",
  identify: async () => null,
  cfAccessEmail: async () => null,
} });
mock.module("../functions/api/ai/[[path]].js", { namedExports: { callGemini: async () => "" } });

const FC = await import("../functions/_followcare.js");
const route = await import("../functions/api/followcare/[[path]].js");
const ENV = { FOLLOWCARE_TOKEN_SECRET: "x".repeat(40), FOLLOWCARE_PHI_KEY: Buffer.from(new Uint8Array(32).fill(7)).toString("base64url") };

function seed(path, fields) { store.set(path, { fields, updateTime: "t" + (clock++) }); }
async function call(seg, token, body, extraHeaders) {
  const isPost = body !== undefined;
  const req = new Request("https://x/api/followcare/" + seg, {
    method: isPost ? "POST" : "GET",
    headers: Object.assign({ Authorization: "Bearer " + token, "content-type": "application/json" }, extraHeaders || {}),
    body: isPost ? JSON.stringify(body) : undefined,
  });
  return route.onRequest({ request: req, env: ENV, waitUntil: () => {} });
}

// ---- service layer -------------------------------------------------------------------------

test("new hospital: first binder becomes owner; a stranger binding the same id is forbidden", async () => {
  const created = await FC.setDoctorHospital(ENV, "newhire1", { hospitalId: "H_NEW", hospitalName: "New Hos" });
  assert.equal(created.ok, true);
  assert.equal(created.role, "owner");
  assert.equal(await FC.hospitalRole(ENV, "H_NEW", "newhire1"), "owner");
  const stranger = await FC.setDoctorHospital(ENV, "outsider1", { hospitalId: "H_NEW", hospitalName: "New Hos" });
  assert.equal(stranger.ok, false);
  assert.equal(stranger.error, "hospital_forbidden");
  assert.equal(store.has("fc_doctors/outsider1"), false);   // no binding was written for the stranger
});

test("invited member binds and reads; only owner/admin may write settings or grant", async () => {
  await FC.setDoctorHospital(ENV, "boss1", { hospitalId: "H_TEAM", hospitalName: "Team Hos" });
  const grantMember = await FC.grantHospitalMembership(ENV, "H_TEAM", "boss1", "junior1", "member");
  assert.equal(grantMember.ok, true);
  const bound = await FC.setDoctorHospital(ENV, "junior1", { hospitalId: "H_TEAM" });
  assert.equal(bound.ok, true);
  assert.equal(bound.role, "member");
  assert.equal(FC.canReadHospital(await FC.resolveHospitalRole(ENV, "H_TEAM", "junior1")), true);
  assert.equal(FC.canWriteHospitalSettings(await FC.resolveHospitalRole(ENV, "H_TEAM", "junior1")), false);
  // A plain member cannot grant; an admin can grant members but not admins; owner can grant admins.
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "junior1", "third1", "member")).error, "hospital_forbidden");
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "boss1", "deputy1", "admin")).ok, true);
  assert.equal(FC.canWriteHospitalSettings(await FC.resolveHospitalRole(ENV, "H_TEAM", "deputy1")), true);
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "deputy1", "third1", "admin")).error, "hospital_forbidden");
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "deputy1", "third1", "member")).ok, true);
  // The owner can never be demoted through a grant, and platform owners bypass the role check.
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "boss1", "boss1", "member")).error, "owner_protected");
  assert.equal((await FC.grantHospitalMembership(ENV, "H_TEAM", "platform", "fixer1", "member", { platformOwner: true })).ok, true);
});

test("stranger has no role at a claimed hospital (settings read/write both denied at the service seam)", async () => {
  assert.equal(await FC.resolveHospitalRole(ENV, "H_TEAM", "ghost1"), null);
  assert.equal(FC.canReadHospital(null), false);
  assert.equal(FC.canWriteHospitalSettings(null), false);
  // Asking about settings for a brand-new id must not claim it (no drive-by ownership).
  assert.equal(await FC.resolveHospitalRole(ENV, "H_FRESH", "ghost1"), null);
  assert.equal(store.has("fc_hospitals/H_FRESH"), false);
});

test("legacy backfill: earliest-activity doctor becomes owner, other pre-existing binders become members", async () => {
  // Pre-fix world: two bound doctors, one episode-only doctor with the earliest activity, settings doc
  // already exists without an owner.
  seed("fc_doctors/legB", { hospitalId: "H_LEG", hospitalName: "Legacy", updatedMs: 2000 });
  seed("fc_doctors/legA", { hospitalId: "H_LEG", hospitalName: "Legacy", updatedMs: 1000 });
  seed("fc_episodes/ep_leg", { hospitalId: "H_LEG", doctorUid: "legEpi", createdMs: 500 });
  seed("fc_hospitals/H_LEG", { name: "Legacy", voiceJson: "{}" });
  const byLegA = await FC.setDoctorHospital(ENV, "legA", { hospitalId: "H_LEG", hospitalName: "Legacy" });
  assert.equal(byLegA.ok, true);                       // existing bound doctor keeps working
  assert.equal(byLegA.role, "member");                 // legEpi (earliest episode) is the backfilled owner
  assert.equal(await FC.hospitalRole(ENV, "H_LEG", "legEpi"), "owner");
  assert.equal(await FC.hospitalRole(ENV, "H_LEG", "legB"), "member");
  assert.equal(store.get("fc_hospitals/H_LEG").fields.ownerUid, "legEpi");
  assert.equal(store.get("fc_hospitals/H_LEG").fields.voiceJson, "{}");   // settings payload preserved
  const stranger = await FC.setDoctorHospital(ENV, "legX", { hospitalId: "H_LEG" });
  assert.equal(stranger.error, "hospital_forbidden");
});

test("malformed hospital ids are refused before any write", async () => {
  assert.equal((await FC.setDoctorHospital(ENV, "x1", { hospitalId: "../evil" })).error, "invalid_hospitalId");
  assert.equal((await FC.setDoctorHospital(ENV, "x1", { hospitalId: "" })).error, "missing_hospitalId");
  assert.equal(store.has("fc_doctors/x1"), false);
});

// ---- route layer (403s) ----------------------------------------------------------------------

test("routes: owner creates a hospital; stranger gets 403 on bind, settings read and settings write", async () => {
  let res = await call("hospital", "tok-owner", { hospitalId: "H_ROUTE", hospitalName: "Route Hos" });
  assert.equal(res.status, 200);
  res = await call("hospital", "tok-stranger", { hospitalId: "H_ROUTE", hospitalName: "Route Hos" });
  assert.equal(res.status, 403);
  res = await call("voice/settings?hospitalId=H_ROUTE", "tok-stranger");
  assert.equal(res.status, 403);
  res = await call("voice/settings", "tok-stranger", { hospitalId: "H_ROUTE", voice: { enabled: true } });
  assert.equal(res.status, 403);
});

test("routes: invited member binds and reads settings but cannot write; owner can write", async () => {
  let res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberUid: "member1", role: "member" });
  assert.equal(res.status, 200);
  res = await call("hospital", "tok-member", { hospitalId: "H_ROUTE", hospitalName: "Route Hos" });
  assert.equal(res.status, 200);
  res = await call("voice/settings?hospitalId=H_ROUTE", "tok-member");
  assert.equal(res.status, 200);
  res = await call("voice/settings", "tok-member", { hospitalId: "H_ROUTE", voice: { enabled: true } });
  assert.equal(res.status, 403);
  res = await call("voice/settings", "tok-owner", { hospitalId: "H_ROUTE", voice: { enabled: true } });
  assert.equal(res.status, 200);
  // A plain member cannot grant membership to anyone.
  res = await call("hospital-members", "tok-member", { hospitalId: "H_ROUTE", memberUid: "stranger1", role: "member" });
  assert.equal(res.status, 403);
});

// ---- secfc-ui: add by email, list, remove ---------------------------------------------------

test("routes: owner adds a doctor by sign-in email and the new doctor can bind", async () => {
  let res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberEmail: "NewDoc@Example.com", role: "member" });
  assert.equal(res.status, 200);
  const granted = await res.json();
  assert.equal(granted.ok, true);
  assert.equal(granted.memberUid, "newdoc1");
  // The resolved account email is stored on the member row so the list needs no extra lookup.
  assert.equal(store.get("fc_hospital_members/H_ROUTE__newdoc1").fields.memberEmail, "newdoc@example.com");
  res = await call("hospital", "tok-newdoc", { hospitalId: "H_ROUTE", hospitalName: "Route Hos" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).role, "member");
});

test("routes: email grant is 403 for a member and a stranger, and leaks nothing for an unknown email", async () => {
  // junior1 is a plain member of H_TEAM; stranger1 has no role anywhere.
  let res = await call("hospital-members", "tok-junior", { hospitalId: "H_TEAM", memberEmail: "newdoc@example.com", role: "member" });
  assert.equal(res.status, 403);
  res = await call("hospital-members", "tok-junior", { hospitalId: "H_TEAM", memberEmail: "nobody@example.com", role: "member" });
  assert.equal(res.status, 403);   // not 404: a member learns nothing about account existence
  assert.equal((await res.text()).includes("account with that email"), false);
  res = await call("hospital-members", "tok-stranger", { hospitalId: "H_ROUTE", memberEmail: "nobody@example.com", role: "member" });
  assert.equal(res.status, 403);
  assert.equal(store.has("fc_hospital_members/H_TEAM__newdoc1"), false);   // no grant was written
});

test("routes: unknown email is 404 for the owner, with only the plain message and nothing else", async () => {
  const res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberEmail: "nobody@example.com", role: "member" });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ["error", "message", "ok"]);
  assert.equal(body.message, "No StewardMD account with that email.");
});

test("routes: members list is owner/admin only, with name or email, role and active", async () => {
  let res = await call("hospital-members?hospitalId=H_ROUTE", "tok-owner");
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.yourRole, "owner");
  const added = body.members.find((m) => m.uid === "newdoc1");
  assert.deepEqual(
    { name: added.name, email: added.email, role: added.role, active: added.active },
    { name: "Nina Newdoc", email: "newdoc@example.com", role: "member", active: true }
  );
  const ownerRow = body.members.find((m) => m.role === "owner");
  assert.equal(ownerRow.uid, "owner1");
  assert.equal(ownerRow.active, true);
  // A plain member and a stranger both get 403 (the app renders no Doctors section for them).
  res = await call("hospital-members?hospitalId=H_TEAM", "tok-junior");
  assert.equal(res.status, 403);
  res = await call("hospital-members?hospitalId=H_ROUTE", "tok-stranger");
  assert.equal(res.status, 403);
  // The H_TEAM owner lists; rows granted by uid are enriched with name/email from the account.
  res = await call("hospital-members?hospitalId=H_TEAM", "tok-boss");
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.members.find((m) => m.uid === "junior1").email, "junior@example.com");
  // An admin lists too, may add members by email, but may not grant the admin role.
  res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberUid: "member1", role: "admin" });
  assert.equal(res.status, 200);
  res = await call("hospital-members?hospitalId=H_ROUTE", "tok-member");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).yourRole, "admin");
  res = await call("hospital-members", "tok-member", { hospitalId: "H_ROUTE", memberEmail: "deputy@example.com", role: "member" });
  assert.equal(res.status, 200);
  res = await call("hospital-members", "tok-member", { hospitalId: "H_ROUTE", memberEmail: "newdoc@example.com", role: "admin" });
  assert.equal(res.status, 403);
});

test("routes: owner removes a doctor (active false); the owner cannot be removed; stranger gets 403", async () => {
  let res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberUid: "newdoc1", remove: true });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).active, false);
  assert.equal(await FC.hospitalRole(ENV, "H_ROUTE", "newdoc1"), null);   // membership no longer honoured
  res = await call("hospital-members?hospitalId=H_ROUTE", "tok-owner");
  const body = await res.json();
  assert.equal(body.members.find((m) => m.uid === "newdoc1").active, false);
  res = await call("hospital-members", "tok-owner", { hospitalId: "H_ROUTE", memberUid: "owner1", remove: true });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "owner_protected");
  res = await call("hospital-members", "tok-stranger", { hospitalId: "H_ROUTE", memberUid: "member1", remove: true });
  assert.equal(res.status, 403);
});

test("service: revoke honours owner/admin/member lines and reports unknown members", async () => {
  // H_TEAM here: boss1 owner, deputy1 admin, junior1 + third1 + fixer1 members.
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "boss1", "boss1")).error, "owner_protected");
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "deputy1", "boss1")).error, "owner_protected");
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "deputy1", "deputy1")).error, "hospital_forbidden"); // admin cannot remove an admin
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "junior1", "third1")).error, "hospital_forbidden"); // plain member removes nobody
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "boss1", "ghost9")).error, "not_found");
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "deputy1", "third1")).ok, true);   // admin removes a member
  assert.equal(await FC.hospitalRole(ENV, "H_TEAM", "third1"), null);
  const listed = await FC.listHospitalMembers(ENV, "H_TEAM", "boss1");
  assert.equal(listed.ok, true);
  assert.equal(listed.members.find((m) => m.uid === "third1").active, false);
  assert.equal((await FC.revokeHospitalMembership(ENV, "H_TEAM", "boss1", "junior1")).ok, true);    // owner removes a member
  assert.equal((await FC.listHospitalMembers(ENV, "H_TEAM", "junior1")).error, "hospital_forbidden");
});
