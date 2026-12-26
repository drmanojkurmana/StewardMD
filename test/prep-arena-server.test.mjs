/* PrepNucleus Arena server: pure helpers (functions/_prep-arena.js) and the Pages route (functions/api/prep/arena).
 * D1 is node:sqlite behind a D1-shaped shim with the real schema (prep-arena-worker/schema.sql); R2 is in memory;
 * Firebase claims are mocked. What must hold: marking matches prep.js MOCKS exactly; events are deterministic from the
 * IST schedule and draw the same screened items for everyone; keys never leave the server before a submit; one entry
 * per event; early and late submits are refused; leaving deletes the player's data; names never come from the email.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/prep-arena-server.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const require = createRequire(import.meta.url);
const P = require("../prep.js");
const A = await import("../functions/_prep-arena.js");

const CLAIMS = {
  "tok-a": { sub: "u-a", name: "Asha Rao", email: "asha@example.com" },
  "tok-b": { sub: "u-b", name: "Bilal K", email: "b@example.com" },
  "tok-c": { sub: "u-c", name: "c@example.com", email: "c@example.com" },
};
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifiedClaimsFor: async (req) => CLAIMS[(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")] || null } });
const route = await import("../functions/api/prep/arena/[[path]].js");

// schema.sql holds base tables; added columns live only in their migration (0012: arena_entries.ans for the Daily).
const SCHEMA = fs.readFileSync(new URL("../prep-arena-worker/schema.sql", import.meta.url), "utf8") + "\n" +
  fs.readFileSync(new URL("../prep-arena-worker/migrations/0012_daily_ans.sql", import.meta.url), "utf8");
function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args),
  });
  return { db, prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { list.forEach((s) => s._exec()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } return []; } };
}
// A small screened bank: anatomy (2 modules, one flagged item), physiology (1 module), pathology (1 module, USMLE vignettes).
function item(id, a, extra) { return { id, q: "Q " + id, o: ["A", "B", "C", "D"], a, exp: "why " + id, t: "m", d: 1, ...extra }; }
function bankR2() {
  const files = {
    "anatomy/index.json": { id: "anatomy", topics: [{ id: "ana-1", count: 12, usmle: 0, file: "mcq/ana-1.json" }, { id: "ana-2", count: 12, usmle: 0, file: "mcq/ana-2.json" }, { id: "ana-0", count: 0, file: "mcq/ana-0.json" }] },
    "anatomy/mcq/ana-1.json": { items: Array.from({ length: 12 }, (_, i) => item("ana1-" + i, i % 4, i === 0 ? { flags: ["disputed"] } : {})) },
    "anatomy/mcq/ana-2.json": { items: Array.from({ length: 12 }, (_, i) => item("ana2-" + i, (i + 1) % 4)) },
    "physiology/index.json": { id: "physiology", topics: [{ id: "phy-1", count: 15, usmle: 0, file: "mcq/phy-1.json" }] },
    "physiology/mcq/phy-1.json": { items: Array.from({ length: 15 }, (_, i) => item("phy1-" + i, (i + 2) % 4)) },
    "pathology/index.json": { id: "pathology", topics: [{ id: "pat-1", count: 10, usmle: 6, file: "mcq/pat-1.json" }] },
    "pathology/mcq/pat-1.json": { items: Array.from({ length: 10 }, (_, i) => item("pat1-" + i, 3, i < 6 ? { ex: ["usmle"] } : {})) },
    "ss-cardiology/index.json": { id: "ss-cardiology", topics: [{ id: "ssc-1", count: 12, file: "mcq/ssc-1.json" }] },
    "ss-cardiology/mcq/ssc-1.json": { items: Array.from({ length: 12 }, (_, i) => item("ssc1-" + i, i % 4)) },
    "ss-neurology/index.json": { id: "ss-neurology", topics: [{ id: "ssn-1", count: 12, file: "mcq/ssn-1.json" }] },
    "ss-neurology/mcq/ssn-1.json": { items: Array.from({ length: 12 }, (_, i) => item("ssn1-" + i, (i + 1) % 4)) },
  };
  return { get: async (k) => { const key = k.replace(/^prep-bank\/(v1|v5|v16)\//, ""); const f = files[key]; return f ? { text: async () => JSON.stringify(f) } : null; } };
}
const bank = () => A.bankFrom(bankR2());

/* ---------- pure helpers ---------- */

