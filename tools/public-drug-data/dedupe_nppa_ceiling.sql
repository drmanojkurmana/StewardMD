-- One-off dedupe for the live drug_nppa_ceiling table in D1 (stewardmd-prod).
-- Keeps the lowest-id row per (generic, strength, form, unit, so_number), so
-- triplicated rows such as Paracetamol 150 mg Injection collapse to one.
-- The lead runs this against remote; sessions must NOT apply it remotely.
--   cd worker && npx wrangler d1 execute stewardmd-prod --remote --file ../tools/public-drug-data/dedupe_nppa_ceiling.sql
DELETE FROM drug_nppa_ceiling
WHERE id NOT IN (
  SELECT MIN(id)
    FROM drug_nppa_ceiling
   GROUP BY norm_generic, norm_strength, norm_form, unit, so_number
);
