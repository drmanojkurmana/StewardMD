/* functions/_prep_pro.js - PrepNucleus Pro (prep_pro) entitlement, quote, referral, win-back offer.
 *
 * Owner decision 2026-10-06 (vault/decisions/Decisions.md "PrepNucleus pricing, free tier and social").
 * State lives on the existing per-person entitlement doc entitlements/{uid} (server-only Firestore):
 *   prepProExp, prepProSource             the entitlement (ms epoch; extended, never reset)
 *   prepPaidRefs[], prepFirstPaidAt       payment refs already fulfilled (retry idempotency) + first paid time
 *   prepReferrer, prepReferralCredited    referee side of a referral (referrer uid; credited once)
 *   prepCheckoutAt                        last PrepNucleus order created while unpaid (win-back "abandon")
 *   prepOfferShownAt, prepOfferEnded      win-back offer: first shown time; ended by dismiss/use
 *   prepGrantExp, prepGrantForever,       free access given by the owner (admin) or by a PrepNucleus coupon. Kept
 *   prepGrantSource, prepGrantAt,         APART from the paid prepProExp so removing a grant can never take away
 *   prepGrantBy, prepGrantNote            time someone paid for. Source: "admin" or "coupon:<CODE>".
 * Every read-modify-write is guarded on the doc's updateTime (or exists:false) and retried, so two
 * webhook deliveries of one payment cannot both extend or both pay the referral.
 * All IO is deps-injectable (fsGet / fsCommit / getUserClaims), same style as _entitlements.js. */
import * as FS from "./_fbfirestore.js";
import { getUserClaims, lookupUserByUid } from "./_fbadmin.js";
import { emailPrepConfirmation } from "./_email.js";
import { cfgPrice, cfgFlag } from "./_billingcfg.js";
import { normalizeSmdId, resolveOr404 } from "./_entitlements.js";
import { usageKv } from "./_usage.js";

const DAY = 86400000, HOUR = 3600000, MIN = 60000;
const COLL = "entitlements/";

// The ONE config object. Every value is overridable live (KV billing:cfg via /api/billing/admin/config)
// or by env var of the same name; the right-hand side is the default. Plans: a year and a month.
// Store ids are PLACEHOLDERS until the owner creates the products (App Store Connect / Play Console).
export function prepCfg(env) {
  const P = (k, d) => cfgPrice(env, k, d);
  const S = (k, d) => { const v = cfgFlag(env, k); return v == null || v === "" ? d : String(v); };
  return {
    // Owner 2026-11-02: regular Rs 4,999 / year (the struck anchor, charged from year 2) and a monthly
    // plan Rs 179 (regular Rs 499). Rs 1,499 stays the launch first-year price.
    listPaise: P("PREP_LIST_PRICE", 499900),          // Rs 4,999 / year: the real price, charged from year 2
    // Rs 1,499 first year IS the launch price, until PREP_LAUNCH_ENDS (server clock). After it the
    // first year costs PREP_INTRO_AFTER_LAUNCH (default = list, i.e. no intro).
    launchPaise: P("PREP_LAUNCH_PRICE", 149900),
    launchEndsAt: Date.parse(S("PREP_LAUNCH_ENDS", "2027-03-31T23:59:00+05:30")) || 0,
    introAfterLaunchPaise: P("PREP_INTRO_AFTER_LAUNCH", 499900),
    monthPaise: P("PREP_MONTH_PRICE", 17900),
    monthRegularPaise: P("PREP_MONTH_REGULAR", 49900),
    monthDays: P("PREP_DAYS_MONTH", 30),
    days: P("PREP_DAYS_YEAR", 365),
    studentDiscountPct: Math.min(90, P("PREP_STUDENT_DISCOUNT_PCT", 20)),   // off the LIST price
    referralDays: P("PREP_REFERRAL_DAYS", 30),
    store: {
      productId: S("PREP_IAP_PRODUCT", "in.stewardmd.prep.annual"),         // iOS auto-renewable sub (intro offer set in ASC)
      // Empty until the owner creates the monthly store product: the app then hides monthly on iOS.
      monthProductId: S("PREP_IAP_MONTH_PRODUCT", ""),
      iosWinbackOfferId: S("PREP_IOS_WINBACK_OFFER", "prep_winback_999"),  // iOS promotional offer / offer code id
      playBasePlanId: S("PREP_PLAY_BASE_PLAN", "prep-annual"),
      playIntroOfferId: S("PREP_PLAY_INTRO_OFFER", "prep-launch-1499"),
      androidPackage: S("PREP_ANDROID_PACKAGE", (env && env.GOOGLE_PLAY_PACKAGE) || "in.stewardmd.app"),
      playWinbackOfferId: S("PREP_PLAY_WINBACK_OFFER", "prep-winback-999"),
    },
    winback: {
      paise: P("PREP_WINBACK_PRICE", 99900),
      afterMs: P("PREP_WINBACK_DELAY_MIN", 60) * MIN,     // a later visit, not the same one
      validMs: P("PREP_WINBACK_HOURS", 48) * HOUR,       // from first shown
    },
  };
}

