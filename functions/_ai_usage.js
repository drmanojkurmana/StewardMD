/* StewardMD — AI Control Center: universal usage engine FOUNDATION (Phase 1).
 *
 * PURE, no I/O — fully unit-tested. Later phases compose these over KV/Firestore for recording,
 * quotas, dashboards, and the admin model selector. This module is additive: nothing imports it
 * yet, so it changes no existing behaviour.
 *
 * Design goals from the AI Control Center spec:
 *   • Plugin-style module registry — add a new AI module with ONE entry, no other code changes.
 *   • One immutable usage-record shape for EVERY module (metadata only — NEVER prompts/PHI).
 *   • Per-module daily quotas, all env-overridable without a deploy.
 *   • Cost model per provider/model (2.5 + 3.x), env-overridable, at Google's published rates.
 *   • Admin-settable model override → env → default (the "switch models" control).
 */

// ---- module registry (add a line to support a new AI module — Part 16 "future ready") ----------
// daily: default per-doctor daily cap (0 = unlimited). provider/model = the usual backend for costing.
export const AI_MODULES = {
  maik:        { id: "maik",        label: "MaiK AI",            group: "MaiK",          daily: 50,  provider: "vertex" },
  maik_case:   { id: "maik_case",   label: "MaiK Clinical Case", group: "MaiK",          daily: 25,  provider: "vertex" },
  summary:     { id: "summary",     label: "MaiK Patient Summary", group: "MaiK",        daily: 15,  provider: "vertex" }, // whole-timeline summary (Pro) — owner cap 15/day

  research:    { id: "research",    label: "Evidence Review",    group: "MaiK",          daily: 2,   provider: "vertex" }, // Research Mode: trusted-literature evidence review. env AI_LIMIT_RESEARCH / admin KV override.
  ecg:         { id: "ecg",         label: "KardiQ X (ECG)",     group: "KardiQ X",      daily: 10,  provider: "vertex" },
  thorex:      { id: "thorex",      label: "ThoreX (Chest X-ray)", group: "ThoreX",      daily: 10,  provider: "vertex" },
  ocr:         { id: "ocr",         label: "Vision / OCR",       group: "OCR",           daily: 50,  provider: "vertex" }, // ICU + Scan Meds combined
  fundx:       { id: "fundx",       label: "FundX AI",           group: "FundX",         daily: 20,  provider: "vertex" },
  followcare:  { id: "followcare",  label: "FollowCare AI",      group: "FollowCare",    daily: 100, provider: "vertex" },
  kb:          { id: "kb",          label: "Knowledge Base",     group: "Knowledge Base", daily: 0,  provider: "local"  }, // semantic search — unlimited
  clinix:      { id: "clinix",      label: "CliniX tutor",       group: "CliniX",        daily: 60,  provider: "vertex" }, // student tutor turns. Higher than maik's 50 because a Socratic lesson is many SHORT turns, not few long ones. Counted separately so a student's revision never eats their MaiK clinical allowance (and vice versa).
  surgx_note:  { id: "surgx_note",  label: "SURGX note structuring", group: "SURGX",     daily: 30,  provider: "vertex" }, // dictation -> note FIELD PLACEMENT only (never content). Its own bucket so a surgeon's documentation load is visible separately from their MaiK questions, and so exhausting one never blocks the other.
  endo_report: { id: "endo_report", label: "Endoscopy report drafting", group: "Endoscopy", daily: 40, provider: "vertex" }, // MaiK wording of an endoscopy draft from minimised, ID-tagged findings. Off server-side unless ENDOREPORT_AI="1". Own bucket so a procedure list never eats MaiK or OCR allowances.
  surgx_case:  { id: "surgx_case",  label: "SURGX Senior Surgeon Mode", group: "SURGX",  daily: 40,  provider: "vertex" }, // case mentor turns. Many SHORT turns per case, like the clinix tutor, so it is metered apart from maik's 50/day.
  stt:         { id: "stt",         label: "Speech-to-Text",     group: "Voice",         daily: 50,  provider: "vertex" },
  tts:         { id: "tts",         label: "Text-to-Speech",     group: "Voice",         daily: 50,  provider: "vertex" },
  scribe:      { id: "scribe",      label: "MaiK Scribe",        group: "Voice",         daily: 0,   provider: "vertex" }, // Pro-only voice EMR fill; capped by TIME not call-count (see scribeCaps/checkScribeTime)
  prep:        { id: "prep",        label: "PrepNucleus decks",  group: "PrepNucleus",   daily: 300, provider: "vertex" }, // Layer C PDF/notes -> deck. Unit = Gemini calls. Owner 2026-10-09: 5 decks a day, up to 50 questions each made 10 at a time (about 13 calls a round, 20 image calls); 300 = the per-device daily cap (MAIK_DEVICE_DAILY_CAP), so it binds no earlier than the device does. env AI_LIMIT_PREP / admin KV override.
  prep_qgen:   { id: "prep_qgen",   label: "PrepNucleus MaiK modules", group: "PrepNucleus", daily: 60, provider: "anthropic" }, // "Create a module with MaiK" (Claude). Unit = requests (one round = generate + verify). The real student limits are in _prep-qgen.js (modules a day, questions a module, daily USD breaker); this is the per-user backstop. env AI_LIMIT_PREP_QGEN / admin KV override.
  prep_tutor:  { id: "prep_tutor",  label: "PrepNucleus Ask MaiK", group: "PrepNucleus", daily: 0, provider: "vertex" }, // Ask MaiK online. daily 0 = unlimited ON PURPOSE: the owner meters it by the student's MaiK Token balance (gateAndCount + AI_COST_CAP_ON), not a count cap.
};
import { costCapOn, dailyCostCap, checkCostCap, resolveCostCapRole } from "./_credits.js";
import { cfgFlag, warmBillingCfg } from "./_billingcfg.js";
import { bump, readDay, mergeCounters, AIU_GROUPS, istDay, istNextMidnightMs, readSpend, spendKey, readMediumSpeed } from "./_counters.js";   // atomic D1 rollups (T53)
export function isAiModule(m) { return Object.prototype.hasOwnProperty.call(AI_MODULES, m); }
// Are the per-module daily caps actually being ENFORCED right now? (See checkModuleQuota: at launch
// they are not.) Exported so the doctor's dashboard can stop drawing "27 / 50" bars for a limit that
// blocks nobody — showing a cap that isn't real is worse than showing no cap.
export function capsEnforced(env) { return String(cfgFlag(env, "MAIK_ENFORCE_CAPS")) === "1"; }
export function aiModuleList() { return Object.keys(AI_MODULES).map((k) => ({ id: k, label: AI_MODULES[k].label, group: AI_MODULES[k].group, daily: AI_MODULES[k].daily })); }

