---
tags: [module, settings, ui]
---
# Settings

Settings has a scoped presentation refresh that preserves StewardMD’s existing theme, fonts, teal accent, saved preferences and clinical behavior. It does not introduce a new global design system.

## Settings v2 (2026-12-16, owner review) - Apple-style drill-down

Owner: "Fix settings page and sidebar. Keep apple design like structure for settings." Flag `smd_settings_v2`,
**default ON**; set it to `0` to get the older one-scroll page back (everything below this section).

- Built in `sidebar-redesign.js` (`openSettingsV2`, `V2PAGES`, `v2row`/`v2toggle`/`v2group`); styled by `settings-v2.css`
  (loaded after `settings-ui.css`). Shell `#sbrSettings.sv2` with `data-settings-ui="v2"`, so the legacy enhancer's
  frosted rules can't apply. All surfaces opaque (light #f2f2f7 / dark #000, cards #fff / #1c1c1e).
- Root page: profile card (full name + email, wraps), grouped inset lists. Drill-down pages: Notifications, General,
  Safety and clinical, MaiK answers, Image engine, Voice models, Subscription, Software update, About and legal, Admin tools.
  Appearance, Apple Watch, Wear OS, AI usage, Invite still open their own screens (PUSH map).
- Page stack: `v2push`/`v2pop`; the page underneath slides to -30% and is dimmed, never shown through. Edge swipe back
  works through `pushedTop` (v2 branch).
- Search is a sticky box at the top of the root page (`.sv2-search`), not a floating bar. It searches a static index, so it
  finds settings on pages that are not built yet.
- One row: icon tile, title, value or badge on the right, chevron or switch. Values: theme name, notifications (phone only,
  from SMD_pushDiagnostics), watch status + last sync (SMD_APPLE_WATCH), version, safety "All on" / "N off".
- Clinical safety group (`.sv2-risk`): safety, GHIS ward sync, My Clinic. Turning one OFF asks first (`v2confirm`,
  Cancel focused). What each switch does is unchanged.
- Admin: one "Admin tools" row in its own group, only when `isOwner()` (= `SMD_isOwner`, signed-in email on the owner
  list, mirrored by `functions/_adminauth.js`). The server checks every admin call again.
- Sidebar (same flag): one inset list (Specialty, Guidelines, Help, App tour, Settings). Account, help and legal rows
  moved into Settings. The drawer is opaque (no glass). The account card has no Sign out button (Sign out is in Profile).
- Browser check: `test/run-settings-v2-ui.mjs` (4 sizes x light/dark, opaque, no cut text, admin hidden, confirm).
  The older UI scripts that open Settings (`run-settings-push-ui`, `run-settings-ota`, etc.) drive the legacy layout;
  run them with `smd_settings_v2=0` or teach them the drill-down pages.

## Architecture and rollback

- `sidebar-redesign.js` remains the Settings and Experimental page builder and action/toggle owner (`SMD_openSettings`, `SMD_openExperimental`, `SMD_SETTINGS_INDEX`).
- `settings-ui.js` exports `SMD_SETTINGS_UI.enhance(root)` and `enabled()`. It rearranges existing control nodes after page construction, before module wiring, without cloning controls or replacing persistence handlers.
- `settings-ui.css` styles enhanced overlays and the Display sheet; `index.html` loads it and the enhancer before `sidebar-redesign.js`.
- `home.js` retains Display & Accessibility settings, persistence, reset and application to the app.

The local-storage flag `smd_settings_redesign` is **default ON**. Set it to the string `0` and reopen Settings (or reload) to disable the enhancement; remove the key to restore the default. This is a presentation kill switch, not a rollback of all surrounding navigation fixes.

## Grouping and discovery

Existing sections become labeled groups with an All/category selector. AI model rows move into **AI & voice** and use native `details` disclosures. Experimental’s duplicate quick toggles are removed from the enhanced main page; its dedicated page keeps the canonical controls and access notices.

Search matches whole sections, including model text, indexed Experimental feature names and Display keywords. A match reveals the section and opens its disclosures. Clearing search restores their previous open state; selecting a category clears the query. Results are announced through a polite status region, including an explicit empty state. Category/query state survives reconstruction during the current page session; it is not saved as a user preference.

