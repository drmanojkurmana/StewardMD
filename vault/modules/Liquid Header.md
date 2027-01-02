---
tags: [module, ui, motion, prep]
status: BUILT on PrepNucleus home, added to the screen AS IT IS (unit-tested; NOT yet seen on a phone or in a browser - no browser could be installed in the build session). Frame rate unmeasured until test/run-liquid-header-fps.mjs is run on a phone.
flag: localStorage smd_liquid_header = "0" turns it off (default ON). Off, or the files missing: home behaves exactly as before.
---
# Liquid Header (melting header)

Owner, 2026-12-16: a top section that MELTS as the content scrolls up over it, while the title row turns into a compact
pinned bar; scrolling back re-forms it. Then "Apply this type of UI transitions all over the APP", PrepNucleus first.

**Rule (owner, 2026-12-16 1:05 PM IST): "add this effect to existing screens without changing them".** Nothing is
added to a screen and nothing in it is restyled: no new card, no day strip, no new title size, colour or layout. Only the
scroll behaviour is new. (Two earlier versions on PR 3090 built a new large header and a dark Today's plan card; both
were dropped for this rule.)

## Files
- `liquid-header.js` - the engine, `window.SMD_LIQUID.attach({ scroller, bar, hero, sheet, goo, morphs, heroIn, disc,
  sheetMin })`. Pure maths (`melt` for a card, `meltDisc` for a round surface, `morphAt`, `ease`, `progress`,
  `settleTarget`, `TUNE`) load under node. `SMD_LIQUID.bench()` measures frame times on the device.
- `liquid-header.css` - generic `lqh-*` rules, then the PrepNucleus goo colour. No colour, font, size or spacing of
  its own (a test checks this).
- `prep-lqh.js` - `window.PREP_LQH.mounted(root)`: finds home's own nodes and attaches. Writes no markup except one empty
  `span.lqh-goo` inside the progress ring.
- `prep.js` renderHome: one hook line after paint. Home's markup is untouched.
- index.html loads all three (not prep-loader.js).
- Tests: `test/liquid-header.test.mjs` (in `npm test`); `test/run-liquid-header-fps.mjs` (on a phone, iOS CDP).

## PrepNucleus home
- Hero = `#pnPlanTop` (the progress ring "17/100" and its words, prep-plan.js heroHtml). It is made `position: sticky`
  at its own offset with `z-index: -1` inside the scroller (`isolation: isolate`), so Question of the day and Today's
  plan, which follow it in the flow, scroll up over it.
- What melts: the ring's own frosted disc (prep.css `.pl-orb .pl-ring .rt`, card colour at 55%). The goo is drawn in
  `var(--pn-card)` at opacity .55, so it is the same colour in both themes; while melting (`.lqh-melt`) the disc's own
  fill is set transparent and the goo stands in. At rest the goo is hidden and the screen draws its disc as always.
- Fades early (the first 32% of the melt): the ring's line and arc (svg, opacity only; its own rotate stays), the number,
  the words and the watermark.
- Bar: the same nodes move. The title slides to the middle of the buttons' row (about 8 px) and scales to .94, the exam
  line fades. The bar's frosted background is prep-tide.js's existing `pn-scr`. The bar keeps its height, because
  shrinking it would move the content (a layout change).
- prep-plan.js rewrites `#pnPlanTop` once the lessons are read: a MutationObserver re-attaches to the new nodes.

## Richer motion and clear liquid (owner, 2026-12-16: "More things can move ... more liquidy more transparent liquid")
- Moves (prep-lqh.js `MOVES`, pure and tested; every node returns exactly to rest): the ring sinks 10 pt and shrinks
  to .86 (its own `rotate(-90deg)` kept as `base`), the number sinks 16 pt to .78, the three lines of words drift off
  one after another, the bar's nucleus mark turns 300 degrees, the search icon tilts and the X turns as the bar collapses.
  Icons are moved, not their buttons, so the buttons' own press feedback and 44 pt tap size stay.