// Per-module daily limit, env-overridable via AI_LIMIT_<MODULE> (e.g. AI_LIMIT_ECG=20). 0 = unlimited.
export function moduleDailyLimit(env, moduleId) {
  const mod = AI_MODULES[moduleId]; if (!mod) return 0;
  const raw = env && env["AI_LIMIT_" + String(moduleId).toUpperCase()];
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : mod.daily;
}

// Effective daily limit precedence: admin KV override (the in-app quota editor) > env AI_LIMIT_<M> >
// registry default. `overrides` is the object from limitOverrides(store); pure so callers read KV once.
export function resolveLimit(env, moduleId, overrides) {
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, moduleId)) {
    const v = Number(overrides[moduleId]);
    if (Number.isFinite(v) && v >= 0) return Math.floor(v);
  }
  return moduleDailyLimit(env, moduleId);
}

// ---- per-USER limit overrides (owner sets a cap for a specific email). Key: ai:ulimit:<email>. ----
export async function getUserLimit(store, email) {
  if (!store || !email) return null;
  try { return (await store.get("ai:ulimit:" + String(email).toLowerCase(), "json")) || null; } catch (e) { return null; }
}
export async function setUserLimit(store, email, moduleId, limit) {
  if (!store || !email || !isAiModule(moduleId)) return null;
  const key = "ai:ulimit:" + String(email).toLowerCase();
  const cur = (await store.get(key, "json")) || {};
  if (limit == null) delete cur[moduleId];
  else cur[moduleId] = Math.max(0, Math.floor(Number(limit) || 0));
  if (Object.keys(cur).length) await store.put(key, JSON.stringify(cur), { expirationTtl: 60 * 60 * 24 * 400 });
  else { try { await store.delete(key); } catch (e) {} }
  return Object.keys(cur).length ? cur : null;
}

// ---- cost model (INR per 1k tokens; + flat per-image / per-audio-second). Env-overridable (AI_RATE_*).
// Google's published prices, read 2026-10-02 on BOTH the Vertex AI page (cloud.google.com/vertex-ai/
// generative-ai/pricing, the one that bills us: express mode = the GLOBAL endpoint, so the "Global"
// column; non-global regions are +10% on 3.x) and the Gemini API page; the figures below are identical
// on both. USD per 1M tokens, output includes thinking. Vertex bills 2.5-flash AUDIO input at $1.00
// (not $0.30). Converted at Rs 96 per USD (rate that day 96.29):
// INR per 1k = USD per 1M x 0.096. The old figures were 4-28x below these, so cost caps, the budget
// breaker and the wallet all under-counted (owner chose to price at real cost, 2026-10-02).
// `est: true` is load-bearing: a doctor is never shown a price we are guessing at (see rateConfirmed).
export const MODEL_RATES = {
  "gemini-2.5-flash":       { in: 0.0288, out: 0.240 },   // $0.30 / $2.50
  "gemini-2.5-flash-lite":  { in: 0.0096, out: 0.0384 },  // $0.10 / $0.40
  "gemini-2.5-pro":         { in: 0.120, out: 0.960 },    // $1.25 / $10.00 (prompts up to 200k)
  "gemini-3.5-flash":       { in: 0.144, out: 0.864 },    // $1.50 / $9.00
  "gemini-3.5-flash-lite":  { in: 0.0288, out: 0.240 },   // $0.30 / $2.50
  "gemini-3.1-flash-lite":  { in: 0.024, out: 0.144 },    // $0.25 / $1.50 (the default since 2026-10-05)
  // Google's named replacement for 2.5-flash. $0.75 / $3.75 through 2026-12-31, then $1.50 / $7.50 from
  // 2027-01-01 (Gemini API pricing page, read 2026-10-05): update these figures on that date.
  "gemini-3.6-flash":       { in: 0.072, out: 0.360 },
  // Gemini 3.8 Flash (ai.google.dev/gemini-api/docs/pricing & cloud.google.com/vertex-ai/generative-ai/pricing,
  // verified 2026-12-09; Vertex model list id "gemini-3.8-flash"):
  //   - Introductory price through 2026-12-31: $0.75 in / $3.75 out per 1M tokens -> 0.072 / 0.360 INR per 1k (Rs 96/USD).
  //   - Standard price starting 2027-01-01:     $1.50 in / $7.50 out per 1M tokens -> 0.144 / 0.720 INR per 1k (Rs 96/USD).
  // Post-2026 increase is enforced automatically via MODEL_RATE_CHANGES below so metering stays real.
  "gemini-3.8-flash":       { in: 0.072, out: 0.360 },
  // Gemini 3 Flash Preview: $0.50 in / $3.00 out per 1M tokens at Rs 96/USD (INR/1k = USD/1M * 0.096).
  // Source: cloud.google.com/vertex-ai/generative-ai/pricing & ai.google.dev/gemini-api/docs/pricing (2026-12-09).
  "gemini-3-flash-preview": { in: 0.048, out: 0.288 },
  // Runware GPT-6 Luna: $0.10 in / $0.50 out per 1M tokens at Rs 96/USD (INR/1k = USD/1M * 0.096).
  // Source: functions/_runware.js header comment & runware.ai pricing (verified 2026-12-09).
  "openai:gpt@6-luna":      { in: 0.0096, out: 0.048 },
  // Runware DeepSeek V4.1 Flash: $0.15 in / $0.60 out per 1M tokens at Rs 96/USD (INR/1k = USD/1M * 0.096).
  // Source: runware.ai/models/deepseek-v4-1-flash-1017 (read 2026-12-10).
  "deepseek:v4.1@flash-1017": { in: 0.0144, out: 0.0576 },
  // Runware DeepSeek V4.1 Flash 1214: same $0.15 / $0.60 per 1M. Source: runware.ai/models/deepseek-v4-1-flash-1214 (read 2026-12-18).
  "deepseek:v4.1@flash-1214": { in: 0.0144, out: 0.0576 },
  // Runware DeepSeek V4 Flash 0731: $0.076 in / $0.153 out per 1M tokens at Rs 96/USD.
  // Source: runware.ai/models/deepseek-v4-flash and runware.ai/baseten-alternative (read 2026-12-10).
  "deepseek:v4@flash":        { in: 0.0073, out: 0.0147 },
};
// Dated price changes (effective YYYY-MM-DD UTC, matching MODEL_RETIRES / today()).
// Keeps metering real when introductory pricing expires without requiring a manual code update.
export const MODEL_RATE_CHANGES = {
  "gemini-3.8-flash": [
    { from: "2027-01-01", in: 0.144, out: 0.720 }, // $1.50 in / $7.50 out per 1M starting 2027-01-01 (Rs 96/USD)
  ],
};
const DEFAULT_RATE = { in: 0.024, out: 0.144 };             // = gemini-3.1-flash-lite (the default model)
export function baseModelRate(model, now) {
  const base = MODEL_RATES[model];
  if (!base) return null;
  let rate = { in: base.in, out: base.out };
  const changes = MODEL_RATE_CHANGES[model];
  if (Array.isArray(changes) && changes.length) {
    const day = today(now);
    for (const c of changes) {
      if (c && c.from && day >= c.from) rate = { in: c.in, out: c.out };
    }
  }
  return rate;
}
export function modelRate(env, model, now) {
  const up = "AI_RATE_" + String(model || "").toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const rin = env && Number(env[up + "_IN"]), rout = env && Number(env[up + "_OUT"]);
  const base = baseModelRate(model, now) || DEFAULT_RATE;
  return { in: Number.isFinite(rin) && rin >= 0 ? rin : base.in, out: Number.isFinite(rout) && rout >= 0 ? rout : base.out };
}
// Is this model's price a real published rate, or our own estimate? A doctor's rate card may only
// ever show CONFIRMED numbers — quoting a guess to someone deciding what to spend is worse than
// showing no rate card at all. An explicit AI_RATE_<MODEL>_IN/_OUT override counts as confirmed:
// the owner has entered the published figure. Internal costing/metering still uses the estimate.
export function rateConfirmed(env, model) {
  const base = MODEL_RATES[model];
  if (!base) return false;                       // unknown model → DEFAULT_RATE, i.e. a guess
  if (!base.est) return true;
  const up = "AI_RATE_" + String(model || "").toUpperCase().replace(/[^A-Z0-9]/g, "_");
  const rin = env && Number(env[up + "_IN"]), rout = env && Number(env[up + "_OUT"]);
  return Number.isFinite(rin) && rin >= 0 && Number.isFinite(rout) && rout >= 0;
}
// extras: { images, audioSeconds } — flat add-ons (image/audio cost, env-overridable).
export function estCostInr(env, model, inTok, outTok, extras, now) {
  const r = modelRate(env, model, now);
  let cost = (Math.max(0, inTok | 0) / 1000) * r.in + (Math.max(0, outTok | 0) / 1000) * r.out;
  const perImg = (env && Number(env.AI_COST_PER_IMAGE_INR)) || 0.35;
  // Vertex gemini-2.5-flash: 32 audio tokens per second (ai.google.dev/gemini-api/docs/audio) at $1.00
  // per 1M, plus ~3 transcript tokens per second at $2.50 per 1M = ~$0.00004/s = Rs 0.004/s at Rs 96.
  // Was Rs 0.02/s (5x high).
  const perAudioSec = (env && Number(env.AI_COST_PER_AUDIO_SEC_INR)) || 0.004;
  if (extras && extras.images) cost += (extras.images | 0) * perImg;
  if (extras && extras.audioSeconds) cost += Math.max(0, extras.audioSeconds) * perAudioSec;
  return Math.round(cost * 10000) / 10000;
}

