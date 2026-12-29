/* StewardMD — email verification OTP (Cloudflare Pages Function). Additive; the app uses Firebase
 * Email/Password for the account itself, and this endpoint layers a branded Resend one-time code to
 * confirm the user owns the email during sign-up.
 *
 * Routes (both require a valid Firebase ID token — the caller's own account):
 *   POST /api/auth/send-otp     -> generates a 6-digit code, stores it in KV (10-min TTL,
 *                                  30s resend throttle), emails it via Resend to the TOKEN's email.
 *   POST /api/auth/verify-otp   body { code } -> checks code/expiry/attempts; on success clears the
 *                                  code, best-effort sets the `emailVerified` custom claim, returns ok.
 *   POST /api/auth/phone-start  body { phone, channel? } -> 6-digit code over WhatsApp, SMS backup
 *                                  (functions/_phone_otp.js). Returns { ok, channel, to (masked) }.
 *   POST /api/auth/phone-verify body { code } -> sets the `phoneVerified` claim + lifecycle stamp.
 *
 * The OTP is keyed by uid and sent only to the email inside the verified token, so a token can't be
 * used to spam codes to arbitrary addresses. Storage: CASES_KV (falls back to GHIS_KV), same as the
 * doctor-verification records. No PII beyond the account email is stored, and it self-expires.
 */
import { verifyFirebaseToken, verifiedEmailOf } from "../../_fbauth.js";
import { mergeUserClaims, lookupUidByEmail, setUserPassword, getUserClaims, accountEmails } from "../../_fbadmin.js";
import { registerDirectoryEmail } from "../../_doctor_directory.js";
import { phoneTrialPatch, warmTrialMode } from "../../_trial_ledger.js";
import { isOwnerClaims } from "../../_entitlement.js";
import { emailOtp, emailResetCode } from "../../_email.js";
import { phoneStart, phoneVerify, deliverOtp, phoneVerifyEnabled } from "../../_phone_otp.js";
import { markPhoneVerified, checkPhoneAvailable, bindPhone } from "../../_lifecycle.js";
import { clearBudgetCache } from "../../_aibudget.js";
import { fsGet, fsCommit, wUpdate } from "../../_fbfirestore.js";
import { tokenMatch } from "../../_adminauth.js";
import { strictLimit, atomicCount, atomicRelease, clientIp } from "../../_ratelimit.js";

async function otpHash(email, code) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("reset-otp:" + email + ":" + code));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const TTL = 600;            // 10 minutes
const RESEND_THROTTLE = 30; // seconds between OTP sends
const RESET_THROTTLE = 60;  // seconds between password-reset requests per email
const MAX_TRIES = 5;
/* MAX_TRIES only limits guesses per code. Without a ceiling on codes, a new one every 30 to 60 s gives
 * thousands of guesses a day. These are KV fixed windows (fail-open, not atomic): a ceiling, not a lock. */
export const CODES_PER_DAY = 10;       // per target address
export const RESET_IP_PER_10MIN = 20;  // per caller IP, request and verify each
async function codeCapHit(env, store, bucket, id) { return !(await strictLimit(env, store, bucket, id, CODES_PER_DAY, 86400)).ok; }
/* Guesses at one code, counted atomically: rec.tries alone is a stale KV read under a burst. A new code, a new count. */
async function tooManyGuesses(env, id, rec) { const n = await atomicCount(env, "guess:" + id + ":" + (rec.sentAt || rec.exp), TTL); return n !== null && n > MAX_TRIES; }
async function ipCapHit(env, store, request, bucket) { return !(await strictLimit(env, store, bucket, clientIp(request) || "unknown", RESET_IP_PER_10MIN, 600)).ok; }

function kv(env) { return env.CASES_KV || env.GHIS_KV || null; }
function otpKey(uid) { return "otp:email:" + uid; }
function now() { return Math.floor(Date.now() / 1000); }
function gen6() { var a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1000000).padStart(6, "0"); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || "")); }
// Strong, copy-friendly temp password (unambiguous alphabet — no 0/O/1/l/I).

// Decode the (already cryptographically-verified) token payload to read the account email + name.
function tokenPayload(tok) {
  try {
    var p = String(tok || "").split(".")[1];
    var s = atob(p.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(decodeURIComponent(escape(s)));
  } catch (e) { return {}; }
}

async function authed(request, env) {
  var tok = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) return null;
  var uid = await verifyFirebaseToken(tok, env);
  if (!uid) return null;
  var p = tokenPayload(tok);
  return { uid: uid, email: (p.email || "").toLowerCase(), name: p.name || p.displayName || "", claims: p };
}

