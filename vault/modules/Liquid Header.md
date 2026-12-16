---
tags: [module, ui, motion, prep]
status: BUILT on PrepNucleus home (unit-tested; NOT yet seen on a phone or in a browser - no browser could be installed in the build session). Frame rate unmeasured until test/run-liquid-header-fps.mjs is run on a phone.
flag: localStorage smd_liquid_header = "0" turns it off (default ON). Off, or the files missing, or prep-plan.js missing: home draws exactly as before.
---
# Liquid Header (melting header)

Owner, 2026-12-16: a large header (title, day strip, dark summary card) whose dark card MELTS as the list sheet rises
over it, while the title and the strip morph into a compact pinned bar; scrolling back re-forms it. Then "Apply this type
of UI transitions all over the APP". He picked PrepNucleus Today's plan as the first screen.

## Files
- `liquid-header.js` - the engine, `window.SMD_LIQUID`: `attach({ scroller, bar, morphs, hero, sheet })`. Pure maths
  (`melt`, `morphAt`, `ease`, `progress`, `settleTarget`, `TUNE`) load under node. `SMD_LIQUID.bench()` measures frame
  times on the device.
- `liquid-header.css` - generic `lqh-*` rules, then the PrepNucleus layout (`.pn-root` scoped). Sizes must agree with
  prep-lqh.js (`--lqh-ts` 0.567 title scale, `--lqh-ss` 0.8 strip scale, strip 56px).
- `prep-lqh.js` - `window.PREP_LQH`: the PrepNucleus adapter (bar markup, week strip, Today's plan card, tap starts the
  plan's "Up next" row, MutationObserver on `#pnPlanList` keeps the card in step).
- `prep.js` renderHome: 3 hook lines (`LQ.bar`, `LQ.head` + `.lqh-sheet` wrapper, `LQ.mounted`).
- index.html loads all three (not prep-loader.js).
- Tests: `test/liquid-header.test.mjs` (in `npm test`); `test/run-liquid-header-fps.mjs` (on a phone, iOS CDP).

## How it works
- Scroll-driven: every frame is a pure function of scrollTop, so reversal mid-gesture cannot jump. p = scrollTop /
  range (range = sheet top minus compact bar bottom, held to 140-200 px); u = melt progress (sheet top minus card top).
- Spring settle (smd-spring.js, stiffness 300, damping 32) 110 ms after the scroll goes quiet with no finger down, to
  the nearer end or the flick's end. Touch, wheel, key or pointer stops it.
- Goo: SVG `feGaussianBlur` (8) + `feColorMatrix` alpha x20 - 8, one rounded rect + up to 16 circles, only their
  `transform` attribute changes. Drawn at half size (`TUNE.goo.res`) and scaled up to cut filter cost. Drops under
  ~1.2 x blur radius do not show, and shapes join while closer than ~2 x blur: choreography sizes follow that.
- Morph, not swap: the bar is laid out in its COMPACT form; the title (laid out at 30px, scaled to 0.567), subtitle and
  strip are translated/scaled out to placeholders in the scroller (FLIP). Measured with offsetLeft/Top, not
  getBoundingClientRect, because prep-motion.js slides the bar title and body on push/pop.
- The card is `position: sticky` at its own offset, so it stays put while the sheet (z above) covers it.
- Each screen keeps its OWN style (owner 2026-12-16: "Use existing logos and style ... for other modules also"). On
  PrepNucleus the card is its Prussian moment surface (`--pn-hero`, `--pn-hero-ink/-mut/-acc/-line`, `--pn-r-hero`,
  `--pn-sh-hero`), the figure uses `.pl-num`/`.pl-k`/`.pl-hl` from prep-plan.css, the ring holds the amber mark
  (`prep/art/logo-mark-amber-96.webp`), today's day uses `--pn-sel-*`, the title keeps the bar's mark at 42 px (24 px
  once scaled into the bar). The engine reads the card's CSS border-radius for the goo, so a module's own radius carries
  over. A new screen's adapter should only use that module's tokens and logo files.
- Reduced motion: no goo, no settle; the card cross-fades, the header still collapses with the finger.
- prep.js repaints home in place (patchHtml): it strips inline styles and classes, so `mounted()` re-measures after
  every paint; the goo SVG carries `__pnKeep` so the patch leaves it.

## Gotchas
- prep.css loads after liquid-header.css and its `.pn-tided` / `.pn-scr` rules restyle the bar on scroll: the bar
  overrides use `!important` (background, backdrop-filter, shadow, transition, title size).
- large-title.js scans scrollers for an `h1` near the top; the placeholders are spans, so it ignores this screen.
- The SVG filter is the one real cost (CPU raster in WebKit). If a phone drops frames, lower `TUNE.goo.res` (0.35) or
  the blur, before anything else.

## Rollout list (owner order after PrepNucleus)
PG Logbook home (week strip + "12 of 20 weeks logged"), OPD Queue (flag off by default), Ward patient list, My Clinic,
ResearchMD projects, Home Today last (other work there).
