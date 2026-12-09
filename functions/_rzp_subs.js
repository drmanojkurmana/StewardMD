/* functions/_rzp_subs.js — Razorpay Subscriptions (UPI AutoPay) for monthly StewardMD plans.
 *
 * Behind server switch RZP_SUBS_ON === "1" (live KV billing:cfg override or env var).
 * Plan IDs live in env / billing:cfg as RZP_PLAN_<KEY> (e.g. RZP_PLAN_PRO_MONTHLY,
 * RZP_PLAN_PHYSICIAN_MONTHLY). If the switch is off, Razorpay creds are missing, or the
 * plan key has no configured Razorpay plan ID, endpoints fail closed with 501
 * subscriptions-not-configured.
 *
 * Persistence (KV via usageKv):
 *   rzp:sub:user:<uid>    -> latest subscription state for the user
 *   rzp:sub:id:<subId>    -> { uid, planKey, planId, planLabel } for webhook lookup
 *   rzp:sub:pay:<payId>   -> idempotency marker per Razorpay payment id (400d TTL)
 *
 * Pro entitlement grants go through the existing grantPro / revokePro path (_entitlement.js),
 * extended up to the Razorpay paid period end without stacking beyond it.
 */
import { grantPro, revokePro } from "./_entitlement.js";
import { getUserClaims } from "./_fbadmin.js";
import { recordTierPurchase, getEntitlement } from "./_entitlements.js";
import { usageKv } from "./_usage.js";
import { cfgFlag } from "./_billingcfg.js";

const DAY_MS = 86400000;
const SUB_TTL_SEC = 400 * 86400;
const USER_KEY = (uid) => "rzp:sub:user:" + uid;
const ID_KEY = (subId) => "rzp:sub:id:" + subId;
const PAY_KEY = (payId) => "rzp:sub:pay:" + payId;

export function rzpSubsOn(env) {
  return String(cfgFlag(env, "RZP_SUBS_ON") || "").trim() === "1";
}

// Offered to users only when switched on AND at least one monthly plan id is set, so the paywall
// never shows a UPI AutoPay button that can only answer "not configured".
export function rzpSubsOffered(env) {
  if (!rzpSubsOn(env)) return false;
  const m = configuredMonthlyPlanMap(env);
  return Object.keys(m).some((k) => m[k]);
}

// Convert Razorpay epoch (seconds) or ms to ms.
export function normRzpMs(v) {
  const n = +v;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
}

// Candidate env / billing:cfg keys for a server plan key (e.g. "physician:monthly").
export function rzpPlanEnvKeys(planKey) {
  const s = String(planKey || "").trim().toLowerCase();
  if (!s) return [];
  const norm = s.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const out = ["RZP_PLAN_" + norm];
  const colon = s.indexOf(":");
  if (colon > 0) {
    const head = s.slice(0, colon);
    const tail = s.slice(colon + 1);
    const headNorm = head.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    if (tail === "monthly") out.push("RZP_PLAN_" + headNorm);
    if (head === "pro" && tail === "monthly") out.push("RZP_PLAN_MONTHLY");
    if (head === "student") {
      out.push("RZP_PLAN_TRAINEE_" + tail.toUpperCase());
      if (tail === "monthly") out.push("RZP_PLAN_TRAINEE");
    }
    if (head === "physicianpro") {
      out.push("RZP_PLAN_PHYSICIAN_PRO_" + tail.toUpperCase());
      if (tail === "monthly") out.push("RZP_PLAN_PHYSICIAN_PRO");
    }
    if (head === "coresident") {
      out.push("RZP_PLAN_CO_RESIDENT_" + tail.toUpperCase());
      if (tail === "monthly") out.push("RZP_PLAN_CO_RESIDENT");
    }
    if (head === "addon") {
      out.push("RZP_PLAN_" + tail.toUpperCase().replace(/[^A-Z0-9]+/g, "_"));
    }
  }
  return [...new Set(out)];
}

