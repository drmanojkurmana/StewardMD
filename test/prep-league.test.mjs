/* PrepNucleus weekly leagues (functions/_prep-league.js, /api/prep/league). D1 is node:sqlite; tables come from the
 * route's own first-use DDL. What must hold: IST weeks from Monday; every signed-in student is placed in a group of up
 * to 30 at their tier and shown as "Student xxxx" until they show their name; points only rise within a week and are
 * held to the cap; next week the top 7 move up and the bottom 5 down (groups of 10+, never up on 0 points); leaving
 * deletes the rows and is not undone by a later GET; PREP_LEAGUE_ON=0 is 404.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-league.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const CLAIMS = {}; for (let i = 0; i < 40; i++) CLAIMS["tok-" + i] = { sub: "u-" + i, name: "Dr. Student Number" + i + " Rao" };
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifiedClaimsFor: async (req) => CLAIMS[(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")] || null } });
const L = await import("../functions/_prep-league.js");
const route = await import("../functions/api/prep/league/[[path]].js");

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(sql).get(...args) || null, all: async () => ({ results: db.prepare(sql).all(...args) }) });
  return { db, prepare: (sql) => stmt(sql) };
}
const MON = Date.parse("2026-12-14T03:00:00Z");   // Monday 08:30 IST
function call(env, method, path, tok, body, now) {
  const req = new Request("https://stewardmd.in/api/prep/league/" + path, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return route.handle(req, env, path, now).then(async (r) => ({ status: r.status, body: await r.json() }));
}
const fresh = () => { L._resetEnsure(); return { PREP_ARENA_DB: d1() }; };

test("weeks: IST Monday; end is the next Monday 00:00 IST", () => {
  assert.equal(L.weekOf(MON), "20261214");
  assert.equal(L.weekOf(Date.parse("2026-12-13T18:29:00Z")), "20261207", "Sunday 23:59 IST is last week");
  assert.equal(L.weekOf(Date.parse("2026-12-13T18:30:00Z")), "20261214", "Monday 00:00 IST");
  assert.equal(new Date(L.weekEnd("20261214")).toISOString(), "2026-12-20T18:30:00.000Z");
  assert.equal(L.prevWeek("20261214"), "20261207");
});

test("moves: top 7 up with points, bottom 5 down, small groups stay", () => {
  assert.equal(L.moveOf(1, 30, 50), 1);
  assert.equal(L.moveOf(7, 30, 1), 1);
  assert.equal(L.moveOf(8, 30, 50), 0);
  assert.equal(L.moveOf(26, 30, 5), -1);
  assert.equal(L.moveOf(1, 9, 500), 0, "a group under 10 never moves");
  assert.equal(L.moveOf(3, 12, 0), 0, "no promotion on 0 points");
  assert.equal(L.TIERS.length, 10);
});

test("route: off switch, sign-in, auto placement, anonymous until shown, points only rise", async () => {
  assert.equal((await call({ PREP_LEAGUE_ON: "0", PREP_ARENA_DB: d1() }, "GET", "", "tok-0", null, MON)).status, 404);
  const env = fresh();
  assert.equal((await call(env, "GET", "", null, null, MON)).status, 401);
  const g = await call(env, "GET", "", "tok-0", null, MON);
  assert.equal(g.status, 200);
  assert.deepEqual([g.body.tierName, g.body.week, g.body.group.length, g.body.group[0].name], ["Intern", "20261214", 1, "Student " + g.body.group[0].name.slice(-4)]);
  assert.ok(/^Student [0-9a-f]{4}$/.test(g.body.group[0].name), "anonymous by default");
  await call(env, "POST", "pts", "tok-0", { pts: 120 }, MON + 1000);
  assert.equal((await call(env, "POST", "pts", "tok-0", { pts: 80 }, MON + 2000)).body.pts, 120, "a lower count never lowers it");
  assert.equal((await call(env, "POST", "pts", "tok-0", { pts: 999999 }, MON + 3000)).body.pts, L.MAX_WEEK, "held to the cap");
  assert.equal((await call(env, "POST", "pts", "tok-0", { pts: 5, week: "20261207" }, MON)).status, 409, "an old week is refused");
  await call(env, "POST", "show", "tok-0", { shown: true }, MON);
  const g2 = await call(env, "GET", "", "tok-0", null, MON);
  assert.equal(g2.body.group[0].name, "Student R", "first name and last initial (the claim's first word after Dr.)");
  assert.ok(!JSON.stringify(env.PREP_ARENA_DB.db.prepare("SELECT * FROM league_members").all()).includes("u-0"), "no raw uid");
});

test("groups fill to 30; next week the top 7 go up, the bottom 5 down, the rest stay", async () => {
  const env = fresh();
  for (let i = 0; i < 31; i++) await call(env, "GET", "", "tok-" + i, null, MON + i);
  const grps = env.PREP_ARENA_DB.db.prepare("SELECT grp, COUNT(*) AS n FROM league_weeks GROUP BY grp ORDER BY grp").all();
  assert.deepEqual(grps.map((r) => r.n), [30, 1]);
  for (let i = 0; i < 30; i++) await call(env, "POST", "pts", "tok-" + i, { pts: 300 - i * 10 }, MON + 3600e3 + i);
  const next = MON + 7 * 86400e3;
  const tierOf = async (i) => (await call(env, "GET", "", "tok-" + i, null, next)).body;
  const top = await tierOf(0), mid = await tierOf(10), low = await tierOf(29), alone = await tierOf(30);
  assert.deepEqual([top.tierName, top.last.rank, top.last.move], ["JR1", 1, 1]);
  assert.deepEqual([mid.tierName, mid.last.move], ["Intern", 0]);
  assert.deepEqual([low.tierName, low.last.move], ["Intern", -1], "Intern is the floor");
  assert.deepEqual([alone.tierName, alone.last.of], ["Intern", 1], "a group of one never moves");
  assert.equal((await tierOf(6)).tierName, "JR1", "7th goes up");
  assert.equal((await tierOf(7)).tierName, "Intern", "8th stays");
});

test("leave deletes the rows, a GET does not place them again, join brings them back", async () => {
  const env = fresh();
  await call(env, "GET", "", "tok-1", null, MON);
  await call(env, "POST", "pts", "tok-1", { pts: 40 }, MON);
  assert.deepEqual((await call(env, "DELETE", "", "tok-1", null, MON)).body, { left: true });
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS c FROM league_weeks").get().c, 0);
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT name FROM league_members").get().name, "", "no name kept after leaving");
  assert.deepEqual((await call(env, "GET", "", "tok-1", null, MON)).body, { on: true, left: true });
  assert.equal((await call(env, "POST", "pts", "tok-1", { pts: 5 }, MON)).status, 409);
  const j = await call(env, "POST", "join", "tok-1", {}, MON);
  assert.deepEqual([j.body.left, j.body.group.length], [false, 1]);
});
