/* PrepNucleus usage counters (owner 2026-12-13, Bet 1 of vault/plans/prep-competitor-audit-2026-12-12.md): enough to
 * read return rates (D1, D7, D30), plan and goal completion, The Daily's reach and which surfaces get used.
 *
 * One row per student per IST day, counts only, keyed by uidh = sha256(uid). The phone sends its running totals for the
 * day; the server keeps the larger of stored and sent, so a resend or a second phone never double counts and a stale
 * send never lowers a count. Surfaces come from a fixed list; anything else is dropped. No question ids, no text. */

export const IST = 5.5 * 3600e3, DAY = 86400e3;
// The same tables as migration 0013, made on first use so a missing migration never fails a send.
export const METRICS_DDL = [
  "CREATE TABLE IF NOT EXISTS prep_metrics_users (uidh TEXT PRIMARY KEY, first_dn INTEGER NOT NULL, exam TEXT)",
  "CREATE INDEX IF NOT EXISTS prep_metrics_users_first ON prep_metrics_users (first_dn)",
  "CREATE TABLE IF NOT EXISTS prep_metrics_day (uidh TEXT NOT NULL, dn INTEGER NOT NULL, q INTEGER NOT NULL DEFAULT 0, ok INTEGER NOT NULL DEFAULT 0, plan_done INTEGER NOT NULL DEFAULT 0, plan_total INTEGER NOT NULL DEFAULT 0, daily INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, pts INTEGER NOT NULL DEFAULT 0, goal INTEGER NOT NULL DEFAULT 0, s TEXT, PRIMARY KEY (uidh, dn))",
  "CREATE INDEX IF NOT EXISTS prep_metrics_day_dn ON prep_metrics_day (dn)",
];
let _ensured = false;
export async function ensureMetricsTables(db) { if (_ensured) return; for (const q of METRICS_DDL) await db.prepare(q).run(); _ensured = true; }
export const dnOf = (t) => Math.floor((t + IST) / DAY);
export const EXAMS = { "neet-pg": 1, "neet-ss": 1, usmle: 1, fmge: 1 };
// The surface names the app may count (prep-metrics.js maps its data-act values onto these).
export const SURFACES = ["daily", "plan", "solvenext", "qotd", "reels", "custom", "mistakes", "weak", "bookmarks", "pyq",
  "cards", "decks", "focus", "notebook", "n360", "rewise", "coach", "boss", "quick", "spot", "voice", "battle", "season",
  "wrapped", "league", "mock", "tests", "lessons", "ask", "subjects", "search", "stats", "friends", "cohort"];
const SURF = new Set(SURFACES);
const int = (x, lo, hi) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };

/* clean(body, now) -> { dn, exam, q, ok, plan_done, plan_total, daily, streak, pts, goal, s } or null.
 * day: the IST day number, today or the two before (a phone that sends late); everything else is clamped. */
export function clean(b, now) {
  if (!b || b.v !== 1) return null;
  const today = dnOf(now), dn = Number(b.dn);
  if (!Number.isInteger(dn) || dn > today || dn < today - 2) return null;
  const q = int(b.q, 0, 2000), ok = Math.min(q, int(b.ok, 0, 2000));
  const pd = int(b.plan && b.plan[0], 0, 50), pt = int(b.plan && b.plan[1], 0, 50);
  const s = {};
  if (b.s && typeof b.s === "object" && !Array.isArray(b.s)) for (const k of Object.keys(b.s).slice(0, 60)) if (SURF.has(k)) { const n = int(b.s[k], 0, 500); if (n) s[k] = n; }
  return { dn, exam: EXAMS[b.exam] ? b.exam : null, q, ok, plan_done: Math.min(pd, pt), plan_total: pt, daily: b.daily ? 1 : 0,
    streak: int(b.streak, 0, 3650), pts: int(b.pts, 0, 100000), goal: int(b.goal, 0, 1000), s };
}
// The larger count per surface.
export function mergeS(a, b) { const out = { ...(a || {}) }; for (const k of Object.keys(b || {})) out[k] = Math.max(out[k] || 0, b[k]); return out; }

