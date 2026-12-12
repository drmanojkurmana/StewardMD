-- StewardMD Public Drug Data Layer (Migration 0001)
-- Adds official NPPA DPCO 2013 Schedule I ceiling prices and CDSCO approved
-- new drugs / FDCs alongside the existing `drugs` table (without modifying `drugs`).
--
-- Apply locally:
--   npx wrangler d1 execute stewardmd-prod --local --file worker/migrations/0001_public_drug_data.sql
-- Apply remotely (owner / deploy):
--   npx wrangler d1 execute stewardmd-prod --remote --file worker/migrations/0001_public_drug_data.sql

CREATE TABLE IF NOT EXISTS drug_nppa_ceiling (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  generic_name      TEXT NOT NULL,
  strength          TEXT NOT NULL DEFAULT '',
  dosage_form       TEXT NOT NULL DEFAULT '',
  unit              TEXT NOT NULL DEFAULT '',
  ceiling_price     REAL NOT NULL,
  notification_date TEXT NOT NULL DEFAULT '',
  so_number         TEXT NOT NULL DEFAULT '',
  nlem_version      TEXT NOT NULL DEFAULT '',
  norm_generic      TEXT NOT NULL,
  norm_strength     TEXT NOT NULL DEFAULT '',
  norm_form         TEXT NOT NULL DEFAULT '',
  norm_key          TEXT NOT NULL,
  source_url        TEXT NOT NULL,
  fetched_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_nppa_norm_key     ON drug_nppa_ceiling(norm_key);
CREATE INDEX IF NOT EXISTS idx_nppa_norm_generic ON drug_nppa_ceiling(norm_generic);

CREATE TABLE IF NOT EXISTS drug_cdsco_approval (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  composition       TEXT NOT NULL,
  generic_name      TEXT NOT NULL,
  strength          TEXT NOT NULL DEFAULT '',
  dosage_form       TEXT NOT NULL DEFAULT '',
  approval_type     TEXT NOT NULL DEFAULT 'new_drug',
  approved          INTEGER NOT NULL DEFAULT 1,
  approval_date     TEXT NOT NULL DEFAULT '',
  approval_year     INTEGER,
  indication        TEXT NOT NULL DEFAULT '',
  norm_generic      TEXT NOT NULL,
  norm_strength     TEXT NOT NULL DEFAULT '',
  norm_form         TEXT NOT NULL DEFAULT '',
  norm_key          TEXT NOT NULL,
  source_url        TEXT NOT NULL,
  source_title      TEXT NOT NULL DEFAULT '',
  fetched_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cdsco_norm_key     ON drug_cdsco_approval(norm_key);
CREATE INDEX IF NOT EXISTS idx_cdsco_norm_generic ON drug_cdsco_approval(norm_generic);
