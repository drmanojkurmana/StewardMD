/* test/prep-access.test.mjs - PrepNucleus access without payment (owner, 2026-12-04):
 * owner grants (User control) and PrepNucleus coupons (type "prep"). Real _prep_pro.js + _coupons.js over an
 * in-memory Firestore that honours the updateTime / exists guards, and a Map KV. No network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as FS from "../functions/_fbfirestore.js";
import * as P from "../functions/_prep_pro.js";
import { createCoupon, redeemCoupon, revokeCoupon } from "../functions/_coupons.js";

const DAY = 86400000;
const NOW = Date.parse("2026-12-04T10:00:00Z");
const ENV = {};

function store(seed) {
  const docs = new Map(); let tick = 0; const kvm = new Map();
  const put = (path, fields) => docs.set(FS.fsDocName(ENV, path), { fields, updateTime: "t" + (++tick) });
  Object.keys(seed || {}).forEach((k) => put(k, seed[k]));
  const deps = {
    claims: {},
    fsGet: async (env, path) => { const d = docs.get(FS.fsDocName(env, path)); return d ? { fields: Object.assign({}, d.fields), updateTime: d.updateTime } : null; },
    fsCommit: async (env, writes) => {
      for (const w of writes) {
        const cur = docs.get(w.update.name), g = w.currentDocument || {};
        if (g.exists === false && cur) throw { code: "precondition" };
        if (g.updateTime && (!cur || cur.updateTime !== g.updateTime)) throw { code: "precondition" };
      }
      for (const w of writes) { const cur = docs.get(w.update.name); docs.set(w.update.name, { fields: Object.assign({}, cur && cur.fields, FS.decodeFields(w.update.fields)), updateTime: "t" + (++tick) }); }
      return { ok: true };
    },
    getUserClaims: async (env, uid) => deps.claims[uid] || {},
    kv: { async get(k) { return kvm.has(k) ? kvm.get(k) : null; }, async put(k, v) { kvm.set(k, v); }, async list({ prefix }) { return { keys: [...kvm.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } },
    resolveUid: async (env, id) => id.uid || (id.email === "student@x.in" ? "s1" : null),
  };
  return { deps, rec: (uid) => { const d = docs.get(FS.fsDocName(ENV, "entitlements/" + uid)); return d ? d.fields : {}; } };
}

test("owner grant: a student gets PrepNucleus Pro for N days with no payment", async () => {
  const s = store();
  const r = await P.grantPrep(ENV, "s1", { days: 90, source: "admin", by: "owner@x.in", note: "topper", now: NOW }, s.deps);
  assert.equal(r.ok, true);
  assert.equal(r.prepPro.active, true); assert.equal(r.prepPro.until, NOW + 90 * DAY); assert.equal(r.prepPro.source, "admin");
  const rec = s.rec("s1");
  assert.equal(rec.prepGrantExp, NOW + 90 * DAY); assert.equal(rec.prepGrantBy, "owner@x.in");
  assert.equal(rec.prepProExp, undefined, "paid time untouched"); assert.equal(rec.prepFirstPaidAt, undefined, "a grant is not a payment");
  // a second grant adds to the live one, never shortens it
  await P.grantPrep(ENV, "s1", { days: 30, now: NOW + DAY }, s.deps);
  assert.equal(s.rec("s1").prepGrantExp, NOW + 120 * DAY);
});

test("forever grant: active with no end date; days after forever keep it forever", async () => {
  const s = store();
  const r = await P.grantPrep(ENV, "u", { forever: true, now: NOW }, s.deps);
  assert.equal(r.prepPro.active, true); assert.equal(r.prepPro.until, null);
  await P.grantPrep(ENV, "u", { days: 7, now: NOW }, s.deps);
  assert.equal(P.prepProView(s.rec("u"), NOW + 5000 * DAY, ENV).active, true);
  assert.equal((await P.grantPrep(ENV, "u", { days: 0 }, s.deps)).error, "bad_days");
});

test("removing a grant never removes paid time", async () => {
  const s = store({ "entitlements/p1": { prepProExp: NOW + 200 * DAY, prepProSource: "razorpay", prepFirstPaidAt: NOW - DAY } });
  await P.grantPrep(ENV, "p1", { days: 400, now: NOW }, s.deps);
  let v = P.prepProView(s.rec("p1"), NOW, ENV);
  assert.equal(v.until, NOW + 400 * DAY, "the longer grant is what they hold"); assert.equal(v.source, "admin");
  const r = await P.revokePrepGrant(ENV, "p1", { now: NOW }, s.deps);
  assert.equal(r.removed, true);
  v = P.prepProView(s.rec("p1"), NOW, ENV);
  assert.equal(v.active, true); assert.equal(v.until, NOW + 200 * DAY); assert.equal(v.source, "razorpay");
  assert.equal(v.grant, undefined);
});

test("view of an account with neither paid time nor a grant is unchanged (no grant key)", () => {
  assert.deepEqual(P.prepProView({}, NOW, ENV), { active: false, until: null, source: null, autoRenews: false, manageUrl: null });
});

test("admin endpoint: grant by email, status, revoke", async () => {
  const s = store();
  const g = await P.adminPrep(ENV, "prep-grant", { email: "student@x.in", days: 365, note: "free for students", updatedBy: "owner@x.in" }, s.deps);
  assert.equal(g.ok, true); assert.equal(g.uid, "s1"); assert.equal(g.prepPro.active, true);
  const st = await P.adminPrep(ENV, "prep-status", { uid: "s1" }, s.deps);
  assert.equal(st.prepPro.active, true);
  const rv = await P.adminPrep(ENV, "prep-revoke", { uid: "s1" }, s.deps);
  assert.equal(rv.removed, true); assert.equal(rv.prepPro.active, false);
  assert.equal((await P.adminPrep(ENV, "prep-grant", { email: "nobody@x.in", days: 30 }, s.deps)).error, "not_found");
  assert.equal((await P.adminPrep(ENV, "prep-grant", { uid: "s1" }, s.deps)).error, "bad_days");
});

test("prep coupon: redeem grants PrepNucleus Pro (not app Pro), once; re-redeem adds nothing", async () => {
  const s = store();
  let proCalls = 0; s.deps.grantPro = async () => { proCalls++; return { ok: true }; };
  const c = await createCoupon(ENV, { type: "prep", months: 6, maxRedemptions: 2, note: "GMC batch" }, s.deps);
  assert.equal(c.type, "prep");
  const r = await redeemCoupon(ENV, c.code, "u1", s.deps);
  assert.equal(r.ok, true); assert.equal(r.type, "prep"); assert.equal(r.prepPro.active, true);
  assert.equal(proCalls, 0, "a PrepNucleus code never unlocks app Pro");
  const exp = s.rec("u1").prepGrantExp; assert.ok(exp > Date.now() + 179 * DAY && exp < Date.now() + 181 * DAY);
  assert.equal(s.rec("u1").prepGrantSource, "coupon:" + c.code);
  const again = await redeemCoupon(ENV, c.code, "u1", s.deps);
  assert.equal(again.already, true); assert.equal(s.rec("u1").prepGrantExp, exp, "re-redeem adds no days");
  await redeemCoupon(ENV, c.code, "u2", s.deps);
  assert.equal((await redeemCoupon(ENV, c.code, "u3", s.deps)).reason, "exhausted");
});

test("students-only prep coupon refuses non-students", async () => {
  const s = store();
  s.deps.claims.st = { traineeVerified: true };
  const c = await createCoupon(ENV, { type: "prep", forever: true, studentsOnly: true }, s.deps);
  assert.equal(c.studentsOnly, true);
  assert.equal((await redeemCoupon(ENV, c.code, "doc", s.deps)).reason, "students-only");
  const ok = await redeemCoupon(ENV, c.code, "st", s.deps);
  assert.equal(ok.ok, true); assert.equal(ok.prepPro.until, null);
  assert.equal((await createCoupon(ENV, { type: "pro", studentsOnly: true }, s.deps)).studentsOnly, false, "students-only is a PrepNucleus option");
});

test("revoking a prep code removes only grants that still came from it; paid time and later owner grants stay", async () => {
  const s = store({ "entitlements/paid": { prepProExp: NOW + 300 * DAY, prepProSource: "razorpay" } });
  const c = await createCoupon(ENV, { type: "prep", months: 12 }, s.deps);
  for (const u of ["a", "b", "paid"]) await redeemCoupon(ENV, c.code, u, s.deps);
  await P.grantPrep(ENV, "b", { days: 30, source: "admin" }, s.deps);   // owner grant after the coupon
  const r = await revokeCoupon(ENV, c.code, s.deps);
  assert.equal(r.ok, true); assert.equal(r.type, "prep"); assert.equal(r.pulledPrep, 2);
  assert.equal(P.prepProView(s.rec("a"), Date.now(), ENV).active, false);
  assert.equal(P.prepProView(s.rec("b"), Date.now(), ENV).source, "admin", "owner grant kept");
  const pv = P.prepProView(s.rec("paid"), NOW, ENV);
  assert.equal(pv.active, true); assert.equal(pv.source, "razorpay", "paid time kept");
});

/* ---- confirmation email (owner, 2026-12-04: "clean Apple-like email once purchased or assigned by admin") ---- */
import { prepEmailOpts, renderEmail } from "../functions/_email.js";
import { fulfilPurchase } from "../functions/api/billing/[[path]].js";

