/* /api/prep/league - PrepNucleus weekly leagues (functions/_prep-league.js). Bearer Firebase ID token on every call.
 * On unless PREP_LEAGUE_ON === "0" (404 then). Tables are created on first use (LEAGUE_DDL, also migration 0014).
 *   GET              -> { on, left, week, endsAt, tier, tierName, tiers, promote, demote, group:[{rank,name,pts,me}], me:{rank,pts}, last, shown }
 *                       (places the student in this week's group the first time, unless they left)
 *   POST pts {pts}   -> { ok, pts, rank }      this week's points, only ever raised, held to MAX_WEEK
 *   POST show {shown}-> { shown }              show the short name (first name, last initial) instead of "Student 4f2a"
 *   POST join        -> GET's answer           back in after leaving
 *   DELETE           -> { left: true }         deletes every league row of the student (a bare "left" marker stays)
 */
import { verifiedClaimsFor } from "../../../_fbauth.js";
import { uidHash } from "../../../_prep-arena.js";
import { TIERS, PROMOTE, DEMOTE, MIN_FOR_MOVES, weekOf, weekEnd, place, board, cleanPts, nameFor, ensureLeagueTables } from "../../../_prep-league.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function view(db, uidh, now, shown) {
  const { row, last } = await place(db, uidh, now);
  const group = await board(db, row.grp, uidh), me = group.find((x) => x.me) || null;
  return { on: true, left: false, week: row.week, endsAt: weekEnd(row.week), tier: row.tier, tierName: TIERS[row.tier], tiers: TIERS,
    promote: PROMOTE, demote: DEMOTE, minForMoves: MIN_FOR_MOVES, group, me: me ? { rank: me.rank, pts: me.pts } : null, last, shown: !!shown };
}

export async function handle(request, env, path, now = Date.now()) {
  if (String(env && env.PREP_LEAGUE_ON) === "0") return json({ error: "not-found" }, 404);
  const claims = await verifiedClaimsFor(request, env);
  if (!claims || !claims.sub) return json({ error: "sign-in-required" }, 401);
  const db = env && env.PREP_ARENA_DB;
  if (!db) return json({ error: "not-configured" }, 503);
  await ensureLeagueTables(db);
  const uidh = uidHash(claims.sub), m = request.method, p = String(path || "").split("/").filter(Boolean);
  const member = await db.prepare("SELECT * FROM league_members WHERE uidh = ?").bind(uidh).first();
  const body = async () => { try { return await request.json(); } catch (e) { return {}; } };

  if (m === "DELETE" && !p.length) {
    await db.prepare("DELETE FROM league_weeks WHERE uidh = ?").bind(uidh).run();
    await db.prepare("INSERT INTO league_members (uidh, name, shown, left, joined_at) VALUES (?, '', 0, 1, ?) ON CONFLICT(uidh) DO UPDATE SET name = '', shown = 0, left = 1").bind(uidh, now).run();
    return json({ left: true });
  }
  if (m === "POST" && p[0] === "join") {
    await db.prepare("INSERT INTO league_members (uidh, name, shown, left, joined_at) VALUES (?, ?, 0, 0, ?) ON CONFLICT(uidh) DO UPDATE SET left = 0").bind(uidh, nameFor(claims, uidh), now).run();
    return json(await view(db, uidh, now, member && !member.left && member.shown));
  }
  if (member && member.left) return m === "GET" ? json({ on: true, left: true }) : json({ error: "left" }, 409);
  if (!member) await db.prepare("INSERT OR IGNORE INTO league_members (uidh, name, shown, left, joined_at) VALUES (?, ?, 0, 0, ?)").bind(uidh, nameFor(claims, uidh), now).run();
  else if (member.shown) await db.prepare("UPDATE league_members SET name = ? WHERE uidh = ?").bind(nameFor(claims, uidh), uidh).run();

  if (m === "GET" && !p.length) return json(await view(db, uidh, now, member && member.shown));
  if (m === "POST" && p[0] === "pts") {
    const b = await body();
    if (b && b.week && String(b.week) !== weekOf(now)) return json({ error: "old-week" }, 409);
    const { row } = await place(db, uidh, now);
    const pts = cleanPts(b && b.pts);
    if (pts > row.pts) await db.prepare("UPDATE league_weeks SET pts = ?, at = ? WHERE uidh = ? AND week = ? AND pts < ?").bind(pts, now, uidh, row.week, pts).run();
    const g = await board(db, row.grp, uidh), me = g.find((x) => x.me);
    return json({ ok: true, pts: Math.max(pts, row.pts), rank: me ? me.rank : null });
  }
  if (m === "POST" && p[0] === "show") {
    const b = await body(), shown = b && b.shown ? 1 : 0;
    await db.prepare("UPDATE league_members SET shown = ?, name = ? WHERE uidh = ?").bind(shown, nameFor(claims, uidh), uidh).run();
    return json({ shown: !!shown });
  }
  return json({ error: "not-found" }, 404);
}

export async function onRequest({ request, env, params }) {
  const path = [].concat((params && params.path) || []).map(String).join("/");
  try { return await handle(request, env, path); } catch (e) { return json({ error: "server-error" }, 500); }
}
