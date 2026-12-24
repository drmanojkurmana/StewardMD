---
tags: [module, offline, ui]
---
# Duty Pack

One-tap offline preparation and strict cache verification for hospital basements, PHCs, and zero-signal clinics.

## Flag and default

- **Client flag:** `smd_duty_pack` in `dutypack-flags.js` (`window.SMD_DUTYPACK_FLAGS`), **default OFF**.
- **Overrides:** `?dutypack=1` / `?dutypack=0`, or `localStorage.setItem("smd_duty_pack", "1")`.
- When OFF, no Home status pill is rendered and no background verification or fetches occur.

## Files

- `dutypack-flags.js` — feature flag registry (`window.SMD_DUTYPACK_FLAGS`).
- `dutypack-core.js` — pure manifest builder (`buildManifest`, 7 packs), PrepNucleus due-card extractor (`extractPrepDue`, `buildPrepModuleSubjectMap`; kept exported, no longer used by the manifest), strict readiness calculator (`computeReadiness`), and failure formatter (`formatFailureReport`). Dual export for browser + `node:test`.
- `dutypack-engine.js` — resumable bounded-concurrency downloader and strict readback verifier (`window.SMD_DUTYPACK_ENGINE`). Caches into CacheStorage `"smd-dutypack-v1"` (while also recognizing existing `sw.js` caches) and IndexedDB `"prep-bank"` (`files` store). Reads back every response via `.arrayBuffer()`, checks `byteLength > 0`, JSON parse, gzip decompression + JSON parse, non-HTML script check, or SMDE1 header check. Never auto-downloads multi-GB MaiK models (`maik_model` is read-only status check).
- `dutypack-ui.js` & `dutypack-ui.css` — Home status pill (`Ready offline` / `Partly ready` / `Not ready`) and bottom sheet listing all 7 packs, byte progress, pause/resume/retry, exact failed item report, and a Wi-Fi warning + `Open model downloads` link into Settings (`AI & voice` > `MaiK · Answers`).
- `sw.js` — `swStaleCaches` preserves `"smd-dutypack-v1"` across app-shell cache upgrades.
- `index.html` — loads `dutypack-flags.js`, `dutypack-core.js`, `dutypack-engine.js`, `dutypack-ui.css`, `dutypack-ui.js`.

## Packs covered

1. **Drug index and dose rules** (`dose-calc.js`, `offline-clinical.js`)
2. **Antibiogram data** (`antibiogram-store.js`)
3. **Calculators and step working** (`calculators.js`, `calculators-how.js`, `calculators-ext.js`)
4. **ICD local index** (`icd.js`)
5. **KB and Knowledge Library** (`kb-loader.js`, `steward-ai.browser.js`, `kb-v2-loader.js`)
6. **Clinical Protocols** (`kb-protocols.js`)
7. **On-device MaiK model** (`maik-models.js` — read-only status, Wi-Fi warning, links to Settings model downloads; never auto-downloaded)

## PrepNucleus removed (2026-12-23)

Owner: "Remove prepnucleus from offline". The PrepNucleus pack (taxonomy, cross-list, bank manifest, flashcard index,
due question packs) is gone from `buildManifest`, and the engine no longer fetches `/prep/taxonomy.json`. On upgrade the
engine drops saved `/prep/` and `/api/prep/` failures from `smd_dutypack_state_v1`, and once (marker
`smd_dutypack_prep_purged_v1`) deletes PrepNucleus copies from the `smd-dutypack-v1` cache. PrepNucleus's own stores
(IndexedDB `prep-bank`, sw.js caches) are never touched, so PrepNucleus online works as before. Pictures:
`test/run-dutypack-shots.mjs` (workflow `dutypack-ui.yml`, phone and iPad, light and dark, before/after).

## How to test

```sh
node --check dutypack-flags.js dutypack-core.js dutypack-engine.js dutypack-ui.js sw.js
node --test --experimental-test-module-mocks --experimental-sqlite test/dutypack-core.test.mjs test/dutypack-engine.test.mjs test/sw-activate.test.mjs
node test/run-dutypack-ui.mjs
node test/run-dutypack-shots.mjs
```

## Open owner decisions

1. When to flip `smd_duty_pack` default from `false` to `true` after device testing in Capacitor iOS/Android.
2. Whether to add a periodic background freshness reminder when cached bundles are older than N days.
