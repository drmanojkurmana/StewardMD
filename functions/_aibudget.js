/* functions/_aibudget.js — StewardMD ID Phase 3: per-person monthly AI-token allowance.
 * Pure derivation + a KV-cached cap reader. Monthly allowance (no carry-over) reusing the existing
 * maik:m:<id>:<month> counter as the SPEND, this as the CAP source. Flag-gated by AI_BUDGET_ON.
 *
 * WHO GETS THE FREE ALLOWANCE (owner decision D8, 2026-09-26): a non-Pro account gets
 * BUDGET_FREE_TOKENS only once its MOBILE NUMBER is verified (the `phoneVerified` claim, one number
 * per account: functions/_lifecycle.js bindPhone). Registration verification alone no longer grants
 * it; a registration-verified doctor gets the 7-day Pro through the Pro path, which is unaffected.
 * Callers pass claims.phoneVerified === true as the `phoneVerified` argument below, NOT
 * claims.verified. Pro tiers ignore it.
 * (Task 2 adds getEntitlement/usageKv imports for the KV-cached monthlyCapFor reader.) */

import { getEntitlement } from "./_entitlements.js";
import { usageKv } from "./_usage.js";

export const PREMIUM_MODELS = ["kardiox_ecg19"];
const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; };

// DEFAULT ON since 2026-08-27 (owner decision). The per-tier allowances below are the whole
// point of verifying: an account without a verified mobile gets no Free AI budget (D8, 2026-09-26). Set
// AI_BUDGET_ON=0 to fall back to the legacy flat caps.
export function aiBudgetOn(env) {
  const v = env && env.AI_BUDGET_ON;
  if (v === undefined || v === null || v === "") return true;
  return !(String(v) === "0" || String(v) === "false");
}

// not Pro & mobile not verified -> none (0); not Pro & phoneVerified -> free; Pro+physician -> promax; else pro.
export function budgetTier(isPro, role, phoneVerified) {
  if (!isPro) return phoneVerified === true ? "free" : "none";
  return role === "physician" ? "promax" : "pro";
}
export function roleAllowance(env, isPro, role, phoneVerified) {
  switch (budgetTier(isPro, role, phoneVerified)) {
    case "none": return 0;
    case "free": return num(env && env.BUDGET_FREE_TOKENS, 5000);
    // One Pro allowance (owner, 2026-10-10: "300000 MK per month for pro users"). The old defaults were 1M (Pro) and
    // 3M (physician). A single account can still be raised or lowered in User control (record.aiCapTokens).
    case "promax": return num(env && env.BUDGET_PROMAX_TOKENS, 300000);
    default: return num(env && env.BUDGET_PRO_TOKENS, 300000);
  }
}
/* The allowance matrix the paywall and onboarding show (owner 2026-12-04: "real numbers, not feature names"). Built from
 * the SAME functions that enforce the caps (roleAllowance above, usageConfig in _usage.js via proDailyTokens), so the
 * screen can never promise more than the server gives. AI_BUDGET_ON=0 -> the legacy flat caps, reported as such.
 * Per-account overrides (record.aiCapTokens, grants) are not in it: this is the plan, not a person. */
export function allowanceMatrix(env, proDailyTokens) {
  const on = aiBudgetOn(env), daily = Number(proDailyTokens) > 0 ? Number(proDailyTokens) : null;
  const legacyFree = num(env && env.MAIK_FREE_MONTHLY_TOKEN_LIMIT, 30000), legacyPro = num(env && env.MAIK_MONTHLY_TOKEN_LIMIT, 3000000);
  return {
    unit: "MaiK Tokens",
    free: { month: on ? roleAllowance(env, false, null, true) : legacyFree, needs: "phone" },
    pro: { month: on ? roleAllowance(env, true, "doctor", true) : legacyPro, day: daily },
    physician: { month: on ? roleAllowance(env, true, "physician", true) : legacyPro, day: daily },
    // Per purchased plan (what each paywall card should quote). Keys are the server tier keys.
    tiers: Object.keys(TIER_ALLOWANCE).filter((t) => t !== "ultimate").reduce((o, t) => { o[t] = { month: on ? tierAllowance(env, t) : legacyPro, day: daily }; return o; }, {}),
  };
}
export function currentMonthGrant(record, month) {
  if (record && record.aiGrantMonth === month) return Math.max(0, num(record.aiGrantTokens, 0));
  return 0;
}
/* Allowance by purchased plan (owner, 2026-12-27, pricing doc decision 2): sized so a plan used in full still keeps
 * ~80% of an iPhone sale at 6,000 MT per rupee of AI cost. Co-Resident is one pool shared by both logins.
 * Ultimate is never sold; fair use. A Pro claim with no purchased tier (trial, promo, legacy grant) keeps roleAllowance. */
