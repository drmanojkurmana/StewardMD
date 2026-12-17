/* functions/_referral.js — Two-sided referral program (StewardMD Pro & PrepNucleus Pro).
 *
 * Env:
 *   REFERRAL2_ON           "1" enables endpoints & two-sided rewards (default OFF)
 *   REFERRAL_MAX_PER_MONTH max rewarded claims per referrer per UTC month (default 10)
 *   REFERRAL_REWARD_DAYS   days awarded to both referrer and referee (default 30)
 *
 * KV keys (usageKv, no raw PII stored):
 *   ref:uid:<uid>            { code, createdAt, deviceHashes[], emailCanonHash? }
 *   ref:code:<CODE>          { uid, createdAt }
 *   ref:ledger:<refereeUid>  { referrerUid, code, claimedAt, days, rewardType, referrerRewardType, claimNonce }
 *   ref:stats:<referrerUid>  { count, daysEarned, updatedAt }
 *   ref:month:<uid>:<YYYY-MM>{ count, updatedAt }
 *   ref:dev:<sha256>         { refereeUid, at }
 *   ref:email:<sha256>       { uid, at }
 *   ref:pending:<uid>        { code, referrerUid, at }
 */
import * as FS from "./_fbfirestore.js";
import { getUserClaims, lookupUserByUid } from "./_fbadmin.js";
import { grantPro } from "./_entitlement.js";
import { grantPrep } from "./_prep_pro.js";
import { listDevices } from "./_devices.js";
import { getLifecycle } from "./_lifecycle.js";
import { normPhone } from "./_trial_ledger.js";
import { usageKv, sha256hex } from "./_usage.js";

export const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 unambiguous chars (no 0/O/1/I/L)
export const CODE_LEN = 8;
export const DEFAULT_REWARD_DAYS = 30;
export const DEFAULT_MAX_PER_MONTH = 10;
const MONTH_TTL = 65 * 86400;
const PENDING_TTL = 90 * 86400;

const _locks = new Map();

function withUidLock(uid, fn) {
  const prev = _locks.get(uid) || Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.finally(() => {
    if (_locks.get(uid) === cleanup) _locks.delete(uid);
  });
  _locks.set(uid, cleanup);
  return next;
}

export function referral2Enabled(env) {
  return String((env && env.REFERRAL2_ON) || "") === "1";
}

export function maxPerMonth(env) {
  const raw = env && env.REFERRAL_MAX_PER_MONTH;
  if (raw != null && String(raw).trim() !== "") {
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  }
  return DEFAULT_MAX_PER_MONTH;
}

