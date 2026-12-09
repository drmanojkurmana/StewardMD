/* PrepNucleus College Cohort Leaderboards: server routes, helpers, and flag registry tests.
 *
 * Covers:
 * - Client flag smd_prep_cohort default off, ?cohort=1/0 alias, localStorage override
 * - Server flag PREP_COHORT_ON default off (404 when off)
 * - Auth gate (401 without Bearer token), 503 without D1
 * - Joining via verified profile college (Firestore hospital + KV extractedInstitution) vs unverified 403
 * - Batch admin creating a batch + sharing code, unverified student joining via batch code
 * - Display name = first name + last initial, never leaks email or full surname
 * - Weekly aggregation (questions answered, accuracy %, streak) across IST week + prior-week exclusion
 * - Competition ranking ties (same rank on equal score tuple, tie-breaking by accuracy then streak)
 * - Anti-cheat basic (caps per-day answered at 500, clamps correct <= answered, drops future & >14d stale)
 * - Rate-limiting via KV (429 rate-limited)
 * - Privacy: no emails, no uids, no uidh anywhere in API responses; batch code only for admin
 * - Hide / unhide toggle and Leave anytime (wipes membership & daily progress, transfers admin or cleans empty batch)
 *
 * Run: node --test --experimental-test-module-mocks --experimental-sqlite test/prep-cohort.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DatabaseSync } from "node:sqlite";

const CLAIMS = {
  "tok-asha": { sub: "uid-asha-secret-1", name: "Dr. Asha Kumari Rao", email: "asha.rao@example.com", traineeVerified: true },
  "tok-bilal": { sub: "uid-bilal-secret-2", name: "Bilal Khan", email: "bilal@example.com", verified: true },
  "tok-chitra": { sub: "uid-chitra-secret-3", name: "Chitra Menon", email: "chitra@example.com" }, // unverified
  "tok-dev": { sub: "uid-dev-secret-4", name: "dev@example.com", email: "dev@example.com", traineeVerified: true }, // name is an email
  "tok-eshan": { sub: "uid-eshan-secret-5", name: "Eshan Verma", email: "eshan@example.com" },
};

const FS = new Map([
  ["users/uid-asha-secret-1/profile/self", { hospital: "AIIMS New Delhi", state: "Delhi", role: "student" }],
  ["users/uid-bilal-secret-2/profile/self", { hospital: "All India Institute of Medical Sciences, New Delhi", state: "Delhi", role: "resident" }],
  // Unverified Chitra even wrote a hospital in profile/self — must NOT count as verified college!
  ["users/uid-chitra-secret-3/profile/self", { hospital: "AIIMS New Delhi", state: "Delhi", role: "student" }],
]);

const KV_DOCTORS = new Map([
  ["icu:doctor:uid-dev-secret-4", { status: "trainee_verified", role: "intern", extractedInstitution: "Madras Medical College", name: "Dev Patel" }],
]);

const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", {
  namedExports: {
    ...realAuth,
    verifiedClaimsFor: async (req) => {
      const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      return CLAIMS[tok] || null;
    },
  },
});

const realFs = await import("../functions/_fbfirestore.js");
mock.module("../functions/_fbfirestore.js", {
  namedExports: {
    ...realFs,
    fsGet: async (env, path) => {
      const f = FS.get(path);
      return f ? { fields: f } : null;
    },
  },
});

const C = await import("../functions/_prep-cohort.js");
const { handle } = await import("../functions/api/prep/cohort/[[path]].js");

const SCHEMA = fs.readFileSync(new URL("../prep-arena-worker/schema.sql", import.meta.url), "utf8");
const MIGRATION = fs.readFileSync(new URL("../prep-arena-worker/migrations/0011_prep_cohort.sql", import.meta.url), "utf8");

function d1() {
  const db = new DatabaseSync(":memory:");
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(sql).get(...args) || null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    _exec: () => db.prepare(sql).run(...args),
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec("BEGIN");
      try { list.forEach((s) => s._exec()); db.exec("COMMIT"); }
      catch (e) { db.exec("ROLLBACK"); throw e; }
      return [];
    },
  };
}

function fakeKv(seed = new Map()) {
  const m = new Map(seed);
  return {
    m,
    get: async (k, t) => {
      const v = m.get(k);
      if (v == null) return null;
      if (t === "json") return typeof v === "string" ? JSON.parse(v) : v;
      return typeof v === "string" ? v : JSON.stringify(v);
    },
    put: async (k, v) => { m.set(k, typeof v === "string" ? v : JSON.stringify(v)); },
    delete: async (k) => { m.delete(k); },
  };
}

// Wednesday 2026-12-09 12:00 IST (weekStart = 2026-12-07 Monday)
const T_WED = Date.parse("2026-12-09T06:30:00Z");

function call(env, method, path, tok, body, now = T_WED) {
  const headers = { "Content-Type": "application/json" };
  if (tok) headers.Authorization = "Bearer " + tok;
  const req = new Request("https://stewardmd.in/api/prep/cohort" + (path ? "/" + path : ""), {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handle(req, env, path, now).then(async (r) => ({ status: r.status, body: await r.json() }));
}

function makeEnv(extra = {}) {
  return {
    PREP_COHORT_ON: "1",
    PREP_ARENA_DB: d1(),
    CASES_KV: fakeKv(KV_DOCTORS),
    MAIK_KV: fakeKv(),
    ...extra,
  };
}

test("client flag registry defaults smd_prep_cohort OFF and supports ?cohort=1 override", () => {
  const src = fs.readFileSync(new URL("../prep-cohort-flags.js", import.meta.url), "utf8");
  const load = (search = "", lsMap = new Map()) => {
    const ctx = {
      location: { search },
      localStorage: {
        getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
        setItem: (k, v) => lsMap.set(k, String(v)),
      },
    };
    ctx.window = ctx;
    vm.runInNewContext(src, ctx);
    return ctx.SMD_PREP_COHORT_FLAGS;
  };
  const def = load();
  assert.equal(def.get("smd_prep_cohort"), false);
  assert.equal(def.isOn(), false);
  assert.equal(load("?cohort=1").isOn(), true);
  assert.equal(load("?cohort=0", new Map([["smd_prep_cohort", "1"]])).isOn(), false);
  const ls = new Map();
  const f = load("", ls);
  f.set("smd_prep_cohort", true);
  assert.equal(f.isOn(), true);
  assert.equal(ls.get("smd_prep_cohort"), "1");
});

test("schema.sql carries cohort tables matching migration 0011", () => {
  const ddl = MIGRATION.split("\n").filter((l) => !l.startsWith("--")).join("\n").trim();
  assert.ok(SCHEMA.includes(ddl));
});

test("server flag PREP_COHORT_ON default OFF returns 404; auth & DB gates", async () => {
  const db = d1();
  assert.equal((await call({ PREP_ARENA_DB: db }, "GET", "", "tok-asha")).status, 404);
  assert.equal((await call({ PREP_COHORT_ON: "0", PREP_ARENA_DB: db }, "GET", "", "tok-asha")).status, 404);
  assert.equal((await call({ PREP_COHORT_ON: "1", PREP_ARENA_DB: db }, "GET", "", null)).status, 401);
  assert.equal((await call({ PREP_COHORT_ON: "1" }, "GET", "", "tok-asha")).status, 503);
});

test("shortDisplayName: first name + last initial, strips Dr., never leaks email", () => {
  assert.equal(C.shortDisplayName("Dr. Asha Kumari Rao", "abcd1234"), "Asha R");
  assert.equal(C.shortDisplayName("Bilal Khan", "abcd1234"), "Bilal K");
  assert.equal(C.shortDisplayName("Chitra", "abcd1234"), "Chitra");
  assert.equal(C.shortDisplayName("asha@example.com", "abcd1234"), "Student 1234");
  assert.equal(C.shortDisplayName("", "abcd1234"), "Student 1234");
});

test("joining via verified profile college vs unverified rejection vs batch code", async () => {
  const env = makeEnv();

  // Unverified user with typed hospital cannot join without a batch code
  const unvStatus = await call(env, "GET", "", "tok-chitra");
  assert.equal(unvStatus.status, 200);
  assert.equal(unvStatus.body.joined, false);
  assert.equal(unvStatus.body.eligible.verified, false);
  assert.equal(unvStatus.body.eligible.college, null);

  const unvJoin = await call(env, "POST", "join", "tok-chitra", { batchYear: "2021" });
  assert.equal(unvJoin.status, 403);
  assert.equal(unvJoin.body.error, "verified_college_required");

  // Verified trainee (Asha) joins AIIMS New Delhi batch 2021 -> becomes batch admin & gets code
  const ashaJoin = await call(env, "POST", "join", "tok-asha", { batchYear: "2021" });
  assert.equal(ashaJoin.status, 200);
  assert.equal(ashaJoin.body.ok, true);
  assert.equal(ashaJoin.body.member.displayName, "Asha R");
  assert.equal(ashaJoin.body.member.isAdmin, true);
  assert.match(ashaJoin.body.batch.code, C.COHORT_CODE_RE);
  const code = ashaJoin.body.batch.code;

  // Verified Bilal (whose profile spells "All India Institute of Medical Sciences, New Delhi"?)
  // Note: collegeKey("All India Institute of Medical Sciences, New Delhi") != collegeKey("AIIMS New Delhi")
  // unless they share the batch code OR same normalized college name. Let's test both:
  // Chitra (unverified) joins Asha's batch using the shared batch code!
  const chitraJoin = await call(env, "POST", "join", "tok-chitra", { code });
  assert.equal(chitraJoin.status, 200);
  assert.equal(chitraJoin.body.batch.id, ashaJoin.body.batch.id);
  assert.equal(chitraJoin.body.member.displayName, "Chitra M");
  assert.equal(chitraJoin.body.member.isAdmin, false);
  // Non-admin must NOT receive the admin batch code in status/join unless admin
  assert.equal(chitraJoin.body.batch.code, undefined);

  // Dev (verified via KV extractedInstitution = "Madras Medical College", token name is email -> fallback to KV name "Dev Patel")
  const devStatus = await call(env, "GET", "", "tok-dev");
  assert.equal(devStatus.body.eligible.verified, true);
  assert.equal(devStatus.body.eligible.college, "Madras Medical College");
  const devCreate = await call(env, "POST", "create", "tok-dev", { batchYear: "intern", label: "MMC Interns 2026" });
  assert.equal(devCreate.status, 200);
  assert.equal(devCreate.body.member.displayName, "Dev P");
  assert.equal(devCreate.body.batch.label, "MMC Interns 2026");
  assert.match(devCreate.body.batch.code, C.COHORT_CODE_RE);

  // Bad code returns 404
  assert.equal((await call(env, "POST", "join", "tok-eshan", { code: "BAD99999" })).status, 404);
});

test("weekly aggregation, streak, competition ranking ties, and anti-cheat caps", async () => {
  const env = makeEnv();
  const a = await call(env, "POST", "join", "tok-asha", { batchYear: "2022" });
  const code = a.body.batch.code;
  await call(env, "POST", "join", "tok-chitra", { code });
  await call(env, "POST", "join", "tok-bilal", { code });
  await call(env, "POST", "join", "tok-eshan", { code });

  // Today is Wed 2026-12-09. Week starts Mon 2026-12-07.
  // Asha: Sun 2026-12-06 (30 q, prior week -> NOT in weekly total, DOES count for streak!),
  //       Mon 2026-12-07 (40 q, 32 ok), Tue 2026-12-08 (60 q, 48 ok), Wed 2026-12-09 (20 q, 20 ok)
  //       => weekly answered = 120, weekly correct = 100, accuracy = 83%, streak = 4 days!
  await call(env, "POST", "sync", "tok-asha", {
    days: [
      { day: "2026-12-06", answered: 30, correct: 15 },
      { day: "2026-12-07", answered: 40, correct: 32 },
      { day: "2026-12-08", answered: 60, correct: 48 },
      { day: "2026-12-09", answered: 20, correct: 20 },
    ],
  });

  // Bilal and Chitra: EXACT tie -> 100 answered, 80% accuracy, 2-day streak (Mon + Tue, none today yet -> streak still 2!)
  await call(env, "POST", "sync", "tok-bilal", {
    days: [
      { day: "2026-12-07", answered: 50, correct: 40 },
      { day: "2026-12-08", answered: 50, correct: 40 },
    ],
  });
  await call(env, "POST", "sync", "tok-chitra", {
    days: [
      { day: "2026-12-07", answered: 60, correct: 48 },
      { day: "2026-12-08", answered: 40, correct: 32 },
    ],
  });

  // Eshan: tries to cheat! 9999 questions in 1 day, correct > answered, future day 2026-12-25, stale day 2026-10-01
  // Anti-cheat clamps today to 500, correct <= 500; future & stale dropped!
  // Let's also check normal Eshan with 50 answered -> Wait: let's verify Eshan's capped count = 500!
  await call(env, "POST", "sync", "tok-eshan", {
    days: [
      { day: "2026-12-09", answered: 9999, correct: 12000 },
      { day: "2026-12-25", answered: 400, correct: 400 }, // future -> ignored
      { day: "2026-10-01", answered: 400, correct: 400 }, // >14d stale -> ignored
    ],
  });

  const board = await call(env, "GET", "board", "tok-asha");
  assert.equal(board.status, 200);
  assert.equal(board.body.week, "2026-12-07");
  assert.deepEqual(board.body.rows, [
    { rank: 1, name: "Eshan V", answered: 500, accuracy: 100, streak: 1 },
    { rank: 2, name: "Asha R", answered: 120, accuracy: 83, streak: 4, me: true },
    { rank: 3, name: "Bilal K", answered: 100, accuracy: 80, streak: 2 },
    { rank: 3, name: "Chitra M", answered: 100, accuracy: 80, streak: 2 },
  ]);
  assert.deepEqual(board.body.me, { rank: 2, name: "Asha R", answered: 120, accuracy: 83, streak: 4, hidden: false });
});

test("privacy: zero emails, uids, or uid hashes anywhere in responses or DB", async () => {
  const env = makeEnv();
  const a = await call(env, "POST", "join", "tok-asha", { batchYear: "2021" });
  const b = await call(env, "POST", "join", "tok-chitra", { code: a.body.batch.code });
  await call(env, "POST", "sync", "tok-asha", { days: [{ day: "2026-12-09", answered: 25, correct: 20 }] });
  const sA = await call(env, "GET", "", "tok-asha");
  const sC = await call(env, "GET", "", "tok-chitra");
  const brd = await call(env, "GET", "board", "tok-chitra");

  const payloadDump = JSON.stringify([a, b, sA, sC, brd]);
  for (const secret of [
    "uid-asha-secret-1", "uid-chitra-secret-3",
    "asha.rao@example.com", "chitra@example.com",
    "Kumari", "Rao", "Menon",
    C.uidHash("uid-asha-secret-1"), C.uidHash("uid-chitra-secret-3"),
  ]) {
    assert.ok(!payloadDump.includes(secret), "leaked sensitive value in response: " + secret);
  }

  // DB also has zero raw uids or emails
  const dbDump = JSON.stringify([
    env.PREP_ARENA_DB.db.prepare("SELECT * FROM cohort_batches").all(),
    env.PREP_ARENA_DB.db.prepare("SELECT * FROM cohort_members").all(),
    env.PREP_ARENA_DB.db.prepare("SELECT * FROM cohort_daily").all(),
  ]);
  for (const secret of ["uid-asha-secret-1", "uid-chitra-secret-3", "asha.rao@example.com", "chitra@example.com"]) {
    assert.ok(!dbDump.includes(secret), "leaked sensitive value in DB: " + secret);
  }
});

test("hide / unhide and leave anytime", async () => {
  const env = makeEnv();
  const a = await call(env, "POST", "join", "tok-asha", { batchYear: "2021" });
  const code = a.body.batch.code;
  await call(env, "POST", "join", "tok-chitra", { code });
  assert.equal((await call(env, "POST", "unknown", "tok-asha", {})).status, 404);
  await call(env, "POST", "sync", "tok-asha", { days: [{ day: "2026-12-09", answered: 50, correct: 45 }] });
  await call(env, "POST", "sync", "tok-chitra", { days: [{ day: "2026-12-09", answered: 30, correct: 24 }] });

  // Chitra hides herself
  const hideRes = await call(env, "POST", "visibility", "tok-chitra", { hidden: true });
  assert.deepEqual(hideRes, { status: 200, body: { ok: true, hidden: true } });

  // Asha's board excludes Chitra
  const brdA = await call(env, "GET", "board", "tok-asha");
  assert.equal(brdA.body.rows.length, 1);
  assert.equal(brdA.body.rows[0].name, "Asha R");

  // Chitra's own board still shows her stats in `me` with hidden: true, rank: null, and she is not in rows
  const brdC = await call(env, "GET", "board", "tok-chitra");
  assert.equal(brdC.body.rows.length, 1);
  assert.deepEqual(brdC.body.me, { rank: null, name: "Chitra M", answered: 30, accuracy: 80, streak: 1, hidden: true });

  // Chitra unhides -> reappears on board
  await call(env, "POST", "visibility", "tok-chitra", { hidden: false });
  assert.equal((await call(env, "GET", "board", "tok-asha")).body.rows.length, 2);

  // Admin Asha leaves -> Chitra stays, admin transfers to Chitra, Asha's daily rows are wiped
  const leaveA = await call(env, "POST", "leave", "tok-asha");
  assert.deepEqual(leaveA, { status: 200, body: { ok: true, left: true } });
  assert.equal((await call(env, "GET", "", "tok-asha")).body.joined, false);
  const stC = await call(env, "GET", "", "tok-chitra");
  assert.equal(stC.body.joined, true);
  assert.equal(stC.body.member.isAdmin, true);
  assert.equal(stC.body.batch.code, code);
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS n FROM cohort_daily WHERE uidh = ?").get(C.uidHash("uid-asha-secret-1")).n, 0);

  // Chitra leaves via DELETE -> last member gone, batch deleted cleanly
  const delC = await call(env, "DELETE", "", "tok-chitra");
  assert.deepEqual(delC, { status: 200, body: { ok: true, left: true } });
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS n FROM cohort_batches").get().n, 0);
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS n FROM cohort_members").get().n, 0);
  assert.equal(env.PREP_ARENA_DB.db.prepare("SELECT COUNT(*) AS n FROM cohort_daily").get().n, 0);
});

test("rate-limit enforces read/write caps via KV", async () => {
  const env = makeEnv();
  // Burn 30 write requests (POST leave is a write and is idempotent)
  for (let i = 0; i < C.COHORT_WRITE_LIMIT; i++) {
    const r = await call(env, "POST", "leave", "tok-asha");
    assert.equal(r.status, 200);
  }
  const limited = await call(env, "POST", "leave", "tok-asha");
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, "rate-limited");
});

test("client pure helpers: noteAnswer, daysPayload, cleanCode, fmtWeek, errWord, ES5 & no-dash", async () => {
  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  const clientPure = req("../prep-cohort.js");

  assert.equal(clientPure.enabled("", () => null), false);
  assert.equal(clientPure.enabled("?cohort=1", () => null), true);
  assert.equal(clientPure.enabled("?cohort=0", () => "1"), false);
  assert.equal(clientPure.enabled("", (k) => (k === "smd_prep_cohort" ? "1" : null)), true);

  assert.equal(clientPure.istDayStr(T_WED), "2026-12-09");
  assert.equal(clientPure.fmtWeek("2026-12-07"), "7 Dec");
  assert.equal(clientPure.cleanCode(" ab-cd 2345 "), "ABCD2345");
  assert.match(clientPure.errWord(404, "not_found"), /No batch matches/);
  assert.match(clientPure.errWord(403, "verified_college_required"), /Verify your profile/);

  // noteAnswer + daysPayload: tracks answered/correct in IST, merges store.days, caps at 500, prunes >30d
  const store = { days: {}, chd: { "2026-10-01": [10, 8] } };
  clientPure.noteAnswer(store, true, T_WED);
  clientPure.noteAnswer(store, false, T_WED);
  clientPure.noteAnswer(store, true, T_WED);
  assert.deepEqual(store.chd["2026-12-09"], [3, 2]);
  assert.equal(store.chd["2026-10-01"], undefined, "entries >30d old are pruned");

  const dnWed = clientPure.dayNumOf(T_WED, -330);
  const dnTue = clientPure.dayNumOf(T_WED - 86400e3, -330);
  store.days[dnWed] = 10; // larger than chd count (3)
  store.days[dnTue] = 9999; // capped at 500
  const payload = clientPure.daysPayload(store, T_WED, -330);
  assert.deepEqual(payload, [
    { day: "2026-12-08", answered: 500, correct: 0 },
    { day: "2026-12-09", answered: 10, correct: 2 },
  ]);

  // No em-dash / en-dash and no ES6 let/const/arrow/template literals in client files
  for (const fname of ["../prep-cohort.js", "../prep-cohort-flags.js", "../prep-cohort.css"]) {
    const txt = fs.readFileSync(new URL(fname, import.meta.url), "utf8");
    const noComments = txt.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.ok(!/[\u2013\u2014]/.test(noComments), fname + " must not contain em-dash or en-dash in app-facing text");
    if (fname.endsWith(".js")) {
      const codeOnly = noComments.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/gm, "");
      assert.ok(!/\b(let|const|class)\b|=>|`/.test(codeOnly), fname + " must stay strict ES5");
    }
  }

  // prep-loader.js only includes prep-cohort when smd_prep_cohort is enabled
  const loaderSrc = fs.readFileSync(new URL("../prep-loader.js", import.meta.url), "utf8");
  const runLoader = (search, lsVal) => {
    const appended = [];
    const ctx = {
      location: { search },
      localStorage: { getItem: (k) => (k === "smd_prep_cohort" ? lsVal : null) },
      document: {
        head: { appendChild: (el) => { appended.push(el.src || el.href); if (el.onload) el.onload(); } },
        createElement: (tag) => ({ tag, setAttribute: () => {} }),
        querySelector: () => null,
      },
    };
    ctx.window = ctx;
    vm.runInNewContext(loaderSrc, ctx);
    ctx.PREP_LOADER.load().catch(() => {});
    return appended;
  };
  const offLoaded = runLoader("", null);
  assert.ok(!offLoaded.some((u) => /prep-cohort/.test(u)), "flag off loads no prep-cohort assets");
  const onLoaded = runLoader("?cohort=1", null);
  assert.ok(onLoaded.some((u) => /prep-cohort\.js/.test(u)) && onLoaded.some((u) => /prep-cohort\.css/.test(u)), "flag on lazy-loads prep-cohort.js and .css");
});
