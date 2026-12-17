/* functions/_onboard_jobs.js - the two daily jobs behind onboarding v2 (vault/plans/Onboarding-Conversion-v2.md).
 *
 * 1. State count  -> usageKv "ob2:statecount" { asOf, basis, states: { "<State>": { doctor, student } } }.
 *    Counts VERIFIED accounts from the verification records (KV "icu:doctor:<uid>", written by verify-doctor and the
 *    admin approvals): status "verified" counts as a doctor, "trainee_verified" as a student, by the STATE of the
 *    council on the record. No council state, no count (trainee records carry no council today, so the student
 *    figure stays empty and step 4 shows no stat to students rather than a guess). Step 4 shows it floored (_onboard_v2.js stateStat: never under
 *    50, rounded down to 10) and says exactly what it counts.
 * 2. Cohort       -> usageKv "ob2:cohort" { asOf, windowDays, arms: { a|b: { enrolled, matured, done, paid, rate } } }.
 *    Every enrolled account (KV "ob2:<uid>" { arm, enrolledAt, doneAt? }) whose 14 days have passed is "matured"; it
 *    converted when entitlements/<uid>.firstPurchaseAt (stamped by _entitlements.js recordTierPurchase) falls inside
 *    enrolledAt + 14 days. rate = paid / matured. Accounts too young are counted as enrolled only.
 * Both run from POST /api/onboarding/jobs-run (admin token), on the worker's daily 05:30 UTC cron. Each is bounded
 * (MAX_RECORDS) so one run can never exhaust the invocation; the result says when it stopped early. No PHI is read
 * or written: council names and timestamps only. */

export const COHORT_DAYS = 14;
export const MAX_RECORDS = 3000;
const DAY = 864e5;

// Council name -> state. Matches the state's own name first, then the historic council names.
const STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
  "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Puducherry",
  "Jammu and Kashmir", "Ladakh", "Chandigarh", "Andaman and Nicobar Islands", "Lakshadweep", "Dadra and Nagar Haveli and Daman and Diu"];
const ALIAS = [[/travancore|cochin/i, "Kerala"], [/bombay/i, "Maharashtra"], [/orissa/i, "Odisha"], [/pondicherry/i, "Puducherry"],
  [/jammu|kashmir|\bj\s*&\s*k\b/i, "Jammu and Kashmir"], [/uttaranchal/i, "Uttarakhand"], [/\bmysore\b/i, "Karnataka"], [/madras/i, "Tamil Nadu"],
  [/\b(dmc)\b/i, "Delhi"]];
export function councilState(council) {
  const c = String(council || "").trim(); if (!c) return null;
  // Longest names first so "Arunachal Pradesh" never reads as "Andhra Pradesh" and "Uttarakhand" never as "Uttar Pradesh".
  const byLen = STATES.slice().sort((a, b) => b.length - a.length);
  for (const s of byLen) if (new RegExp("\\b" + s.replace(/ and /g, "\\s*(and|&)\\s*") + "\\b", "i").test(c)) return s;
  for (const [rx, s] of ALIAS) if (rx.test(c)) return s;
  return null;   // "Medical Council of India", "National Medical Commission": no state
}

/* Aggregate verification records -> { states, counted, skipped }. */
export function stateCounts(records) {
  const states = {}; let counted = 0, skipped = 0;
  for (const r of records || []) {
    if (!r) continue;
    const st = r.status || (r.verified ? "verified" : "");
    const aud = st === "verified" ? "doctor" : st === "trainee_verified" ? "student" : null;
    if (!aud) continue;
    const s = councilState(r.council || r.smcName || r.stateCouncil);
    if (!s) { skipped++; continue; }
    if (!states[s]) states[s] = { doctor: 0, student: 0 };
    states[s][aud]++; counted++;
  }
  return { states, counted, skipped };
}

/* Cohort rollup from enrolment records [{ uid, arm, enrolledAt, doneAt }] and a purchase map uid -> firstPurchaseAt. */
export function cohort(enrolments, firstPaid, now) {
  now = now || Date.now();
  const arms = {};
  for (const e of enrolments || []) {
    if (!e || (e.arm !== "a" && e.arm !== "b")) continue;
    const a = arms[e.arm] || (arms[e.arm] = { enrolled: 0, matured: 0, done: 0, paid: 0, rate: null });
    a.enrolled++;
    if (e.doneAt) a.done++;
    const t0 = +e.enrolledAt || 0;
    if (!t0 || now - t0 < COHORT_DAYS * DAY) continue;
    a.matured++;
    const p = +(firstPaid && firstPaid[e.uid]) || 0;
    if (p && p >= t0 && p <= t0 + COHORT_DAYS * DAY) a.paid++;
  }
  Object.keys(arms).forEach((k) => { const a = arms[k]; a.rate = a.matured ? Math.round(a.paid / a.matured * 1000) / 1000 : null; });
  return { windowDays: COHORT_DAYS, arms };
}

async function listAll(store, prefix, max, skip) {
  const out = []; let cursor, more = false;
  do {
    const page = await store.list({ prefix, cursor });
    for (const k of page.keys) {
      if (skip && skip(k.name)) continue;
      if (out.length >= max) { more = true; break; }
      out.push(k.name);
    }
    cursor = page.list_complete || more ? null : page.cursor;
  } while (cursor);
  return { keys: out, more };
}

/* deps: { usage: KV for ob2:*, docs: KV for icu:doctor:*, getEntitlement(env, uid), now } */
export async function runStateCount(env, deps) {
  const docs = deps.docs, usage = deps.usage;
  if (!docs || !usage) return { ok: false, reason: "no-kv" };
  const { keys, more } = await listAll(docs, "icu:doctor:", MAX_RECORDS);
  const recs = [];
  for (const k of keys) { try { recs.push(await docs.get(k, "json")); } catch (e) {} }
  const agg = stateCounts(recs);
  const doc = { asOf: new Date(deps.now || Date.now()).toISOString().slice(0, 10), basis: "verified-council", states: agg.states, partial: more || undefined };
  await usage.put("ob2:statecount", JSON.stringify(doc));
  return { ok: true, counted: agg.counted, skipped: agg.skipped, states: Object.keys(agg.states).length, partial: more };
}

const NOT_ENROLMENT = /^ob2:(testimonials|statecount|cohort)$/;
export async function runCohort(env, deps) {
  const usage = deps.usage, getEnt = deps.getEntitlement;
  if (!usage || !getEnt) return { ok: false, reason: "no-kv" };
  const now = deps.now || Date.now();
  const { keys, more } = await listAll(usage, "ob2:", MAX_RECORDS, (n) => NOT_ENROLMENT.test(n));
  const enr = [], paid = {};
  for (const k of keys) {
    let r = null; try { r = await usage.get(k, "json"); } catch (e) {}
    if (!r || !r.arm) continue;
    const uid = k.slice(4); enr.push({ uid, arm: r.arm, enrolledAt: r.enrolledAt, doneAt: r.doneAt });
    // Only matured accounts need the purchase read.
    if (r.enrolledAt && now - r.enrolledAt >= COHORT_DAYS * DAY) {
      try { const e = await getEnt(env, uid); if (e && e.firstPurchaseAt) paid[uid] = +e.firstPurchaseAt; } catch (e) {}
    }
  }
  const c = cohort(enr, paid, now);
  const doc = { asOf: new Date(now).toISOString().slice(0, 10), windowDays: c.windowDays, arms: c.arms, partial: more || undefined };
  await usage.put("ob2:cohort", JSON.stringify(doc));
  return { ok: true, arms: c.arms, partial: more };
}