test("email: paid receipt states only what the payment carried; students are greeted by first name", () => {
  const o = prepEmailOpts({ how: "paid", email: "a@b.in", name: "Asha Rao", plan: "year", amountPaise: 149900, method: "razorpay", ref: "rzp:order_ABC123", until: NOW + 365 * DAY, now: NOW });
  assert.equal(o.subject, "Your PrepNucleus Pro receipt");
  assert.match(o.subtitle, /^Hi Asha, thank you\./); assert.doesNotMatch(o.subtitle + o.bodyHtml, /Dr\./);
  assert.match(o.bodyHtml, /₹1,499/); assert.match(o.bodyHtml, /Razorpay/); assert.match(o.bodyHtml, /order_ABC123/);
  assert.match(o.bodyHtml, /4 Dec 2027/); assert.match(o.bodyHtml, /within 7 days/);
  const noAmt = prepEmailOpts({ how: "paid", email: "a@b.in", plan: "year", method: "iap", platform: "ios", until: NOW + 365 * DAY });
  assert.doesNotMatch(noAmt.bodyHtml, /₹/, "no price when the payment did not say one");
  assert.match(noAmt.bodyHtml, /App Store/); assert.doesNotMatch(noAmt.bodyHtml, /within 7 days/, "store refunds are the store's");
  assert.match(noAmt.subtitle, /^Thank you\. Every question/, "no name: the sentence still starts with a capital");
  assert.match(prepEmailOpts({ how: "admin", email: "x@y.in" }).subtitle, /^The StewardMD team has given you/);
});