export async function onRequestPost(context) {
  try {
    return await handle(context);
  } catch (e) {
    // never surface a raw platform error; 500 (not 502) passes through Cloudflare with our JSON body
    try { console.warn("[auth] exception:", String((e && (e.stack || e.message)) || e)); } catch (x) {}
    return json({ ok: false, error: "server-error" }, 500);
  }
}

async function handle(context) {
  var request = context.request, env = context.env;
  var store = kv(env);
  if (!store) return json({ ok: false, error: "kv-unavailable" }, 500);

  var route = (context.params && context.params.path) || [];
  var action = Array.isArray(route) ? route[0] : route;

  // Password-reset is UNAUTHENTICATED (the user is locked out, so there's no token). Both paths are
  // enumeration-safe (always a generic ok) and rate-limited per email.
  if (action === "reset-request") return resetRequest(request, env, store);
  if (action === "reset-verify") return resetVerify(request, env, store);

  var who = await authed(request, env);
  if (!who) return json({ ok: false, error: "signin-required" }, 401);

  /* POST /api/auth/my-profile -> the CALLER'S OWN users/<uid>/profile/self, read server-side.
   * Owner, 2026-09-27, screenshot: Profile listed every professional detail as "Offline" with
   * "Couldn't load your details" while Registration beside it said Verified - so the phone was
   * online and reaching us. What failed was the Firebase web SDK's direct read inside the iOS
   * WebView (it hangs; the cache fallback then misses). This is the same document through the
   * admin credential, keyed ONLY by the uid in the verified token, and only these fields. */
  if (action === "my-profile") {
    var MY_FIELDS = ["name", "phone", "state", "city", "hospital", "degree", "speciality", "role", "stateCouncil", "regNo",
      "regNoPendingCert", "phoneVerifiedAt", "phoneVerifiedNumber", "smdId", "profileComplete", "updatedAt"];
    try {
      var doc = await fsGet(env, "users/" + who.uid + "/profile/self");
      var f = (doc && doc.fields) || {}, out = {};
      MY_FIELDS.forEach(function (k) { if (f[k] !== undefined && f[k] !== null) out[k] = f[k]; });
      var claims = {}; try { claims = (await getUserClaims(env, who.uid)) || {}; } catch (e) {}
      return json({ ok: true, exists: !!doc, profile: out, phoneVerified: claims.phoneVerified === true });
    } catch (e) {
      return json({ ok: false, error: "read-failed" }, 502);
    }
  }

  /* POST /api/auth/save-profile -> the CALLER'S OWN users/<uid>/profile/self, written server-side.
   * Owner, 2026-10-10, screenshot: "Complete your profile" answered "Couldn't reach your account" on a phone
   * with full signal. Same cause as my-profile above: the Firebase web SDK is not usable inside the iOS
   * WebView, so Save had no document to write to. Keyed ONLY by the uid in the verified token, and only the
   * fields the form asks for. Never regNo, smdId or any phone-verification field: those are server-owned. */
  if (action === "save-profile") {
    var body = await request.json().catch(function () { return {}; });
    var SAVE_FIELDS = ["role", "name", "phone", "state", "city", "hospital", "degree", "speciality", "stateCouncil"];
    var patch = {};
    SAVE_FIELDS.forEach(function (k) { if (typeof body[k] === "string") patch[k] = body[k].trim().slice(0, 200); });
    // Gender (owner 2026-11-11): picks the male or female doctor in the "You are the boss" celebration. Only these two.
    if (body.gender === "male" || body.gender === "female") patch.gender = body.gender;
    if (body.patch === true) {
      /* ONE field edited from the Profile page (owner, 2026-10-10: "Couldn't save, check your connection" when saving
       * the college from the profile). The same SDK problem as the first-run form, so the edit goes through here.
       * Whatever is sent must be valid; nothing is required. A changed registration number is stored as unverified
       * and awaiting its certificate, exactly as the Profile page has always written it. */
      if (typeof body.regNo === "string" && body.regNo.trim()) { patch.regNo = body.regNo.trim().slice(0, 40); patch.verified = false; patch.regNoPendingCert = true; }
      if (!Object.keys(patch).length) return json({ ok: false, error: "empty" }, 400);
      if ("name" in patch && !patch.name) return json({ ok: false, error: "incomplete" }, 400);
      if ("hospital" in patch && !patch.hospital) return json({ ok: false, error: "incomplete" }, 400);
      if ("phone" in patch && String(patch.phone).replace(/\D/g, "").length < 7) return json({ ok: false, error: "incomplete" }, 400);
      patch.updatedAt = Date.now();
    } else {
      if (!patch.name || !patch.hospital || String(patch.phone || "").replace(/\D/g, "").length < 7) return json({ ok: false, error: "incomplete" }, 400);
      patch.profileComplete = true; patch.updatedAt = Date.now();
    }
    try {
      await fsCommit(env, [wUpdate(env, "users/" + who.uid + "/profile/self", patch)]);
      return json({ ok: true });
    } catch (e) {
      return json({ ok: false, error: "write-failed" }, 502);
    }
  }

  // Anchor-email routes verify a USER-SUPPLIED real email, so they must be reachable by an Apple
  // "Hide My Email" account whose token email is a proxy OR literally empty — i.e. BEFORE the
  // `no-email-on-account` gate below (which is what those users are trying to route around).
  if (action === "anchor-start") {
    var r = await anchorStart(who, await request.json().catch(() => ({})), store, (o) => emailOtp(env, o), env);
    return json(r, r.status || 200);
  }
  if (action === "anchor-verify") {
    var r2 = await anchorVerify(who, await request.json().catch(() => ({})), store, () => mergeUserClaims(env, who.uid, { anchorVerified: true }), env);
    if (r2.ok) r2.directory = await directoryEntry(env, who, r2.email);
    return json(r2, r2.status || 200);
  }

  /* POST /api/auth/directory-email body { email? } -> lets colleagues find the caller by an email the caller
   * has PROVED: the token's own verified address, or a linked Google/Apple one (functions/_doctor_directory.js).
   * An address proved by a code instead is entered by anchor-verify and verify-otp themselves. */
  if (action === "directory-email") {
    var db0 = await request.json().catch(function () { return {}; });
    var proved = verifiedEmailOf(who.claims);
    var want = String((db0 && db0.email) || proved || "").trim().toLowerCase();
    if (!validEmail(want)) return json({ ok: false, error: "bad-email" }, 400);
    if (want !== proved) {
      var mine = await accountEmails(env, who.uid);
      if (!mine || mine.linked.indexOf(want) < 0) return json({ ok: false, error: "email-not-verified" }, 403);
    }
    var de = await directoryEntry(env, who, want);
    return json(de, de.status || 200);
  }

  // Mobile-number verification (2026-09-19): WhatsApp code, SMS as backup. Keyed otp:phone:<uid>.
  // Sits BEFORE the email gate: an Apple "Hide My Email" account has a phone to verify too.
  // One number, one account (audit finding 14): phone-start refuses "phone-in-use" before any code
  // is sent when another LIVE account holds the number; phone-verify re-checks and binds it
  // (functions/_lifecycle.js bindPhone) before the claim is written.
  if (action === "phone-start" || action === "phone-verify") {
    if (!phoneVerifyEnabled(env)) return json({ ok: false, error: "off" });
    var pb = await request.json().catch(function () { return {}; });
    var pr = action === "phone-start"
      ? await phoneStart(who, pb, { store: store, defaultCc: env.FOLLOWCARE_DEFAULT_CC,
          checkOwner: function (phone) { return checkPhoneAvailable(env, who.uid, phone); },
          count: function (key, windowSec) { return atomicCount(env, key, windowSec); },
          release: function (key) { return atomicRelease(env, key); },
          deliver: function (phone, code, name, channel) { return deliverOtp(env, { phone: phone, code: code, name: name, channel: channel }); } })
      : await phoneVerify(who, pb, { store: store,
          tooMany: function (rec) { return tooManyGuesses(env, "phone:" + who.uid, rec); },
          bind: function (phone) { return bindPhone(env, who.uid, phone); },
          onVerified: async function (phone) {
          // phoneVerifiedAt starts the free Pro week for a phone-verified account (_entitlement.js
          // weekStart). Only the FIRST verification stamps it: re-verifying a number, or changing to a
          // new one, must not start the week again.
          try {
            const pc = (await getUserClaims(env, who.uid)) || {};
            await mergeUserClaims(env, who.uid, pc.phoneVerifiedAt ? { phoneVerified: true } : { phoneVerified: true, phoneVerifiedAt: Date.now() });
          } catch (e) { try { await mergeUserClaims(env, who.uid, { phoneVerified: true }); } catch (x) {} }
          try { await markPhoneVerified(env, who.uid, phone); } catch (e) {}
          // The profile's "Verified" reads phoneVerifiedNumber off this doc. The app used to write it
          // alone, through the Firestore SDK, which never lands inside the iOS WebView: the code was
          // accepted and Profile still said Checking / Not verified (2026-09-28). Written here too.
          try {
            const e164 = "+" + phone;
            await fsCommit(env, [wUpdate(env, "users/" + who.uid + "/profile/self", { phone: e164, phoneVerifiedAt: Date.now(), phoneVerifiedNumber: e164 })]);
          } catch (e) { try { console.warn("[phone-verify] profile stamp failed", String(e && (e.code || e.message) || e)); } catch (x) {} }
          // The Free AI allowance follows phoneVerified (D8, 2026-09-26): drop the cached cap so the
          // new allowance applies on the next call rather than after the ~26 h cache.
          try { await clearBudgetCache(env, who.uid); } catch (e) {}
          // One free week per number (_trial_ledger.js): a number that already had a week on
          // another account ends the one here. TRIAL_ONCE_ON off = nothing happens.
          if ((await warmTrialMode(env)) !== "off") {
            try {
              const c = (await getUserClaims(env, who.uid)) || {};
              const patch = await phoneTrialPatch(env, who.uid, phone, c, request, { owner: isOwnerClaims(env, who.claims) });
              if (patch.trialDenied) await mergeUserClaims(env, who.uid, patch);
            } catch (e) {}
          }
        } });
    var ps = pr.status || 200; delete pr.status;
    return json(pr, ps);
  }

  if (!who.email) return json({ ok: false, error: "no-email-on-account" }, 400);

  if (action === "send-otp") {
    var existing = null;
    try { existing = await store.get(otpKey(who.uid), "json"); } catch (e) {}
    if (existing && existing.sentAt && (now() - existing.sentAt) < RESEND_THROTTLE) {
      return json({ ok: false, error: "too-soon", retryAfter: RESEND_THROTTLE - (now() - existing.sentAt) }, 429);
    }
    if (await codeCapHit(env, store, "otp-email", who.email)) return json({ ok: false, error: "daily-cap" }, 429);
    var code = gen6();
    var rec = { code: code, email: who.email, exp: now() + TTL, tries: 0, sentAt: now() };
    try { await store.put(otpKey(who.uid), JSON.stringify(rec), { expirationTtl: TTL }); } catch (e) { return json({ ok: false, error: "store-failed" }, 500); }
    var sent = await emailOtp(env, { email: who.email, name: who.name, code: code, minutes: 10 });
    if (!sent || sent.ok === false) {
      // Soft-fail with 200 + ok:false so the client can show "tap Resend". NOTE: must NOT use a 502
      // here — Cloudflare's edge replaces any 502 from a Function with its own error page, so the
      // JSON never reaches the client. The code stays stored (resend re-sends the same-window code).
      return json({ ok: false, error: "email-failed" });
    }
    return json({ ok: true, sent: true, ttl: TTL, to: who.email.replace(/^(.).*(@.*)$/, "$1***$2") });
  }

  if (action === "verify-otp") {
    var body = {};
    try { body = await request.json(); } catch (e) {}
    var code = String((body && body.code) || "").replace(/\D/g, "");
    if (code.length !== 6) return json({ ok: false, error: "bad-code" }, 400);
    var rec = null;
    try { rec = await store.get(otpKey(who.uid), "json"); } catch (e) {}
    if (!rec) return json({ ok: false, error: "expired" }, 400);
    if (rec.exp && now() > rec.exp) { try { await store.delete(otpKey(who.uid)); } catch (e) {} return json({ ok: false, error: "expired" }, 400); }
    if ((rec.tries || 0) >= MAX_TRIES) { try { await store.delete(otpKey(who.uid)); } catch (e) {} return json({ ok: false, error: "locked" }, 429); }
    if (await tooManyGuesses(env, "otp:" + who.uid, rec)) return json({ ok: false, error: "locked" }, 429);
    if (!tokenMatch(String(rec.code || ""), code)) {
      rec.tries = (rec.tries || 0) + 1;
      try { await store.put(otpKey(who.uid), JSON.stringify(rec), { expirationTtl: Math.max(1, (rec.exp || now()) - now()) }); } catch (e) {}
      return json({ ok: false, error: "mismatch", triesLeft: Math.max(0, MAX_TRIES - rec.tries) }, 400);
    }
    // success
    try { await store.delete(otpKey(who.uid)); } catch (e) {}
    // emailVerifiedFor pins the proof to THIS address: _fbauth.js verifiedEmailOf ignores the claim once the account's email differs.
    try { await mergeUserClaims(env, who.uid, { emailVerified: true, emailVerifiedFor: who.email }); } catch (e) {}   // best-effort; client also flags it in profile
    await directoryEntry(env, who, who.email);
    return json({ ok: true, verified: true });
  }

  return json({ ok: false, error: "not-found" }, 404);
}

