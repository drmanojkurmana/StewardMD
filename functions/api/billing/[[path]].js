/* StewardMD - Pro billing / entitlement API.
 *
 *   GET  /api/billing/status              -> { pro, source, until, promo, promoUntil }
 *   GET  /api/billing/plans               -> { plans, currency }        (for the paywall UI)
 *   POST /api/billing/grant  {uid,months} -> grant/extend Pro           (OWNER only; comps/testing)
 *   POST /api/billing/revoke {uid}        -> revoke Pro                  (OWNER only)
 *   POST /api/billing/razorpay/order {plan}   -> { orderId, amount, currency, keyId }   (WEB checkout)
 *   POST /api/billing/razorpay/subscription   -> { subscriptionId, keyId, plan, ... }    (UPI AutoPay)
 *   POST /api/billing/razorpay/subscription/cancel -> cancel mandate at period end
 *   POST /api/billing/razorpay/webhook        -> verify sig -> grantPro                 (Razorpay -> us)
 *   POST /api/billing/apple/notify            -> App Store Server Notifications v2       (implemented; fail-closed 501 until Apple IAP is enabled)
 *   POST /api/billing/google/rtdn             -> Play Real-time Developer Notifications  (implemented; fail-closed 501 until Play IAP + RTDN token are configured)
 *
 * Entitlement is server truth (Firebase `pro` claim). The webhook - NOT the client success callback -
 * is what grants Pro, so a tampered client can't self-grant. Placeholder prices (env-overridable);
 * set the real amounts before launch. iOS/Android use native IAP (StoreKit/Play Billing); those
 * webhooks and their verifiers are implemented here (Apple Root CA - G3 x5c chain validation, and
 * Google Play RTDN token check plus Play Developer API re-verification) and stay fail-closed
 * (501) until the store products + credentials are enabled.
 */
import { identify, verifiedClaimsFor, cfAccessEmail } from "../../_fbauth.js";
import { hitLimit, clientIp } from "../../_ratelimit.js";
import { ownerOK, tokenMatch, emailFromToken } from "../../_adminauth.js";
import { institutionRoute, couponFallbackToSeat } from "../../_institution.js";
import { requireAppCheck } from "../../_appcheck.js";
import { entitlementFor, grantPro, revokePro, promoUntil, promoActive } from "../../_entitlement.js";
import { markFirstSeen } from "../../_lifecycle.js";
import { reconcileVerifiedClaim } from "../../_verify_claim.js";
import { verifyPurchase, acknowledgeGooglePlay, daysFromExpiry, iapConfigured, verifyAppleNotificationV2, verifyGooglePlayRtdn } from "../../_iap.js";
import { lookupUidByEmail, lookupUserByUid, getUserClaims } from "../../_fbadmin.js";
import { emailProConfirmation } from "../../_email.js";
import { createCoupon, redeemCoupon, revokeCoupon, listCoupons } from "../../_coupons.js";
import { identify as usageIdentify, usageKeyFor, usageKv, meterEmail, usageConfig } from "../../_usage.js";
import { allowanceMatrix } from "../../_aibudget.js";
import { getCredits, dailyCostCap, adminSetCredits, addCredits, setUserCostCap, costCapOn, costCapRoleFor, foundingDailyCap, grantFoundingPool, addTokens, inrToMt, MT_PER_INR, tokenPackFor, tokenPacks } from "../../_credits.js";
import { poolKeyFor } from "../../_ai_usage.js";
import { effortTiersOn, isPayingSubscriber, getHighUsage } from "../../_maik_tiers.js";
import { getEntitlement, writeEntitlement, clinicLimit, deviceLimit, recordTierPurchase, effectiveTierFor, oncoAddonActive } from "../../_entitlements.js";
import { researchPlanTable, rmdPlanFromKey, rmdPlanKeyForProduct, clearGrantCache } from "../../_research_plans.js";
import { oncoTrialState } from "../../_features.js";
import { deviceLockOn } from "../../_devices.js";
import { cfgPrice, warmBillingCfg, getBillingCfg, setBillingCfg } from "../../_billingcfg.js";
import { quoteFor, markCheckout, fulfilPrep, prepPlanKeyForProduct, prepProView, prepCfg, prepAddonPlan, notifyPrep } from "../../_prep_pro.js";
import { quotaOn, quotaKv, quotaPacks, quotaPackFor, packKeyForProduct, credit as quotaCredit, state as quotaState,
  msgTiers, msgTierFromPlanKey, msgTierKeyForProduct, msgPurchasePatch } from "../../_quota.js";
import { rzpSubsOn, rzpSubsOffered, configuredMonthlyPlanMap, publicSubView, getUserRzpSubscription, isRzpSubPaymentSeen,
  createRzpSubscription, cancelRzpSubscription, handleRzpSubWebhook } from "../../_rzp_subs.js";

const json = (obj, status = 200, cache = "no-store") => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": cache },
});
const rawUid = (id) => (typeof id === "string" && id.indexOf("fb:") === 0 ? id.slice(3) : id);

// One JSON secret {keyId,keySecret,webhookSecret} keeps Cloudflare Pages under its 128-text-binding cap;
// the three separate RAZORPAY_* vars still work as fallback.
function razorpayCfg(env) {
  try {
    if (env.RAZORPAY_JSON) { const j = JSON.parse(env.RAZORPAY_JSON); return { keyId: j.keyId, keySecret: j.keySecret, webhookSecret: j.webhookSecret }; }
  } catch (e) {}
  return { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET };
}

