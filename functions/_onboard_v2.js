/* functions/_onboard_v2.js - first-run onboarding v2 (vault/plans/Onboarding-Conversion-v2.md).
 *
 * Pure helpers + KV records for the A/B test of the six-step first run. Nothing here grants access or
 * changes a price: it assigns a test arm, stores the doctor's onboarding answers (never patient data),
 * matches a consented testimonial, and floors a state count. ON by default (owner 2026-12-04: "turn on by default").
 *
 * Env:
 *   ONBOARD_V2_SPLIT   0..100, percent of NEW phone-verified accounts put in arm "b" (default 100; "0" is the kill switch).
 *   ONBOARD_V2_SALT    hash salt; changing it reshuffles arms, so set it once (default "ob2-2026-12").
 *   ONBOARD_V2_START   epoch ms; only accounts whose first status check (claims.trialStart) is at or
 *                      after this enrol. Unset = DEFAULT_START (2026-12-04), so existing users never see the flow.
 * KV (usageKv):
 *   ob2:<uid>           { arm, enrolledAt, doneAt? }   sticky arm, written once at enrolment
 *   ob2:testimonials    [ { id, consentId, approvedAt, withdrawn?, quote, initials, designation, city,
 *                           state, role, speciality, practice } ]   owner-curated, consented only
 *   ob2:statecount      { asOf, states: { "<State>": { doctor: n, student: n } } }   from a counting job
 */

export const ROLES = ["student", "intern", "resident", "consultant", "clinic", "mo"];
export const JOBS = ["abx", "dose", "read", "notes", "opd", "docs", "guide", "logbook", "exam", "other"];
export const PAINS = ["slow", "check", "paper", "change", "examclose", "other"];
export const PRACTICE = ["govt", "private", "clinic", "icu", "opd"];
export const EXAMS = ["neetpg", "inicet", "fmge", "neetss", "iniss"];
// Profile role vocabulary used everywhere else (profile-setup.js ROLE_OPTS, role-features.js).
export const PROFILE_ROLE = { student: "student", intern: "intern", resident: "resident", consultant: "doctor", clinic: "doctor", mo: "doctor" };

export const STAT_FLOOR = 50;          // never show a state count below this
export const STAT_ROUND = 10;          // and always round it DOWN to a multiple of this
export const MAX_QUOTE = 240;

export const DEFAULT_SPLIT = 100;
export const DEFAULT_START = 1796380753836;   // 2026-12-04: accounts created from the day it was turned on
export function splitOf(env) {
  const raw = env && env.ONBOARD_V2_SPLIT;
  if (raw == null || String(raw).trim() === "") return DEFAULT_SPLIT;
  const n = parseInt(raw, 10);
  return isFinite(n) ? Math.max(0, Math.min(100, n)) : DEFAULT_SPLIT;
}
export function startOf(env) {
  const raw = env && env.ONBOARD_V2_START;
  if (raw == null || String(raw).trim() === "") return DEFAULT_START;
  const n = Number(raw);
  return isFinite(n) && n > 0 ? n : 0;
}
function saltOf(env) { return String((env && env.ONBOARD_V2_SALT) || "ob2-2026-12"); }

// Deterministic bucket 0..99 from SHA-256(salt + uid). Same uid, same salt -> same bucket, every device.
export async function bucketFor(uid, salt) {
  const bytes = new TextEncoder().encode(String(salt) + ":" + String(uid));
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const v = ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3];
  return v % 100;
}

/* Who may enrol: phone-verified, first seen on or after the start date, not an owner/tester account.
 * Returns a reason string when not eligible, or "" when eligible. */
export function ineligible(env, claims, opts) {
  const c = claims || {}, o = opts || {};
  if (!startOf(env)) return "not-started";
  if (o.owner) return "owner";
  if (c.ultimate === true || c.tier === "ultimate") return "tester";
  if (c.phoneVerified !== true) return "phone-unverified";
  const first = +c.trialStart || 0;
  if (!first || first < startOf(env)) return "existing-account";
  return "";
}

export async function assignArm(env, uid) {
  const split = splitOf(env);
  if (!uid || split <= 0) return "a";
  return (await bucketFor(uid, saltOf(env))) < split ? "b" : "a";
}

/* Read or create the sticky record. A record, once written, is never re-assigned. */
export async function enrol(env, store, uid, claims, opts) {
  if (!store || !uid) return { arm: "none", reason: "no-store" };
  let rec = null;
  try { const raw = await store.get("ob2:" + uid); rec = raw ? JSON.parse(raw) : null; } catch (e) { rec = null; }
  if (rec && rec.arm) return rec;
  const why = ineligible(env, claims, opts);
  if (why) return { arm: "none", reason: why };
  rec = { arm: await assignArm(env, uid), enrolledAt: Date.now() };
  try { await store.put("ob2:" + uid, JSON.stringify(rec)); } catch (e) {}
  return rec;
}

export async function markDone(store, uid, now) {
  if (!store || !uid) return null;
  let rec = {};
  try { const raw = await store.get("ob2:" + uid); rec = raw ? JSON.parse(raw) : {}; } catch (e) { rec = {}; }
  if (!rec.doneAt) rec.doneAt = now || Date.now();
  try { await store.put("ob2:" + uid, JSON.stringify(rec)); } catch (e) {}
  return rec;
}

function pick(v, list) { v = String(v == null ? "" : v).trim(); return list.indexOf(v) > -1 ? v : ""; }
function clean(s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n || 80); }

/* Validate the onboarding answers into a Firestore profile patch. Enumerations only; the two free
 * fields (speciality, state) are length-capped names picked from the app's own lists. No PHI field
 * exists to accept. */