export function rzpPlanIdFor(env, planKey) {
  const keys = rzpPlanEnvKeys(planKey);
  for (const k of keys) {
    const v = cfgFlag(env, k);
    if (v != null && String(v).trim()) return String(v).trim();
  }
  try {
    if (env && env.RAZORPAY_JSON) {
      const j = JSON.parse(env.RAZORPAY_JSON);
      if (j && j.plans && j.plans[planKey] && String(j.plans[planKey]).trim()) {
        return String(j.plans[planKey]).trim();
      }
    }
  } catch (e) {}
  return null;
}

export function configuredMonthlyPlanMap(env, tiersObj) {
  const out = {};
  const tiers = tiersObj || { student: 1, coresident: 1, pro: 1, physician: 1, physicianpro: 1 };
  for (const t of Object.keys(tiers)) {
    const k = t + ":monthly";
    out[k] = !!rzpPlanIdFor(env, k);
  }
  return out;
}

// Validate and resolve a monthly-only plan request. Accepts { tier, cycle }, { planKey }, or { plan }.
export function resolveMonthlyPlan(env, body, allPlans, selectAmountFn) {
  const b = body || {};
  const P = allPlans;
  if (b.pack || b.quotaPack || b.prepPlan) {
    return { ok: false, status: 400, error: "monthly-plan-required" };
  }
  if (b.tier || b.msgTier || b.addon) {
    if (b.cycle && String(b.cycle).toLowerCase() !== "monthly") {
      return { ok: false, status: 400, error: "monthly-plan-required" };
    }
    if (b.tier) {
      const t = String(b.tier).trim().toLowerCase();
      const tierId = t === "trainee" ? "student" : t;
      if (!P.tiers || !P.tiers[tierId]) return { ok: false, status: 400, error: "unknown-plan" };
      const sel = selectAmountFn(env, { tier: tierId, cycle: "monthly" });
      return { ok: true, sel, tier: tierId };
    }
    const sel = selectAmountFn(env, b);
    if (sel.months !== 1) return { ok: false, status: 400, error: "monthly-plan-required" };
    return { ok: true, sel, tier: null };
  }
  const rawKey = String(b.planKey || b.plan || "").trim().toLowerCase();
  if (!rawKey) return { ok: false, status: 400, error: "plan-required" };
  if (rawKey === "annual") return { ok: false, status: 400, error: "monthly-plan-required" };
  if (rawKey === "monthly") {
    return { ok: true, sel: selectAmountFn(env, { plan: "monthly" }), tier: "pro" };
  }
  if (rawKey.indexOf(":") > -1) {
    const idx = rawKey.indexOf(":");
    const head = rawKey.slice(0, idx);
    const tail = rawKey.slice(idx + 1);
    if (head === "addon") {
      if (!P.addons || !P.addons[tail]) return { ok: false, status: 400, error: "unknown-plan" };
      return { ok: true, sel: selectAmountFn(env, { addon: tail }), tier: null };
    }
    if (head === "msgtier") {
      if (!P.msgTiers || !P.msgTiers[tail]) return { ok: false, status: 400, error: "unknown-plan" };
      return { ok: true, sel: selectAmountFn(env, { msgTier: tail }), tier: null };
    }
    if (head === "tokens" || head === "pack" || head === "prep") {
      return { ok: false, status: 400, error: "monthly-plan-required" };
    }
    if (tail !== "monthly") return { ok: false, status: 400, error: "monthly-plan-required" };
    const tierId = head === "trainee" ? "student" : head;
    if (!P.tiers || !P.tiers[tierId]) return { ok: false, status: 400, error: "unknown-plan" };
    return { ok: true, sel: selectAmountFn(env, { tier: tierId, cycle: "monthly" }), tier: tierId };
  }
  const tierId = rawKey === "trainee" ? "student" : rawKey;
  if (!P.tiers || !P.tiers[tierId]) return { ok: false, status: 400, error: "unknown-plan" };
  return { ok: true, sel: selectAmountFn(env, { tier: tierId, cycle: "monthly" }), tier: tierId };
}