test("marking matches prep.js scoreMock for every MOCKS pattern", () => {
  const pats = [].concat(...Object.values(P.MOCKS));
  for (const pat of pats) {
    const scheme = A.schemeFor(pat.id === "usmle-block" ? "usmle" : pat.id);
    assert.deepEqual(scheme, { plus: pat.plus, minus: pat.minus }, pat.id);
    const items = Array.from({ length: 9 }, (_, i) => ({ id: "x" + i, a: i % 4, _s: "s" }));
    const arr = [0, 1, 2, -1, 3, 1, -1, 3, 2];   // index answers for scoreMock
    const ans = {}; arr.forEach((k, i) => { if (k >= 0) ans["x" + i] = k; });
    const want = P.scoreMock(items, arr, pat), got = A.markEntry(items, ans, scheme);
    assert.deepEqual([got.right, got.wrong, got.blank, got.score], [want.right, want.wrong, want.blank, want.marks], pat.id);
  }
  // INI-CET: 2 right, 1 wrong -> 2 - 1/3 = 1.67; junk values and unknown ids are blank
  const it3 = [{ id: "a", a: 0 }, { id: "b", a: 1 }, { id: "c", a: 2 }, { id: "d", a: 3 }];
  assert.deepEqual(A.markEntry(it3, { a: 0, b: 1, c: 0, d: "3", zz: 1 }, A.SCHEMES["ini-cet"]), { right: 2, wrong: 1, blank: 1, score: 1.67 });
  assert.equal(A.markEntry(it3, { a: 0, b: 0, c: 0, d: 0 }, A.SCHEMES["neet-pg"]).score, 1);
  assert.equal(A.markEntry(it3, { a: 7, b: -1, c: 1.5 }, A.SCHEMES["neet-ss"]).blank, 4);
  assert.equal(A.markEntry(it3, { a: 0, b: 0, c: 0, d: 0 }, A.schemeFor("fmge")).score, 1);
});

test("Elo K=24: even match moves 12, a draw between equals moves nothing, an upset moves more", () => {
  assert.deepEqual(A.elo(1200, 1200, 1), [1212, 1188]);
  assert.deepEqual(A.elo(1200, 1200, 0.5), [1200, 1200]);
  assert.deepEqual(A.elo(1200, 1200, 0), [1188, 1212]);
  const [up] = A.elo(1000, 1400, 1), [fav] = A.elo(1400, 1000, 1);
  assert.equal(up - 1000, 22); assert.equal(fav - 1400, 2);
  const [x, y] = A.elo(1337, 1111, 0); assert.equal(x + y, 1337 + 1111, "zero-sum");
});

test("identity: uid hash is sha256 prefix 24; name from the token, never an email", () => {
  assert.equal(A.uidHash("u-a"), createHash("sha256").update("u-a").digest("hex").slice(0, 24));
  assert.equal(A.displayName({ name: "  Dr <b>Asha</b>\u0007 Rao  " }, "abc"), "Dr bAsha/b Rao");
  assert.equal(A.displayName({ name: "x".repeat(60) }, "abc").length, 40);
  assert.equal(A.displayName({ name: "c@example.com", email: "c@example.com" }, "0123456789abcdef"), "Doctor cdef");
  assert.equal(A.displayName({}, "0123456789abcdef"), "Doctor cdef");
});

test("schedule: daily 20:00-20:20 IST, weekly Sunday 11:00-14:00 IST, NEET-SS weekly 150 Q / 150 min (3 sections), FMGE 300 Q / 300 min (6 sections)", () => {
  const d = A.eventFromId("daily-neet-pg-20261006");
  assert.equal(new Date(d.starts_at).toISOString(), "2026-10-06T14:30:00.000Z");
  assert.equal(d.ends_at - d.starts_at, 20 * 60e3);
  assert.deepEqual([d.n, d.secs, d.seed], [20, 1200, "v1:daily-neet-pg-20261006"]);
  const w = A.eventFromId("weekly-neet-pg-20261011");   // a Sunday
  assert.equal(new Date(w.starts_at).toISOString(), "2026-10-11T05:30:00.000Z");
  assert.deepEqual([w.n, w.secs, w.ends_at - w.starts_at], [100, 7200, 3 * 3600e3]);
  const ss = A.eventFromId("weekly-neet-ss-20261011");
  assert.deepEqual([ss.n, ss.secs], [150, 9000]);
  assert.equal(ss.sections.length, 3);
  assert.deepEqual(ss.sections.map((s) => [s.id, s.n, s.sec]), [["A", 50, 3000], ["B", 50, 3000], ["C", 50, 3000]]);
  const fm = A.eventFromId("weekly-fmge-20261011");
  assert.deepEqual([fm.n, fm.secs], [300, 18000]);
  assert.equal(fm.sections.length, 6);
  const dfm = A.eventFromId("daily-fmge-20261006");
  assert.deepEqual([dfm.n, dfm.secs], [20, 1200]);
  for (const bad of ["weekly-neet-pg-20261012", "daily-neet-pg-20261332", "daily-ini-cet-20261006", "daily-neet-pg-2026106", "x"]) assert.equal(A.eventFromId(bad), null, bad);
  assert.deepEqual(A.eventFromId("daily-usmle-20261006"), A.eventFromId("daily-usmle-20261006"), "deterministic");

  const before = Date.parse("2026-10-06T14:00:00Z");   // 19:30 IST Tuesday
  const s1 = A.scheduleFor("neet-pg", before).map((e) => e.role + ":" + e.id);
  assert.deepEqual(s1, ["current:daily-neet-pg-20261005", "next:daily-neet-pg-20261006", "current:weekly-neet-pg-20261004", "next:weekly-neet-pg-20261011"]);
  const during = Date.parse("2026-10-06T14:35:00Z");
  assert.equal(A.scheduleFor("neet-pg", during)[0].id, "daily-neet-pg-20261006");
  const sunMorning = Date.parse("2026-10-11T05:00:00Z");   // 10:30 IST Sunday, before the weekly
  assert.equal(A.scheduleFor("neet-pg", sunMorning)[2].id, "weekly-neet-pg-20261004");
  assert.equal(A.scheduleFor("neet-pg", sunMorning + 3600e3)[2].id, "weekly-neet-pg-20261011");
});

