/* functions/_analytics.js — privacy-safe product analytics. Counts ALLOW-LISTED event names only
 * (never free-text, never PHI, never per-user detail) into KV daily rollups, so you can see feature
 * adoption + the verify->active funnel under DPDP without touching patient data. Pure + KV; tested. */

// Only these events are counted. Anything else is dropped (guarantees no PHI/free-text leaks in).
export const ALLOWED_EVENTS = [
  "app_open",
  "verify_start", "verify_complete", "verify_trial",
  "scribe_start", "scribe_saved",
  "maik_ask", "maik_query",
  "insulin_calc", "opd_patient_open", "opd_assess_save",
  "followcare_sent", "kardiox_used", "fundx_used", "connect_pull",
  "support_ticket",
  "maik_feedback_up", "maik_feedback_down",
  // First-run onboarding v2 (vault/plans/Onboarding-Conversion-v2.md). Dimensions ride as extra
  // "<event>|<key>=<value>" counters from a closed vocabulary (functions/_onboard_v2.js DIMS).
  "ob2_enrolled", "ob2_resume", "ob2_skip_all", "ob2_done",
  "ob2_story_view", "ob2_story_done", "ob2_story_skip",
  // Before sign-in (onboard-v2.js runPre): started, finished the questions, tapped "Sign in", answers carried over.
  "ob2_pre_start", "ob2_pre_done", "ob2_pre_signin", "ob2_pre_seed",
  "ob2_welcome_view", "ob2_welcome_next", "ob2_welcome_skip",
  "ob2_who_view", "ob2_who_role", "ob2_persona", "ob2_toolkit_view", "ob2_pro_view", "ob2_pro_free", "ob2_pro_want", "ob2_persona_pin",
  "ob2_demo_view", "ob2_demo_beat", "ob2_demo_answer", "ob2_demo_skip", "ob2_demo_done", "ob2_tool_story", "ob2_tool_example", "ob2_pre_skip", "ob2_pre_signin_btn",
  "ob2_home_pin", "ob2_case_view", "ob2_case_beat", "ob2_case_qsofa", "ob2_case_pick", "ob2_case_skip", "ob2_case_done",
  "ob2_s1_view", "ob2_s1_role", "ob2_s1_job", "ob2_s1_pain", "ob2_s1_done",
  "ob2_s2_view", "ob2_s2_sample", "ob2_s2_sample_tap", "ob2_s2_saved", "ob2_s2_saved_offline",
  "ob2_s3_view", "ob2_s3_verify_tap", "ob2_s3_verify_return", "ob2_s3_push_soft_view", "ob2_s3_push_soft_allow",
  "ob2_s3_push_result", "ob2_s3_later",
  "ob2_s4_view", "ob2_s4_skipped",
  "ob2_s5_view", "ob2_s5_plans", "ob2_s5_free", "ob2_s5_verify",
  "ob2_s6_view", "ob2_s6_tier", "ob2_s6_cycle", "ob2_s6_buy_tap", "ob2_s6_buy_sub_tap", "ob2_s6_free", "ob2_s6_restore",
];
const ALLOWED = new Set(ALLOWED_EVENTS);
function day(now) { return new Date(now || Date.now()).toISOString().slice(0, 10); }
const TTL = 60 * 60 * 24 * 120; // ~120 days of daily rollups

export function isAllowedEvent(e) { return ALLOWED.has(String(e || "")); }

/* One read-modify-write for an event plus its pre-validated dimension keys ("<event>|k=v"). Each key
 * must be an allowed event itself or an allowed event followed by "|". Callers build the keys with
 * dimKeys() in _onboard_v2.js, which only emits values from a closed list. */
export async function recordEvents(store, names, now) {
  if (!store || !Array.isArray(names)) return;
  var ok = names.filter(function (n) {
    n = String(n || "");
    var base = n.split("|")[0];
    return isAllowedEvent(base) && (n === base || /^[a-z0-9_]+\|[a-z]+=[a-z0-9]+$/.test(n));
  });
  if (!ok.length) return;
  var key = "analytics:" + day(now);
  try {
    var raw = await store.get(key);
    var d = raw ? JSON.parse(raw) : { byEvent: {}, total: 0 };
    if (!d.byEvent) d.byEvent = {};
    ok.forEach(function (n) { d.byEvent[n] = (d.byEvent[n] || 0) + 1; });
    d.total = (d.total || 0) + 1;
    await store.put(key, JSON.stringify(d), { expirationTtl: TTL });
  } catch (e) { /* best-effort */ }
}

export async function recordEvent(store, event, now) {
  if (!store || !isAllowedEvent(event)) return;
  var key = "analytics:" + day(now);
  try {
    var raw = await store.get(key);
    var d = raw ? JSON.parse(raw) : { byEvent: {}, total: 0 };
    if (!d.byEvent) d.byEvent = {};
    d.byEvent[event] = (d.byEvent[event] || 0) + 1;
    d.total = (d.total || 0) + 1;
    await store.put(key, JSON.stringify(d), { expirationTtl: TTL });
  } catch (e) { /* best-effort; analytics must never break a request */ }
}

// Aggregate the last N days: per-event totals + a per-day series.
export async function getAnalytics(store, days, now) {
  var out = { days: [], totals: {}, grandTotal: 0 };
  if (!store) return out;
  var n = Math.min(90, Math.max(1, days | 0 || 7));
  var base = now || Date.now();
  for (var i = 0; i < n; i++) {
    var dstr = day(base - i * 86400000);
    try {
      var raw = await store.get("analytics:" + dstr);
      var d = raw ? JSON.parse(raw) : { byEvent: {}, total: 0 };
      out.days.push({ day: dstr, total: d.total || 0, byEvent: d.byEvent || {} });
      out.grandTotal += d.total || 0;
      for (var k in (d.byEvent || {})) if (Object.prototype.hasOwnProperty.call(d.byEvent, k)) out.totals[k] = (out.totals[k] || 0) + d.byEvent[k];
    } catch (e) { out.days.push({ day: dstr, total: 0, byEvent: {} }); }
  }
  return out;
}
