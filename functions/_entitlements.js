/* functions/_entitlements.js — StewardMD ID Phase 2: per-person entitlement record.
 * Server-only (entitlements/{uid}). Source of truth for role + per-module tier override; the
 * experimental-access gates prefer the person-tier over the device-activation tier when
 * ENTITLEMENTS_ON. Pure derivation + deps-injectable IO so the whole thing is testable offline. */
import * as FS from "./_fbfirestore.js";
import { lookupUidByEmail, getUserClaims, lookupUserByUid, listUsersPage, mergeUserClaims } from "./_fbadmin.js";
import { invalidateBudgetCache, PREMIUM_MODELS, effectiveAllowance } from "./_aibudget.js";
import { usageKv } from "./_usage.js";
// Call-time-only cycle: _features.js imports getEntitlement from here; safe because these
// bindings are only dereferenced inside function bodies below, never at module-eval time.
import { featureKeys, featureAllowed, FEATURE_REGISTRY } from "./_features.js";
import { cfgFlag } from "./_billingcfg.js";
import { rmdPurchasePatch } from "./_research_plans.js";

// Pricing/billing roles. intern & resident & student = trainees (educational V2 Beta content on);
// physician / physician_pro = attending (clinical V1); co_resident = the ₹299 two-account plan whose
// pair shares ONE AI pool (see aiPoolUid / the ai:pool KV mapping the AI meter resolves).
export const ROLES = ["pro", "physician", "physician_pro", "resident", "co_resident", "intern", "student"];
const COLL = "entitlements";

// Signed-in device limit (anti-sharing lock). Owner 2026-09-26 (vault/Role-Tiers.md section 3 / D1, D6):
// every plan, Free included, gets TWO devices (one phone + one iPad; the per-class slot is not enforced
// yet, only the count), except Co-Resident, which is two logins on one subscription with ONE device each.
// Pass the entitlements RECORD (preferred: keyed on the purchased tier) or, for older callers, a role
// string. Env override DEVICE_LIMIT_<TIER or ROLE>. See _devices.js.
export function deviceLimit(env, recordOrRole, now) {
  const key = limitKey(recordOrRole, now);
  const ov = Number(cfgFlag(env, "DEVICE_LIMIT_" + String(key || "").toUpperCase()));
  if (Number.isFinite(ov) && ov >= 1) return Math.floor(ov);
  return (key === "coresident" || key === "co_resident") ? 1 : 2;
}
// Personal-clinic limit. Owner plan: clinics belong to the practice plans only, so Clinician
// (physician) 4, Clinician Pro (physicianpro) 6, Ultimate 10, everyone else 0 (Resident Pro included:
// PG residents may not run a private practice). Plus any active "extra clinic" add-on slots (Rs 139 each).
// Env override CLINIC_LIMIT_<TIER or ROLE>.
export function clinicLimit(env, recordOrRole, now) {
  const key = limitKey(recordOrRole, now);
  const extra = (recordOrRole && typeof recordOrRole === "object") ? clinicAddonSlots(recordOrRole, now) : 0;
  const ov = Number(cfgFlag(env, "CLINIC_LIMIT_" + String(key || "").toUpperCase()));
  if (Number.isFinite(ov) && ov >= 0) return Math.floor(ov) + extra;
  const base = key === "ultimate" ? 10 : (key === "physicianpro" || key === "physician_pro") ? 6 : key === "physician" ? 4 : 0;
  return base + extra;
}
// A record is keyed on its effective purchased tier, falling back to its role while the account has
// no paid tier (admin comps set a role only); a bare string is a role (back-compat).
function limitKey(recordOrRole, now) {
  if (recordOrRole && typeof recordOrRole === "object") {
    const t = effectiveTierFor(recordOrRole, now);
    return t !== "free" ? t : normalizeRole(recordOrRole.role);
  }
  return normalizeRole(recordOrRole);
}
export function clinicAddonSlots(record, now) {
  const exp = record && record.clinicAddonExp;
  if (exp == null || +exp <= (now || Date.now())) return 0;
  return Math.max(0, Math.floor(+record.clinicAddonSlots || 0));
}

