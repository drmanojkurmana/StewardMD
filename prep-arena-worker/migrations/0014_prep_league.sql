-- PrepNucleus weekly leagues (owner 2026-12-13, Bet 3; functions/_prep-league.js LEAGUE_DDL creates the same on first use).
-- Apply: npx wrangler d1 execute prep-arena-db --remote --file prep-arena-worker/migrations/0014_prep_league.sql
CREATE TABLE IF NOT EXISTS league_members (uidh TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', shown INTEGER NOT NULL DEFAULT 0, left INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS league_weeks (uidh TEXT NOT NULL, week TEXT NOT NULL, tier INTEGER NOT NULL, grp TEXT NOT NULL, pts INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (uidh, week));
CREATE INDEX IF NOT EXISTS league_weeks_grp ON league_weeks (grp, pts DESC);
CREATE INDEX IF NOT EXISTS league_weeks_fill ON league_weeks (week, tier, grp);
