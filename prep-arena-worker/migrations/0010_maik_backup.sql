-- MaiK history backup (functions/api/maik/backup, client maik-backup.js). Opt-in, off by default. One row per user.
-- uh = hex sha256("maik-backup|" + uid); the uid is never stored. blob = AES-GCM ciphertext of the latest 10 MaiK
-- conversations; salt = per-user random 32 bytes (HKDF salt); ver = compare-and-set version (ETag).
-- The endpoint also runs this CREATE itself (IF NOT EXISTS), so it works before the migration is applied.
CREATE TABLE IF NOT EXISTS maik_backup (
  uh TEXT PRIMARY KEY,
  salt BLOB NOT NULL,
  ver INTEGER NOT NULL DEFAULT 0,
  blob BLOB,
  updated_at INTEGER
);