test("draw: deterministic per seed, screened (no flagged items), spread across subjects, no duplicates", async () => {
  const a = await A.drawItems(bank(), "neet-pg", 20, "v1:daily-neet-pg-20261006");
  const b = await A.drawItems(bank(), "neet-pg", 20, "v1:daily-neet-pg-20261006");
  const c = await A.drawItems(bank(), "neet-pg", 20, "v1:daily-neet-pg-20261007");
  assert.equal(a.length, 20);
  assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id));
  assert.notDeepEqual(a.map((x) => x.id), c.map((x) => x.id));
  assert.equal(new Set(a.map((x) => x.id)).size, 20);
  assert.ok(!a.some((x) => x.id === "ana1-0"), "flagged item drawn");
  assert.deepEqual([...new Set(a.map((x) => x.s))].sort(), ["anatomy", "pathology", "physiology"]);
  // short draws still reach every subject over a few seeds
  const seen = new Set();
  for (let i = 0; i < 6; i++) (await A.drawItems(bank(), "neet-pg", 1, "s" + i)).forEach((x) => seen.add(x.s));
  assert.ok(seen.size >= 2);
  // USMLE: only the USMLE subjects, vignettes when a module has 5+
  const u = await A.drawItems(bank(), "usmle", 30, "u");
  assert.ok(u.filter((x) => x.s === "pathology").every((x) => +x.id.split("-")[1] < 6));
  // empty when subjects not in bank, not a crash
  const emptyBank = A.bankFrom({ get: async () => null });
  assert.deepEqual(await A.drawItems(emptyBank, "neet-ss", 20, "x"), []);
});