export function profilePatch(body, now) {
  const b = body || {}, p = {};
  const role = pick(b.role, ROLES);
  if (role) { p.role = PROFILE_ROLE[role]; p.ob2Role = role; }
  if (b.speciality) p.speciality = clean(b.speciality, 80);
  if (b.state) p.state = clean(b.state, 60);
  const practice = Array.isArray(b.practice) ? b.practice.map(function (x) { return pick(x, PRACTICE); }).filter(Boolean) : [];
  if (practice.length) p.ob2Practice = practice.filter(function (x, i, a) { return a.indexOf(x) === i; }).join(",");
  const job = pick(b.job, JOBS); if (job) p.ob2Job = job;
  const pain = pick(b.pain, PAINS); if (pain) p.ob2Pain = pain;
  const exam = pick(b.exam, EXAMS); if (exam) p.ob2Exam = exam;
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(b.examMonth || ""))) p.ob2ExamMonth = String(b.examMonth);
  else if (b.examMonth === "undecided") p.ob2ExamMonth = "undecided";
  if (b.done === true) p.ob2DoneAt = now || Date.now();
  if (Object.keys(p).length) { p.ob2Version = 1; p.updatedAt = now || Date.now(); }
  return p;
}

/* Testimonials: consented, approved, not withdrawn, never across the student / doctor line.
 * Match order: role+speciality+setting, role+speciality, role+setting, role. At most two. */
function audience(role) { return role === "student" || role === "intern" ? "student" : "doctor"; }
export function usableTestimonial(t) {
  return !!(t && t.consentId && t.approvedAt && !t.withdrawn && t.quote && t.initials && t.designation && t.city &&
    String(t.quote).length <= MAX_QUOTE && ROLES.indexOf(t.role) > -1);
}
export function matchTestimonials(list, q) {
  const all = (Array.isArray(list) ? list : []).filter(usableTestimonial);
  const role = pick(q && q.role, ROLES); if (!role) return [];
  const spec = String((q && q.speciality) || ""), prac = String((q && q.practice) || "").split(",");
  const sameAud = all.filter(function (t) { return audience(t.role) === audience(role); });
  const exact = function (t) { return t.role === role; };
  const sp = function (t) { return !!spec && t.speciality === spec; };
  const pr = function (t) { return !!t.practice && prac.indexOf(t.practice) > -1; };
  const tiers = [
    sameAud.filter(function (t) { return exact(t) && sp(t) && pr(t); }),
    sameAud.filter(function (t) { return exact(t) && sp(t); }),
    sameAud.filter(function (t) { return exact(t) && pr(t); }),
    sameAud.filter(exact),
  ];
  for (let i = 0; i < tiers.length; i++) if (tiers[i].length) return tiers[i].slice(0, i === 0 || i === 1 ? 2 : 1).map(publicTestimonial);
  return [];
}
function publicTestimonial(t) {
  return { id: String(t.id || ""), quote: String(t.quote), initials: String(t.initials), designation: String(t.designation),
    city: String(t.city), state: String(t.state || ""), sharedOn: String(t.approvedAt).slice(0, 7) };
}

// True count, floored: below STAT_FLOOR nothing; otherwise rounded DOWN. Returns 0 for "do not show".
export function flooredCount(n) {
  n = Math.floor(+n || 0);
  if (n < STAT_FLOOR) return 0;
  return Math.floor(n / STAT_ROUND) * STAT_ROUND;
}
export function stateStat(statecount, state, role) {
  const s = statecount && statecount.states && statecount.states[String(state || "")];
  if (!s) return null;
  const aud = audience(pick(role, ROLES) || "consultant");
  const shown = flooredCount(s[aud]);
  return shown ? { count: shown, state: String(state), audience: aud, asOf: statecount.asOf || null } : null;
}

/* Analytics dimensions: a closed vocabulary, so nothing free-form can reach the rollup. */
export const DIMS = {
  arm: ["a", "b"], role: ROLES, job: JOBS, pain: PAINS,
  scope: ["state", "region", "india", "none"], week: ["in", "out", "used", "none", "pending", "paid", "unverified"],
  tier: ["student", "coresident", "pro", "physician", "physicianpro", "prep"], cycle: ["annual", "monthly"],
  push: ["granted", "denied", "dismissed", "already", "unavailable"], kind: ["testimonial", "stat", "none"],
  step: ["1", "2", "3", "4", "5", "6", "10", "11", "12"], dur: ["lt60", "60to90", "90to180", "gt180"],
  drug: ["ceftriaxone", "piptaz", "meropenem", "nitrofurantoin"], result: ["right", "partial"],
  family: ["student", "intern", "medicine", "icu", "surgery", "eye", "anaes", "obg", "paeds", "clinic", "desk", "mo"],
  tool: ["antibiogram", "syndromes", "dosecalc", "dosing", "insulin", "electrolytes", "drugmenu", "interactions", "calculators", "guidelines", "askai", "icu", "codeblue", "ward", "hospital", "startcase", "reasoning", "kardia", "kardiox", "kxlearn", "thorex", "retinalscan", "sknx", "ophthalmos", "tokos", "narke", "neo", "atlas", "clinix", "prep", "surgx", "dictate", "docs", "followcare", "maitri", "queue", "kxinbox", "pglog", "research", "staging", "oncotree", "oncohome", "speckit", "govschemes", "icdsearch", "agentconnect", "review"],
  demo: ["none", "intern", "case", "surgeon", "eye", "anaes", "obg", "paeds", "student", "clinic"],
};
export function dimKeys(event, d) {
  const out = [];
  if (!d || typeof d !== "object") return out;
  Object.keys(DIMS).forEach(function (k) {
    if (d[k] == null) return;
    const v = String(d[k]);
    if (DIMS[k].indexOf(v) > -1) out.push(event + "|" + k + "=" + v);
  });
  return out.slice(0, 4);
}
