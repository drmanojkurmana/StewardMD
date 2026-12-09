/* StewardMD — Doctor Verification (Cloudflare Pages Function)
 * ---------------------------------------------------------------------------
 * DEPLOY PATH:  functions/api/verify-doctor.js  ->  https://stewardmd.in/api/verify-doctor
 *
 * Restricts StewardMD to VERIFIED DOCTORS. A signed-in user uploads their medical
 * registration certificate; Gemini reads it; the reg no is cross-checked against the
 * LIVE NMC register. On pass we set the Firebase custom claim verified:true (mirrors
 * the existing `pro` claim) and record the doctor in KV. On fail the certificate is
 * emailed to support for manual review.
 *
 * Reuses functions/_fbauth.js (verifyFirebaseToken) and the CASES_KV/GHIS_KV binding,
 * exactly like functions/api/cases, push, watch.
 *
 * REQUIRED secrets (wrangler pages secret put ...):
 *   GEMINI_API_KEY            Google AI Studio key
 *   FIREBASE_SERVICE_ACCOUNT  service-account JSON (one line) — to set custom claims
 *   RESEND_API_KEY            Resend key (manual-review emails)
 * OPTIONAL: SUPPORT_EMAIL (default support@stewardmd.in), FROM_EMAIL, FIREBASE_PROJECT_ID
 * ---------------------------------------------------------------------------
 */

import { verifyFirebaseToken } from "../_fbauth.js";
import { mergeUserClaims } from "../_fbadmin.js";
import { emailVerified } from "../_email.js";
import { markVerified, sendProUpsellOnce, getLifecycle } from "../_lifecycle.js";
import { getUserClaims } from "../_fbadmin.js";
import { gateTrial, weekPatch, requestSignals, trialOnceMode, firstGrantAt, warmTrialMode } from "../_trial_ledger.js";
import { clearBudgetCache } from "../_aibudget.js";
import { reconcileVerifiedClaim } from "../_verify_claim.js";
import { normalizeVerifyRole, isTraineeVerifyRole, recordVerifiedRole } from "../_entitlement.js";
import { regCandidates, nmcNameOf, nmcQueriesFor, pickMatch, uniqueNameMatch, autoVerifyOk, normName, strictNameMatch, nameMatches, docReadAccepts, councilAgrees, regAgrees } from "../_verify_match.js";
import { gatherReviewContact, contactHtml, escHtml } from "../_review_contact.js";
import { nmcQuery } from "./_nmc.js";
import { doApprove } from "./verifications/[[path]].js";
import { runwareAvailable, runwareGenerate } from "../_runware.js";
import { ACCURATE_MODEL } from "../_ai_usage.js";
// Re-exported: test/verify-cert-recognition.test.mjs imports these from here.
export { regCandidates, nmcNameOf };

// Developer-API model for reading certificates. Uses the rolling "…-latest" alias so it
// never gets retired out from under us (gemini-2.0-flash and 2.5-flash both got 404'd for
// new keys). Do NOT read env.GEMINI_MODEL — that's tuned for MaiK's Vertex path (2.5-flash),
// which 404s on this developer API key. Override only via VERIFY_GEMINI_MODEL if ever needed.
const GEMINI_MODEL_DEFAULT = "gemini-flash-latest";

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

// One-time "Skip for now" trial: pure decision over the stored doctor record.
//   verified            → { status:"verified" }              (no trial needed)
//   prior trial active  → { status:"trial", provisionalUntil }
//   prior trial elapsed → { status:"trial_expired" }         (one trial per account)
//   otherwise           → { status:"trial", provisionalUntil, grant:true }  (grant a fresh one)
export const TRIAL_DAYS = 7;
export function decideTrial(rec, now, trialDays) {
  const days = trialDays || TRIAL_DAYS;
  if (rec && (rec.verified === true || rec.status === "verified")) {
    return { status: "verified", regNo: (rec && rec.regNo) || "" };
  }
  // A reviewed student/intern needs no trial either. Answered as "verified" + trainee:true because
  // clients built before the trainee state existed only know "verified" as "dismiss the gate", and
  // any other answer would strand them on it. It grants nothing: the claim decides access.
  if (rec && rec.status === "trainee_verified") {
    return { status: "verified", trainee: true, role: rec.role || "" };
  }
  if (rec && rec.trialStartedAt) {
    const until = Date.parse(rec.provisionalUntil || "");
    if (!isNaN(until) && now < until) {
      return { status: "trial", provisionalUntil: rec.provisionalUntil, provisionalDays: days };
    }
    return { status: "trial_expired" };
  }
  const provisionalUntil = new Date(now + days * 86400000).toISOString();
  return { status: "trial", provisionalUntil, provisionalDays: days, grant: true };
}

function kv(env) { return env.CASES_KV || env.GHIS_KV || null; }
function doctorKey(uid) { return "icu:doctor:" + uid; }
function regKey(reg)    { return "icu:reg:" + reg.replace(/[^A-Za-z0-9]/g, "_").toUpperCase(); }

// Decode a JWT payload (token already verified by verifyFirebaseToken) to read email.
function decodePayload(token) {
  try {
    const b = String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0))));
  } catch (e) { return {}; }
}