export const TIER_ALLOWANCE = { trainee: 120000, coresident: 160000, pro: 300000, physician: 450000, physicianpro: 600000, ultimate: 600000 };
export function tierAllowance(env, tier) {
  if (!Object.prototype.hasOwnProperty.call(TIER_ALLOWANCE, tier)) return null;
  return num(env && env["BUDGET_TIER_" + tier.toUpperCase() + "_TOKENS"], TIER_ALLOWANCE[tier]);
}
// The purchased tier still in date (same rule as _entitlements.js effectiveTierFor). Kept local: many tests replace
// _entitlements.js with a partial mock, and an import here would break every module that loads this file.
function liveTier(record, now) {
  const t = String((record && record.tier) || "").trim().toLowerCase();
  const exp = record && record.tierExp;
  return t && !(exp != null && +exp <= (now || Date.now())) ? t : "free";
}
export function effectiveAllowance(env, isPro, role, phoneVerified, record, month, now) {
  const byTier = isPro ? tierAllowance(env, liveTier(record, now)) : null;
  const base = (record && record.aiCapTokens != null) ? Math.max(0, num(record.aiCapTokens, 0))
    : byTier != null ? byTier : roleAllowance(env, isPro, role, phoneVerified);
  return base + currentMonthGrant(record, month);
}
export function premiumModelAllowed(env, record, key, role) {
  if (record && record.premiumModels && record.premiumModels[key] === true) return true;
  const roles = String((env && env["PREMIUM_" + key.toUpperCase() + "_ROLES"]) || "").split(",").map((s) => s.trim()).filter(Boolean);
  return roles.indexOf(role) >= 0;
}

const CACHE_TTL = 60 * 60 * 26;   // ~26h; also self-heals on month change via the stored month
// v2 (2026-10-10): the Pro allowance changed from 1M/3M to 300,000, so caps cached under the old key must not be served.
// v3 (2026-12-27): allowance now follows the purchased tier, so v2 caps must be recomputed once.
function cacheKey(uid) { return "maik:budget:v3:" + uid; }

/* Drop the cached cap for a uid. Call whenever the TIER changes under a user (verification,
 * approval, a grant), or they keep the old allowance for up to CACHE_TTL. */
export async function clearBudgetCache(env, uid, deps) {
  if (!uid) return false;
  const kv = (deps && deps.kv) || usageKv(env);
  if (!kv) return false;
  let ok = false;
  try { await kv.delete(cacheKey(uid)); ok = true; } catch (e) {}
  try { await kv.delete("ai:caprole:" + uid); } catch (e) {}
  return ok;
}

/* The cache entry records the inputs it was computed from (`in`), and is used only when they match.
 * Without that, a cap computed as "none" (0) before the doctor verified their mobile would be
 * served for ~26 h after they did, and a caller passing a different flag would poison the entry for
 * every other caller. Entries written before 2026-09-26 carry no `in` and are recomputed once. */
function capInputs(isPro, phoneVerified) { return (isPro ? "p" : "f") + (phoneVerified === true ? "1" : "0"); }
export async function monthlyCapFor(env, uid, isPro, phoneVerified, month, deps) {
  if (!aiBudgetOn(env) || !uid) return null;
  deps = deps || {};
  const kv = deps.kv || usageKv(env);
  if (!kv) return null;                                   // no KV -> fail-open to legacy
  const inputs = capInputs(isPro, phoneVerified);
  try {
    const cached = await kv.get(cacheKey(uid), "json");
    if (cached && cached.month === month && cached.in === inputs && typeof cached.cap === "number") return cached.cap;
  } catch (e) { /* fall through to recompute */ }
  const getEnt = deps.getEntitlement || getEntitlement;
  let record = null;
  try { record = await getEnt(env, uid, deps); } catch (e) { record = null; }   // fail-open below
  const role = record && record.role;
  const cap = effectiveAllowance(env, isPro, role, phoneVerified, record, month);
  try { await kv.put(cacheKey(uid), JSON.stringify({ cap, month, in: inputs }), { expirationTtl: CACHE_TTL }); } catch (e) {}
  return cap;
}
export async function invalidateBudgetCache(env, uid, deps) {
  deps = deps || {};
  const kv = deps.kv || usageKv(env);
  if (!kv || !uid) return;
  try { await kv.delete(cacheKey(uid)); } catch (e) {}
}