/* Cancel anytime. Razorpay (and PhonePe) purchases are ONE-TIME orders in this codebase (no Razorpay
 * subscriptions exist): nothing renews, so nothing to cancel; renewal is a new purchase at list price.
 * Store subscriptions auto-renew and are cancelled in the store, so we return its manage link. */
export function prepProView(rec, now, env) {
  now = now || Date.now();
  const paidUntil = +(rec && rec.prepProExp) || 0;
  const paidSource = (rec && rec.prepProSource) || null, plat = rec && rec.prepProPlatform;
  const g = grantView(rec, now);
  const st = prepCfg(env).store;
  const manageUrl = paidSource !== "iap" ? null : plat === "ios" ? "https://apps.apple.com/account/subscriptions"
    : "https://play.google.com/store/account/subscriptions?sku=" + encodeURIComponent(st.productId) + "&package=" + encodeURIComponent(st.androidPackage);
  // A live grant that outlasts the paid time is what the user holds now; paid time still renews/cancels as before.
  const grantWins = g.active && (g.forever || g.until > paidUntil);
  const active = paidUntil > now || g.active;
  const v = {
    active,
    until: grantWins ? (g.forever ? null : g.until) : (paidUntil || null),
    source: grantWins ? g.source : paidSource,
    autoRenews: paidSource === "iap", manageUrl,
  };
  if (g.active) v.grant = { until: g.forever ? null : g.until, source: g.source };
  return v;
}

// Pure: the free grant on a record (admin or coupon).
export function grantView(rec, now) {
  now = now || Date.now();
  const r = rec || {};
  const forever = r.prepGrantForever === true;
  const until = +r.prepGrantExp || 0;
  const active = forever || until > now;
  return { active, forever, until: forever ? null : (until || null), source: r.prepGrantSource || null };
}

/* Give free PrepNucleus Pro (owner action or a coupon). opts: { days | forever, source, by, note, now }.
 * Days add to an existing live grant (never shorten it); forever replaces it. Paid time is untouched. */
export async function grantPrep(env, uid, opts, deps) {
  opts = opts || {};
  if (!uid) return { ok: false, error: "uid-required" };
  const now = opts.now || Date.now();
  const forever = opts.forever === true;
  const days = forever ? 0 : Math.floor(+opts.days || 0);
  if (!forever && !(days > 0)) return { ok: false, error: "bad_days" };
  const source = String(opts.source || "admin").slice(0, 60);
  return rmw(env, uid, deps, (d, rec) => {
    const cur = grantView(rec, now);
    const patch = { prepGrantSource: source, prepGrantAt: now, prepGrantBy: opts.by ? String(opts.by).slice(0, 120) : null, prepGrantNote: String(opts.note || "").slice(0, 200) };
    if (forever || cur.forever) { patch.prepGrantForever = true; patch.prepGrantExp = 0; }
    else { patch.prepGrantForever = false; patch.prepGrantExp = Math.max(cur.active ? cur.until : 0, now) + days * DAY; }
    const next = Object.assign({}, rec, patch);
    return { writes: [guarded(env, uid, d, patch)], result: { ok: true, uid, grant: grantView(next, now), prepPro: prepProView(next, now, env) } };
  });
}