test("draw NEET-SS: draws from super-specialty subjects, balanced and deterministic", async () => {
  const ssFiles = {
    "ss-cardiology/index.json": { id: "ss-cardiology", topics: [{ id: "ssc-1", count: 10, file: "mcq/ssc-1.json" }] },
    "ss-cardiology/mcq/ssc-1.json": { items: Array.from({ length: 10 }, (_, i) => item("ssc-" + i, i % 4)) },
    "ss-neurology/index.json": { id: "ss-neurology", topics: [{ id: "ssn-1", count: 10, file: "mcq/ssn-1.json" }] },
    "ss-neurology/mcq/ssn-1.json": { items: Array.from({ length: 10 }, (_, i) => item("ssn-" + i, (i + 1) % 4)) },
  };
  const ssR2 = { get: async (k) => {
    const key = k.replace(/^prep-bank\/(v1|v5|v16)\//, "");
    const f = ssFiles[key];
    return f ? { text: async () => JSON.stringify(f) } : null;
  } };
  const ssBank = A.bankFrom(ssR2);
  const drawn = await A.drawItems(ssBank, "neet-ss", 10, "v1:daily-neet-ss-20261006");
  assert.equal(drawn.length, 10);
  assert.ok(drawn.some((x) => x.s === "ss-cardiology"));
  assert.ok(drawn.some((x) => x.s === "ss-neurology"));
  assert.equal(new Set(drawn.map((x) => x.id)).size, 10);
});

test("soonFor: data-driven from exam profile bank status", () => {
  const arenaClient = require("../prep-arena.js");
  const assess = require("../prep-assess.js");
  // banked exams are open (null)
  assert.equal(arenaClient.soonFor("neet-pg", assess), null);
  assert.equal(arenaClient.soonFor("neet-ss", assess), null);
  assert.equal(arenaClient.soonFor("fmge", assess), null);
  assert.equal(arenaClient.soonFor("ini-cet", assess), null);
  assert.equal(arenaClient.soonFor("usmle", assess), null);
  // banked exams are open (null)
  assert.equal(arenaClient.soonFor("plab-1", assess), null);
  assert.equal(arenaClient.soonFor("mrcs-part-a", assess), null);
  assert.equal(arenaClient.soonFor("amc-mcq", assess), null);
  assert.equal(arenaClient.soonFor("mccqe-1", assess), null);
  assert.equal(arenaClient.soonFor("mrcp-part1", assess), null);
  assert.equal(arenaClient.soonFor("mrcp-part2-written", assess), null);
  assert.equal(arenaClient.soonFor("usmle-step2-ck", assess), null);
});

/* ---------- the route ---------- */

const T0 = Date.parse("2026-10-06T14:30:00Z");   // daily-neet-pg-20261006 opens
const EV = "daily-neet-pg-20261006";
function call(env, method, path, tok, body, now = T0) {
  const req = new Request("https://stewardmd.in/api/prep/arena/" + path, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return route.handle(req, env, path.split("?")[0], now).then(async (r) => ({ status: r.status, body: await r.json() }));
}
const envOf = () => ({ PREP_ARENA_DB: d1(), PREP_BANK_R2: bankR2() });

test("route: no token is 401 everywhere; no DB is 503", async () => {
  const env = envOf();
  for (const [m, p] of [["GET", "consent"], ["POST", "consent"], ["GET", "events?exam=neet-pg"], ["POST", `events/${EV}/start`], ["GET", "board?exam=neet-pg"], ["GET", "me/stats"]]) {
    assert.equal((await call(env, m, p, null)).status, 401, m + " " + p);
    assert.equal((await call(env, m, p, "tok-bogus")).status, 401);
  }
  assert.equal((await call({}, "GET", "consent", "tok-a")).status, 503);
});

test("consent: join stores a hash and the token name; email never stored; leave deletes everything", async () => {
  const env = envOf();
  assert.deepEqual((await call(env, "GET", "consent", "tok-a")).body, { joined: false, name: "Asha Rao" });
  assert.equal((await call(env, "POST", `events/${EV}/start`, "tok-a")).status, 403, "start needs consent (an old sprint id)");
  assert.deepEqual((await call(env, "POST", "consent", "tok-a")).body, { joined: true, name: "Asha Rao" });
  assert.deepEqual((await call(env, "POST", "consent", "tok-c")).body.name.startsWith("Doctor "), true, "an email-shaped name is not shown");
  const rows = env.PREP_ARENA_DB.db.prepare("SELECT * FROM arena_players").all();
  assert.deepEqual(rows.map((r) => r.uidh).sort(), [A.uidHash("u-a"), A.uidHash("u-c")].sort());
  assert.ok(!JSON.stringify(rows).includes("example.com"));
  assert.ok(!JSON.stringify(rows).includes("u-a"), "raw uid not stored");

  await call(env, "POST", `events/${EV}/start`, "tok-a");
  await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans: {} }, T0 + 1000);
  env.PREP_ARENA_DB.db.prepare("INSERT INTO arena_battles (id, exam, a, b, a_score, b_score, winner, ended_at) VALUES ('m1','neet-pg',?,?,50,20,?,1)").run(A.uidHash("u-a"), A.uidHash("u-c"), A.uidHash("u-a"));
  assert.deepEqual((await call(env, "DELETE", "consent", "tok-a")).body, { left: true });
  const db = env.PREP_ARENA_DB.db;
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM arena_players WHERE uidh = ?").get(A.uidHash("u-a")).c, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS c FROM arena_entries").get().c, 0);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM arena_battles").all()).includes(A.uidHash("u-a")), "battles keep no trace of the leaver");
  assert.equal((await call(env, "GET", "me/stats", "tok-c")).body.battles[0].result, "loss", "the other side keeps their record");
  assert.deepEqual((await call(env, "GET", "consent", "tok-a")).body.joined, false);
});

test("events: current + next for both kinds, created lazily and only once", async () => {
  const env = envOf();
  await call(env, "POST", "consent", "tok-a");
  const r = await call(env, "GET", "events?exam=neet-pg", "tok-a", null, T0 + 60e3);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.events.map((e) => [e.role, e.kind, e.status]), [["current", "daily", "open"], ["next", "daily", "upcoming"], ["current", "weekly", "closed"], ["next", "weekly", "upcoming"]]);
  await call(env, "GET", "events?exam=neet-pg", "tok-a", null, T0 + 60e3);
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS c FROM arena_events").get().c, 4);
  assert.equal((await call(env, "GET", "events?exam=foo", "tok-a")).status, 400);
  assert.equal((await call(env, "POST", "events/daily-neet-pg-20300101/start", "tok-a")).status, 404, "far future ids are not created");
});

