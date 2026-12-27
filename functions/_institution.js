/* functions/_institution.js - institution seat licences (owner decision 6, 2026-12-27).
 *
 * A medical college or hospital buys N seats of one plan. 25 or more seats of one plan: 20% off the
 * per-seat price. Every licence is invoiced with GST (B2B). The owner collects the money outside this
 * code (bank transfer or a Razorpay payment link) and marks the licence paid; doctors then redeem the
 * join code in the app and get the plan until the licence ends.
 *
 * Behind INSTITUTION_SEATS_ON (cfgFlag, default off). Routes (all under /api/billing/institution/):
 *   POST create     owner  {name, gstin?, state, tier, cycle, seats}  -> {ok, licence}
 *   POST mark-paid  owner  {id, paymentRef}                           -> {ok, licence}
 *   GET  list       owner                                             -> {licences}
 *   POST release    owner  {id, uid}                                  -> {ok, licence, planRemoved, proRemoved, planRestored}
 *   POST invoice    owner  {id}                                       -> text/html (proforma until paid)
 *   POST join       signed-in doctor {code}                           -> {ok, tier, expiresAt} | {ok:false, reason}
 *
 * Store: MAIK_KV (as coupons). inst:lic:<id> = licence; inst:code:<CODE> = id (the join code is a
 * secret, so admin calls and URLs carry the id, never the code). inst:member:<uid> = id of the licence whose
 * seat they hold (one seat per person). inst:invseq:<FY> = last invoice serial.
 * Money: whole paise, GST-inclusive prices, GST taken out by the BILL-22 rule (_region_in.js gstOn).
 * IO is deps-injectable (kv, getEntitlement, adminSetPlan, getUserClaims, revokePro) so it tests offline. */
import { cfgFlag, cfgPrice } from "./_billingcfg.js";
import { gstOn, gstSplit, financialYearOf } from "./_region_in.js";
import { genCode, normCode } from "./_coupons.js";
import { TIERS, tierFromPlanKey, effectiveTierFor, getEntitlement, adminSetPlan } from "./_entitlements.js";
import { getUserClaims } from "./_fbadmin.js";
import { revokePro } from "./_entitlement.js";

export const INSTITUTION_MIN_SEATS = 25;
export const INSTITUTION_DISCOUNT = 0.20;
export const GST_RATE = 18;
const MAX_SEATS = 5000;
const DAY_MS = 86400000;
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;   // same check as _wardsynq/legacy-import.js
// Plans a college can buy seats of. Co-Resident is already a 2-seat pair, so it is left out.
const SEAT_TIERS = ["student", "pro", "physician", "physicianpro"];

export function institutionOn(env) { const v = String(cfgFlag(env, "INSTITUTION_SEATS_ON") == null ? "" : cfgFlag(env, "INSTITUTION_SEATS_ON")).trim().toLowerCase(); return v === "1" || v === "true"; }
export function gstinOk(g) { return GSTIN_RE.test(String(g || "")); }
// GST state codes: 01-38, plus 97 (other territory). Two digits as a string.
export function stateOk(s) { const n = +s; return /^\d{2}$/.test(String(s || "")) && ((n >= 1 && n <= 38) || n === 97); }
export function sellerState(env) {
  const g = String((env && env.SELLER_GSTIN) || "").trim().toUpperCase();
  if (gstinOk(g)) return g.slice(0, 2);
  const s = String((env && env.SELLER_STATE_CODE) || "").trim();
  return stateOk(s) ? s : null;
}

/* PURE. The price of N seats. tiers = plans(env).tiers (the caller passes it: never a hard-coded price).
 * The discounted seat price is rounded once, so the invoice line (seats x unit = total) is exact.
 * GST: total is GST-inclusive; tax = gstOn(total, 18, inclusive) by BILL-22 (each half rounded on its
 * own, so CGST = SGST), taxable = total - tax. That can differ from round(total / 1.18) by one paisa;
 * BILL-22 is the owner's rule for every invoice in this repo. split is null when the seller state is unset. */