- Glass (`attach({ glass: true })`, `liquid-header.js glassFx`, `TUNE.glass`): goo body at 30% of the card colour, a
  1.5 pt rim in `--lqh-rim` (PrepNucleus: its text colour at 26%), a specular highlight (feSpecularLighting, light from
  the top left). The disc's own fill fades with the ring, so the clear liquid shows through as it goes.
- Film (`attach({ film: true })`, `meltDisc(..., wide)`): the goo box is the whole top section; liquid that reaches the
  content's top edge spreads along it as a rippling bead (12 circles) and thins away. It sits on the edge, never over
  the content (tested). Pool raised to 24 circles.
- Cost: glass adds an erode, a blur and a specular pass to the filter. If a phone drops frames, turn `glass` off first.

## How it works
- Scroll-driven: every frame is a pure function of scrollTop, so reversal mid-gesture cannot jump. p = scrollTop /
  range (140-200 px); u = melt progress (content top minus hero top).
- Spring settle (smd-spring.js, stiffness 300, damping 32) 110 ms after the scroll goes quiet with no finger down, to
  the nearer end or the flick's end. Touch, wheel, key or pointer stops it.
- Goo: SVG `feGaussianBlur` (8) + `feColorMatrix` alpha x20 - 8, up to 16 circles, only their `transform` attribute
  changes. Drawn at half size (`TUNE.goo.res`) and scaled up. Drops under ~1.2 x blur radius do not show, and shapes
  join while closer than ~2 x blur.
- meltDisc: the disc sags, a belly slides down toward the rising content, three teardrops pull off it, side drips run,
  the rest drains; nothing falls past the content's top edge (it is hidden under the content anyway).
- Reduced motion: no goo, no settle; the hero cross-fades, the title still moves with the finger.
- prep.js repaints home in place (patchHtml): it strips inline styles and classes, so `mounted()` re-measures after
  every paint; the goo span and SVG carry `__pnKeep` so the patch leaves them.