// ---- Purchase tier (separate from role) ----
// role  = WHO they are, from verification (student/intern/resident/physician…). Never bought.
// tier  = WHAT they paid for, from the plan key the payment carried. Never self-declared.
// Keeping them apart is the whole point: one Trainee price, three trainee roles, and a PG-logbook
// gate that needs the role while Scribe needs the tier. `tierExp` null = forever (owner comp).
// "ultimate" (owner 2026-09-26): everything, for friends and testers. NEVER SOLD: tierFromPlanKey refuses
// it, so only the owner-gated adminSetPlan can write it.
export const TIERS = ["free", "trainee", "coresident", "pro", "physician", "physicianpro", "ultimate"];
const TIER_RANK = { free: 0, trainee: 1, coresident: 2, pro: 3, physician: 4, physicianpro: 5, ultimate: 6 };
const DAY_MS = 86400000;

export function normalizeTier(t) {
  const v = String(t == null ? "" : t).trim().toLowerCase().replace(/[^a-z]/g, "");
  return TIERS.indexOf(v) >= 0 ? v : null;
}
// Paywall plan key -> tier. "student:*" is the Trainee product (the role comes from verification).
// Add-ons and token packs buy no tier at all, which is why they return null rather than "free".
export function tierFromPlanKey(planKey) {
  const s = String(planKey || "").trim().toLowerCase();
  const head = s.indexOf(":") < 0 ? s : s.slice(0, s.indexOf(":"));
  if (!head || head === "tokens" || head === "addon" || head === "ultimate") return null;
  if (head === "student" || head === "trainee") return "trainee";
  return normalizeTier(head);
}
export function effectiveTierFor(record, now) {
  now = now || Date.now();
  const t = normalizeTier(record && record.tier);
  if (!t || t === "free") return "free";
  const exp = record && record.tierExp;
  if (exp != null && +exp <= now) return "free";
  return t;
}
export function oncoAddonActive(record, now) {
  const e = record && record.oncoAddonExp;
  return e != null && +e > (now || Date.now());
}

// Pure: what a fulfilled purchase changes in the entitlement record. Returns null when the purchase
// carries no tier/add-on (token packs).
// Money rule: a purchase may UPGRADE and may EXTEND, but must never downgrade an active higher tier
// nor shorten an existing expiry — someone on Physician Pro who buys a ₹199 Trainee month (or whose
// webhook replays out of order) must not lose what they already hold.
export function purchasePatch(record, planKey, opts, now) {
  now = now || Date.now();
  opts = opts || {};
  const days = opts.days != null ? +opts.days : (+opts.months || 1) * 30;
  const ms = Math.max(1, Math.round(days)) * DAY_MS;
  const rmd = rmdPurchasePatch(record, planKey, opts, now);
  if (rmd) return rmd;   // a ResearchMD plan: never a tier
  if (String(planKey || "").trim().toLowerCase() === "addon:onco") {
    return { oncoAddonExp: Math.max(+(record && record.oncoAddonExp) || 0, now) + ms };
  }
  // Extra clinic (Rs 139/clinic/month): each purchase adds one slot while the add-on is live and
  // extends the shared expiry. Before 2026-09-26 this bought nothing but a month of Pro (audit finding 1).
  if (String(planKey || "").trim().toLowerCase() === "addon:clinic") {
    const slots = clinicAddonSlots(record, now) + 1;
    return { clinicAddonSlots: slots, clinicAddonExp: Math.max(+(record && record.clinicAddonExp) || 0, now) + ms };
  }
  const bought = tierFromPlanKey(planKey);
  if (!bought) return null;
  const current = effectiveTierFor(record, now);
  const tier = TIER_RANK[bought] >= TIER_RANK[current] ? bought : current;
  if (current !== "free" && record && record.tierExp == null) return { tier, tierExp: null };   // forever stays forever
  return { tier, tierExp: Math.max(+(record && record.tierExp) || 0, now) + ms };
}

// IO wrapper over purchasePatch. Called from every fulfilment path (Razorpay/PhonePe webhook, IAP
// verify); deps-injectable so the money path is testable without Firestore.
export async function recordTierPurchase(env, uid, planKey, opts, deps) {
  deps = deps || {};
  const get = deps.getEntitlement || getEntitlement;
  const write = deps.writeEntitlement || writeEntitlement;
  const rec = (await get(env, uid, deps)) || null;
  const now = (opts && opts.now) || Date.now();
  const patch = purchasePatch(rec, planKey, opts, now);
  if (!patch) return null;
  // Purchase times for the onboarding v2 cohort (functions/_onboard_jobs.js): did the account pay within 14 days?
  patch.lastPurchaseAt = now;
  if (!(rec && rec.firstPurchaseAt)) patch.firstPurchaseAt = now;
  await write(env, uid, patch, deps);
  const kv = deps.kv || (typeof usageKv === "function" ? usageKv(env) : null);
  if (kv && typeof kv.delete === "function") {
    try { await kv.delete("ai:caprole:" + uid); } catch (e) {}
  }
  return patch;
}