/* Remove a free grant. onlySource: remove only when the grant still came from that source (a coupon revoke
 * must not remove an owner grant given later). Paid time is never touched. */
export async function revokePrepGrant(env, uid, opts, deps) {
  opts = opts || {};
  if (!uid) return { ok: false, error: "uid-required" };
  const now = opts.now || Date.now();
  return rmw(env, uid, deps, (d, rec) => {
    const cur = grantView(rec, now);
    if (!cur.active) return { result: { ok: true, uid, removed: false, prepPro: prepProView(rec, now, env) } };
    if (opts.onlySource && cur.source !== opts.onlySource) return { result: { ok: true, uid, removed: false, reason: "other-source", prepPro: prepProView(rec, now, env) } };
    const patch = { prepGrantExp: 0, prepGrantForever: false, prepGrantRevokedAt: now, prepGrantRevokedBy: opts.by ? String(opts.by).slice(0, 120) : null };
    const next = Object.assign({}, rec, patch);
    return { writes: [guarded(env, uid, d, patch)], result: { ok: true, uid, removed: true, prepPro: prepProView(next, now, env) } };
  });
}

// Pure win-back state. eligible = may be shown now; active = shown and inside its window.
export function offerState(rec, cfg, now) {
  now = now || Date.now();
  const w = cfg.winback, r = rec || {};
  if (r.prepOfferEnded || r.prepFirstPaidAt) return { status: "none" };
  const shown = +r.prepOfferShownAt || 0;
  if (shown) return now < shown + w.validMs ? { status: "active", expiresAt: shown + w.validMs } : { status: "none" };
  const at = +r.prepCheckoutAt || 0;
  if (at && now - at >= w.afterMs) return { status: "eligible" };
  return { status: "none" };
}

/* Pure quote. THE RULE (owner 2026-10-06): one best single price, never stacked.
 *  First year (no prior paid PrepNucleus purchase), candidates:
 *    launch   = PREP_LAUNCH_PRICE        while the server clock is before PREP_LAUNCH_ENDS
 *    intro    = PREP_INTRO_AFTER_LAUNCH  after it (default = list price, so no intro)
 *    student  = list x (1 - pct)   only for a verified student/intern; the % is off the LIST, not the intro
 *    winback  = PREP_WINBACK_PRICE only while the account's win-back offer is active
 *  -> charge the minimum. Renewal (any later purchase): list, or student if verified ("renewal" / "student").
 *  The referral month is time credited to the REFERRER, not a price, so it never enters this.
 *  offPct / saveRupees are computed from the config prices, never typed. */
export function prepQuote(cfg, opts, now) {
  now = now || Date.now(); opts = opts || {};
  const list = cfg.listPaise;
  const first = !(opts.rec && opts.rec.prepFirstPaidAt);
  const launchLive = cfg.launchEndsAt > now;
  const c = [!first ? { reason: "renewal", paise: list } : launchLive ? { reason: "launch", paise: cfg.launchPaise } : { reason: "intro", paise: cfg.introAfterLaunchPaise }];
  if (opts.studentVerified) c.push({ reason: "student", paise: Math.round(list * (100 - cfg.studentDiscountPct) / 100) });
  if (first && opts.offerExpiresAt) c.push({ reason: "winback", paise: cfg.winback.paise });
  const best = c.reduce((a, b) => (b.paise < a.paise ? b : a));
  const st = cfg.store;
  const out = {
    plan: "year", productId: st.productId, listPaise: list, firstYear: first,
    firstYearPaise: best.paise, renewalPaise: list, priceReason: best.reason,
    offPct: Math.round((list - best.paise) * 100 / list), saveRupees: Math.round((list - best.paise) / 100),
    studentVerified: !!opts.studentVerified, referralCreditDays: cfg.referralDays,
    // storeFirstYearPaise: what store IAP charges (its intro offer only; no per-user student / win-back price there).
    // studentPaise: the verified-student price, so the client says "verify" only when it would actually be lower.
    storeFirstYearPaise: c[0].paise, studentPaise: Math.round(list * (100 - cfg.studentDiscountPct) / 100),
    store: {
      iosOfferId: best.reason === "winback" ? st.iosWinbackOfferId : null,   // intro is automatic on iOS
      playBasePlanId: st.playBasePlanId,
      playOfferId: best.reason === "winback" ? st.playWinbackOfferId : best.reason === "launch" ? st.playIntroOfferId : null,
    },
  };
  if (opts.offerExpiresAt) out.offerExpiresAt = opts.offerExpiresAt;
  if (launchLive) out.launchEndsAt = cfg.launchEndsAt;
  return out;
}