const VISIBLE_STATUSES = ["authenticated", "active", "pending", "halted", "cancelled", "completed"];

export function publicSubView(rec, now) {
  now = now || Date.now();
  if (!rec || !rec.subscriptionId) return null;
  let st = String(rec.status || "").toLowerCase();
  if (VISIBLE_STATUSES.indexOf(st) < 0) return null;
  const end = +rec.currentEnd || 0;
  if (st === "active" && rec.cancelAtPeriodEnd && end > 0 && end <= now) st = "cancelled";
  const cancelAtPeriodEnd = !!(rec.cancelAtPeriodEnd && (!end || end > now)) || (st === "cancelled" && end > now);
  const cancellable = (st === "active" || st === "authenticated" || st === "pending") && !cancelAtPeriodEnd;
  return {
    subscriptionId: rec.subscriptionId,
    planKey: rec.planKey || null,
    planLabel: rec.planLabel || null,
    status: st,
    cancelAtPeriodEnd,
    currentStart: rec.currentStart || null,
    currentEnd: end || null,
    chargeAt: rec.chargeAt || null,
    cancelledAt: rec.cancelledAt || null,
    endedAt: rec.endedAt || null,
    canCancel: cancellable,
  };
}

async function kvGet(kv, key) {
  if (!kv) return null;
  try { return await kv.get(key, "json"); } catch (e) { return null; }
}
async function kvPut(kv, key, val, opts) {
  if (!kv) return;
  try { await kv.put(key, JSON.stringify(val), opts); } catch (e) {}
}

export async function getUserRzpSubscription(env, uid, deps) {
  if (!uid) return null;
  const kv = (deps && deps.kv) || usageKv(env);
  return kvGet(kv, USER_KEY(uid));
}

export async function isRzpSubPaymentSeen(env, paymentId, deps) {
  if (!paymentId) return false;
  const kv = (deps && deps.kv) || usageKv(env);
  const hit = await kvGet(kv, PAY_KEY(String(paymentId)));
  return !!hit;
}

// Compute the paid period end in ms from a Razorpay subscription entity (or 30-day fallback).
export function subTargetEnd(subEntity, existingRec, now) {
  now = now || Date.now();
  const endMs = normRzpMs(subEntity && subEntity.current_end);
  if (endMs > now) return endMs;
  const oldEnd = +(existingRec && existingRec.currentEnd) || 0;
  if (oldEnd > now) return oldEnd;
  return now + 30 * DAY_MS;
}

