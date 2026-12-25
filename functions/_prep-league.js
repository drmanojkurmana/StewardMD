/* PrepNucleus weekly leagues (owner 2026-12-13, Bet 3 of vault/plans/prep-competitor-audit-2026-12-12.md).
 *
 * Every signed-in student is placed in a group of up to GROUP_MAX for the IST week (Monday 00:00 to Sunday 23:59) at
 * their tier. Rank in the group by Nucleus points that week (prep-goal.js); at the week's end the top PROMOTE move up a
 * tier and the bottom DEMOTE move down (only in a group of MIN_FOR_MOVES or more, and never on 0 points for moving up).
 * Ten tiers named after training stages. A student shows as "Student 4f2a" until they choose to show their short
 * name (first name and last initial); they can leave at any time, which deletes their league rows.
 *
 * Keys: uidh = sha256(uid) prefix 24, never the uid or email. Points are the phone's own count, held to
 * MAX_WEEK and only ever raised within a week (a resend or an older phone cannot lower them). */
import { shortDisplayName } from "./_prep-cohort.js";

export const IST = 5.5 * 3600e3, DAY = 86400e3;
export const TIERS = ["Intern", "JR1", "JR2", "JR3", "SR", "Fellow", "Consultant", "Professor", "Dean", "Legend"];
export const GROUP_MAX = 30, PROMOTE = 7, DEMOTE = 5, MIN_FOR_MOVES = 10;
export const MAX_DAY = 1000, MAX_WEEK = 7 * MAX_DAY;

/* weekOf(t) -> the IST Monday as "YYYYMMDD". */
export function weekOf(t) {
  const d = new Date(t + IST), back = (d.getUTCDay() + 6) % 7;
  return new Date(t + IST - back * DAY).toISOString().slice(0, 10).replace(/-/g, "");
}
export function weekEnd(week) {
  const t = Date.UTC(+week.slice(0, 4), +week.slice(4, 6) - 1, +week.slice(6, 8)) - IST;
  return t + 7 * DAY;
}
export const prevWeek = (week) => weekOf(weekEnd(week) - 8 * DAY);

/* moveOf(rank, n, pts) -> +1 up, -1 down, 0 stay. rank is 1-based in a group of n. */
export function moveOf(rank, n, pts) {
  if (n < MIN_FOR_MOVES) return 0;
  if (rank <= PROMOTE && pts > 0) return 1;
  if (rank > n - DEMOTE) return -1;
  return 0;
}
export const clampTier = (t) => Math.max(0, Math.min(TIERS.length - 1, t | 0));

/* ranked(rows) -> rows sorted by pts desc, ties to the earlier update, with rank (competition ranking on pts). */
export function ranked(rows) {
  const r = rows.slice().sort((a, b) => b.pts - a.pts || a.at - b.at || (a.uidh < b.uidh ? -1 : 1));
  let prev = null, rank = 0;
  return r.map((x, i) => { if (x.pts !== prev) { rank = i + 1; prev = x.pts; } return { ...x, rank }; });
}

export const LEAGUE_DDL = [
  // left = 1: the student left; kept only so they are not placed again by themselves (no name kept then).
  "CREATE TABLE IF NOT EXISTS league_members (uidh TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', shown INTEGER NOT NULL DEFAULT 0, left INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS league_weeks (uidh TEXT NOT NULL, week TEXT NOT NULL, tier INTEGER NOT NULL, grp TEXT NOT NULL, pts INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (uidh, week))",
  "CREATE INDEX IF NOT EXISTS league_weeks_grp ON league_weeks (grp, pts DESC)",
  "CREATE INDEX IF NOT EXISTS league_weeks_fill ON league_weeks (week, tier, grp)",
];
let _ensured = false;
export async function ensureLeagueTables(db) {
  if (_ensured) return;
  for (const q of LEAGUE_DDL) await db.prepare(q).run();
  _ensured = true;
}
export function _resetEnsure() { _ensured = false; }

/* The tier this week for a member: from their latest earlier week's result (rank in that group), else 0. */
async function tierFor(db, uidh, week) {
  const last = await db.prepare("SELECT week, tier, grp, pts, at FROM league_weeks WHERE uidh = ? AND week < ? ORDER BY week DESC LIMIT 1").bind(uidh, week).first();
  if (!last) return { tier: 0, last: null };
  const { results } = await db.prepare("SELECT uidh, pts, at FROM league_weeks WHERE grp = ?").bind(last.grp).all();
  const r = ranked(results || []), me = r.find((x) => x.uidh === uidh);
  // Moves count only for the week right before; a longer gap keeps the tier.
  const mv = last.week === prevWeek(week) && me ? moveOf(me.rank, r.length, me.pts) : 0;
  return { tier: clampTier(last.tier + mv), last: { week: last.week, tier: last.tier, rank: me ? me.rank : null, of: r.length, pts: last.pts, move: mv } };
}

/* place(db, uidh, now) -> this week's row (created on the first call of the week): a group of the tier with room, or a new one. */
export async function place(db, uidh, now) {
  const week = weekOf(now);
  const row = await db.prepare("SELECT * FROM league_weeks WHERE uidh = ? AND week = ?").bind(uidh, week).first();
  const t = await tierFor(db, uidh, week);
  if (row) return { row, last: t.last };
  const open = await db.prepare("SELECT grp, COUNT(*) AS n FROM league_weeks WHERE week = ? AND tier = ? GROUP BY grp HAVING COUNT(*) < ? ORDER BY grp LIMIT 1").bind(week, t.tier, GROUP_MAX).first();
  let grp = open && open.grp;
  if (!grp) {
    const c = await db.prepare("SELECT COUNT(DISTINCT grp) AS n FROM league_weeks WHERE week = ? AND tier = ?").bind(week, t.tier).first();
    grp = week + "-" + t.tier + "-" + String(((c && c.n) || 0) + 1).padStart(3, "0");
  }
  await db.prepare("INSERT OR IGNORE INTO league_weeks (uidh, week, tier, grp, pts, at) VALUES (?, ?, ?, ?, 0, ?)").bind(uidh, week, t.tier, grp, now).run();
  return { row: await db.prepare("SELECT * FROM league_weeks WHERE uidh = ? AND week = ?").bind(uidh, week).first(), last: t.last };
}

export function cleanPts(p) { const n = Math.round(Number(p)); return Number.isFinite(n) ? Math.max(0, Math.min(MAX_WEEK, n)) : 0; }

export const nameFor = (claims, uidh) => shortDisplayName(claims && claims.name, uidh);
export const anonName = (uidh) => "Student " + String(uidh || "0000").slice(-4);

/* board(db, grp, me) -> [{ rank, name, pts, me? }] for the group, names hidden unless shown. */
export async function board(db, grp, me) {
  const { results } = await db.prepare("SELECT w.uidh, w.pts, w.at, m.name, m.shown FROM league_weeks w LEFT JOIN league_members m ON m.uidh = w.uidh WHERE w.grp = ?").bind(grp).all();
  return ranked(results || []).map((x) => ({ rank: x.rank, name: x.shown ? x.name : anonName(x.uidh), pts: x.pts, ...(x.uidh === me ? { me: true } : {}) }));
}