## Adding it to another screen
Keep the screen as it is. Pick its existing top section as the hero and the node after it as the content; pick the
surface that melts from what is already drawn (a card's own background: `melt`; a round badge or ring: `meltDisc`),
draw the goo in that surface's own colour token, fade the text on it, move the bar's own title. If nothing on the screen
has a visible surface, say so to the owner rather than adding one.

## Gotchas
- large-title.js scans scrollers for an `h1` near the top; home's title is in the bar, outside the scroller.
- The SVG filter is the one real cost (CPU raster in WebKit). If a phone drops frames, lower `TUNE.goo.res` (0.35) or
  the blur, before anything else.

## The content melts at the bar (owner, 2026-12-16: "every above should turn liquid as we swipe up")
- Engine option `cards: { host, items }` (liquid-header.js `meltCards`, pure and tested). A block whose top enters
  the 96 pt band under the pinned bar turns to clear liquid there: its text fades first (a CSS mask on the block,
  clear above 40% of the band, solid again at the band's bottom, so the block below the band reads as always), its
  surface is drawn by a second goo layer (`.lqh-sheet-goo`, placed by the engine in the bar's parent, after the
  scroller: over the content, under the bar, `pointer-events: none`). The liquid stops at the neck line (34% of the
  band) and necks up into a thin pool under the bar; its top edge waves and the necks sway with the scroll position.
  A block with no background of its own (a heading line) only fades.
- PrepNucleus home items (prep-lqh.js `meltItems`): Question of the day, each child of #pnPlanList (and each child
  of `.pl-plan`), then anything else on home. A MutationObserver on the scroller re-measures when the plan or the
  question is redrawn.
- Per frame the content only gets `mask-image` (paint, no layout). The mask clips the block's own shadow while it
  is in the band. Cost to watch on a phone: masks on 1-2 blocks plus a 393 x 132 pt filtered SVG at half resolution.
- The bar is kept above the layer: if its z-index is not above 1 (moving background off), the engine sets 2 inline.

## Other modules (lqh-modules.js, owner 2026-12-16: "Ship it and add this to all supported modules")
**Now (owner 2026-12-16, after updates 988/989): only KardiQ X and ThoreX home screens, plus PrepNucleus (its own
file).** His words: "Delete it", "Whole app", "Except Prepnucleus", "And where ever it suits". Taken off: CliniX ("Remove clinix too"), Home, MaiK, OPD
Queue, Ward list, My Clinic, ResearchMD, PG Logbook, SURGX, SknX, ONCQIS. The notes below describe the mechanism; the
`open`/`busy`/`keep` options are still in the code but no entry uses them now. Do not add screens back unless he asks.
`lqh-modules.js` (`window.SMD_LQH_MODULES`) puts the card melt on other modules' home screens through the engine's
`SMD_LIQUID.content({ scroller, items, top, active })`. No module file is changed and nothing is restyled.
- **How a screen is found:** each module opens as its own overlay with one scrolling panel. A body `childList` observer
  finds the overlay; a `childList` observer on the overlay (subtree, ignoring the engine's own layer) re-measures after
  80 ms and again at 480 ms (entry animations, late images). It is on only while the module's home marker is in the overlay.
- **Covered:** CliniX (`#clinixRoot`, `.cx-hero`), KardiQ X (`#kardioxRoot`, `.kx-landing`), ThoreX (`#thorexRoot`,
  `.tx-landing`), PG Logbook (`#pglogRoot`, home `.pgl-head > .pgl-close:first-child`), SURGX (`#surgxRoot`, `.sgx-hero`),
  SknX (`#sknxRoot`, `.sknx-capture`), ONCQIS (`#smdOncoHome`, `.oh-body`, one screen), My Clinic (`#smdClinic`,
  `.pc-scroll`, home `.pc-top-acts`). `test/lqh-modules.test.mjs` checks every id and marker against the module's code.
- **The band:** starts under the screen's own sticky header (a node in the panel stuck at top 0), else under the status
  bar (`env(safe-area-inset-top)` probe). The liquid layer sits in the panel's parent right after the panel, z-index
  copied from the panel, so the sticky header and later overlays stay above it.
- **At rest nothing is touched:** a module's first block usually sits inside the band, so the band opens with the scroll
  (`B = clamp(firstTop + scrollTop, 2, 96)`) and the liquid grows with it (`meltCards(..., lift 0, grow B / 96)`).
  `scrollTop <= 0` clears every mask. A block wholly above the band gets a fully clear mask (no bar hides it).
- **Blocks:** the panel's children; a plain wrapper (no background, two or more children, taller than 140) is opened up so
  each card, tile and row melts by itself. Sticky, fixed and absolute nodes are skipped. Max 120.
- **Colour:** `--lqh-fill` from the screen's largest mostly-opaque card; falls back to `Canvas`.
- **Off switches:** `smd_liquid_header = "0"` (everything), `smd_liquid_<key> = "0"` per module
  (clinix, kardiox, thorex, pglog, surgx, sknx, oncqis, clinic).
- **Added after "Do and ship all" (2026-12-16):** Home (`#homeV2`, `.v3-main`, on while `.on`, off while tiles are
  rearranged: `.reordering`), OPD Queue (`#smdQueue`, `.q-canvas`, on while `.on`; it repaints its whole screen every
  8 s, so the overlay observer takes the new panel in the same microtask, before paint), Ward list (`#ghisPanel`,
  `#ghisWard`, on while `.open`), ResearchMD (`#researchMD`, `.rmd-shell-body`, projects list only: `.rmd-shell-brand`).
  Off keys: home, opd, ward, research. Only PrepNucleus stays out of this file (it has prep-lqh.js).
- **MaiK: removed (owner 2026-12-16, after OTA 989, "Remove ... Liquid melting UI in ask maik").** It was `#maikSheet` /
  `#maikBody` with the newest question and answer kept out. Do not add it back unless he asks. The test fails if any
  module entry names MaiK.
- **Display zoom:** the app zooms the page (`documentElement.style.zoom`, 0.95 on small phones; Home adds its own
  `--smd-home-zoom`). Some engines report rects in zoomed px while layout px are not, so `content()` and
  `stickyHeader()` divide rect distances by `k = panel rect height / panel offsetHeight` (tested at 0.95 and 1.1).
- **Own masks:** a block that already has a CSS mask (a faded picture) is skipped; an inline mask would replace it.
- **Gotcha:** the mask clips a block's own shadow while it is in the band, as on PrepNucleus.
