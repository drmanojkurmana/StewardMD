/* StewardMD · FollowCare AI — WhatsApp channel (server). Provider-agnostic, like _followcare_sms.js.
 *
 * Sends the recovery-check-in link over WhatsApp instead of SMS. Three providers:
 *   • meta       — Meta's WhatsApp Business Cloud API, our own number. Needs the META_WA_TOKEN secret (a permanent
 *                  system-user token). Meta delivers only approved templates to someone who has not written to us,
 *                  so the caller names one in msg.wa = { key, slots } (WA_TEMPLATES below); msg.body is not sent.
 *   • callmebot  — FREE, TEST-ONLY. Sends WhatsApp to a number that has opted in to the CallMeBot bot.
 *                  Great for a quick end-to-end test to your OWN number; NOT for real patient PHI (it relays
 *                  through a third-party bot and is rate-limited/unofficial).
 *   • custom     — any real Business Solution Provider (Gupshup / Interakt / AiSensy / 2Factor-WhatsApp / …)
 *                  via a CONFIGURABLE POST: FOLLOWCARE_WA_URL + FOLLOWCARE_WA_HEADERS (JSON) +
 *                  FOLLOWCARE_WA_BODY (a template string with {{to}} {{name}} {{link}} {{text}}). No code
 *                  change to switch BSP — this is the production path (compliant WhatsApp Business via a BSP).
 *
 * Selected by FOLLOWCARE_WA_PROVIDER; the dispatcher routes to WhatsApp when FOLLOWCARE_MSG_CHANNEL=whatsapp.
 * Fails SAFE (skipped + logged) when unconfigured — never throws. window/module exports for tests.
 */

import { WHATSAPP_KIND } from "./_wardsynq/patient-messaging.js";

export const META_PHONE_ID = "1520843251116058";   // "StewardMD by MaiKnowledge" on WhatsApp; an id, not a secret
export const META_API_VERSION = "v26.0";

/* Our templates on Meta, by the exact registered name, wording and slot order. scripts/wa-templates.mjs submits this
 * table for approval, so a wording change here needs a new submission. `eg` is the sample Meta's reviewer sees.
 * No patient data in any WhatsApp message (owner 2026-09-27 / 2026-12-22: no name, phone, diagnosis, symptom,
 * amounts or billing figures; staff alerts carry only a case reference, details stay in the app). Links are the
 * existing sealed/short-lived tokens (queue ticket, 7-day visit summary, today-only tele, FollowCare check-in).
 * A text may not start or end with a slot.
 * shortcut: English only, add a language per template when the hi/te texts are clinically reviewed. */