// Plans - amounts in PAISE (₹1 = 100), env-overridable. See docs/PRICING_PACKAGING.md. `monthly`/`annual`
// stay as the Pro back-compat keys the current paywall renders; `tiers`/`addons`/`founding` carry the full set.
export function plans(env) {
  const P = (k, d) => cfgPrice(env, k, d);   // live KV price override > env > default
  return {
    monthly: { months: 1, amount: P("PRO_PRICE_MONTHLY", 59900), label: "Resident Pro Monthly" },
    annual: { months: 12, amount: P("PRO_PRICE_ANNUAL", 499900), label: "Resident Pro Annual" },
    tiers: {
      student: { months: 1, amount: P("STUDENT_PRICE_MONTHLY", 19900), annual: P("STUDENT_PRICE_ANNUAL", 199900), regular: P("STUDENT_REGULAR", 39900), label: "Trainee", requiresVerify: true },
      coresident: { months: 1, amount: P("CORESIDENT_PRICE_MONTHLY", 29900), annual: P("CORESIDENT_PRICE_ANNUAL", 299900), regular: P("CORESIDENT_REGULAR", 99900), seats: 2, label: "Co-Resident" },
      pro: { months: 1, amount: P("PRO_PRICE_MONTHLY", 59900), annual: P("PRO_PRICE_ANNUAL", 499900), regular: P("PRO_REGULAR", 99900), half: P("PRO_PRICE_HALFYEARLY", 299900), label: "Resident Pro" },
      /* Defaults = what production serves (wrangler.toml env, read from /api/billing/plans 2026-09-26):
       * Rs 1,499 / Rs 2,499. They used to say Rs 749 / Rs 899 (a 2026-09-18 note), so dropping the env var
       * would have silently halved the price (audit finding 7). Two rules this ladder depends on:
       *  - Labels follow the owner's plan names (2026-09-26, shipped 2026-12-27): Resident Pro / Clinician / Clinician Pro.
       *    The KEYS (pro / physician / physicianpro) and store product IDs never change.
       *  - `half` = a 6-month plan (owner 2026-12-27: PG postings rotate every 6 months), Resident Pro only for now.
       *    Store id in.stewardmd.<tier>.halfyearly. No `popular` flag: "Most popular" needs sales data (ASCI).
       *  - Annuals are 10x the monthly (two months free), except Resident Pro at 4,999 (about 8.3x, kept low for
       *    residents on a stipend). 8x was tested and drops Physician below
       *    the 50% margin floor once the included FollowCare/Scribe quotas are paid for.
       *  - `regular` is the struck-through anchor. Owner 2026-09-26: Physician (Clinician) Rs 3,499 and
       *    Physician Pro (Clinician Pro) Rs 4,999. See vault/Role-Tiers.md section 10. */
      physician: { months: 1, amount: P("PHYSICIAN_PRICE_MONTHLY", 149900), annual: P("PHYSICIAN_PRICE_ANNUAL", 1499900), regular: P("PHYSICIAN_REGULAR", 349900), label: "Clinician" },
      physicianpro: { months: 1, amount: P("PHYSICIANPRO_PRICE_MONTHLY", 249900), annual: P("PHYSICIANPRO_PRICE_ANNUAL", 2499900), regular: P("PHYSICIANPRO_REGULAR", 499900), label: "Clinician Pro", premium: true },
    },
    addons: {
      onco: { amount: P("ONCO_ADDON_MONTHLY", 8900), label: "Onco add-on" },
      clinic: { amount: P("CLINIC_ADDON_MONTHLY", 13900), label: "Extra clinic" },
      prep: prepAddonPlan(env),   // PrepNucleus, open to anyone; prices live in functions/_prep_pro.js
    },
    // ResearchMD plans (functions/_research_plans.js): paper credits + a fixed AI allowance; never Pro.
    research: researchPlanTable(P),
    // Clinic Messaging - an add-on-shaped section, but real auto-renewable subscriptions in their own
    // App Store group so they stack on whatever base plan the doctor already holds. Units + product
    // ids live in functions/_quota.js, which is also what meters them.
    msgTiers: msgTiers(env),
    tokens: tokenPacks(env),   // MaiK Token packs: defined once in _credits.js (the wallet quotes them too)
    // Per-patient / per-consult top-up packs (functions/_quota.js owns the units + product ids).
    packs: quotaPacks(env),
    founding: { amount: P("FOUNDING_PRICE_YEAR", 39900), months: 12, seats: P("FOUNDING_SEATS", 500), label: "Founding Doctor (year)" },
  };
}

// Resolve what the client is buying -> { amount(paise), months, key, label, mt? }. Accepts the new
// { tier, cycle } and { pack } / { addon }, and the legacy { plan:"monthly|annual" } (Pro). The `key`
// rides in the payment metaInfo/notes so the webhook grants the right thing.
export function selectAmount(env, body) {
  const P = plans(env); const b = body || {};
  if (b.tier && P.tiers[b.tier]) {
    const t = P.tiers[b.tier], annual = b.cycle === "annual" && t.annual, half = !annual && b.cycle === "halfyearly" && t.half;
    if (half) return { amount: t.half, months: 6, key: b.tier + ":halfyearly", label: t.label };
    return { amount: annual ? t.annual : t.amount, months: annual ? 12 : 1, key: b.tier + ":" + (annual ? "annual" : "monthly"), label: t.label };
  }
  if (b.msgTier && P.msgTiers[b.msgTier]) { const m = P.msgTiers[b.msgTier]; return { amount: m.amount, months: 1, key: "msgtier:" + b.msgTier, label: m.label }; }
  if (b.quotaPack && P.packs[b.quotaPack]) { const q = P.packs[b.quotaPack]; return { amount: q.amount, months: 0, units: q.units, key: "pack:" + b.quotaPack, label: q.label }; }
  if (b.pack && P.tokens[b.pack]) { const k = P.tokens[b.pack]; return { amount: k.amount, months: 0, mt: k.mt, key: "tokens:" + b.pack, label: k.label + " tokens" }; }
  if (b.rmdPlan && P.research[b.rmdPlan]) { const r = P.research[b.rmdPlan]; return { amount: r.amount, months: r.months, key: "rmd:" + b.rmdPlan, label: "ResearchMD " + r.label }; }
  if (b.addon && P.addons[b.addon]) { const a = P.addons[b.addon]; return { amount: a.amount, months: 1, key: "addon:" + b.addon, label: a.label }; }
  const plan = P[b.plan] ? b.plan : "monthly";
  return { amount: P[plan].amount, months: P[plan].months, key: "pro:" + plan, label: P[plan].label };
}

