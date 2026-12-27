/* test/institution-seats.test.mjs - institution seat licences: quote, join, release, admin auth.
 * Fake KV (Map) + fake entitlement/claims IO injected via deps. No network. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteSeats, joinVerdict, joinLicence, couponFallbackToSeat, createLicence, markPaid, releaseSeat, invoiceHtml, institutionRoute, gstinOk, listLicences } from "../functions/_institution.js";
import { ownerOK } from "../functions/_adminauth.js";

// Same shape and defaults as plans(env).tiers in functions/api/billing/[[path]].js.
const TIERS = {
  student: { amount: 19900, annual: 199900, label: "Trainee" },
  coresident: { amount: 29900, annual: 299900, seats: 2, label: "Co-Resident" },
  pro: { amount: 59900, annual: 499900, label: "Pro" },
  physician: { amount: 149900, annual: 1499900, label: "Physician" },
  physicianpro: { amount: 249900, annual: 2499900, label: "Physician Pro" },
};
const ENV = { INSTITUTION_SEATS_ON: "1", SELLER_STATE_CODE: "36" };
const DAY = 86400000;

function fakeKv() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}
function harness(now) {
  const ents = {}, claims = {}, revoked = [];
  const deps = {
    kv: fakeKv(), now,
    getEntitlement: async (env, uid) => ents[uid] || null,
    adminSetPlan: async (env, b) => {
      const tierExp = b.tier === "free" ? null : b.expiresAt;
      ents[b.uid] = Object.assign({}, ents[b.uid], { tier: b.tier, tierExp, updatedBy: b.updatedBy });
      if (b.tier !== "free") claims[b.uid] = { pro: true, proExp: tierExp, source: claims[b.uid] && claims[b.uid].source || "plan:" + b.tier };
      return { ok: true, uid: b.uid, tier: b.tier, tierExp };
    },
    getUserClaims: async (env, uid) => claims[uid] || {},
    revokePro: async (env, uid) => { revoked.push(uid); delete claims[uid]; return { ok: true }; },
  };
  return { deps, ents, claims, revoked };
}
async function paidLicence(h, seats, extra) {
  const c = await createLicence(ENV, TIERS, Object.assign({ name: "GIMSR", state: "36", tier: "pro", cycle: "annual", seats }, extra || {}), h.deps);
  assert.equal(c.ok, true, JSON.stringify(c));
  const p = await markPaid(ENV, { id: c.licence.id, paymentRef: "NEFT123" }, h.deps);
  assert.equal(p.ok, true);
  return p.licence;
}

test("quote: 24 seats full price, 25 seats 20% off, price read from tiers", () => {
  const q24 = quoteSeats(ENV, TIERS, { tier: "pro", cycle: "monthly", seats: 24, state: "36" });
  assert.equal(q24.discount, 0); assert.equal(q24.perSeat, 59900); assert.equal(q24.total, 59900 * 24);
  const q25 = quoteSeats(ENV, TIERS, { tier: "pro", cycle: "monthly", seats: 25, state: "36" });
  assert.equal(q25.discount, 0.2); assert.equal(q25.perSeat, 47920); assert.equal(q25.total, 47920 * 25);
  const other = Object.assign({}, TIERS, { pro: { amount: 100000, annual: 900000, label: "Pro" } });
  assert.equal(quoteSeats(ENV, other, { tier: "pro", cycle: "monthly", seats: 1 }).total, 100000);
});

test("quote: monthly vs annual", () => {
  const m = quoteSeats(ENV, TIERS, { tier: "physician", cycle: "monthly", seats: 30, state: "36" });
  const a = quoteSeats(ENV, TIERS, { tier: "physician", cycle: "annual", seats: 30, state: "36" });
  assert.equal(m.basePerSeat, 149900); assert.equal(a.basePerSeat, 1499900);
  assert.equal(a.perSeat, 1199920); assert.equal(a.total, 1199920 * 30);
});

test("quote: CGST+SGST in the seller state, IGST across states", () => {
  const same = quoteSeats(ENV, TIERS, { tier: "pro", cycle: "annual", seats: 25, state: "36" });
  assert.equal(same.split.interState, false); assert.equal(same.split.igst, 0);
  assert.equal(same.split.cgst, same.split.sgst); assert.equal(same.split.cgst + same.split.sgst, same.gst);
  const other = quoteSeats(ENV, TIERS, { tier: "pro", cycle: "annual", seats: 25, state: "29" });
  assert.equal(other.split.interState, true); assert.equal(other.split.igst, other.gst); assert.equal(other.split.cgst, 0);
  // Seller state from the GSTIN wins; with neither set the split is left null rather than guessed.
  assert.equal(quoteSeats({ SELLER_GSTIN: "29AABCU9603R1ZM" }, TIERS, { tier: "pro", cycle: "annual", seats: 1, state: "29" }).split.interState, false);
  assert.equal(quoteSeats({}, TIERS, { tier: "pro", cycle: "annual", seats: 1, state: "29" }).split, null);
});

test("quote: paise add back to the total for every seat count and plan", () => {
  for (const tier of ["student", "pro", "physician", "physicianpro"]) for (const cycle of ["monthly", "annual"]) for (let seats = 1; seats <= 120; seats++) {
    for (const state of ["36", "29"]) {
      const q = quoteSeats(ENV, TIERS, { tier, cycle, seats, state });
      assert.ok(Number.isInteger(q.total) && Number.isInteger(q.gst) && Number.isInteger(q.taxable));
      assert.equal(q.taxable + q.gst, q.total);
      assert.equal(q.split.cgst + q.split.sgst + q.split.igst, q.gst);
      assert.ok(Math.abs(q.taxable - Math.round(q.total / 1.18)) <= 1, "BILL-22 within a paisa of total/1.18");
    }
  }
});

test("quote: refuses bad input, cfg overrides the threshold", () => {
  assert.equal(quoteSeats(ENV, TIERS, { tier: "coresident", cycle: "monthly", seats: 30 }).error, "bad_tier");
  assert.equal(quoteSeats(ENV, TIERS, { tier: "pro", cycle: "weekly", seats: 30 }).error, "bad_cycle");
  assert.equal(quoteSeats(ENV, TIERS, { tier: "pro", cycle: "monthly", seats: 2.5 }).error, "bad_seats");
  assert.equal(quoteSeats(ENV, TIERS, { tier: "pro", cycle: "monthly", seats: 0 }).error, "bad_seats");
  const env = Object.assign({ INSTITUTION_MIN_SEATS: "10", INSTITUTION_DISCOUNT_PCT: "15" }, ENV);
  assert.equal(quoteSeats(env, TIERS, { tier: "pro", cycle: "monthly", seats: 10 }).perSeat, 50915);
});

test("create: validates GSTIN format and its state", async () => {
  const h = harness(1e12);
  assert.equal(gstinOk("36AABCU9603R1ZM"), true); assert.equal(gstinOk("36AABCU9603R1Z"), false);
  const base = { name: "GIMSR", state: "36", tier: "pro", cycle: "annual", seats: 30 };
  assert.equal((await createLicence(ENV, TIERS, Object.assign({}, base, { gstin: "BADGSTIN" }), h.deps)).error, "bad_gstin");
  assert.equal((await createLicence(ENV, TIERS, Object.assign({}, base, { gstin: "29AABCU9603R1ZM" }), h.deps)).error, "gstin_state_mismatch");
  assert.equal((await createLicence(ENV, TIERS, Object.assign({}, base, { state: "99" }), h.deps)).error, "bad_state");
  const ok = await createLicence(ENV, TIERS, Object.assign({}, base, { gstin: "36aabcu9603r1zm" }), h.deps);
  assert.equal(ok.ok, true); assert.equal(ok.licence.gstin, "36AABCU9603R1ZM"); assert.equal(ok.licence.paid, false);
  assert.equal((await listLicences(ENV, h.deps)).length, 1);
});

test("joinVerdict: unpaid, expired, full, already joined", () => {
  const now = 1000;
  assert.equal(joinVerdict(null, "u", now).reason, "not-found");
  assert.equal(joinVerdict({ paid: false, seats: 5, members: [] }, "u", now).reason, "unpaid");
  assert.equal(joinVerdict({ paid: true, expiresAt: 999, seats: 5, members: [] }, "u", now).reason, "expired");
  assert.equal(joinVerdict({ paid: true, expiresAt: 2000, seats: 1, members: [{ uid: "a" }] }, "u", now).reason, "full");
  assert.equal(joinVerdict({ paid: true, expiresAt: 2000, seats: 5, members: [{ uid: "u" }] }, "u", now).reason, "already-joined");
  assert.equal(joinVerdict({ paid: true, expiresAt: 2000, seats: 5, members: [] }, "u", now).ok, true);
});

test("join: unpaid licence refused, paid grants tier until licence end, double join and full refused", async () => {
  const now = 1.8e12, h = harness(now);
  const c = await createLicence(ENV, TIERS, { name: "GIMSR", state: "36", tier: "pro", cycle: "annual", seats: 2 }, h.deps);
  assert.equal((await joinLicence(ENV, c.licence.code, "u1", h.deps)).reason, "unpaid");
  const lic = (await markPaid(ENV, { id: c.licence.id, paymentRef: "NEFT123" }, h.deps)).licence;
  assert.equal(lic.expiresAt, now + 365 * DAY); assert.match(lic.invoiceNo, /^SMD-INST\/\d{4}\/0001$/);
  const j = await joinLicence(ENV, c.licence.code.toLowerCase(), "u1", h.deps);
  assert.equal(j.ok, true); assert.equal(j.tier, "pro"); assert.equal(h.ents.u1.tierExp, lic.expiresAt);
  assert.equal((await joinLicence(ENV, c.licence.code, "u1", h.deps)).reason, "already-joined");
  assert.equal((await joinLicence(ENV, c.licence.code, "u2", h.deps)).ok, true);
  assert.equal((await joinLicence(ENV, c.licence.code, "u3", h.deps)).reason, "full");
  assert.equal((await joinLicence(ENV, "NOPE", "u3", h.deps)).reason, "not-found");
  assert.equal((await joinLicence(ENV, c.licence.code, null, h.deps)).reason, "signin-required");
});

test("join: one seat per person across licences; freeing it allows another", async () => {
  const h = harness(1.8e12);
  const a = await paidLicence(h, 5), b = await paidLicence(h, 5);
  assert.equal((await joinLicence(ENV, a.code, "u1", h.deps)).ok, true);
  assert.equal((await joinLicence(ENV, b.code, "u1", h.deps)).reason, "seat-elsewhere");
  await releaseSeat(ENV, { id: a.id, uid: "u1" }, h.deps);
  assert.equal((await joinLicence(ENV, b.code, "u1", h.deps)).ok, true);
});

test("join: expired licence refused", async () => {
  const h = harness(1.8e12);
  const lic = await paidLicence(h, 5);
  h.deps.now = lic.expiresAt + 1;
  assert.equal((await joinLicence(ENV, lic.code, "u1", h.deps)).reason, "expired");
});

test("join: a doctor on a higher or longer plan is refused, never downgraded; student seat grants trainee", async () => {
  const now = 1.8e12, h = harness(now);
  const lic = await paidLicence(h, 5);
  h.ents.big = { tier: "physicianpro", tierExp: now + 30 * DAY };
  h.ents.forever = { tier: "pro", tierExp: null };
  assert.equal((await joinLicence(ENV, lic.code, "big", h.deps)).reason, "already-has-plan");
  assert.equal(h.ents.big.tier, "physicianpro");
  assert.equal((await joinLicence(ENV, lic.code, "forever", h.deps)).reason, "already-has-plan");
  h.ents.trForever = { tier: "trainee", tierExp: null };   // lower plan but forever: a seat would end it at licence end
  assert.equal((await joinLicence(ENV, lic.code, "trForever", h.deps)).reason, "already-has-plan");
  assert.equal(h.ents.trForever.tierExp, null);
  h.ents.trLong = { tier: "trainee", tierExp: lic.expiresAt + DAY };
  assert.equal((await joinLicence(ENV, lic.code, "trLong", h.deps)).reason, "already-has-plan");
  h.ents.short = { tier: "pro", tierExp: now + 10 * DAY };   // same plan, ends sooner: the seat extends it
  assert.equal((await joinLicence(ENV, lic.code, "short", h.deps)).ok, true);
  // Freed after 5 days: their own paid plan comes back with its own end date.
  h.deps.now = now + 5 * DAY;
  const rel = await releaseSeat(ENV, { id: lic.id, uid: "short" }, h.deps);
  assert.equal(rel.planRestored, true); assert.equal(h.ents.short.tier, "pro"); assert.equal(h.ents.short.tierExp, now + 10 * DAY);
  h.deps.now = now;
  const stu = await paidLicence(h, 5, { tier: "student" });
  assert.equal((await joinLicence(ENV, stu.code, "s1", h.deps)).tier, "trainee");
});

test("release: frees the seat and removes only what the licence granted", async () => {
  const now = 1.8e12, h = harness(now);
  const lic = await paidLicence(h, 1);
  await joinLicence(ENV, lic.code, "u1", h.deps);
  const r = await releaseSeat(ENV, { id: lic.id, uid: "u1" }, h.deps);
  assert.equal(r.ok, true); assert.equal(r.planRemoved, true); assert.equal(r.proRemoved, true);
  assert.equal(h.ents.u1.tier, "free"); assert.deepEqual(h.revoked, ["u1"]);
  assert.equal((await joinLicence(ENV, lic.code, "u2", h.deps)).ok, true);   // the seat is free again
  // u2 then pays for a year of Physician themselves: releasing their seat must not touch it.
  h.ents.u2 = { tier: "physician", tierExp: now + 400 * DAY, updatedBy: "razorpay" };
  const r2 = await releaseSeat(ENV, { id: lic.id, uid: "u2" }, h.deps);
  assert.equal(r2.planRemoved, false); assert.equal(h.ents.u2.tier, "physician");
  assert.equal((await releaseSeat(ENV, { id: lic.id, uid: "u2" }, h.deps)).error, "not_a_member");
});

test("markPaid: needs a payment reference, only once", async () => {
  const h = harness(1.8e12);
  const c = await createLicence(ENV, TIERS, { name: "GIMSR", state: "36", tier: "pro", cycle: "monthly", seats: 3 }, h.deps);
  assert.equal((await markPaid(ENV, { id: c.licence.id, paymentRef: "" }, h.deps)).error, "bad_payment_ref");
  assert.equal((await markPaid(ENV, { id: c.licence.id, paymentRef: "UTR998877" }, h.deps)).licence.expiresAt, 1.8e12 + 30 * DAY);
  assert.equal((await markPaid(ENV, { id: c.licence.id, paymentRef: "UTR998877" }, h.deps)).error, "already_paid");
  assert.equal((await markPaid(ENV, { id: "../x", paymentRef: "UTR998877" }, h.deps)).error, "not_found");
});

test("invoice: proforma until paid, escapes buyer text, placeholders for unset seller details", async () => {
  const h = harness(1.8e12);
  const c = await createLicence(ENV, TIERS, { name: "<script>x</script> College", state: "29", tier: "pro", cycle: "annual", seats: 25 }, h.deps);
  const pro = invoiceHtml(ENV, c.licence);
  assert.match(pro, /Proforma invoice/); assert.match(pro, /\[Seller GSTIN not set\]/); assert.match(pro, /IGST 18%/);
  assert.doesNotMatch(pro, /<script>/);
  const paid = (await markPaid(ENV, { id: c.licence.id, paymentRef: "NEFT1" }, h.deps)).licence;
  const tax = invoiceHtml(Object.assign({ SELLER_GSTIN: "36AABCU9603R1ZM", SELLER_NAME: "Seller" }, ENV), paid);
  assert.match(tax, /Tax invoice/); assert.match(tax, /36AABCU9603R1ZM/); assert.ok(tax.indexOf(paid.invoiceNo) > 0);
  assert.doesNotMatch(tax, /\u2014/);
  // Licence made with no seller details; the split appears once SELLER_GSTIN is set (same state here: CGST+SGST).
  const later = invoiceHtml({ SELLER_GSTIN: "29AABCU9603R1ZM" }, paid);
  assert.match(later, /CGST 9%/); assert.match(later, /SGST 9%/); assert.doesNotMatch(later, /split not shown/);
});

test("route: flag off is 404; admin routes refuse a caller with no owner credentials", async () => {
  const h = harness(1.8e12);
  const post = (sub, body, headers) => new Request("https://x/api/billing/institution/" + sub, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers || {}), body: JSON.stringify(body || {}) });
  const ctxFor = (req, env) => ({ plans: { tiers: TIERS }, deps: h.deps, ownerOK: () => ownerOK(req, env), uid: async () => null });
  let req = post("create", {});
  assert.equal((await institutionRoute(req, {}, "create", ctxFor(req, {}))).status, 404);
  for (const sub of ["create", "mark-paid", "release", "invoice"]) {
    req = post(sub, { name: "X" }, { "X-Admin-Token": "wrong" });
    const env = Object.assign({ UPDATES_ADMIN_TOKEN: "right-token-value" }, ENV);
    assert.equal((await institutionRoute(req, env, sub, ctxFor(req, env))).status, 401, sub);
  }
  req = new Request("https://x/api/billing/institution/list");
  assert.equal((await institutionRoute(req, ENV, "list", ctxFor(req, ENV))).status, 401);
  assert.equal(h.deps.kv.m.size, 0, "nothing written by a refused caller");
  req = post("join", { code: "ABC" });
  assert.equal((await institutionRoute(req, ENV, "join", ctxFor(req, ENV))).status, 401);
  // The real owner token gets through.
  const env = Object.assign({ UPDATES_ADMIN_TOKEN: "right-token-value" }, ENV);
  req = new Request("https://x/api/billing/institution/list", { headers: { "X-Admin-Token": "right-token-value" } });
  assert.equal((await institutionRoute(req, env, "list", ctxFor(req, env))).status, 200);
});

test("the app's code box: a seat code that is not a coupon joins the licence; coupons and unknown codes are untouched", async () => {
  const h = harness(Date.now());
  const lic = await paidLicence(h, 25);
  const notFound = { ok: false, reason: "not-found" };
  const j = await couponFallbackToSeat(ENV, notFound, lic.code, "u1", h.deps);
  assert.equal(j.status, 200); assert.equal(j.body.ok, true); assert.equal(j.body.type, "institution");
  assert.equal(h.ents.u1.tier, "pro");
  assert.equal((await couponFallbackToSeat(ENV, notFound, lic.code, "u1", h.deps)).status, 409, "second join refused");
  assert.equal(await couponFallbackToSeat(ENV, notFound, "NOPE-NOPE", "u2", h.deps), null, "unknown code keeps the coupon answer");
  assert.equal(await couponFallbackToSeat(ENV, { ok: true }, lic.code, "u3", h.deps), null, "a real coupon wins");
  assert.equal(await couponFallbackToSeat({}, notFound, lic.code, "u4", h.deps), null, "flag off: nothing");
});