export const WA_TEMPLATES = {
  otp: { name: "smd_otp", auth: true, existing: true, eg: ["123456"] },   // APPROVED in Meta 2026-12-22; script skips resubmission
  q_registered: { name: "smd_q_registered", text: "You are in the queue at {{1}}. Your OPD queue number: {{2}}. Track your turn live: {{3}} We will message you when it is nearly time.", eg: ["Cardiology OPD", "A12", "https://stewardmd.in/queue?t=sample"] },
  q_ahead5: { name: "smd_q_ahead5", text: "Your turn at {{1}} is getting closer. Patients ahead of you: {{2}}. Please start heading over. Live status: {{3}} Thank you.", eg: ["Cardiology OPD", "4", "https://stewardmd.in/queue?t=sample"] },
  q_ahead2: { name: "smd_q_ahead2", text: "It is almost your turn at {{1}}. Patients ahead of you: {{2}}. Please be ready near the OPD. Live status: {{3}} Thank you.", eg: ["Cardiology OPD", "1", "https://stewardmd.in/queue?t=sample"] },
  q_next: { name: "smd_q_next", text: "You are next at {{1}}. Your OPD queue number: {{2}}. Please proceed to the OPD now. Live status: {{3}} Thank you.", eg: ["Cardiology OPD", "A12", "https://stewardmd.in/queue?t=sample"] },
  q_delayed: { name: "smd_q_delayed", text: "The doctor is running a little behind at {{1}}. Updated estimate for your turn: {{2}}. Live status: {{3}} Thank you for waiting.", eg: ["Cardiology OPD", "11:40 am", "https://stewardmd.in/queue?t=sample"] },
  q_complete: { name: "smd_q_complete", text: "Your consultation at {{1}} is complete. Thank you for your visit.", eg: ["Cardiology OPD"] },
  q_timeline: { name: "smd_q_timeline", text: "Your visit summary from {{1}} is ready. View it here: {{2}} This private link is valid for 7 days.", eg: ["Dr. Rao", "https://stewardmd.in/visit?t=sample"] },
  q_tele: { name: "smd_q_tele", text: "Your video consultation link, for today only: {{1}} Open it at your appointment time and keep the page open until the doctor starts the call. Do not share this link.", eg: ["https://stewardmd.in/tele?t=sample"] },
  fc_welcome: { name: "smd_fc_welcome", text: "Your care team has enrolled you in StewardMD recovery follow-up. Open your secure check-in here: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_checkin: { name: "smd_fc_checkin", text: "Your StewardMD recovery check-in is due. It takes about a minute: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_medicine: { name: "smd_fc_medicine", text: "Reminder from StewardMD: please take your medicines as advised by your doctor. Your care page: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_appointment: { name: "smd_fc_appointment", text: "Reminder from StewardMD: you have a follow-up appointment coming up. Details: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_update: { name: "smd_fc_update", text: "Your doctor has sent an update about your recovery follow-up on StewardMD. Open it here: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_urgent: { name: "smd_fc_urgent", text: "URGENT from your care team: please open this now and follow the advice: {{1}} Do not share this link.", eg: ["https://stewardmd.in/followcare?t=sample"] },
  fc_recap: { name: "smd_fc_recap", text: "Thank you for your recovery check-in today. Your care team has your update. Please take your medicines and rest well.", eg: [] },
  fc_recap_watch: { name: "smd_fc_recap_watch", text: "Thank you for your recovery check-in. Your care team has your update and will follow up. If you feel worse, please contact your doctor or hospital.", eg: [] },
  staff_alert: { name: "smd_staff_alert", text: "URGENT, StewardMD FollowCare. A patient reported a possible danger sign on their recovery call. Case: {{1}}. Time: {{2}}. Please review it now in FollowCare.", eg: ["ep-1042", "2026-12-22T10:15:00Z"] },
  staff_ambulance: { name: "smd_staff_ambulance_alert", text: "AMBULANCE REQUESTED, StewardMD FollowCare. Case: {{1}}. Time: {{2}}. Please open FollowCare now for the details and respond.", eg: ["ep-1042", "2026-12-22T10:15:00Z"] },
  day_close: { name: "smd_day_close", text: "Your OPD day close report for {{1}} is ready in StewardMD. Open the app to view it.", eg: ["2026-12-22"] },
};

export function waProvider(env) { return String((env && env.FOLLOWCARE_WA_PROVIDER) || "").toLowerCase().trim(); }
export function waConfigured(env) {
  var p = waProvider(env);
  // CallMeBot is an unofficial TEST-ONLY relay (sends the patient's phone + message to a non-BA third party over
  // a GET query). Hard-gate it behind an explicit opt-in so it can never be switched on by accident in prod.
  if (p === "callmebot") return !!env.CALLMEBOT_APIKEY;
  if (p === "meta") return !!env.META_WA_TOKEN;
  if (p === "custom") return !!(env.FOLLOWCARE_WA_URL && env.FOLLOWCARE_WA_BODY);
  return false;
}
// WhatsApp needs the full international number, digits only, no '+'. India-first: a bare 10-digit gets 91.
export function toWaNumber(phone, defaultCc) {
  var d = String(phone || "").replace(/[^\d]/g, "");
  if (d.length === 10) d = String(defaultCc || "91") + d;
  return d;
}
// Fill a {{token}} template from a values map (used by the `custom` BSP body). Deterministic + testable.
// opts.json: the body is JSON and each {{token}} sits inside a JSON string, so a value is escaped as JSON string
// content. Pasted raw, a newline or a quote (the day close is several lines) made the body invalid JSON and the
// provider refused the message.
export function fillTemplate(tpl, vals, opts) {
  var json = !!(opts && opts.json);
  return String(tpl || "").replace(/\{\{\s*(\w+)\s*\}\}/g, function (_, k) { var v = vals[k] != null ? String(vals[k]) : ""; return json ? JSON.stringify(v).slice(1, -1) : v; });
}

export async function sendWhatsApp(env, msg) {
  var p = waProvider(env);
  if (!p || !waConfigured(env)) { try { console.warn("[followcare/wa] provider not configured (" + (p || "none") + ")"); } catch (e) {} return { ok: false, skipped: true, reason: "not_configured" }; }
  var to = toWaNumber(msg.toE164, env.FOLLOWCARE_DEFAULT_CC);
  if (!to || to.length < 10) return { ok: false, reason: "bad_number" };
  try {
    if (p === "callmebot") return await sendCallMeBot(env, to, msg);
    if (p === "custom") return await sendCustom(env, to, msg);
    if (p === "meta") return await sendMeta(env, to, msg);
  } catch (e) { try { console.warn("[followcare/wa] exception", String(e && e.message || e)); } catch (x) {} return { ok: false, reason: "exception" }; }
  return { ok: false, reason: "unknown_provider" };
}

// ---- CallMeBot (TEST ONLY) --------------------------------------------------------------
async function sendCallMeBot(env, to, msg) {
  var url = "https://api.callmebot.com/whatsapp.php?phone=" + encodeURIComponent(to) +
    "&text=" + encodeURIComponent(msg.body || "") + "&apikey=" + encodeURIComponent(env.CALLMEBOT_APIKEY);
  var r = await fetch(url, { method: "GET" });
  var text = await r.text();
  var ok = r.ok && /queued|message sent|success/i.test(text);
  return { ok: !!ok, providerId: null, status: r.status, detail: ok ? null : String(text).replace(/<[^>]+>/g, " ").slice(0, 200) };
}

// ---- Meta Cloud API ----------------------------------------------------------------------
// ok means Meta accepted the message. Whether it reached the phone is reported later by webhook, which we do not read.
async function sendMeta(env, to, msg) {
  var wa = msg.wa || {}, t = WA_TEMPLATES[wa.key];
  if (!t) return { ok: false, reason: "no_wa_template" };
  // Meta refuses a parameter with a newline, a tab or a run of spaces.
  var slots = (wa.slots || []).map(function (v) { return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); });
  if (slots.length !== t.eg.length || slots.some(function (v) { return !v; })) return { ok: false, reason: "template_mismatch" };
  var r = await WHATSAPP_KIND.providers.meta_cloud.sendTemplate({
    settings: { phoneNumberId: META_PHONE_ID, apiVersion: META_API_VERSION }, secrets: { accessToken: env.META_WA_TOKEN },
    to: to, templateName: t.name, language: "en", params: slots, buttonParam: t.auth ? slots[0] : "" });
  if (!r.ok) { try { console.warn("[wa/meta] " + t.name + ": " + String(r.detail || r.reason).replace(/\d{10,}/g, "[num]")); } catch (e) {} }
  return { ok: r.ok, providerId: r.providerId || null, status: r.httpStatus, reason: r.ok ? undefined : r.reason, detail: r.ok ? null : r.detail };
}

// ---- Custom BSP (production, config-only) -----------------------------------------------
async function sendCustom(env, to, msg) {
  var vars = msg.vars || {};
  var vals = { to: to, name: vars.name != null ? vars.name : (vars.var1 || ""), link: vars.link != null ? vars.link : (vars.var2 || ""), text: msg.body || "" };
  var headers = { "Content-Type": "application/json" };
  try { if (env.FOLLOWCARE_WA_HEADERS) Object.assign(headers, JSON.parse(env.FOLLOWCARE_WA_HEADERS)); } catch (e) {}
  var ctype = ""; Object.keys(headers).forEach(function (h) { if (h.toLowerCase() === "content-type") ctype = String(headers[h]); });
  var body = fillTemplate(env.FOLLOWCARE_WA_BODY, vals, { json: /json/i.test(ctype) });
  var r = await fetch(env.FOLLOWCARE_WA_URL, { method: "POST", headers: headers, body: body });
  var text = await r.text();
  return { ok: r.ok, providerId: null, status: r.status, detail: r.ok ? null : String(text).slice(0, 200) };
}
