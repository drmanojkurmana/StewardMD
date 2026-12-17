-- Imported MCQ modules (prep-import.js, ids imp_<sha12>) sync to the account like generated decks, within a budget
-- (functions/api/prep/decks, owner 2026-12-07): at most 500 imported questions uploaded per calendar month (IST) and at
-- most 500 held in the account; a new import pushes the oldest imported decks out of the account (never off a phone).
-- n = question count the client declares (the blob is encrypted), created_at = the deck's own creation time,
-- gone = 1 for a deck pushed out (blob emptied, the row kept so the same deck is not uploaded again).
ALTER TABLE prep_decks ADD COLUMN n INTEGER NOT NULL DEFAULT 0;
ALTER TABLE prep_decks ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE prep_decks ADD COLUMN gone INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS prep_deck_month (
  uh TEXT NOT NULL,
  ym TEXT NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (uh, ym)
);
