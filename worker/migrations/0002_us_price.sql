-- US prices: what US Medicaid paid per tablet/capsule, INCLUDING the pharmacy fee, before rebates.
-- Seeded by tools/public-drug-data/us_prices.mjs. Apply:
--   npx wrangler d1 execute stewardmd-prod --local|--remote --file worker/migrations/0002_us_price.sql
CREATE TABLE IF NOT EXISTS drug_us_price (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  norm_generic TEXT NOT NULL,             -- salt stripped
  norm_strength TEXT NOT NULL,
  norm_form    TEXT NOT NULL,
  norm_key     TEXT NOT NULL,
  salt_key     TEXT NOT NULL,             -- salt kept
  salt_name    TEXT NOT NULL,
  kind         TEXT NOT NULL,             -- generic | brand
  brand        TEXT NOT NULL DEFAULT '',
  price        REAL NOT NULL,             -- USD per tablet/capsule
  fill_units   INTEGER NOT NULL,          -- average tablets/capsules per prescription
  fill_paid    REAL NOT NULL,             -- average USD per prescription
  rx           INTEGER NOT NULL,
  products     INTEGER NOT NULL,
  year         INTEGER NOT NULL,
  source_url   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_us_price_generic ON drug_us_price(norm_generic);
CREATE INDEX IF NOT EXISTS idx_us_price_salt    ON drug_us_price(salt_name);