export function normalizeRole(r) {
  const v = String(r || "").trim().toLowerCase();
  return ROLES.indexOf(v) >= 0 ? v : null;
}
// trainees (resident/co_resident/intern/student) -> clinical+educational V2 Beta; attendings -> V1; unset -> V1.
export function roleToTier(role) {
  const r = normalizeRole(role);
  return (r === "resident" || r === "co_resident" || r === "intern" || r === "student") ? "v2beta" : "v1";
}
// override_<feature> wins iff exactly v1|v2beta; else role-derived; else v1.
export function effectiveTier(feature, record) {
  const ov = record && record["override_" + feature];
  if (ov === "v1" || ov === "v2beta") return ov;
  return roleToTier(record && record.role);
}
export function entitlementsOn(env) { return String((env && env.ENTITLEMENTS_ON) || "") === "1"; }

export async function getEntitlement(env, uid, deps) {
  const fsGet = (deps && deps.fsGet) || FS.fsGet;
  const d = await fsGet(env, COLL + "/" + uid);
  return (d && d.fields) ? d.fields : null;
}
// Create-or-merge: bare wUpdate patches only the named fields (updateMask), creating the doc if absent.
export async function writeEntitlement(env, uid, patch, deps) {
  const fsCommit = (deps && deps.fsCommit) || FS.fsCommit;
  const wUpdate = (deps && deps.wUpdate) || FS.wUpdate;
  const fields = Object.assign({ uid: uid, updatedAt: Date.now() }, patch);
  await fsCommit(env, [wUpdate(env, COLL + "/" + uid, fields)]);
  return fields;
}

// Server-side StewardMD ID normalization (mirrors the client SMD_STEWARD_ID.normalizeId).
export function normalizeSmdId(s) {
  s = String(s || "").trim().toUpperCase().replace(/\s+/g, "");
  if (s && s.indexOf("SMD-") !== 0 && /^[A-Z0-9]{6}$/.test(s)) s = "SMD-" + s;
  return s;
}
// Matches functions/api/verify-doctor.js regKey().
export function regKey(reg) { return "icu:reg:" + String(reg || "").replace(/[^A-Za-z0-9]/g, "_").toUpperCase(); }

// Resolve an admin-supplied identity to a uid. Owner-gated callers only.
export async function resolveUid(env, identity, deps) {
  deps = deps || {};
  identity = identity || {};
  if (identity.uid) return identity.uid;
  if (identity.smdId) {
    const fsGet = deps.fsGet || FS.fsGet;
    const d = await fsGet(env, "doctorDirectory/" + normalizeSmdId(identity.smdId));
    return (d && d.fields && d.fields.uid) || null;
  }
  if (identity.email) {
    const lookup = deps.lookupUidByEmail || lookupUidByEmail;
    const u = await lookup(env, String(identity.email).trim().toLowerCase());
    return (u && u.uid) || null;
  }
  if (identity.regNo) {
    const kv = deps.kv || (env && (env.CASES_KV || env.GHIS_KV));
    if (!kv) return null;
    const uid = await kv.get(regKey(identity.regNo));
    return uid || null;
  }
  return null;
}

// ---- Owner-gated admin actions (lookup/set-role/set-tier/clear-override) ----
// All deps-injectable for offline testing; router supplies the real (env-backed) implementations.
const FEATURES = ["thorex", "kardiox"];

function pickIdentity(b) {
  if (b.uid) return { uid: b.uid };
  if (b.smdId) return { smdId: b.smdId };
  if (b.email) return { email: b.email };
  if (b.regNo) return { regNo: b.regNo };
  return null;
}
export async function resolveOr404(env, body, deps) {
  const id = pickIdentity(body || {});
  if (!id) return { error: "missing_identity" };
  const resolve = (deps && deps.resolveUid) || resolveUid;
  const uid = await resolve(env, id, deps);
  return uid ? { uid } : { error: "not_found" };
}
function pickOverrides(rec) {
  const o = {};
  FEATURES.forEach((f) => { const v = rec["override_" + f]; if (v === "v1" || v === "v2beta") o[f] = v; });
  return o;
}

