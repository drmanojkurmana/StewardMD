/* StewardMD — user lifecycle tracking for onboarding emails (welcome → verify → Pro).
 *
 * Stored in KV (MAIK_KV, falling back to GHIS_KV/UPDATES_KV), keyed by Firebase uid. Holds ONLY
 * the fields the email sweeps need — email, display name, and a few timestamps. NEVER any PHI.
 *
 *   lifecycle:u:<uid> -> { email, name, firstSeen, verifiedAt?, upsellAt?, unsubscribedAt?,
 *                          promoIdx?, promoAt?, phone?, phoneVerifiedAt? }
 *
 * - firstSeen is idempotent (never reset) so the day-3 sweep measures from the true first sign-in.
 * - upsellAt is the send-once guard shared by the on-verify and day-3 Pro-email paths.
 * - unsubscribedAt (2026-09-19) is the marketing opt-out from /api/unsubscribe. It silences the Pro
 *   upsell and the promotional series ONLY; account notices (codes, the removal warning) still go.
 * - promoIdx / promoAt drive the promotional series: the next edition to send and when the last went.
 * The sweep-relevant markers are mirrored into the KV entry's metadata so the nightly sweep can
 * filter from list() alone, without a get() per user.
 */

import { emailProUpsell } from "./_email.js";
import { uidHash } from "./_prep-arena.js";
import { socialDeleteStmts } from "./_prep-social.js";
import { emailPromo, PROMO_EDITIONS } from "./_promo.js";
import { promoActive, promoUntil } from "./_entitlement.js";
import { getUserClaims } from "./_fbadmin.js";
import { fsGet, fsCommit, wDelete } from "./_fbfirestore.js";
import { serviceAccountToken } from "./_fbadmin.js";   // phone index: does the owning account still exist?
import { phoneHash } from "./_phone_otp.js";           // phone index: hashed key, never the raw number

function lcKv(env) { return env.MAIK_KV || env.GHIS_KV || env.UPDATES_KV || null; }
const PREFIX = "lifecycle:u:";
const KEY = (uid) => PREFIX + uid;

function promoUntilStr(env) {
  try { return new Date(promoUntil(env)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; }
}

export async function getLifecycle(env, uid) {
  const kv = lcKv(env); if (!kv || !uid) return null;
  try { return (await kv.get(KEY(uid), "json")) || null; } catch (e) { return null; }
}

async function putLifecycle(env, uid, rec) {
  const kv = lcKv(env); if (!kv || !uid) return;
  // Mirror the sweep-relevant fields into metadata so list() can filter without reading each value.
  const metadata = { firstSeen: rec.firstSeen || 0, upsellAt: rec.upsellAt || 0, verifiedAt: rec.verifiedAt || 0,
                     purgeWarnedAt: rec.purgeWarnedAt || 0, purgedAt: rec.purgedAt || 0,
                     unsubscribedAt: rec.unsubscribedAt || 0, promoIdx: rec.promoIdx || 0, promoAt: rec.promoAt || 0 };
  try { await kv.put(KEY(uid), JSON.stringify(rec), { metadata }); } catch (e) {}
}

// Marketing opt-out (from /api/unsubscribe). `on` false re-subscribes. Never touches anything else.
export async function markUnsubscribed(env, uid, on) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  if (on === false) delete rec.unsubscribedAt; else rec.unsubscribedAt = Date.now();
  await putLifecycle(env, uid, rec);
  return rec;
}
export function isUnsubscribed(rec) { return !!(rec && rec.unsubscribedAt); }

// Phone verified over WhatsApp/SMS OTP (functions/api/auth phone-otp). Stores the number the code
// was delivered to, so support can see which number is on the account. Not PHI: it is the doctor's.
// A number this account verified BEFORE (a doctor changing their mobile) is released from the
// phone index, so it does not stay locked to an account that no longer uses it.
export async function markPhoneVerified(env, uid, phone) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  const prev = rec.phone ? String(rec.phone) : "";
  rec.phone = String(phone || ""); rec.phoneVerifiedAt = Date.now();
  await putLifecycle(env, uid, rec);
  if (prev && prev !== rec.phone) { try { await releasePhone(env, uid, prev); } catch (e) {} }
  return rec;
}