// Extend Pro via the existing grantPro path up to paidPeriodEnd, never stacking beyond paidPeriodEnd.
export async function grantSubscriptionPeriod(env, uid, planKey, paidPeriodEnd, subId, existingRec, now, deps) {
  now = now || Date.now();
  const getClaims = (deps && deps.getUserClaims) || getUserClaims;
  const grant = (deps && deps.grantPro) || grantPro;
  const recPurchase = (deps && deps.recordTierPurchase) || recordTierPurchase;
  const getEnt = (deps && deps.getEntitlement) || getEntitlement;

  let claims = {};
  try { claims = (await getClaims(env, uid)) || {}; } catch (e) { claims = {}; }

  const isForever = !!(claims && claims.pro === true && claims.proExp == null);
  const claimsExp = (claims && claims.pro === true && claims.proExp) ? +claims.proExp : 0;
  const sameSubEnd = (existingRec && existingRec.subscriptionId === subId && +existingRec.lastGrantedEnd >= paidPeriodEnd);

  let granted = false;
  let proExp = claimsExp || null;
  if (!isForever && !sameSubEnd && claimsExp < paidPeriodEnd) {
    const base = claimsExp > now ? claimsExp : now;
    const msNeeded = paidPeriodEnd - base;
    // grantPro enforces days >= 1; avoid calling it when already within < 1 day of paidPeriodEnd so
    // it never pushes proExp past paidPeriodEnd.
    if (msNeeded >= DAY_MS || claimsExp <= now) {
      const days = msNeeded / DAY_MS;
      const g = await grant(env, uid, { days, source: "razorpay-sub" });
      granted = true;
      proExp = (g && g.proExp) || (base + Math.max(1, days) * DAY_MS);
    }
  }

  // Best-effort tier sync (matches fulfilPurchase pattern; never fails the money path).
  if (planKey && !/^addon:|^msgtier:/i.test(String(planKey))) {
    try {
      let ent = null;
      try { ent = await getEnt(env, uid); } catch (e) { ent = null; }
      const tierExp = (ent && ent.tierExp) ? +ent.tierExp : 0;
      const tierBase = tierExp > now ? tierExp : now;
      const tierMs = paidPeriodEnd - tierBase;
      if (tierMs >= DAY_MS || tierExp <= now) {
        await recPurchase(env, uid, planKey, { days: Math.max(1, Math.round(tierMs / DAY_MS)), now });
      }
    } catch (e) {}
  }

  return { granted, proExp };
}

export async function revokeSubscriptionAtEnd(env, uid, existingRec, deps) {
  const getClaims = (deps && deps.getUserClaims) || getUserClaims;
  const revoke = (deps && deps.revokePro) || revokePro;
  let claims = {};
  try { claims = (await getClaims(env, uid)) || {}; } catch (e) { claims = {}; }
  // Only revoke Pro when it belongs to this subscription (never strip an owner comp or IAP grant).
  if (claims && claims.pro === true && claims.source && claims.source !== "razorpay-sub") {
    return false;
  }
  if ((claims && claims.pro === true) || (existingRec && existingRec.lastGrantedEnd > 0) || !Object.keys(claims).length) {
    try { await revoke(env, uid); return true; } catch (e) { return false; }
  }
  return false;
}

export async function createRzpSubscription(env, uid, body, rzCfg, allPlans, selectAmountFn, traineeGateFn, deps) {
  deps = deps || {};
  const now = deps.now || Date.now();
  if (!rzpSubsOn(env)) return { status: 501, body: { error: "subscriptions-not-configured" } };
  if (!rzCfg || !rzCfg.keyId || !rzCfg.keySecret) return { status: 501, body: { error: "subscriptions-not-configured" } };
  if (!uid) return { status: 401, body: { error: "signin-required" } };

  const res = resolveMonthlyPlan(env, body, allPlans, selectAmountFn);
  if (!res.ok) return { status: res.status, body: { error: res.error } };
  const sel = res.sel;

  if (traineeGateFn) {
    const tv = await traineeGateFn(env, uid, { tier: res.tier });
    if (tv) return { status: 403, body: tv };
  }

  const planId = rzpPlanIdFor(env, sel.key);
  if (!planId) return { status: 501, body: { error: "subscriptions-not-configured", plan: sel.key } };

  const kv = deps.kv || usageKv(env);
  const existing = await kvGet(kv, USER_KEY(uid));
  if (existing && (existing.status === "active" || existing.status === "authenticated") && !existing.cancelAtPeriodEnd) {
    return { status: 409, body: { error: "subscription-already-active", subscriptionId: existing.subscriptionId } };
  }

  const totalCount = Math.max(1, +(env && env.RZP_SUBS_TOTAL_COUNT) || 120);
  const doFetch = deps.fetch || globalThis.fetch;
  const r = await doFetch("https://api.razorpay.com/v1/subscriptions", {
    method: "POST",
    headers: {
      "Authorization": "Basic " + btoa(rzCfg.keyId + ":" + rzCfg.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      plan_id: planId,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
      notes: { uid, plan: sel.key, months: 1 },
    }),
  });
  let o = {};
  try { o = (await r.json()) || {}; } catch (e) { o = {}; }
  if (!r.ok || !o.id) {
    return { status: 502, body: { error: "subscription-failed", detail: (o && o.error) || null } };
  }

  const subRec = {
    subscriptionId: o.id,
    planId,
    planKey: sel.key,
    planLabel: sel.label,
    status: String(o.status || "created").toLowerCase(),
    cancelAtPeriodEnd: false,
    currentStart: normRzpMs(o.current_start) || null,
    currentEnd: normRzpMs(o.current_end) || null,
    chargeAt: normRzpMs(o.charge_at) || null,
    lastGrantedEnd: 0,
    createdAt: now,
    updatedAt: now,
  };
  await kvPut(kv, ID_KEY(o.id), { uid, planKey: sel.key, planId, planLabel: sel.label }, { expirationTtl: SUB_TTL_SEC });
  // Keep any active/cancelling mandate record intact until the new mandate activates; if none, store created.
  if (!existing || existing.status === "created" || existing.status === "cancelled" || existing.status === "halted" || existing.status === "completed") {
    await kvPut(kv, USER_KEY(uid), subRec);
  }

  return {
    status: 200,
    body: {
      subscriptionId: o.id,
      keyId: rzCfg.keyId,
      plan: sel.key,
      label: sel.label,
      amount: sel.amount,
      currency: "INR",
    },
  };
}