/* Best effort: a directory that cannot be written never undoes the verification it follows. */
async function directoryEntry(env, who, email) {
  try {
    return await registerDirectoryEmail(env, who.uid, email, { name: who.name, emailsOf: async function (uid) { var a = await accountEmails(env, uid); return a && a.all; } });
  } catch (e) { return { ok: false, error: "directory-unavailable", status: 503 }; }
}

// ---- anchor email (Apple "Hide My Email" proxy fix) --------------------------------------
// Lets the caller anchor a SECOND, user-supplied real email (distinct from the Firebase auth email,
// which may be an opaque privaterelay.appleid.com proxy). Same OTP mechanics as send-otp/verify-otp
// above, but keyed separately (anchor:email:<uid>) and never touches the `emailVerified` claim.
export function anchorKey(uid) { return "anchor:email:" + uid; }

// deps: (who, body, store, sendCode) — sendCode(env-bound) = (o)=>emailOtp(env,o)
export async function anchorStart(who, body, store, sendCode, env) {
  var email = String((body && body.email) || "").trim().toLowerCase();
  if (!validEmail(email)) return { ok: false, error: "bad-email", status: 400 };
  var existing = null;
  try { existing = await store.get(anchorKey(who.uid), "json"); } catch (e) {}
  if (existing && existing.sentAt && (now() - existing.sentAt) < RESEND_THROTTLE) {
    return { ok: false, error: "too-soon", retryAfter: RESEND_THROTTLE - (now() - existing.sentAt), status: 429 };
  }
  if ((await codeCapHit(env, store, "anchor-uid", who.uid)) || (await codeCapHit(env, store, "anchor-to", email))) return { ok: false, error: "daily-cap", status: 429 };
  var code = gen6();
  var rec = { code: code, email: email, exp: now() + TTL, tries: 0, sentAt: now() };
  try { await store.put(anchorKey(who.uid), JSON.stringify(rec), { expirationTtl: TTL }); } catch (e) { return { ok: false, error: "store-failed", status: 500 }; }
  var s = await sendCode({ email: email, name: who.name || "", code: code, minutes: 10 });
  if (!s || s.ok === false) return { ok: false, error: "email-failed" };
  return { ok: true, sent: true, ttl: TTL, to: email.replace(/^(.).*(@.*)$/, "$1***$2") };
}