export async function adminLookup(env, body, deps) {
  deps = deps || {};
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const get = deps.getEntitlement || getEntitlement;
  const claimsOf = deps.getUserClaims || getUserClaims;
  const userOf = deps.lookupUserByUid || lookupUserByUid;
  const fsGet = deps.fsGet || FS.fsGet;
  const rec = (await get(env, r.uid, deps)) || {};
  const claims = (await claimsOf(env, r.uid)) || {};
  const user = (await userOf(env, r.uid)) || {};
  let smdId = rec.smdId || null;
  if (!smdId) { const p = await fsGet(env, "users/" + r.uid + "/profile/self"); smdId = (p && p.fields && p.fields.smdId) || null; }
  const effectiveTiers = {}; FEATURES.forEach((f) => { effectiveTiers[f] = effectiveTier(f, rec); });
  // AI budget + live usage (best-effort; never throw the lookup on metering failures)
  const kv = deps.kv || usageKv(env);
  const now = new Date(); const month = now.toISOString().slice(0, 7);
  let used = 0;
  try { if (kv) used = (((await kv.get("maik:m:fb:" + r.uid + ":" + month, "json")) || {}).tokens) || 0; } catch (e) {}
  let cap = 0;
  try { cap = effectiveAllowance(env, claims.pro === true, rec.role, claims.phoneVerified === true, rec, month); } catch (e) {}
  const reg = deps.FEATURE_REGISTRY || FEATURE_REGISTRY;
  const featAllow = deps.featureAllowed || featureAllowed;
  const features = reg.map((e) => ({
    key: e.key, label: e.label,
    allowed: featAllow(env, rec, e.key, rec.role),
    explicit: (rec.featureFlags && Object.prototype.hasOwnProperty.call(rec.featureFlags, e.key)) ? rec.featureFlags[e.key] : null
  }));
  return { ok: true, uid: r.uid, smdId, email: user.email || null, name: user.displayName || rec.name || null,
    role: rec.role || null, tier: effectiveTierFor(rec), tierExp: rec.tierExp != null ? rec.tierExp : null, effectiveTiers, overrides: pickOverrides(rec),
    pro: claims.pro === true, proExp: claims.proExp || null, verified: claims.verified === true, traineeVerified: claims.traineeVerified === true, regNo: claims.regNo || null,
    aiCapTokens: rec.aiCapTokens != null ? rec.aiCapTokens : null,
    aiGrant: rec.aiGrantMonth ? { month: rec.aiGrantMonth, tokens: rec.aiGrantTokens } : null,
    premiumModels: rec.premiumModels || {},
    featureFlags: rec.featureFlags || {}, features,
    usage: { used, cap, remaining: Math.max(0, cap - used), resetMonth: month } };
}

export async function adminSetRole(env, body, deps) {
  deps = deps || {};
  const role = normalizeRole(body && body.role);
  if (!role) return { ok: false, error: "bad_role" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { role, updatedBy: (body && body.updatedBy) || null }, deps);
  return { ok: true, uid: r.uid, role };
}
export async function adminSetTier(env, body, deps) {
  deps = deps || {};
  const feature = String((body && body.feature) || "");
  if (FEATURES.indexOf(feature) < 0) return { ok: false, error: "bad_feature" };
  const tier = (body && body.tier);
  if (tier !== "v1" && tier !== "v2beta") return { ok: false, error: "bad_tier" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { ["override_" + feature]: tier, updatedBy: (body && body.updatedBy) || null }, deps);
  return { ok: true, uid: r.uid, feature, tier };
}
export async function adminClearOverride(env, body, deps) {
  deps = deps || {};
  const feature = String((body && body.feature) || "");
  if (FEATURES.indexOf(feature) < 0) return { ok: false, error: "bad_feature" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { ["override_" + feature]: null, updatedBy: (body && body.updatedBy) || null }, deps);
  return { ok: true, uid: r.uid, feature, cleared: true };
}

