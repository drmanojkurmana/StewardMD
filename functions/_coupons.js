/* functions/_coupons.js — institution coupon codes.
 * An institution that pays for its doctors gets an admin-issued code; each doctor redeems it in-app to
 * unlock Pro. Revocable anytime (institution stops paying → their doctors lose Pro). Store: MAIK_KV key
 * coupon:<CODE> -> { code, type:"pro", forever|months|days, maxRedemptions, redeemedBy[], expiresAt,
 * revoked, note, createdAt }. Redeem grants Pro via _entitlement.grantPro; revoke pulls Pro from every
 * redeemer whose entitlement STILL came from this coupon (never nukes a doctor who has since paid).
 * type "prep" (owner, 2026-12-04) unlocks PrepNucleus Pro instead, as a free grant kept apart from paid time
 * (_prep_pro.js grantPrep); studentsOnly limits it to trainee-verified students and interns. Revoking a prep
 * code removes only grants that still came from that code.
 * Pure verdict + deps-injectable IO (kv/grantPro/revokePro/getUserClaims) so it tests offline. */
import { grantPro, revokePro } from "./_entitlement.js";
import { grantPrep, revokePrepGrant, studentVerified } from "./_prep_pro.js";
import { getUserClaims } from "./_fbadmin.js";

const PFX = "coupon:";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no ambiguous 0/O/1/I/L

function kvOf(env, deps) { return (deps && deps.kv) || (env && env.MAIK_KV); }
export function normCode(c) { return String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, ""); }
export function genCode(n) {
  n = n || 10; const buf = new Uint8Array(n); crypto.getRandomValues(buf);
  let s = ""; for (let i = 0; i < n; i++) s += CODE_CHARS[buf[i] % CODE_CHARS.length];
  return s;
}

// Pure: is this coupon redeemable by uid at `now`? The tested core — no IO.
export function couponVerdict(c, uid, now) {
  now = now || Date.now();
  if (!c) return { ok: false, reason: "not-found" };
  if (c.revoked) return { ok: false, reason: "revoked" };
  if (c.expiresAt && now > +c.expiresAt) return { ok: false, reason: "expired" };
  const redeemed = c.redeemedBy || [];
  if (uid && redeemed.indexOf(uid) >= 0) return { ok: true, already: true };   // idempotent re-redeem
  if (c.maxRedemptions && redeemed.length >= +c.maxRedemptions) return { ok: false, reason: "exhausted" };
  return { ok: true };
}

export async function createCoupon(env, opts, deps) {
  const kv = kvOf(env, deps); opts = opts || {};
  const code = normCode(opts.code) || genCode(Math.min(16, Math.max(6, +opts.length || 10)));
  // type "founding" = the Founding-Doctor SKU: 1 year of Pro + a fixed annual AI pool applied on redeem
  // (see the billing redeem handler + _credits.grantFoundingPool). Otherwise a plain "pro" grant.
  const type = opts.type === "founding" ? "founding" : opts.type === "prep" ? "prep" : "pro";
  const rec = {
    code, type,
    forever: !!opts.forever,
    months: opts.months ? Math.max(1, +opts.months) : 0,
    days: opts.days ? Math.max(1, +opts.days) : 0,
    maxRedemptions: opts.maxRedemptions ? Math.max(1, +opts.maxRedemptions) : 0,   // 0 = unlimited
    redeemedBy: [], revoked: false,
    expiresAt: opts.expiresAt ? +opts.expiresAt : 0,
    note: String(opts.note || "").slice(0, 200), createdAt: Date.now(),
    studentsOnly: type === "prep" && !!opts.studentsOnly,
  };
  if (!rec.forever && !rec.months && !rec.days) rec.months = 12;   // default grant: 1 year of Pro
  if (type === "founding" && !rec.maxRedemptions) rec.maxRedemptions = Math.max(1, +(env && env.FOUNDING_SEATS) || 500);
  await kv.put(PFX + code, JSON.stringify(rec));
  return rec;
}

