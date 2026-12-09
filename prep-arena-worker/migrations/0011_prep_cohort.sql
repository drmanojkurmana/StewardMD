-- PrepNucleus College Cohort weekly leaderboards (functions/api/prep/cohort, prep-cohort.js).
-- Keys are uidh = sha256(uid) prefix 24; no email, uid, or clinical PHI stored.
-- Apply: npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0011_prep_cohort.sql
CREATE TABLE IF NOT EXISTS cohort_batches (
  id TEXT PRIMARY KEY,
  college_key TEXT NOT NULL,
  college TEXT NOT NULL,
  state_key TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  batch_year TEXT NOT NULL,
  label TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  admin_uidh TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cohort_batches_college ON cohort_batches (college_key, batch_year);
CREATE INDEX IF NOT EXISTS cohort_batches_code ON cohort_batches (code);

CREATE TABLE IF NOT EXISTS cohort_members (
  uidh TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cohort_members_batch ON cohort_members (batch_id, hidden);

CREATE TABLE IF NOT EXISTS cohort_daily (
  uidh TEXT NOT NULL,
  day TEXT NOT NULL,
  answered INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (uidh, day)
);
CREATE INDEX IF NOT EXISTS cohort_daily_day ON cohort_daily (day, uidh);
