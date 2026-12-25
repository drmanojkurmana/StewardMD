/* PrepNucleus usage counters (functions/_prep-metrics.js, /api/prep/metrics). D1 is node:sqlite with migration 0013.
 * What must hold: off (404) unless PREP_METRICS_ON=1; sign-in needed to send; only counts and listed surfaces are
 * stored, keyed by a hash; resends keep the larger count; the owner summary gives active days, D1/D7/D30 return,
 * plan and goal completion, Daily reach and surface reach; non-owners get 403.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-metrics.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

const CLAIMS = { "tok-a": { sub: "u-a" }, "tok-b": { sub: "u-b" }, "tok-c": { sub: "u-c" } };
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifiedClaimsFor: async (req) => CLAIMS[(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")] || null } });
mock.module("../functions/_adminauth.js", { namedExports: { ownerOK: async (req) => req.headers.get("X-Owner") === "1" } });
const M = await import("../functions/_prep-metrics.js");
const route = await import("../functions/api/prep/metrics/[[path]].js");
const { uidHash } = await import("../functions/_prep-arena.js");

function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("../prep-arena-worker/migrations/0013_prep_metrics.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => { db.prepare(sql).run(...args); return { success: true }; },
    first: async () => db.prepare(sql).get(...args) || null, all: async () => ({ results: db.prepare(sql).all(...args) }) });
  return { db, prepare: (sql) => stmt(sql) };
}
const NOW = Date.parse("2026-12-20T10:00:00Z"), T = M.dnOf(NOW);
const env = (on = "1") => ({ PREP_METRICS_ON: on, PREP_ARENA_DB: d1() });
function call(e, method, path, tok, body, now = NOW, owner = false) {
  const h = { "Content-Type": "application/json" }; if (tok) h.Authorization = "Bearer " + tok; if (owner) h["X-Owner"] = "1";
  const req = new Request("https://stewardmd.in/api/prep/metrics/" + path, { method, headers: h, ...(body ? { body: JSON.stringify(body) } : {}) });
  return route.handle(req, e, path.split("?")[0], now).then(async (r) => ({ status: r.status, body: await r.json() }));
}

test("off by default (404); sign-in needed; bad days and junk refused", async () => {
  assert.equal((await call(env("0"), "POST", "", "tok-a", { v: 1, dn: T })).status, 404);
  assert.equal((await call({ PREP_ARENA_DB: d1() }, "POST", "", "tok-a", { v: 1, dn: T })).status, 404);
  const e = env();
  assert.equal((await call(e, "POST", "", null, { v: 1, dn: T })).status, 401);
  assert.equal((await call(e, "POST", "", "tok-a", { v: 1, dn: T + 1 })).status, 400, "tomorrow");
  assert.equal((await call(e, "POST", "", "tok-a", { v: 1, dn: T - 3 })).status, 400, "too old");
  assert.equal((await call(e, "POST", "", "tok-a", { v: 2, dn: T })).status, 400);
  assert.equal((await call(e, "POST", "", "tok-a", { v: 1, dn: T })).status, 200);
});

test("clean: counts clamped, ok <= q, plan done <= total, only listed surfaces kept", () => {
  const r = M.clean({ v: 1, dn: T, exam: "neet-pg", q: 99999, ok: 5000, plan: [9, 4], daily: "yes", s: { daily: 2, "javascript:x": 4, boss: 0, reels: 3.4, mistakes: -2 } }, NOW);
  assert.deepEqual(r, { dn: T, exam: "neet-pg", q: 2000, ok: 2000, plan_done: 4, plan_total: 4, daily: 1, streak: 0, pts: 0, goal: 0, s: { daily: 2, reels: 3 } });
  assert.equal(M.clean({ v: 1, dn: T, exam: "nope" }, NOW).exam, null);
});

test("store: hashed key only, resends keep the larger count, surfaces merge by max", async () => {
  const e = env();
  await call(e, "POST", "", "tok-a", { v: 1, dn: T, exam: "neet-pg", q: 30, ok: 20, plan: [2, 4], s: { daily: 1, reels: 2 } });
  await call(e, "POST", "", "tok-a", { v: 1, dn: T, exam: "neet-pg", q: 10, ok: 5, plan: [1, 4], s: { reels: 1, boss: 1 } });
  const rows = e.PREP_ARENA_DB.db.prepare("SELECT * FROM prep_metrics_day").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].uidh, uidHash("u-a"));
  assert.deepEqual([rows[0].q, rows[0].ok, rows[0].plan_done], [30, 20, 2], "a stale send does not lower a count");
  assert.deepEqual(JSON.parse(rows[0].s), { daily: 1, reels: 2, boss: 1 });
  assert.ok(!JSON.stringify(e.PREP_ARENA_DB.db.prepare("SELECT * FROM prep_metrics_users").all()).includes("u-a"), "no raw uid");
});

test("summary: owner only; return rates, plan, goal, Daily and surface reach", async () => {
  const e = env();
  const send = (tok, dn, body = {}) => call(e, "POST", "", tok, { v: 1, dn, exam: "neet-pg", ...body }, (dn - T) * 86400e3 + NOW);
  // a: first day T-8, back T-7 (D1) and T-1 (D7); b: first day T-8, never back; c: first day T, active today
  await send("tok-a", T - 8, { q: 10 }); await send("tok-a", T - 7, { q: 5 }); await send("tok-a", T - 1, { q: 40, plan: [3, 3], daily: 1, streak: 8, pts: 60, goal: 50, s: { daily: 1, reels: 4 } });
  await send("tok-b", T - 8, { q: 3 });
  await send("tok-c", T, { q: 7, plan: [1, 3], pts: 10, goal: 50, s: { reels: 1 } });
  assert.equal((await call(e, "GET", "summary?days=14", "tok-a")).status, 403);
  const s = (await call(e, "GET", "summary?days=14", null, null, NOW, true)).body;
  assert.equal(s.days.length, 14);
  const day = (dn) => s.days.find((d) => d.dn === dn);
  assert.deepEqual([day(T - 8).active, day(T - 1).active, day(T).active], [2, 1, 1]);
  assert.deepEqual([day(T - 1).planOn, day(T - 1).planDone, day(T - 1).daily, day(T - 1).goalMet], [1, 1, 1, 1]);
  assert.deepEqual([day(T).planOn, day(T).planDone, day(T).goalMet], [1, 0, 0]);
  assert.deepEqual([s.retention.n1, s.retention.d1], [2, 50], "of a and b (first day T-8), a came back the next day");
  assert.deepEqual([s.retention.n7, s.retention.d7], [2, 50]);
  assert.deepEqual([s.retention.n30, s.retention.d30], [0, null], "nobody is 30 days old yet");
  assert.equal(s.week.active, 2, "a and c in the last 7 days");
  assert.deepEqual(s.week.surfaces.map((x) => [x.k, x.users, x.reach]), [["reels", 2, 100], ["daily", 1, 50]]);
  assert.equal(s.streak.active7, 50, "a's latest streak is 8, c's is 0");
});

test("client: surfaces map from data-act, one open per visit, body carries counts only", async () => {
  const { createRequire } = await import("node:module");
  const C = createRequire(import.meta.url)("../prep-metrics.js");
  assert.equal(C.surfaceOf("a-daily"), "daily");
  assert.equal(C.surfaceOf("t2-start"), "tests");
  assert.equal(C.surfaceOf("mg-answer"), "reels");
  assert.equal(C.surfaceOf("answer"), null, "answering is not a surface");
  assert.equal(C.surfaceOf("constructor"), null, "no prototype names");
  for (const k of Object.values({ a: C.surfaceOf("v-boss"), b: C.surfaceOf("y-home"), c: C.surfaceOf("ky-x"), d: C.surfaceOf("lg-open") })) assert.ok(M.SURFACES.includes(k), k + " is a server surface");
  let r = C.dayRec(null, 100);
  r = C.noteSurface(r, "reels", 0); r = C.noteSurface(r, "reels", 30e3); r = C.noteSurface(r, "reels", 100e3); r = C.noteSurface(r, "boss", 101e3);
  assert.deepEqual(r.s, { reels: 2, boss: 1 });
  assert.equal(C.dayRec(r, 101).q, 0, "a new day starts fresh");
  assert.deepEqual(Object.keys(C.body(r, { exam: "neet-pg" })).sort(), ["daily", "dn", "exam", "goal", "ok", "plan", "pts", "q", "s", "streak", "v"]);
  assert.ok(M.clean(C.body(C.dayRec(null, T), {}), NOW), "the client body passes the server's check");
});
