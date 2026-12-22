/* functions/api/followcare/[[path]].js — FollowCare AI router.
 *
 * Three audiences, three auth postures — every clinical decision is server-side (the engine runs here,
 * never trusting a client score), every route is tenant-scoped, and no PHI ever appears in a URL/log.
 *
 *   CLINICIAN  (Firebase ID token → uid; X-App-Token / allowed Origin app-gate):
 *     GET  /api/followcare/pathways                         -> { pathways:[{id,name,schedule}] }
 *     POST /api/followcare/enroll  { hospitalId, pathwayId, phone, name?, mrn?, dischargeMs?, lang?, sendHour?, tz? }
 *                                                            -> { ok, episodeId, link }   (link = patient portal URL)
 *     GET  /api/followcare/episodes?hospitalId=             -> { episodes:[summary…] }  (only this doctor's)
 *     GET  /api/followcare/episode?id=                      -> { episode, timeline }    (owner doctor only)
 *     POST /api/followcare/revoke  { episodeId }            -> { ok }                    (kills outstanding links)
 *
 *   PATIENT  (opaque signed link token only — NEVER authenticated, NEVER installs the app):
 *     GET  /api/followcare/portal?t=<token>                 -> { disease, dayOffset, questionnaire, firstName }
 *     POST /api/followcare/submit  { t, answers }           -> { escalation, patientMessage, recovered }
 *
 *   ADMIN  (owner Google login via _adminauth.ownerOK):
 *     GET  /api/followcare/admin/stats?hospitalId=          -> { counts by escalation/status }
 *
 * Master flag: FollowCare is gated by env FOLLOWCARE_ENABLED !== "0" (default on server; the client master
 * flag smd_followcare gates the UI). Escalations that need a clinician are pushed via the reused push layer
 * (_taskpush) — but only a de-identified "review needed" ping, never PHI.
 */
import * as FC from "../../_followcare.js";
import Pathways from "../../../followcare-pathways.js";
import { verifyFirebaseToken, cfAccessEmail } from "../../_fbauth.js";
import { lookupUidByEmail, lookupUserByUid } from "../../_fbadmin.js";
import { ownerOK, tokenMatch } from "../../_adminauth.js";
import { quotaOn, quotaKv, consume as quotaConsume, quotaRefusal } from "../../_quota.js";
import { getEntitlement } from "../../_entitlements.js";
import { fcKv } from "../../_followcare.js";
import { sendNativeToAll, nativePushEnabled } from "../../_nativepush.js";
import { fsQuery } from "../../_fbfirestore.js";
import { runScheduler, sendPatientMessage } from "../../_followcare_dispatch.js";
import I18n from "../../../followcare-i18n.js";
import Analytics from "../../../followcare-analytics.js";
import Intel from "../../../followcare-intel.js";
import Integration from "../../../followcare-integration.js";
// Side-effect import: registers globalThis.FollowCareDiagnosis so Integration.diagnosisToPathway (used by
// the CSV bulk-enroll) resolves via the full ICD-10 + text DiagnosisMapper, not the legacy fallback table.
import "../../../followcare-diagnosis.js";
// Doctor Action Center (flag smd_followcare_actions): doctor↔patient communication. Pure model + server layer.
import * as FCC from "../../_followcare_comms.js";
import Comms from "../../../followcare-comms.js";
// AI Voice Fallback (flag smd_followcare_voice): eligibility/scheduling/records + engine-reuse on call result.
import * as FCV from "../../_followcare_voice.js";
import * as GPU from "../../_followcare_gpu.js";
// Reuse the EXISTING Gemini transport (Vertex AI primary -> AI Studio developer-key failover) for the voice
// slot-extraction — one AI integration, no Google creds on the RunPod box. Same import other server code uses.
import { callGemini } from "../ai/[[path]].js";

const CORS_ORIGINS = ["https://localhost", "capacitor://localhost", "http://localhost", "ionic://localhost", "https://stewardmd.in", "https://www.stewardmd.in"];
function corsHeaders(request) {
  const o = request.headers.get("Origin") || "";
  const h = { "Vary": "Origin" };
  if (CORS_ORIGINS.indexOf(o) >= 0) { h["Access-Control-Allow-Origin"] = o; h["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"; h["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-App-Token, X-Admin-Token"; h["Access-Control-Max-Age"] = "86400"; }
  return h;
}
function json(obj, status, request) { return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ "Content-Type": "application/json", "Cache-Control": "no-store" }, corsHeaders(request)) }); }
async function readBody(request) { try { return await request.json(); } catch (e) { return {}; } }
function enabled(env) { return String((env && env.FOLLOWCARE_ENABLED) == null ? "1" : env.FOLLOWCARE_ENABLED) !== "0"; }