// ---- model resolver: the "switch models" control. override (admin, KV) → env → hard default. ----
// Owner, 2026-10-05: "choose the cheapest model next available". Google retires every Gemini 2.5 model
// on Vertex on 2026-10-16 (Vertex release notes, 2026-04-02); the cheapest model that stays is
// gemini-3.1-flash-lite ($0.25 / $1.50 per 1M), cheaper than the old 2.5-flash default ($0.30 / $2.50).
export const MODEL_HARD_DEFAULT = "gemini-3.1-flash-lite";
// Image reading (prescriptions, reports, certificates, fundus) and Scribe translation stay one tier up:
// misreading a drug name is a safety risk, and the older flash-lite was measured to mistranslate clinical
// Telugu. gemini-3.5-flash-lite costs what gemini-2.5-flash did ($0.30 / $2.50), so these paths cost no
// more than before. Env VISION_MODEL / SCRIBE_MODEL still override.
export const ACCURATE_MODEL = "gemini-3.5-flash-lite";
// Shutdown dates (YYYY-MM-DD, Vertex). A retiring model is never picked up from env (a Pages variable
// pinned to it would silently keep the old model, then break on the day); the owner's console override
// may still choose it until the date, as the rollback, and is ignored from that day on.
export const MODEL_RETIRES = {
  "gemini-2.5-flash": "2026-10-16",
  "gemini-2.5-flash-lite": "2026-10-16",
  "gemini-2.5-pro": "2026-10-16",
};
function today(now) { return new Date(now == null ? Date.now() : now).toISOString().slice(0, 10); }
export function isRetiring(model) { return Object.prototype.hasOwnProperty.call(MODEL_RETIRES, String(model || "")); }
export function isRetired(model, now) { return isRetiring(model) && today(now) >= MODEL_RETIRES[model]; }
// Models the console may select today (priced Gemini models not yet shut down).
// Non-Gemini AIR ids (e.g. Runware "openai:gpt@6-luna") sit in MODEL_RATES for metering/costing,
// but stay excluded from Gemini-only envModel() / console override selection.
export function allowedModels(now) { return Object.keys(MODEL_RATES).filter((m) => m.indexOf(":") < 0 && !isRetired(m, now)); }
export const ALLOWED_MODELS = Object.keys(MODEL_RATES).filter((m) => m.indexOf(":") < 0 && !isRetiring(m));
// Cheapest non-retired Gemini model in MODEL_RATES (ranked by output+input cost, output-first).
export function cheapestGeminiModel(now) {
  const candidates = Object.keys(MODEL_RATES).filter((m) => m.indexOf("gemini") === 0 && !isRetired(m, now));
  candidates.sort((a, b) => {
    const ra = baseModelRate(a, now) || DEFAULT_RATE, rb = baseModelRate(b, now) || DEFAULT_RATE;
    return (ra.in + ra.out) - (rb.in + rb.out) || ra.out - rb.out || ra.in - rb.in;
  });
  return candidates[0] || MODEL_HARD_DEFAULT;
}
// One rule for every env model knob (GEMINI_MODEL, MAIK_ROUTER_MODEL, VISION_MODEL, UPDATES_MODEL, ...):
// a priced, non-retiring model is used as set; anything else (unset, unknown, retiring) gets `fallback`.
export function envModel(value, fallback) {
  const m = typeof value === "string" ? value.trim() : "";
  return (m && ALLOWED_MODELS.indexOf(m) > -1) ? m : fallback;
}
// The console override: any priced model, a retiring one only until its shutdown date.
export function overrideModel(value, now) {
  const m = typeof value === "string" ? value.trim() : "";
  return (m && allowedModels(now).indexOf(m) > -1) ? m : null;
}
export function resolveModel(override, env, now) {
  return overrideModel(override, now) || envModel(env && env.GEMINI_MODEL, null) || MODEL_HARD_DEFAULT;
}