// Fulfil ONE paid purchase. Every payment path (Razorpay webhook, PhonePe webhook, StoreKit verify)
// routes through here, because they all had the same bug: they read `months` and granted Pro, so a
// MaiK Token top-up silently delivered a month of Pro and zero tokens.
//
// planKey is the server-issued selection key ("tokens:plus", "pro:monthly", "student:annual", …).
// The token amount is re-read from the server price table - never from the payment note - so a
// tampered note can't mint tokens. Credits are keyed by EMAIL (em:<email>), the same key the AI meter
// uses, so a uid-only webhook must resolve the address first.
//
// `deps` is injectable ONLY so this money path is testable without Firebase/KV (test/token-purchase
// .test.mjs drives a real Razorpay webhook payload through it). Production passes nothing.
export async function fulfilPurchase(env, uid, planKey, months, source, deps) {
  const lookupUser = (deps && deps.lookupUser) || lookupUserByUid;
  const kv = (deps && deps.kv) || usageKv(env);
  const grant = (deps && deps.grantPro) || grantPro;
  /* PrepNucleus Pro buys the prep_pro entitlement only (never StewardMD Pro). Needs a payment ref
   * (deps.ref) so a webhook replay is a no-op and the referral credit is paid once. */
  if (/^prep:/i.test(String(planKey || ""))) {
    const pr = await fulfilPrep(env, uid, planKey, { source, ref: deps && deps.ref, days: deps && deps.days, platform: deps && deps.platform }, deps);
    // Receipt email once per payment: a webhook replay (or payment.captured + order.paid) returns already.
    if (pr && pr.ok && !pr.already) {
      const pv = pr.prepPro || {};
      const n = await notifyPrep(env, uid, { how: "paid", plan: /^prep:month/i.test(String(planKey)) ? "month" : "year", amountPaise: +(deps && deps.amountPaise) || 0,
        method: /^iap/.test(String(source)) ? "iap" : String(source || ""), platform: deps && deps.platform, ref: deps && deps.ref, until: pv.until, forever: pv.active && !pv.until }, deps);
      pr.emailed = !!(n && n.ok);
    }
    return pr;
  }
  // Quota packs (patient credits / Scribe consults) - units re-read from the server price table, never
  // from the payment note. Keyed by uid, which is what functions/_quota.js meters.
  /* Clinic Messaging subscription. It buys a MONTHLY ALLOWANCE, not Pro and not a plan tier, so it
   * must not fall through to grantPro() below - that was the exact bug the token packs had. Recorded
   * on the entitlement as msgTier / msgTierExp; the patch is pure and upgrade-only (see _quota.js). */
  if (msgTierFromPlanKey(planKey)) {
    const getEnt = (deps && deps.getEntitlement) || getEntitlement;
    const putEnt = (deps && deps.writeEntitlement) || writeEntitlement;
    let rec = null;
    try { rec = await getEnt(env, uid); } catch (e) { rec = null; }
    const patch = msgPurchasePatch(rec, planKey, months, Date.now());
    if (!patch) return { ok: false, reason: "unknown-msg-tier" };
    await putEnt(env, uid, patch);
    return { ok: true, msgTier: patch.msgTier, msgTierExp: patch.msgTierExp };
  }
  const qpack = quotaPackFor(planKey);
  if (qpack) {
    const q = quotaPacks(env)[qpack];
    if (!q) return { ok: false, reason: "unknown-pack" };
    const qkv = (deps && deps.kv) || quotaKv(env);
    const r = await ((deps && deps.creditQuota) || quotaCredit)(env, qkv, uid, q.feature, q.units);
    if (!r || !r.ok) return { ok: false, reason: (r && r.reason) || "credit-failed" };
    return { ok: true, feature: q.feature, units: q.units, purchasedBalance: r.purchasedBalance };
  }
  const pack = tokenPackFor(planKey);
  if (pack) {
    const p = plans(env).tokens[pack];
    if (!p || !p.mt) return { ok: false, reason: "unknown-pack" };
    const u = await lookupUser(env, uid);
    if (!u || !u.email) return { ok: false, reason: "no-email" };
    const r = await addTokens(kv, "em:" + u.email, p.mt);
    return { ok: true, tokens: p.mt, balanceInr: r.balance, email: u.email };
  }
  const m = Math.max(1, +months || 1);
  /* ResearchMD plans buy paper credits + an AI allowance, NOT Pro and NOT a tier (same fall-through
   * bug the add-ons had). Recorded on the entitlement as rmdPlan/rmdPlanExp or rmdThesisExp. */
  if (rmdPlanFromKey(planKey)) {
    let rec = null;
    try { rec = await (deps && deps.recordTierPurchase || recordTierPurchase)(env, uid, planKey, (deps && deps.days) ? { days: deps.days } : { months: m }, deps); } catch (e) { rec = null; }
    if (!rec) return { ok: false, reason: "rmd-record-failed" };
    try { await clearGrantCache(env, uid); } catch (e) {}
    return Object.assign({}, rec, { ok: true, research: rmdPlanFromKey(planKey) });
  }
  /* Add-ons (onco Rs 89, extra clinic Rs 139) buy the add-on, NOT a month of Pro. Before 2026-09-26
   * they fell through to grantPro below (audit finding 1): the same bug the token packs and Clinic
   * Messaging tiers already had. They return here, recording only the add-on on the entitlement. */
  if (/^addon:/i.test(String(planKey || ""))) {
    let add = null;
    try { add = await (deps && deps.recordTierPurchase || recordTierPurchase)(env, uid, planKey, { months: m }, deps); } catch (e) { add = null; }
    if (!add) return { ok: false, reason: "unknown-addon" };
    return Object.assign({}, add, { ok: true, addon: String(planKey).slice(6).toLowerCase() });
  }
  const g = await grant(env, uid, { months: m, source });
  // Record WHICH plan was bought (tier / onco add-on). Best-effort: the Pro grant above is the money
  // path and must not fail because the entitlement store blinked - the tier can be reconciled later.
  let tier = null;
  try { tier = await (deps && deps.recordTierPurchase || recordTierPurchase)(env, uid, planKey, { months: m }, deps); } catch (e) {}
  return Object.assign({ ok: true }, g, tier ? { tier: tier.tier || null, tierExp: tier.tierExp } : {});
}

/* The Trainee plan is `requiresVerify` (audit finding 12: declared, never enforced). A web order for
 * it needs a reviewed account: registration-verified, trainee-verified (student/intern approved by the
 * owner), or in manual review. Returns the refusal body, or null to proceed. deps: getUserClaims. */
export async function traineeGate(env, uid, body, deps) {
  if (!body || body.tier !== "student") return null;
  let c = {};
  try { c = (await ((deps && deps.getUserClaims) || getUserClaims)(env, uid)) || {}; } catch (e) { return null; }   // fail-open: never block a payment on a claims read
  if (c.verified === true || c.traineeVerified === true || (+c.provUntil || 0) > Date.now()) return null;
  return { error: "verify-first", message: "The Trainee plan is for verified students, interns and residents. Verify your college ID first, then choose the plan." };
}

