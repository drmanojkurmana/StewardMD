/* PrepNucleus College Cohort helpers (functions/api/prep/cohort/[[path]].js).
 *
 * Opt-in weekly batch leaderboards for students and interns (and verified college profiles).
 * Keys: uidh = sha256(uid) prefix 24 (never uid or email).
 * Display name: first name plus last initial ("Asha R"), never email or full surname.
 * Anti-cheat: per-day counts capped at MAX_DAILY_ANSWERED (500), correct <= answered,
 * only days within SYNC_LOOKBACK_DAYS..today accepted.
 * Rate-limited via usageKv(env) (fail-open when no KV is bound).
 */
import { fsGet } from "./_fbfirestore.js";
import { usageKv } from "./_usage.js";
import { ownerEmails } from "./_adminauth.js";
import { uidHash } from "./_prep-arena.js";
import { istDay, weekStart, randomCode, collegeKey, cleanText } from "./_prep-social.js";

const DAY = 86400e3;
export const MAX_DAILY_ANSWERED = 500;
export const SYNC_LOOKBACK_DAYS = 14;
export const STREAK_LOOKBACK_DAYS = 90;
export const MAX_ADMIN_BATCHES = 3;
export const COHORT_CODE_RE = /^[A-HJ-NP-Z2-9]{6,12}$/;
export const COHORT_READ_LIMIT = 60;
export const COHORT_WRITE_LIMIT = 30;
export const COHORT_CREATE_DAILY = 5;

export function cohortEnabled(env) {
  return String((env && env.PREP_COHORT_ON) || "") === "1";
}

export function isOwnerClaims(env, claims) {
  const email = claims && typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  return !!email && ownerEmails(env).indexOf(email) >= 0;
}

/* First name plus last initial ("Dr. Asha Kumari Rao" -> "Asha R", "Bilal" -> "Bilal").
 * Never leaks an email address; falls back to "Student <4hex>". */