export async function cancelRzpSubscription(env, uid, body, rzCfg, deps) {
  deps = deps || {};
  const now = deps.now || Date.now();
  if (!rzpSubsOn(env)) return { status: 501, body: { error: "subscriptions-not-configured" } };
  if (!rzCfg || !rzCfg.keyId || !rzCfg.keySecret) return { status: 501, body: { error: "subscriptions-not-configured" } };
  if (!uid) return { status: 401, body: { error: "signin-required" } };

  const kv = deps.kv || usageKv(env);
  const rec = await kvGet(kv, USER_KEY(uid));
  const reqSubId = body && body.subscriptionId ? String(body.subscriptionId).trim() : "";
  if (reqSubId && (!rec || rec.subscriptionId !== reqSubId)) {
    return { status: 404, body: { error: "subscription-not-found" } };
  }
  if (!rec || !rec.subscriptionId || rec.status === "created" || rec.status === "completed" || rec.status === "halted") {
    return { status: 404, body: { error: "no-active-subscription" } };
  }
  if (rec.cancelAtPeriodEnd || (rec.status === "cancelled" && (!rec.currentEnd || rec.currentEnd > now))) {
    return { status: 200, body: { ok: true, already: true, subscription: publicSubView(rec, now) } };
  }
  if (rec.status === "cancelled") {
    return { status: 404, body: { error: "no-active-subscription" } };
  }

  const doFetch = deps.fetch || globalThis.fetch;
  const r = await doFetch("https://api.razorpay.com/v1/subscriptions/" + encodeURIComponent(rec.subscriptionId) + "/cancel", {
    method: "POST",
    headers: {
      "Authorization": "Basic " + btoa(rzCfg.keyId + ":" + rzCfg.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ cancel_at_cycle_end: 1 }),
  });
  let d = {};
  try { d = (await r.json()) || {}; } catch (e) { d = {}; }
  if (!r.ok) {
    return { status: 502, body: { error: "cancel-failed", detail: (d && d.error) || null } };
  }

  const periodEnd = normRzpMs(d.current_end) || +rec.currentEnd || 0;
  const nextStatus = String(d.status || rec.status || "active").toLowerCase();
  const updated = Object.assign({}, rec, {
    status: nextStatus,
    cancelAtPeriodEnd: true,
    cancelledAt: now,
    currentEnd: periodEnd || null,
    endedAt: normRzpMs(d.ended_at) || periodEnd || null,
    updatedAt: now,
  });
  await kvPut(kv, USER_KEY(uid), updated);

  // If Razorpay returned an immediate cancel with no remaining paid period, revoke now; otherwise keep
  // Pro active until periodEnd ("revoke at period end on cancel").
  if (nextStatus === "cancelled" && (!periodEnd || periodEnd <= now)) {
    updated.cancelAtPeriodEnd = false;
    await kvPut(kv, USER_KEY(uid), updated);
    await revokeSubscriptionAtEnd(env, uid, updated, deps);
  }

  return { status: 200, body: { ok: true, subscription: publicSubView(updated, now) } };
}