export async function anchorVerify(who, body, store, setClaim, env) {
  var email = String((body && body.email) || "").trim().toLowerCase();
  var code = String((body && body.code) || "").replace(/\D/g, "");
  if (!validEmail(email)) return { ok: false, error: "bad-email", status: 400 };
  if (code.length !== 6) return { ok: false, error: "bad-code", status: 400 };
  var key = anchorKey(who.uid);
  var rec = null; try { rec = await store.get(key, "json"); } catch (e) {}
  if (!rec) return { ok: false, error: "expired", status: 400 };
  if (rec.exp && now() > rec.exp) { try { await store.delete(key); } catch (e) {} return { ok: false, error: "expired", status: 400 }; }
  if ((rec.tries || 0) >= MAX_TRIES) { try { await store.delete(key); } catch (e) {} return { ok: false, error: "locked", status: 429 }; }
  if (await tooManyGuesses(env, "anchor:" + who.uid, rec)) return { ok: false, error: "locked", status: 429 };
  if (String(rec.email) !== email || String(rec.code) !== code) {
    rec.tries = (rec.tries || 0) + 1;
    try { await store.put(key, JSON.stringify(rec), { expirationTtl: Math.max(1, (rec.exp || now()) - now()) }); } catch (e) {}
    return { ok: false, error: "mismatch", triesLeft: Math.max(0, MAX_TRIES - rec.tries), status: 400 };
  }
  try { await store.delete(key); } catch (e) {}
  if (setClaim) { try { await setClaim(); } catch (e) {} }
  return { ok: true, verified: true, email: email };
}

