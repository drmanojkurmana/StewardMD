/* functions/_maik_tiers.js — MaiK answer effort tiers (LOW / MEDIUM / HIGH).
 *
 * Owner decisions:
 *   - 2026-12-09 (ships ON):
 *     - LOW  = Runware openai:gpt@6-luna (functions/_runware.js)
 *     - HIGH = Gemini 3.8 Flash (gemini-3.8-flash by default, or MAIK_HIGH_MODEL / STRONG_MODEL)
 *              for paying subscribers only, capped at 2 HIGH answers per user per day in KV;
 *              after 2 (or for free users), answers at MEDIUM.
 *   - 2026-12-10 (ships ON):
 *   - 2026-12-10 (owner, after the model test): LOW Luna, MEDIUM deepseek:v4@flash, HIGH
 *     deepseek:v4.1@flash-1017, all on Runware and all answering from the retrieved KB package.
 *     - MEDIUM (was deepseek:v4.1@flash-1017) non-thinking mode, with a 20 s first-token
 *                speed guard (env MAIK_MEDIUM_FIRST_TOKEN_MS, default 20000) that aborts and
 *                falls back to gemini-3.1-flash-lite charged at Flash-Lite's rate.
 *   - 2026-12-18 (owner): HIGH moves from deepseek:v4.1@flash-1017 to deepseek:v4.1@flash-1214
 *     (same price). ResearchMD uses the same model (functions/api/research/_credits.js).
 */
import { entitlementState, isOwnerClaims, verifyRequired } from "./_entitlement.js";
import { effectiveTierFor } from "./_entitlements.js";
import { cheapestGeminiModel, envModel } from "./_ai_usage.js";
import { RUNWARE_DEFAULT_MODEL, RUNWARE_DEEPSEEK_MODEL } from "./_runware.js";
import { istDay } from "./_counters.js";

export const EFFORT_TIERS = ["low", "medium", "high"];
// Owner 2026-12-10: Detailed (HIGH) for everyone signed in, 2 a day; Pro subscribers 25 a day.
export const HIGH_DAILY_LIMIT_DEFAULT = 2;
export const HIGH_DAILY_LIMIT_PRO_DEFAULT = 25;
export const MEDIUM_FIRST_TOKEN_MS_DEFAULT = 20000;
// Owner 2026-12-10 after the 30-question model test: all three tiers on Runware, all grounded in our KB (RAG).
export const RUNWARE_MEDIUM_MODEL = "deepseek:v4@flash";          // DeepSeek V4 Flash 0731, $0.076 / $0.153 per 1M
export const RUNWARE_HIGH_MODEL = RUNWARE_DEEPSEEK_MODEL;         // DeepSeek V4.1 Flash 1214, $0.15 / $0.60 per 1M

// Single tier-to-model map: change any tier's default model in one line here.
// Each value is a model id string or a `(now) => modelId` resolver.
export const TIER_MODELS = {
  low: RUNWARE_DEFAULT_MODEL,
  medium: RUNWARE_MEDIUM_MODEL,
  high: RUNWARE_HIGH_MODEL,
};
export const HIGH_DEFAULT_MODEL = TIER_MODELS.high;

export function mediumFirstTokenMs(env) {
  const raw = env && env.MAIK_MEDIUM_FIRST_TOKEN_MS;
  if (raw == null || raw === "") return MEDIUM_FIRST_TOKEN_MS_DEFAULT;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : MEDIUM_FIRST_TOKEN_MS_DEFAULT;
}

export function mediumFallbackModel(now) {
  return cheapestGeminiModel(now);
}

// Ships ON by default (owner decision 2026-12-09). MAIK_EFFORT_TIERS="0" disables cleanly.
export function effortTiersOn(env) {
  return String((env && env.MAIK_EFFORT_TIERS) == null ? "" : env.MAIK_EFFORT_TIERS).trim() !== "0";
}

export function highDailyLimit(env, pro) {
  const def = pro ? HIGH_DAILY_LIMIT_PRO_DEFAULT : HIGH_DAILY_LIMIT_DEFAULT;
  const raw = env && (pro ? env.MAIK_HIGH_DAILY_LIMIT_PRO : env.MAIK_HIGH_DAILY_LIMIT);
  if (raw == null || raw === "") return def;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : def;
}

export function normalizeEffort(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase();
  return EFFORT_TIERS.indexOf(s) >= 0 ? s : null;
}

// Map existing depth parameter ("brief" | "normal" | "detailed", plus aliases "concise"/"short"/"long")
// onto the three effort tiers. Explicit effort wins if valid.
export function depthToEffort(depth, explicitEffort) {
  const exp = normalizeEffort(explicitEffort);
  if (exp) return exp;
  const d = String(depth == null ? "" : depth).trim().toLowerCase();
  if (d === "brief" || d === "short") return "low";
  if (d === "detailed" || d === "long") return "high";
  return "medium";
}

export function tierModel(env, tier, now) {
  const t = normalizeEffort(tier) || "medium";
  const spec = TIER_MODELS[t] || TIER_MODELS.medium;
  const base = typeof spec === "function" ? spec(now) : spec;
  if (t === "high") return envModel(env && (env.MAIK_HIGH_MODEL || env.STRONG_MODEL), base);
  return base;
}