export function rewardDays(env) {
  const raw = env && env.REFERRAL_REWARD_DAYS;
  if (raw != null && String(raw).trim() !== "") {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return DEFAULT_REWARD_DAYS;
}

export function normCode(c) {
  return String(c || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function genCode(len) {
  len = len || CODE_LEN;
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[buf[i] % ALPHABET.length];
  return out;
}

export function monthKey(now) {
  return new Date(now || Date.now()).toISOString().slice(0, 7);
}

// Canonicalize email to defeat +tag, Gmail dot-insensitivity, and known provider domain aliases.
export function canonicalEmail(email) {
  const s = String(email || "").trim().toLowerCase();
  const at = s.indexOf("@");
  if (at <= 0 || at === s.length - 1) return "";
  let local = s.slice(0, at);
  let domain = s.slice(at + 1);
  if (!local || !domain || domain.indexOf("@") >= 0) return "";
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "me.com" || domain === "mac.com") domain = "icloud.com";
  const plus = local.indexOf("+");
  if (plus >= 0) local = local.slice(0, plus);
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return local ? (local + "@" + domain) : "";
}

export async function emailCanonHash(email) {
  const c = canonicalEmail(email);
  return c ? sha256hex("ref-email:" + c) : "";
}

export function verificationState(claims) {
  const c = claims || {};
  const phone = c.phoneVerified === true;
  const clinician = c.verified === true || c.traineeVerified === true;
  return { phone, clinician, ready: phone && clinician };
}

function kvOf(env, deps) {
  return (deps && deps.kv) || usageKv(env);
}

async function loadClaims(env, uid, tokenClaims, deps) {
  const getClaims = (deps && deps.getUserClaims) || getUserClaims;
  let sc = {};
  try { sc = (await getClaims(env, uid)) || {}; } catch (e) { sc = {}; }
  return Object.assign({}, tokenClaims || {}, sc);
}

async function lookupEmail(env, uid, deps) {
  const look = (deps && deps.lookupUser) || lookupUserByUid;
  try {
    const u = await look(env, uid);
    return (u && typeof u.email === "string" && u.email) || "";
  } catch (e) { return ""; }
}

async function deviceHashesFor(request, kv, uid, extraIds) {
  const raw = [];
  if (request && request.headers) {
    const hw = request.headers.get("X-SMD-HW");
    const dev = request.headers.get("X-SMD-Device");
    if (hw) raw.push(hw);
    if (dev) raw.push(dev);
  }
  for (const x of (extraIds || [])) if (x) raw.push(x);
  if (kv && uid) {
    try {
      const list = await listDevices(kv, uid);
      for (const d of list) if (d && d.id) raw.push(d.id);
    } catch (e) {}
  }
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const s = String(item || "").trim().slice(0, 200);
    if (s.length < 4) continue;
    const h = await sha256hex("ref-dev:" + s);
    if (!seen.has(h)) { seen.add(h); out.push(h); }
  }
  return out;
}

function mergeHashes(existing, incoming, max) {
  const out = Array.isArray(existing) ? existing.slice() : [];
  let changed = false;
  for (const h of (incoming || [])) {
    if (h && out.indexOf(h) < 0) { out.push(h); changed = true; }
  }
  return { list: out.slice(-(max || 12)), changed };
}

export async function ensureInviteCode(env, uid, opts, deps) {
  const kv = kvOf(env, deps);
  if (!kv || !uid) return null;
  opts = opts || {};
  const now = opts.now || Date.now();
  const uidKey = "ref:uid:" + uid;
  const devHashes = await deviceHashesFor(opts.request, kv, uid, opts.deviceIds);
  const email = (opts.claims && opts.claims.email) || (await lookupEmail(env, uid, deps));
  const emHash = await emailCanonHash(email);

  let cur = null;
  try { cur = await kv.get(uidKey, "json"); } catch (e) { cur = null; }
  if (cur && cur.code) {
    const merged = mergeHashes(cur.deviceHashes, devHashes, 12);
    const needEmail = !cur.emailCanonHash && emHash;
    if (merged.changed || needEmail) {
      const next = Object.assign({}, cur, {
        deviceHashes: merged.list,
        emailCanonHash: cur.emailCanonHash || emHash || undefined,
      });
      try { await kv.put(uidKey, JSON.stringify(next)); } catch (e) {}
      return { code: cur.code, createdAt: cur.createdAt || now, record: next };
    }
    return { code: cur.code, createdAt: cur.createdAt || now, record: cur };
  }

  for (let i = 0; i < 8; i++) {
    const code = genCode(CODE_LEN);
    const codeKey = "ref:code:" + code;
    const hit = await kv.get(codeKey, "json");
    if (hit && hit.uid && hit.uid !== uid) continue;
    await kv.put(codeKey, JSON.stringify({ uid, createdAt: now }));
    const rec = { code, createdAt: now, deviceHashes: devHashes };
    if (emHash) rec.emailCanonHash = emHash;
    // Re-check uidKey right before write to reduce race window.
    const raced = await kv.get(uidKey, "json");
    if (raced && raced.code) return { code: raced.code, createdAt: raced.createdAt || now, record: raced };
    await kv.put(uidKey, JSON.stringify(rec));
    const after = await kv.get(uidKey, "json");
    if (after && after.code) return { code: after.code, createdAt: after.createdAt || now, record: after };
    return { code, createdAt: now, record: rec };
  }
  throw new Error("referral_code_collision");
}

export async function getReferralStatus(env, uid, opts, deps) {
  const kv = kvOf(env, deps);
  if (!kv || !uid) return { ok: false, error: "kv-unavailable", status: 500 };
  opts = opts || {};
  const now = opts.now || Date.now();
  const info = await ensureInviteCode(env, uid, opts, deps);
  const stats = (await kv.get("ref:stats:" + uid, "json")) || {};
  const mon = (await kv.get("ref:month:" + uid + ":" + monthKey(now), "json")) || {};
  const ledger = await kv.get("ref:ledger:" + uid, "json");
  const pending = ledger ? null : (await kv.get("ref:pending:" + uid, "json"));
  const claims = await loadClaims(env, uid, opts.claims, deps);

  return {
    ok: true,
    code: info.code,
    count: +stats.count || 0,
    daysEarned: +stats.daysEarned || 0,
    monthCount: +mon.count || 0,
    maxPerMonth: maxPerMonth(env),
    rewardDays: rewardDays(env),
    claimed: ledger ? { code: ledger.code, claimedAt: ledger.claimedAt, days: ledger.days, rewardType: ledger.rewardType } : null,
    pendingCode: (pending && pending.code) || null,
    verified: verificationState(claims),
  };
}

export async function savePendingReferral(env, uid, rawCode, opts, deps) {
  const kv = kvOf(env, deps);
  if (!kv || !uid) return { ok: false, error: "kv-unavailable", status: 500 };
  const code = normCode(rawCode);
  if (!code) return { ok: false, error: "code-required", status: 400 };
  const codeRec = await kv.get("ref:code:" + code, "json");
  if (!codeRec || !codeRec.uid) return { ok: false, error: "unknown-code", status: 404 };
  if (codeRec.uid === uid) return { ok: false, error: "self-referral", status: 400 };
  const ledger = await kv.get("ref:ledger:" + uid, "json");
  if (ledger) {
    if (ledger.referrerUid === codeRec.uid) return { ok: true, already: true, code: ledger.code };
    return { ok: false, error: "already-claimed", status: 409 };
  }
  const now = (opts && opts.now) || Date.now();
  await kv.put("ref:pending:" + uid, JSON.stringify({ code, referrerUid: codeRec.uid, at: now }), { expirationTtl: PENDING_TTL });
  return { ok: true, code, pending: true };
}

async function isPrepOnlyUser(env, uid, claims, deps) {
  if (deps && typeof deps.isPrepUser === "function") return !!(await deps.isPrepUser(env, uid, claims));
  if (claims && claims.pro === true) return false;
  try {
    const get = (deps && deps.fsGet) || FS.fsGet;
    const d = await get(env, "entitlements/" + uid);
    const f = d && d.fields;
    if (f && (+f.prepProExp > 0 || +f.prepGrantExp > 0 || +f.prepFirstPaidAt > 0)) return true;
  } catch (e) {}
  return false;
}

async function grantReward(env, targetUid, targetClaims, product, days, deps) {
  const preferPrep = product === "prep" || (await isPrepOnlyUser(env, targetUid, targetClaims, deps));
  if (preferPrep) {
    const gp = (deps && deps.grantPrep) || grantPrep;
    const r = await gp(env, targetUid, { days, source: "referral", note: "Referral reward" }, deps);
    if (!r || r.ok === false) throw new Error((r && r.error) || "grant_prep_failed");
    return { kind: "prep", prepPro: r.prepPro || null, proExp: null };
  }
  const gp = (deps && deps.grantPro) || grantPro;
  const r = await gp(env, targetUid, { days, source: "referral" });
  if (!r || r.ok === false) throw new Error("grant_pro_failed");
  return { kind: "pro", proExp: r.proExp || null, prepPro: null };
}

export async function claimReferral(env, uid, body, opts, deps) {
  const kv = kvOf(env, deps);
  if (!kv || !uid) return { ok: false, error: "kv-unavailable", status: 500 };
  opts = opts || {};
  body = body || {};

  return withUidLock(uid, async () => {
    const code = normCode(body.code);
    if (!code) return { ok: false, error: "code-required", status: 400 };

    const codeRec = await kv.get("ref:code:" + code, "json");
    if (!codeRec || !codeRec.uid) return { ok: false, error: "unknown-code", status: 404 };
    const refUid = codeRec.uid;
    if (refUid === uid) return { ok: false, error: "self-referral", status: 400 };

    const ledgerKey = "ref:ledger:" + uid;
    const existing = await kv.get(ledgerKey, "json");
    if (existing) {
      if (existing.referrerUid === refUid) {
        return {
          ok: true, already: true, code: existing.code, days: existing.days,
          rewardType: existing.rewardType, referrerRewardType: existing.referrerRewardType || existing.rewardType,
          referrerRewarded: true, refereeRewarded: true,
        };
      }
      return { ok: false, error: "already-claimed", status: 409 };
    }

    const claims = await loadClaims(env, uid, opts.claims, deps);
    const v = verificationState(claims);
    if (!v.ready) {
      return {
        ok: false, error: "verification-required",
        needsPhone: !v.phone, needsClinician: !v.clinician,
        status: 403,
      };
    }

    // Same verified phone check across lifecycle records (defeats duplicate accounts on same phone).
    const getLc = (deps && deps.getLifecycle) || getLifecycle;
    try {
      const [lcMe, lcRef] = await Promise.all([getLc(env, uid), getLc(env, refUid)]);
      const pMe = lcMe && lcMe.phone ? normPhone(lcMe.phone) : "";
      const pRef = lcRef && lcRef.phone ? normPhone(lcRef.phone) : "";
      if (pMe && pRef && pMe === pRef) return { ok: false, error: "self-referral", status: 400 };
    } catch (e) {}

    // Same-device check: current request headers + registered devices on both accounts + device ledger.
    const refUserRec = (await kv.get("ref:uid:" + refUid, "json")) || {};
    const refereeDevs = await deviceHashesFor(opts.request, kv, uid, opts.deviceIds);
    const refListDevs = await deviceHashesFor(null, kv, refUid, null);
    const referrerDevs = new Set([...(refUserRec.deviceHashes || []), ...refListDevs]);
    for (const h of refereeDevs) {
      if (referrerDevs.has(h)) return { ok: false, error: "same-device", status: 403 };
      const devUse = await kv.get("ref:dev:" + h, "json");
      if (devUse && devUse.refereeUid && devUse.refereeUid !== uid) {
        return { ok: false, error: "same-device", status: 403 };
      }
    }

    // Same-email-domain-alias check: +tags, Gmail dots, and provider domain aliases.
    const refereeEmail = (opts.claims && opts.claims.email) || claims.email || (await lookupEmail(env, uid, deps));
    const refCanonHash = await emailCanonHash(refereeEmail);
    const referrerCanonHash = refUserRec.emailCanonHash || (await emailCanonHash(await lookupEmail(env, refUid, deps)));
    if (refCanonHash && referrerCanonHash && refCanonHash === referrerCanonHash) {
      return { ok: false, error: "same-email-alias", status: 403 };
    }
    if (refCanonHash) {
      const emUse = await kv.get("ref:email:" + refCanonHash, "json");
      if (emUse && emUse.uid && emUse.uid !== uid) {
        return { ok: false, error: "same-email-alias", status: 403 };
      }
    }

    // Monthly cap check per referrer.
    const now = opts.now || Date.now();
    const mk = monthKey(now);
    const mKey = "ref:month:" + refUid + ":" + mk;
    const mRec = (await kv.get(mKey, "json")) || { count: 0 };
    const cap = maxPerMonth(env);
    if ((+mRec.count || 0) >= cap) {
      return { ok: false, error: "referrer-cap-reached", cap, status: 429 };
    }

    // Reserve ledger entry with CAS nonce before granting.
    const days = rewardDays(env);
    const nonce = genCode(12);
    const pendingLedger = { referrerUid: refUid, code, claimedAt: now, days, rewardType: "pending", claimNonce: nonce };
    await kv.put(ledgerKey, JSON.stringify(pendingLedger));
    const chk = await kv.get(ledgerKey, "json");
    if (!chk || chk.claimNonce !== nonce) {
      if (chk && chk.referrerUid === refUid) {
        return {
          ok: true, already: true, code: chk.code, days: chk.days,
          rewardType: chk.rewardType, referrerRewardType: chk.referrerRewardType || chk.rewardType,
          referrerRewarded: true, refereeRewarded: true,
        };
      }
      return { ok: false, error: "already-claimed", status: 409 };
    }

    const product = String(body.product || "").trim().toLowerCase();
    let refClaims = {};
    try { refClaims = await loadClaims(env, refUid, null, deps); } catch (e) { refClaims = {}; }

    let refereeRes, referrerRes;
    try {
      refereeRes = await grantReward(env, uid, claims, product, days, deps);
      referrerRes = await grantReward(env, refUid, refClaims, product, days, deps);
    } catch (e) {
      try {
        const cur = await kv.get(ledgerKey, "json");
        if (cur && cur.claimNonce === nonce) await kv.delete(ledgerKey);
      } catch (x) {}
      throw e;
    }

    const finalLedger = {
      referrerUid: refUid, code, claimedAt: now, days,
      rewardType: refereeRes.kind, referrerRewardType: referrerRes.kind, claimNonce: nonce,
    };
    await kv.put(ledgerKey, JSON.stringify(finalLedger));
    await kv.put(mKey, JSON.stringify({ count: (+mRec.count || 0) + 1, updatedAt: now }), { expirationTtl: MONTH_TTL });
    const sKey = "ref:stats:" + refUid;
    const sRec = (await kv.get(sKey, "json")) || {};
    await kv.put(sKey, JSON.stringify({
      count: (+sRec.count || 0) + 1,
      daysEarned: (+sRec.daysEarned || 0) + days,
      updatedAt: now,
    }));
    for (const h of refereeDevs) {
      try { await kv.put("ref:dev:" + h, JSON.stringify({ refereeUid: uid, at: now })); } catch (e) {}
    }
    if (refCanonHash) {
      try { await kv.put("ref:email:" + refCanonHash, JSON.stringify({ uid, at: now })); } catch (e) {}
    }
    try { await kv.delete("ref:pending:" + uid); } catch (e) {}

    return {
      ok: true,
      already: false,
      code,
      days,
      rewardType: refereeRes.kind,
      referrerRewardType: referrerRes.kind,
      referrerRewarded: true,
      refereeRewarded: true,
      proExp: refereeRes.proExp,
      prepPro: refereeRes.prepPro,
    };
  });
}
