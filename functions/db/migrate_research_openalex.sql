-- Migration: allow 'openalex' in research_search_runs.database CHECK constraint
-- and count 'openalex' under records_from_databases in research_prisma_counts.
PRAGMA foreign_keys = OFF;

CREATE TABLE research_search_runs_v63 (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
  database TEXT NOT NULL
    CHECK(database IN ('pubmed','europe_pmc','crossref','openalex','semantic_scholar','import')),
  query TEXT NOT NULL DEFAULT '',
  filters_json TEXT NOT NULL DEFAULT '{}',
  date_to TEXT,
  api_version TEXT NOT NULL DEFAULT '',
  result_count INTEGER NOT NULL DEFAULT 0 CHECK(result_count >= 0),
  r2_key TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_ts INTEGER NOT NULL
);

INSERT INTO research_search_runs_v63
SELECT id, project_id, database, query, filters_json, date_to, api_version, result_count, r2_key, created_by, created_ts
FROM research_search_runs;

DROP TABLE research_search_runs;
ALTER TABLE research_search_runs_v63 RENAME TO research_search_runs;

CREATE INDEX IF NOT EXISTS idx_research_search_runs_project
  ON research_search_runs(project_id, created_ts DESC);

DROP VIEW IF EXISTS research_prisma_counts;
CREATE VIEW research_prisma_counts AS
WITH ta AS (
  SELECT r.project_id AS project_id, r.id AS record_id,
    CASE
      WHEN EXISTS (SELECT 1 FROM research_conflicts c
                   WHERE c.project_id = r.project_id AND c.record_id = r.id
                     AND c.stage = 'title_abstract' AND c.status = 'open')
        THEN 'pending'
      WHEN EXISTS (SELECT 1 FROM research_conflicts c
                   WHERE c.project_id = r.project_id AND c.record_id = r.id
                     AND c.stage = 'title_abstract' AND c.status = 'resolved')
        THEN (SELECT c2.resolution FROM research_conflicts c2
              WHERE c2.project_id = r.project_id AND c2.record_id = r.id
                AND c2.stage = 'title_abstract' AND c2.status = 'resolved'
              ORDER BY c2.resolved_ts DESC LIMIT 1)
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = r.project_id AND d.record_id = r.id
                         AND d.stage = 'title_abstract')
        THEN 'unscreened'
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = r.project_id AND d.record_id = r.id
                         AND d.stage = 'title_abstract' AND d.decision != 'include')
        THEN 'include'
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = r.project_id AND d.record_id = r.id
                         AND d.stage = 'title_abstract' AND d.decision != 'exclude')
        THEN 'exclude'
      ELSE 'pending'
    END AS outcome
  FROM research_records r
),
ft AS (
  SELECT rep.project_id AS project_id, rep.id AS report_id,
    CASE
      WHEN EXISTS (SELECT 1 FROM research_conflicts c
                   WHERE c.project_id = rep.project_id AND c.report_id = rep.id
                     AND c.stage = 'full_text' AND c.status = 'open')
        THEN 'pending'
      WHEN EXISTS (SELECT 1 FROM research_conflicts c
                   WHERE c.project_id = rep.project_id AND c.report_id = rep.id
                     AND c.stage = 'full_text' AND c.status = 'resolved')
        THEN (SELECT c2.resolution FROM research_conflicts c2
              WHERE c2.project_id = rep.project_id AND c2.report_id = rep.id
                AND c2.stage = 'full_text' AND c2.status = 'resolved'
              ORDER BY c2.resolved_ts DESC LIMIT 1)
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = rep.project_id AND d.report_id = rep.id
                         AND d.stage = 'full_text')
        THEN 'unscreened'
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = rep.project_id AND d.report_id = rep.id
                         AND d.stage = 'full_text' AND d.decision != 'include')
        THEN 'include'
      WHEN NOT EXISTS (SELECT 1 FROM research_screening_decisions d
                       WHERE d.project_id = rep.project_id AND d.report_id = rep.id
                         AND d.stage = 'full_text' AND d.decision != 'exclude')
        THEN 'exclude'
      ELSE 'pending'
    END AS outcome
  FROM research_reports rep
)
SELECT
  p.id AS project_id,
  (SELECT COUNT(*) FROM research_records r WHERE r.project_id = p.id)
    AS records_identified,
  (SELECT COUNT(*) FROM research_records r WHERE r.project_id = p.id
     AND r.source IN ('pubmed','europe_pmc','crossref','openalex','semantic_scholar'))
    AS records_from_databases,
  (SELECT COUNT(*) FROM research_records r WHERE r.project_id = p.id
     AND r.source NOT IN ('pubmed','europe_pmc','crossref','openalex','semantic_scholar'))
    AS records_from_other_sources,
  (SELECT COUNT(DISTINCT m.record_id) FROM research_dedup_members m
     JOIN research_dedup_groups g ON g.id = m.group_id
     JOIN research_records r ON r.id = m.record_id
   WHERE r.project_id = p.id AND m.record_id != g.canonical_record_id)
    AS records_duplicates_removed,
  (SELECT COUNT(*) FROM ta WHERE ta.project_id = p.id AND ta.outcome != 'unscreened')
    AS records_screened,
  (SELECT COUNT(*) FROM ta WHERE ta.project_id = p.id AND ta.outcome = 'exclude')
    AS records_excluded,
  (SELECT COUNT(*) FROM research_reports rep WHERE rep.project_id = p.id)
    AS reports_sought,
  (SELECT COUNT(*) FROM research_reports rep WHERE rep.project_id = p.id
     AND rep.status = 'not_retrieved')
    AS reports_not_retrieved,
  (SELECT COUNT(*) FROM ft WHERE ft.project_id = p.id AND ft.outcome != 'unscreened')
    AS reports_assessed,
  (SELECT COUNT(*) FROM ft WHERE ft.project_id = p.id AND ft.outcome = 'exclude')
    AS reports_excluded,
  (SELECT COUNT(*) FROM ft WHERE ft.project_id = p.id AND ft.outcome = 'include')
    AS studies_included,
  (SELECT COUNT(*) FROM research_conflicts c WHERE c.project_id = p.id
     AND c.status = 'open')
    AS conflicts_open
FROM research_projects p;

PRAGMA foreign_keys = ON;
