-- PrepNucleus usage counters (owner 2026-12-13, Bet 1 of vault/plans/prep-competitor-audit-2026-12-12.md).
-- One row per student per IST day: counts only, keyed by uidh = sha256(uid) 24 hex. No name, no email, no question
-- text, no PHI. s = JSON { surface: opens } over a fixed list of surface names (functions/_prep-metrics.js SURFACES).
-- Apply: npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0013_prep_metrics.sql
CREATE TABLE IF NOT EXISTS prep_metrics_users (
  uidh TEXT PRIMARY KEY,
  first_dn INTEGER NOT NULL,
  exam TEXT
);
CREATE INDEX IF NOT EXISTS prep_metrics_users_first ON prep_metrics_users (first_dn);
CREATE TABLE IF NOT EXISTS prep_metrics_day (
  uidh TEXT NOT NULL,
  dn INTEGER NOT NULL,
  q INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  plan_done INTEGER NOT NULL DEFAULT 0,
  plan_total INTEGER NOT NULL DEFAULT 0,
  daily INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  pts INTEGER NOT NULL DEFAULT 0,
  goal INTEGER NOT NULL DEFAULT 0,
  s TEXT,
  PRIMARY KEY (uidh, dn)
);
CREATE INDEX IF NOT EXISTS prep_metrics_day_dn ON prep_metrics_day (dn);