test("start sends items without keys or explanations; submit marks on the server, once", async () => {
  const env = envOf();
  await call(env, "POST", "consent", "tok-a"); await call(env, "POST", "consent", "tok-b");
  assert.equal((await call(env, "POST", `events/${EV}/start`, "tok-a", null, T0 - 1000)).status, 425, "before the window");
  assert.equal((await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans: {} }, T0 + 5000)).status, 409, "submit before start");
  const s = await call(env, "POST", `events/${EV}/start`, "tok-a", null, T0 + 2000);
  assert.equal(s.status, 200);
  assert.equal(s.body.items.length, 20);
  assert.deepEqual(Object.keys(s.body.items[0]).sort(), ["id", "o", "q"]);
  assert.ok(!/"a":|"exp":|why /.test(JSON.stringify(s.body)), "no key or explanation in start");
  assert.equal(s.body.endsAt, T0 + 1200e3);
  const again = await call(env, "POST", `events/${EV}/start`, "tok-a", null, T0 + 9000);
  assert.deepEqual(again.body.items, s.body.items, "a restart resumes the same paper");
  assert.equal(again.body.startedAt, T0 + 2000, "and keeps the first start time");

  const drawn = await A.drawItems(bank(), "neet-pg", 20, "v1:" + EV);
  const ans = {}; drawn.forEach((it, i) => { if (i < 10) ans[it.id] = it.a; else if (i < 14) ans[it.id] = (it.a + 1) % 4; });
  const sub = await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans, ms: 1 }, T0 + 302000);
  assert.equal(sub.status, 200);
  assert.deepEqual([sub.body.right, sub.body.wrong, sub.body.blank, sub.body.score], [10, 4, 6, 36]);
  assert.equal(sub.body.ms, 300000, "server time, not the client's ms");
  assert.deepEqual([sub.body.rank, sub.body.of], [1, 1]);
  assert.equal(Object.keys(sub.body.key).length, 20);
  drawn.forEach((it) => assert.equal(sub.body.key[it.id], it.a));
  assert.equal((await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans }, T0 + 303000)).status, 409, "second submit");
  assert.equal((await call(env, "POST", `events/${EV}/start`, "tok-a", null, T0 + 304000)).status, 409, "no restart after submit");

  // b: faster with the same score ranks above a
  await call(env, "POST", `events/${EV}/start`, "tok-b", null, T0 + 3000);
  const sb = await call(env, "POST", `events/${EV}/submit`, "tok-b", { ans }, T0 + 103000);
  assert.deepEqual([sb.body.score, sb.body.rank, sb.body.of], [36, 1, 2]);
  const board = await call(env, "GET", `events/${EV}/board?around=me`, "tok-a", null, T0 + 400000);
  assert.deepEqual(board.body.rows.map((r) => [r.rank, r.name, r.score]), [[1, "Bilal K", 36], [2, "Asha Rao", 36]]);
  assert.deepEqual(board.body.me, { rank: 2, name: "Asha Rao", score: 36, ms: 300000 });
  assert.ok(!JSON.stringify(board.body).includes(A.uidHash("u-a")), "no uid hashes on the board");

  const st = await call(env, "GET", "me/stats", "tok-a");
  assert.deepEqual(st.body.events.map((e) => [e.id, e.score, e.right]), [[EV, 36, 10]]);
});

test("timing: late submits are refused after the entry's time + 60 s grace; junk bodies are 400", async () => {
  const env = envOf();
  await call(env, "POST", "consent", "tok-a"); await call(env, "POST", "consent", "tok-b");
  await call(env, "POST", `events/${EV}/start`, "tok-a", null, T0);
  assert.equal((await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans: [1, 2] }, T0 + 1000)).status, 400);
  assert.equal((await call(env, "POST", `events/${EV}/submit`, "tok-a", { nope: 1 }, T0 + 1000)).status, 400);
  assert.equal((await call(env, "POST", `events/${EV}/submit`, "tok-a", { ans: {} }, T0 + 1200e3 + 60001)).status, 410);
  // b starts 10 minutes in: the window end (not start + 20 min) caps the entry
  await call(env, "POST", `events/${EV}/start`, "tok-b", null, T0 + 600e3);
  const ok = await call(env, "POST", `events/${EV}/submit`, "tok-b", { ans: {} }, T0 + 1200e3 + 59000);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ms, 600e3, "ms stops at the window end; the grace minute does not count");
  assert.equal((await call(env, "POST", `events/${EV}/start`, "tok-c", null, T0 + 1200e3)).status, 403, "no consent (an old 20:00 sprint still needs it)");
  await call(env, "POST", "consent", "tok-c");
  assert.equal((await call(env, "POST", `events/${EV}/start`, "tok-c", null, T0 + 1200e3)).status, 410, "window over: no new start");
});