// Set the verified custom claim (via the shared Firebase-admin helper). Uses the clobber-safe
// merge so verifying an already-Pro doctor keeps their pro/proExp claim instead of wiping it.
async function setVerifiedClaim(env, uid, regNo, merge, signals) {
  // verifiedAt starts the free Pro week (_entitlement.js accessState). Without it the doctor is
  // verified but holds no entitlement, which reads to them as "verification did nothing".
  // traineeVerified is cleared: an intern who now holds full registration is a doctor from here on.
  // With TRIAL_ONCE_ON the week is once per doctor (_trial_ledger.js): an existing verifiedAt is
  // kept (no restart), and a registration / phone / device that already had a week on another
  // account gets verified WITHOUT one (trialDenied).
  const write = merge || mergeUserClaims;
  if (trialOnceMode(env) === "off") { await write(env, uid, { verified: true, verifiedAt: Date.now(), regNo, traineeVerified: null }); return; }
  let claims = {};
  try { claims = (await getUserClaims(env, uid)) || {}; } catch (e) {}
  const patch = await weekPatch(env, uid, claims, { regNo, ...(signals || {}) }, { door: "verify" });
  await write(env, uid, { verified: true, regNo, traineeVerified: null, ...patch });
}
// What this request can prove about who is asking: the OTP-verified phone (lifecycle record), the
// device id header and the connecting IP. Only read when the one-trial ledger is on.
async function trialSignals(env, uid, request) {
  if (trialOnceMode(env) === "off") return {};
  let phone = "";
  try { const lc = await getLifecycle(env, uid); if (lc && lc.phoneVerifiedAt) phone = lc.phone || ""; } catch (e) {}
  return { phone, ...requestSignals(request) };
}

/* Everything after the register has matched a DOCTOR or PG RESIDENT: claim, KV record, role in
 * entitlements/{uid}, emails, caches. Exported and deps-injectable so the auto-verify path is
 * unit-tested offline (test/verify-roles.test.mjs). Throws only when the claim write fails (the
 * caller answers 500); every later step is best-effort.
 * v.signals: trialSignals() for the one-trial ledger (TRIAL_ONCE_ON).
 * deps: { mergeUserClaims, recordVerifiedRole, emailVerified, markVerified, sendProUpsellOnce,
 *         clearBudgetCache, getEntitlement, writeEntitlement } */
export async function completeAutoVerify(env, store, v, deps) {
  deps = deps || {};
  const { uid, email, match } = v;
  const role = normalizeVerifyRole(v.role);
  // Defence in depth: the register never auto-verifies a student or intern (they are routed to
  // manual review before any lookup), and this is the line that would mint a prescribing claim.
  if (isTraineeVerifyRole(role)) throw new Error("trainee_cannot_auto_verify");

  await setVerifiedClaim(env, uid, match.registrationNo, deps.mergeUserClaims, v.signals);

  if (store) {
    try { await store.put(regKey(match.registrationNo), uid); } catch (e) {}
    try { await store.put(doctorKey(uid), JSON.stringify({
      uid, email, status: "verified", verified: true, role,
      regNo: match.registrationNo, name: match.firstName, council: match.smcName,
      dob: match.birthDateStr || "", university: match.university || "",
      source: v.source, via: v.idMode ? "id" : "cert", matchedBy: v.effReg ? "reg" : "name", lookup: v.lookupDiag || null,
      confidence: (typeof v.confidence === "number") ? v.confidence : null,
      verifiedAt: new Date().toISOString(),
    })); } catch (e) {}
  }
  // WHO they are, for every role-keyed rule (device limit, clinic limit, AI budget, PG logbook).
  // Best-effort by contract: recordVerifiedRole never throws.
  const roleWrite = await (deps.recordVerifiedRole || recordVerifiedRole)(env, uid, role, deps);

  // Confirmation email to the doctor (best-effort), then the Pro upsell at this high-intent moment.
  try { await (deps.emailVerified || emailVerified)(env, { email, name: match.firstName, regNo: match.registrationNo, council: match.smcName }); } catch (e) {}
  try {
    await (deps.markVerified || markVerified)(env, uid);
    await (deps.sendProUpsellOnce || sendProUpsellOnce)(env, uid, { email, name: match.firstName });
  } catch (e) {}
  // The AI budget tier just changed from "none" to a real allowance. The cap is cached for ~26h, so
  // without this the doctor verifies and MaiK still refuses them until tomorrow.
  try { await (deps.clearBudgetCache || clearBudgetCache)(env, uid); } catch (e) {}

  return { status: "verified", role, regNo: match.registrationNo, name: match.firstName, council: match.smcName, roleWrite };
}

