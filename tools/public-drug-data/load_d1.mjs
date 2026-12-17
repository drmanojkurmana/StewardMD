#!/usr/bin/env node
/**
 * Build and optionally execute D1 SQL seed batches for `drug_nppa_ceiling` and
 * `drug_cdsco_approval` from the parsed JSON outputs of fetch_nppa.mjs & fetch_cdsco.mjs.
 *
 * Usage:
 *   node tools/public-drug-data/load_d1.mjs                  # writes out/seed_public_drug_data.sql
 *   node tools/public-drug-data/load_d1.mjs --apply-local    # applies migration + seed to local Wrangler D1
 *   node tools/public-drug-data/load_d1.mjs --apply-remote   # applies migration + seed to remote prod D1
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildNormParts } from "../../worker/src/public-drug-match.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const WORKER_DIR = path.join(ROOT, "worker");
const MIGRATION_FILE = path.join(WORKER_DIR, "migrations", "0001_public_drug_data.sql");
const OUT_DIR = path.join(__dirname, "out");
const DEFAULT_NPPA_JSON = path.join(OUT_DIR, "nppa_ceiling.json");
const DEFAULT_CDSCO_JSON = path.join(OUT_DIR, "cdsco_approvals.json");
const DEFAULT_SEED_SQL = path.join(OUT_DIR, "seed_public_drug_data.sql");

export function sqlStr(v) {
  if (v == null) return "''";
  const clean = String(v).replace(/\0/g, "").replace(/\r?\n/g, " ");
  return `'${clean.replace(/'/g, "''")}'`;
}

export function sqlNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : "NULL";
}

export function sqlInt(v) {
  if (v == null || v === "") return "NULL";
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? String(n) : "NULL";
}

/**
 * Re-normalize and deduplicate NPPA ceiling records for deterministic D1 insertion.
 */
export function prepareNppaRows(records) {
  const out = [];
  const seen = new Set();
  for (const r of records || []) {
    if (!r || !r.generic_name) continue;
    const price = Number(r.ceiling_price);
    if (!Number.isFinite(price) || price < 0) continue;
    const norm = buildNormParts({
      generic: r.generic_name,
      strength: r.strength || "",
      form: r.dosage_form || "",
    });
    if (!norm.normGeneric) continue;
    const row = {
      generic_name: String(r.generic_name).trim(),
      strength: String(r.strength || "").trim(),
      dosage_form: String(r.dosage_form || "").trim(),
      unit: String(r.unit || "").trim(),
      ceiling_price: price,
      notification_date: String(r.notification_date || "").trim(),
      so_number: String(r.so_number || "").trim(),
      nlem_version: String(r.nlem_version || "").trim(),
      norm_generic: norm.normGeneric,
      norm_strength: norm.normStrength,
      norm_form: norm.normForm,
      norm_key: norm.normKey,
      source_url: String(r.source_url || "").trim(),
      fetched_at: String(r.fetched_at || "").trim(),
    };
    // Same (generic, strength, form, unit, so_number) is stored once; the
    // first occurrence wins (norm_key already encodes generic+strength+form).
    const dedupeKey = [
      row.norm_key,
      row.unit,
      row.so_number,
    ].join("\t");
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(row);
  }
  return out;
}

/**
 * Re-normalize, filter obvious PDF bleed artifacts, and deduplicate CDSCO approval records.
 */
export function prepareCdscoRows(records) {
  const out = [];
  const seen = new Set();
  for (const r of records || []) {
    if (!r || !r.generic_name || !r.composition) continue;
    const gTrim = String(r.generic_name).trim();
    if (!gTrim || /^only\)$/i.test(gTrim)) continue;
    const norm = buildNormParts({
      generic: gTrim,
      strength: r.strength || "",
      form: r.dosage_form || "",
    });
    if (!norm.normGeneric || norm.normGeneric.length > 200) continue;
    const yr = r.approval_year != null && Number.isFinite(Number(r.approval_year))
      ? parseInt(r.approval_year, 10)
      : null;
    const row = {
      composition: String(r.composition).trim(),
      generic_name: gTrim,
      strength: String(r.strength || "").trim(),
      dosage_form: String(r.dosage_form || "").trim(),
      approval_type: String(r.approval_type || "new_drug").trim(),
      approved: r.approved === 0 ? 0 : 1,
      approval_date: String(r.approval_date || "").trim(),
      approval_year: yr,
      indication: String(r.indication || "").trim(),
      norm_generic: norm.normGeneric,
      norm_strength: norm.normStrength,
      norm_form: norm.normForm,
      norm_key: norm.normKey,
      source_url: String(r.source_url || "").trim(),
      source_title: String(r.source_title || "").trim(),
      fetched_at: String(r.fetched_at || "").trim(),
    };
    const dedupeKey = [
      row.norm_key,
      row.approval_type,
      row.approval_year ?? "",
      row.approval_date,
    ].join("\t");
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(row);
  }
  return out;
}