// ---- forgot password (unauthenticated) ---------------------------------------------------
// Always returns a generic { ok:true } for a valid email format so callers can't enumerate which
// addresses have accounts. Rate-limited per email. Emails a 6-digit code the user redeems in
// reset-verify with a new password of their own.
async function resetRequest(request, env, store) {
  var body = {}; try { body = await request.json(); } catch (e) {}
  var email = String((body && body.email) || "").trim().toLowerCase();
  /* No mode:"temp" any more: it overwrote the account's password on an UNAUTHENTICATED request, so
   * anyone who knew an email could lock that doctor out on demand (audit 2026-12-09). Old app builds
   * that still send "temp" get the code email instead. */
  if (!validEmail(email)) return json({ ok: false, error: "bad-email" }, 400);
  var generic = json({ ok: true, sent: true });
  if (await ipCapHit(env, store, request, "reset-req-ip")) return json({ ok: false, error: "rate_limited" }, 429);

  var rlKey = "reset:rl:" + email;
  try { var rl = await store.get(rlKey, "json"); if (rl && rl.at && (now() - rl.at) < RESET_THROTTLE) return generic; } catch (e) {}

  if (await codeCapHit(env, store, "reset-to", email)) return generic;

  var uid = null;
  try { var found = await lookupUidByEmail(env, email); uid = found && found.uid; } catch (e) {}  // returns {uid,email,name}
  if (!uid) return generic;                                  // no account → still generic (no enumeration)
  try { await store.put(rlKey, JSON.stringify({ at: now() }), { expirationTtl: RESET_THROTTLE }); } catch (e) {}

  var code = gen6();
  var codeHash = await otpHash(email, code);
  try { await store.put("reset:otp:" + email, JSON.stringify({ codeHash: codeHash, uid: uid, exp: now() + TTL, tries: 0 }), { expirationTtl: TTL }); } catch (e) {}
  try { await emailResetCode(env, { email: email, code: code, minutes: 10 }); } catch (e) {}
  return generic;
}