// ── Gemini — read the certificate ─────────────────────────────────────────────
async function geminiExtract(env, imageB64, mime, mode) {
  const certPrompt =
    "This is an Indian medical registration certificate (National Medical Commission, a " +
    "State Medical Council, or erstwhile MCI). It may be a scan, a phone photo, or a PDF, " +
    "and the quality may be poor — read it as carefully as you can (OCR).\n" +
    "Return STRICT JSON only, no prose:\n" +
    '{"registration_number": string, "full_name": string, "state_medical_council": string, ' +
    '"year": string, "looks_valid": boolean, "confidence": number}\n' +
    "- registration_number: the medical registration / enrolment number EXACTLY as printed " +
    "(it may contain letters and slashes, e.g. APMC/FMR/112487 or a plain number).\n" +
    "- full_name: the doctor's name as printed.\n" +
    "- looks_valid: set false ONLY if this is clearly NOT a medical registration document " +
    "(e.g. a random photo, a blank page). If it looks like a registration certificate, true.\n" +
    "- confidence: 0..1 for your overall reading. Use \"\" for any field you cannot read.";
  // ID mode: read ONLY the person's name. Do NOT extract or return any ID/Aadhaar number,
  // DOB, or address — we deliberately never touch those.
  const idPrompt =
    "This is a government photo identity document (e.g. Aadhaar, PAN, driving licence, voter " +
    "ID) or a medical-council ID card. Read it as carefully as you can (OCR).\n" +
    "Return STRICT JSON only, no prose: {\"full_name\": string, \"looks_valid\": boolean, \"confidence\": number}\n" +
    "- full_name: ONLY the person's full name as printed. Do NOT output the ID number, Aadhaar " +
    "number, date of birth or address — omit them entirely.\n" +
    "- looks_valid: false only if this is clearly not an identity document.\n" +
    "- confidence: 0..1.";
  // Trainee mode (student / intern): a college or internship ID card, not a registration
  // certificate. The cert prompt read the 2026-09-28 student card as "not a certificate" and
  // returned no name, so the review email named nobody. Name + college only, no ID numbers.
  const traineePrompt =
    "This is an Indian medical college student ID card, or an internship / hospital ID card for a " +
    "medical intern. It may be a phone photo of poor quality; read it as carefully as you can (OCR).\n" +
    "Return STRICT JSON only, no prose: {\"full_name\": string, \"institution\": string, \"course\": string, " +
    "\"years\": string, \"looks_valid\": boolean, \"confidence\": number}\n" +
    "- full_name: the person's name as printed.\n" +
    "- institution: the college, university or hospital name as printed, with the city if shown.\n" +
    "- course: the course if printed (e.g. MBBS). years: the batch or validity years if printed.\n" +
    "- Do NOT output any Aadhaar number, date of birth or address.\n" +
    "- looks_valid: false only if this is clearly not a college, internship or hospital ID.\n" +
    "- confidence: 0..1. Use \"\" for any field you cannot read.";
  const prompt = mode === "id" ? idPrompt : mode === "trainee" ? traineePrompt : certPrompt;
  const model = env.VERIFY_GEMINI_MODEL || GEMINI_MODEL_DEFAULT;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`;
  let res, data = {}, text = "", httpOk = false;
  // Runware (2026-11-14): first under AI_PROVIDER=runware, otherwise the fallback when the Gemini key
  // returns nothing. The certificate image goes through Runware's native task API.
  const rwFirst = runwareAvailable(env) && String(env.AI_PROVIDER || "").toLowerCase() === "runware";
  if (!rwFirst) try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [ { text: prompt }, { inline_data: { mime_type: mime || "image/jpeg", data: imageB64 } } ] }],
        // thinkingBudget:0 is REQUIRED for gemini-2.5-flash — otherwise it spends the whole
        // output budget on hidden "thinking" and returns empty text (→ blank extraction).
        generationConfig: { temperature: 0, maxOutputTokens: 1024, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } },
      }),
    });
    httpOk = res.ok;
    data = await res.json().catch(() => ({}));
    if (!res.ok) console.warn("[verify] gemini HTTP", res.status, JSON.stringify(data).slice(0, 400));
    text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!text) console.warn("[verify] gemini empty text; finishReason:", data?.candidates?.[0]?.finishReason, "promptFeedback:", JSON.stringify(data?.promptFeedback || {}).slice(0, 200));
  } catch (e) {
    console.warn("[verify] gemini fetch threw:", String(e && e.message || e));
  }
  if (!text && runwareAvailable(env)) {
    try {
      const r = await runwareGenerate(env, [{ text: prompt }, { inline_data: { mime_type: mime || "image/jpeg", data: imageB64 } }],
        { model: env.VERIFY_RUNWARE_MODEL || ACCURATE_MODEL, temperature: 0, maxTokens: 1024, json: true, timeoutMs: 20000 });
      const c = r.data && r.data.candidates && r.data.candidates[0];
      text = (c && c.content && c.content.parts && c.content.parts[0] && c.content.parts[0].text) || "";
      httpOk = r.status < 400 && !!text;
      if (!text) console.warn("[verify] runware HTTP", r.status, "empty text");
    } catch (e) { console.warn("[verify] runware threw:", String(e && e.message || e)); }
  }
  console.log("[verify] gemini raw text:", String(text).slice(0, 400));
  let p; try { p = JSON.parse(text); } catch (e) { const m = text.match(/\{[\s\S]*\}/); p = m ? (function(){ try { return JSON.parse(m[0]); } catch (_) { return {}; } })() : {}; }
  return {
    regNo: String(p.registration_number || "").trim(),   // "" in id mode
    name: String(p.full_name || "").trim(),
    council: String(p.state_medical_council || "").trim(),
    year: String(p.year || p.years || "").trim(),
    institution: String(p.institution || "").trim(),   // trainee mode only
    course: String(p.course || "").trim(),             // trainee mode only
    looksValid: p.looks_valid !== false,
    confidence: typeof p.confidence === "number" ? p.confidence : 0,
    httpOk: httpOk,
  };
}

// ── Live NMC cross-check ──────────────────────────────────────────────────────
// The matching rules (which numbers to ask for, whether a row is this doctor) are pure and live in
// ../_verify_match.js, where they are unit-tested. This file only does the I/O around them.
// `body` is the searchDoctor payload: { registrationNo } or { name }. Throws when the service is
// down (non-2xx / timeout) so the caller can tell "down" from "answered empty".
async function nmcLookup(body) {
  // NMC's new register search (functions/api/_nmc.js nmcQuery); throws when it cannot be asked.
  return nmcQuery(body && body.registrationNo ? { regNo: body.registrationNo } : { name: normName((body && body.name) || "") });
}

// Offline fallback: the NMC register mirrored in Cloudflare D1 (binding: stewardmd_nmc).
// Queried by reg-number "core" (digit group), returning rows shaped like the NMC API so the
// same match logic applies. Returns null if D1 isn't bound (→ caller routes to manual review).
async function d1Lookup(env, core) {
  const db = env.stewardmd_nmc;
  if (!db || !core) return null;
  try {
    const rs = await db.prepare("SELECT reg_no, name, council FROM doctors WHERE reg_core = ? LIMIT 25").bind(core).all();
    const rows = (rs && rs.results) || [];
    return rows.map((r) => ({ registrationNo: r.reg_no, firstName: r.name, smcName: r.council }));
  } catch (e) { console.warn("[verify] d1 error:", String((e && e.message) || e)); return null; }
}
async function d1LookupByName(env, word) {
  const db = env.stewardmd_nmc;
  if (!db || !word) return null;
  try {
    const rs = await db.prepare("SELECT reg_no, name, council FROM doctors WHERE name LIKE ? LIMIT 50").bind("%" + word + "%").all();
    return ((rs && rs.results) || []).map((r) => ({ registrationNo: r.reg_no, firstName: r.name, smcName: r.council }));
  } catch (e) { console.warn("[verify] d1 name error:", String((e && e.message) || e)); return null; }
}

/* Ask the register for the doctor by number. THE FIX for "1 in 10 auto-verify":
 *  - the live register is asked for the digit CORE first ("112487"), the printed form last
 *    ("APMC/FMR/112487/2015") - it was only ever asked the printed form, and answered empty;
 *  - an EMPTY answer is no longer final: the offline D1 mirror is consulted whenever the live
 *    register did not recognise the number, not only when it was down.
 * Returns { records, source, queries, nmcDown, unavailable }. `unavailable` is true only when
 * NOTHING could be asked (live register down AND no offline mirror bound). */
async function registerLookup(env, effReg) {
  const queries = nmcQueriesFor(effReg);
  const out = { records: [], source: "nmc", queries, nmcDown: false, unavailable: false };
  for (const q of queries) {
    try {
      const rows = await nmcLookup({ registrationNo: q });
      if (rows.length) { out.records = rows; return out; }
    } catch (e) {
      out.nmcDown = true;
      console.warn("[verify] NMC unreachable on", q, "→ offline D1 fallback:", String((e && e.message) || e));
      break;
    }
  }
  let d1Bound = true;
  for (const c of regCandidates(effReg)) {
    if (c.length < 3) continue;
    const rows = await d1Lookup(env, c);
    if (rows === null) { d1Bound = false; break; }
    if (rows.length) { out.records = rows; out.source = "offline"; return out; }
  }
  if (out.nmcDown) { out.source = "offline"; out.unavailable = !d1Bound; }
  return out;
}
/* Name-only fallback (VERIFY_NAME_ONLY_MATCH=1): the number could not be read, the name could. The
 * decision of whether ONE row is enough lives in uniqueNameMatch(); this only fetches candidates. */
function nameOnlyEnabled(env) { return String((env && env.VERIFY_NAME_ONLY_MATCH) || "") === "1"; }
async function registerLookupByName(env, name) {
  const out = { records: [], source: "nmc", queries: ["name:" + name], nmcDown: false, unavailable: false };
  try { out.records = await nmcLookup({ name }); return out; }
  catch (e) { out.nmcDown = true; console.warn("[verify] NMC unreachable on name → offline D1:", String((e && e.message) || e)); }
  const word = normName(name).split(" ").filter((t) => t.length >= 3).sort((a, b) => b.length - a.length)[0] || "";
  const rows = await d1LookupByName(env, word);
  if (rows === null) { out.unavailable = true; out.source = "offline"; return out; }
  out.records = rows; out.source = "offline";
  return out;
}

// ── Resend — manual-review email ──────────────────────────────────────────────
// HMAC-sign an email action link so the owner can approve/block from the inbox with a
// single click, without exposing the admin token. Verified by /api/verifications/action.
async function signAction(secret, uid, action) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(uid + "|" + action)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

// auto: reasons for doubt on an account the three tests ALREADY verified (owner, 2026-10-09). The email
// then says so and carries one button, Revoke, instead of Approve / Block.
async function emailSupport(env, { uid, email, extracted, reason, imageB64, mime, attach, regNo, role, contact, auto }) {
  const trainee = isTraineeVerifyRole(role);
  if (!env.RESEND_API_KEY) return;
  const support = env.SUPPORT_EMAIL || "support@stewardmd.in";
  const from = env.FROM_EMAIL || "StewardMD Verify <verify@stewardmd.in>";
  const origin = env.APP_ORIGIN || "https://stewardmd.in";
  const ext = (mime && mime.includes("png")) ? "png" : (mime && mime.includes("pdf")) ? "pdf" : "jpg";
  const regForAction = regNo || extracted.regNo || "";

  // One-click action buttons (signed). Absent if no admin secret configured.
  let buttons = "<p>To approve: set custom claim verified:true for this UID.</p>";
  if (env.VERIFY_ADMIN_TOKEN) {
    const reg = encodeURIComponent(regForAction);
    const approveSig = await signAction(env.VERIFY_ADMIN_TOKEN, uid, "approve");
    const rejectSig  = await signAction(env.VERIFY_ADMIN_TOKEN, uid, "reject");
    const approveUrl = `${origin}/api/verifications/action?uid=${encodeURIComponent(uid)}&do=approve&reg=${reg}&sig=${approveSig}`;
    const rejectUrl  = `${origin}/api/verifications/action?uid=${encodeURIComponent(uid)}&do=reject&sig=${rejectSig}`;
    buttons = auto ? (
      `<p style="margin:18px 0"><a href="${rejectUrl}" style="background:#dc2626;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font:700 14px system-ui">Revoke verification</a></p>` +
      `<p style="font:400 12px system-ui;color:#64748b">Already verified and using StewardMD. Do nothing to keep it. Revoke removes the verification and blocks access until they upload a valid document again.</p>`) :
      `<p style="margin:18px 0">` +
      `<a href="${approveUrl}" style="background:#15803d;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font:700 14px system-ui;margin-right:10px">✓ Verify &amp; grant access</a>` +
      `<a href="${rejectUrl}" style="background:#dc2626;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font:700 14px system-ui">✕ Block until re-upload</a>` +
      `</p><p style="font:400 12px system-ui;color:#64748b">` + (trainee
        ? `Approve: marks this ${role} as a reviewed trainee (full access, the prescription pad stays locked). Block: revokes access until they re-verify.`
        : `Approve: sets the doctor verified (full access incl. prescriptions). Block: revokes access until they re-verify.`) + `</p>`;
  }

  // ID-path submissions are handled ephemerally: the identity document is NEVER attached or
  // stored — only the extracted name + the reg number the doctor typed are shown.
  const idNote = attach ? "" : `<p style="font:400 12px system-ui;color:#b45309">Identity document not attached (ephemeral — never stored, per privacy policy).</p>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(Object.assign({
      from, to: [support],
      // A name beats a privaterelay address in the inbox list: the subject is what the owner scans.
      // One line, bounded: the profile name is user-typed, and a newline would fail the whole send.
      subject: auto ? `[StewardMD] Auto-verified, please check: ${String(regForAction || (contact && contact.name) || extracted.name || email || "unknown").replace(/\s+/g, " ").trim().slice(0, 80)}` : `[StewardMD] Manual verification — ${String(regForAction || (contact && contact.name) || extracted.name || email || "unknown").replace(/\s+/g, " ").trim().slice(0, 80)} (${reason})`,
      // Every value is escaped: the name and council are read off a user-supplied image.
      html:
        (auto
          ? `<h2>Auto-verified, please check</h2><p>This ${escHtml(role || "doctor")} passed one of the three checks and is already verified. Revoke it below if it looks wrong or duplicated.</p><ul>` + auto.map((d) => `<li>${escHtml(d)}</li>`).join("") + `</ul>`
          : `<h2>Doctor verification needs manual review</h2><p><b>Reason:</b> ${escHtml(reason)}</p>`) +
        `<table cellpadding="6"><tr><td><b>UID</b></td><td>${escHtml(uid)}</td></tr>` +
        `<tr><td><b>Sign-in email</b></td><td>${escHtml(email)}</td></tr>` +
        `<tr><td><b>Role</b></td><td>${escHtml(role || "doctor")}</td></tr>` +
        `<tr><td><b>Reg no</b></td><td>${escHtml(regForAction || "—")}</td></tr>` +
        `<tr><td><b>Name read</b></td><td>${escHtml(extracted.name || "—")}</td></tr>` +
        (extracted.institution ? `<tr><td><b>College read</b></td><td>${escHtml([extracted.institution, extracted.course, extracted.year].filter(Boolean).join(" · "))}</td></tr>` : "") +
        `<tr><td><b>Council</b></td><td>${escHtml(extracted.council || "—")}</td></tr>` +
        `<tr><td><b>Confidence</b></td><td>${escHtml(extracted.confidence)}</td></tr></table>` +
        (contact ? contactHtml(contact) : "") +
        idNote + buttons,
    }, attach ? { attachments: [{ filename: `cert-${uid}.${ext}`, content: imageB64 }] } : {})),
  });
  if (!res.ok) console.warn("[verify] resend(support) failed:", await res.text());
}