// App gate (same posture as /api/experimental + /api/fundx): verified Cf-Access JWT, a matching app token, or an allowed Origin.
async function authorise(request, env) {
  if (await cfAccessEmail(request, env)) return true;   // a VERIFIED Access JWT; the bare email header is forgeable
  const tok = request.headers.get("X-App-Token");
  if (tokenMatch(tok || "", env.FOLLOWCARE_APP_TOKEN) || tokenMatch(tok || "", env.AI_APP_TOKEN) || tokenMatch(tok || "", env.FUNDX_APP_TOKEN)) return true;
  const o = request.headers.get("Origin") || "";
  return o === "https://stewardmd.in" || o === "https://www.stewardmd.in" || o === "https://localhost" || o === "capacitor://localhost" || o === "";
}
async function callerUid(request, env) {
  const tok = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) return null;
  try { return await verifyFirebaseToken(tok, env); } catch (e) { return null; }
}
function clientIp(request) { return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "ip"; }

// Rate limit the patient-facing submit (per link + IP) — defence in depth; tokens are already unguessable.
async function rateLimit(env, request, key) {
  const store = fcKv(env); if (!store) return { ok: true };
  const id = "fc:rl:" + key + ":" + clientIp(request);
  const nowS = Math.floor(Date.now() / 1000);
  try {
    const last = await store.get(id);
    if (last && (nowS - Number(last)) < 2) return { ok: false, status: 429 };
    await store.put(id, String(nowS), { expirationTtl: 60 });
  } catch (e) { return { ok: true }; }
  return { ok: true };
}

