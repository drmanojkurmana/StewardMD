/* StewardMD — Admin: doctor verifications (Cloudflare Pages Function)
 * ---------------------------------------------------------------------------
 * DEPLOY PATH:  functions/api/verifications/[[path]].js  ->  /api/verifications/*
 *
 * Owner-only management of doctor verifications (the admin/verifications.html UI).
 * Token-gated exactly like functions/api/updates (X-Admin-Token vs a Pages secret).
 *
 *   GET  /api/verifications?status=pending|verified|trainee_verified|all  → list records
 *   GET  /api/verifications/legacy-trainees                → DRY RUN: students/interns that an
 *                                                           older approval gave verified:true
 *   POST /api/verifications/approve  {uid, regNo, role?}   → approve BY ROLE (see doApprove)
 *   POST /api/verifications/reject   {uid, reason}         → mark rejected
 *   GET  /api/verifications/action   (signed email link)   → confirm page only, changes nothing
 *   POST /api/verifications/action   (signed email link)   → approve/reject from the confirm page
 *
 * Storage: reuses CASES_KV / GHIS_KV, keys "icu:doctor:<uid>" (written by verify-doctor).
 * Secret:  VERIFY_ADMIN_TOKEN
 * ---------------------------------------------------------------------------
 */
import { mergeUserClaims, getUserClaims } from "../../_fbadmin.js";
import { weekPatch, trialOnceMode, backfillLedger, warmTrialMode } from "../../_trial_ledger.js";
import { clearBudgetCache } from "../../_aibudget.js";
import { emailVerified, emailTraineeVerified, emailFailed } from "../../_email.js";
import { markVerified, sendProUpsellOnce, getLifecycle } from "../../_lifecycle.js";
import { verifyFirebaseToken } from "../../_fbauth.js";
import { normalizeVerifyRole, isTraineeVerifyRole, recordVerifiedRole } from "../../_entitlement.js";
import { actionSigOK as verifyActionSig } from "../../_verify_action.js";

// Owners who may manage verifications (by Google account email). Override via env.OWNER_EMAILS
// (comma-separated). Kept in sync with the intent of the app's team allowlist.
// Kept in step with functions/_adminauth.js: stewardmd.in@gmail.com is a CUSTOMER account, not a
// platform owner, so it must not be able to approve doctors' NMC verifications either.
const OWNER_EMAILS_DEFAULT = ["drmanojkurmana@gmail.com", "mkkmanojkumar0@gmail.com", "kdiwakar45@gmail.com"];
function ownerEmails(env) {
  return (env.OWNER_EMAILS ? String(env.OWNER_EMAILS).split(",") : OWNER_EMAILS_DEFAULT)
    .map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function emailFromToken(idToken) {
  try {
    const p = String(idToken).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return String(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), (c) => c.charCodeAt(0)))).email || "").toLowerCase();
  } catch (e) { return ""; }
}

function kv(env) { return env.CASES_KV || env.GHIS_KV || null; }
const DOCTOR_PREFIX = "icu:doctor:";
const doctorKey = (uid) => DOCTOR_PREFIX + uid;
const regKey = (reg) => "icu:reg:" + String(reg).replace(/[^A-Za-z0-9]/g, "_").toUpperCase();

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