// ---- Owner-gated plan admin (audit finding 8, 2026-09-26) ----
// Sets the PURCHASE tier directly: comps, testers, institution seats, and "ultimate", which no payment
// path can write. { tier, days } | { tier, expiresAt } | { tier, forever:true }; tier "free" clears it.
// Unlike a purchase this CAN downgrade: it is the owner correcting a record, not money arriving.
export async function adminSetPlan(env, body, deps) {
  deps = deps || {};
  const tier = normalizeTier(body && body.tier);
  if (!tier) return { ok: false, error: "bad_tier" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const now = (body && body.now) || Date.now();
  let tierExp = null;
  if (tier === "free") tierExp = null;
  else if (body && body.forever === true) tierExp = null;
  else if (body && body.expiresAt != null) { tierExp = +body.expiresAt; if (!(tierExp > now)) return { ok: false, error: "bad_expiry" }; }
  else { const d = nonNegInt(body && body.days); if (!d) return { ok: false, error: "bad_days" }; tierExp = now + d * DAY_MS; }
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { tier, tierExp, updatedBy: (body && body.updatedBy) || null }, deps);
  // A paid tier must also carry the `pro` claim, which is what every existing Pro gate reads. Never
  // SHORTEN an existing claim here (it may be a longer paid subscription); "free" leaves it alone
  // (revoking Pro is the separate, explicit /billing/revoke).
  if (tier !== "free") {
    const claimsOf = deps.getUserClaims || getUserClaims;
    const merge = deps.mergeUserClaims || mergeUserClaims;
    let cur = {}; try { cur = (await claimsOf(env, r.uid)) || {}; } catch (e) { cur = {}; }
    const curForever = cur.pro === true && !cur.proExp;
    const proExp = (curForever || tierExp == null) ? null : Math.max(tierExp, cur.pro === true ? (+cur.proExp || 0) : 0);
    await merge(env, r.uid, { pro: true, proExp, source: cur.pro === true && cur.source ? cur.source : "plan:" + tier });
  }
  await afterWrite(env, r.uid, deps);
  return { ok: true, uid: r.uid, tier, tierExp };
}

/* Owner decision 2026-09-26 (D3): every account holding the `pro` claim moves to "ultimate".
 * REVIEW FIRST: dryRun (the default) only LISTS candidates with how they got Pro; nothing is written
 * until the owner calls again with { dryRun:false, uids:[...] } naming exactly who to convert. Paying
 * store/web subscribers (source "subscription"/"iap"/"razorpay"/"phonepe") are listed under `paying`
 * and are only converted if named explicitly. The `pro` claim is left untouched, so undoing a
 * conversion is adminSetPlan({ tier:"free" }). tierExp mirrors the claim's proExp (null = forever). */
const PAYING_SOURCES = ["subscription", "iap", "apple", "google", "razorpay", "phonepe"];
export async function adminUltimateMigration(env, body, deps) {
  deps = deps || {};
  body = body || {};
  const dryRun = body.dryRun !== false;
  if (dryRun) {
    const list = deps.listUsersPage || listUsersPage;
    const candidates = [], paying = [];
    let token = body.pageToken || null, pages = 0;
    do {
      const pg = await list(env, token, 500);
      (pg.users || []).forEach((u) => {
        const c = u.claims || {};
        if (c.pro !== true) return;
        const row = { uid: u.uid, email: u.email || null, source: c.source || null, proExp: c.proExp || null };
        (PAYING_SOURCES.indexOf(String(c.source || "").toLowerCase()) >= 0 ? paying : candidates).push(row);
      });
      token = pg.nextPageToken || null; pages++;
    } while (token && pages < 20);
    // Mark who is ALREADY Ultimate, so a re-list after converting shows what is left to do. One
    // entitlement read per Pro holder (a small set), 8 at a time; an unreadable record is left unmarked.
    const get = deps.getEntitlement || getEntitlement;
    const all = candidates.concat(paying);
    for (let i = 0; i < all.length; i += 8) {
      await Promise.all(all.slice(i, i + 8).map(async (row) => {
        try { row.tier = effectiveTierFor(await get(env, row.uid, deps)); } catch (e) { row.tier = null; }
      }));
    }
    return { ok: true, dryRun: true, candidates, paying, more: !!token, pageToken: token };
  }
  const uids = Array.isArray(body.uids) ? body.uids.map(String).filter(Boolean) : [];
  if (!uids.length) return { ok: false, error: "no_uids" };
  const claimsOf = deps.getUserClaims || getUserClaims;
  const write = deps.writeEntitlement || writeEntitlement;
  const done = [], skipped = [];
  for (const uid of uids) {
    const c = (await claimsOf(env, uid)) || {};
    if (c.pro !== true) { skipped.push({ uid, reason: "not_pro" }); continue; }
    const tierExp = c.proExp ? +c.proExp : null;
    await write(env, uid, { tier: "ultimate", tierExp, migratedFrom: "pro-claim", updatedBy: body.updatedBy || null }, deps);
    await afterWrite(env, uid, deps);
    done.push({ uid, tierExp });
  }
  return { ok: true, dryRun: false, converted: done, skipped };
}