export function shortDisplayName(rawName, uidh) {
  const s = cleanText(rawName, 80);
  if (!s || s.indexOf("@") >= 0) return "Student " + String(uidh || "0000").slice(-4);
  const parts = s.split(" ").filter(Boolean);
  if (parts.length >= 2 && /^dr\.?$/i.test(parts[0])) parts.shift();
  if (!parts.length) return "Student " + String(uidh || "0000").slice(-4);
  const first = parts[0].replace(/[^A-Za-z0-9.'-]/g, "").slice(0, 24) || parts[0].slice(0, 24);
  if (parts.length === 1) return first;
  const last = parts[parts.length - 1].replace(/[^A-Za-z]/g, "");
  const initial = last ? last.charAt(0).toUpperCase() : "";
  return initial ? first + " " + initial : first;
}

/* Accept 4-digit batch year 2015..2035 (e.g. "2021") or "intern" / "pg". */
export function normalizeBatchYear(raw) {
  const s = cleanText(raw, 20).toLowerCase().replace(/^batch\s+/, "");
  if (/^20(?:1[5-9]|2\d|3[0-5])$/.test(s)) return s;
  if (s === "intern" || s === "interns") return "intern";
  if (s === "pg") return "pg";
  return "";
}

export function defaultBatchLabel(batchYear, customLabel) {
  const custom = cleanText(customLabel, 40);
  if (custom.length >= 2) return custom;
  if (batchYear === "intern") return "Interns";
  if (batchYear === "pg") return "PG Batch";
  return "Batch " + batchYear;
}

export function isValidDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/* Sanitize and anti-cheat-cap client daily progress entries.
 * Only days in [today - SYNC_LOOKBACK_DAYS, today] are kept.
 * answered clamped to [0, MAX_DAILY_ANSWERED], correct clamped to [0, answered]. */
export function sanitizeDailyEntries(days, now = Date.now()) {
  if (!Array.isArray(days)) return null;
  const today = istDay(now);
  const minDay = istDay(now - SYNC_LOOKBACK_DAYS * DAY);
  const byDay = new Map();
  for (const item of days.slice(0, 31)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const day = String(item.day || "").trim();
    if (!isValidDay(day) || day < minDay || day > today) continue;
    const rawAns = Number(item.answered);
    const rawCor = Number(item.correct);
    if (!Number.isFinite(rawAns)) continue;
    const answered = Math.min(MAX_DAILY_ANSWERED, Math.max(0, Math.floor(rawAns)));
    const correct = Number.isFinite(rawCor) ? Math.min(answered, Math.max(0, Math.floor(rawCor))) : 0;
    const prev = byDay.get(day);
    if (!prev || answered > prev.answered || (answered === prev.answered && correct > prev.correct)) {
      byDay.set(day, { day, answered, correct });
    }
  }
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/* Consecutive IST days with answered > 0, ending today (or yesterday if none today yet). */
export function computeStreak(dayMap, now = Date.now()) {
  if (!dayMap || typeof dayMap !== "object") return 0;
  const today = istDay(now);
  let offset = (dayMap[today] || 0) > 0 ? 0 : 1;
  if (offset === 1 && !((dayMap[istDay(now - DAY)] || 0) > 0)) return 0;
  let streak = 0;
  for (let k = offset; k < STREAK_LOOKBACK_DAYS + offset; k++) {
    const d = istDay(now - k * DAY);
    if ((dayMap[d] || 0) > 0) streak++;
    else break;
  }
  return streak;
}

/* Rank visible members by (answered DESC, accuracy DESC, streak DESC).
 * Competition ranking (1, 1, 3): identical (answered, accuracy, streak) share rank.
 * Returns { rows, me } with NO uidh, uid, or email anywhere. */
export function rankBoard(entries, myUidh) {
  const enriched = (entries || []).map((e) => {
    const answered = Math.max(0, Math.floor(Number(e.answered) || 0));
    const correct = Math.min(answered, Math.max(0, Math.floor(Number(e.correct) || 0)));
    const streak = Math.max(0, Math.floor(Number(e.streak) || 0));
    const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;
    return {
      uidh: e.uidh,
      name: String(e.displayName || "Student"),
      hidden: !!e.hidden,
      answered,
      accuracy,
      streak,
    };
  });

  const visible = enriched.filter((e) => !e.hidden).sort((a, b) => {
    if (b.answered !== a.answered) return b.answered - a.answered;
    const aa = a.accuracy == null ? -1 : a.accuracy;
    const ba = b.accuracy == null ? -1 : b.accuracy;
    if (ba !== aa) return ba - aa;
    if (b.streak !== a.streak) return b.streak - a.streak;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });

  let prevKey = null;
  let rank = 0;
  let myRank = null;
  const rows = visible.map((e, i) => {
    const key = e.answered + "|" + (e.accuracy == null ? -1 : e.accuracy) + "|" + e.streak;
    if (key !== prevKey) {
      rank = i + 1;
      prevKey = key;
    }
    const isMe = e.uidh === myUidh;
    if (isMe) myRank = rank;
    return {
      rank,
      name: e.name,
      answered: e.answered,
      accuracy: e.accuracy,
      streak: e.streak,
      ...(isMe ? { me: true } : {}),
    };
  });

  const mine = enriched.find((e) => e.uidh === myUidh) || null;
  const me = mine ? {
    rank: mine.hidden ? null : myRank,
    name: mine.name,
    answered: mine.answered,
    accuracy: mine.accuracy,
    streak: mine.streak,
    hidden: mine.hidden,
  } : null;

  return { rows, me };
}

/* Read the caller's verified profile (KV icu:doctor:<uid> + Firestore users/<uid>/profile/self).
 * Only a verified account (verified doctor/resident or trainee_verified student/intern)
 * exposes a verified college. Unverified accounts return verified: false, college: null. */
export async function verifiedCollegeFor(env, claims, uid, deps = {}) {
  const readFs = deps.fsGet || fsGet;
  const kvStore = deps.verifyKv || (env && (env.CASES_KV || env.GHIS_KV)) || null;
  const [kvRec, profDoc] = await Promise.all([
    kvStore ? kvStore.get("icu:doctor:" + uid, "json").catch(() => null) : Promise.resolve(null),
    readFs ? readFs(env, "users/" + uid + "/profile/self").catch(() => null) : Promise.resolve(null),
  ]);
  const prof = (profDoc && profDoc.fields) || {};
  const kvStatus = kvRec && kvRec.status;
  const verified = !!(
    (claims && (claims.verified === true || claims.traineeVerified === true)) ||
    (kvRec && (kvStatus === "verified" || kvStatus === "trainee_verified" || kvRec.verified === true))
  );
  const rawCollege = (prof && prof.hospital) || (kvRec && kvRec.extractedInstitution) || "";
  const cleanedCollege = cleanText(rawCollege, 120);
  const hasCollege = verified && collegeKey(cleanedCollege).length >= 3;
  const state = hasCollege ? cleanText((prof && prof.state) || "", 40) : "";
  const pickName = (...xs) => {
    for (const x of xs) {
      const t = cleanText(x, 80);
      if (t && t.indexOf("@") < 0) return t;
    }
    return "";
  };
  const fullName = pickName(claims && claims.name, prof && prof.name, kvRec && kvRec.name);
  const role = (kvRec && kvRec.role) || (prof && prof.role) || (claims && claims.traineeVerified ? "student" : "") || "";
  return {
    verified,
    college: hasCollege ? cleanedCollege : null,
    state: state || null,
    fullName,
    role,
  };
}

/* KV-backed per-user rate limit (fail-open when no KV is bound). */
export async function rateLimitCohort(env, uidh, bucket, now = Date.now()) {
  const kv = usageKv(env);
  if (!kv) return false;
  const limit = bucket === "create" ? COHORT_CREATE_DAILY : bucket === "write" ? COHORT_WRITE_LIMIT : COHORT_READ_LIMIT;
  const ttl = bucket === "create" ? 86400 : 600;
  const win = bucket === "create" ? istDay(now) : String(Math.floor(now / (ttl * 1000)));
  const key = `prep:cohort:rl:${bucket}:${uidh}:${win}`;
  try {
    const n = parseInt((await kv.get(key)) || "0", 10);
    if (n >= limit) return true;
    await kv.put(key, String(n + 1), { expirationTtl: ttl + 60 });
  } catch (e) {}
  return false;
}

export const COHORT_DDL = [
  "CREATE TABLE IF NOT EXISTS cohort_batches (id TEXT PRIMARY KEY, college_key TEXT NOT NULL, college TEXT NOT NULL, state_key TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', batch_year TEXT NOT NULL, label TEXT NOT NULL, code TEXT NOT NULL UNIQUE, admin_uidh TEXT, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS cohort_batches_college ON cohort_batches (college_key, batch_year)",
  "CREATE INDEX IF NOT EXISTS cohort_batches_code ON cohort_batches (code)",
  "CREATE TABLE IF NOT EXISTS cohort_members (uidh TEXT PRIMARY KEY, batch_id TEXT NOT NULL, display_name TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS cohort_members_batch ON cohort_members (batch_id, hidden)",
  "CREATE TABLE IF NOT EXISTS cohort_daily (uidh TEXT NOT NULL, day TEXT NOT NULL, answered INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (uidh, day))",
  "CREATE INDEX IF NOT EXISTS cohort_daily_day ON cohort_daily (day, uidh)",
];

const _readyDbs = new WeakSet();
export async function ensureCohortTables(db) {
  if (!db || _readyDbs.has(db)) return;
  await db.batch(COHORT_DDL.map((sql) => db.prepare(sql)));
  _readyDbs.add(db);
}

export function cohortDeleteStmts(db, uidh) {
  return [
    db.prepare("DELETE FROM cohort_daily WHERE uidh = ?").bind(uidh),
    db.prepare("DELETE FROM cohort_members WHERE uidh = ?").bind(uidh),
    db.prepare("UPDATE cohort_batches SET admin_uidh = (SELECT m.uidh FROM cohort_members m WHERE m.batch_id = cohort_batches.id ORDER BY m.joined_at, m.uidh LIMIT 1) WHERE admin_uidh = ?").bind(uidh),
    db.prepare("DELETE FROM cohort_batches WHERE NOT EXISTS (SELECT 1 FROM cohort_members m WHERE m.batch_id = cohort_batches.id)"),
  ];
}

export async function generateUniqueBatchCode(db) {
  for (let i = 0; i < 6; i++) {
    const code = randomCode(8);
    const exists = await db.prepare("SELECT 1 AS x FROM cohort_batches WHERE code = ?").bind(code).first();
    if (!exists) return code;
  }
  return null;
}

export { uidHash, istDay, weekStart, collegeKey, cleanText, DAY };