export async function record(db, uidh, row) {
  await db.prepare("INSERT OR IGNORE INTO prep_metrics_users (uidh, first_dn, exam) VALUES (?, ?, ?)").bind(uidh, row.dn, row.exam).run();
  await db.prepare("UPDATE prep_metrics_users SET first_dn = MIN(first_dn, ?), exam = COALESCE(?, exam) WHERE uidh = ?").bind(row.dn, row.exam, uidh).run();
  const old = await db.prepare("SELECT s FROM prep_metrics_day WHERE uidh = ? AND dn = ?").bind(uidh, row.dn).first();
  let prev = null; try { prev = old && old.s ? JSON.parse(old.s) : null; } catch (e) { prev = null; }
  const s = JSON.stringify(mergeS(prev, row.s));
  await db.prepare(
    "INSERT INTO prep_metrics_day (uidh, dn, q, ok, plan_done, plan_total, daily, streak, pts, goal, s) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(uidh, dn) DO UPDATE SET q = MAX(q, excluded.q), ok = MAX(ok, excluded.ok), plan_done = MAX(plan_done, excluded.plan_done), " +
    "plan_total = MAX(plan_total, excluded.plan_total), daily = MAX(daily, excluded.daily), streak = MAX(streak, excluded.streak), " +
    "pts = MAX(pts, excluded.pts), goal = MAX(goal, excluded.goal), s = excluded.s")
    .bind(uidh, row.dn, row.q, row.ok, row.plan_done, row.plan_total, row.daily, row.streak, row.pts, row.goal, s).run();
}

/* summary(db, now, days) -> the owner's numbers over the last `days` IST days (today included):
 *   days: [{ dn, date, active, q, planOn, planDone, daily, goalMet }] oldest first,
 *   retention: { cohort: n students whose first day is old enough, d1, d7, d30 as % of their cohorts },
 *   week: { active (students active in the last 7 days), surfaces: [{ k, opens, users, reach % of active }] most reach first },
 *   streak: { active7: share of last-7-day actives whose latest streak is 7+ } */
export async function summary(db, now, days) {
  const today = dnOf(now), from = today - days + 1;
  const d = (await db.prepare("SELECT dn, COUNT(*) AS active, SUM(q) AS q, SUM(plan_total > 0) AS plan_on, SUM(plan_total > 0 AND plan_done >= plan_total) AS plan_done, " +
    "SUM(daily) AS daily, SUM(goal > 0 AND pts >= goal) AS goal_met FROM prep_metrics_day WHERE dn >= ? GROUP BY dn ORDER BY dn").bind(from).all()).results || [];
  const byDn = new Map(d.map((r) => [r.dn, r]));
  const dayRows = [];
  for (let dn = from; dn <= today; dn++) {
    const r = byDn.get(dn) || {};
    dayRows.push({ dn, date: new Date(dn * DAY).toISOString().slice(0, 10), active: r.active || 0, q: r.q || 0, planOn: r.plan_on || 0, planDone: r.plan_done || 0, daily: r.daily || 0, goalMet: r.goal_met || 0 });
  }
  const ret = {};
  for (const k of [1, 7, 30]) {
    const r = await db.prepare("SELECT COUNT(*) AS n, SUM(EXISTS(SELECT 1 FROM prep_metrics_day m WHERE m.uidh = u.uidh AND m.dn = u.first_dn + ?1)) AS back " +
      "FROM prep_metrics_users u WHERE u.first_dn <= ?2 AND u.first_dn >= ?3").bind(k, today - k, today - k - 59).first();
    ret["d" + k] = r && r.n ? Math.round(100 * (r.back || 0) / r.n) : null;
    ret["n" + k] = r ? r.n || 0 : 0;
  }
  const w = await db.prepare("SELECT COUNT(DISTINCT uidh) AS n FROM prep_metrics_day WHERE dn > ?").bind(today - 7).first();
  const active = (w && w.n) || 0;
  const sr = (await db.prepare("SELECT j.key AS k, SUM(j.value) AS opens, COUNT(DISTINCT m.uidh) AS users FROM prep_metrics_day m, json_each(m.s) j WHERE m.dn > ? GROUP BY j.key").bind(today - 7).all()).results || [];
  const surfaces = sr.map((r) => ({ k: r.k, opens: r.opens, users: r.users, reach: active ? Math.round(100 * r.users / active) : 0 })).sort((a, b) => b.reach - a.reach || b.opens - a.opens);
  const st = await db.prepare("SELECT COUNT(*) AS n, SUM(streak >= 7) AS s7 FROM (SELECT uidh, MAX(dn) AS dn FROM prep_metrics_day WHERE dn > ? GROUP BY uidh) l JOIN prep_metrics_day m USING (uidh, dn)").bind(today - 7).first();
  return { today, days: dayRows, retention: ret, week: { active, surfaces }, streak: { active7: st && st.n ? Math.round(100 * (st.s7 || 0) / st.n) : null } };
}