export function buildInsertBatches(table, columns, rows, valueMapper, batchSize = 50) {
  const stmts = [];
  const colList = columns.join(", ");
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const vals = chunk.map((r) => `(${valueMapper(r).join(", ")})`).join(",\n  ");
    stmts.push(`INSERT INTO ${table} (${colList}) VALUES\n  ${vals};`);
  }
  return stmts;
}

export function generateSeedSql({ nppaRecords, cdscoRecords, batchSize = 50 }) {
  const nppaRows = prepareNppaRows(nppaRecords);
  const cdscoRows = prepareCdscoRows(cdscoRecords);

  const nppaCols = [
    "generic_name", "strength", "dosage_form", "unit", "ceiling_price",
    "notification_date", "so_number", "nlem_version",
    "norm_generic", "norm_strength", "norm_form", "norm_key",
    "source_url", "fetched_at",
  ];
  const cdscoCols = [
    "composition", "generic_name", "strength", "dosage_form",
    "approval_type", "approved", "approval_date", "approval_year", "indication",
    "norm_generic", "norm_strength", "norm_form", "norm_key",
    "source_url", "source_title", "fetched_at",
  ];

  const lines = [
    "-- StewardMD Public Drug Data seed (generated by tools/public-drug-data/load_d1.mjs)",
    `-- NPPA rows: ${nppaRows.length}, CDSCO rows: ${cdscoRows.length}`,
    "DELETE FROM drug_nppa_ceiling;",
    "DELETE FROM drug_cdsco_approval;",
    "",
    ...buildInsertBatches("drug_nppa_ceiling", nppaCols, nppaRows, (r) => [
      sqlStr(r.generic_name), sqlStr(r.strength), sqlStr(r.dosage_form), sqlStr(r.unit),
      sqlNum(r.ceiling_price), sqlStr(r.notification_date), sqlStr(r.so_number), sqlStr(r.nlem_version),
      sqlStr(r.norm_generic), sqlStr(r.norm_strength), sqlStr(r.norm_form), sqlStr(r.norm_key),
      sqlStr(r.source_url), sqlStr(r.fetched_at),
    ], batchSize),
    "",
    ...buildInsertBatches("drug_cdsco_approval", cdscoCols, cdscoRows, (r) => [
      sqlStr(r.composition), sqlStr(r.generic_name), sqlStr(r.strength), sqlStr(r.dosage_form),
      sqlStr(r.approval_type), sqlInt(r.approved), sqlStr(r.approval_date), sqlInt(r.approval_year),
      sqlStr(r.indication),
      sqlStr(r.norm_generic), sqlStr(r.norm_strength), sqlStr(r.norm_form), sqlStr(r.norm_key),
      sqlStr(r.source_url), sqlStr(r.source_title), sqlStr(r.fetched_at),
    ], batchSize),
    "",
  ];

  return {
    sql: lines.join("\n"),
    nppaCount: nppaRows.length,
    cdscoCount: cdscoRows.length,
  };
}

function runWranglerFile(filePath, targetFlag) {
  execFileSync("npx", ["wrangler", "d1", "execute", "stewardmd-prod", targetFlag, "--file", filePath], {
    cwd: WORKER_DIR,
    stdio: "inherit",
  });
}

function main() {
  const args = process.argv.slice(2);
  const applyLocal = args.includes("--apply-local");
  const applyRemote = args.includes("--apply-remote");
  const nppaArgIdx = args.indexOf("--nppa");
  const cdscoArgIdx = args.indexOf("--cdsco");
  const outArgIdx = args.indexOf("--out");

  const nppaPath = nppaArgIdx >= 0 ? path.resolve(args[nppaArgIdx + 1]) : DEFAULT_NPPA_JSON;
  const cdscoPath = cdscoArgIdx >= 0 ? path.resolve(args[cdscoArgIdx + 1]) : DEFAULT_CDSCO_JSON;
  const outPath = outArgIdx >= 0 ? path.resolve(args[outArgIdx + 1]) : DEFAULT_SEED_SQL;

  const nppaJson = fs.existsSync(nppaPath) ? JSON.parse(fs.readFileSync(nppaPath, "utf8")) : { records: [] };
  const cdscoJson = fs.existsSync(cdscoPath) ? JSON.parse(fs.readFileSync(cdscoPath, "utf8")) : { records: [] };

  const { sql, nppaCount, cdscoCount } = generateSeedSql({
    nppaRecords: nppaJson.records || [],
    cdscoRecords: cdscoJson.records || [],
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, sql, "utf8");
  console.log(`Generated D1 seed SQL (${nppaCount} NPPA, ${cdscoCount} CDSCO) -> ${outPath}`);

  if (applyLocal) {
    console.log("Applying migration + seed to local Wrangler D1...");
    runWranglerFile(MIGRATION_FILE, "--local");
    runWranglerFile(outPath, "--local");
  }
  if (applyRemote) {
    console.log("Applying migration + seed to REMOTE stewardmd-prod D1...");
    runWranglerFile(MIGRATION_FILE, "--remote");
    runWranglerFile(outPath, "--remote");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