// "Your account is verified" email to the doctor now lives in ../_email.js
// (branded template, from noreply@stewardmd.in) and is imported above.

// ── Entry ─────────────────────────────────────────────────────────────────────
export async function onRequest(context) {
  const { request, env } = context;
  try { await warmTrialMode(env); } catch (e) {}   // TRIAL_ONCE_ON is a live KV flag
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  // GET → the caller's own verification status (for the account panel).
  if (request.method === "GET") {
    const tok = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const uid = await verifyFirebaseToken(tok, env);
    if (!uid) return json({ error: "auth_failed" }, 401);
    const store = kv(env);
    let rec = null;
    try { if (store) rec = await store.get(doctorKey(uid), "json"); } catch (e) {}
    if (rec) {
      /* This endpoint answers from the KV record; every Pro gate reads the Firebase claim. When the
       * two disagreed the doctor saw "Your account is verified" here and "needs a verified
       * registration" on every feature, at the same moment. Heal it while they are on the screen. */
      // Never for a student/intern record: healing re-asserts verified:true, the prescribing claim.
      // Records approved before 2026-09-26 may say status "verified" with role intern/student; they
      // are left for the owner to review (GET /api/verifications/legacy-trainees), not healed.
      if (!isTraineeVerifyRole(rec.role)) {
        try {
          const r = await reconcileVerifiedClaim(env, uid);
          if (r.healed) { try { await clearBudgetCache(env, uid); } catch (e) {} }
        } catch (e) {}
      }
      const st = rec.status || (rec.verified ? "verified" : "unverified");
      return json({
      status: st,
      role: rec.role || "",
      // "May this account prescribe", answered by the server so no client has to infer it from
      // status. Only a registered doctor/resident record; a trainee never.
      canPrescribe: st === "verified" && !isTraineeVerifyRole(rec.role),
      regNo: st === "trainee_verified" ? "" : (rec.regNo || rec.extractedRegNo || ""), name: rec.name || "",
      council: rec.council || "", verifiedAt: rec.verifiedAt || "", reason: rec.reason || "",
      provisionalUntil: rec.provisionalUntil || "",
      });
    }
    return json({ status: "unverified" });
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  for (const k of ["GEMINI_API_KEY", "FIREBASE_SERVICE_ACCOUNT"]) {
    if (!env[k]) return json({ error: "server_misconfigured", detail: `${k} missing` }, 500);
  }
  const store = kv(env);

  let body; try { body = await request.json(); } catch (e) { return json({ error: "bad_json" }, 400); }
  const idToken  = body.idToken || (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const imageB64 = String(body.image || "").replace(/^data:[^;]+;base64,/, "");
  const mime     = body.mime || "image/jpeg";
  const typedReg = String(body.regNo || "").trim();   // present ⇒ ID mode
  const idMode   = !!typedReg;
  // doctor | resident | intern | student. Unknown -> doctor (the historical default).
  const role     = normalizeVerifyRole(body.role);
  if (!idToken)  return json({ error: "missing_id_token" }, 401);

  // "Skip for now" — grant one 7-day provisional trial per account (no certificate, no
  // verified claim → the prescription generator stays locked). One trial only.
  if (body.trial === true) {
    const tuid = await verifyFirebaseToken(idToken, env);
    if (!tuid) return json({ error: "auth_failed" }, 401);
    let rec = null;
    try { if (store) rec = await store.get(doctorKey(tuid), "json"); } catch (e) {}
    // Not a Pro door: this is the FREE plan while unverified (no claim is written), so the one-trial
    // ledger deliberately does not gate it. A second person on a shared phone keeps the free plan.
    const decision = decideTrial(rec, Date.now(), TRIAL_DAYS);
    if (decision.grant && store) {
      const email = decodePayload(idToken).email || (rec && rec.email) || "";
      const updated = { ...(rec || {}), uid: tuid, email,
        // Don't clobber a genuine "pending" review — just mark the trial consumed.
        status: (rec && rec.status === "pending") ? "pending" : "trial",
        trialStartedAt: new Date().toISOString(), trialUsed: true,
        provisionalUntil: decision.provisionalUntil, updatedAt: new Date().toISOString() };
      try { await store.put(doctorKey(tuid), JSON.stringify(updated)); } catch (e) {}
    }
    const { grant, ...resp } = decision;   // `grant` is internal only
    return json(resp);
  }

  if (!imageB64) return json({ error: "missing_image" }, 400);

  // 1. authenticate (reuse shared verifier)
  const uid = await verifyFirebaseToken(idToken, env);
  if (!uid) return json({ error: "auth_failed" }, 401);
  const email = decodePayload(idToken).email || "";

  // 2. Gemini extraction — certificate (reg+name) or ID (name only)
  let ex; try { ex = await geminiExtract(env, imageB64, mime, idMode ? "id" : isTraineeVerifyRole(role) ? "trainee" : "cert"); }
  catch (e) { ex = { regNo: "", name: "", council: "", year: "", looksValid: false, confidence: 0, httpOk: false }; }
  const effReg = idMode ? typedReg : ex.regNo;   // reg used for the NMC lookup
  console.log("[verify] uid", uid, "mode:", idMode ? "id" : isTraineeVerifyRole(role) ? "trainee" : "cert", "extracted:", JSON.stringify({ hasReg: !!ex.regNo, hasName: !!ex.name, looksValid: ex.looksValid, confidence: ex.confidence, httpOk: ex.httpOk }));

  // Provisional access: on manual review the doctor still gets in for 7 days, but the
  // prescription generator stays locked (no verified claim) until approved.
  const PROVISIONAL_DAYS = 7;
  // What the register was asked and what it said, kept on the record so the owner's review queue
  // (and the next person debugging "why was this one manual?") can see it without re-running it.
  let lookupDiag = null;
  const toManual = async (reason) => {
    console.log("[verify] uid", uid, "→ MANUAL:", reason);
    let provisionalUntil = new Date(Date.now() + PROVISIONAL_DAYS * 86400000).toISOString();
    // Store the uploaded proof to R2 so the owner's review dashboard can display it. Retained ONLY
    // until the owner approves/rejects (verifications endpoint deletes it then) — bounds sensitive-ID
    // (incl. Aadhaar) retention to the review window.
    let photoKey = "";
    try {
      if (env.FOLLOWCARE_R2 && imageB64) {
        photoKey = "verify/" + uid;
        const bin = atob(imageB64); const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        await env.FOLLOWCARE_R2.put(photoKey, bytes, { httpMetadata: { contentType: mime } });
      }
    } catch (e) { photoKey = ""; }
    // Owner decision 2026-08-27: full access WHILE PENDING, so review latency is never an outage
    // for someone who did everything right. The claim is what _entitlement.js accessState() reads.
    // Once per doctor (TRIAL_ONCE_ON): no pending access for a registration number that already
    // belongs to another account, nor for a reg / phone / device that already had a free week. The
    // review still goes to the owner; only the free access while waiting is withheld. A TYPED reg is
    // checked but never recorded, so nobody can poison the ledger with someone else's number.
    let trialFps = [], pendingOk = true;
    if (trialOnceMode(env) !== "off") {
      if (trialOnceMode(env) === "on" && store && effReg) {
        try { const owner = await store.get(regKey(effReg)); if (owner && owner !== uid) pendingOk = false; } catch (e) {}
      }
      const g = await gateTrial(env, uid, { regNo: effReg, ...(await trialSignals(env, uid, request)) }, { door: "pending", noConsume: ["reg"], consume: pendingOk });
      trialFps = (g.fps || []).filter((f) => f.kind !== "reg");
      if (!g.grant) pendingOk = false;
      // A re-upload must not restart the pending week: it runs from this account's first grant.
      if (pendingOk && trialOnceMode(env) === "on") {
        const first = await firstGrantAt(store, uid);
        if (first) provisionalUntil = new Date(first + PROVISIONAL_DAYS * 86400000).toISOString();
      }
    }
    if (!pendingOk) provisionalUntil = "";
    if (pendingOk) { try { await mergeUserClaims(env, uid, { provUntil: Date.parse(provisionalUntil) }); } catch (e) {} }
    else { try { await mergeUserClaims(env, uid, { trialDenied: Date.now(), provUntil: null }); } catch (e) {} }
    try { if (store) await store.put(doctorKey(uid), JSON.stringify({
      uid, email, status: "pending", reason, role,
      extractedRegNo: effReg, extractedName: ex.name, council: ex.council || "",
      extractedInstitution: ex.institution || "",
      confidence: (ex && typeof ex.confidence === "number") ? ex.confidence : null,
      via: idMode ? "id" : "cert", photoKey, photoMime: mime, lookup: lookupDiag,
      provisionalUntil, trialFps, updatedAt: new Date().toISOString(),
    })); } catch (e) {}
    // Name, mobile and real email from the profile / lifecycle record, so an Apple Hide My Email
    // account with nothing read off its card still names someone the owner can contact.
    let contact = null;
    try { contact = await gatherReviewContact(env, uid, { email, token: decodePayload(idToken) }); } catch (e) {}
    try { await emailSupport(env, { uid, email, extracted: ex, reason, imageB64, mime, attach: !idMode, regNo: effReg, role, contact }); } catch (e) {}
    return json({ status: "pending_review", reason, provisionalUntil, provisionalDays: pendingOk ? PROVISIONAL_DAYS : 0, ...(pendingOk ? {} : { trialUsed: true }) });
  };

  // ── Three tests, any one passes (owner, 2026-10-09) ───────────────────────────────────────────
  //   1. register: the number AND the name agree            -> verified, no email
  //   2. register: a row carries the exact full name read    -> verified; >1 such row: owner emailed
  //   3. the document reading itself, confidence above 0.7   -> verified; owner emailed to revoke if wrong
  // One account per registration number on every path. Kill switches: VERIFY_NAME_FALLBACK=0 (test 2),
  // VERIFY_DOC_ACCEPT=0 (test 3). Nothing here can reject: a total miss still goes to manual review.
  const docOn = String(env.VERIFY_DOC_ACCEPT || "") !== "0";
  const nameOn = String(env.VERIFY_NAME_FALLBACK || "") !== "0";
  const conf = (ex && typeof ex.confidence === "number") ? ex.confidence : null;

  // Students and interns hold no registration, so only the document test applies: their college or
  // internship ID read clearly is accepted as a REVIEWED TRAINEE (full access, never prescribes), and the
  // owner is emailed to revoke if it looks wrong. Anything less clear goes to manual review as before.
  if (isTraineeVerifyRole(role)) {
    if (!(docOn && ex.looksValid !== false && ex.name && docReadAccepts(conf) && store)) return toManual(role === "student" ? "medical_student_id" : "intern_id");
    try { await store.put(doctorKey(uid), JSON.stringify({ uid, email, status: "pending", role, extractedName: ex.name, name: ex.name,
      extractedInstitution: ex.institution || "", confidence: conf, via: "cert", updatedAt: new Date().toISOString() })); } catch (e) {}
    let d; try { d = await doApprove(store, env, uid, "", null, role); } catch (e) { return toManual(role === "student" ? "medical_student_id" : "intern_id"); }
    try { d.approvedBy = "auto-document"; await store.put(doctorKey(uid), JSON.stringify(d)); } catch (e) {}
    let contact = null; try { contact = await gatherReviewContact(env, uid, { email, token: decodePayload(idToken) }); } catch (e) {}
    try { await emailSupport(env, { uid, email, extracted: ex, reason: "auto_trainee_document", imageB64, mime, attach: true, regNo: "", role, contact,
      auto: ["Accepted on the ID card reading alone (confidence " + conf + "). A " + role + " ID cannot be checked against a register."] }); } catch (e) {}
    console.log("[verify] uid", uid, "→ TRAINEE VERIFIED (document, " + role + ", conf " + conf + ")");
    return json({ status: "trainee_verified", role, name: ex.name });
  }

  if (ex.looksValid === false) return toManual(idMode ? "not_an_id" : "not_a_certificate");
  if (!ex.name)  return toManual("no_name_read");

  let match = null, source = "nmc", how = "";
  const doubts = [];
  lookupDiag = { };
  // Test 1: the number on the document (or the one typed in ID mode), name agreeing.
  if (effReg) {
    const lk = await registerLookup(env, effReg);
    source = lk.source;
    lookupDiag = { queries: lk.queries, source: lk.source, records: lk.records.length, nmcDown: lk.nmcDown };
    if (!lk.unavailable) match = pickMatch(lk.records, effReg, ex.name, ex.council);
    if (match) how = "number";
    console.log("[verify] uid", uid, "number test:", source, "records:", lk.records.length, "match:", match ? "yes" : "NONE");
  }
  // Test 2: any register row carrying the exact full name read off the certificate or the photo ID.
  if (!match && nameOn) {
    const ln = await registerLookupByName(env, ex.name);
    const rows = ln.unavailable ? [] : nameMatches(ln.records, ex.name);
    lookupDiag.nameTest = { source: ln.source, records: ln.records.length, matched: rows.length };
    console.log("[verify] uid", uid, "name test:", ln.source, "records:", ln.records.length, "exact-name rows:", rows.length);
    if (rows.length) {
      // Several namesakes: the one from the council printed on the document, else the one whose number
      // was printed, else the first; and the owner gets the email.
      match = (ex.council && rows.find((r) => councilAgrees(ex.council, r.smcName))) || (effReg && rows.find((r) => regAgrees(r.registrationNo, effReg))) || rows[0];
      source = ln.source + "-name"; how = "name";
      if (rows.length > 1) doubts.push(rows.length + " doctors on the register carry this exact name; matched " + (match.registrationNo || "") + " (" + (match.smcName || "") + ").");
      if (ln.records.truncated || ln.source !== "nmc") doubts.push("The name was checked on " + (ln.source !== "nmc" ? "the offline copy of the register" : "a partial register answer") + ", so a namesake could be missing.");
      if (effReg && !regAgrees(match.registrationNo, effReg)) doubts.push("The number on the document (" + effReg + ") is not the register's number for this name (" + match.registrationNo + ").");
    }
  }
  // Test 3: the certificate reading itself. Certificate mode only (a photo ID proves a name, not a
  // registration), and a registration number must have been read, for one account per number.
  // Owner 2026-12-09: a doctor becomes a verified prescriber only on a register match. The certificate
  // reading alone now goes to manual review (owner emailed with the photo) unless VERIFY_DOC_ACCEPT_DOCTOR=1.
  const docDoctorOn = docOn && String(env.VERIFY_DOC_ACCEPT_DOCTOR || "") === "1";
  if (!match && docDoctorOn && !idMode && effReg && docReadAccepts(conf)) {
    match = { registrationNo: effReg, firstName: ex.name, smcName: ex.council || "" };
    source = "document"; how = "document";
    doubts.push("Not found on the register by number or name; accepted on the certificate reading alone (confidence " + conf + ").");
  }
  if (!match) return toManual(effReg ? (source === "offline" ? "no_offline_match" : "no_nmc_match") : "no_reg_number");

  // A register match still needs a readable document: confidence is a floor there, not the verdict.
  if (how !== "document" && !autoVerifyOk(ex.confidence)) return toManual("low_confidence_review");

  // 4. one reg no = one account (KV read-then-write; verification is rare)
  if (store) {
    const existing = await store.get(regKey(match.registrationNo));
    if (existing && existing !== uid) {
      return json({ status: "rejected", reason: "registration_already_claimed" }, 409);
    }
  }

  // 5. set the verified claim + persist + role (see completeAutoVerify)
  let done;
  try {
    done = await completeAutoVerify(env, store, {
      uid, email, role, match, source, idMode, effReg, lookupDiag,
      confidence: conf,
      signals: await trialSignals(env, uid, request),
    });
  } catch (e) { try { console.warn("[verify] claim_write_failed"); } catch (x) {} return json({ error: "claim_write_failed" }, 500); }
  console.log("[verify] uid", uid, "→ VERIFIED (" + source + "/" + (idMode ? "id" : "cert") + ", test " + how + ", role " + role + ")" + (doubts.length ? " doubtful" : ""));

  // Less certain passes: the doctor is in, and the owner gets the document with a one-click revoke.
  if (doubts.length) {
    try { if (store) { const r = (await store.get(doctorKey(uid), "json")) || {}; r.autoBy = how; r.doubts = doubts; await store.put(doctorKey(uid), JSON.stringify(r)); } } catch (e) {}
    let contact = null; try { contact = await gatherReviewContact(env, uid, { email, token: decodePayload(idToken) }); } catch (e) {}
    try { await emailSupport(env, { uid, email, extracted: ex, reason: "auto_" + how, imageB64, mime, attach: !idMode, regNo: match.registrationNo, role, contact, auto: doubts }); } catch (e) {}
  }

  return json({ status: "verified", role: done.role, regNo: done.regNo, name: done.name, council: done.council });
}