// Legacy admin-token check (kept as a fallback) → true/false, or null when not configured.
function tokenOK(request, env) {
  const want = env.VERIFY_ADMIN_TOKEN || "";
  if (!want) return null;
  const got = request.headers.get("X-Admin-Token") || "";
  if (got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return d === 0;
}

// Authorised = an OWNER signed in with Google (Authorization: Bearer <Firebase ID token>,
// email in the owner allowlist), OR the legacy admin token. Returns
// { ok, who } — who is the email/'token' for logging, or "" if unauthorised.
async function authOK(request, env) {
  const bearer = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (bearer) {
    const uid = await verifyFirebaseToken(bearer, env);
    if (uid) {
      const email = emailFromToken(bearer);
      if (email && ownerEmails(env).indexOf(email) > -1) return { ok: true, who: email };
      return { ok: false, who: email || "signed-in" };  // valid Google user but not an owner
    }
  }
  if (tokenOK(request, env) === true) return { ok: true, who: "token" };
  return { ok: false, who: "" };
}

// Email action links: HMAC over uid|action|reg|exp with VERIFY_ADMIN_TOKEN, verified by
// _verify_action.js (shared with the signer in verify-doctor.js so the two cannot drift).
// The emailed GET only opens a confirm page; the approve/reject fires on that page's POST,
// so inbox link scanners and prefetchers can never trigger an action.
function escHtml(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const EXPIRED_PAGE = () => htmlPage("Link expired", "This link has expired. Nothing was changed. Open the admin console and act there instead.");
async function actionSigOK(env, uid, action, reg, exp, sig) {
  return verifyActionSig(env.VERIFY_ADMIN_TOKEN || "", uid, action, reg, exp, sig);
}

/* Approve BY ROLE (audit 2026-09-26, vault/Role-Tiers.md section 6, finding 3).
 *   doctor / resident  full NMC/SMC registration -> claim verified:true (may prescribe) + regNo,
 *                      the reg index, and the "you are verified, prescriptions unlocked" email.
 *   intern / student   no full registration      -> claim traineeVerified:true, verified CLEARED,
 *                      no regNo claim, no reg index (a college ID is not a registration number),
 *                      and no "prescriptions unlocked" email. Full access and the free week still
 *                      apply (_entitlement.js accessState), the Rx pad refuses them.
 * Both: verifiedAt starts the free week, provUntil is cleared (the review is over), and the role is
 * written to entitlements/{uid}.role (best-effort, never fails the approval).
 * `roleOverride` lets the owner correct the role on review (a legacy "Intern / Resident" record that
 * is really a PG resident). deps: { mergeUserClaims, recordVerifiedRole, clearBudgetCache,
 * emailVerified, markVerified, sendProUpsellOnce, getEntitlement, writeEntitlement }. */
export class RegClaimedError extends Error { constructor(owner) { super("registration_already_claimed"); this.owner = owner; } }

// opts: { force } transfers a registration another account holds (TRIAL_ONCE_ON, see below).
export async function doApprove(store, env, uid, regNo, deps, roleOverride, opts) {
  deps = deps || {};
  const merge = deps.mergeUserClaims || mergeUserClaims;
  const rec = (await store.get(doctorKey(uid), "json")) || { uid };
  const role = normalizeVerifyRole(roleOverride || rec.role);
  const trainee = isTraineeVerifyRole(role);
  const reg = String(regNo || rec.regNo || rec.extractedRegNo || "").trim();
  const now = Date.now();
  const once = trialOnceMode(env);
  // One reg no = one account (TRIAL_ONCE_ON). Approving a number another account already holds used to
  // move it silently and start a second free week; now the owner is told, and must pass force to
  // transfer (a doctor who lost their old sign-in). Trainees hold a college ID, not a registration.
  if (!trainee && once === "on" && reg && !(opts && opts.force)) {
    const owner = await store.get(regKey(reg));
    if (owner && owner !== uid) throw new RegClaimedError(owner);
  }
  // verifiedAt starts the free Pro week; TRIAL_ONCE_ON makes it once per doctor (_trial_ledger.js
  // weekPatch) and never restarts it for the same account.
  let week = { verifiedAt: now };
  if (once !== "off") {
    let claims = {}; try { claims = (await (deps.getUserClaims || getUserClaims)(env, uid)) || {}; } catch (e) {}
    let phone = ""; try { const lc = await (deps.getLifecycle || getLifecycle)(env, uid); if (lc && lc.phoneVerifiedAt) phone = lc.phone || ""; } catch (e) {}
    week = await (deps.weekPatch || weekPatch)(env, uid, claims, { regNo: trainee ? "" : reg, phone }, { door: "approve", store, extraFps: rec.trialFps || [] });
  }
  if (trainee) {
    // verified:null DELETES the claim (mergeClaims), which also withdraws it from anyone re-approved
    // as a trainee after an older approval had wrongly granted it.
    await merge(env, uid, { verified: null, traineeVerified: true, provUntil: null, regNo: null, ...week });
  } else {
    await merge(env, uid, { verified: true, traineeVerified: null, provUntil: null, regNo: reg, ...week });   // merge: keep any existing pro claim
  }
  try { await (deps.clearBudgetCache || clearBudgetCache)(env, uid); } catch (e) {}   // tier changed; the cap is cached ~26h
  try { if (rec.photoKey && env.FOLLOWCARE_R2) await env.FOLLOWCARE_R2.delete(rec.photoKey); } catch (e) {}   // purge the review photo on decision
  const updated = trainee
    ? { ...rec, uid, role, status: "trainee_verified", verified: false, traineeVerified: true, regNo: "", idNo: reg, photoKey: "", approvedBy: "admin", verifiedAt: new Date(now).toISOString() }
    : { ...rec, uid, role, status: "verified", verified: true, traineeVerified: false, regNo: reg, photoKey: "", approvedBy: "admin", verifiedAt: new Date(now).toISOString() };
  await store.put(doctorKey(uid), JSON.stringify(updated));
  if (reg && !trainee) { try { await store.put(regKey(reg), uid); } catch (e) {} }
  updated.roleWrite = await (deps.recordVerifiedRole || recordVerifiedRole)(env, uid, role, deps);   // never throws
  if (!trainee) {
    try { await (deps.emailVerified || emailVerified)(env, { email: rec.email, name: rec.name || rec.firstName, regNo: reg, council: rec.council }); } catch (e) {}
  } else {
    try { await (deps.emailTraineeVerified || emailTraineeVerified)(env, { email: rec.email, name: rec.name || rec.firstName, role }); } catch (e) {}
  }
  try {
    await (deps.markVerified || markVerified)(env, uid);
    await (deps.sendProUpsellOnce || sendProUpsellOnce)(env, uid, { email: rec.email, name: rec.name || rec.firstName });
  } catch (e) {}
  return updated;
}

/* DRY RUN, owner-only. Approvals before 2026-09-26 gave every role verified:true, so a student or
 * intern approved then can still prescribe. This LISTS those records for the owner to review; it
 * writes nothing and changes no claim. Legacy "intern" records came from the old "Intern / Resident"
 * choice, so some are genuine PG residents: the fix for each is a deliberate re-approval
 * (POST /approve with role "resident" or "intern"/"student"), never a bulk rewrite. */
export async function listLegacyTraineeVerified(store) {
  const out = [];
  let cursor, pages = 0;
  do {
    const page = await store.list({ prefix: DOCTOR_PREFIX, cursor });
    for (const k of page.keys) {
      const rec = await store.get(k.name, "json");
      if (!rec || !isTraineeVerifyRole(rec.role)) continue;
      const st = rec.status || (rec.verified ? "verified" : "unverified");
      if (st !== "verified" && rec.verified !== true) continue;
      out.push({ uid: rec.uid || k.name.slice(DOCTOR_PREFIX.length), email: rec.email || "", role: rec.role,
                 status: st, regNo: rec.regNo || rec.extractedRegNo || "", approvedBy: rec.approvedBy || "",
                 verifiedAt: rec.verifiedAt || "", reason: rec.reason || "" });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor && ++pages < 10);
  out.sort((a, b) => String(b.verifiedAt).localeCompare(String(a.verifiedAt)));
  return out;
}
export async function doReject(store, env, uid, reason) {
  const rec = (await store.get(doctorKey(uid), "json")) || { uid };
  // Clear the free-week start and any pending grant too, or a rejected account keeps Pro.
  try { await mergeUserClaims(env, uid, { verified: false, traineeVerified: null, verifiedAt: null, provUntil: null }); } catch (e) {}   // merge: revoke verified only, keep pro
  try { if (rec.photoKey && env.FOLLOWCARE_R2) await env.FOLLOWCARE_R2.delete(rec.photoKey); } catch (e) {}   // purge the review photo on decision
  // Clear provisional so the client gate forces a fresh upload.
  // A revoked account gives its registration number back, so the real doctor can verify with it
  // (owner, 2026-10-09: auto-verifications come with a revoke link "if I feel it's duplicated").
  try { const reg = rec.regNo || ""; if (reg && (await store.get(regKey(reg))) === uid) await store.delete(regKey(reg)); } catch (e) {}
  const updated = { ...rec, uid, status: "rejected", verified: false, provisionalUntil: "", photoKey: "", reason: String(reason || "rejected_by_admin"), updatedAt: new Date().toISOString() };
  await store.put(doctorKey(uid), JSON.stringify(updated));
  try { await emailFailed(env, { email: rec.email, name: rec.name || rec.firstName, reason: updated.reason }); } catch (e) {}
  return updated;
}
const htmlPage = (title, body) => new Response(
  `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font:500 16px system-ui;background:#0f1b24;color:#f6f7f5;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;text-align:center"><div style="max-width:440px;padding:28px"><h2 style="margin:0 0 10px">${title}</h2><p style="color:#9fb0bd;line-height:1.5">${body}</p></div>`,
  { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
);

async function listDoctors(store, statusFilter) {
  const out = [];
  let cursor, pages = 0;
  do {
    const page = await store.list({ prefix: DOCTOR_PREFIX, cursor });
    for (const k of page.keys) {
      const rec = await store.get(k.name, "json");
      if (!rec) continue;
      const st = rec.status || (rec.verified ? "verified" : "unverified");
      if (statusFilter === "all" || st === statusFilter) out.push({ ...rec, status: st });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor && ++pages < 10);
  // pending first, then newest
  out.sort((a, b) => {
    if (a.status === "pending" && b.status !== "pending") return -1;
    if (b.status === "pending" && a.status !== "pending") return 1;
    return String(b.updatedAt || b.verifiedAt || "").localeCompare(String(a.updatedAt || a.verifiedAt || ""));
  });
  return out;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const seg = Array.isArray(params.path) ? params.path.join("/") : (params.path || "");
  const method = request.method;
  const store = kv(env);
  try { await warmTrialMode(env); } catch (e) {}   // TRIAL_ONCE_ON is a live KV flag
  if (method === "OPTIONS") return new Response(null, { status: 204 });

  // ── Email action links (HMAC-signed uid|action|reg|exp — no admin token needed) ──
  // GET opens a confirm page and changes NOTHING (link scanners/prefetchers are harmless);
  // the confirm page's POST is what approves or rejects. Old-format links (no exp) and
  // expired/altered links are refused on both methods.
  if ((method === "GET" || method === "POST") && seg === "action") {
    if (!store) return htmlPage("Unavailable", "Storage is not configured.");
    const url = new URL(request.url);
    const p = url.searchParams;
    let uid = p.get("uid") || "", doWhat = p.get("do") || "", sig = p.get("sig") || "", reg = p.get("reg") || "", exp = p.get("exp") || "";
    if (method === "POST" && !sig) {   // the confirm form posts hidden fields, not a query string
      try { const form = await request.formData(); uid = String(form.get("uid") || uid); doWhat = String(form.get("do") || doWhat); sig = String(form.get("sig") || ""); reg = String(form.get("reg") || reg); exp = String(form.get("exp") || exp); } catch (e) {}
    }
    if (!exp) return EXPIRED_PAGE();   // links sent before expiry was signed in
    if (!(await actionSigOK(env, uid, doWhat, reg, exp, sig))) return htmlPage("Invalid or expired link", "This action link could not be verified. Nothing was changed. Open the admin console and act there instead.");
    if (doWhat !== "approve" && doWhat !== "reject") return htmlPage("Unknown action", "Nothing to do.");

    if (method === "GET") {
      const rec = (await store.get(doctorKey(uid), "json")) || {};
      const who = escHtml(rec.email || uid);
      const regRaw = reg || rec.regNo || rec.extractedRegNo || "";
      const roleShown = escHtml(rec.role || "doctor");
      const until = escHtml(new Date(Number(exp)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));
      const verb = doWhat === "approve"
        ? "Approve this account" + (regRaw ? " for registration " + regRaw : "")
        : "Block this account until the doctor uploads a valid certificate again";
      const hidden = [["uid", uid], ["do", doWhat], ["reg", reg], ["exp", exp], ["sig", sig]]
        .map(([k, v]) => `<input type="hidden" name="${k}" value="${escHtml(v)}">`).join("");
      const btnBg = doWhat === "approve" ? "#15803d" : "#dc2626";
      const btnLabel = doWhat === "approve" ? "Yes, approve" : "Yes, block";
      return htmlPage("Confirm verification action",
        `<p><b>${who}</b> (${roleShown})</p><p>${escHtml(verb)}.</p>` +
        `<p style="color:#9fb0bd">This link stops working after ${until}.</p>` +
        `<form method="post" action="/api/verifications/action">${hidden}` +
        `<button type="submit" style="background:${btnBg};color:#fff;border:0;padding:13px 26px;border-radius:10px;font:700 15px system-ui;cursor:pointer;min-height:44px">${btnLabel}</button></form>` +
        `<p style="color:#9fb0bd">Opening this link changed nothing. Only the button above acts.</p>`);
    }

    try {
      if (doWhat === "approve") {
        let d;
        try { d = await doApprove(store, env, uid, reg); }
        catch (e) { if (e instanceof RegClaimedError) return htmlPage("Registration already in use", "This registration number belongs to another account. Open the admin page to move it."); throw e; }
        if (d.status === "trainee_verified") return htmlPage("✓ " + escHtml(d.role === "student" ? "Student" : "Intern") + " approved", `${escHtml(d.email || uid)} now has full access. The prescription pad stays locked for a ${escHtml(d.role)}. They'll see it on next sign-in.`);
        return htmlPage("✓ Doctor verified", `${escHtml(d.email || uid)} now has full access${d.regNo ? " (" + escHtml(d.regNo) + ")" : ""}. They'll see it on next sign-in.`);
      }
      await doReject(store, env, uid);
      return htmlPage("Access blocked", "This account is blocked until the doctor uploads a valid certificate again.");
    } catch (e) { return htmlPage("Something went wrong", "Please try again in a moment."); }
  }

  const auth = await authOK(request, env);
  if (!auth.ok) return json({ error: "unauthorised", detail: auth.who ? "not an owner account" : "sign in as an owner" }, 401);
  if (!store) return json({ error: "no-store", detail: "CASES_KV/GHIS_KV not bound" }, 501);

  try {
    // Owner-gated: stream the uploaded proof photo for the review dashboard (no-store).
    if (method === "GET" && seg === "photo") {
      const url = new URL(request.url);
      const uid = String(url.searchParams.get("uid") || "").trim();
      if (!uid) return json({ error: "uid-required" }, 400);
      const rec = (await store.get(doctorKey(uid), "json")) || {};
      const key = rec.photoKey || ("verify/" + uid);
      if (!env.FOLLOWCARE_R2) return json({ error: "no-bucket" }, 501);
      const obj = await env.FOLLOWCARE_R2.get(key);
      if (!obj) return json({ error: "not-found" }, 404);
      return new Response(obj.body, { headers: {
        "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || rec.photoMime || "image/jpeg",
        "Cache-Control": "no-store",
      } });
    }

    if (method === "GET" && seg === "legacy-trainees") {
      const items = await listLegacyTraineeVerified(store);
      return json({ ok: true, dryRun: true, count: items.length, items,
        note: "Nothing was changed. Review each account and re-approve it with the correct role (POST /api/verifications/approve {uid, role})." });
    }

    if (method === "GET") {
      const url = new URL(request.url);
      const status = url.searchParams.get("status") || "pending";
      return json({ ok: true, doctors: await listDoctors(store, status) });
    }

    if (method === "POST" && seg === "approve") {
      let body = {}; try { body = await request.json(); } catch (e) {}
      const uid = String(body.uid || "").trim();
      if (!uid) return json({ error: "uid-required" }, 400);
      const roleOverride = body.role != null && String(body.role).trim() ? String(body.role).trim().toLowerCase() : "";
      if (roleOverride && ["doctor", "resident", "intern", "student"].indexOf(roleOverride) < 0) return json({ error: "bad-role" }, 400);
      try { return json({ ok: true, doctor: await doApprove(store, env, uid, body.regNo, null, roleOverride, { force: body.force === true }) }); }
      catch (e) { if (e instanceof RegClaimedError) return json({ error: "registration_already_claimed", ownerUid: e.owner, hint: "send force:true to move it to this account" }, 409); throw e; }
    }

    // One-shot: seed the one-trial ledger from every existing registration and verified phone, so
    // nobody who already had a week can take another once TRIAL_ONCE_ON is switched on. Idempotent.
    if (method === "POST" && seg === "trial-backfill") {
      return json(await backfillLedger(env, { store }));
    }

    if (method === "POST" && seg === "reject") {
      let body = {}; try { body = await request.json(); } catch (e) {}
      const uid = String(body.uid || "").trim();
      if (!uid) return json({ error: "uid-required" }, 400);
      return json({ ok: true, doctor: await doReject(store, env, uid, body.reason) });
    }

    return json({ error: "bad-request", method, seg }, 400);
  } catch (e) {
    { try { console.warn("[api] server error", String((e && e.message) || e).slice(0, 200)); } catch (_e) {} return json({ error: "server_error" }, 500); }
  }
}
