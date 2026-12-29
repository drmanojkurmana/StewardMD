/* The email half of the doctor directory decides which account receives a unit invitation or a referral
 * sent to an address. It is written only after the account has proved the address, through the real
 * /api/auth route here with Firestore and Firebase Auth stood in for. */
import { test, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
globalThis.window = globalThis.window || {};
const S = createRequire(import.meta.url)("../steward-id.js");

const realFs = await import("../functions/_fbfirestore.js"), realAdmin = await import("../functions/_fbadmin.js"), realAuth = await import("../functions/_fbauth.js");
const docs = new Map(); let accounts = {}, claims = {};
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifyFirebaseToken: async () => claims.sub || null } });
mock.module("../functions/_fbfirestore.js", { namedExports: { ...realFs,
  fsGet: async (_e, p) => (docs.has(p) ? { fields: { ...docs.get(p) }, updateTime: "t" } : null),
  wCreate: (_e, p, f) => ({ p, f, create: true }), wUpdate: (_e, p, f) => ({ p, f }),
  fsCommit: async (_e, ws) => { for (const w of ws) { if (w.create && docs.has(w.p)) throw new Error("exists"); docs.set(w.p, { ...(docs.get(w.p) || {}), ...w.f }); } } } });
mock.module("../functions/_fbadmin.js", { namedExports: { ...realAdmin, mergeUserClaims: async () => {}, getUserClaims: async () => ({}), accountEmails: async (_e, uid) => (uid in accounts ? accounts[uid] : { all: [], linked: [] }) } });
const { onRequestPost } = await import("../functions/api/auth/[[path]].js");
const kv = new Map();
const env = { CASES_KV: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function call(action, c, body) {
  claims = c;
  const res = await onRequestPost({ request: new Request("https://x/api/auth/" + action, { method: "POST", headers: { Authorization: "Bearer a." + b64(c) + ".s" }, body: JSON.stringify(body || {}) }), env, params: { path: [action] } });
  return { status: res.status, ...(await res.json()) };
}
const key = (e) => "doctorDirectory/e_" + S.emailHash(e);
beforeEach(() => { docs.clear(); kv.clear(); accounts = {}; });

test("a verified sign-in email is listed under the key the app looks it up by", async () => {
  docs.set("users/u1/profile/self", { smdId: "SMD-AAAAA2", name: "Dr One" }); docs.set("doctorDirectory/SMD-AAAAA2", { uid: "u1" });
  const r = await call("directory-email", { sub: "u1", email: "One@H.org", email_verified: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = docs.get(key("one@h.org"));
  assert.equal(d.uid, "u1"); assert.equal(d.smdId, "SMD-AAAAA2"); assert.equal(d.verified, true);
  assert.ok(!JSON.stringify(d).includes("@"), "the address itself is never stored");
});
test("nobody can list an address they have not proved", async () => {
  const other = await call("directory-email", { sub: "bad", email: "bad@h.org", email_verified: true }, { email: "victim@h.org" });
  assert.equal(other.status, 403);
  const signup = await call("directory-email", { sub: "bad", email: "victim@h.org", email_verified: false }, { email: "victim@h.org" });
  assert.equal(signup.ok, false, "signing up with a colleague's address proves nothing");
  accounts.bad = { all: ["victim@h.org"], linked: [] };
  assert.equal((await call("directory-email", { sub: "bad", email: "victim@h.org", email_verified: false }, { email: "victim@h.org" })).ok, false);
  accounts.bad = null;
  assert.equal((await call("directory-email", { sub: "bad", email: "bad@h.org", email_verified: true }, { email: "victim@h.org" })).status, 403, "an account that cannot be read proves nothing");
  assert.equal(docs.size, 0);
});
test("an Apple relay account that linked Google is listed under its Google address", async () => {
  accounts.u2 = { all: ["x@privaterelay.appleid.com", "real@h.org"], linked: ["real@h.org"] };
  assert.equal((await call("directory-email", { sub: "u2", email: "x@privaterelay.appleid.com", email_verified: true }, { email: "real@h.org" })).ok, true);
  assert.equal(docs.get(key("real@h.org")).uid, "u2");
});
test("a phone-only or relay account that proves an address by code is listed by that step", async () => {
  kv.set("anchor:email:u3", JSON.stringify({ email: "typed@h.org", code: "123456", exp: Date.now() + 60000, tries: 0 }));
  assert.equal((await call("anchor-verify", { sub: "u3" }, { email: "typed@h.org", code: "000000" })).ok, false);
  assert.equal(docs.has(key("typed@h.org")), false);
  assert.equal((await call("anchor-verify", { sub: "u3" }, { email: "typed@h.org", code: "123456" })).ok, true);
  assert.equal(docs.get(key("typed@h.org")).uid, "u3");
});
test("an entry another account holds stands, unless nobody ever proved it", async () => {
  const me = { sub: "u4", email: "me@h.org", email_verified: true };
  docs.set(key("me@h.org"), { uid: "other", verified: true, smdId: "SMD-OTHER2" });
  assert.equal((await call("directory-email", me)).error, "email-taken");
  docs.set(key("me@h.org"), { uid: "other", smdId: "SMD-OTHER2" }); accounts.other = { all: ["me@h.org"], linked: [] };
  assert.equal((await call("directory-email", me)).error, "email-taken");
  accounts.other = null;
  assert.equal((await call("directory-email", me)).error, "email-taken", "could not ask is not a no");
  accounts.other = { all: ["squatter@h.org"], linked: [] };
  assert.equal((await call("directory-email", me)).ok, true);
  assert.equal(docs.get(key("me@h.org")).uid, "u4"); assert.notEqual(docs.get(key("me@h.org")).smdId, "SMD-OTHER2");
});
test("a profile that names somebody else's StewardMD ID does not get it listed", async () => {
  docs.set("users/u5/profile/self", { smdId: "SMD-VICTM2" }); docs.set("doctorDirectory/SMD-VICTM2", { uid: "victim" });
  await call("directory-email", { sub: "u5", email: "five@h.org", email_verified: true });
  assert.equal(docs.get(key("five@h.org")).smdId, undefined);
});

// ── the app's half ───────────────────────────────────────────────────────────
function browser(entry, reply) {
  const prof = {}, asked = [];
  const ref = (path) => ({ collection: (c) => ({ doc: (d) => ref(path + "/" + c + "/" + d) }), get: async () => ({ exists: !!entry, data: () => entry }), set: async (v) => { Object.assign(prof, v); } });
  const db = { collection: (c) => ({ doc: (d) => ref(c + "/" + d) }) };
  const fs = () => db; fs.FieldValue = { serverTimestamp: () => "T" };
  const auth = () => ({ currentUser: { uid: "me", getIdToken: async () => "t" }, onAuthStateChanged() {} });
  globalThis.window = { firebase: { auth, firestore: fs }, SMD_STEWARD_ID: { emailHash: S.emailHash, registerEmail: async (e) => { asked.push(e); return reply; } } };
  const O = createRequire(import.meta.url)("../steward-id-onboard.js");
  return { O, prof, asked };
}
test("the app saves the address once it is listed, and marks an unproved one as not verified", async () => {
  let b = browser(null, { ok: true }); await b.O.writeAnchor("a@h.org", "google", true);
  assert.deepEqual(b.asked, ["a@h.org"]); assert.equal(b.prof.anchorEmailVerified, true);
  b = browser(null, { ok: false, error: "email-not-verified" }); await b.O.writeAnchor("a@h.org", "password", true);
  assert.equal(b.prof.anchorEmailVerified, false);
  b = browser({ uid: "me" }, null); await b.O.writeAnchor("a@h.org", "google", true);
  assert.deepEqual(b.asked, [], "already ours: nothing to ask"); assert.equal(b.prof.anchorEmail, "a@h.org");
  b = browser({ uid: "else" }, { ok: false, error: "email-taken" });
  await assert.rejects(b.O.writeAnchor("a@h.org", "google", true), /email-taken/); assert.equal(b.prof.anchorEmail, undefined);
});