/* ── One mobile number, one account (audit finding 14, 2026-09-26) ─────────────────────────────
 *   phoneidx:<sha256("smd-phone-v1:+<E.164 digits>")> -> { uid, at }
 * The key is a hash (functions/_phone_otp.js phoneHash); the raw number is never in a key. Same KV
 * as the lifecycle record. The owner "holds" the number only while the account is LIVE:
 *   - lifecycle purgedAt set (the unverified sweep removed it)       -> released
 *   - the owner has since verified a DIFFERENT number                 -> released (stale entry)
 *   - the Firebase user is gone (self-deleted, hard-deleted)         -> released
 * A Firebase lookup that errors counts as live: refusing a re-bind for a minute is recoverable,
 * handing one number to two accounts is the bug this exists to close.
 * KV has no transactions: bindPhone() re-checks at verify time, writes, then reads back. */
const PHONE_IDX = "phoneidx:";
export async function phoneIndexKey(phone) { return PHONE_IDX + (await phoneHash(phone)); }

// true | false | null (null = could not tell). Distinguishes "no such user" from a failed lookup,
// which getUserRecord/lookupUserByUid in _fbadmin.js both collapse to null.
export async function firebaseUserExists(env, uid) {
  try {
    const project = env.FIREBASE_PROJECT_ID || "stewardmd-498ec";
    const saToken = await serviceAccountToken(env);
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
      method: "POST", headers: { "Authorization": `Bearer ${saToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ localId: [String(uid || "").trim()] }),
    });
    if (!res.ok) return null;
    const d = await res.json();
    return !!((d.users || [])[0]);
  } catch (e) { return null; }
}

// deps: { kv?, userExists?(env, uid) -> true|false|null }
async function phoneOwnerLive(env, ownerUid, phone, deps) {
  const rec = await getLifecycle(env, ownerUid);
  if (rec && rec.purgedAt) return false;
  if (rec && rec.phone && String(rec.phone) !== String(phone)) return false;
  const exists = await ((deps && deps.userExists) || firebaseUserExists)(env, ownerUid);
  return exists !== false;
}

// -> { ok:true } | { ok:false, error:"phone-in-use" }. No KV bound -> ok (nothing to enforce against).
export async function checkPhoneAvailable(env, uid, phone, deps) {
  const kv = (deps && deps.kv) || lcKv(env);
  if (!kv || !uid || !phone) return { ok: true };
  const cur = await kv.get(await phoneIndexKey(phone), "json");   // a KV error throws: the caller fails closed
  if (!cur || !cur.uid || cur.uid === uid) return { ok: true };
  if (await phoneOwnerLive(env, cur.uid, phone, deps)) return { ok: false, error: "phone-in-use" };
  return { ok: true, released: cur.uid };
}

// Re-check, write, read back. -> { ok:true } | { ok:false, error:"phone-in-use" }
export async function bindPhone(env, uid, phone, deps) {
  const kv = (deps && deps.kv) || lcKv(env);
  if (!kv || !uid || !phone) return { ok: true, indexed: false };
  const c = await checkPhoneAvailable(env, uid, phone, deps);
  if (!c.ok) return c;
  const key = await phoneIndexKey(phone);
  await kv.put(key, JSON.stringify({ uid, at: Date.now() }));
  const back = await kv.get(key, "json");
  if (back && back.uid && back.uid !== uid) return { ok: false, error: "phone-in-use" };
  return { ok: true, indexed: true };
}

// Drop the index entry for `phone` only if it still points at `uid`.
export async function releasePhone(env, uid, phone, deps) {
  const kv = (deps && deps.kv) || lcKv(env);
  if (!kv || !uid || !phone) return false;
  const key = await phoneIndexKey(phone);
  const cur = await kv.get(key, "json");
  if (!cur || cur.uid !== uid) return false;
  await kv.delete(key);
  return true;
}

// Record first sign-in (idempotent — never resets firstSeen). Fills email/name if newly known.
export async function markFirstSeen(env, uid, { email, name } = {}) {
  if (!lcKv(env) || !uid) return null;
  const cur = await getLifecycle(env, uid);
  if (cur && cur.firstSeen) {
    let dirty = false;
    if (email && !cur.email) { cur.email = email; dirty = true; }
    if (name && !cur.name) { cur.name = name; dirty = true; }
    if (dirty) await putLifecycle(env, uid, cur);
    return cur;
  }
  const rec = { email: email || (cur && cur.email) || "", name: name || (cur && cur.name) || "", firstSeen: Date.now() };
  await putLifecycle(env, uid, rec);
  return rec;
}

// Stamp the verification timestamp (keeps firstSeen/upsellAt).
export async function markVerified(env, uid) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  rec.verifiedAt = Date.now();
  await putLifecycle(env, uid, rec);
  return rec;
}

// Stamp the Pro-upsell send (send-once guard). Returns the updated record.
export async function markUpsold(env, uid) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  rec.upsellAt = Date.now();
  await putLifecycle(env, uid, rec);
  return rec;
}

// Send the Pro-upsell email at most once per user (guarded by upsellAt). Skips anyone who already
// holds a REAL Pro claim (granted/purchased — NOT the launch promo). Promo-aware copy. Best-effort;
// only stamps upsellAt when the send actually succeeds, so a transient failure retries next sweep.
export async function sendProUpsellOnce(env, uid, { email, name } = {}) {
  if (!lcKv(env) || !uid) return { sent: false, reason: "no-kv" };
  const rec = (await getLifecycle(env, uid)) || {};
  if (email && !rec.email) rec.email = email;
  if (name && !rec.name) rec.name = name;
  if (rec.upsellAt) { await putLifecycle(env, uid, rec); return { sent: false, reason: "already" }; }
  // An opt-out is honoured before anything else: not stamped as sent, so a re-subscribe gets it later.
  if (isUnsubscribed(rec)) { await putLifecycle(env, uid, rec); return { sent: false, reason: "unsubscribed" }; }
  // Don't upsell someone who already bought / was granted Pro (the real claim, not the promo).
  try { const c = await getUserClaims(env, uid); if (c && c.pro === true) { rec.upsellAt = Date.now(); await putLifecycle(env, uid, rec); return { sent: false, reason: "already-pro" }; } } catch (e) {}
  const to = email || rec.email || "";
  if (!to) { await putLifecycle(env, uid, rec); return { sent: false, reason: "no-email" }; }
  let ok = false;
  try {
    const r = await emailProUpsell(env, { email: to, name: name || rec.name || "", uid, promoActive: promoActive(env), promoUntilStr: promoUntilStr(env) });
    ok = !!(r && r.ok);
  } catch (e) {}
  if (ok) rec.upsellAt = Date.now();
  await putLifecycle(env, uid, rec);
  return { sent: ok };
}

/* ── Promotional series (2026-09-19) ─────────────────────────────────────────────────────────────
 * Six editions (functions/_promo.js), one every PROMO_EVERY_DAYS (default 4), starting
 * PROMO_START_DAYS (default 5) after first sign-in so it never collides with the day-3 upsell.
 * OFF unless PROMO_SERIES_ON=1 (owner decision: marketing cadence is theirs to switch on). Skips
 * anyone unsubscribed, anyone holding a real Pro claim (series marked complete), and never sends the
 * same edition twice. */
export function promoSeriesEnabled(env) { const v = env && env.PROMO_SERIES_ON; return String(v) === "1" || String(v) === "true"; }
export function promoEveryDays(env) { const n = +(env && env.PROMO_EVERY_DAYS); return Number.isFinite(n) && n > 0 ? n : 4; }
export function promoStartDays(env) { const n = +(env && env.PROMO_START_DAYS); return Number.isFinite(n) && n > 0 ? n : 5; }

// PURE: should this record get an edition now? -> { send:boolean, reason, edition? }
export function decidePromo(env, rec, claims, now) {
  now = now || Date.now();
  const r = rec || {}, c = claims || {};
  const idx = r.promoIdx || 0;
  if (isUnsubscribed(r)) return { send: false, reason: "unsubscribed" };
  if (r.purgedAt) return { send: false, reason: "purged" };
  if (idx >= PROMO_EDITIONS.length) return { send: false, reason: "done" };
  if (c.pro === true && (!c.proExp || +c.proExp > now)) return { send: false, reason: "paying" };
  if (!r.email) return { send: false, reason: "no-email" };
  if (!r.firstSeen || now - r.firstSeen < promoStartDays(env) * 86400000) return { send: false, reason: "too-young" };
  if (r.promoAt && now - r.promoAt < promoEveryDays(env) * 86400000) return { send: false, reason: "too-soon" };
  return { send: true, reason: "due", edition: PROMO_EDITIONS[idx] };
}

// Send the next edition to one user if due. Stamps only on a real send.
export async function sendPromoNext(env, uid, now) {
  if (!lcKv(env) || !uid) return { sent: false, reason: "no-kv" };
  const rec = (await getLifecycle(env, uid)) || {};
  let claims = {};
  try { claims = (await getUserClaims(env, uid)) || {}; } catch (e) { return { sent: false, reason: "claims-failed" }; }
  const d = decidePromo(env, rec, claims, now);
  if (!d.send) {
    if (d.reason === "paying" && (rec.promoIdx || 0) < PROMO_EDITIONS.length) { rec.promoIdx = PROMO_EDITIONS.length; await putLifecycle(env, uid, rec); }
    return { sent: false, reason: d.reason };
  }
  let ok = false;
  try { const r = await emailPromo(env, { email: rec.email, name: rec.name || "", uid, edition: d.edition }); ok = !!(r && r.ok); } catch (e) {}
  if (ok) { rec.promoIdx = (rec.promoIdx || 0) + 1; rec.promoAt = now || Date.now(); await putLifecycle(env, uid, rec); }
  return { sent: ok, edition: d.edition };
}

/* ── Unverified-account sweep (owner decision, 2026-08-27) ────────────────────────────────────
 * "Who signs up just gets access to FREE, with auto account deletion after 7 days."
 *
 * decidePurge() is deliberately PURE: given a lifecycle record and the account's claims it returns
 * what should happen, with no network and no writes. Every skip rule below is a way for a real
 * person to be spared, so they are worth reading as a list rather than trusting to a KV filter:
 * KV list() metadata can be stale, claims are authoritative, and this is a destructive path.
 *
 * Returns { action, reason, ageDays } where action is one of:
 *   "skip"    leave the account alone
 *   "warn"    send the day-5 reminder (once)
 *   "purge"   the account is due for removal (the CALLER decides disable vs delete)
 */
export const PURGE_DAYS_DEFAULT = 7;
export const WARN_DAYS_DEFAULT = 5;

export function purgeDays(env) {
  const n = +(env && env.UNVERIFIED_PURGE_DAYS);
  return Number.isFinite(n) && n > 0 ? n : PURGE_DAYS_DEFAULT;
}
export function warnDays(env) {
  const n = +(env && env.UNVERIFIED_WARN_DAYS);
  return Number.isFinite(n) && n > 0 ? n : WARN_DAYS_DEFAULT;
}
// ARMED by owner decision, 2026-08-27. Set UNVERIFIED_PURGE_ON=0 to put it back into report-only
// mode without a deploy. The protections in decidePurge() are what make this safe to leave running:
// verified, paying and pending-review accounts are spared, and nobody is removed unwarned.
export function purgeEnabled(env) {
  const v = env && env.UNVERIFIED_PURGE_ON;
  if (v === undefined || v === null || v === "") return true;
  return !(String(v) === "0" || String(v) === "false");
}
// Owner asked for DELETE, not disable. Set UNVERIFIED_PURGE_HARD_DELETE=0 to soften it back to a
// reversible account disable. When this is on, purgeUserData() runs FIRST - deleting the sign-in
// while leaving the clinical data behind would be the worst of both: the doctor cannot reach their
// own records and we are still holding them.
export function hardDeleteEnabled(env) {
  const v = env && env.UNVERIFIED_PURGE_HARD_DELETE;
  if (v === undefined || v === null || v === "") return true;
  return !(String(v) === "0" || String(v) === "false");
}

/* Remove the server-side data an account owns, before the account itself goes.
 *
 * An unverified account is by definition one that never unlocked the clinical tools, so in practice
 * this is near-empty - but "near" is not "always", and a delete that orphans patient data is a
 * retention problem, not a tidy-up. Best-effort and never throws: a failure here must not stop the
 * sweep, and every step is independently safe to retry.
 *
 * Deliberately NOT deleted: the lifecycle record itself, which stays as a tombstone (purgedAt) so a
 * later run does not reprocess the same uid.
 */
export async function purgeUserData(env, uid) {
  const out = { cases: 0, index: false, doctor: false, budget: false, profile: false, directory: false };
  if (!uid) return out;
  const cs = (env && (env.CASES_KV || env.GHIS_KV)) || null;
  if (cs) {
    try {
      const idx = (await cs.get("icu:index:" + uid, "json")) || [];
      for (const e of (Array.isArray(idx) ? idx : [])) {
        if (!e || !e.id) continue;
        try { await cs.delete("icu:case:" + uid + ":" + e.id); out.cases++; } catch (x) {}
      }
      await cs.delete("icu:index:" + uid); out.index = true;
    } catch (e) {}
    try { await cs.delete("icu:doctor:" + uid); out.doctor = true; } catch (e) {}   // verification record
  }
  const mk = lcKv(env);
  if (mk) { try { await mk.delete("maik:budget:v2:" + uid); await mk.delete("maik:budget:" + uid); out.budget = true; } catch (e) {} }
  // D1 PREP_ARENA_DB: the opt-in MaiK history backup and PrepNucleus (progress sync, own decks, Arena, social, play).
  // Cost (owner 2026-12-07: nothing may raise the Cloudflare bill): the primary-key deletes go as one batch; the
  // Arena/social/play set, some of which scans its table (OR conditions, group clean-up), runs only when an indexed
  // probe finds the user there. Most accounts the unverified sweep removes never opened PrepNucleus, so for them this
  // is three statements and no table scan. A failed batch (a table this database never created) falls back to
  // single statements, so one missing table cannot stop the rest.
  const pdb = env && env.PREP_ARENA_DB;
  if (pdb) {
    const hex = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
    const one = async (st) => { try { await st.run(); return 1; } catch (e) { return 0; } };
    const many = async (stmts) => {
      if (typeof pdb.batch === "function") { try { await pdb.batch(stmts); return stmts.length; } catch (e) {} }
      let n = 0; for (const st of stmts) n += await one(st); return n;
    };
    const mb = await hex("maik-backup|" + uid), ps = await hex("prep-sync|" + uid), pd = await hex("prep-decks|" + uid), uidh = uidHash(uid);
    out.maikBackup = (await one(pdb.prepare("DELETE FROM maik_backup WHERE uh = ?").bind(mb))) === 1;
    out.prep = await many([
      pdb.prepare("DELETE FROM prep_sync WHERE uh = ?").bind(ps),
      pdb.prepare("DELETE FROM prep_decks WHERE uh = ?").bind(pd),
      pdb.prepare("DELETE FROM prep_deck_keys WHERE uh = ?").bind(pd),
      pdb.prepare("DELETE FROM prep_deck_month WHERE uh = ?").bind(pd),
      // usage counters (migration 0013): primary key and its prefix
      pdb.prepare("DELETE FROM prep_metrics_users WHERE uidh = ?").bind(uidh),
      pdb.prepare("DELETE FROM prep_metrics_day WHERE uidh = ?").bind(uidh),
      // weekly leagues (migration 0014): primary key and its prefix
      pdb.prepare("DELETE FROM league_members WHERE uidh = ?").bind(uidh),
      pdb.prepare("DELETE FROM league_weeks WHERE uidh = ?").bind(uidh),
    ]);
    // Every lookup here is a primary key or an index. A Spot or mnemonic row needs an Arena player row (play route).
    let used = true;
    try {
      const r = await pdb.prepare("SELECT EXISTS(SELECT 1 FROM arena_players WHERE uidh = ?1) OR EXISTS(SELECT 1 FROM social_ids WHERE uidh = ?1)" +
        " OR EXISTS(SELECT 1 FROM social_progress WHERE uidh = ?1) OR EXISTS(SELECT 1 FROM social_group_members WHERE uidh = ?1)" +
        " OR EXISTS(SELECT 1 FROM social_college WHERE uidh = ?1) OR EXISTS(SELECT 1 FROM social_push WHERE uidh = ?1)" +
        " OR EXISTS(SELECT 1 FROM social_friends WHERE a = ?1) OR EXISTS(SELECT 1 FROM social_friends WHERE b = ?1)" +
        " OR EXISTS(SELECT 1 FROM social_challenges WHERE from_uidh = ?1) OR EXISTS(SELECT 1 FROM social_challenges WHERE to_uidh = ?1)" +
        " OR EXISTS(SELECT 1 FROM arena_entries WHERE uidh = ?1) OR EXISTS(SELECT 1 FROM play_focus WHERE uidh = ?1)" +
        " OR EXISTS(SELECT 1 FROM play_mn WHERE uidh = ?1) AS used").bind(uidh).first();
      used = !!(r && r.used);
    } catch (e) { used = true; }   // a table missing: do the full delete rather than guess
    if (used) out.prep += await many([
      // the same rows as Leave Arena (functions/api/prep/arena consent DELETE)
      pdb.prepare("DELETE FROM arena_entries WHERE uidh = ?").bind(uidh),
      pdb.prepare("UPDATE arena_battles SET a = 'gone' WHERE a = ?").bind(uidh),
      pdb.prepare("UPDATE arena_battles SET b = 'gone' WHERE b = ?").bind(uidh),
      pdb.prepare("UPDATE arena_battles SET winner = 'gone' WHERE winner = ?").bind(uidh),
      ...socialDeleteStmts(pdb, uidh),
      pdb.prepare("DELETE FROM arena_players WHERE uidh = ?").bind(uidh),
    ]);
  }

  // Firestore: the private profile, and the directory pointer that makes them findable by ID.
  try {
    const prof = await fsGet(env, "users/" + uid + "/profile/self");
    const writes = [wDelete(env, "users/" + uid + "/profile/self")];
    const smdId = prof && prof.smdId;
    if (smdId) writes.push(wDelete(env, "doctorDirectory/" + smdId));
    await fsCommit(env, writes);
    out.profile = true; out.directory = !!smdId;
  } catch (e) {}
  return out;
}

export function decidePurge(env, rec, claims, now) {
  now = now || Date.now();
  const c = claims || {};
  const r = rec || {};
  const ageDays = r.firstSeen ? (now - r.firstSeen) / 86400000 : null;

  // --- reasons a real account is spared, checked against CLAIMS, not the KV metadata ---
  if (c.verified === true) return { action: "skip", reason: "verified", ageDays };
  // An owner-approved student or intern is a reviewed account, not an unverified one (it holds
  // traineeVerified instead of verified so it can never prescribe; see _entitlement.js).
  if (c.traineeVerified === true) return { action: "skip", reason: "trainee-verified", ageDays };
  if (c.provUntil && +c.provUntil > now) return { action: "skip", reason: "pending-review", ageDays };
  // Never remove someone who paid us, verified or not. If that ever happens it is a refund
  // conversation, not a cron job.
  if (c.pro === true && (!c.proExp || +c.proExp > now)) return { action: "skip", reason: "paying", ageDays };
  if (r.verifiedAt) return { action: "skip", reason: "verified-record", ageDays };
  if (r.purgedAt) return { action: "skip", reason: "already-purged", ageDays };
  if (!r.firstSeen) return { action: "skip", reason: "no-first-seen", ageDays };

  const age = ageDays;
  if (age >= purgeDays(env)) {
    // Nobody is removed who was never told. If the warning has not gone out (a sweep that only
    // started running today, an email that kept failing), warn now and purge on a later run.
    if (!r.purgeWarnedAt) return { action: "warn", reason: "overdue-but-unwarned", ageDays };
    return { action: "purge", reason: "unverified", ageDays };
  }
  if (age >= warnDays(env) && !r.purgeWarnedAt) return { action: "warn", reason: "approaching", ageDays };
  return { action: "skip", reason: "too-young", ageDays };
}

// Stamp the day-5 warning (send-once guard).
export async function markPurgeWarned(env, uid) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  rec.purgeWarnedAt = Date.now();
  await putLifecycle(env, uid, rec);
  return rec;
}
// Stamp the removal, so a re-run never touches the same account twice.
export async function markPurged(env, uid, how) {
  if (!lcKv(env) || !uid) return null;
  const rec = (await getLifecycle(env, uid)) || { firstSeen: Date.now() };
  rec.purgedAt = Date.now();
  rec.purgedHow = how || "disable";
  await putLifecycle(env, uid, rec);
  return rec;
}

// Self-service account deletion (functions/api/account/delete.js): release the verified mobile number
// and drop the lifecycle record itself (it holds the email, name and phone), so a deleted account
// leaves no contact details behind and the lifecycle sweeps never email it again.
export async function deleteLifecycle(env, uid) {
  const kv = lcKv(env); if (!kv || !uid) return false;
  const rec = await getLifecycle(env, uid);
  if (rec && rec.phone) { try { await releasePhone(env, uid, rec.phone); } catch (e) {} }
  try { await kv.delete(KEY(uid)); return true; } catch (e) { return false; }
}

// List uids whose entry passes `pred(metadata)` — filtered from list() metadata, no per-key get.
// pred receives { firstSeen, upsellAt, verifiedAt }. Returns an array of uids.
export async function listLifecycleUids(env, pred) {
  const kv = lcKv(env); if (!kv) return [];
  const out = []; let cursor;
  do {
    const r = await kv.list({ prefix: PREFIX, cursor });
    for (const k of (r.keys || [])) {
      const md = k.metadata || {};
      if (!pred || pred(md)) out.push(k.name.slice(PREFIX.length));
    }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out;
}
