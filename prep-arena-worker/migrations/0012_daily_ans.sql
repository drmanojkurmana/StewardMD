-- The Daily (owner 2026-12-13): a daily entry keeps its picks, one per drawn item in draw order (-1 blank), as JSON,
-- so the result after 23:00 IST can name the most-missed questions. No question text and no PHI.
ALTER TABLE arena_entries ADD COLUMN ans TEXT;