// ---- immutable usage record (metadata ONLY — never prompt/PHI/output). One shape for every module. ----
function clip(s, n) { return s == null ? "" : String(s).slice(0, n); }
export function buildUsageRecord(f) {
  f = f || {};
  const inTok = Math.max(0, f.promptTokens | 0), outTok = Math.max(0, f.completionTokens | 0);
  return {
    requestId: clip(f.requestId, 64),
    ts: f.ts || 0,                                   // caller stamps (Date.now unavailable in some ctx)
    hospitalId: clip(f.hospitalId, 64),
    doctorId: clip(f.doctorId, 80),                  // already an opaque hashed id (fb:/cfa:/ip:)
    email: (typeof f.email === "string" && f.email) ? clip(f.email, 120) : null,  // account email (owner console only)
    subscription: clip(f.subscription || "unknown", 20),
    module: isAiModule(f.module) ? f.module : "unknown",
    feature: clip(f.feature, 40),
    provider: clip(f.provider || (AI_MODULES[f.module] && AI_MODULES[f.module].provider) || "vertex", 20),
    model: clip(f.model, 60),
    promptTokens: inTok, completionTokens: outTok, totalTokens: inTok + outTok,
    thinkTokens: Math.max(0, f.thinkTokens | 0),     // already inside completionTokens (billed as output); kept apart for PrepNucleus metering
    estCostInr: typeof f.estCostInr === "number" ? f.estCostInr : 0,
    latencyMs: Math.max(0, f.latencyMs | 0),
    status: (f.status === "failed" || f.status === "blocked" || f.status === "timeout") ? f.status : "success",
    httpStatus: f.httpStatus | 0,
    imageCount: Math.max(0, f.imageCount | 0),
    pdfPages: Math.max(0, f.pdfPages | 0),
    audioSeconds: Math.max(0, f.audioSeconds || 0),
    country: clip(f.country, 4), state: clip(f.state, 40),
    // NEVER: prompt text, output text, patient name/MRN, image/audio bytes, report content.
  };
}

// ============================================================================================
// KV-backed layer (I/O). All best-effort + FAIL-OPEN: metering must NEVER block or slow a
// clinical AI call. `store` is a KV namespace; `now` is injectable for tests.
// Keys: aiu:mod:<doc>:<module>:<day> (int)  aiu:doc:<doc>:<day> (json)  aiu:global:<day> (json)
//       ai:model:override (string) — the admin-selected model.
// ============================================================================================
// IST calendar day (see _counters.istDay): the doctor-facing "today", used by every writer and reader here.
function _day(now) { return istDay(now || Date.now()); }
// ISO-8601 week ("2026-W33") so the weekly budget rolls over on Monday, matching how clinicians think of a week.
function _isoWeek(now) {
  const d = new Date(now || Date.now());
  const dt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = dt.getUTCDay() || 7;                       // Mon=1..Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dow);              // nearest Thursday = the week's ISO year anchor
  const yStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((dt - yStart) / 86400000 + 1) / 7);
  return dt.getUTCFullYear() + "-W" + (wk < 10 ? "0" + wk : wk);
}
const AIU_TTL = 60 * 60 * 24 * 40; // ~40-day retention for the dashboards

// ---- MaiK Scribe TIME budget (Pro-only voice EMR fill) ----------------------------------------
// Scribe is capped by seconds of dictation, not call-count, so a doctor gets a real "30 min/day,
// 1 h/week" allowance regardless of chunk cadence. Both env-tunable; 0 = that dimension unlimited.
export function scribeCaps(env) {
  const d = Number(env && env.SCRIBE_SEC_DAY), w = Number(env && env.SCRIBE_SEC_WEEK);
  return { day: Number.isFinite(d) && d >= 0 ? d : 1800, week: Number.isFinite(w) && w >= 0 ? w : 3600 };
}
// ---- what ONE scribe call charges against that budget ------------------------------------------
// The honest unit is the NEW audio a call covers. Neither of the two things the server can see
// measures that: an opd-scribe refine resends the WHOLE growing transcript (so transcript length
// charges the same minute again on every refine), and a per-call cadence constant only holds while
// the client's cadence never moves. It moved: the refine loop went from one call per 120s to roughly
// one per 45s, and the flat 120s/call left over from the old cadence charged a 10-minute consult
// ~1680s of the 1800s daily budget -- the cap then tripped and the client stopped the recording
// mid-consultation.
//
// So the client tells us, and `sec` means: seconds of NEW dictation since this caller's PREVIOUS
// charged call -- a DELTA, never the total elapsed. Clamped to [0, SCRIBE_SEC_MAX_CALL] so one
// request can never spend a whole day's budget.
//
// Absent (any client that predates the field): fall back to the per-kind figure below. Each is the
// client's MINIMUM gap between two charged calls of that kind, so the fallback can only ever
// UNDER-charge. That direction is deliberate: under-charging loosens a cost bound, over-charging
// ends a doctor's consultation.
//   opd-scribe 45 -- gatedRefine's floor between two background refines (opd-emr.js
//                    scribeLiveMinGapMs, default 45000).
//   assessment  0 -- its only call site (opd-emr.js assessLLM) runs inside the SAME ambient session
//                    as the opd-scribe refine and re-reads the SAME audio, so charging it again is
//                    double-counting the same minutes. A client that ever runs it standalone should
//                    send `sec` for it.
//   translate  15 -- a one-shot field mic, no cadence involved.
export const SCRIBE_CALL_SEC = { assessment: 0, "opd-scribe": 45, translate: 15 };
export const SCRIBE_SEC_MAX_CALL = 300;
export function isScribeKind(kind) { return Object.prototype.hasOwnProperty.call(SCRIBE_CALL_SEC, kind); }
/* Kinds metered on the dedicated daily scribe counter (_usage.js type "scribe", env SCRIBE_DAILY)
 * instead of the 10/day OCR cap: every Scribe refine kind plus the MaiK Ask per-turn kinds
 * (next question + extraction). Image/report extraction kinds stay on "ocr". */
export function isScribeDailyKind(kind) {
  return isScribeKind(kind) || kind === "maik-ask-next" || kind === "maik-ask-extract";
}
export function scribeChargeSec(kind, sec) {
  if (!isScribeKind(kind)) return 0;
  const n = Number(sec);
  if (Number.isFinite(n) && n > 0) return Math.min(n, SCRIBE_SEC_MAX_CALL);
  return SCRIBE_CALL_SEC[kind];
}