// Fire a de-identified "review needed" push to the enrolling clinician. Best-effort; never blocks the reply,
// never carries PHI (no name/phone — just disease + episode id). Reuses the native-push layer; push tokens
// are keyed under the namespaced id "fb:"+uid, while the episode stores the raw Firebase uid.
// Constant-time string compare (secret tokens are high-entropy; still avoid an early-return timing oracle).
function ctEq(a, b) { a = String(a || ""); b = String(b || ""); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
// The RunPod voice service's credential for posting call results (Phase 2). Owner login also works (for testing).
/* Where the dialer lives. Overridable per environment (FOLLOWCARE_VOICE_WORKER) so a preview
 * deployment can point at a preview Worker; defaults to the deployed stewardmd-voice Worker, the
 * same host voice-worker/call.sh dials. No trailing slash - callers append "/voice/...". */
function voiceWorkerBase(env) {
  return String((env && env.FOLLOWCARE_VOICE_WORKER) || "https://stewardmd-voice.drmanojkurmana.workers.dev").replace(/\/+$/, "");
}

async function voiceServiceOK(request, env) {
  const t = request.headers.get("X-Voice-Token") || "";
  if (env.FOLLOWCARE_VOICE_SERVICE_TOKEN && ctEq(t, env.FOLLOWCARE_VOICE_SERVICE_TOKEN)) return true;
  return await ownerOK(request, env);
}

async function notifyClinician(env, ep, escalation) {
  try {
    if (!ep || !ep.doctorUid || !nativePushEnabled(env)) return;
    // Minimum-necessary (HIPAA §164.502(b)): the push carries NO diagnosis and no patient identifier — just an
    // urgency-tiered prompt + the opaque episodeId for an in-app deep link. Details load in-app after auth.
    const title = escalation === "red" ? "FollowCare · urgent review" : "FollowCare · review needed";
    const body = "A recovery check-in needs your review. Tap to open.";
    await sendNativeToAll(env, { title, body, data: { type: "followcare", episodeId: ep.episodeId } }, { uid: "fb:" + ep.doctorUid });
  } catch (e) { /* push is best-effort — an escalation is still visible on the dashboard */ }
}

/* Patient-credit meter (flag QUOTA_METERS_ON). 1 credit = one MAiTRI call OR one 7-day FollowCare SMS
 * course — they cost us the same ₹10, so they share one wallet. Returns null when allowed (flag off,
 * no KV, or credit spent), else the 402 Response the caller should return. Never blocks work already
 * started: it runs BEFORE the episode is enrolled / the call is queued, never mid-course. */
async function careCredit(env, request, uid) {
  if (!quotaOn(env) || !uid) return null;
  let role = null;
  try { const ent = await getEntitlement(env, uid); role = ent && ent.role; } catch (e) { return null; }   // fail-open
  const r = await quotaConsume(env, quotaKv(env), uid, "care", { role });
  if (r.ok) return null;
  return json(quotaRefusal(env, "care"), 402, request);
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const isAdmin = /\/admin(\/|$)/.test(path);
  const isVoice = /\/voice\//.test(path);
  const seg = path.split("/").pop();

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
  if (!enabled(env)) return json({ error: "disabled" }, 503, request);

  try {
    // ---------------- ADMIN ----------------
    if (isAdmin) {
      if (!(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      if (request.method === "GET" && seg === "stats") {
        const hospitalId = url.searchParams.get("hospitalId") || "";
        return json({ stats: await adminStats(env, hospitalId) }, 200, request);
      }
      // Cron/owner-triggered daily dispatch: send due check-in links + reminders, escalate missed check-ins.
      if (request.method === "POST" && seg === "run-scheduler") {
        const summary = await runScheduler(env, Date.now(), { notify: function (ep, level) { return notifyClinician(env, ep, level); } });
        return json({ ok: true, summary }, 200, request);
      }
      // AI voice fallback scheduler (flag smd_followcare_voice; per-hospital enable). Fires at the IST window
      // crons. Enqueues eligible non-responders inside their window + reports the GPU-start decision. Phase 1
      // does not place calls (the RunPod voice service does) — it is inert until a hospital enables voice.
      if (request.method === "POST" && seg === "run-voice") {
        const summary = await FCV.runVoiceScheduler(env, Date.now(), {});
        // Spec §12/§15: only spin the GPU up when there are calls to place. The RunPod voice service then
        // pulls its queue (/voice/queue), dials, and self-stops when drained. Fail-safe if RunPod unconfigured.
        if (summary.gpuWouldStart) { try { summary.gpu = await GPU.startPod(env); } catch (e) { summary.gpu = { ok: false, error: "gpu_start_failed" }; } }
        return json({ ok: true, summary }, 200, request);
      }
      // Phase 3 — hospital command-center analytics (owner-gated; NON-PHI aggregates only).
      if (request.method === "GET" && seg === "analytics") {
        const eps = await FC.listAllSummaries(env, url.searchParams.get("hospitalId") || "");
        const now = Date.now();
        return json({ analytics: {
          commandCenter: Analytics.commandCenter(eps, now), rollup: Analytics.rollup(eps),
          byDepartment: Analytics.byDepartment(eps), byDisease: Analytics.byDisease(eps),
          quality: Analytics.quality(eps), executive: Analytics.executive(eps),
          insights: Analytics.insights(eps), digest: Analytics.digest(eps, now),
        } }, 200, request);
      }
      // Phase 4 — discharge CSV bulk import (for hospitals without an API). The importer attests batch consent.
      if (request.method === "POST" && seg === "import") {
        const b = await readBody(request);
        if (!b.hospitalId) return json({ error: "missing_hospitalId" }, 400, request);
        if (!b.consentAttested) return json({ error: "consent_required" }, 400, request);
        const parsed = Integration.fromDischargeCSV(b.csv || "");
        const doctorUid = b.assignDoctorUid || ("hospital:" + b.hospitalId);
        const res = { enrolled: 0, failed: 0, errors: parsed.errors.slice(0, 100) };
        for (const row of parsed.rows.slice(0, 500)) {
          const r = await FC.enrollEpisode(env, { hospitalId: b.hospitalId, doctorUid: doctorUid, pathwayId: row.pathwayId, phone: row.phone, name: row.name, dischargeMs: row.dischargeMs, lang: row.lang, consentAttested: true });
          if (r.ok) res.enrolled++; else { res.failed++; res.errors.push({ reason: r.error }); }
        }
        return json(res, 200, request);
      }
      // CSV export (MODULE 16) — NON-PHI operational columns.
      if (request.method === "GET" && seg === "report") {
        const eps = await FC.listAllSummaries(env, url.searchParams.get("hospitalId") || "");
        return new Response(Analytics.csv(eps), { status: 200, headers: Object.assign({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=followcare-report.csv", "Cache-Control": "no-store" }, corsHeaders(request)) });
      }
      return json({ error: "not_found" }, 404, request);
    }

    // ---------------- PATIENT (token only) ----------------
    if (seg === "portal" && request.method === "GET") {
      const t = url.searchParams.get("t") || "";
      const rl = await rateLimit(env, request, "portal");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const ctx = await FC.portalContext(env, t);
      return json(ctx, ctx.ok ? 200 : (ctx.error === "link_expired" ? 410 : 400), request);
    }
    if (seg === "lang" && request.method === "POST") {
      // Patient sets their preferred portal language (token-gated, no login). Stored so it's never re-asked.
      const b = await readBody(request);
      const rl = await rateLimit(env, request, "lang");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const res = await FC.setPortalLanguage(env, b.t, b.lang);
      return json(res, res.ok ? 200 : (res.error === "link_expired" ? 410 : 400), request);
    }
    if (seg === "forget" && request.method === "POST") {
      // Patient right-to-erasure / messaging opt-out (token-gated, no login). DPDP §13.
      const b = await readBody(request);
      const rl = await rateLimit(env, request, "forget");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const res = await FC.forgetViaToken(env, b.t);
      return json(res, res.ok ? 200 : (res.error === "link_expired" ? 410 : 400), request);
    }
    if (seg === "submit" && request.method === "POST") {
      const b = await readBody(request);
      const rl = await rateLimit(env, request, "submit");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const res = await FC.submitPortalAssessment(env, b.t, b.answers || {});
      if (res.ok && res.notify) {
        const ep = await FC.getEpisode(env, FC.episodeIdFromToken(b.t));
        context.waitUntil ? context.waitUntil(notifyClinician(env, ep, res.escalation)) : notifyClinician(env, ep, res.escalation);
      }
      // Patient only ever sees a safe message + status — never the raw score or clinician-notify plan.
      if (!res.ok) return json({ ok: false, error: res.error }, res.error === "link_expired" ? 410 : 400, request);
      return json({ ok: true, escalation: res.escalation, patientMessage: res.patientMessage, recovered: res.recovered }, 200, request);
    }

    // ---------------- PATIENT (token-gated, no login) · Doctor Action Center ----------------
    if (seg === "inbox" && request.method === "GET") {
      const rl = await rateLimit(env, request, "inbox");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const res = await FCC.patientInbox(env, url.searchParams.get("t") || "");
      return json(res, res.ok ? 200 : (res.error === "link_expired" ? 410 : 400), request);
    }
    if (seg === "respond" && request.method === "POST") {
      const b = await readBody(request);
      const rl = await rateLimit(env, request, "respond");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const res = await FCC.respondToComm(env, b.t, b.commId || "", b.kind || "", b);
      if (res.ok && res.notify !== false) { /* doctor push is best-effort + handled elsewhere */ }
      return json(res, res.ok ? 200 : (res.error === "link_expired" ? 410 : (res.error === "not_found" ? 404 : 400)), request);
    }
    if (seg === "upload" && request.method === "POST") {
      // Binary photo upload (patient token). Streams to R2 via the binding — never buffered as JSON.
      const rl = await rateLimit(env, request, "upload");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const ct = request.headers.get("content-type") || "";
      const len = parseInt(request.headers.get("content-length") || "0", 10) || null;
      // No declared length = no size cap on what reaches R2, so refuse it.
      if (!len) return json({ ok: false, error: "length_required" }, 411, request);
      const res = await FCC.uploadPhoto(env, url.searchParams.get("t") || "", url.searchParams.get("commId") || "", ct, len, request.body);
      return json(res, res.ok ? 200 : (res.error === "link_expired" ? 410 : (res.error === "media_not_configured" ? 503 : 400)), request);
    }

    // ---------------- VOICE FALLBACK: result ingest + patient opt-out ----------------
    // The RunPod voice service posts a completed call's result here (its own service token). Runs the SAME
    // engine as the portal submit → escalation/notify/records converge on one source of truth.
    if (isVoice && seg === "result" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      const res = await FCV.submitVoiceResult(env, b.episodeId || "", b, { notify: function (ep, level) { return notifyClinician(env, ep, level); } });
      return json(res, res.ok ? 200 : (res.error === "not_found" ? 404 : 400), request);
    }
    // Real-time red-flag escalation: the voice worker posts here the instant it confirms a danger sign mid-call,
    // so the on-call doctor is paged (SMS/WhatsApp + in-app push) without waiting for the call to end.
    if (isVoice && seg === "alert" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      const res = await FCV.voiceAlert(env, b, { notify: function (ep, level) { return notifyClinician(env, ep, level); } });
      return json(res, res.ok ? 200 : (res.error === "not_found" ? 404 : 400), request);
    }
    // The RunPod voice service pulls the calls to dial NOW (each with the ordered question script + decrypted
    // phone). Already-responded/opted-out scheduled calls are cancelled here (spec §4).
    if (isVoice && seg === "queue" && request.method === "GET") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      return json(await FCV.voiceQueueForDialing(env, Date.now()), 200, request);
    }
    // In-call escalation signal (engine-backed, read-only) so the state machine can branch mid-call.
    if (isVoice && seg === "classify" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      const res = await FCV.classifyLive(env, b.episodeId || "", b.answers || {});
      return json(res, res.ok ? 200 : 404, request);
    }
    // Call-status transitions from the service (ringing / in_progress / no_answer / technical_failure).
    if (isVoice && seg === "status" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      return json(await FCV.markVoiceStatus(env, b.callId || "", b), 200, request);
    }
    // TEST HARNESS (service-token gated): does the whole doctor flow server-side — enable voice for a test
    // hospital, enroll a test episode discharged 3 days ago, queue a manual AI call — so a real call can be
    // tested WITHOUT the app UI. FOR CONTROLLED TESTING to a verified number only; remove before public launch.
    if (isVoice && seg === "test" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      let phone = String(b.phone || "").replace(/[^\d]/g, "");
      if (phone.length === 10) phone = "91" + phone;          // India: add country code for Plivo dialing
      if (phone.length < 11) return json({ error: "bad_phone" }, 400, request);
      const hospitalId = b.hospitalId || "VOICE_TEST";
      const pathwayId = b.pathwayId || "heart_failure";
      await FCV.setHospitalSettings(env, hospitalId, {
        voice: { enabled: true, morningStart: 0, morningEnd: 23, eveningStart: 0, eveningEnd: 23, maxConcurrent: 2, fallbackHours: 0 },
        ambulance: { enabled: true, contactName: "Test", phone: phone, method: "sms" },
      }, "voice-test");
      const enr = await FC.enrollEpisode(env, { hospitalId, doctorUid: "voice-test", pathwayId, phone, name: b.name || "Test Patient", dischargeMs: Date.now() - 3 * 86400000, lang: b.lang || "en", consentAttested: true });
      if (!enr.ok) return json({ error: enr.error }, 400, request);
      const ep = await FC.getEpisode(env, enr.episodeId);
      const settings = await FCV.getHospitalSettings(env, hospitalId);
      const q = await FCV.queueVoiceCall(env, ep, settings, Date.now(), { manual: true, actor: "voice-test" });
      /* Poke the dialer. queueVoiceCall only writes an fc_voice_calls row with status "scheduled",
       * and the voice Worker has NO cron - its /voice/originate dials only when something POSTs to
       * it. So a call queued from the app sat in that table forever and no phone ever rang;
       * voice-worker/call.sh worked purely because it pokes the Worker by hand.
       *
       * Best-effort and non-fatal: the row is already queued, so a Worker that is down or slow must
       * not turn a successful queue into an error. `dialed` reports which actually happened, rather
       * than claiming success for a call that was never placed. */
      let dialed = false, dialError = "";
      if (q.ok) {
        try {
          const wr = await fetch(voiceWorkerBase(env) + "/voice/originate", {
            method: "POST",
            headers: { "content-type": "application/json", "X-Voice-Token": env.FOLLOWCARE_VOICE_SERVICE_TOKEN || "" },
            body: JSON.stringify({ callId: q.callId }),
          });
          dialed = wr.ok;
          if (!wr.ok) dialError = "dialer_" + wr.status;
        } catch (e) { dialError = "dialer_unreachable"; }
      }
      return json({ ok: !!q.ok, episodeId: enr.episodeId, callId: q.callId, scheduledMs: q.scheduledMs,
                    dialed: dialed, dialError: dialError, error: q.error }, q.ok ? 200 : 400, request);
    }
    // Slot extraction for the voice service: reuse the shared Gemini transport (Vertex primary, AI Studio
    // GEMINI_API_KEY fallback). Speech-understanding only — NOT a clinical decision. Fails soft (the state
    // machine treats a missing/garbled reply as "unclear" and re-asks once).
    if (isVoice && seg === "nlu" && request.method === "POST") {
      if (!(await voiceServiceOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const b = await readBody(request);
      const prompt = String(b.prompt || "").slice(0, 8000);
      if (!prompt) return json({ ok: false, error: "missing_prompt" }, 400, request);
      try {
        const text = await callGemini(env, [{ text: prompt }], Number(b.maxTokens) || 256, { temperature: 0 });
        return json({ ok: true, text: text || "" }, 200, request);
      } catch (e) {
        return json({ ok: false, error: "ai_unavailable" }, 200, request);
      }
    }
    // Patient opts out of (or back into) AI voice calls from their portal link — token-gated, no login.
    if (isVoice && seg === "optout" && request.method === "POST") {
      const b = await readBody(request);
      const rl = await rateLimit(env, request, "voice_optout");
      if (!rl.ok) return json({ error: "rate_limited" }, 429, request);
      const v = await FC.verifyEpisodeToken(env, b.t);
      if (!v.ok) return json({ ok: false, error: v.error }, v.error === "link_expired" ? 410 : 400, request);
      return json(await FCV.setVoiceOptOut(env, v.ep.episodeId, b.optOut !== false), 200, request);
    }

    // ---------------- CLINICIAN (app-gated + Firebase uid) ----------------
    if (!(await authorise(request, env))) return json({ error: "unauthorized" }, 401, request);
    if (request.method === "GET" && seg === "ready") {
      // `media` = is the R2 photo bucket bound? (lets the app tell if Request-Photo is fully provisioned)
      return json({ ready: FC.isConfigured(env), enabled: enabled(env), media: !!(env && env.FOLLOWCARE_R2), photoViewOnce: String((env && env.FOLLOWCARE_PHOTO_VIEW_ONCE) || "") === "1" }, 200, request);
    }
    if (request.method === "GET" && seg === "pathways") {
      return json({ pathways: Pathways.list().map(function (p) { return { id: p.id, name: p.name, schedule: p.schedule, version: p.version }; }) }, 200, request);
    }

    const uid = await callerUid(request, env);
    if (!uid) return json({ error: "signin_required" }, 401, request);

    // The doctor's hospital binding (tenant authority). Set once, then used to scope every enroll.
    if (seg === "hospital" && request.method === "GET") {
      return json({ hospital: await FC.resolveDoctorHospital(env, uid) }, 200, request);
    }
    if (seg === "hospital" && request.method === "POST") {
      const b = await readBody(request);
      const r = await FC.setDoctorHospital(env, uid, { hospitalId: b.hospitalId, hospitalName: b.hospitalName });
      return json(r, r.ok ? 200 : (r.error === "hospital_forbidden" ? 403 : 400), request);
    }
    // Hospital membership (owner/admin of that hospital, or the platform owner). Settings writes
    // need owner/admin and settings reads need any membership — both resolved by _followcare.hospitalRole.
    // GET lists the doctors (name or email, role, active); POST grants by uid or by StewardMD sign-in
    // email, and POST with {remove:true} sets the member inactive. A plain member gets 403 on all three.
    if (seg === "hospital-members" && request.method === "GET") {
      const hospitalId = url.searchParams.get("hospitalId") || "";
      const isOwner = await ownerOK(request, env);
      const r = await FC.listHospitalMembers(env, hospitalId, uid, { platformOwner: isOwner });
      if (!r.ok) return json(r, r.error === "hospital_forbidden" ? 403 : 400, request);
      // Fill name/email from the Firebase account for rows a uid grant left blank. Only past the
      // service authorization above, and a failed lookup just leaves the uid as the label.
      const members = await Promise.all(r.members.map(async function (m) {
        if (m.name && m.email) return m;
        try {
          const u = await lookupUserByUid(env, m.uid);
          if (u) return { uid: m.uid, role: m.role, active: m.active, name: m.name || u.name || "", email: m.email || u.email || "" };
        } catch (e) { /* account lookup unavailable: the uid still identifies the row */ }
        return m;
      }));
      return json({ ok: true, hospitalId: r.hospitalId, yourRole: r.yourRole, members }, 200, request);
    }
    if (seg === "hospital-members" && request.method === "POST") {
      const b = await readBody(request);
      const isOwner = await ownerOK(request, env);
      if (b.remove === true || b.action === "remove") {
        const r = await FC.revokeHospitalMembership(env, b.hospitalId, uid, b.memberUid, { platformOwner: isOwner });
        return json(r, r.ok ? 200 : (r.error === "hospital_forbidden" ? 403 : (r.error === "owner_protected" ? 409 : (r.error === "not_found" ? 404 : 400))), request);
      }
      const roleWanted = b.role || "member";
      const memberEmailRaw = String(b.memberEmail || "").trim().toLowerCase();
      let memberUid = b.memberUid, memberEmail = "", memberName = "";
      if (memberEmailRaw) {
        // Authorise BEFORE the email lookup: a member or stranger must learn nothing about whether
        // an account exists, so they get the same 403 for a known and an unknown address alike.
        if (!isOwner) {
          const actorRole = await FC.resolveHospitalRole(env, b.hospitalId, uid);
          if (!FC.canWriteHospitalSettings(actorRole)) return json({ ok: false, error: "hospital_forbidden" }, 403, request);
          if (actorRole === "admin" && roleWanted !== "member") return json({ ok: false, error: "hospital_forbidden" }, 403, request);
        }
        if (!/^[^\s@]+@[^\s@]+$/.test(memberEmailRaw)) return json({ ok: false, error: "invalid_email", message: "Enter a valid email address." }, 400, request);
        let found = null;
        try { found = await lookupUidByEmail(env, memberEmailRaw); } catch (e) { found = null; }
        if (!found || !found.uid) return json({ ok: false, error: "no_account_with_that_email", message: "No StewardMD account with that email." }, 404, request);
        memberUid = found.uid; memberEmail = found.email || memberEmailRaw; memberName = found.name || "";
      }
      const r = await FC.grantHospitalMembership(env, b.hospitalId, uid, memberUid, roleWanted, { platformOwner: isOwner, memberEmail, memberName });
      return json(r, r.ok ? 200 : (r.error === "hospital_forbidden" ? 403 : (r.error === "owner_protected" ? 409 : 400)), request);
    }

    // ---------------- VOICE FALLBACK: clinician settings + manual call ----------------
    // Per-hospital voice + ambulance settings (resolved from the doctor's binding; owner may target any hospital).
    if (isVoice && seg === "settings") {
      const bind = await FC.resolveDoctorHospital(env, uid);
      const isOwner = await ownerOK(request, env);
      let hospitalId = bind && bind.hospitalId;
      if (request.method === "GET") {
        const want = url.searchParams.get("hospitalId");
        if (want) hospitalId = want;
        if (!hospitalId) return json({ error: "hospital_not_set" }, 400, request);
        // Reads need a verified membership of THAT hospital (platform owner bypasses). A binding alone
        // is not authority — it is only honoured together with the membership/backfill role.
        if (!isOwner && !FC.canReadHospital(await FC.resolveHospitalRole(env, hospitalId, uid))) return json({ error: "hospital_forbidden" }, 403, request);
        return json({ ok: true, hospitalId, settings: await FCV.getHospitalSettings(env, hospitalId) }, 200, request);
      }
      if (request.method === "POST") {
        const b = await readBody(request);
        if (b.hospitalId) hospitalId = b.hospitalId;
        if (!hospitalId) return json({ error: "hospital_not_set" }, 400, request);
        // Writes need owner/admin of THAT hospital. Naming another hospital in the body is never
        // silently redirected to the caller's own — a stranger gets 403, not a write to their binding.
        if (!isOwner && !FC.canWriteHospitalSettings(await FC.resolveHospitalRole(env, hospitalId, uid))) return json({ error: "hospital_forbidden" }, 403, request);
        return json(await FCV.setHospitalSettings(env, hospitalId, { name: b.name, voice: b.voice, ambulance: b.ambulance }, "doctor:" + uid), 200, request);
      }
    }
    // Doctor-initiated AI call. Same 1-call/day + not-responded + window guards as the scheduler (no bypass).
    if (isVoice && seg === "call" && request.method === "POST") {
      const b = await readBody(request);
      const ep = await FC.getEpisode(env, b.episodeId || "");
      if (!ep) return json({ error: "not_found" }, 404, request);
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const settings = await FCV.getHospitalSettings(env, ep.hospitalId);
      /* NO CREDIT DEDUCTION HERE (owner-decided 2026-09-18). One credit = one bounded EPISODE, paid at
       * enrol, and it already includes the day-3 and day-7 non-response calls. This route loads an
       * existing episode (404s without one), so every call it can place belongs to an episode already
       * paid for; charging again was double-charging the doctor for the thing they bought. `enroll`
       * below is now the only care deduction in the codebase and test/quota-meters pins that. */
      const r = await FCV.queueVoiceCall(env, ep, settings, Date.now(), { manual: true, actor: "doctor:" + uid });
      return json(r, r.ok ? 200 : 400, request);
    }

    if (request.method === "POST" && seg === "enroll") {
      const b = await readBody(request);
      // Tenant authority: the hospital is resolved SERVER-SIDE from the doctor's uid-keyed binding, never
      // taken from the request body (which would let a doctor enroll under any hospital). Owner may override.
      const isOwner = await ownerOK(request, env);
      const bind = await FC.resolveDoctorHospital(env, uid);
      let hospitalId = bind && bind.hospitalId;
      if (isOwner && b.hospitalId) hospitalId = b.hospitalId;
      if (!hospitalId) return json({ error: "hospital_not_set" }, 400, request);
      if (b.hospitalId && !isOwner && b.hospitalId !== hospitalId) return json({ error: "hospital_mismatch" }, 403, request);
      const _q = await careCredit(env, request, uid); if (_q) return _q;
      const r = await FC.enrollEpisode(env, {
        hospitalId: hospitalId, doctorUid: uid, pathwayId: b.pathwayId, phone: b.phone, name: b.name,
        dischargeMs: b.dischargeMs, lang: b.lang, sendHour: b.sendHour, tz: b.tz,
        consentAttested: b.consentAttested, isMinor: b.isMinor, guardianPhone: b.guardianPhone,
      });
      // AUTOMATE delivery: on a successful enrol, send the patient their secure link immediately over the
      // configured channel (WhatsApp/SMS) — no more manual copy/paste. Consent was attested at enrol. The link
      // is still returned so the doctor can also copy/share it. Fails SAFE: if the channel isn't configured the
      // send is "skipped" and the doctor shares manually. `delivered` tells the UI what happened.
      if (r.ok) {
        try {
          const ep = await FC.getEpisode(env, r.episodeId);
          const body = I18n.t("fc.msg.welcome", (ep && ep.lang) || b.lang || "en", { link: r.link });
          const send = await sendPatientMessage(env, ep, body, { link: r.link, wa: { key: "fc_welcome", slots: [r.link] } });
          r.delivered = (send && send.ok) ? "sent" : (send && send.skipped ? "not_configured" : "failed");
          r.channel = String(env.FOLLOWCARE_MSG_CHANNEL || "sms").toLowerCase();
        } catch (e) { r.delivered = "failed"; }
      }
      return json(r, r.ok ? 200 : 400, request);
    }
    if (request.method === "GET" && seg === "episodes") {
      const list = await FC.listEpisodesForDoctor(env, uid, { limit: 200 });
      return json({ episodes: list }, 200, request);
    }
    if (request.method === "GET" && seg === "episode") {
      const id = url.searchParams.get("id") || "";
      const ep = await FC.getEpisode(env, id);
      if (!ep) return json({ error: "not_found" }, 404, request);
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      // Audit the PHI/clinical-read (who viewed which episode, when) — HIPAA §164.312(b) / DPDP accountability.
      const auditRead = FC.audit(env, { hospitalId: ep.hospitalId, episodeId: id, actor: "doctor:" + uid, action: "view" });
      context.waitUntil ? context.waitUntil(auditRead) : await auditRead;
      const summary = FC.episodeSummary(ep);
      const timeline = await FC.episodeTimeline(env, id);
      // Phase 5 — recovery intelligence for this episode (twin / deterioration prediction / prevention plan).
      const pw = Pathways.get(ep.pathwayId);
      const lastTl = timeline.length ? timeline[timeline.length - 1] : null;
      const latest = { recoveryScore: summary.score, escalation: summary.currentEscalation, readmissionRisk: summary.risk, trend: summary.trend, redFlags: (lastTl && lastTl.redFlags) || [], reasons: (lastTl && lastTl.reasons) || [] };
      const intel = {
        twin: Intel.recoveryTwin(pw, ep.lastDayDone, latest),
        prediction: Intel.predictDeterioration(timeline.map(function (t) { return { dayOffset: t.dayOffset, score: t.score, escalation: t.escalation }; }), latest, pw),
        prevention: Intel.preventionPlan(latest, ep.pathwayId),
      };
      // AI voice fallback status for this episode (eligibility / last call / 1-per-day) — UI shows a card + button.
      let voice = null;
      try { const vs = await FCV.getHospitalSettings(env, ep.hospitalId); voice = await FCV.voiceStatusForEpisode(env, ep, vs, Date.now()); } catch (e) {}
      return json({ episode: summary, timeline: timeline, intel: intel, voice: voice }, 200, request);
    }

    // ---------------- Doctor Action Center (clinician, tenant-scoped) ----------------
    // Resolve the caller's episode + ownership once for every comms route.
    async function ownEpisode(id) {
      const ep = await FC.getEpisode(env, id);
      if (!ep) return { err: json({ error: "not_found" }, 404, request) };
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return { err: json({ error: "forbidden" }, 403, request) };
      return { ep: ep };
    }
    if (request.method === "POST" && seg === "action") {
      const b = await readBody(request);
      const r = await ownEpisode(b.episodeId || ""); if (r.err) return r.err;
      const bind = await FC.resolveDoctorHospital(env, uid);
      const doctor = { uid: uid, name: String(b.doctorName || "").slice(0, 120), hospitalName: (bind && bind.hospitalName) || "" };
      const res = await FCC.postDoctorAction(env, r.ep, doctor, b.type || "", b);
      return json(res, res.ok ? 200 : 400, request);
    }
    if (request.method === "GET" && seg === "comms") {
      const r = await ownEpisode(url.searchParams.get("id") || ""); if (r.err) return r.err;
      return json(await FCC.listComms(env, r.ep.episodeId), 200, request);
    }
    if (request.method === "POST" && seg === "draft") {
      // AI draft suggestion (doctor reviews/edits/discards; never auto-sent).
      const b = await readBody(request);
      const r = await ownEpisode(b.episodeId || ""); if (r.err) return r.err;
      const s = FC.episodeSummary(r.ep);
      const ctx = { pathwayId: r.ep.pathwayId, disease: r.ep.disease, escalation: s.currentEscalation, score: s.score, trend: s.trend };
      return json({ ok: true, draft: FCC.draftFor(b.kind || "reply", ctx) }, 200, request);
    }
    if (request.method === "GET" && seg === "media") {
      // Stream an uploaded photo. Key format: followcare/<episodeId>/... — enforce the doctor owns that episode.
      const key = url.searchParams.get("key") || "";
      const m = key.match(/^followcare\/([^/]+)\//);
      if (!m) return json({ error: "bad_key" }, 400, request);
      const r = await ownEpisode(m[1]); if (r.err) return r.err;
      const obj = await FCC.getMedia(env, key);
      if (!obj) return json({ error: "not_found_or_expired" }, 404, request);   // expired photos are purged + 404
      const h = new Headers(corsHeaders(request));
      h.set("Content-Type", obj.contentType || "application/octet-stream");
      h.set("Cache-Control", "private, no-store");
      h.set("X-Content-Type-Options", "nosniff");
      return new Response(obj.body, { status: 200, headers: h });
    }
    if (request.method === "GET" && seg === "export") {
      // Phase 4 — EMR write-back payload (FHIR R4-ish Bundle). No PHI beyond the EMR patient ref the caller supplies.
      const id = url.searchParams.get("id") || "";
      const ep = await FC.getEpisode(env, id);
      if (!ep) return json({ error: "not_found" }, 404, request);
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      const tl = await FC.episodeTimeline(env, id);
      return json({ fhir: Integration.toFHIR(FC.episodeSummary(ep), tl, { emrPatientId: url.searchParams.get("emrId") || "" }) }, 200, request);
    }
    if (request.method === "POST" && seg === "revoke") {
      const b = await readBody(request);
      const ep = await FC.getEpisode(env, b.episodeId);
      if (!ep) return json({ error: "not_found" }, 404, request);
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      return json(await FC.revokeLinks(env, b.episodeId, "doctor:" + uid), 200, request);
    }
    if (request.method === "POST" && seg === "ack") {
      const b = await readBody(request);
      const ep = await FC.getEpisode(env, b.episodeId);
      if (!ep) return json({ error: "not_found" }, 404, request);
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      return json(await FC.acknowledgeEpisode(env, b.episodeId, "doctor:" + uid), 200, request);
    }
    if (request.method === "POST" && seg === "erase") {
      // Clinician/owner erasure of a patient's episode + all its data (DPDP §13 right to be forgotten).
      const b = await readBody(request);
      const ep = await FC.getEpisode(env, b.episodeId);
      if (!ep) return json({ ok: true, erased: false }, 200, request);   // already gone → idempotent
      if (ep.doctorUid !== uid && !(await ownerOK(request, env))) return json({ error: "forbidden" }, 403, request);
      return json(await FC.eraseEpisode(env, b.episodeId, "doctor:" + uid), 200, request);
    }

    return json({ error: "not_found" }, 404, request);
  } catch (e) {
    const status = (e && e.status) || 500;
    return json({ error: (e && e.code) || "internal_error" }, status, request);
  }
}

// Aggregate counts for the admin console (tenant-scoped when hospitalId given). Beta volumes are tiny.
async function adminStats(env, hospitalId) {
  const where = hospitalId ? { field: "hospitalId", value: hospitalId } : null;
  const rows = await fsQuery(env, "fc_episodes", where ? { where, limit: 1000 } : { limit: 1000 });
  const by = { active: 0, escalated: 0, recovered: 0, closed: 0 }, esc = { green: 0, yellow: 0, orange: 0, red: 0 };
  rows.forEach(function (d) {
    const f = d.fields || {};
    if (by[f.status] != null) by[f.status]++;
    if (esc[f.lastEscalation] != null) esc[f.lastEscalation]++;
  });
  return { total: rows.length, byStatus: by, byEscalation: esc };
}