Display keeps common controls visible and puts MaiK background/motion controls in a disclosure. Selected Display options expose `aria-pressed`. Layout retains saved theme/font choices, wraps option groups, provides visible focus treatment, respects reduced motion and includes bottom safe-area padding.

## Navigation and focus

Settings and Experimental expose dialog labels, focus their Back control, wrap keyboard Tab navigation and support Escape. Escape in a nonempty search first clears the query. Closing Experimental restores its connected opener; closing Settings restores its opener or the Home menu fallback.

Display opened from Settings receives an `onClose` callback and a **Back to Settings** control. Closing the sheet recreates Settings with its retained category/query. Display opened independently uses **Done**. Other destinations continue through their existing module navigation; this refresh does not add a universal return stack.

## Preserved ownership

The original builders and modules still own saved keys/defaults, model selection/download logic, notification permissions, OTA actions, native companion behavior, authentication, owner-only rows and experimental access gates. Clinical draft notices and reload requirements remain part of those controls. Search only indexes navigation text; it does not grant feature access or change clinical content. See [[OTA Updates]], [[Push]], [[Flags]] and [[AI Control Center]].

## Verification and platform limits

Run from the repository root:

```sh
node --check settings-ui.js
node --check sidebar-redesign.js
node --check home.js
node test/run-settings-ota.mjs
node test/run-display-scale.mjs
node test/watch-settings.test.mjs
node test/image-engine-local.test.mjs
```

The browser harnesses require Chrome and a Node runtime with global WebSocket support; they start their local server when needed. Record the actual pass/fail results in the delivery report rather than interpreting this command list as a completed test run.

The existing `test/run-graphite-dark-ui.mjs` harness has a syntax issue that prevents its intended check; its failure is not evidence of a Settings rendering regression. Browser inspection cannot establish native permission prompts, haptic output, Apple Watch/Wear OS pairing, on-device model execution or native update behavior. No physical native-device testing was performed for this refresh; those platform paths retain their existing implementation and require device verification separately.

## iPad split view (2026-11-04)
`ipad-account.css` (only on `html.smd-tablet`, 700 px and wider) gives Settings 44 px category buttons and, from 960 px
(iPad landscape), the iPadOS split view: search plus the category list in a sticky 280 px sidebar, the selected
category's groups on the right. Same `settings-ui.js` nodes and handlers; CSS only. Experimental keeps its centred column.
Phones and Split View (507 px) are unchanged.

## iPad: Settings v2 split view, floating sidebar, clean header icons (owner 2026-12-16)
Owner sent an iPad screenshot of the home header reading "DarkNotifications mode": the "..." menu's text labels
(`redesign-system.css`, `#homeV2#homeV2#homeV2.rnav .hrf-menu #v4ThemeBtn::before{content:"Dark mode"}`, 4 IDs)
outranked the iPad inline strip (3 IDs) after the 2026-12-12 a11y change removed the old `content:none!important`.
The strip now repeats the same IDs plus `.hrf-inline`, so iPad header icons carry only the empty 44 px hit area;
the phone menu keeps its labels.

Settings v2 on a tablet (`html.smd-tablet`) at 768 px and wider is the iPadOS split view (`sidebar-redesign.js`
`v2applySplit`, `settings-v2.css` `.sv2-split`): the list is a 340 px column (375 px from 1000 px), the chosen page
fills the right pane, General opens first, tapping a row swaps the pane (never stacks), the row is marked
(`.sv2-sel`, `aria-current`), there is no back button and the edge swipe does not pop. Escape closes Settings.
Resizing below 768 px (narrow Split View) goes back to the drill-down. Kill switch: `localStorage smd_settings_split = "0"`.
The legacy split in `ipad-account.css` only applies to the old Settings.

The sidebar drawer on a tablet (700 px and wider) is a floating rounded panel: 360 px, 10 px from the edges, 24 px
corners, 52 px rows, sticky header. Phones keep the 286 px drawer. A pinned always-on sidebar was not done: it
would reflow every screen under it.