test("email: admin grant and coupon say it was free; forever says no end date", () => {
  const a = prepEmailOpts({ how: "admin", email: "s@b.in", name: "Ravi", forever: true });
  assert.equal(a.subject, "You have PrepNucleus Pro"); assert.match(a.bodyHtml, /The StewardMD team/); assert.match(a.bodyHtml, /No end date/);
  assert.match(a.bodyHtml, /No payment was taken/); assert.doesNotMatch(a.bodyHtml, /Receipt|₹/);
  const c = prepEmailOpts({ how: "coupon", email: "s@b.in", code: "gmcprep26", until: NOW + 180 * DAY });
  assert.equal(c.subject, "Your code unlocked PrepNucleus Pro"); assert.match(c.bodyHtml, /GMCPREP26/);
  for (const x of [a, c]) assert.doesNotMatch(JSON.stringify(x), /—/, "no em dash");
  const html = renderEmail(a);
  assert.match(html, /<title>PrepNucleus Pro is yours\.<\/title>/); assert.match(html, /Open PrepNucleus/);
});

test("admin grant emails the account unless the owner unticks Email them", async () => {
  const s = store(); const sent = [];
  s.deps.lookupUser = async (env, uid) => ({ uid, email: "student@x.in", name: "Asha Rao" });
  s.deps.sendPrepEmail = async (env, o) => { sent.push(o); return { ok: true }; };
  const g = await P.adminPrep(ENV, "prep-grant", { uid: "s1", days: 30 }, s.deps);
  assert.equal(g.emailed, true); assert.equal(sent.length, 1);
  assert.equal(sent[0].how, "admin"); assert.equal(sent[0].email, "student@x.in"); assert.ok(sent[0].until > Date.now());
  const q = await P.adminPrep(ENV, "prep-grant", { uid: "s1", days: 30, notify: false }, s.deps);
  assert.equal(q.ok, true); assert.equal(sent.length, 1, "no email when unticked");
  s.deps.sendPrepEmail = async () => { throw new Error("resend down"); };
  const f = await P.adminPrep(ENV, "prep-grant", { uid: "s1", days: 1 }, s.deps);
  assert.equal(f.ok, true, "a failed email never fails the grant"); assert.equal(f.emailed, false);
});

test("a PrepNucleus payment emails the receipt once, even when the webhook fires twice", async () => {
  const s = store(); const sent = [];
  s.deps.lookupUser = async (env, uid) => ({ uid, email: "buyer@x.in", name: "Neha K" });
  s.deps.sendPrepEmail = async (env, o) => { sent.push(o); return { ok: true }; };
  const d = Object.assign({}, s.deps, { ref: "rzp:order_1", amountPaise: 149900 });
  const r1 = await fulfilPurchase(ENV, "b1", "prep:year:launch", 0, "razorpay", d);
  const r2 = await fulfilPurchase(ENV, "b1", "prep:year:launch", 0, "razorpay", d);
  assert.equal(r1.ok, true); assert.equal(r1.emailed, true); assert.equal(r2.already, true);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].how, sent[0].plan, sent[0].amountPaise, sent[0].method, sent[0].ref], ["paid", "year", 149900, "razorpay", "rzp:order_1"]);
  await fulfilPurchase(ENV, "b2", "prep:year", 0, "iap", Object.assign({}, s.deps, { ref: "iap:x", platform: "ios", days: 365 }));
  assert.deepEqual([sent[1].method, sent[1].platform, sent[1].amountPaise], ["iap", "ios", 0]);
});
