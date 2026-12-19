# Appearance / Graphite dark mode

## September 2026 selection

The user updated the selection to Black: a pure black canvas with near-black raised surfaces and mint interaction accents. `graphite-dark.css` is a late, additive theme layer. Light mode remains controlled by the existing theme definitions.

- Base background `#000000`, raised surface `#0c0c0e`, inset surface `#161618`, border `#303034`.
- Text `#f4f4f5` / secondary `#a6a6ad`; primary text contrast against the base is greater than 7:1.
- Interaction accent: deep Clinical Tools sphere green (`#2f9184` / `#12564a` / `#06231e` via `--sphere-*`) in default dark; a saved accent theme keeps its own accent in dark mode (graphite layer enforces neutral surfaces only). No neon green anywhere. Clinical red, orange, yellow and green ramps remain defined by the existing clinical tokens.
- The layer remaps base, v3 and RDS tokens and the local tokens used by Home, More/Settings, MaiK, SKNX, FollowCare, antibiotic decisions, electrolytes, case sharing, onboarding, email authentication, NMC and voice sheets. It also neutralises the SURGX dark hero and FollowCare AI surfaces that previously hard-coded blue dark backgrounds.
- Dark surfaces remain black when a saved accent-theme preference is present. Light appearance themes are unchanged.

## Verification

`node test/run-graphite-dark-ui.mjs` verifies light isolation, base/v3/RDS tokens, all six saved accent-theme variants, clinical status colors, contrast, Settings, Knowledge Library, clinical reasoning and SKNX. It produces phone screenshots in `/tmp/stewardmd-graphite/`.

`test/run-more-sheet.mjs` expects the Graphite panel color for the More sheet.

## Readability fixes (owner 2026-12-16, end of appearance.css)
- `#maikSheet` is solid `--mk-bg` in every appearance: the 60% glass let the home screen show through on the phone.
  The aurora and the cards inside it keep their glass.
- KardiQ X `.kx-dc-card` (ECG of the Day) text uses `--kx-text` in glass themes (it was white on near-white).
- KardiQ analysis and ThoreX processing screens are dark-designed (white h1): their root and top bar stay `#0d1922`.
- Audit method: scan appearance.css glass selectors against base rules that set white text or dark backgrounds.
- Sheets and pop-up dialogs are solid where the phone cannot blur (owner 2026-12-19, Android, section 5; his pick
  "B": glass where the phone can blur, solid where it can't): `.hv-sheet`, `.rds-sheet`, `.rds-dialog`, Settings
  `.sw-sheet` and confirm box, `.ml-sheet`, `#smdAfSheet` dialog, the KardiQ X and ThoreX permission sheets and the
  KardiQ PDF card. Scoped to `html.smd-noblur` (set by `fastup-blur.js` on Android, low-memory phones and Reduce
  Transparency) plus an `@supports not (backdrop-filter)` copy, in every appearance including Standard. Where the
  blur works (iPhone, iPad) sheets keep their glass, including home.js "Sheets v4" liquid glass (sheetui3). The glass
  relied on the blur; fastup-blur turns it off on Android but only makes a plain rgba `background-color` solid, so a
  gradient or color-mix background stayed see-through and Home's Clinical Tools text showed under the Drugs &
  Interactions rows. Check: `test/run-solid-sheets-ui.mjs` (workflow `solid-sheets-ui.yml`, phone as Android +
  iPad as iOS, light + dark; checks solid with smd-noblur and glass without) and `test/solid-sheets.test.mjs`.
- `.hrf-greet-note` (the small line under "Dr <name>") sets `letter-spacing:0`: it inherited -0.48px from
  `.rnav-hi` (24px at -.02em), which squeezed the 12.5px note.