Checked by `test/run-ipad-shell-ui.mjs` (workflow `ipad-shell-ui.yml`, with before pictures of main).

## iPad: every row opens beside the list; classic look (owner 2026-12-17)
Owner (iPad screenshot, an arrow from every row into the right pane): "Fix setting page to look classic premium abd
non vibe coded and all should open by side" / "all should open here itself".
- Pane hosting (`sidebar-redesign.js` `paneOn/paneHost/paneRelease/paneClear`, after `v2onResize`): in the split view,
  a row that opens another module's page (Profile, Appearance, Apple Watch, Experimental, AI usage, Invite, About >
  Privacy...) no longer covers the screen. Whatever `pushFromSettings`/`raiseNew` or `openExperimentalPage` raises gets
  `.sv2-inpane` and is placed over the right pane (left edge `--sv2-pane-x` = the list's right edge, set on `<html>`);
  `#hvScrim` gets `.sv2-pane-scrim` (invisible, no taps); `setUnder` never steps Settings back. Opened from the list:
  no Back, the row is marked (`ov.__paneSel`); another row closes it (`paneCloseEl`: hvSheet via the scrim,
  Experimental, `SMD_PROFILE_SETUP.close`, else the page's own Close/Back button). Opened from inside a pane page
  (`data-sv2-sub`): keeps Back, which returns to that page. Escape closes the pane page first. Phones unchanged.
  Kill switch: `localStorage smd_settings_pane = "0"`.
- Classic look (`#sbrSettings.sv2-classic`, end of the split section in `settings-v2.css`): the Apple system typeface (SF Pro, set by `settings-ui.css`; the classic sidebar's Manrope was tried and dropped), accent line icons
  with no coloured tiles (red in the safety group), small uppercase group labels, 12 px cards with a hairline, plain
  accent Back chevron, outline Beta pill; on iPad no chevrons in the list and a soft accent tint for the open row (was
  white on solid teal). Kill switch: `localStorage smd_settings_classic = "0"`.
- "Allowed on this phone" says iPad/tablet on a tablet (`v2dev()`); the ward sync and My Clinic notes say "device".
- Checked by `test/run-settings-pane-ui.mjs` (workflow `settings-pane-ui.yml`, before pictures of main, small copies
  printed into the log).

## Home ignores Display size (owner 2026-11-11)
Home (`#homeV2`, incl. the StewardMD Pro banner) always draws at the Auto fit size for the device, whatever font size,
preset or density the user picks; every other screen still follows them. `home.js` `homeFitD()` (called from
`zoomNowD`, and on resize) sets `--smd-home-zoom` = Auto fit scale / html zoom and `html[data-home-dens]` = the Auto
fit density; `redesign-system.css` applies `#homeV2{zoom:var(--smd-home-zoom,1)}` and keys the Home density rules on
`html[data-home-dens]` instead of `body.smd-dens-*`. `autoBaseD()` is the side-effect-free Auto fit calculation.
Home never takes Auto fit's small-phone shrink (`homeBaseD`: at least 1.0, never Compact), owner 2026-11-11: the
restart look (0.95 + Compact on a 393 px iPhone) squashed the tiles and banner; 100% + Default is the wanted look.
"Reset to defaults" now runs Auto fit at once (it left 100% and Default density until relaunch).
Audit note: outside Home, Density only changes Settings rows (`settings-ui.css`), so it does very little on its own.

## Navigation (2026-11-13)
Rows open inside Settings as an iOS push (`PUSH` map, `pushFromSettings` in `sidebar-redesign.js`). The shared `#hvSheet` gets
`sbr-pushed` (parked off the right edge with transitions off, then `.on` slides it in); `#sbrSettings.sbr-under` slides 30% left
and `#sbrDim` dims it. `ensureNav` adds the `.sbr-nav` bar (round Back, centred title) and re-adds it if the sheet re-renders.
Closing the sheet by any route (Back, edge drag, a Done or save inside) is caught by a MutationObserver that slides Settings back
and un-pushes the sheet after the animation. Overlays that are not the sheet (Apple Watch, Mail, Clinic) are raised above
Settings and Settings steps under them; a poll restores it when they close. Gotcha: rows inside the pushed sheet are forced to
`opacity:1` because page-level fade-ins let Settings show through. Test: `test/run-settings-push-ui.mjs`.

## Accessibility P1: 44px targets, switch names (2026-12-12, audit 08-platform); zoom stays locked

**Zoom is LOCKED (owner rule 2026-12-13, PR "no-zoom").** The 2026-12-12 change that unlocked pinch zoom made iOS zoom the
whole app when a search box was focused, and the zoom stayed after closing it (seen in Drugs). The owner ruled that the app must
never zoom or scroll sideways anywhere. `index.html` keeps `maximum-scale=1.0, user-scalable=no` (stops double-tap and input-focus
zoom) and the document-level `gesturestart/gesturechange/gestureend` preventDefault guard (iOS ignores user-scalable=no).
`test/a11y-zoom.test.mjs` and `test/run-a11y-zoom-ui.mjs` now FAIL if either lock is removed. Never unlock zoom for an audit.
Canvas surfaces with their own gestures (Study notebook, ECG/KardiQ, 3D atlas) keep local `touch-action` handling.

Hit areas: shared sub-44px controls keep their visual size and gain an invisible `::before` hit area
in `redesign-system.css` (the 2026-10-12 pattern): header icon buttons (`#themeToggle`,
`.smd-search-btn`, `.sb-menu-btn`, `.my-cases-btn`, `.dx-launch`, `.session-signout`, Home
`.hrf-head .rds-icon-btn` incl. the inline menu button whose `content:none!important` strip was
removed, `.rnav-avatar`), sidebar controls (`.sb-x`, `.smd-sba-btn`, `.sb-foot a`), and pill
switches (`.sbr-sw`, `.smd-nav-sw`, `.hv-tg`, `.bc-sw`, `.mc-switch`, `#cblRoot .cbl-switch`).
`today-history.css` adds a 44px `::before` hit area to `.hrf-date[data-th]` and raises `.th-today`
and `.th-src` to 44px. `settings-ui.css` aligns `.sbr-sw:before` to `inset: -11px -3px` (48x50),
raises `.sbr-xa-btn` to 44px, and adds `min-width: 44px` to `.settings-done`. `sidebar-redesign.js`
sets `min-height: 44px` on `.sbr-row` and `.sbr-xa-btn`. `maik-atmosphere.css` adds a 44px
`::before` hit area on `.mk-atmo-pre-btn`, sizes `.mk-atmo-cpick` to 44x44 (`padding: 11px` keeps
the 22px swatch), and raises `.mk-atmo-ctxt` to 44px tall / 16px font (grid `auto-fit` prevents
clipping). `.app-footer-link` is 44px tall (index base rule + `abx-redesign.css`), 40px buttons in
`redesign-system.css` (`.mlr-*`, `.mc-back`, `.mc-cat`, `.rc-x/.rc-clr`) are 44px, and shared
kit controls in `specialty-kits.css` (`.kit-link`, `.kit-inp` at 16px, `.kit-check`, `.kit-add`,
`.kit-clear`, `.kit-seg`) are 44px.

Names and state: all three Display sheet switches (`#hvAuto`, `#hvHaptics`, `#hvSounds`) render
with `role="switch"`, `aria-checked` and `aria-label`, and `refreshD()` in `home.js` syncs all
three (the sounds switch was missing from the sync loop). All Settings and Experimental `.sbr-sw`
switches carry `role="switch"`, `aria-checked` and `aria-label`. The shake-to-report switch in
`bug-report.js` renders and updates `aria-checked`. `.session-signout` gained `aria-label`.
Not changed: `homeFitD()` Home sizing stays as the owner set it on 2026-11-11 (see above).

Test: `node --test --experimental-test-module-mocks --experimental-sqlite test/a11y-zoom.test.mjs`
(8 pass). Rendered scan: `STRICT=1 node test/run-a11y-zoom-ui.mjs` (390px light + dark: Home,
Sidebar, Settings, Display sheet incl. expanded Aurora controls, Experimental, and Documents
module list + form; 0 sub-44px targets and 0 unlabelled controls).