// Pre-call: has this doctor blown the day or ISO-week dictation-seconds budget? Fail-OPEN on any
// store error (never block a paying clinician mid-consult because KV hiccuped).
export async function checkScribeTime(store, uid, now, caps) {
  if (!store || !uid) return { ok: true };
  const dk = "aiu:sec:" + uid + ":scribe:" + _day(now), wkk = "aiu:sec:" + uid + ":scribe:w" + _isoWeek(now);
  let ds = 0, ws = 0;
  try { ds = Number(await store.get(dk)) || 0; ws = Number(await store.get(wkk)) || 0; } catch (e) { return { ok: true }; }
  if (caps.day && ds >= caps.day) return { ok: false, reason: "scribe-daily", used: ds, cap: caps.day };
  if (caps.week && ws >= caps.week) return { ok: false, reason: "scribe-weekly", used: ws, cap: caps.week };
  return { ok: true, daySec: ds, weekSec: ws };
}
// Post-call: add this window's dictation seconds to the day + ISO-week rollups (metadata only, never PHI).
export async function addScribeTime(store, uid, sec, now) {
  if (!store || !uid || !(sec > 0)) return;
  const dk = "aiu:sec:" + uid + ":scribe:" + _day(now), wkk = "aiu:sec:" + uid + ":scribe:w" + _isoWeek(now);
  try {
    const ds = (Number(await store.get(dk)) || 0) + sec, ws = (Number(await store.get(wkk)) || 0) + sec;
    await store.put(dk, String(ds), { expirationTtl: 60 * 60 * 24 * 2 });    // 2 days
    await store.put(wkk, String(ws), { expirationTtl: 60 * 60 * 24 * 14 });  // 14 days
  } catch (e) { /* best-effort meter; a lost increment must never break the call */ }
}

// Pre-call: is this doctor under the per-module daily cap? Fail-open (allow) on any error / no store.
export async function checkModuleQuota(env, store, moduleId, doctorId, now) {
  if (!store || !isAiModule(moduleId)) { const l = moduleDailyLimit(env, moduleId); return { ok: true, unlimited: l === 0, limit: l }; }
  // Per-USER override (owner-set cap for this email) — ALWAYS enforces, independent of MAIK_ENFORCE_CAPS.
  if (typeof doctorId === "string" && doctorId.indexOf("em:") === 0) {
    const ul = await getUserLimit(store, doctorId.slice(3));
    if (ul && typeof ul[moduleId] === "number") {
      const cap = ul[moduleId];
      if (cap === 0) return { ok: true, unlimited: true, limit: 0 };
      const day = _day(now), key = "aiu:mod:" + doctorId + ":" + moduleId + ":" + day;
      let used = 0;
      try { used = Number(await store.get(key)) || 0; } catch (e) { return { ok: true }; }
      if (used >= cap) return { ok: false, reason: "user-limit", module: moduleId, limit: cap, used: used };
      return { ok: true, remaining: cap - used, limit: cap, used: used, perUser: true };
    }
  }
  // LAUNCH: no per-account per-module daily caps — AI (MaiK, web search, Evidence Review, Vision, ECG…)
  // behaves IDENTICALLY for every account. checkQuota (_usage.js) already skips its per-user throttles;
  // this is the SECOND cap system (aiu:mod:*) that must ALSO be uniform, else web-signed-in accounts hit
  // maik:50 / research:2 while guests/natives (ip-keyed) don't. Usage is still RECORDED for dashboards
  // (recordAiUsage runs regardless). Flip env MAIK_ENFORCE_CAPS="1" to re-enable the caps.
  if (!capsEnforced(env)) return { ok: true, unlimited: true, limit: 0 };
  const limit = resolveLimit(env, moduleId, await limitOverrides(store));   // KV override > env > default
  if (limit === 0) return { ok: true, unlimited: true, limit: 0 };
  const day = _day(now), key = "aiu:mod:" + doctorId + ":" + moduleId + ":" + day;
  let used = 0;
  try { used = Number(await store.get(key)) || 0; } catch (e) { return { ok: true }; }
  if (used >= limit) return { ok: false, reason: "module-daily", module: moduleId, limit: limit, used: used };
  return { ok: true, remaining: limit - used, limit: limit, used: used };
}

// Post-call: record one usage into the per-doctor/module + per-doctor + global daily rollups.
export async function recordAiUsage(env, store, rec, now) {
  if (!store || !rec || !isAiModule(rec.module)) return;
  const day = _day(now);
  try {
    const modKey = "aiu:mod:" + rec.doctorId + ":" + rec.module + ":" + day;
    await store.put(modKey, String((Number(await store.get(modKey)) || 0) + 1), { expirationTtl: AIU_TTL });
    const docKey = "aiu:doc:" + rec.doctorId + ":" + day;
    const d = (await store.get(docKey, "json")) || { req: 0, tok: 0, cost: 0, latSum: 0, fail: 0, byModule: {} };
    d.req += 1; d.tok += rec.totalTokens; d.cost += rec.estCostInr; d.latSum += rec.latencyMs;
    d.byModule[rec.module] = (d.byModule[rec.module] || 0) + 1;
    if (rec.status !== "success") d.fail += 1;
    await store.put(docKey, JSON.stringify(d), { expirationTtl: AIU_TTL });
    // Owner-console-only reverse map so the admin sees WHO (email) not an opaque device/uid hash.
    // Read only by the owner-gated globalUsageReport; never returned to a doctor's own summary.
    if (rec.email) { try { await store.put("aiu:email:" + rec.doctorId, rec.email, { expirationTtl: 90 * 24 * 3600 }); } catch (e) {} }
    // Global rollup: atomic D1 counters when available (T53); the KV read-modify-write below lost
    // increments under concurrency and is now only the fallback.
    const inc = { "aiu.req": 1, "aiu.cost": rec.estCostInr || 0, "aiu.fail": rec.status !== "success" ? 1 : 0 };
    inc["aiu.mod." + rec.module] = 1;
    if (rec.model) inc["aiu.model." + rec.model] = 1;
    inc["aiu.doc." + rec.doctorId] = 1;
    if (await bump(env, day, inc)) return;
    const gKey = "aiu:global:" + day;
    const g = (await store.get(gKey, "json")) || { req: 0, cost: 0, fail: 0, byModule: {}, byModel: {}, docs: {} };
    g.req += 1; g.cost += rec.estCostInr;
    if (rec.status !== "success") g.fail += 1;
    g.byModule[rec.module] = (g.byModule[rec.module] || 0) + 1;
    if (rec.model) g.byModel[rec.model] = (g.byModel[rec.model] || 0) + 1;
    g.docs[rec.doctorId] = (g.docs[rec.doctorId] || 0) + 1; // active-doctor count + top-users
    await store.put(gKey, JSON.stringify(g), { expirationTtl: AIU_TTL });
  } catch (e) { /* fail-open — never break the AI response on metering */ }
}