// ---- IO helpers ----
function io(deps) {
  deps = deps || {};
  return { get: deps.fsGet || FS.fsGet, commit: deps.fsCommit || FS.fsCommit, claims: deps.getUserClaims || getUserClaims };
}
// Guarded patch: unchanged since read (updateTime) or still absent.
function guarded(env, uid, doc, fields) {
  const w = FS.wUpdate(env, COLL + uid, Object.assign({ uid, updatedAt: Date.now() }, fields), doc ? { updateTime: doc.updateTime } : {});
  if (!doc) w.currentDocument = { exists: false };
  return w;
}
// Read -> decide -> guarded commit, retried on a lost race. decide(doc, fields) returns
// { writes, result } or { result } (nothing to write).
async function rmw(env, uid, deps, decide) {
  const x = io(deps);
  for (let i = 0; i < 4; i++) {
    const d = await x.get(env, COLL + uid);
    const r = await decide(d, (d && d.fields) || {}, x);
    if (!r.writes || !r.writes.length) return r.result;
    try { await x.commit(env, r.writes); return r.result; }
    catch (e) { if (!e || e.code !== "precondition") throw e; }
  }
  throw Object.assign(new Error("prep_contention"), { code: "contention" });
}

export async function getPrepRecord(env, uid, deps) {
  const d = await io(deps).get(env, COLL + uid);
  return (d && d.fields) || {};
}
export async function studentVerified(env, uid, deps) {
  try { const c = (await io(deps).claims(env, uid)) || {}; return c.traineeVerified === true; } catch (e) { return false; }
}

// Quote for a signed-in caller (also what the order route charges). Does NOT mark the offer shown.
export async function quoteFor(env, uid, deps, now) {
  now = now || Date.now();
  const cfg = prepCfg(env);
  const rec = uid ? await getPrepRecord(env, uid, deps) : {};
  const sv = uid ? await studentVerified(env, uid, deps) : false;
  const o = offerState(rec, cfg, now);
  return prepQuote(cfg, { studentVerified: sv, rec, offerExpiresAt: o.status === "active" ? o.expiresAt : null }, now);
}

// GET prep-offer: first GET that finds the account eligible starts the window.
export async function getOffer(env, uid, deps, now) {
  now = now || Date.now();
  const cfg = prepCfg(env);
  return rmw(env, uid, deps, (d, rec) => {
    const s = offerState(rec, cfg, now);
    if (s.status === "none") return { result: { offer: null } };
    const expiresAt = s.status === "active" ? s.expiresAt : now + cfg.winback.validMs;
    // basePaise = the first-year price the user walked away from (launch / intro), so saveRupees is honest.
    const base = cfg.launchEndsAt > now ? cfg.launchPaise : cfg.introAfterLaunchPaise, fin = cfg.winback.paise;
    const result = { offer: { kind: "winback", finalPaise: fin, basePaise: base, listPaise: cfg.listPaise, saveRupees: Math.round((base - fin) / 100), expiresAt,
      productId: cfg.store.productId, iosOfferId: cfg.store.iosWinbackOfferId, playOfferId: cfg.store.playWinbackOfferId } };
    return s.status === "active" ? { result } : { result, writes: [guarded(env, uid, d, { prepOfferShownAt: now })] };
  });
}
export async function dismissOffer(env, uid, deps) {
  return rmw(env, uid, deps, (d, rec) => (rec.prepOfferEnded ? { result: { ok: true } } : { result: { ok: true }, writes: [guarded(env, uid, d, { prepOfferEnded: true })] }));
}
// Order created for a first purchase: remember it as a pending checkout (abandon = still unpaid later).
export async function markCheckout(env, uid, deps, now) {
  now = now || Date.now();
  return rmw(env, uid, deps, (d, rec) => (rec.prepFirstPaidAt || rec.prepCheckoutAt || rec.prepOfferShownAt || rec.prepOfferEnded
    ? { result: null } : { result: null, writes: [guarded(env, uid, d, { prepCheckoutAt: now })] }));
}

