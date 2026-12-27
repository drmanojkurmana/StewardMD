-- ResearchMD Phase 5 migration 0011.
-- Contract: docs/research/contracts/phase-5/pdf-fetch.md.
--
-- research_pdf_cache backs the DOI -> PDF ladder in
-- functions/api/research/_pdf_fetch.js: every downloaded PDF goes to
-- RESEARCH_R2 and its row lands here so a repeat fetch is a cache hit.
--
-- Migrations 0001 through 0010 never created this table. On a database at
-- 0010 the very first SELECT in cacheGet threw "no such table:
-- research_pdf_cache", which the route did not catch, so
-- POST /papers/fetch-pdf answered HTTP 500 for every DOI (the app showed
-- "No PDF returned (HTTP 500)"). CREATE IF NOT EXISTS so applying it over an
-- ad-hoc table is a no-op.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS research_pdf_cache (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  doi TEXT NOT NULL,
  filename TEXT NOT NULL DEFAULT '',
  r2_key TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_research_pdf_cache_project_doi
  ON research_pdf_cache(project_id, doi, created_ts DESC);