// Add REAL per-user spend to the day's rollup — the record checkCostCap reads to decide the free
// allowance, the wallet debits from, and the AI Usage dashboard shows.
//
// WHY THIS EXISTS: recordAiUsage runs PRE-call (from gateAndCount), before any token is generated, so
// every record it writes carries estCostInr 0 and totalTokens 0. `cost` and `tok` on aiu:doc therefore
// stayed permanently zero, while the real figures went only to _usage.js's separate maik:* rollup. The
// consequence was silent and total: with AI_COST_CAP_ON=1 the cap could never trigger, so a purchased
// wallet could never be debited, and the dashboard's token/spend tiles always read 0. _usage.js
// recordUsage now calls this once per completed call, where the true token counts exist.
//
// TWO FIXES (2026-10-02):
//  1. LOST UPDATES. This used to read-modify-write the SAME KV key as recordAiUsage (aiu:doc), so a
//     concurrent request's write erased the other's increment (spend vanished, or the request count
//     did). Spend now has its own home: atomic D1 counters when UPDATES_DB is bound (exact under any
//     concurrency), else its own KV key (aiu:spend:*), and readers (readSpend) sum both. recordAiUsage
//     never touches it, so the two writers can no longer overwrite each other.
//  2. KEY MISMATCH. Spend was written under usageKeyFor(who) but /usage, checkCostCap and the wallet
//     read the POOL-resolved key, so a co-resident pair's spend landed where nobody looked. The key is
//     pool-resolved here, the same way gateAndCount resolves it for the readers.
// ponytail: the no-D1 KV fallback can still lose an increment between two concurrent SPEND writes (it
// under-counts: the doctor gets slightly more free AI, never less); D1 is the exact path.
export async function addAiSpend(store, costKey, day, inr, tokens, env) {
  if (!store || !costKey || !day) return;
  if (!(inr > 0) && !(tokens > 0)) return;
  try {
    const key = await poolKeyFor(store, costKey);
    const cost = Math.round((inr || 0) * 10000) / 10000, tok = Math.max(0, tokens | 0);
    if (await bump(env, day, { ["aiud.cost." + key]: cost, ["aiud.tok." + key]: tok })) return;   // atomic D1
    const k = spendKey(key, day);
    const d = (await store.get(k, "json")) || { cost: 0, tok: 0 };
    d.cost = Math.round(((d.cost || 0) + cost) * 10000) / 10000;
    d.tok = (d.tok || 0) + tok;
    await store.put(k, JSON.stringify(d), { expirationTtl: AIU_TTL });
  } catch (e) { /* fail-open — metering must never break a clinical answer */ }
}

// Doctor's own daily summary (for the in-app AI Usage page). Never another doctor's data.
export async function doctorUsageSummary(env, store, doctorId, now) {
  const day = _day(now);
  // resetsAt: the next IST midnight (when `day` rolls over); updatedAt: when these figures were read.
  const out = { day: day, resetsAt: new Date(istNextMidnightMs(now || Date.now())).toISOString(), updatedAt: new Date(now || Date.now()).toISOString(),
    req: 0, tokens: 0, estCostInr: 0, avgLatencyMs: 0, byModule: {}, limits: {} };
  const ov = await limitOverrides(store);
  Object.keys(AI_MODULES).forEach((m) => { out.limits[m] = resolveLimit(env, m, ov); });
  if (!store) return out;
  try {
    const d = await store.get("aiu:doc:" + doctorId + ":" + day, "json");
    if (d) { out.req = d.req || 0; out.tokens = d.tok || 0; out.estCostInr = d.cost || 0; out.byModule = d.byModule || {}; out.avgLatencyMs = d.req ? Math.round((d.latSum || 0) / d.req) : 0; out.fail = d.fail || 0; }
  } catch (e) {}
  // + real spend (its own counters; the deploy-day carry-over still sits in d.cost/d.tok above)
  const sp = await readSpend(env, store, doctorId, day);
  out.tokens += sp.tok; out.estCostInr = Math.round((out.estCostInr + sp.cost) * 100) / 100;
  return out;
}

// ---- admin-selected model (the "switch models" control) ----
export async function getModelOverride(store) {
  try { return store ? (await store.get("ai:model:override")) || null : null; } catch (e) { return null; }
}
export async function setModelOverride(store, model, now) {
  if (!store) return false;
  if (model && !overrideModel(model, now)) return false; // only real, priced models still in service
  try { if (model) await store.put("ai:model:override", model); else await store.delete("ai:model:override"); return true; } catch (e) { return false; }
}

// ---- admin-editable per-module daily caps (the in-app "quota editor"). KV: ai:limits = {mod:limit}. ----
export async function limitOverrides(store) {
  try { return store ? ((await store.get("ai:limits", "json")) || {}) : {}; } catch (e) { return {}; }
}
export async function setLimitOverride(store, moduleId, limit) {
  if (!store || !isAiModule(moduleId)) return false;
  try {
    const o = (await store.get("ai:limits", "json")) || {};
    if (limit == null || limit === "") { delete o[moduleId]; }          // clear → back to env/default
    else { const n = Number(limit); if (!Number.isFinite(n) || n < 0) return false; o[moduleId] = Math.floor(n); }
    await store.put("ai:limits", JSON.stringify(o));
    return true;
  } catch (e) { return false; }
}

// ---- Phase 5: emergency override (kill switch), runtime budget, and admin audit log. ----
export const EMERGENCY_MODES = ["off", "pause", "cheap"]; // off=normal, pause=block all AI, cheap=force cheapest
// The emergency "cheap" mode and the lightweight calls (router, viva judge, CliniX) use the cheapest
// model in service. Was gemini-2.5-flash (2.5-flash-lite 404'd on the Developer API on 2026-08-24, and
// every 2.5 model retires on Vertex on 2026-10-16).
export const CHEAP_MODEL = MODEL_HARD_DEFAULT;
export async function getEmergency(store) {
  try { const e = store ? await store.get("ai:emergency", "json") : null; return (e && EMERGENCY_MODES.indexOf(e.mode) > -1) ? e : { mode: "off" }; } catch (e) { return { mode: "off" }; }
}
export async function setEmergency(store, mode, by, now) {
  if (!store || EMERGENCY_MODES.indexOf(mode) === -1) return false;
  try {
    if (mode === "off") await store.delete("ai:emergency");
    else await store.put("ai:emergency", JSON.stringify({ mode: mode, ts: now || 0, by: clip(by, 80) }));
    return true;
  } catch (e) { return false; }
}
export async function getBudget(store) {
  try { const v = store ? Number(await store.get("ai:budget:daily")) : NaN; return Number.isFinite(v) && v > 0 ? v : null; } catch (e) { return null; }
}
export async function setBudget(store, inr) {
  if (!store) return false;
  try {
    if (inr == null || inr === "") { await store.delete("ai:budget:daily"); return true; }  // clear → env default
    const n = Number(inr); if (!Number.isFinite(n) || n <= 0) return false;
    await store.put("ai:budget:daily", String(Math.floor(n))); return true;
  } catch (e) { return false; }
}
/* Pro daily MaiK token allowance (owner, 2026-10-10). App-wide value: KV ai:pro-daily-tokens, set in the
 * admin AI Control Center (blank = env MAIK_PRO_DAILY_TOKENS, else 20,000). Per account: KV
 * ai:utok:<email>, set in User control; -1 = unlimited for that account. Read by _usage.js checkQuota. */
