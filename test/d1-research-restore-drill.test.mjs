import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMA = fs.readFileSync(path.join(ROOT, "functions/db/research_schema.sql"), "utf8");

function sha256(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj), "utf8").digest("hex");
}

function sqlLit(v) {
  if (v == null) return "NULL";
  if (typeof v === "number") return String(v);
  return "'" + String(v).replace(/'/g, "''") + "'";
}

test("v60 D1 ResearchMD schema SQL export -> full wipe -> SQL restore -> byte-exact & row-count match", () => {
  const srcDb = new DatabaseSync(":memory:");
  srcDb.exec(SCHEMA);

  const now = 1797580000000;
  srcDb.prepare(`
    INSERT INTO research_projects (id, owner_uid, title, discipline, specialty, study_type, research_question, status, created_ts, updated_ts, data_region)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("prj_d1_drill", "fb:u_drill", "Cohort Drill Study", "medicine", "nephrology", "Cohort", "SGLT2i renal outcomes", "active", now, now, "GLOBAL_DEID");

  srcDb.prepare(`
    INSERT INTO research_members (project_id, uid, role, created_ts) VALUES (?, ?, ?, ?)
  `).run("prj_d1_drill", "fb:u_drill", "owner", now);

  srcDb.prepare(`
    INSERT INTO research_studies (id, project_id, label, measure, inputs_json, locator_json, quote, verified, verified_by, verified_at, version, created_by, created_ts, updated_ts)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("stu_1", "prj_d1_drill", "Aronson 1948", "RR", JSON.stringify({ events1: 10, total1: 100, events2: 30, total2: 100 }), JSON.stringify({ page: 3 }), "Verified event table p.3", 1, "fb:u_drill", now, 1, "fb:u_drill", now, now);

  srcDb.prepare(`
    INSERT INTO research_runs (id, project_id, measure, model, test, level, result_json, manifest_json, created_by, created_ts)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run("run_1", "prj_d1_drill", "RR", "random_dl", "wald", 0.95, JSON.stringify({ estimate: 0.354, ciLow: 0.145, ciHigh: 0.865 }), JSON.stringify({ k: 1, engine: "rust_v1" }), "fb:u_drill", now);

  srcDb.prepare(`
    INSERT INTO research_audit_events (id, project_id, actor_uid, event_type, resource_id, metadata_json, created_ts)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run("aud_1", "prj_d1_drill", "fb:u_drill", "study_verified", "stu_1", JSON.stringify({ source: "drill" }), now);

  const tables = ["research_projects", "research_members", "research_studies", "research_runs", "research_audit_events"];
  const preCounts = {};
  const preSnapshot = {};
  const sqlLines = [];

  for (const tbl of tables) {
    const rows = srcDb.prepare(`SELECT * FROM ${tbl} ORDER BY rowid`).all();
    preCounts[tbl] = rows.length;
    preSnapshot[tbl] = rows.map((r) => Object.assign({}, r));
    for (const r of rows) {
      const cols = Object.keys(r);
      sqlLines.push(`INSERT INTO ${tbl} (${cols.join(", ")}) VALUES (${cols.map((c) => sqlLit(r[c])).join(", ")});`);
    }
  }
  const sourceSha256 = sha256(preSnapshot);
  const sqlDump = sqlLines.join("\n");

  // Simulate full D1 wipe & restore into a brand-new empty D1 database instance
  srcDb.close();
  const restoredDb = new DatabaseSync(":memory:");
  restoredDb.exec(SCHEMA);
  for (const tbl of tables) {
    assert.equal(restoredDb.prepare(`SELECT COUNT(*) AS n FROM ${tbl}`).get().n, 0, `${tbl} must start empty before restore`);
  }

  restoredDb.exec("BEGIN;\n" + sqlDump + "\nCOMMIT;");

  const postCounts = {};
  const postSnapshot = {};
  for (const tbl of tables) {
    const rows = restoredDb.prepare(`SELECT * FROM ${tbl} ORDER BY rowid`).all();
    postCounts[tbl] = rows.length;
    postSnapshot[tbl] = rows.map((r) => Object.assign({}, r));
  }
  restoredDb.close();

  assert.deepEqual(postCounts, preCounts, "Restored D1 row counts must match pre-wipe counts");
  assert.equal(sha256(postSnapshot), sourceSha256, "Restored D1 snapshot must match byte-exact SHA-256");
});