export async function getCoupon(env, code, deps) {
  const kv = kvOf(env, deps);
  const raw = await kv.get(PFX + normCode(code));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

export async function listCoupons(env, deps) {
  const kv = kvOf(env, deps);
  const out = []; let cursor;
  do {
    const page = await kv.list({ prefix: PFX, cursor });
    for (const k of page.keys) { const raw = await kv.get(k.name); if (raw) { try { out.push(JSON.parse(raw)); } catch (e) {} } }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function redeemCoupon(env, code, uid, deps) {
  if (!uid) return { ok: false, reason: "signin-required" };
  const kv = kvOf(env, deps);
  const c = await getCoupon(env, code, deps);
  const v = couponVerdict(c, uid, Date.now());
  if (!v.ok) return v;
  if (c.type === "prep") {
    if (c.studentsOnly && !v.already) {
      const isStudent = (deps && deps.studentVerified) || studentVerified;
      if (!(await isStudent(env, uid, deps))) return { ok: false, reason: "students-only" };
    }
    const gp = (deps && deps.grantPrep) || grantPrep;
    const days = c.forever ? 0 : (c.days || (c.months || 12) * 30);
    // A re-redeem is idempotent: it never adds the days twice.
    const g = v.already ? null : await gp(env, uid, { forever: !!c.forever, days, source: "coupon:" + c.code, note: c.note }, deps);
    if (g && g.ok === false) return { ok: false, reason: g.error || "grant-failed" };
    if (!v.already) { c.redeemedBy = (c.redeemedBy || []).concat([uid]); await kv.put(PFX + c.code, JSON.stringify(c)); }
    return { ok: true, code: c.code, type: "prep", already: !!v.already, prepPro: g && g.prepPro };
  }
  const grant = (deps && deps.grantPro) || grantPro;
  const opts = c.forever ? { forever: true, source: "coupon:" + c.code }
    : c.days ? { days: c.days, source: "coupon:" + c.code }
      : { months: c.months || 12, source: "coupon:" + c.code };
  const g = await grant(env, uid, opts);
  if (!v.already) { c.redeemedBy = (c.redeemedBy || []).concat([uid]); await kv.put(PFX + c.code, JSON.stringify(c)); }
  // founding flag → the billing route applies the fixed annual AI pool + ~0 daily cap (needs the email).
  return { ok: true, code: c.code, already: !!v.already, grant: g, founding: c.type === "founding" };
}

export async function revokeCoupon(env, code, deps) {
  const kv = kvOf(env, deps);
  const c = await getCoupon(env, code, deps);
  if (!c) return { ok: false, reason: "not-found" };
  c.revoked = true; c.revokedAt = Date.now();
  await kv.put(PFX + c.code, JSON.stringify(c));
  // Pull Pro from redeemers whose entitlement STILL came from this coupon. Skip anyone who has since
  // paid (source no longer "coupon:...") so revoking an institution's code never nukes a paying doctor.
  if (c.type === "prep") {
    const rp = (deps && deps.revokePrepGrant) || revokePrepGrant;
    let n = 0;
    for (const uid of (c.redeemedBy || [])) { try { const r = await rp(env, uid, { onlySource: "coupon:" + c.code }, deps); if (r && r.removed) n++; } catch (e) {} }
    return { ok: true, code: c.code, revoked: true, type: "prep", pulledPrep: n };
  }
  const revoke = (deps && deps.revokePro) || revokePro;
  const claimsOf = (deps && deps.getUserClaims) || getUserClaims;
  const pulled = [];
  for (const uid of (c.redeemedBy || [])) {
    try {
      let cur = {}; try { cur = (await claimsOf(env, uid)) || {}; } catch (e) {}
      const src = String(cur.source || "");
      if (src && src !== "coupon:" + c.code) continue;   // they since paid / got another coupon — leave it
      await revoke(env, uid); pulled.push(uid);
    } catch (e) {}
  }
  return { ok: true, code: c.code, revoked: true, pulledPro: pulled.length };
}