export function quoteSeats(env, tiers, input) {
  const b = input || {};
  const tier = String(b.tier || ""), cycle = b.cycle === "annual" ? "annual" : b.cycle === "monthly" ? "monthly" : null;
  const seats = +b.seats;
  if (SEAT_TIERS.indexOf(tier) < 0 || !tiers || !tiers[tier]) return { ok: false, error: "bad_tier" };
  if (!cycle) return { ok: false, error: "bad_cycle" };
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS) return { ok: false, error: "bad_seats" };
  const t = tiers[tier];
  const base = Math.round(+(cycle === "annual" ? t.annual : t.amount));
  if (!(base > 0)) return { ok: false, error: "bad_tier" };
  const minSeats = Math.floor(cfgPrice(env, "INSTITUTION_MIN_SEATS", INSTITUTION_MIN_SEATS));
  const pct = cfgPrice(env, "INSTITUTION_DISCOUNT_PCT", INSTITUTION_DISCOUNT * 100);
  const discount = seats >= minSeats && pct < 100 ? pct / 100 : 0;
  const unit = Math.round(base * (1 - discount));
  const total = unit * seats;
  const gst = Math.round(gstOn(total / 100, GST_RATE, true) * 100);
  const taxable = total - gst;
  const seller = sellerState(env), buyer = stateOk(b.state) ? String(b.state) : null;
  let split = null;
  if (seller && buyer) {
    const sp = gstSplit(gst / 100, seller !== buyer);
    split = { interState: seller !== buyer, cgst: Math.round(sp.cgst * 100), sgst: Math.round(sp.sgst * 100), igst: Math.round(sp.igst * 100) };
  }
  return { ok: true, tier, cycle, seats, label: t.label || tier, basePerSeat: base, discount, minSeats, perSeat: unit,
    total, taxable, gst, gstRate: GST_RATE, sellerState: seller, buyerState: buyer, split };
}

function kvOf(env, deps) { return (deps && deps.kv) || (env && env.MAIK_KV); }
async function getJson(kv, k) { const raw = await kv.get(k); if (!raw) return null; try { return JSON.parse(raw); } catch (e) { return null; } }
function cleanText(s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n); }
function newId() { const b = new Uint8Array(9); crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); }
// Licence length from its cycle. 30 days a month, as purchasePatch counts a month.
export function periodDays(cycle) { return cycle === "annual" ? 365 : 30; }
// What the entitlement tier is for a plan key (plans().tiers has "student"; the entitlement says "trainee").
export function entTierOf(planTier) { return tierFromPlanKey(planTier + ":monthly"); }

export async function createLicence(env, tiers, body, deps) {
  const kv = kvOf(env, deps); body = body || {};
  const name = cleanText(body.name, 120);
  if (name.length < 2) return { ok: false, error: "bad_name" };
  const gstin = String(body.gstin || "").trim().toUpperCase();
  const state = String(body.state || "").trim();
  if (!stateOk(state)) return { ok: false, error: "bad_state" };
  if (gstin && !gstinOk(gstin)) return { ok: false, error: "bad_gstin" };
  if (gstin && gstin.slice(0, 2) !== state) return { ok: false, error: "gstin_state_mismatch" };
  const q = quoteSeats(env, tiers, { tier: body.tier, cycle: body.cycle, seats: body.seats, state });
  if (!q.ok) return q;
  let code = genCode(10);
  for (let i = 0; i < 3 && (await kv.get("inst:code:" + code)); i++) code = genCode(10);
  const lic = { id: newId(), code, name, gstin: gstin || null, state, tier: q.tier, cycle: q.cycle, seats: q.seats, quote: q,
    createdAt: (deps && deps.now) || Date.now(), createdBy: cleanText(body.updatedBy, 120) || null,
    paid: false, paidAt: null, paymentRef: null, invoiceNo: null, startsAt: null, expiresAt: null, members: [] };
  await kv.put("inst:lic:" + lic.id, JSON.stringify(lic));
  await kv.put("inst:code:" + code, lic.id);
  return { ok: true, licence: lic };
}

export async function getLicence(env, id, deps) {
  if (!/^[a-f0-9]{18}$/.test(String(id || ""))) return null;
  return getJson(kvOf(env, deps), "inst:lic:" + id);
}

