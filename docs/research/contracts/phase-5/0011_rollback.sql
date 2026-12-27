-- Rollback for 0011_research_pdf_cache.sql.
-- Dropping the table loses the cached-PDF index only; the PDF objects stay in
-- RESEARCH_R2 and the ladder simply re-downloads into a fresh row.
DROP INDEX IF EXISTS idx_research_pdf_cache_project_doi;
DROP TABLE IF EXISTS research_pdf_cache;