// App Store / Play product id -> the same plan key the web checkout issues.
// in.stewardmd.<tier>.<monthly|halfyearly|annual> and in.stewardmd.addon.<name>; token packs keep their own
// (consumable) id shape handled at the IAP route.
export function planKeyFromProductId(productId) {
  const rmd = rmdPlanKeyForProduct(productId);
  if (rmd) return rmd;
  const m = /^in\.stewardmd\.([a-z]+)\.([a-z]+)$/.exec(String(productId || "").toLowerCase());
  if (!m) return null;
  // The app has always sent "in.stewardmd.onco.monthly" for the onco add-on (pro-paywall.js), which the
  // tier rule below turned into "onco:monthly", a plan nobody sells (audit finding 2). Same product.
  if (m[1] === "onco") return "addon:onco";
  if (m[1] === "addon") return "addon:" + m[2];
  if (m[2] !== "monthly" && m[2] !== "annual" && m[2] !== "halfyearly") return null;
  return m[1] + ":" + m[2];
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
async function sha256Hex(msg) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// PhonePe Standard Checkout v2 (OAuth). Prod vs sandbox by env.PHONEPE_ENV.
function phonepeCfg(env) {
  const prod = String(env.PHONEPE_ENV || "prod").toLowerCase() !== "sandbox";
  return prod
    ? { oauth: "https://api.phonepe.com/apis/identity-manager/v1/oauth/token", pg: "https://api.phonepe.com/apis/pg" }
    : { oauth: "https://api-preprod.phonepe.com/apis/pg-sandbox/v1/oauth/token", pg: "https://api-preprod.phonepe.com/apis/pg-sandbox" };
}
let _ppTok = { token: null, exp: 0 };
async function phonepeToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (_ppTok.token && now < _ppTok.exp - 60) return _ppTok.token;
  const cfg = phonepeCfg(env);
  const body = new URLSearchParams({
    client_id: env.PHONEPE_CLIENT_ID, client_secret: env.PHONEPE_CLIENT_SECRET,
    client_version: String(env.PHONEPE_CLIENT_VERSION || "1"), grant_type: "client_credentials",
  });
  const r = await fetch(cfg.oauth, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const d = await r.json();
  if (!r.ok || !d.access_token) throw new Error("phonepe-auth-failed");
  _ppTok = { token: d.access_token, exp: +d.expires_at || (now + 1200) };
  return d.access_token;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/billing\/?/, "").split("/").filter(Boolean);
  const seg = parts[0] || "status";
  const sub = parts[1] || "";
  const method = request.method;

  // Fail-closed App Check gate on all billing routes except public GET /plans, server-to-server webhooks
  // (signature-verified in their handlers), and trusted ops calls (X-Admin-Token / verified Cf-Access).
  const isPublicPlans = method === "GET" && seg === "plans";
  const isProviderHook = (seg === "razorpay" && sub === "webhook") || (seg === "apple" && sub === "notify")
    || (seg === "google" && sub === "rtdn") || (seg === "phonepe" && sub === "webhook");
  const isWebhook = method === "POST" && isProviderHook;
  if (!isPublicPlans && !isWebhook) {
    const adminTok = request.headers.get("X-Admin-Token") || "";
    const trustedOps = tokenMatch(adminTok, env.UPDATES_ADMIN_TOKEN)
      || tokenMatch(adminTok, env.VERIFY_ADMIN_TOKEN)
      || !!(await cfAccessEmail(request, env));
    if (!trustedOps) {
      const acErr = await requireAppCheck(request, env);
      if (acErr) return acErr;
    }
  }
  // Burst cap on billing writes (order/subscription/coupon/grant attempts): 60/min per IP.
  // Provider webhooks/notifications are exempt. Razorpay/Apple/Google retry on their own
  // schedule and are signature-verified in their handlers; throttling them loses payments.
  if (method === "POST" && !isProviderHook) {
    const rl = await hitLimit(usageKv(env), "billing-post", clientIp(request) || "unknown", 60, 60, context.waitUntil);
    if (!rl.ok) return json({ error: "rate_limited" }, 429);
  }

  try {
    try { await warmBillingCfg(usageKv(env)); } catch (e) {}   // load live price/flag overrides (cached 30s)

    // ---- owner: read / write the live price + flag overrides (KV; no redeploy) ----
    if (seg === "admin" && sub === "config") {
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      if (method === "GET") return json({ cfg: await getBillingCfg(usageKv(env)), effective: plans(env), promoUntil: promoUntil(env) });
      if (method === "POST") {
        let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
        const next = await setBillingCfg(usageKv(env), { prices: body.prices || {}, flags: body.flags || {} });
        return json({ ok: true, cfg: next, effective: plans(env), promoUntil: promoUntil(env) });
      }
    }

    if (method === "GET" && seg === "status") {
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ ok: false, error: "signin-required" }, 401);
      /* BEFORE the entitlement is computed, not after: a doctor whose KV record says verified but
       * whose claim never landed was told every Pro feature "needs a verified registration" while
       * the verification screen showed a green tick. Reconciling here means Pro returns on the next
       * app open rather than only if they happen to open that screen. */
      try { await reconcileVerifiedClaim(env, uid); } catch (e) {}
      // The token's email rides along so an OWNER is recognised here as on the hot AI gate; custom
      // claims carry no email, so without this the owner's status read "not Pro" (2026-09-20).
      let _em = "";
      try { const w0 = await usageIdentify(request, env); _em = (w0 && !w0.guest && w0.email) || ""; } catch (e) {}
      const state = await entitlementFor(env, uid, _em);
      /* Give every UNVERIFIED account a lifecycle record, so the day-7 sweep can actually see it.
       *
       * markFirstSeen() was only ever called from /api/welcome, which fires exclusively for
       * genuinely NEW accounts (welcome-email.js checks creationTime ~= lastSignInTime). Every
       * account that existed before this therefore had no record at all, and the deletion sweep
       * filters on `firstSeen` - so "delete unverified accounts after 7 days" would have quietly
       * applied to nobody who had already signed up. A feature that silently does nothing is the
       * exact class of bug this whole change set is about.
       *
       * markFirstSeen is IDEMPOTENT: an existing record keeps its original firstSeen, so nobody's
       * clock is reset or backdated. An account with no record starts its 7 days from now, warned
       * by email at day 5. Verified accounts are skipped - they have no deletion clock to run.
       * Best-effort: /billing/status must never fail because a KV write did. */
      try {
        if (uid && !state.verified && !state.traineeVerified) await markFirstSeen(env, uid, {});
      } catch (e) {}
      // AI credits + daily cost cap for THIS user (keyed the same as the AI meter: em:<email>).
      let credits = 0, costCap = 0, role = null;
      try {
        const who = await usageIdentify(request, env);
        if (meterEmail(who)) { const kv = usageKv(env); credits = await getCredits(kv, usageKeyFor(who)); }
      } catch (e) {}
      let ent = null;
      try { ent = uid ? await getEntitlement(env, uid) : null; role = ent && ent.role; } catch (e) {}
      try { const who = await usageIdentify(request, env); if (meterEmail(who)) costCap = await dailyCostCap(env, usageKv(env), meterEmail(who), costCapRoleFor(ent, Date.now())); } catch (e) {}
      // Per-patient quota meters (flagged). Additive: absent entirely when QUOTA_METERS_ON !== "1".
      let quota = null;
      if (quotaOn(env) && uid) {
        try {
          const qkv = quotaKv(env);
          // The msg meter also needs the Clinic Messaging subscription off the entitlement, because
          // its allowance is included + tier. Re-read here rather than threaded through: one doc.
          let ment = null;
          try { ment = await getEntitlement(env, uid); } catch (e) { ment = null; }
          quota = {
            care: await quotaState(env, qkv, uid, "care", { role }),
            scribe: await quotaState(env, qkv, uid, "scribe", { role }),
            msg: await quotaState(env, qkv, uid, "msg", { role, msgTier: ment && ment.msgTier, msgTierExp: ment && ment.msgTierExp }),
          };
        } catch (e) { quota = null; }
      }
      let subExtra = null;
      if (rzpSubsOffered(env)) {
        try {
          const subRec = uid ? await getUserRzpSubscription(env, uid) : null;
          subExtra = { rzpSubsOn: true, subscription: publicSubView(subRec, Date.now()) };
        } catch (e) { subExtra = { rzpSubsOn: true, subscription: null }; }
      }
      let effortTiers = null;
      try {
        const claims = (uid ? await getUserClaims(env, uid).catch(() => null) : null) || (await verifiedClaimsFor(request, env).catch(() => null));
        const claimsWithEmail = claims && _em && !claims.email ? Object.assign({}, claims, { email: _em, email_verified: true }) : claims;   // _em is identify().email: verified only
        const pro = isPayingSubscriber(env, claimsWithEmail, ent, Date.now());
        const who = await usageIdentify(request, env).catch(() => null);
        const kv = usageKv(env);
        const hqKey = who ? await poolKeyFor(kv, usageKeyFor(who)) : null;
        const canUseHigh = !!(kv && hqKey);   // owner 2026-12-10: everyone 2/day, Pro 25/day
        const hq = await getHighUsage(env, kv, hqKey, Date.now(), pro);
        effortTiers = { enabled: effortTiersOn(env), canUseHigh, pro, highUsed: hq.used, highLimit: hq.limit, highRemaining: canUseHigh ? hq.remaining : 0 };
      } catch (e) { effortTiers = null; }
      return json(Object.assign({
        signedIn: !!uid, promoUntil: promoUntil(env), credits, costCap, costCapOn: costCapOn(env),
        quota: quota, quotaOn: quotaOn(env),
        tokens: inrToMt(credits), costCapMt: inrToMt(costCap), mtPerInr: MT_PER_INR,   // MaiK Tokens = what the UI shows
        role: role || null, clinicLimit: clinicLimit(env, ent || role), deviceLimit: deviceLimit(env, ent || role), deviceLockOn: deviceLockOn(env),
        // Purchase-derived ladder, so the client can render what was actually bought. The onco trial
        // end is advisory only - the trial clock starts server-side on first oncology-AI use.
        tier: effectiveTierFor(ent), tierExp: (ent && ent.tierExp) || null,
        prepPro: prepProView(ent, Date.now(), env),
        oncoAddon: oncoAddonActive(ent), oncoTrialEndsAt: (ent && ent.oncoTrialStart) ? oncoTrialState(ent).endsAt : null,
      }, effortTiers ? { effortTiers } : {}, subExtra || {}, state));
    }
    // ---- owner billing overview: provider config (booleans, never secrets) + flags + founding + plans ----
    if (method === "GET" && seg === "admin" && sub === "overview") {
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      const cps = await listCoupons(env);
      const founding = cps.filter((c) => c.type === "founding");
      const foundingUsed = founding.reduce((n, c) => n + ((c.redeemedBy || []).length), 0);
      const seats = +(env.FOUNDING_SEATS || 500);
      return json({
        providers: {
          phonepe: !!(env.PHONEPE_CLIENT_ID && env.PHONEPE_CLIENT_SECRET),
          razorpay: !!(razorpayCfg(env).keyId && razorpayCfg(env).keySecret),
          apple: iapConfigured(env, "apple"),
          google: iapConfigured(env, "google"),
        },
        flags: {
          promoActive: promoActive(env), promoUntil: promoUntil(env),
          costCapOn: costCapOn(env), deviceLockOn: deviceLockOn(env),
          enforceCaps: String(env.MAIK_ENFORCE_CAPS) === "1", featuresOn: String(env.FEATURES_ON) === "1",
        },
        founding: { seats, used: foundingUsed, left: Math.max(0, seats - foundingUsed), codes: founding.length },
        coupons: { total: cps.length, active: cps.filter((c) => !c.revoked).length },
        plans: plans(env),
      });
    }
    if (method === "GET" && seg === "plans") {
      // Public, user-identical pricing for the paywall. Safe to cache; changes rarely.
      const P = plans(env);
      const body = { currency: "INR", plans: P, promoUntil: promoUntil(env), mtPerInr: MT_PER_INR,
        allowances: allowanceMatrix(env, usageConfig(env).proDailyTokens) };
      if (rzpSubsOffered(env)) {
        body.rzpSubsOn = true;
        body.rzpSubsPlans = configuredMonthlyPlanMap(env, P.tiers);
      }
      return json(body, 200, "public, max-age=600");
    }

    // ---- native IAP: the app POSTs a verified Play/App Store subscription purchase -> we confirm it with
    // the store SERVER-side (functions/_iap.js) and grantPro into the SAME entitlement store. 501 until the
    // owner wires store credentials; a purchase is NEVER trusted from the client. ----
    if (method === "POST" && seg === "iap" && sub === "verify") {
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ error: "signin-required" }, 401);
      let body = {}; try { body = await request.json(); } catch (e) {}
      const platform = body.platform, tok = body.purchaseToken || body.receipt;
      if (!platform || !tok) return json({ error: "platform-and-token-required" }, 400);
      const v = await verifyPurchase(env, { platform: platform, productId: body.productId, purchaseToken: tok });
      if (!v.configured) return json({ error: "iap-not-configured", platform: platform, reason: v.reason }, 501);
      if (!v.valid) return json({ ok: false, valid: false, reason: v.reason || "invalid" }, 402);
      /* One store receipt credits once (audit 2026-12-09): before this, re-posting the same receipt
       * stacked Pro days and re-credited packs every time. Keyed by token hash + store expiry so a real
       * subscription renewal (same Play token, new expiry) still counts. Prep has its own ref guard. */
      const seenKv = usageKv(env);
      const seenKey = "iap:seen:" + (await sha256Hex(String(tok))).slice(0, 40) + ":" + String(v.expiresAt || "");
      if (seenKv && !prepPlanKeyForProduct(env, body.productId)) {
        let seen = null; try { seen = await seenKv.get(seenKey, "json"); } catch (e) {}
        if (seen) {
          // A Play purchase whose acknowledge failed last time comes back here: retry it, or Google refunds it.
          if (seen.uid === uid && platform === "google" && !v.acknowledged) await acknowledgeGooglePlay(env, { productId: body.productId, purchaseToken: tok });
          return json({ ok: seen.uid === uid, valid: true, already: true, platform: platform }, seen.uid === uid ? 200 : 409);
        }
        try { await seenKv.put(seenKey, JSON.stringify({ uid: uid, at: Date.now() }), { expirationTtl: 400 * 86400 }); } catch (e) {}
      }
      // Persist store-identifier -> uid mapping so future Apple ASSN v2 / Play RTDN renewals & refunds resolve to this account.
      if (seenKv) {
        try {
          if (platform === "apple" && (v.originalTransactionId || body.originalTransactionId || v.transactionId || tok)) {
            const origId = String(v.originalTransactionId || body.originalTransactionId || v.transactionId || tok);
            await seenKv.put("iap:apple:origtx:" + origId, JSON.stringify({ uid, productId: body.productId || null, at: Date.now() }), { expirationTtl: 400 * 86400 });
          } else if (platform === "google" && tok) {
            const gHash = (await sha256Hex(String(tok))).slice(0, 40);
            await seenKv.put("iap:google:tok:" + gHash, JSON.stringify({ uid, productId: body.productId || null, at: Date.now() }), { expirationTtl: 400 * 86400 });
          }
        } catch (e) {}
      }
      // A failed credit frees the receipt so the app can retry it.
      const unsee = async () => { try { if (seenKv) await seenKv.delete(seenKey); } catch (e) {} };
      // Consumable MaiK Token packs (in.stewardmd.tokens.<pack>) are NOT subscriptions: they have no
      // expiry, so the days-from-expiry grant below would have handed out Pro instead of tokens.
      // Consumable quota packs (in.stewardmd.care.N / in.stewardmd.scribe.N) - same non-subscription path.
      // Clinic Messaging subscriptions (in.stewardmd.msg.small|big.monthly) grant an allowance, not Pro.
      const iapMsg = msgTierKeyForProduct(body.productId);
      if (iapMsg) {
        const f = await fulfilPurchase(env, uid, iapMsg, 1, "iap-" + platform);
        if (!f || !f.ok) { await unsee(); return json({ ok: false, error: (f && f.reason) || "fulfil-failed" }, 500); }
        return json({ ok: true, valid: true, platform: platform, msgTier: f.msgTier, msgTierExp: f.msgTierExp });
      }
      const iapQuota = packKeyForProduct(body.productId);
      if (iapQuota) {
        const f = await fulfilPurchase(env, uid, iapQuota, 0, "iap-" + platform);
        if (!f.ok) { await unsee(); return json({ ok: false, valid: true, reason: f.reason }, 502); }
        return json({ ok: true, valid: true, platform: platform, feature: f.feature, units: f.units, purchasedBalance: f.purchasedBalance });
      }
      const iapPack = /^in\.stewardmd\.tokens\.([a-z]+)$/.exec(String(body.productId || ""));
      if (iapPack) {
        const f = await fulfilPurchase(env, uid, "tokens:" + iapPack[1], 0, "iap-" + platform);
        if (!f.ok) { await unsee(); return json({ ok: false, valid: true, reason: f.reason }, 502); }
        return json({ ok: true, valid: true, platform: platform, tokens: f.tokens, balanceMt: inrToMt(f.balanceInr) });
      }
      const iapRmd = rmdPlanKeyForProduct(body.productId);
      if (iapRmd) {
        const f = await fulfilPurchase(env, uid, iapRmd, 0, "iap-" + platform, { days: v.expiresAt ? daysFromExpiry(v.expiresAt) : 0 });
        if (!f || !f.ok) { await unsee(); return json({ ok: false, valid: true, reason: (f && f.reason) || "fulfil-failed" }, 502); }
        // shortcut: only ResearchMD products are sold through Play today, so only this branch acknowledges; add it to any other branch before selling that product on Play.
        if (platform === "google" && !v.acknowledged) await acknowledgeGooglePlay(env, { productId: body.productId, purchaseToken: tok });
        return json({ ok: true, valid: true, platform: platform, research: f.research, rmdPlanExp: f.rmdPlanExp || null, rmdThesisExp: f.rmdThesisExp || null });
      }
      const iapPrep = prepPlanKeyForProduct(env, body.productId);
      if (iapPrep) {
        // Ref = the store token's hash: the same receipt re-posted extends nothing twice.
        const f = await fulfilPurchase(env, uid, iapPrep, 0, "iap", { platform: platform === "apple" ? "ios" : "android", ref: "iap:" + (await sha256Hex(String(tok))).slice(0, 40), days: v.expiresAt ? daysFromExpiry(v.expiresAt) : 0 });
        if (!f || !f.ok) return json({ ok: false, valid: true, reason: (f && f.reason) || "fulfil-failed" }, 502);
        return json({ ok: true, valid: true, platform: platform, prepPro: f.prepPro });
      }
      const days = daysFromExpiry(v.expiresAt);
      const g = await grantPro(env, uid, { days: days, source: "iap-" + platform });
      // Same as the webhook path: the store productId, never the client, says which plan this was.
      try { await recordTierPurchase(env, uid, planKeyFromProductId(body.productId), { days: days }); } catch (e) {}
      return json(Object.assign({ ok: true, valid: true, platform: platform, expiresAt: v.expiresAt || null }, g));
    }

    // ---- owner-only Pro management: grant (forever / months / days / 7-day trial), revoke, lookup ----
    if (method === "POST" && (seg === "grant" || seg === "revoke" || seg === "lookup")) {
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      // Resolve the target by email (preferred - what an admin knows) or a raw uid.
      let uid = rawUid(String(body.uid || "").trim()), email = String(body.email || "").trim().toLowerCase(), name = "";
      if (!uid && email) {
        const u = await lookupUidByEmail(env, email);
        if (!u) return json({ error: "user-not-found", email }, 404);
        uid = u.uid; email = u.email; name = u.name;
      }
      if (!uid) return json({ error: "uid-or-email-required" }, 400);
      // Granted by uid (or email lookup returned no address): resolve the email so the confirmation
      // email always has a recipient. Uses accounts:lookup by localId (the known-good query).
      if (uid && !email) { try { const u = await lookupUserByUid(env, uid); if (u) { email = u.email; if (!name) name = u.name; } } catch (e) {} }

      if (seg === "lookup") { const st = await entitlementFor(env, uid); return json(Object.assign({ uid, email, name }, st)); }
      if (seg === "revoke") { const r = await revokePro(env, uid); return json(Object.assign({ uid, email }, r)); }

      // grant - mode: forever | trial (7d) | days:<n> | months:<n> (default 1 month)
      const mode = String(body.mode || "").toLowerCase();
      let opts = { source: body.source || "owner-comp" }, trial = false;
      if (mode === "forever") opts.forever = true;
      else if (mode === "trial") { opts.days = 7; opts.source = "trial"; trial = true; }
      else if (mode === "days") opts.days = Math.max(1, +body.days || 7);
      else opts.months = Math.max(1, +body.months || 1);
      const res = await grantPro(env, uid, opts);
      const untilStr = res.proExp ? new Date(res.proExp).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
      if (email) { try { await emailProConfirmation(env, { email, name, until: untilStr, forever: !!res.forever, trial }); } catch (e) {} }
      return json(Object.assign({ uid, email, emailed: !!email, trial }, res));
    }

    // ---- Razorpay (web / off-Play Android) ----
    if (method === "POST" && seg === "razorpay" && sub === "order") {
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ error: "signin-required" }, 401);
      const rz = razorpayCfg(env);
      if (!rz.keyId || !rz.keySecret) return json({ error: "razorpay-not-configured" }, 501);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      const tv = await traineeGate(env, uid, body); if (tv) return json(tv, 403);
      let sel = selectAmount(env, body);
      if (body.prepPlan === "month") {
        // PrepNucleus monthly: one server price for everyone; any client amount is ignored.
        sel = { amount: prepCfg(env).monthPaise, months: 0, key: "prep:month", label: "PrepNucleus Pro (1 month)" };
        try { await markCheckout(env, uid); } catch (e) {}
      } else if (body.prepPlan) {
        /* PrepNucleus: the amount comes from the server quote only (student discount / win-back /
         * launch decided here); any client amount or price field is ignored. */
        const q = await quoteFor(env, uid);
        sel = { amount: q.firstYearPaise, months: 0, key: "prep:year:" + q.priceReason, label: "PrepNucleus Pro (1 year)" };
        try { await markCheckout(env, uid); } catch (e) {}   // pending checkout; unpaid on a later visit = abandoned
      }
      const r = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: { "Authorization": "Basic " + btoa(rz.keyId + ":" + rz.keySecret), "Content-Type": "application/json" },
        body: JSON.stringify({ amount: sel.amount, currency: "INR", notes: { uid, plan: sel.key, months: sel.months }, receipt: "smd-" + uid.slice(0, 18) + "-" + Date.now().toString(36) }),
      });
      const o = await r.json();
      if (!r.ok || !o.id) return json({ error: "order-failed", detail: (o && o.error) || null }, 502);
      return json({ orderId: o.id, amount: o.amount, currency: o.currency, keyId: rz.keyId, plan: sel.key, label: sel.label });
    }
    if (method === "POST" && seg === "razorpay" && sub === "subscription" && !parts[2]) {
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ error: "signin-required" }, 401);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      const r = await createRzpSubscription(env, uid, body, razorpayCfg(env), plans(env), selectAmount, traineeGate);
      return json(r.body, r.status);
    }
    if (method === "POST" && ((seg === "razorpay" && sub === "subscription" && parts[2] === "cancel") || (seg === "subscription" && sub === "cancel"))) {
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ error: "signin-required" }, 401);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      const r = await cancelRzpSubscription(env, uid, body, razorpayCfg(env));
      return json(r.body, r.status);
    }
    if (method === "POST" && seg === "razorpay" && sub === "webhook") {
      const raw = await request.text();
      const sig = request.headers.get("X-Razorpay-Signature") || "";
      const secret = razorpayCfg(env).webhookSecret;
      if (!secret) return json({ error: "webhook-not-configured" }, 501);
      const expected = await hmacSha256Hex(secret, raw);
      if (!timingEqual(expected, sig)) return json({ error: "bad-signature" }, 401);
      let evt = {}; try { evt = JSON.parse(raw); } catch (e) {}
      const event = evt.event || "";
      if (event.indexOf("subscription.") === 0) {
        // A failed grant answers 500 so Razorpay retries; the per-payment marker makes the retry safe.
        try { await handleRzpSubWebhook(env, evt); } catch (e) { return json({ ok: false, error: "sub-webhook-failed" }, 500); }
        return json({ ok: true });
      }
      // Grant on a captured payment (one-time Pro purchase). Subscription payments are handled by
      // subscription.activated / subscription.charged above so they never double-grant.
      if (event === "payment.captured" || event === "order.paid") {
        const pay = (evt.payload && ((evt.payload.payment && evt.payload.payment.entity) || (evt.payload.order && evt.payload.order.entity))) || {};
        const payEntity = (evt.payload && evt.payload.payment && evt.payload.payment.entity) || {};
        if (rzpSubsOn(env) && (pay.subscription_id || payEntity.subscription_id || (pay.id && (await isRzpSubPaymentSeen(env, pay.id))))) {
          return json({ ok: true });
        }
        const notes = pay.notes || {};
        const uid = rawUid(String(notes.uid || ""));
        // Ref = the ORDER id: payment.captured and order.paid both fire for one purchase.
        const ref = "rzp:" + (pay.order_id || pay.id || "");
        if (uid) { try { await fulfilPurchase(env, uid, notes.plan, notes.months, "razorpay", { ref, amountPaise: +pay.amount || 0 }); } catch (e) {} }
      }
      return json({ ok: true });   // always 200 so Razorpay doesn't retry-storm
    }

    // ---- PhonePe Standard Checkout v2 (web / off-Play Android) ----
    if (method === "POST" && seg === "phonepe" && sub === "pay") {
      if (!env.PHONEPE_CLIENT_ID || !env.PHONEPE_CLIENT_SECRET) return json({ error: "phonepe-not-configured" }, 501);
      const uid = rawUid(await identify(request, env));
      if (!uid) return json({ error: "signin-required" }, 401);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      if (body.prepPlan) return json({ error: "prep-razorpay-only" }, 400);   // PrepNucleus is quoted + sold via Razorpay/IAP only
      const tv = await traineeGate(env, uid, body); if (tv) return json(tv, 403);
      const sel = selectAmount(env, body);
      const token = await phonepeToken(env);
      const cfg = phonepeCfg(env);
      const merchantOrderId = "SMDPRO" + crypto.randomUUID().replace(/-/g, "").slice(0, 24);
      const redirectUrl = env.PRO_REDIRECT_URL || "https://stewardmd.in/?pro=return";
      // uid + months + selection key ride in metaInfo (echoed back by the status API) so the webhook
      // grants the right thing for the right duration - no client-supplied entitlement is trusted.
      const r = await fetch(cfg.pg + "/checkout/v2/pay", {
        method: "POST",
        headers: { "Authorization": "O-Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({
          merchantOrderId, amount: sel.amount,
          metaInfo: { udf1: uid, udf2: String(sel.months), udf3: sel.key },
          paymentFlow: { type: "PG_CHECKOUT", merchantUrls: { redirectUrl } },
        }),
      });
      const o = await r.json();
      if (!r.ok || !o.redirectUrl) return json({ error: "pay-failed", detail: o || null }, 502);
      return json({ redirectUrl: o.redirectUrl, merchantOrderId, orderId: o.orderId, plan: sel.key, label: sel.label });
    }
    if (method === "POST" && seg === "phonepe" && sub === "webhook") {
      const user = env.PHONEPE_WEBHOOK_USERNAME, pass = env.PHONEPE_WEBHOOK_PASSWORD;
      if (!user || !pass) return json({ error: "webhook-not-configured" }, 501);
      const auth = (request.headers.get("Authorization") || "").trim().toLowerCase();
      const expected = (await sha256Hex(user + ":" + pass)).toLowerCase();
      if (!timingEqual(auth, expected)) return json({ error: "bad-auth" }, 401);
      let evt = {}; try { evt = (await request.json()) || {}; } catch (e) {}
      const p = evt.payload || {};
      const merchantOrderId = p.merchantOrderId || p.orderId || "";
      const event = String(evt.event || evt.type || "");
      // Re-verify against the status API (source of truth) before granting.
      if (merchantOrderId && (event.indexOf("completed") >= 0 || String(p.state).toUpperCase() === "COMPLETED")) {
        try {
          const token = await phonepeToken(env);
          const cfg = phonepeCfg(env);
          const sr = await fetch(cfg.pg + "/checkout/v2/order/" + encodeURIComponent(merchantOrderId) + "/status", { headers: { "Authorization": "O-Bearer " + token } });
          const s = await sr.json();
          if (sr.ok && String(s.state).toUpperCase() === "COMPLETED") {
            const mi = s.metaInfo || {};
            const uid = rawUid(String(mi.udf1 || ""));
            if (uid) await fulfilPurchase(env, uid, mi.udf3, mi.udf2, "phonepe", { ref: "pp:" + merchantOrderId, amountPaise: +s.amount || 0 });
          }
        } catch (e) {}
      }
      return json({ ok: true });   // always 200 so PhonePe doesn't retry-storm
    }

    // ---- Apple App Store Server Notifications v2 (native iOS IAP) ----
    if (method === "POST" && seg === "apple" && sub === "notify") {
      if (!env.APPLE_IAP_ENABLED) return json({ error: "apple-not-configured" }, 501);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) { return json({ error: "bad-json" }, 400); }
      const v = await verifyAppleNotificationV2(env, body);
      if (!v.ok) return json({ ok: false, error: v.reason }, v.status || 401);
      const kv = usageKv(env);
      const evtKey = "iap:evt:apple:" + String(v.notificationUUID);
      if (kv) {
        let seen = null; try { seen = await kv.get(evtKey, "json"); } catch (e) {}
        if (seen) return json({ ok: true, already: true, notificationType: v.notificationType, notificationUUID: v.notificationUUID });
        try { await kv.put(evtKey, JSON.stringify({ at: Date.now(), action: v.action, notificationType: v.notificationType }), { expirationTtl: 400 * 86400 }); } catch (e) {}
      }
      let uid = null;
      if (kv && v.originalTransactionId) {
        try {
          const rec = await kv.get("iap:apple:origtx:" + v.originalTransactionId, "json");
          if (rec && rec.uid) uid = rawUid(String(rec.uid));
        } catch (e) {}
      }
      if (!uid && v.appAccountToken) uid = rawUid(String(v.appAccountToken));
      if (!uid) {
        return json({ ok: true, unmapped: true, action: v.action, notificationType: v.notificationType, notificationUUID: v.notificationUUID });
      }
      try {
        if (rmdPlanKeyForProduct(v.productId)) {
          /* A ResearchMD renewal extends the research plan only; a refund leaves Pro alone. */
          if (v.action === "grant") await fulfilPurchase(env, uid, rmdPlanKeyForProduct(v.productId), 0, "iap-apple-notify", { days: v.expiresAt ? daysFromExpiry(v.expiresAt) : 30 });
        } else if (v.action === "grant") {
          const days = v.expiresAt ? daysFromExpiry(v.expiresAt) : 30;
          await grantPro(env, uid, { days, source: "iap-apple-notify" });
          try { await recordTierPurchase(env, uid, planKeyFromProductId(v.productId), { days }); } catch (e) {}
        } else if (v.action === "revoke") {
          await revokePro(env, uid);
        }
      } catch (e) {
        if (kv) { try { await kv.delete(evtKey); } catch (_e) {} }
        return json({ ok: false, error: "apple-notify-apply-failed" }, 500);
      }
      return json({ ok: true, action: v.action, uid, notificationType: v.notificationType, notificationUUID: v.notificationUUID });
    }
    // ---- Google Play Real-time Developer Notifications (native Android IAP) ----
    if (method === "POST" && seg === "google" && sub === "rtdn") {
      if (!env.PLAY_IAP_ENABLED) return json({ error: "play-not-configured" }, 501);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) { return json({ error: "bad-json" }, 400); }
      const v = await verifyGooglePlayRtdn(env, body, request);
      if (!v.ok) return json({ ok: false, error: v.reason }, v.status || 400);
      const kv = usageKv(env);
      const evtKey = "iap:evt:play:" + String(v.messageId);
      if (kv) {
        let seen = null; try { seen = await kv.get(evtKey, "json"); } catch (e) {}
        if (seen) return json({ ok: true, already: true, messageId: v.messageId, notificationType: v.notificationType });
        try { await kv.put(evtKey, JSON.stringify({ at: Date.now(), action: v.action, notificationType: v.notificationType }), { expirationTtl: 400 * 86400 }); } catch (e) {}
      }
      if (v.action === "ignore") {
        return json({ ok: true, action: "ignore", messageId: v.messageId, notificationType: v.notificationType });
      }
      let uid = null;
      if (kv && v.purchaseToken) {
        try {
          const tokHash = (await sha256Hex(String(v.purchaseToken))).slice(0, 40);
          const rec = await kv.get("iap:google:tok:" + tokHash, "json");
          if (rec && rec.uid) uid = rawUid(String(rec.uid));
        } catch (e) {}
      }
      if (!uid && v.obfuscatedExternalAccountId) uid = rawUid(String(v.obfuscatedExternalAccountId));
      if (!uid) {
        return json({ ok: true, unmapped: true, action: v.action, messageId: v.messageId, notificationType: v.notificationType });
      }
      try {
        if (rmdPlanKeyForProduct(v.subscriptionId)) {
          if (v.action === "grant") await fulfilPurchase(env, uid, rmdPlanKeyForProduct(v.subscriptionId), 0, "iap-google-rtdn", { days: v.expiresAt ? daysFromExpiry(v.expiresAt) : 30 });
        } else if (v.action === "grant") {
          const days = v.expiresAt ? daysFromExpiry(v.expiresAt) : 30;
          await grantPro(env, uid, { days, source: "iap-google-rtdn" });
          try { await recordTierPurchase(env, uid, planKeyFromProductId(v.subscriptionId), { days }); } catch (e) {}
        } else if (v.action === "revoke") {
          await revokePro(env, uid);
        }
      } catch (e) {
        if (kv) { try { await kv.delete(evtKey); } catch (_e) {} }
        return json({ ok: false, error: "play-rtdn-apply-failed" }, 500);
      }
      return json({ ok: true, action: v.action, uid, messageId: v.messageId, notificationType: v.notificationType, state: v.state });
    }

    // ---- institution coupons: owner issues/lists/revokes; any signed-in doctor redeems ----
    if (seg === "coupon") {
      if (method === "POST" && sub === "redeem") {
        const uid = rawUid(await identify(request, env));
        if (!uid) return json({ error: "signin-required" }, 401);
        let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
        let r = await redeemCoupon(env, body.code, uid);
        // Institution seat code typed into the same "Have a code?" box (owner decision 6): no new screen needed.
        const inst = await couponFallbackToSeat(env, r, body.code, uid);
        if (inst) return json(inst.body, inst.status);
        // PrepNucleus code: confirmation email on the first redeem only.
        if (r.ok && r.type === "prep" && !r.already) {
          const pv = r.prepPro || {};
          try { const n = await notifyPrep(env, uid, { how: "coupon", code: r.code, until: pv.grant ? pv.grant.until : pv.until, forever: !!(pv.grant && !pv.grant.until) }); r.emailed = !!(n && n.ok); } catch (e) {}
        }
        // Founding-Doctor SKU: apply the fixed annual AI pool + ~0 daily cap (keyed by email, like the meter).
        if (r.ok && r.founding && !r.already) {
          try {
            const who = await usageIdentify(request, env);
            if (meterEmail(who)) { const kv = usageKv(env); await setUserCostCap(kv, meterEmail(who), foundingDailyCap(env)); await grantFoundingPool(env, kv, usageKeyFor(who)); }
          } catch (e) {}
        }
        return json(r, r.ok ? 200 : (r.reason === "signin-required" ? 401 : r.reason === "students-only" ? 403 : 404));
      }
      // owner-only management
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      if (method === "GET" && (sub === "list" || !sub)) return json({ coupons: await listCoupons(env) });
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      if (method === "POST" && sub === "create") return json({ ok: true, coupon: await createCoupon(env, body) });
      if (method === "POST" && sub === "revoke") return json(await revokeCoupon(env, body.code));
      return json({ error: "bad-coupon-request", sub, method }, 400);
    }

    // ---- AI credits + per-user daily cost cap (owner-managed). Metering key = em:<email>. ----
    // The paid "buy credits" flow (₹50 -> ₹25 allowance) is granted by the payment webhook calling
    // addCredits once the credits product + payment creds exist; owner can also grant/adjust here.
    if (seg === "credits" || seg === "costcap") {
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      let body = {}; if (method === "POST") { try { body = (await request.json()) || {}; } catch (e) {} }
      const email = String(body.email || url.searchParams.get("email") || "").trim().toLowerCase();
      if (!email) return json({ error: "email-required" }, 400);
      const kv = usageKv(env), key = "em:" + email;
      if (seg === "credits") {
        if (method === "POST" && sub === "add") return json(Object.assign({ email }, await addCredits(env, kv, key, body.purchaseInr)));   // simulate a ₹purchaseInr top-up
        if (method === "POST" && (sub === "set" || !sub)) return json(Object.assign({ email }, await adminSetCredits(kv, key, body.inr)));  // set absolute balance (revoke = 0)
        if (method === "GET") return json({ email, credits: await getCredits(kv, key) });
      }
      if (seg === "costcap" && method === "POST") return json({ email, ok: await setUserCostCap(kv, email, body.inr) });   // inr null/"" clears → env/role default
      return json({ error: "bad-request", seg, sub, method }, 400);
    }

    // ---- institution seat licences (owner decision 6; flag INSTITUTION_SEATS_ON; logic in _institution.js) ----
    if (seg === "institution") {
      let who = null; try { who = emailFromToken((request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")) || null; } catch (e) {}
      return await institutionRoute(request, env, sub, { plans: plans(env), who, ownerOK: () => ownerOK(request, env), uid: async () => { const id = await identify(request, env); return typeof id === "string" && id.indexOf("fb:") === 0 ? id.slice(3) : null; } });
    }

    // ---- co-resident shared AI pool (owner-linked): both accounts of the ₹299 pair meter as one. ----
    if (seg === "pool") {
      if (!(await ownerOK(request, env))) return json({ error: "unauthorised" }, 401);
      let body = {}; try { body = (await request.json()) || {}; } catch (e) {}
      const email = String(body.email || "").trim().toLowerCase();
      if (!email) return json({ error: "email-required" }, 400);
      const kv = usageKv(env);
      if (method === "POST" && sub === "link") {
        const owner = String(body.poolEmail || "").trim().toLowerCase();
        if (!owner || owner === email) return json({ error: "poolEmail-required" }, 400);
        try { await kv.put("ai:pool:em:" + email, "em:" + owner); } catch (e) { return json({ error: "kv" }, 502); }
        return json({ ok: true, email, pooledTo: owner });
      }
      if (method === "POST" && sub === "unlink") { try { await kv.delete("ai:pool:em:" + email); } catch (e) {} return json({ ok: true, email }); }
      return json({ error: "bad-request", seg, sub, method }, 400);
    }

    return json({ error: "bad-request", seg, sub, method }, 400);
  } catch (e) {
    { try { console.warn("[api] server error", String((e && e.message) || e).slice(0, 200)); } catch (_e) {} return json({ error: "server_error" }, 500); }
  }
}