export const PRO_TOKENS_DEFAULT = 20000;
export function proDailyTokensDefault(env) { const v = Number(env && env.MAIK_PRO_DAILY_TOKENS); return Number.isFinite(v) && v > 0 ? Math.floor(v) : PRO_TOKENS_DEFAULT; }
export async function getProDailyTokens(store) {
  try { const v = store ? Number(await store.get("ai:pro-daily-tokens")) : NaN; return Number.isFinite(v) && v > 0 ? Math.floor(v) : null; } catch (e) { return null; }
}
export async function setProDailyTokens(store, tokens) {
  if (!store) return false;
  try {
    if (tokens == null || tokens === "") { await store.delete("ai:pro-daily-tokens"); return true; }   // clear: back to the default
    const n = Number(tokens); if (!Number.isFinite(n) || n < 1000 || n > 10000000) return false;
    await store.put("ai:pro-daily-tokens", String(Math.floor(n))); return true;
  } catch (e) { return false; }
}
export async function getUserProTokens(store, email) {
  if (!store || !email) return null;
  try { const raw = await store.get("ai:utok:" + String(email).toLowerCase()); if (raw == null || raw === "") return null; const v = Number(raw); return Number.isFinite(v) && (v === -1 || v >= 0) ? Math.floor(v) : null; } catch (e) { return null; }
}
/* tokens: null/"" = back to the app-wide value; "unlimited" or -1 = no daily limit; else 0..10,000,000. */
export async function setUserProTokens(store, email, tokens) {
  if (!store || !email) return false;
  const key = "ai:utok:" + String(email).toLowerCase();
  try {
    if (tokens == null || tokens === "") { await store.delete(key); return true; }
    const n = (tokens === "unlimited") ? -1 : Number(tokens);
    if (!Number.isFinite(n) || (n !== -1 && (n < 0 || n > 10000000))) return false;
    await store.put(key, String(Math.floor(n)), { expirationTtl: 60 * 60 * 24 * 400 }); return true;
  } catch (e) { return false; }
}
// Abuse-watchlist threshold — requests/doctor/day to flag. KV override > env AI_ABUSE_REQ_THRESHOLD > 100.
export const ABUSE_DEFAULT = 100;
export async function getAbuseThreshold(store, env) {
  try { if (store) { const v = Number(await store.get("ai:abuse:threshold")); if (Number.isFinite(v) && v > 0) return Math.floor(v); } } catch (e) {}
  const e = Number(env && env.AI_ABUSE_REQ_THRESHOLD);
  return Number.isFinite(e) && e > 0 ? Math.floor(e) : ABUSE_DEFAULT;
}
export async function setAbuseThreshold(store, n) {
  if (!store) return false;
  try {
    if (n == null || n === "") { await store.delete("ai:abuse:threshold"); return true; }  // clear → env/default
    const v = Number(n); if (!Number.isFinite(v) || v <= 0) return false;
    await store.put("ai:abuse:threshold", String(Math.floor(v))); return true;
  } catch (e) { return false; }
}
// Admin audit log — who changed what, when (newest first, capped). No PHI.
const AUDIT_CAP = 60;
export async function auditRecord(store, action, detail, by, now) {
  if (!store) return;
  try {
    const list = (await store.get("ai:audit", "json")) || [];
    list.unshift({ ts: now || 0, action: clip(action, 40), detail: clip(detail, 120), by: clip(by, 80) });
    await store.put("ai:audit", JSON.stringify(list.slice(0, AUDIT_CAP)));
  } catch (e) { /* best-effort */ }
}
export async function getAudit(store) {
  try { return store ? ((await store.get("ai:audit", "json")) || []) : []; } catch (e) { return []; }
}

// Co-resident shared AI pool: an admin-linked account meters under its pool owner's key
// (KV ai:pool:<doctorId> -> <ownerDoctorId>), so both accounts of the ₹299 pair draw from one AI
// bucket (module counts, cost cap + credits all keyed by the resolved owner). Fail-open to self.
export async function poolKeyFor(store, doctorId) {
  if (!store || !doctorId) return doctorId;
  try { const m = await store.get("ai:pool:" + doctorId); return m || doctorId; } catch (e) { return doctorId; }
}

// ---- endpoint convenience: enforce the per-module daily cap AND count the call in one step. ----
// Returns { ok:true, used, limit, remaining } when allowed (and increments the counters), or
// { ok:false, reason:"module-daily", module, used, limit } when the doctor is at the cap. FAIL-OPEN:
// no store / unknown module / unlimited (daily=0) → allowed, uncounted. The count is per ATTEMPT
// (recorded before the AI call) so the cap can never be exceeded by a slow/failed call, EXCEPT with
// deferRecord (MaiK /explain), where it is committed only for a generated answer; token/cost
// detail is layered on separately by the endpoint's own precise metering.
/* waitUntil (optional): defer the ANALYTICS rollup past the response. Measured on production, this
 * whole function cost ~1.1s in front of every answer — the single largest non-model stage.
 *
 * What must stay synchronous, and does: the per-module quota count. Its own contract is that the
 * count is recorded per ATTEMPT, BEFORE the AI call, so a slow or failed call can never exceed the
 * cap — deferring that would let a burst slip past the limit. The cost cap likewise still blocks
 * before returning. Only recordAiUsage — the admin rollup, which gates nothing — is deferred.
 *
 * warmBillingCfg and poolKeyFor are independent of each other, so they are started together. */
/* ownerExempt (optional): the caller is a verified OWNER (functions/_adminauth.js ownerOK).
 *
 * WHY: _usage.js checkQuota already exempts owners from its per-USER throttles, but this SECOND cap
 * system did not — so an owner could be blocked by a limit meant for regular users while being
 * exempt from the equivalent limit one layer up. That inconsistency is the bug.
 *
 * Scope of the exemption is deliberately narrow, mirroring checkQuota: it skips the per-module daily
 * cap and the per-USER cost cap. It does NOT skip metering — recordAiUsage still runs, so owner spend
 * is still counted in the dashboards and still feeds the PROJECT-WIDE daily-cost circuit breaker,
 * which nothing exempts anybody from. An owner can be uncapped without being invisible. */