test("rating board and stats read the battles the Worker writes", async () => {
  const env = envOf(), db = env.PREP_ARENA_DB.db;
  for (const t of ["tok-a", "tok-b", "tok-c"]) await call(env, "POST", "consent", t);
  const [a, b, c] = ["u-a", "u-b", "u-c"].map(A.uidHash);
  db.prepare("UPDATE arena_players SET rating = 1212, battles = 1, wins = 1 WHERE uidh = ?").run(a);
  db.prepare("UPDATE arena_players SET rating = 1188, battles = 2, wins = 1 WHERE uidh = ?").run(b);
  db.prepare("UPDATE arena_players SET rating = 1200, battles = 1, wins = 0 WHERE uidh = ?").run(c);
  const ins = db.prepare("INSERT INTO arena_battles (id, exam, a, b, a_score, b_score, winner, ended_at, a_after, b_after) VALUES (?,?,?,?,?,?,?,?,?,?)");
  ins.run("m1", "neet-pg", a, b, 80, 40, a, T0 - 3 * 86400e3, 1212, 1188);
  ins.run("m2", "neet-pg", b, c, 50, 30, b, T0 - 10 * 86400e3, 1200, 1188);
  ins.run("m3", "usmle", c, b, 10, 10, null, T0 - 86400e3, 1200, 1188);
  const all = await call(env, "GET", "board?exam=neet-pg&period=all", "tok-b", null, T0);
  assert.deepEqual(all.body.rows.map((r) => [r.rank, r.name, r.rating, r.battles, r.wins]), [[1, "Asha Rao", 1212, 1, 1], [2, "Doctor " + c.slice(-4), 1200, 1, 0], [3, "Bilal K", 1188, 2, 1]]);
  assert.deepEqual(all.body.me.rank, 3);
  const wk = await call(env, "GET", "board?exam=neet-pg&period=week", "tok-c", null, T0);
  assert.deepEqual(wk.body.rows.map((r) => r.name), ["Asha Rao", "Bilal K"]);
  assert.equal(wk.body.me, null);
  assert.equal((await call(env, "GET", "board?exam=neet-pg&period=year", "tok-a")).status, 400);
  const st = await call(env, "GET", "me/stats", "tok-b", null, T0);
  assert.deepEqual(st.body.battles.map((x) => [x.id, x.opp, x.result, x.score.join(":"), x.rating]), [["m3", "Doctor " + c.slice(-4), "draw", "10:10", 1188], ["m1", "Asha Rao", "loss", "40:80", 1188], ["m2", "Doctor " + c.slice(-4), "win", "50:30", 1200]]);
  assert.deepEqual(st.body.trend.map((x) => x.rating), [1200, 1188, 1188]);
  assert.deepEqual(st.body.player, { name: "Bilal K", rating: 1188, battles: 2, wins: 1, since: T0 });
});

test("NEET-SS and FMGE full event flow: events query, start with sections, submit with profile scoring", async () => {
  const env = envOf();
  await call(env, "POST", "consent", "tok-a");

  // NEET-SS events query
  const resSS = await call(env, "GET", "events?exam=neet-ss", "tok-a", null, T0 + 60e3);
  assert.equal(resSS.status, 200);
  assert.equal(resSS.body.events.length, 4);
  const ssDaily = resSS.body.events.find((e) => e.kind === "daily" && e.role === "current");
  const ssWeekly = resSS.body.events.find((e) => e.kind === "weekly" && e.role === "next");
  assert.equal(ssDaily.id, "daily-neet-ss-20261006");
  assert.equal(ssWeekly.id, "weekly-neet-ss-20261011");

  // NEET-SS daily start & submit
  const startSS = await call(env, "POST", `events/${ssDaily.id}/start`, "tok-a", null, T0 + 2000);
  assert.equal(startSS.status, 200);
  assert.ok(startSS.body.items.length > 0);
  assert.ok(!startSS.body.sections, "daily has no sections");

  // NEET-SS submit (+4/-1 scoring)
  const ssItems = await A.drawItems(bank(), "neet-ss", 20, "v1:" + ssDaily.id);
  const ansSS = {};
  ssItems.forEach((it, i) => {
    if (i < 5) ansSS[it.id] = it.a;
    else if (i < 7) ansSS[it.id] = (it.a + 1) % 4;
  });
  const subSS = await call(env, "POST", `events/${ssDaily.id}/submit`, "tok-a", { ans: ansSS }, T0 + 60000);
  assert.equal(subSS.status, 200);
  assert.deepEqual([subSS.body.right, subSS.body.wrong, subSS.body.blank], [5, 2, ssItems.length - 7]);
  // 5 * 4 - 2 * 1 = 18
  assert.equal(subSS.body.score, 18);

  // NEET-SS weekly start returns 3 locked sections
  const sunStart = Date.parse("2026-10-11T05:30:00Z");
  const startSSW = await call(env, "POST", `events/${ssWeekly.id}/start`, "tok-a", null, sunStart + 1000);
  assert.equal(startSSW.status, 200);
  assert.ok(startSSW.body.sections);
  assert.equal(startSSW.body.sections.length, 3);
  assert.deepEqual(startSSW.body.sections.map((s) => s.id), ["A", "B", "C"]);

  // FMGE events query
  const resFM = await call(env, "GET", "events?exam=fmge", "tok-a", null, T0 + 60e3);
  assert.equal(resFM.status, 200);
  const fmDaily = resFM.body.events.find((e) => e.kind === "daily" && e.role === "current");
  const fmWeekly = resFM.body.events.find((e) => e.kind === "weekly" && e.role === "next");
  assert.equal(fmDaily.id, "daily-fmge-20261006");
  assert.equal(fmWeekly.id, "weekly-fmge-20261011");

  // FMGE daily start & submit (+1/0 scoring, no negative marking)
  await call(env, "POST", "consent", "tok-b");
  const startFM = await call(env, "POST", `events/${fmDaily.id}/start`, "tok-b", null, T0 + 2000);
  assert.equal(startFM.status, 200);

  const fmItems = await A.drawItems(bank(), "fmge", 20, "v1:" + fmDaily.id);
  const ansFM = {};
  fmItems.forEach((it, i) => {
    if (i < 8) ansFM[it.id] = it.a;
    else if (i < 12) ansFM[it.id] = (it.a + 1) % 4;
  });
  const subFM = await call(env, "POST", `events/${fmDaily.id}/submit`, "tok-b", { ans: ansFM }, T0 + 60000);
  assert.equal(subFM.status, 200);
  assert.deepEqual([subFM.body.right, subFM.body.wrong, subFM.body.blank], [8, 4, fmItems.length - 12]);
  // FMGE scoring: 8 * 1 - 4 * 0 = 8 (no negative marking)
  assert.equal(subFM.body.score, 8);

  // FMGE weekly start returns 6 locked sections
  const startFMW = await call(env, "POST", `events/${fmWeekly.id}/start`, "tok-b", null, sunStart + 1000);
  assert.equal(startFMW.status, 200);
  assert.ok(startFMW.body.sections);
  assert.equal(startFMW.body.sections.length, 6);
  assert.deepEqual(startFMW.body.sections.map((s) => s.id), ["1A", "1B", "1C", "2A", "2B", "2C"]);
});


