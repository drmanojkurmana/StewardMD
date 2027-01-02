---
tags: [module, education, compliance]
flag: smd_cme
default: OFF
status: built behind flag (default OFF); council requirements table marked ai_drafted pending clinician verification
---
# CME Credits

CME/CPD credit tracker for doctors logging activities and tracking renewal progress toward their State Medical Council requirement.

## Flag + default
- `smd_cme` (`cme-flags.js`): **OFF by default** (`false`). `?cme=1` or `localStorage.smd_cme="1"` enables on a device; `?cme=0` forces off.
- When OFF: `cme.js` `open()` / `boot()` are complete no-ops (`#cmeRoot` is never created, `data/cme/councils.json` is never fetched), `home.js` hides the Home tile (`data-act="cme"`), More-menu row, and Profile `stateCouncil` row, and `bulletins.js` omits the `"Log CME credit"` button.

## Files
- `cme-flags.js`: flag registry (`smd_cme`, query alias `cme`, ES5 IIFE).
- `data/cme/councils.json`: 31 State Medical Councils + NMC baseline (`hoursRequired`, `cycleYears`, `unit`, `notes`, `https://` `sourceUrl`, `review: "ai_drafted"` on every row) plus default CME categories. Copied to `www/data/cme/` by `scripts/build-www.sh`.
- `cme-model.js`: pure ES5 domain logic (`computeCycle`, `summarizeCycle`, `summarizeByCycle`, `validateEntry`, `buildExportPayload`, `parseImportPayload`, `mergeImport`, `buildSummaryHtml`, `isUnreviewed`, `findCouncil`, `resolveCouncil`).
- `cme-store.js`: device-local, account-scoped, fail-closed AES-256-GCM store (`SMD_CLINIC_CRYPTO` + PBKDF2-SHA256 200k). Entries and cycle profile live in `localStorage` (`smd_cme_data_<uid>`), certificate photos/PDFs (up to 5 MB) in IndexedDB (`smd_cme_files` / `certs`). Wipes on sign-out. Supports JSON and password-encrypted `.smdcmebk` backup round trips. Nothing is uploaded automatically.
- `cme.css`, `cme-screens.js`, `cme.js`: `#cmeRoot` overlay with SVG progress ring, deadline status, `'Requirement to be confirmed'` note with source link while `review === "ai_drafted"`, cycle tabs/history, category breakdown, add/edit/delete activity form, certificate attachment & viewer, State Medical Council + cycle picker, summary PDF export (`SMD_NATIVE.sharePdfFromHtml` / `SMD_PDF.fromHtml` / print fallback), JSON & `.smdcmebk` import/export UI, and optional activity hooks.
- Wiring: `index.html` (`cme.css?v=cme2`, `cme-*.js?v=cme1`), `sw.js`, `home.js` (Home tile, More item, Profile `stateCouncil` row/picker), `tool-groups.js` (`doctor` & `none` starter/group entries), `bulletins.js` (`data-cme-bulletin` one-tap button), `clinix-screens.js` (`smd:clinix-completed` event), `functions/api/auth/[[path]].js` (`stateCouncil` in `MY_FIELDS` / `SAVE_FIELDS`).

## How to test
- Unit tests: `node --test --experimental-test-module-mocks --experimental-sqlite test/cme.test.mjs test/tool-groups.test.mjs test/home-tabs.test.mjs test/auth-my-profile.test.mjs test/auth-save-profile.test.mjs test/bulletins.test.mjs`
- Headless browser UI harness (390px light & dark, WCAG AA contrast, 44px tap targets, flag OFF/ON, council picker, encrypted attachment, PDF HTML, JSON & `.smdcmebk` round trip, CliniX/Bulletin hooks, Profile row): `node test/run-cme-ui.mjs`
- Manual in the app: launch with `?cme=1` (or toggle `smd_cme` = `"1"` in localStorage), tap **CME Credits** on Home or More.

## Open owner decisions
1. **Council requirements sign-off:** all 31 rows in `data/cme/councils.json` currently carry `review: "ai_drafted"` and show `'Requirement to be confirmed'` in the UI and summary PDF until a clinician verifies each state council's hours, cycle years, and official URL and updates `review` to `"approved"`.
2. **Release gating:** `smd_cme` defaults `false`; decide when to flip the default ON for doctors after council table review.