// Redeem a reset code + set the user's chosen new password.
async function resetVerify(request, env, store) {
  if (await ipCapHit(env, store, request, "reset-verify-ip")) return json({ ok: false, error: "rate_limited" }, 429);
  var body = {}; try { body = await request.json(); } catch (e) {}
  var email = String((body && body.email) || "").trim().toLowerCase();
  var code = String((body && body.code) || "").replace(/\D/g, "");
  var newPassword = String((body && body.newPassword) || "");
  if (!validEmail(email) || code.length !== 6) return json({ ok: false, error: "bad-code" }, 400);
  if (newPassword.length < 8) return json({ ok: false, error: "weak-password" }, 400);

  var key = "reset:otp:" + email, rec = null;
  try { rec = await store.get(key, "json"); } catch (e) {}
  if (!rec) return json({ ok: false, error: "expired" }, 400);
  if (rec.exp && now() > rec.exp) { try { await store.delete(key); } catch (e) {} return json({ ok: false, error: "expired" }, 400); }
  if ((rec.tries || 0) >= MAX_TRIES) { try { await store.delete(key); } catch (e) {} return json({ ok: false, error: "locked" }, 429); }
  if (await tooManyGuesses(env, "reset:" + email, rec)) return json({ ok: false, error: "locked" }, 429);
  var okCode = rec.codeHash
    ? tokenMatch(await otpHash(email, code), String(rec.codeHash))
    : tokenMatch(String(rec.code || ""), code);
  if (!okCode) {
    rec.tries = (rec.tries || 0) + 1;
    try { await store.put(key, JSON.stringify(rec), { expirationTtl: Math.max(1, (rec.exp || now()) - now()) }); } catch (e) {}
    return json({ ok: false, error: "mismatch", triesLeft: Math.max(0, MAX_TRIES - rec.tries) }, 400);
  }
  try { await setUserPassword(env, rec.uid, newPassword); } catch (e) { return json({ ok: false, error: "set-failed" }, 500); }
  try { await store.delete(key); } catch (e) {}
  return json({ ok: true, reset: true });
}