/* ---------- cite2 writer (Job U point 1) ----------
 * Blind grading: deepseek:v4.1@flash-1214 with reasoning "low" made half the unsafe errors of
 * deepseek:v4@flash with "none", and finished faster. Under cite2 the MEDIUM (Balanced) tier
 * therefore writes with that model at reasoning "low"; HIGH keeps its model and also gets
 * reasoning "low"; LOW keeps its model and its reasoning entirely.
 * Env overrides: MAIK_CITE2_WRITER (model id for the medium writer; "0" = the present tier
 * model) and MAIK_CITE2_REASONING ("none"|"low"|"medium"). A reasoning value outside that list
 * is refused here and the caller stays on the present path (null). The +2,500-token budget for
 * hidden thinking is applied in _runware.js chatBody (thinking:true); callers pass
 * reasoning/thinking through and never bump maxTokens themselves for it. */
export const CITE2_WRITER_MODEL = RUNWARE_DEEPSEEK_MODEL;   // deepseek:v4.1@flash-1214
export const CITE2_REASONING_VALUES = ["none", "low", "medium"];
export function cite2Writer(env, tier, cite2On, now) {
  if (!cite2On) return null;
  const t = normalizeEffort(tier) || "medium";
  if (t === "low") return null;
  const rawReasoning = String((env && env.MAIK_CITE2_REASONING) || "").trim().toLowerCase();
  if (rawReasoning && CITE2_REASONING_VALUES.indexOf(rawReasoning) < 0) return null;
  const reasoning = rawReasoning || "low";
  const present = tierModel(env, t, now);
  const rawWriter = String((env && env.MAIK_CITE2_WRITER) || "").trim();
  let model = present;
  if (t === "medium") model = rawWriter === "0" ? present : (rawWriter || CITE2_WRITER_MODEL);
  return { model, reasoning, presentModel: present, tier: t };
}

// Paying subscribers only (never free, guest, unverified, launch-promo, or 7-day verified/phone free-week).
export function isPayingSubscriber(env, claims, entitlement, now) {
  const t = now || Date.now();
  if (isOwnerClaims(env, claims)) return true;
  if (entitlement && effectiveTierFor(entitlement, t) !== "free") return true;
  if (claims && claims.pro === true && (!claims.proExp || +claims.proExp > t)) return true;
  const st = entitlementState(env, claims, t);
  if (st && st.pro && !st.trial && !st.promo) return true;
  // Note: entitlementState returns reason:"unverified" if verifyRequired is on and claims lacks verified,
  // even when a paid pro claim isn't set; paidClaim above already handles explicit paid claims.
  void verifyRequired;
  return false;
}

export function highQuotaKey(doctorKey, now) {
  return "aiu:high:" + String(doctorKey || "anon") + ":" + istDay(now || Date.now());
}

export async function getHighUsage(env, store, doctorKey, now, pro) {
  const limit = highDailyLimit(env, pro);
  if (!store || !doctorKey) return { used: 0, limit, remaining: limit };
  let used = 0;
  try { used = Math.max(0, Math.floor(Number(await store.get(highQuotaKey(doctorKey, now))) || 0)); } catch (e) { used = 0; }
  return { used, limit, remaining: Math.max(0, limit - used) };
}

export async function recordHighUse(store, doctorKey, now) {
  if (!store || !doctorKey) return 0;
  const k = highQuotaKey(doctorKey, now);
  try {
    const next = Math.max(0, Math.floor(Number(await store.get(k)) || 0)) + 1;
    await store.put(k, String(next), { expirationTtl: 60 * 60 * 48 });
    return next;
  } catch (e) { return 0; }
}

export function highLimitNote(limit) {
  const n = limit == null ? HIGH_DAILY_LIMIT_DEFAULT : limit;
  return "Daily Detailed limit (" + n + " per day) reached. Answered as Balanced.";
}

export async function resolveExplainTier(env, store, opts) {
  const o = opts || {};
  const now = o.now || Date.now();
  const requested = depthToEffort(o.depth, o.effort);
  const pro = isPayingSubscriber(env, o.claims, o.entitlement, now);
  // Everyone with a countable account gets Detailed; without a quota store/key it cannot be counted, so no.
  const canUseHigh = !!(store && o.doctorKey);
  const limit = highDailyLimit(env, pro);
  const hq = canUseHigh
    ? await getHighUsage(env, store, o.doctorKey, now, pro)
    : { used: 0, limit, remaining: 0 };

  if (o.emergencyCheap) {
    const m = tierModel(env, "medium", now);
    return {
      enabled: true, requested, actual: "medium", model: m,
      downgraded: requested === "high", reason: requested === "high" ? "emergency-cheap" : null, note: null,
      canUseHigh, pro, highUsed: hq.used, highLimit: limit, highRemaining: canUseHigh ? hq.remaining : 0,
    };
  }

  let actual = requested;
  let downgraded = false;
  let reason = null;
  let note = null;

  if (requested === "high") {
    if (!canUseHigh) {
      actual = "medium";
      downgraded = true;
      reason = "no-account";
    } else if (hq.used >= limit) {
      actual = "medium";
      downgraded = true;
      reason = "high-daily-limit";
      note = highLimitNote(limit);
    }
  }

  return {
    enabled: true,
    requested,
    actual,
    model: tierModel(env, actual, now),
    downgraded,
    reason,
    note,
    canUseHigh,
    pro,
    highUsed: hq.used,
    highLimit: limit,
    highRemaining: canUseHigh ? hq.remaining : 0,
  };
}
