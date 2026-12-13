/* Account deletion (functions/_lifecycle.js purgeUserData) removes the user's rows in PREP_ARENA_DB: the MaiK history
 * backup, PrepNucleus progress sync, own decks (blobs, key salt, monthly import count), Arena and social/play rows.
 * Another user's rows stay. Real schema (prep-arena-worker/schema.sql + migrations) in node:sqlite behind a D1 shim.
 * node --test --experimental-sqlite test/account-purge-prep.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { purgeUserData } from "../functions/_lifecycle.js";
import { uidHash } from "../functions/_prep-arena.js";

const dir = new URL("../prep-arena-worker/", import.meta.url);
function d1(withSchema = true) {
  const db = new DatabaseSync(":memory:");
  if (withSchema) {
    db.exec(fs.readFileSync(new URL("schema.sql", dir), "utf8"));
    for (const f of fs.readdirSync(new URL("migrations/", dir)).sort()) db.exec(fs.readFileSync(new URL("migrations/" + f, dir), "utf8"));
  }
  const log = [];
  const stmt = (q, args = []) => ({ q,
    bind: (...a) => stmt(q, a),
    run: async () => { log.push(q); const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => { log.push(q); return db.prepare(q).get(...args) || null; },
    all: async () => ({ results: db.prepare(q).all(...args) }),
  });
  // D1 batch is one round trip and all-or-nothing: a transaction here
  return { db, log, prepare: (q) => stmt(q), batch: async (a) => { db.exec("BEGIN"); try { for (const s of a) await s.run(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } } };
}
async function sha(s) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join(""); }

async function seed(D, uid, n) {
  const ps = await sha("prep-sync|" + uid), pd = await sha("prep-decks|" + uid), mb = await sha("maik-backup|" + uid), uh = uidHash(uid);
  const salt = new Uint8Array(32), blob = new Uint8Array(40);
  D.db.prepare("INSERT INTO prep_sync (uh, salt, ver, blob, updated_at) VALUES (?, ?, 1, ?, 1)").run(ps, salt, blob);
  D.db.prepare("INSERT INTO prep_deck_keys (uh, salt) VALUES (?, ?)").run(pd, salt);
  D.db.prepare("INSERT INTO prep_decks (uh, id, blob, size, updated_at) VALUES (?, 'gen_000000000001', ?, 40, 1)").run(pd, blob);
  D.db.prepare("INSERT INTO prep_deck_month (uh, ym, used) VALUES (?, '2026-12', 3)").run(pd);
  D.db.prepare("INSERT INTO maik_backup (uh, salt, ver, blob, updated_at) VALUES (?, ?, 1, ?, 1)").run(mb, salt, blob);
  D.db.prepare("INSERT INTO arena_players (uidh, name, consent_at) VALUES (?, 'Doctor', 1)").run(uh);
  D.db.prepare("INSERT INTO social_ids (uidh, smd_id) VALUES (?, ?)").run(uh, "SMD" + n);
  D.db.prepare("INSERT INTO social_progress (uidh, day, done) VALUES (?, '2026-12-07', 5)").run(uh);
  D.db.prepare("INSERT INTO play_spot (day, uidh, ok, ms, at) VALUES ('2026-12-07', ?, 1, 900, 1)").run(uh);
  return { ps, pd, mb, uh };
}
const count = (D, table, col, v) => D.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).get(v).n;

test("account delete removes this user's MaiK backup and PrepNucleus rows, and only theirs", async () => {
  const D = d1();
  const a = await seed(D, "uid-gone-1", 1), b = await seed(D, "uid-stays-2", 2);
  const out = await purgeUserData({ PREP_ARENA_DB: D }, "uid-gone-1");
  assert.equal(out.maikBackup, true);
  assert.ok(out.prep >= 10, "prep statements ran: " + out.prep);
  for (const [t, c, k] of [["prep_sync", "uh", "ps"], ["prep_deck_keys", "uh", "pd"], ["prep_decks", "uh", "pd"], ["prep_deck_month", "uh", "pd"], ["maik_backup", "uh", "mb"],
    ["arena_players", "uidh", "uh"], ["social_ids", "uidh", "uh"], ["social_progress", "uidh", "uh"], ["play_spot", "uidh", "uh"]]) {
    assert.equal(count(D, t, c, a[k]), 0, t + ": the deleted user's row is gone");
    assert.equal(count(D, t, c, b[k]), 1, t + ": the other user's row stays");
  }
});

test("a database without these tables does not fail the purge", async () => {
  const out = await purgeUserData({ PREP_ARENA_DB: d1(false) }, "uid-x");
  assert.ok(!out.maikBackup);
  assert.equal(typeof out.prep, "number");
});

test("an account that never used PrepNucleus: primary-key deletes and one indexed probe, no table-scanning statements", async () => {
  const D = d1();
  await seed(D, "uid-stays-2", 2);
  const mb = await sha("maik-backup|uid-plain-3");
  D.db.prepare("INSERT INTO maik_backup (uh, salt, ver, blob, updated_at) VALUES (?, ?, 1, ?, 1)").run(mb, new Uint8Array(32), new Uint8Array(40));
  D.log.length = 0;
  const out = await purgeUserData({ PREP_ARENA_DB: D }, "uid-plain-3");
  assert.equal(count(D, "maik_backup", "uh", mb), 0);
  assert.equal(out.prep, 8);
  assert.equal(D.log.length, 10, D.log.join("\n"));   // maik_backup, 8 prep deletes (4 + usage counters 0013 + leagues 0014), the probe
  assert.ok(!D.log.some((q) => / OR (b|to_uidh|mn IN)|social_groups|arena_battles/.test(q)), "no scanning statement ran");
});
