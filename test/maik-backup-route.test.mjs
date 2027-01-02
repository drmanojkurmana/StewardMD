/* /api/maik/backup route (opt-in MaiK history backup): node:sqlite behind a D1-shaped shim, Firebase claims mocked.
 * The table is created by the endpoint itself (no migration applied), and account deletion removes the row.
 * node --test --experimental-test-module-mocks --experimental-sqlite test/maik-backup-route.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

const CLAIMS = { "tok-a": { sub: "uid-alpha-123" }, "tok-b": { sub: "uid-beta-456" } };
const realAuth = await import("../functions/_fbauth.js");
mock.module("../functions/_fbauth.js", { namedExports: { ...realAuth, verifiedClaimsFor: async (req) => CLAIMS[(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")] || null } });
const { handle, MAX, rowKey } = await import("../functions/api/maik/backup/[[path]].js");

function d1(sql) {
  const db = new DatabaseSync(":memory:");
  if (sql) db.exec(sql);
  const conv = (a) => a.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x));
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, conv(a)),
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(q).get(...args) || null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
  });
  return { db, prepare: (q) => stmt(q) };
}
const URL_ = "https://x/api/maik/backup";
function call(env, method, tok, { body, headers = {}, path = "" } = {}) {
  const h = { ...headers }; if (tok) h.Authorization = "Bearer " + tok;
  return handle(new Request(URL_, { method, headers: h, body }), env, path);
}
const blobOf = (n, seed = 0) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i + seed) & 255)).toString("base64");

test("auth, binding, path, method", async () => {
  const env = { PREP_ARENA_DB: d1() };
  assert.equal((await call(env, "GET", null)).status, 401);
  assert.equal((await call(env, "GET", "tok-zzz")).status, 401);
  assert.equal((await call({}, "GET", "tok-a")).status, 503);
  assert.equal((await call(env, "GET", "tok-a", { path: "x" })).status, 404);
  assert.equal((await call(env, "POST", "tok-a")).status, 405);
});

test("first GET creates the table and an empty row; PUT with If-Match round-trips; the uid is never stored", async () => {
  const D = d1(), env = { PREP_ARENA_DB: D };
  const g = await call(env, "GET", "tok-a");
  assert.equal(g.status, 200);
  assert.equal(await g.text(), "");
  assert.equal(g.headers.get("ETag"), '"0"');
  const salt = g.headers.get("X-Sync-Salt");
  assert.equal(Buffer.from(salt, "base64").length, 32);
  const body = blobOf(500);
  const p = await call(env, "PUT", "tok-a", { body, headers: { "If-Match": '"0"', "X-Sync-Salt": salt } });
  assert.equal(p.status, 200);
  assert.deepEqual(await p.json(), { ver: 1 });
  const g2 = await call(env, "GET", "tok-a");
  assert.equal(await g2.text(), body);
  assert.equal(g2.headers.get("ETag"), '"1"');
  assert.equal(g2.headers.get("X-Sync-Salt"), salt);
  const rows = D.db.prepare("SELECT uh FROM maik_backup").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].uh, await rowKey("uid-alpha-123"));
  assert.ok(!JSON.stringify(D.db.prepare("SELECT * FROM maik_backup").all()).includes("uid-alpha"));
  // another user sees their own empty row
  assert.equal(await (await call(env, "GET", "tok-b")).text(), "");
});

test("compare-and-set: stale version 412, missing If-Match 428, wrong salt 412, malformed 400, too large 413", async () => {
  const env = { PREP_ARENA_DB: d1(fs.readFileSync(new URL("../prep-arena-worker/migrations/0010_maik_backup.sql", import.meta.url), "utf8")) };
  const salt = (await call(env, "GET", "tok-a")).headers.get("X-Sync-Salt");
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(100), headers: { "X-Sync-Salt": salt } })).status, 428);
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(100), headers: { "If-Match": '"0"', "X-Sync-Salt": salt } })).status, 200);
  const st = await call(env, "PUT", "tok-a", { body: blobOf(100, 1), headers: { "If-Match": '"0"', "X-Sync-Salt": salt } });
  assert.equal(st.status, 412);
  assert.equal(st.headers.get("ETag"), '"1"');
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(100), headers: { "If-Match": '"1"', "X-Sync-Salt": blobOf(32, 9) } })).status, 412);
  assert.equal((await call(env, "PUT", "tok-a", { body: "!!", headers: { "If-Match": '"1"', "X-Sync-Salt": salt } })).status, 400);
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(MAX + 1), headers: { "If-Match": '"1"', "X-Sync-Salt": salt } })).status, 413);
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(MAX), headers: { "If-Match": '"1"', "X-Sync-Salt": salt } })).status, 200);
});

test("DELETE removes the row and its salt; a client holding the old salt cannot write into the new row", async () => {
  const env = { PREP_ARENA_DB: d1() };
  const salt = (await call(env, "GET", "tok-a")).headers.get("X-Sync-Salt");
  await call(env, "PUT", "tok-a", { body: blobOf(64), headers: { "If-Match": '"0"', "X-Sync-Salt": salt } });
  const d = await call(env, "DELETE", "tok-a");
  assert.equal(d.status, 200);
  assert.deepEqual(await d.json(), { deleted: true });
  const g = await call(env, "GET", "tok-a");
  assert.equal(await g.text(), "");
  assert.notEqual(g.headers.get("X-Sync-Salt"), salt);
  assert.equal((await call(env, "PUT", "tok-a", { body: blobOf(64), headers: { "If-Match": '"0"', "X-Sync-Salt": salt } })).status, 412);
});

test("account deletion (purgeUserData) removes the backup row, and does not fail without the table", async () => {
  const { purgeUserData } = await import("../functions/_lifecycle.js");
  const D = d1(), env = { PREP_ARENA_DB: D };
  const out0 = await purgeUserData({ PREP_ARENA_DB: d1() }, "uid-alpha-123");   // no table yet
  assert.ok(!out0.maikBackup);
  const salt = (await call(env, "GET", "tok-a")).headers.get("X-Sync-Salt");
  await call(env, "PUT", "tok-a", { body: blobOf(64), headers: { "If-Match": '"0"', "X-Sync-Salt": salt } });
  await call(env, "GET", "tok-b");
  const out = await purgeUserData(env, "uid-alpha-123");
  assert.equal(out.maikBackup, true);
  const left = D.db.prepare("SELECT uh FROM maik_backup").all().map((r) => r.uh);
  assert.deepEqual(left, [await rowKey("uid-beta-456")]);
});

test("cost: a normal GET is one statement; the table is only created when missing; a PUT before any GET still works", async () => {
  const D = d1(), log = [], env = { PREP_ARENA_DB: { prepare: (q) => { log.push(q.split(" ").slice(0, 3).join(" ")); return D.prepare(q); } } };
  const salt0 = (await call(env, "GET", "tok-a")).headers.get("X-Sync-Salt");   // first ever: create table + row
  assert.ok(log.some((q) => /^CREATE TABLE/.test(q)));
  log.length = 0;
  await call(env, "GET", "tok-a");
  assert.deepEqual(log, ["SELECT salt, ver,"]);
  log.length = 0;
  const p = await call(env, "PUT", "tok-a", { body: blobOf(64), headers: { "If-Match": '"0"', "X-Sync-Salt": salt0 } });
  assert.equal(p.status, 200);
  assert.deepEqual(log, ["UPDATE maik_backup SET"]);
  // a database where the table does not exist yet: a PUT (body read once) answers 412, not a crash
  const E = d1(), env2 = { PREP_ARENA_DB: E };
  const p2 = await call(env2, "PUT", "tok-b", { body: blobOf(64), headers: { "If-Match": '"0"', "X-Sync-Salt": salt0 } });
  assert.equal(p2.status, 412);
});