// ---- Owner-gated AI-budget admin actions (Phase 3) ----
// Strict: a real non-negative integer, or a plain digit string. Rejects "", booleans, arrays,
// floats, hex ("0x5"), and negatives — so an admin can't accidentally zero/garble a budget.
function nonNegInt(v) {
  if (typeof v === "number") return Number.isInteger(v) && v >= 0 ? v : null;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return parseInt(v.trim(), 10);
  return null;
}
async function afterWrite(env, uid, deps) {
  const inv = (deps && deps.invalidateBudgetCache) || invalidateBudgetCache;
  try { await inv(env, uid, deps); } catch (e) {}
}

export async function adminSetBudget(env, body, deps) {
  deps = deps || {};
  const tokens = nonNegInt(body && body.tokens);
  if (tokens == null) return { ok: false, error: "bad_amount" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { aiCapTokens: tokens, updatedBy: (body && body.updatedBy) || null }, deps);
  await afterWrite(env, r.uid, deps);
  return { ok: true, uid: r.uid, aiCapTokens: tokens };
}
// Sets (overwrites) the current-month grant to `tokens` for `month` — not additive; calling it
// again replaces the prior grant. The grant is ignored in any month other than `aiGrantMonth`.
export async function adminAddGrant(env, body, deps) {
  deps = deps || {};
  const tokens = nonNegInt(body && body.tokens);
  if (tokens == null) return { ok: false, error: "bad_amount" };
  const month = String((body && body.month) || "");
  if (!/^\d{4}-\d{2}$/.test(month)) return { ok: false, error: "bad_month" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { aiGrantMonth: month, aiGrantTokens: tokens, updatedBy: (body && body.updatedBy) || null }, deps);
  await afterWrite(env, r.uid, deps);
  return { ok: true, uid: r.uid, aiGrantMonth: month, aiGrantTokens: tokens };
}
export async function adminSetModel(env, body, deps) {
  deps = deps || {};
  const model = String((body && body.model) || "");
  if (PREMIUM_MODELS.indexOf(model) < 0) return { ok: false, error: "bad_model" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const get = deps.getEntitlement || getEntitlement;
  const rec = (await get(env, r.uid, deps)) || {};
  const pm = Object.assign({}, rec.premiumModels);
  if (body && body.allowed) pm[model] = true; else delete pm[model];
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { premiumModels: pm, updatedBy: (body && body.updatedBy) || null }, deps);
  await afterWrite(env, r.uid, deps);
  return { ok: true, uid: r.uid, model, allowed: !!(body && body.allowed) };
}

// ---- Owner-gated feature-flag admin actions (Phase 4) ----
export async function adminSetFlag(env, body, deps) {
  deps = deps || {};
  const feature = String((body && body.feature) || "");
  if (((deps.featureKeys || featureKeys)()).indexOf(feature) < 0) return { ok: false, error: "bad_feature" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const get = deps.getEntitlement || getEntitlement;
  const rec = (await get(env, r.uid, deps)) || {};
  const ff = Object.assign({}, rec.featureFlags);
  ff[feature] = !!(body && body.enabled);
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { featureFlags: ff, updatedBy: (body && body.updatedBy) || null }, deps);
  return { ok: true, uid: r.uid, feature, enabled: !!(body && body.enabled) };
}
export async function adminClearFlag(env, body, deps) {
  deps = deps || {};
  const feature = String((body && body.feature) || "");
  if (((deps.featureKeys || featureKeys)()).indexOf(feature) < 0) return { ok: false, error: "bad_feature" };
  const r = await resolveOr404(env, body, deps); if (r.error) return { ok: false, error: r.error };
  const get = deps.getEntitlement || getEntitlement;
  const rec = (await get(env, r.uid, deps)) || {};
  const ff = Object.assign({}, rec.featureFlags); delete ff[feature];
  const write = deps.writeEntitlement || writeEntitlement;
  await write(env, r.uid, { featureFlags: ff, updatedBy: (body && body.updatedBy) || null }, deps);
  return { ok: true, uid: r.uid, feature, cleared: true };
}
