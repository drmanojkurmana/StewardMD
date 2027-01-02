---
tags: [module, clinic, emr, security]
flag: smd_personal_clinic
default: ON (audit P1 fix ships ON; toggleable via localStorage smd_personal_clinic="0")
status: built (P0 encryption, verifier, atomic migration, encrypted backups, unlock/setup UI, OPD Queue & NFC unlock wiring)
---
# Personal Clinic (My Clinic)

On-device EMR for solo/personal clinics (`window.SMD_CLINIC` in `personal-clinic.js`), reusing `opd-emr.js` via `openProfile({ source: "local", localStore })`. All patient records, consults, investigations, prescriptions, and backups are AES-256-GCM encrypted at rest on the device.

## Flag + default
- `smd_personal_clinic` (`localStorage.smd_personal_clinic`): defaults **ON** (`!== "0"`). Setting `"0"` disables opening `#smdClinic`.
- Owner-approved P1 audit fix (2026-12-12): encryption at rest, PBKDF2 verifier, crash-safe migration, and encrypted `.smdbak` exports ship ON.

## Files
- `personal-clinic.js`:
  - **Key & verifier**: PBKDF2-SHA256 (`200,000` iterations, random 16-byte salt, constant-time compare) verifier in `stewardmd.clinic.verifier`. Never stores plaintext passcodes in `localStorage` (`stewardmd.clinic.pw` is migrated and deleted).
  - **At-rest encryption**: WebCrypto AES-256-GCM (`12`-byte random IV + AAD `"patients"` / `"p:<id>"`) storing `stewardmd.clinic.enc.patients` and `stewardmd.clinic.enc.p.<id>`. Key comes from the user's clinic passcode (PBKDF2-SHA256, 200k) or, on native Capacitor when no passcode is set yet, `Capacitor.Plugins.SecureStoragePlugin` (`smd_clinic_key`). Fails closed when locked or WebCrypto is unavailable.
  - **Migration (`migratePlaintext` / `init`)**: reads legacy `stewardmd.clinic.patients`, `stewardmd.clinic.p.*`, and `stewardmd.clinic.pw`, writes encrypted records, reads back and decrypts every record to verify deep equality before deleting plaintext keys.
  - **Backups**: `backup()` / `exportBackup()` export AES-256-GCM encrypted `.smdbak` envelopes (`{ smd_enc: 1, version: 1, app: "StewardMD My Clinic", alg: "AES-GCM", kdf: "PBKDF2-SHA256", iter: 200000, ... }`), rejecting KDF downgrades (`iter < 200000`) and unknown versions. `importBackup()` accepts both `.smdbak` (failing cleanly on wrong passcode) and legacy plaintext `.json` backups (encrypting imported records at rest).
  - **UI (`#smdClinic`)**: Setup Clinic Passcode (with 12-char confirmation, migration warning, and `.smdbak` restore-on-setup), Unlock Clinic, Patient List (with Lock + Backup & Sync controls), New Patient, and Backup & Sync (passcode change, `.smdbak` export/import, legacy `.json` import, Google Drive sync/restore). Follows `#071318 / #0D1D23 / #42CDB5` dark tokens, 44px+ tap targets, 16px inputs, and `aria-invalid` / `aria-describedby` error feedback.
- Wiring:
  - `queue.js`: `opdClinic()`, `openTicketEmr()`, and `storageSyncNow()` handle `SMD_CLINIC.needsUnlock()` via `init()` and `open({ afterUnlock, closeOnUnlock: true })`.
  - `index.html`: NFC scan path (`onNfcUhid`) checks `C.needsUnlock()` and unlocks before checking local clinic patients; `?v=` bumped on `personal-clinic.js` (`gold6-pm1-wa1-p1clinic1`) and `queue.js` (`...-p1clinic1`).
  - `sw.js`: `CACHE` bumped (`...-p1clinic1`).

## How to test
- Unit tests:
  `node --test --experimental-test-module-mocks --experimental-sqlite test/personal-clinic.test.mjs test/personal-clinic-crypto.test.mjs test/personal-clinic-ui-wiring.test.mjs test/queue-clinic-emr-route.test.mjs test/queue-patient-key.test.mjs test/queue-q2-render.test.mjs test/washare-phase2.test.mjs`
- Headless browser UI harness (390x844 light & dark, migration, setup validation, lock/unlock, wrong passcode, new patient handoff, encrypted `.smdbak` & legacy `.json` backup/import, passcode rotation, 44px targets, 16px inputs):
  `node test/run-personal-clinic-ui.mjs`

## Open owner decisions
- None blocking; confirm whether native Keychain-only auto-unlock (when no clinic passcode has been set yet) should also require biometric/passcode prompt in a future hardening pass.