export async function listLicences(env, deps) {
  const kv = kvOf(env, deps); const out = []; let cursor;
  do {
    const page = await kv.list({ prefix: "inst:lic:", cursor });
    for (const k of page.keys) { const l = await getJson(kv, k.name); if (l) out.push(l); }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// The licence period starts when the money arrives. The tax invoice number is given here too.
export async function markPaid(env, body, deps) {
  const kv = kvOf(env, deps); body = body || {};
  const lic = await getLicence(env, body.id, deps);
  if (!lic) return { ok: false, error: "not_found" };
  if (lic.paid) return { ok: false, error: "already_paid" };
  const ref = cleanText(body.paymentRef, 80);
  if (ref.length < 3) return { ok: false, error: "bad_payment_ref" };
  const now = (deps && deps.now) || Date.now();
  const fy = financialYearOf(new Date(now).toISOString());
  // shortcut: KV read-then-write serial, two mark-paids in the same second could share a number; move to a D1 counter if more than the owner marks payments.
  const seq = (+(await kv.get("inst:invseq:" + fy)) || 0) + 1;
  await kv.put("inst:invseq:" + fy, String(seq));
  Object.assign(lic, { paid: true, paidAt: now, paymentRef: ref, invoiceNo: "SMD-INST/" + fy + "/" + String(seq).padStart(4, "0"),
    startsAt: now, expiresAt: now + periodDays(lic.cycle) * DAY_MS, paidMarkedBy: cleanText(body.updatedBy, 120) || null });
  await kv.put("inst:lic:" + lic.id, JSON.stringify(lic));
  return { ok: true, licence: lic };
}

/* PURE. May uid take a seat on this licence now? */
export function joinVerdict(lic, uid, now) {
  if (!lic) return { ok: false, reason: "not-found" };
  if (!lic.paid) return { ok: false, reason: "unpaid" };
  if (!(lic.expiresAt > now)) return { ok: false, reason: "expired" };
  const m = lic.members || [];
  if (m.some((x) => x.uid === uid)) return { ok: false, reason: "already-joined" };
  if (m.length >= lic.seats) return { ok: false, reason: "full" };
  return { ok: true };
}

/* The app's "Have a code?" box posts to /coupon/redeem. When that code is not a coupon and seats are on, try it as an
 * institution join code, so doctors need no new screen. null = not a seat code either (keep the coupon answer). */
export async function couponFallbackToSeat(env, couponResult, code, uid, deps) {
  if (!couponResult || couponResult.ok || couponResult.reason !== "not-found" || !institutionOn(env)) return null;
  const j = await joinLicence(env, code, uid, deps);
  if (!j.ok && j.reason === "not-found") return null;
  return { status: j.ok ? 200 : (j.reason === "signin-required" ? 401 : 409), body: Object.assign({ type: "institution" }, j) };
}
export async function joinLicence(env, code, uid, deps) {
  deps = deps || {};
  if (!uid) return { ok: false, reason: "signin-required" };
  const kv = kvOf(env, deps);
  const c = normCode(code);
  const id = c ? await kv.get("inst:code:" + c) : null;
  const lic = id ? await getLicence(env, id, deps) : null;
  const now = deps.now || Date.now();
  const v = joinVerdict(lic, uid, now);
  if (!v.ok) return v;
  // One seat per person across all licences.
  const other = await kv.get("inst:member:" + uid);
  if (other && other !== lic.id) {
    const o = await getLicence(env, other, deps);
    if (o && o.expiresAt > now && (o.members || []).some((x) => x.uid === uid)) return { ok: false, reason: "seat-elsewhere" };
  }
  const tier = entTierOf(lic.tier);
  // Never downgrade or shorten what the doctor already holds: refuse a higher plan, and any plan that
  // outlasts the licence (adminSetPlan would overwrite its expiry with the licence end).
  const rec = await (deps.getEntitlement || getEntitlement)(env, uid, deps);
  const cur = effectiveTierFor(rec, now);
  if (cur !== "free") {
    const exp = rec && rec.tierExp;
    if (TIERS.indexOf(cur) > TIERS.indexOf(tier) || exp == null || +exp >= lic.expiresAt) return { ok: false, reason: "already-has-plan", tier: cur };
  }
  // shortcut: KV has no transactions, so two joins in the same instant can both take the last seat; move members to a Firestore doc with a precondition if colleges report overfills.
  const r = await (deps.adminSetPlan || adminSetPlan)(env, { uid, tier, expiresAt: lic.expiresAt, updatedBy: "institution:" + lic.id }, deps);
  if (!r || r.ok === false) return { ok: false, reason: (r && r.error) || "grant-failed" };
  // prev: the shorter plan they held, given back if the seat is freed before it would have ended.
  lic.members = (lic.members || []).concat([{ uid, at: now, prev: cur !== "free" ? { tier: cur, tierExp: +rec.tierExp } : null }]);
  await kv.put("inst:lic:" + lic.id, JSON.stringify(lic));
  await kv.put("inst:member:" + uid, lic.id);
  return { ok: true, tier, expiresAt: lic.expiresAt, institution: lic.name };
}

// Free a seat. The plan is taken back only if the doctor's record is still exactly what this licence
// wrote; time they paid for themselves since is never touched (same rule as revokeCoupon).
export async function releaseSeat(env, body, deps) {
  deps = deps || {}; body = body || {};
  const kv = kvOf(env, deps);
  const lic = await getLicence(env, body.id, deps);
  if (!lic) return { ok: false, error: "not_found" };
  const uid = String(body.uid || "");
  const member = (lic.members || []).find((x) => x.uid === uid);
  if (!member) return { ok: false, error: "not_a_member" };
  lic.members = lic.members.filter((x) => x.uid !== uid);
  await kv.put("inst:lic:" + lic.id, JSON.stringify(lic));
  if ((await kv.get("inst:member:" + uid)) === lic.id) await kv.delete("inst:member:" + uid);
  const tier = entTierOf(lic.tier), now = deps.now || Date.now();
  let planRemoved = false, proRemoved = false, planRestored = false;
  const rec = await (deps.getEntitlement || getEntitlement)(env, uid, deps);
  const fromLicence = rec && rec.tier === tier && +rec.tierExp === +lic.expiresAt && rec.updatedBy === "institution:" + lic.id;
  if (fromLicence && member.prev && member.prev.tierExp > now) {
    // shortcut: the pro claim keeps the licence end until then (adminSetPlan never shortens a claim); fine while every paid tier carries pro.
    await (deps.adminSetPlan || adminSetPlan)(env, { uid, tier: member.prev.tier, expiresAt: member.prev.tierExp, updatedBy: cleanText(body.updatedBy, 120) || null }, deps);
    planRestored = true;
  } else if (fromLicence) {
    // adminSetPlan free needs no expiry; it leaves the pro claim alone, which is handled just below.
    await (deps.adminSetPlan || adminSetPlan)(env, { uid, tier: "free", updatedBy: cleanText(body.updatedBy, 120) || null }, deps);
    planRemoved = true;
    let cl = {}; try { cl = (await (deps.getUserClaims || getUserClaims)(env, uid)) || {}; } catch (e) { cl = {}; }
    if (cl.pro === true && cl.source === "plan:" + tier && +cl.proExp === +lic.expiresAt) {
      await (deps.revokePro || revokePro)(env, uid); proRemoved = true;
    }
  }
  return { ok: true, licence: lic, planRemoved, proRemoved, planRestored };
}

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rs = (p) => "Rs " + (Math.round(p) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10) : "");

/* PURE. The invoice as a standalone HTML page. Seller details come from env; an unset one prints as
 * a visible placeholder, never an invented number. Until paid it is a proforma with no invoice number. */
export function invoiceHtml(env, lic) {
  const q = lic.quote || {};
  const sellerName = (env && env.SELLER_NAME) || "[Seller name not set]";
  const sellerGstin = (env && env.SELLER_GSTIN) || "[Seller GSTIN not set]";
  const sellerAddr = (env && env.SELLER_ADDRESS) || "[Seller address not set]";
  const sac = (env && env.SELLER_SAC) || "[SAC not set]";
  const title = lic.paid ? "Tax invoice" : "Proforma invoice";
  // Split from today's seller state, so licences made before SELLER_GSTIN was set still print it.
  const seller = sellerState(env);
  let sp = null;
  if (seller && stateOk(lic.state)) { const x = gstSplit(q.gst / 100, seller !== lic.state); sp = { interState: seller !== lic.state, cgst: Math.round(x.cgst * 100), sgst: Math.round(x.sgst * 100), igst: Math.round(x.igst * 100) }; }
  const taxRows = !sp ? '<tr><td>GST ' + q.gstRate + '% (split not shown: seller state not set)</td><td class="n">' + rs(q.gst) + "</td></tr>"
    : sp.interState ? '<tr><td>IGST ' + q.gstRate + '%</td><td class="n">' + rs(sp.igst) + "</td></tr>"
      : '<tr><td>CGST ' + q.gstRate / 2 + '%</td><td class="n">' + rs(sp.cgst) + '</td></tr><tr><td>SGST ' + q.gstRate / 2 + '%</td><td class="n">' + rs(sp.sgst) + "</td></tr>";
  const disc = q.discount ? " (" + Math.round(q.discount * 100) + "% off " + rs(q.basePerSeat) + " for " + q.minSeats + " or more seats)" : "";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + " " + esc(lic.invoiceNo || lic.id) + "</title>" +
    "<style>body{font:14px/1.5 system-ui,sans-serif;color:#111;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border-bottom:1px solid #ddd;padding:6px 4px;text-align:left;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.muted{color:#555}@media print{body{margin:0}}</style></head><body>" +
    "<h1>" + esc(title) + "</h1><div class=\"muted\">" + (lic.invoiceNo ? "Invoice no. " + esc(lic.invoiceNo) + " &middot; " : "Reference " + esc(lic.id) + " &middot; ") + "Date " + esc(day(lic.paidAt || lic.createdAt)) + "</div>" +
    '<div class="grid" style="margin-top:16px"><div><b>From</b><br>' + esc(sellerName) + "<br>" + esc(sellerAddr) + "<br>GSTIN " + esc(sellerGstin) + (seller ? "<br>State code " + esc(seller) : "") + "</div>" +
    "<div><b>Bill to</b><br>" + esc(lic.name) + "<br>GSTIN " + esc(lic.gstin || "Not registered") + "<br>Place of supply: state code " + esc(lic.state) + "</div></div>" +
    '<table><thead><tr><th>Item</th><th>SAC</th><th class="n">Seats</th><th class="n">Per seat</th><th class="n">Amount</th></tr></thead><tbody>' +
    "<tr><td>StewardMD " + esc(q.label) + ", " + esc(q.cycle === "annual" ? "1 year" : "1 month") + " per seat" + esc(disc) + "</td><td>" + esc(sac) + '</td><td class="n">' + q.seats + '</td><td class="n">' + rs(q.perSeat) + '</td><td class="n">' + rs(q.total) + "</td></tr></tbody></table>" +
    '<table><tbody><tr><td>Taxable value</td><td class="n">' + rs(q.taxable) + "</td></tr>" + taxRows + '<tr><td><b>Total (GST included)</b></td><td class="n"><b>' + rs(q.total) + "</b></td></tr></tbody></table>" +
    (lic.paid ? '<div class="muted">Paid ' + esc(day(lic.paidAt)) + ", reference " + esc(lic.paymentRef) + ". Seats valid " + esc(day(lic.startsAt)) + " to " + esc(day(lic.expiresAt)) + ".</div>"
      : '<div class="muted">Not yet paid. Seats start on the day payment is received.</div>') +
    "</body></html>";
}

/* Route for /api/billing/institution/<sub>. ctx = { plans, ownerOK(), uid() , deps }. */
export async function institutionRoute(request, env, sub, ctx) {
  const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (!institutionOn(env)) return json({ error: "not_found" }, 404);
  const method = request.method, deps = ctx.deps;
  let body = {}; if (method === "POST") { try { body = (await request.json()) || {}; } catch (e) {} }
  if (method === "POST" && sub === "join") {
    const uid = await ctx.uid();
    if (!uid) return json({ ok: false, reason: "signin-required" }, 401);
    const r = await joinLicence(env, body.code, uid, deps);
    return json(r, r.ok ? 200 : r.reason === "not-found" ? 404 : 409);
  }
  if (!(await ctx.ownerOK())) return json({ error: "unauthorised" }, 401);
  body.updatedBy = ctx.who || null;
  const st = (r) => (r.ok ? 200 : r.error === "not_found" ? 404 : 400);
  if (method === "GET" && (sub === "list" || !sub)) return json({ licences: await listLicences(env, deps) });
  if (method === "POST" && sub === "create") { const r = await createLicence(env, ctx.plans.tiers, body, deps); return json(r, st(r)); }
  if (method === "POST" && sub === "mark-paid") { const r = await markPaid(env, body, deps); return json(r, st(r)); }
  if (method === "POST" && sub === "release") { const r = await releaseSeat(env, body, deps); return json(r, st(r)); }
  if (method === "POST" && sub === "invoice") {
    const lic = await getLicence(env, body.id, deps);
    if (!lic) return json({ ok: false, error: "not_found" }, 404);
    return new Response(invoiceHtml(env, lic), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return json({ error: "bad-request", sub, method }, 400);
}