/* ---------- The Daily (owner 2026-12-13): 19:00-23:00 IST, open to every signed-in student ---------- */

test("daily v2: 19:00-23:00 IST from 2026-12-14, 20 Q / 20 min per entry; older ids keep 20:00-20:20", () => {
  const old = A.eventFromId("daily-neet-pg-20261213");
  assert.equal(new Date(old.starts_at).toISOString(), "2026-12-13T14:30:00.000Z");
  assert.equal(old.ends_at - old.starts_at, 20 * 60e3);
  const d = A.eventFromId("daily-neet-pg-20261214");
  assert.equal(new Date(d.starts_at).toISOString(), "2026-12-14T13:30:00.000Z", "19:00 IST");
  assert.equal(new Date(d.ends_at).toISOString(), "2026-12-14T17:30:00.000Z", "23:00 IST");
  assert.deepEqual([d.n, d.secs], [20, 1200]);
  const at1830 = Date.parse("2026-12-15T13:00:00Z"), at2000 = Date.parse("2026-12-15T14:30:00Z");
  assert.deepEqual(A.scheduleFor("neet-pg", at1830).slice(0, 2).map((e) => e.id), ["daily-neet-pg-20261214", "daily-neet-pg-20261215"]);
  assert.equal(A.scheduleFor("neet-pg", at2000)[0].id, "daily-neet-pg-20261215");
  const late = A.submitDeadline(d, d.ends_at - 5 * 60e3);
  assert.equal(late, d.ends_at + A.EVENT_GRACE_MS, "an entry started at 22:55 ends at 23:00 (plus grace)");
});

test("dailyResult: percentile beats ties by speed, most-missed counts blank as wrong, rows without picks only count in rank", () => {
  const items = [{ a: 0 }, { a: 1 }, { a: 2 }, { a: 3 }];
  const rows = [
    { score: 4, ms: 100, picks: [0, 1, 2, 3] },
    { score: 3, ms: 200, picks: [0, 1, 2, -1] },
    { score: 3, ms: 300, picks: [0, 1, 0, 3] },
    { score: 1, ms: 50, picks: null },
  ];
  const r = A.dailyResult(rows, items, { score: 3, ms: 200 });
  assert.equal(r.takers, 4);
  assert.equal(r.mean, 2.8);
  assert.deepEqual(r.me, { rank: 2, pct: 67 }, "beat 2 of the other 3");
  assert.deepEqual(r.missed.map((x) => [x.i, x.right, x.of]), [[2, 2, 3], [3, 2, 3], [0, 3, 3]]);
  assert.deepEqual(A.dailyResult([{ score: 2, ms: 1, picks: null }], items, { score: 2, ms: 1 }).me, { rank: 1, pct: 100 });
  assert.deepEqual(A.dailyResult([], items, null), { takers: 0, mean: 0, me: null, missed: [] });
  assert.deepEqual(A.picksOf([{ id: "x", o: [1, 2] }, { id: "y", o: [1, 2] }, { id: "z", o: [1, 2] }], { x: 1, y: 7, q: 0 }), [1, -1, -1]);
});