export async function handleRzpSubWebhook(env, evt, deps) {
  deps = deps || {};
  const now = deps.now || Date.now();
  if (!rzpSubsOn(env)) return { ok: true, ignored: "disabled" };

  const event = String((evt && evt.event) || "");
  if (event.indexOf("subscription.") !== 0) return { ok: true, ignored: "not-subscription" };

  const payload = (evt && evt.payload) || {};
  const sub = (payload.subscription && payload.subscription.entity) || {};
  const pay = (payload.payment && payload.payment.entity) || {};
  const subId = String(sub.id || "");
  if (!subId) return { ok: true, ignored: "no-sub-id" };

  const kv = deps.kv || usageKv(env);
  const idMap = await kvGet(kv, ID_KEY(subId));
  const notes = sub.notes || pay.notes || {};
  const rawId = notes.uid || (idMap && idMap.uid) || "";
  const uid = typeof rawId === "string" && rawId.indexOf("fb:") === 0 ? rawId.slice(3) : String(rawId || "");
  if (!uid) return { ok: true, ignored: "no-uid" };

  const planKey = String(notes.plan || (idMap && idMap.planKey) || "pro:monthly");
  const planLabel = (idMap && idMap.planLabel) || planKey;
  const existing = await kvGet(kv, USER_KEY(uid));
  const existingForThisSub = existing && existing.subscriptionId === subId ? existing : null;

  if (event === "subscription.activated" || event === "subscription.charged") {
    const paymentId = pay && pay.id ? String(pay.id) : "";
    if (paymentId) {
      const seen = await kvGet(kv, PAY_KEY(paymentId));
      if (seen) {
        return { ok: true, already: true, paymentId };
      }
    }

    const paidPeriodEnd = subTargetEnd(sub, existingForThisSub, now);
    const grantRes = await grantSubscriptionPeriod(env, uid, planKey, paidPeriodEnd, subId, existingForThisSub, now, deps);

    if (paymentId) {
      await kvPut(kv, PAY_KEY(paymentId), { uid, subscriptionId: subId, event, periodEnd: paidPeriodEnd, at: now }, { expirationTtl: SUB_TTL_SEC });
    }

    const updated = Object.assign({}, existingForThisSub || {}, {
      subscriptionId: subId,
      planId: sub.plan_id || (existingForThisSub && existingForThisSub.planId) || (idMap && idMap.planId) || null,
      planKey,
      planLabel,
      status: "active",
      cancelAtPeriodEnd: false,
      currentStart: normRzpMs(sub.current_start) || (existingForThisSub && existingForThisSub.currentStart) || now,
      currentEnd: paidPeriodEnd,
      chargeAt: normRzpMs(sub.charge_at) || paidPeriodEnd,
      paidCount: sub.paid_count != null ? +sub.paid_count : ((existingForThisSub && existingForThisSub.paidCount) || 0) + (event === "subscription.charged" ? 1 : 0),
      lastPaymentId: paymentId || (existingForThisSub && existingForThisSub.lastPaymentId) || null,
      lastGrantedEnd: Math.max((existingForThisSub && existingForThisSub.lastGrantedEnd) || 0, paidPeriodEnd),
      updatedAt: now,
    });
    await kvPut(kv, USER_KEY(uid), updated);
    await kvPut(kv, ID_KEY(subId), { uid, planKey, planId: updated.planId, planLabel }, { expirationTtl: SUB_TTL_SEC });
    return { ok: true, event, subscriptionId: subId, granted: grantRes.granted, proExp: grantRes.proExp, periodEnd: paidPeriodEnd };
  }

  if (event === "subscription.halted") {
    const periodEnd = normRzpMs(sub.current_end) || (existingForThisSub && existingForThisSub.currentEnd) || 0;
    const updated = Object.assign({}, existingForThisSub || { subscriptionId: subId, planKey, planLabel }, {
      status: "halted",
      cancelAtPeriodEnd: false,
      currentEnd: periodEnd || null,
      haltedAt: now,
      updatedAt: now,
    });
    await kvPut(kv, USER_KEY(uid), updated);
    if (!periodEnd || periodEnd <= now) {
      await revokeSubscriptionAtEnd(env, uid, existingForThisSub, deps);
    }
    return { ok: true, event, subscriptionId: subId };
  }

  if (event === "subscription.cancelled") {
    const periodEnd = normRzpMs(sub.current_end) || (existingForThisSub && existingForThisSub.currentEnd) || 0;
    const hasRemainingPaidPeriod = !!(periodEnd && periodEnd > now);
    const updated = Object.assign({}, existingForThisSub || { subscriptionId: subId, planKey, planLabel }, {
      status: "cancelled",
      cancelAtPeriodEnd: hasRemainingPaidPeriod,
      cancelledAt: (existingForThisSub && existingForThisSub.cancelledAt) || now,
      endedAt: normRzpMs(sub.ended_at) || periodEnd || now,
      currentEnd: periodEnd || null,
      updatedAt: now,
    });
    await kvPut(kv, USER_KEY(uid), updated);
    if (!hasRemainingPaidPeriod) {
      await revokeSubscriptionAtEnd(env, uid, existingForThisSub, deps);
    }
    return { ok: true, event, subscriptionId: subId, revokedNow: !hasRemainingPaidPeriod, endsAt: periodEnd || null };
  }

  if (event === "subscription.completed") {
    const periodEnd = normRzpMs(sub.current_end) || (existingForThisSub && existingForThisSub.currentEnd) || 0;
    const hasRemainingPaidPeriod = !!(periodEnd && periodEnd > now);
    const updated = Object.assign({}, existingForThisSub || { subscriptionId: subId, planKey, planLabel }, {
      status: "completed",
      cancelAtPeriodEnd: false,
      completedAt: now,
      endedAt: normRzpMs(sub.ended_at) || periodEnd || now,
      currentEnd: periodEnd || null,
      updatedAt: now,
    });
    await kvPut(kv, USER_KEY(uid), updated);
    if (!hasRemainingPaidPeriod) {
      await revokeSubscriptionAtEnd(env, uid, existingForThisSub, deps);
    }
    return { ok: true, event, subscriptionId: subId, revokedNow: !hasRemainingPaidPeriod, endsAt: periodEnd || null };
  }

  if (event === "subscription.authenticated" || event === "subscription.pending") {
    const st = event === "subscription.authenticated" ? "authenticated" : "pending";
    const updated = Object.assign({}, existingForThisSub || { subscriptionId: subId, planKey, planLabel }, {
      status: st,
      currentStart: normRzpMs(sub.current_start) || (existingForThisSub && existingForThisSub.currentStart) || null,
      currentEnd: normRzpMs(sub.current_end) || (existingForThisSub && existingForThisSub.currentEnd) || null,
      chargeAt: normRzpMs(sub.charge_at) || (existingForThisSub && existingForThisSub.chargeAt) || null,
      updatedAt: now,
    });
    await kvPut(kv, USER_KEY(uid), updated);
    return { ok: true, event, subscriptionId: subId };
  }

  return { ok: true, ignored: event };
}