// POST prep-referral {code}: code = the referrer's StewardMD ID (or personal referral code when REFERRAL2_ON=1).
export async function recordReferral(env, uid, code, deps) {
  const x = io(deps);
  const id = normalizeSmdId(code);
  if (!id) return { ok: false, error: "code-required", status: 400 };
  const dir = await x.get(env, "doctorDirectory/" + id);
  let refUid = dir && dir.fields && dir.fields.uid;
  let storedCode = id;
  if (!refUid && String((env && env.REFERRAL2_ON) || "") === "1") {
    const kv = (deps && deps.kv) || usageKv(env);
    const norm = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (kv && norm) {
      try {
        const hit = await kv.get("ref:code:" + norm, "json");
        if (hit && hit.uid) { refUid = hit.uid; storedCode = norm; }
      } catch (e) {}
    }
  }
  if (!refUid) return { ok: false, error: "unknown-code", status: 404 };
  if (refUid === uid) return { ok: false, error: "self-referral", status: 400 };
  return rmw(env, uid, deps, (d, rec) => {
    if (rec.prepFirstPaidAt) return { result: { ok: false, error: "already-paid", status: 409 } };
    if (rec.prepReferrer) return { result: rec.prepReferrer === refUid ? { ok: true, already: true } : { ok: false, error: "already-referred", status: 409 } };
    return { result: { ok: true }, writes: [guarded(env, uid, d, { prepReferrer: refUid, prepReferrerCode: storedCode })] };
  });
}

// Fulfil one verified PrepNucleus payment. planKey "prep:year[:<priceReason>]" (one year of prep_pro)
// or "prep:month" (one month).
// ref = the payment's stable id (Razorpay order id / store transaction hash): a replay is a no-op.
// The referee's FIRST paid purchase credits the referrer (and the referee too when REFERRAL2_ON=1) in the SAME atomic commit.
export async function fulfilPrep(env, uid, planKey, opts, deps) {
  opts = opts || {};
  const now = opts.now || Date.now();
  const cfg = prepCfg(env);
  const parts = String(planKey || "").toLowerCase().split(":");
  if (parts[0] !== "prep" || (parts[1] !== "year" && parts[1] !== "month")) return { ok: false, reason: "unknown-prep-plan" };
  const days = +opts.days > 0 ? +opts.days : (parts[1] === "month" ? cfg.monthDays : cfg.days);
  const ref = String(opts.ref || "").slice(0, 120);
  if (!ref) return { ok: false, reason: "ref-required" };
  const twoSided = String((env && env.REFERRAL2_ON) || "") === "1";
  return rmw(env, uid, deps, async (d, rec, x) => {
    const refs = Array.isArray(rec.prepPaidRefs) ? rec.prepPaidRefs : [];
    if (refs.indexOf(ref) >= 0) return { result: Object.assign({ ok: true, already: true }, { prepPro: prepProView(rec, now, env) }) };
    const canCredit = !rec.prepFirstPaidAt && rec.prepReferrer && !rec.prepReferralCredited && rec.prepReferrer !== uid;
    const bonusDays = (canCredit && twoSided) ? cfg.referralDays : 0;
    const exp = Math.max(+rec.prepProExp || 0, now) + (days + bonusDays) * DAY;
    const patch = { prepProExp: exp, prepProSource: opts.source || "razorpay", prepProPlatform: opts.platform || null, prepPaidRefs: refs.concat(ref).slice(-20), prepFirstPaidAt: rec.prepFirstPaidAt || now };
    patch.prepOfferEnded = true;   // one offer ever; a paying account never sees it again
    const writes = [];
    let credited = null;
    if (canCredit) {
      patch.prepReferralCredited = true;
      const rd = await x.get(env, COLL + rec.prepReferrer);
      const rr = (rd && rd.fields) || {};
      const rexp = Math.max(+rr.prepProExp || 0, now) + cfg.referralDays * DAY;
      // Keep the referrer's paid source label if they hold paid time; otherwise it is referral time.
      writes.push(guarded(env, rec.prepReferrer, rd, { prepProExp: rexp, prepProSource: (+rr.prepProExp || 0) > now ? (rr.prepProSource || "referral") : "referral" }));
      credited = twoSided
        ? { referrer: rec.prepReferrer, days: cfg.referralDays, until: rexp, refereeDays: cfg.referralDays, refereeUntil: exp }
        : { referrer: rec.prepReferrer, days: cfg.referralDays, until: rexp };
    }
    writes.unshift(guarded(env, uid, d, patch));
    return { writes, result: { ok: true, prepPro: prepProView(Object.assign({}, rec, patch), now, env), referralCredit: credited } };
  });
}