test("daily route: without the ans column (migration 0012 not applied) a submit still counts", async () => {
  // another day than the next test: results are cached per isolate for 5 min by event id
  const env = { PREP_ARENA_DB: d1(), PREP_BANK_R2: bankR2() }, ID = "daily-neet-pg-20261215", open = Date.parse("2026-12-15T14:00:00Z");
  env.PREP_ARENA_DB.db.exec("CREATE TABLE t AS SELECT event_id, uidh, started_at, submitted_at, score, \"right\", wrong, blank, ms FROM arena_entries; DROP TABLE arena_entries; ALTER TABLE t RENAME TO arena_entries;");
  await call(env, "POST", `events/${ID}/start`, "tok-a", {}, open);
  assert.equal((await call(env, "POST", `events/${ID}/submit`, "tok-a", { ans: {} }, open + 60e3)).status, 200);
  const res = await call(env, "GET", `events/${ID}/result`, "tok-a", null, Date.parse("2026-12-15T17:31:00Z"));
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.takers, res.body.missed.length], [1, 0]);
});

test("daily route: no consent needed to take it; boards list only Arena players; result only after 23:00 with percentile and most-missed", async () => {
  const env = envOf(), ID = "daily-neet-pg-20261214";
  const open = Date.parse("2026-12-14T14:00:00Z");   // 19:30 IST
  const s1 = await call(env, "POST", `events/${ID}/start`, "tok-a", {}, open);
  assert.equal(s1.status, 200, "a non-player starts the Daily");
  assert.equal(new Date(s1.body.endsAt).toISOString(), "2026-12-14T14:20:00.000Z", "own 20 min clock");
  const ans = {}; s1.body.items.forEach((it, i) => { if (i < 10) ans[it.id] = 0; });
  const sub = await call(env, "POST", `events/${ID}/submit`, "tok-a", { ans }, open + 5 * 60e3);
  assert.equal(sub.status, 200);
  const stored = env.PREP_ARENA_DB.db.prepare("SELECT ans FROM arena_entries WHERE uidh = ?").get(A.uidHash("u-a"));
  const picks = JSON.parse(stored.ans);
  assert.equal(picks.length, s1.body.items.length);
  assert.ok(picks.every((k, i) => (i < 10 ? k === 0 : k === -1)), "picks in draw order, blank -1");
  assert.ok(!stored.ans.includes(s1.body.items[0].q.slice(0, 12)), "no question text stored");

  await call(env, "POST", "consent", "tok-b", {}, open);
  await call(env, "POST", `events/${ID}/start`, "tok-b", {}, open + 60e3);
  await call(env, "POST", `events/${ID}/submit`, "tok-b", { ans: {} }, open + 2 * 60e3);
  const board = await call(env, "GET", `events/${ID}/board`, "tok-a", null, open + 10 * 60e3);
  assert.deepEqual(board.body.rows.map((r) => r.name), ["Bilal K"], "the non-player is not on the public board");
  assert.ok(board.body.me && board.body.me.rank >= 1, "but sees their own rank");

  assert.equal((await call(env, "GET", `events/${ID}/result`, "tok-a", null, open)).status, 425, "no result before 23:00");
  assert.equal((await call({ ...env, PREP_DAILY_OPEN: "0" }, "POST", "events/daily-neet-pg-20261214/start", "tok-c", {}, open)).status, 403, "PREP_DAILY_OPEN=0: consent again");
  const res = await call(env, "GET", `events/${ID}/result`, "tok-a", null, Date.parse("2026-12-14T17:31:00Z"));
  assert.equal(res.status, 200);
  assert.equal(res.body.takers, 2);
  const bScore = (await call(env, "GET", `events/${ID}/board`, "tok-b", null, open + 10 * 60e3)).body.me.score;
  if (sub.body.score > bScore) assert.equal(res.body.me.pct, 100); else if (sub.body.score < bScore) assert.equal(res.body.me.pct, 0);
  assert.equal(res.body.missed.length, 3);
  assert.ok(res.body.missed.every((m) => m.q && Array.isArray(m.o) && Number.isInteger(m.a) && m.of === 2), "missed items carry the key after the close");
  assert.equal((await call(env, "GET", "events/weekly-neet-pg-20261213/result", "tok-a", null, Date.parse("2026-12-14T17:31:00Z"))).status, 404, "weekly has no result route");
  assert.equal((await call(env, "POST", "events/weekly-neet-pg-20261220/start", "tok-a", {}, Date.parse("2026-12-20T06:00:00Z"))).status, 403, "the weekly still needs consent");
});
