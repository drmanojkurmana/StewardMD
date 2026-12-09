---
tags: [module, notifications, clinical]
status: built behind smd_digest (default OFF); unit + headless Chrome CDP verified
flag: smd_digest (default OFF; ?digest=1 query alias)
---
# Morning rounds and night-duty digest

Twice-daily opt-in local reminder (default `07:30` and `20:00` local time) built entirely on-device from the clinician's own StewardMD stores, paired with an in-app **Today Digest** sheet.

## Privacy and clinical safety invariant
- Notification titles, bodies, and the Today Digest sheet contain **counts, module names, and a static general clinical pearl only**.
- Patient names, MRNs, UHIDs, bed numbers, phone numbers, and diagnoses are never included or read into notification text (`containsPotentialPhi` / `safePearlText` enforce this).
- No em-dash or en-dash in any user-facing text.

## Key files
- `digest-flags.js` (`SMD_DIGEST_FLAGS`): `smd_digest` boolean flag, default OFF (`?digest=1` / `localStorage.smd_digest`).
- `digest.js` (`SMD_DIGEST`):
  - Pure DST-safe and DST-free IST timezone scheduling (`parseTime`, `nextOccurrence`, `buildSchedule`, `dayNum`, `ymd`).
  - On-device data connectors:
    - **ICU**: `ICU.digestCounts()` in `icu.js` (falls back to `stewardmd_icu_patients:<owner>` + `stewardmd_icu_state:<owner>`).
    - **FollowCare**: `FollowCare._api.episodes()` red-flag and review-pending counts (`countFollowCareEpisodes`).
    - **PrepNucleus**: `smd_prep_v1` FSRS due-today count (`countPrepFromStorage`) plus daily pearl (`todaysPearl`).
    - **Colleagues**: `SMD_SHARE.handoversWaiting()` in `kits-share.js` (`countColleaguesHandovers`).
  - Native scheduler via `@capacitor/local-notifications` (`Capacitor.Plugins.LocalNotifications`, already in `package.json`), IDs `2147483201` (morning) and `2147483202` (evening), tapping routes `extra.route = "digest"` with `extra.slot`.
- `digest-ui.js` (`SMD_DIGEST_UI`) & `digest-ui.css`:
  - Preferences card in `sidebar-redesign.js`: master toggle, morning/evening `<input type="time">`, 4 section toggles (ICU, FollowCare, PrepNucleus, Colleagues), and **Preview today's digest** button.
  - Today Digest modal sheet (`#dgSheet`, `SMD_DIGEST_UI.openSheet(opts)`): Morning rounds / Night duty switcher, tappable module rows routing via `SMD_openRoute`, daily pearl, loading/empty/all-off states.
- `native-push.js` & `home.js`: `localNotificationActionPerformed` forwards `extra.slot` to `SMD_openRoute("digest", opts)`; `SMD_openRoute` opens `#dgSheet` and maps `colleagues` -> `kxinbox`.

## How to test
- Unit tests (flag, ES5, IST/UTC/Tokyo/US-DST scheduling, data readers, PHI-free builder, mocked LocalNotifications):
  ```sh
  node --test --experimental-test-module-mocks --experimental-sqlite test/digest.test.mjs test/sw-activate.test.mjs test/no-ui-emoji.test.mjs
  ```
- Real-browser Chrome CDP UI test (flag-off inertness, light & dark modes, 390px/375px/667x375 landscape, 44px+ tap targets, PHI-free DOM, deep-link routing, reduced motion):
  ```sh
  node test/run-digest-ui.mjs
  ```

## Open owner decisions
- Flip `smd_digest` default from `false` to `true` in `digest-flags.js` when ready to roll out to clinicians.
- Physical iOS/Android device verification of `@capacitor/local-notifications` delivery at `07:30` / `20:00` after `npm run build:www` + `npx cap sync` + native rebuild.