// Store product id -> prep plan key (null when not the PrepNucleus subscription).
export function prepPlanKeyForProduct(env, productId) {
  const st = prepCfg(env).store, p = String(productId || "");
  if (!p) return null;
  if (p === st.productId) return "prep:year";
  if (st.monthProductId && p === st.monthProductId) return "prep:month";
  return null;
}

// The public add-on prices the Pro paywall shows (same for everyone; the per-user quote stays truth
// for the yearly checkout). Year = this year's first-year price, struck against the list price.
export function prepAddonPlan(env, now) {
  const c = prepCfg(env); now = now || Date.now();
  return {
    label: "PrepNucleus",
    amount: c.monthPaise, regular: c.monthRegularPaise,
    annual: c.launchEndsAt > now ? c.launchPaise : c.introAfterLaunchPaise, annualRegular: c.listPaise,
    launchUntil: c.launchEndsAt > now ? c.launchEndsAt : null,
    productId: c.store.productId, monthProductId: c.store.monthProductId || null,
  };
}

// Owner endpoint body (POST /api/entitlements/admin/prep-grant|prep-revoke|prep-status): PrepNucleus access without
// payment (owner, 2026-12-04), for any account found by uid, StewardMD ID, email or registration number.
export async function adminPrep(env, seg, body, deps) {
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  if (seg === "prep-status") return { ok: true, uid: r.uid, prepPro: prepProView(await getPrepRecord(env, r.uid, deps), Date.now(), env) };
  if (seg === "prep-revoke") return revokePrepGrant(env, r.uid, { by: body && body.updatedBy }, deps);
  const g = await grantPrep(env, r.uid, { forever: body && body.forever === true, days: body && body.days, source: "admin", by: body && body.updatedBy, note: body && body.note }, deps);
  // The confirmation email goes out unless the owner unticks "Email them" (notify:false).
  if (g && g.ok && !(body && body.notify === false)) {
    const n = await notifyPrep(env, r.uid, { how: "admin", until: g.grant && g.grant.until, forever: !!(g.grant && g.grant.forever) }, deps);
    g.emailed = !!(n && n.ok);
  }
  return g;
}

/* Send the PrepNucleus Pro confirmation (functions/_email.js emailPrepConfirmation) to the account's email.
 * info: { how: "paid" | "admin" | "coupon", until, forever, plan, amountPaise, method, platform, ref, code }.
 * Never throws: a failed email must never fail the purchase or the grant. */
export async function notifyPrep(env, uid, info, deps) {
  try {
    const look = (deps && deps.lookupUser) || lookupUserByUid;
    const u = await look(env, uid);
    if (!u || !u.email) return { ok: false, reason: "no-email" };
    const send = (deps && deps.sendPrepEmail) || emailPrepConfirmation;
    return (await send(env, Object.assign({ email: u.email, name: u.name || "" }, info))) || { ok: false };
  } catch (e) { return { ok: false }; }
}