/* deferRecord (optional, T36): check the cap now but DON'T count yet. The result carries commit(), which
 * the caller runs only once an answer was actually generated, so a cache hit or a failed generation
 * never uses up one of the doctor's daily questions. The cap check itself is unchanged. */
export async function gateAndCount(env, store, moduleId, doctorId, subscription, now, email, waitUntil, ownerExempt, deferRecord, uid) {
  const _t = { t0: Date.now() };
  const [, pooled] = await Promise.all([
    warmBillingCfg(store).catch(function () {}),           // live enforce/cost-cap flags (cached 30s)
    poolKeyFor(store, doctorId)                            // co-resident pair shares ONE AI bucket
  ]);
  doctorId = pooled;
  _t.warm = Date.now() - _t.t0;
  const q = await checkModuleQuota(env, store, moduleId, doctorId, now);
  _t.quota = Date.now() - _t.t0;
  // An owner is never blocked by the per-module cap — but usage is still recorded below.
  if (!q.ok && !ownerExempt) return q;                     // at the per-module daily cap → block
  // Per-user daily AI-COST cap (rupees), then prepaid credits. Inert unless AI_COST_CAP_ON=1.
  if (costCapOn(env) && !ownerExempt) {
    const capRole = uid ? await resolveCostCapRole(env, store, uid, now) : null;
    const cap = await dailyCostCap(env, store, email, capRole);
    const cc = await checkCostCap(env, store, doctorId, cap, now);
    if (!cc.ok) return cc;                                 // { ok:false, reason:"ai-cost-cap", resetAt, ... }
  }
  _t.cost = Date.now() - _t.t0;
  // extra (deferred commit only): the call's real metering fields (model, tokens, cost, feature, latency,
  // status), merged under the identity fields so one record per call carries them (PrepNucleus 6.8).
  // MaiK /explain commits with no argument, exactly as before.
  const rec = function (extra) {
    const f = Object.assign({}, (extra && typeof extra === "object") ? extra : {}, { doctorId: doctorId, module: moduleId, subscription: subscription, ts: now || 0, email: email });
    return recordAiUsage(env, store, buildUsageRecord(f), now);
  };
  if (deferRecord) { try { q.commit = rec; } catch (e) {} }
  else if (typeof waitUntil === "function") { try { waitUntil(rec().catch(function () {})); } catch (e) {} }
  else { try { await rec(); } catch (e) {} }
  _t.rec = Date.now() - _t.t0;
  try { q._ms = _t; } catch (e) {}                         // stage attribution; callers ignore extras
  return q;                                                // allowed; carries used/limit/remaining
}

// ---- admin: today's GLOBAL AI rollup (no PHI). Doctor ids are already opaque hashes. ----
export async function globalUsageReport(env, store, now) {
  const day = _day(now);
  const out = { day: day, req: 0, estCostInr: 0, fail: 0, byModule: {}, byModel: {}, activeDoctors: 0, topDoctors: [], limits: {}, modelOverride: null };
  const ov = await limitOverrides(store);
  Object.keys(AI_MODULES).forEach((m) => { out.limits[m] = resolveLimit(env, m, ov); });
  if (!store) return out;
  try {
    // KV (fallback / pre-migration) + D1 atomic counters (T53), summed.
    const g0 = await store.get("aiu:global:" + day, "json");
    const d1 = await readDay(env, day, "aiu.");
    const g = (d1 && Object.keys(d1).length) ? mergeCounters(g0 || { req: 0, cost: 0, fail: 0, byModule: {}, byModel: {}, docs: {} }, d1, "aiu", AIU_GROUPS) : g0;
    if (g) {
      out.req = g.req || 0; out.estCostInr = Math.round((g.cost || 0) * 100) / 100; out.fail = g.fail || 0;
      out.byModule = g.byModule || {}; out.byModel = g.byModel || {};
      const docs = g.docs || {};
      out.activeDoctors = Object.keys(docs).length;
      out.topDoctors = Object.keys(docs).map((d) => ({ doctor: d, req: docs[d] })).sort((a, b) => b.req - a.req).slice(0, 20);
      // Owner console: resolve each opaque doctor id to its account email (map written on AI requests).
      await Promise.all(out.topDoctors.map(async (d) => { try { d.email = (await store.get("aiu:email:" + d.doctor)) || null; } catch (e) { d.email = null; } }));
    }
    out.modelOverride = await getModelOverride(store);
    // Real project cost + budget come from the _usage.js token rollup (this per-module rollup carries
    // request counts, not token cost). Same day-key format, so a direct read is safe (fail → 0).
    let realCost = 0;
    try { const mg = await store.get("maik:global:" + day, "json"); if (mg && typeof mg.cost === "number") realCost = mg.cost; } catch (e) {}
    try { const md = await readDay(env, day, "maik.cost"); if (md && md["maik.cost"]) realCost += md["maik.cost"]; } catch (e) {}
    out.realCostInr = Math.round(realCost * 100) / 100;
    out.forecastMonthlyInr = Math.round(realCost * 30);            // rough: today's spend projected over 30 days
    out.budget = await getBudget(store);
    out.emergency = await getEmergency(store);
    // Abuse watch: doctors with an abnormally high request count today. Threshold is KV-editable
    // (ai:abuse:threshold) from the console, falling back to env AI_ABUSE_REQ_THRESHOLD then default.
    const abuseThreshold = await getAbuseThreshold(store, env);
    out.watchlist = out.topDoctors.filter((d) => d.req >= abuseThreshold).slice(0, 10);
    out.abuseThreshold = abuseThreshold;
    out.mediumSpeed = await readMediumSpeed(env, store, day);
  } catch (e) {}
  return out;
}

// Owner dashboard: one row per SIGNED-IN user (email) for a day — usage + any per-user caps.
export async function usersReport(store, day, env) {
  if (!store) return { users: [], truncated: false };
  const prefix = "aiu:doc:em:";
  let names = [];
  try { names = ((await store.list({ prefix: prefix })).keys || []).map((k) => k.name).filter((k) => k.endsWith(":" + day)); } catch (e) { return { users: [], truncated: false }; }
  const truncated = names.length > 200;
  names = names.slice(0, 200);
  const users = [];
  for (const key of names) {
    const email = key.slice(prefix.length, key.length - (day.length + 1));   // aiu:doc:em:<email>:<day>
    let d = {}; try { d = (await store.get(key, "json")) || {}; } catch (e) {}
    const limits = (await getUserLimit(store, email)) || {};
    const sp = await readSpend(env, store, "em:" + email, day);
    users.push({ email: email, req: d.req || 0, cost: Math.round(((d.cost || 0) + sp.cost) * 100) / 100, byModule: d.byModule || {}, limits: limits });
  }
  users.sort((a, b) => b.req - a.req);
  return { users: users, truncated: truncated };
}
