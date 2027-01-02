# BEST SMDUI — StewardMD Design System for AI Agents

Drop this file in the StewardMD repo root. Every agent (Claude Code,
Antigravity, Codex, Gemini, Muse) doing UI work in this repo MUST follow
it exactly. It is distilled from six official manuals — Apple HIG, Google
Material 3, Microsoft Fluent 2, IBM Carbon, Atlassian Design, Ant Design —
merged with the owner's non-negotiable UI standards. Numbers marked
**SMD token** are StewardMD's chosen fixed measurements; other numbers are
attributed to their source in Sources at the end.

## How to use

- Read this file before touching any screen. Polish existing design;
  never redesign by default, never flatten/remove gradients, never change
  the ResearchMD blue/cream theme.
- Use only the spacing scale and token table below. Off-scale spacing,
  unequal pills, misaligned edges, and raw error text
  are defects — fix them wherever you find them in files you touch.
- Before claiming UI done, run the Audit Checklist on real simulator/phone
  screenshots (light + dark) and grep changed code for off-scale values.
  Attach before/after screenshots. A version/OTA number is not proof.

## Visual theme (boundaries — do not redesign colours)

- StewardMD: existing premium design + old gradient, kept same-to-same.
- ResearchMD: original blue/cream, gradient header, pill buttons. Frozen.
- Dark mode: pure black background. Onboarding: Helvetica headings,
  Inter body. Ask MaiK button/logo exactly as in PrepNucleus everywhere.
- Home: rich premium + instantly understandable in one glance.

## Owner non-negotiables (override everything below on conflict)

1. **Polish the existing design. Non-AI-slop.** No redesign-by-default, no
   generic template look, no decorative clutter.
2. **Small icon/symbol action buttons** wherever possible instead of big
   text buttons (Save = save icon, likewise every action) — **BUT navigation
   the floating navigation capsule stays icons-only (owner decision
   2026-12-23, superseding the earlier icon+text rule for the capsule).**
   Capsule icons still need a 48px touch target and an accessible
   label/tooltip. Other tab-like controls (e.g. ResearchMD pills, segmented
   controls, in-module tabs) keep their text labels.
3. **Screen well utilised, instantly understandable, not clumsy.** A doctor
   gets it in one glance. Compact: no huge empty cards, no giant gaps, no
   duplicate headings, form first.
4. **Everything symmetrical, well aligned, fixed measurements.** Consistent
   margins/padding/radii, one fixed spacing scale, aligned edges, equal
   pill grid. Perfect line spacing and corner curves.
5. **Ask MaiK button/logo exactly as in PrepNucleus**, consistent everywhere.
6. **Home: rich premium design + very easily understandable.**
7. **NEVER show raw errors/codes** (no HTTP/401/402/651/stack/API text).
   Plain friendly message + next step. Offline = "Check your connection"
   + Retry. Zero UI mistakes, zero wrong text.
8. **ResearchMD theme NEVER changes**: original blue/cream exactly, gradient
   header + pill buttons kept, never flattened, no teal/green substitution.
9. **The app's old gradient is never removed or flattened.** Restore
   same-to-same from history if a change damages it.
10. **Warnings**: one compact collapsible warning banner, never stacked
    text walls.
11. **Dark mode is pure black** (owner commit 2026-12-22); note it, do not
    redesign colours around it. Onboarding type: Helvetica headings /
    Inter body.

## The one spacing scale (SMD token)

Base unit **4px** (Fluent 2's base; Carbon multiples of 2/4/8; Atlassian and
Ant Design build on 8; Material 3 on a 4dp grid with 8dp rhythm). Every
margin, padding, gap, and offset in StewardMD must be one of:

`0 · 2 · 4 · 6 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64`

- 2 and 6 exist only for icon optical alignment (Fluent: 2/6/10 exist to
  align icons to the 4px grid). Layout spacing uses 4 and up.
- **Off-scale values are defects.** 10, 14, 15, 18, 22, 26, 30px gaps do not
  ship. (14/15px *font sizes* are fine — type scale below.)
- Carbon: "deviating from the spacing scales should be avoided whenever
  possible." Atlassian: use tokens in place of raw values. Same rule here:
  define CSS variables (`--smd-space-8` etc.) and reference tokens, never
  sprinkle raw px.
- Proximity = meaning (Carbon, Fluent, Atlassian all agree): related items
  closer, unrelated further. Space groups content better than divider lines;
  reach for a divider only when spacing alone cannot separate.
- More space around an element = more importance. Headings get more air
  above than below (SMD token: 24 above / 8 below a section heading).
- Dense sections are allowed; a crowded *page* is not (Carbon). White space
  is where the eye rests — but owner rule 3 caps it: no huge empty cards.
  If a card is mostly empty, the card is wrong, not the spacing.

## Token table (SMD tokens — the fixed measurements)

| Token | Value | Notes / source basis |
|---|---|---|
| Spacing scale | 0 2 4 6 8 12 16 20 24 32 40 48 64 | 4px base (Fluent/Carbon/Material) |
| Screen side margin, phone (<600px) | **16px** | Material compact margin 16dp; Apple compact convention ~16pt |
| Screen side margin, ≥600px | **24px** | Material medium+ margin 24dp |
| Card padding | **16px** (compact cards 12px) | Atlassian medium range 12–24 |
| Card-to-card gap (vertical stack) | **12px** | SMD token |
| Grid gutter (tile/pill grids) | **12px**; dense chip rows 8px | Material compact gutter 8dp; SMD widens tiles to 12 |
| Section gap (between groups) | **24px** | Material pane spacing 24dp |
| Related-items gap | **8px** | Atlassian small range 0–8 |
| Icon-to-text gap | **8px** (tight inline 4px) | Atlassian: small icon+text gap in 0–8 range |
| Label-to-input gap | **8px**; input-to-helper/error 4px | SMD token |
| Form field-to-field gap | **16px** | SMD token |
| Heading air | 24px above / 8px below | SMD token (hierarchy-by-space, Carbon/Fluent) |
| Touch target minimum | **48×48px** every tappable | Android/Material 48dp; Apple 44pt; Fluent 44 iOS / 48 Android — SMD takes 48 for both platforms |
| Gap between adjacent targets | **≥8px** (destructive vs save: ≥16px or divider) | Material/Apple guidance ≥8 |
| Primary button | height **48px**, pill radius, side padding 20px | Owner pill buttons; 48 = target |
| Chip / pill (visual) | height **36px**, radius 999, side padding 12px; hit area extended to 48px tall | SMD token |
| Icon button | visual 40px circle, hit area 48×48, icon 20px | SMD token |
| Icon sizes | 16 inline · 20 default action · 24 nav/large | SMD token |
| Input field | height **48px**, radius 12px, side padding 12px | SMD token |
| List row | min-height **56px**, side padding 16px | SMD token |
| Header / app bar | **56px** + safe-area inset | SMD token |
| Floating nav capsule | icons-only, icon 24px, each target ≥48×48px, accessible label/tooltip | Owner decision 2026-12-23 (keep icons-only capsule) |
| Radius: card | **16px** | SMD token |
| Radius: inner element inside card | **12px** | Concentric rule below |
| Radius: input / small surface | **12px** | SMD token |
| Radius: bottom sheet top corners | **24px** | SMD token |
| Radius: pill / chip / badge | **999px** | Owner pill grid |
| Border / hairline | 1px, never scaled | Apple convention |
| Max content width (tablet/web) | **840px**, centred | SMD token (Material expanded starts 840) |

**Concentric corners** (Apple practice): nested radius =
parent radius − padding between them, minimum 8px. A 12px-radius element
inside a 16px card with 16px padding is wrong on paper and visibly wrong
on screen — check it. Perfect corner curves = same radius family everywhere,
no one-off 10px/14px/18px radii.

## Type scale (SMD tokens)

| Role | Size / line-height | Weight |
|---|---|---|
| Display (home hero only) | 28 / 34 | 700 |
| Screen title | 22 / 28 | 700 |
| Section heading | 17 / 22 | 600 |
| Card title | 16 / 22 | 600 |
| Body | 15 / 22 | 400 |
| Secondary / meta | 13 / 18 | 400 |
| Label / button | 15 / 20 (button), 13 / 16 (field label) | 600 / 500 |
| Caption / tab label | 12 / 16 (tab 11–12) | 500 |

- Basis: Apple body 17pt default, minimum text 11pt; Material body 16/24
  and 14/20, title 22/28, headline 24/32–32/40. SMD body 15/22 is our
  clinical-density choice between them — labelled ours, not a source's.
- Line-height ≈ 1.45× size for body text; headings tighter (1.25–1.3×).
  Perfect line spacing = every text block uses the table, no default
  `line-height: normal` surprises.
- Hierarchy at small sizes is carried by weight + colour, not invented
  size steps (Apple). Never below 12px for readable UI text (11px only
  for tab labels/badges).
- Text must survive large system font settings: rows/cards grow with text,
  never fixed-height clipping. Hit targets stay 48px (fingers don't scale).

## Layout & grid

- **Phone (<600px, Material compact):** single column, 16px margins,
  bottom floating capsule navigation (icons-only, owner 2026-12-23). Cards full content width.
- **600–839px (Material medium):** 24px margins, 8-column thinking,
  list-detail becomes possible; keep single column unless content earns two.
- **≥840px (Material expanded):** 24px margins, two panes max for SMD
  (list-detail / supporting pane, primary ≈ two-thirds — Material
  canonical layouts: feed, list-detail, supporting pane).
- Fluent breakpoints for reference: small 320–479, medium 480–639,
  large 640–1023, x-large 1024–1365. SMD uses Material's 600/840 cuts.
- Ant Design: 24-column grid, gutter fixed while columns flex, always even
  numbers, define blocks by start/end column. SMD translation for phone:
  **equal pill/tile grid** — tiles in a row are identical width/height,
  12px gutters, rows aligned on both edges. A ragged last row stretches
  or left-aligns at the same tile size; never one giant orphan tile.
- **Alignment is absolute**: left edges of cards, headings, and body text
  share one vertical line (the 16px margin). Icons centre-aligned with
  their text block; text left-aligned (Fluent object alignment). Nothing
  is "about right" — measure it.
- **Safe areas always**: backgrounds/gradient extend edge-to-edge under
  bars; interactive content stays inside safe-area insets
  (`env(safe-area-inset-*)`, never hardcoded status-bar/home-indicator
  heights — Apple: values vary by device). Bottom actions clear the home
  indicator; top content clears notch/Dynamic Island.

## Components

- **Buttons**: primary = pill, 48px, one per screen region. Secondary =
  pill outline/ghost, same height. Action icons small (20px glyph, 48px
  target) instead of big text buttons (owner rule 2). Destructive actions
  separated ≥16px from save/confirm, never adjacent twins.
- **Tabs/nav**: floating capsule = icons-only 24px glyphs, ≥48px targets,
  accessible labels/tooltips, selected state obvious without colour alone
  (fill/weight + colour) — owner decision 2026-12-23. In-module tabs and
  segmented/pill controls keep text labels.
- **Cards**: 16px padding, 16px radius, title 16/22, meta 13/18, actions
  bottom or top-right icon row. One card = one idea. No card inside a card
  inside a card.
- **Forms (form first)**: label above input (8px gap), 48px inputs, 16px
  between fields, helper/error 4px under input in plain words. Primary
  action reachable without scrolling past warnings. One compact
  collapsible warning banner maximum.
- **Lists**: 56px min rows, 16px side padding, icon/avatar 40px with 12px
  gap to text, chevron/action right-aligned on the margin line. Consistent
  row rhythm — same spacing pattern = same weight (Carbon/Atlassian).
- **Chips/pills**: 36px visual, 8px gaps, equal heights in a row, text
  centred both axes. Filter chips wrap to a grid, never shrink text.
- **Empty/loading/error states**: centred icon 24–32px, one plain sentence,
  one next-step button (Retry for offline: "Check your connection").
  Never a raw code, never a dead end.
- **Ask MaiK**: PrepNucleus button/logo, same size/position family on every
  screen it appears. Do not redraw, resize ad hoc, or recolour it.

## Colour & theme guardrails (spacing skill, colour boundaries only)

- ResearchMD: blue/cream + gradient header + pills, unchanged. App old
  gradient: never removed/flattened. Dark mode: pure black background.
- This skill does not authorise palette changes. If spacing work tempts a
  colour change, stop — that needs the owner's explicit order.

## Audit checklist — pass/fail before claiming UI done

Run on real screenshots (simulator/phone, light + dark) and grep the code.
Any FAIL = not done; fix and re-shoot.

**Measurements**
- [ ] Every margin/padding/gap is on the scale (0 2 4 6 8 12 16 20 24 32
      40 48 64). Grep for off-scale px values in changed files: zero hits.
- [ ] Screen margins exactly 16px phone / 24px ≥600px, both sides equal.
- [ ] Card padding 16px (12 compact) on all four sides; card gaps 12px.
- [ ] Left edges align: heading, cards, body text on one vertical line.
- [ ] Pill/tile grid: equal widths, equal heights, 12px gutters, both
      row edges flush with margins. Symmetry check: mirror the screenshot
      mentally — left/right weights balance.
- [ ] Radii only 12 / 16 / 24 / 999; nested corners concentric
      (child = parent − padding, min 8).
- [ ] Type only from the type table; line-heights set explicitly.

**Touch & navigation**
- [ ] Every tappable ≥48×48px hit area; adjacent targets ≥8px apart.
- [ ] Floating capsule icons-only (owner 2026-12-23) with accessible
      labels/tooltips and ≥48px targets; in-module tabs/pills keep text.
      Icon actions are recognisable without text.
- [ ] Safe areas respected top and bottom; nothing tappable under notch,
      Dynamic Island, or home indicator. Gradient still edge-to-edge.

**Owner rules**
- [ ] ResearchMD blue/cream + gradient + pills untouched; app gradient
      intact; dark mode pure black.
- [ ] No raw error/code text anywhere; offline shows "Check your
      connection" + Retry. Warnings = one compact collapsible banner.
- [ ] No duplicate headings, no huge empty cards/gaps, form first.
- [ ] Ask MaiK identical to PrepNucleus version.
- [ ] Zero wrong text: read every label in the screenshot out loud.
- [ ] Home (if touched): premium + instantly understandable in one glance.

**States & robustness**
- [ ] Loading, empty, error, and long-text states shot, not assumed.
- [ ] Large system font: no clipped rows/labels; layout grows.
- [ ] Small phone width (≈360px) and large width both shot; no overlap,
      no horizontal scroll, no truncated tab labels.

**Proof**
- [ ] Before/after screenshots attached to the report. "Done" names the
      screens actually seen. OTA/version number alone is not proof.

## Sources (read 2026-12-23; X post by @jackluos3lpo curated the six)

1. Apple Human Interface Guidelines — Layout:
   https://developer.apple.com/design/human-interface-guidelines/layout
   (page is JS-rendered; verified via search extracts: 44×44pt default
   control/hit region, 28×28 minimum, ~12pt padding bezeled / ~24pt
   borderless, body 17pt, min text 11pt, safe areas system-supplied,
   no published numeric spacing scale — margins delegated to system guides,
   compact convention ~16pt. Concentric nested radii.)
2. Google Material Design 3 — Canonical layout examples:
   https://m3.material.io/foundations/layout/canonical-examples/overview
   (feed / list-detail / supporting pane ≈ two-thirds primary; breakpoints
   compact <600, medium 600–839, expanded 840–1199, large 1200–1599,
   extra-large 1600+; margins 16 compact / 24 medium+; pane spacing 24;
   4dp grid; 48dp touch targets, ≥8dp between targets — breakpoint/margin/
   target numbers verified via Material-derived references in search.)
3. Microsoft Fluent 2 — Layout: https://fluent2.microsoft.design/layout
   (4px base unit; ramp 0 2 4 6 8 10 12 16 20 24 28 32 36 40 48 52 56;
   2/6/10 for icon alignment; touch 44×44 iOS/web, 48×48 Android;
   12-column grid, gutters multiple of base unit; breakpoints 320–479 /
   480–639 / 640–1023 / 1024–1365 / 1366–1919 / 1920+; proximity,
   hierarchy-by-space, alignment rules.)
4. IBM Carbon — Spacing:
   https://carbondesignsystem.com/building-blocks/foundations/spacing/overview
   (scale 2 4 8 12 16 24 32 40 48 64 80 96 160, multiples of 2/4/8;
   tokens replace raw margin/padding; stack = equal distance; proximity,
   hierarchy, white-space rules; avoid off-scale values.)
5. Atlassian Design — Spacing: https://atlassian.design/foundations/spacing/
   (8px base unit = space.100; tokens 0 2 4 6 8 12 16 20 24 32 40 48 64 80;
   small 0–8 icon-text/small padding, medium 12–24 buttons/cards,
   large 32–80 layout; grouping, rhythm, optical adjustment.)
6. Ant Design — Layout: https://ant.design/docs/spec/layout/
   (8px grid unit; 24-column raster, fixed gutter, flexing columns;
   always even numbers; define blocks by start/end column; common scales
   are multiples of 8. Note: Ant's common-scale arrays are images on the
   page — exact array values not text-verified, so none are quoted here.)
7. Format reference: VoltAgent/awesome-design-md
   https://github.com/VoltAgent/awesome-design-md — DESIGN.md structure
   (visual theme, palette roles, typography, components, layout/spacing,
   do's/don'ts, responsive, agent prompt guide). BEST-SMDUI.md follows it.

Owner standards source: MEMORY.md "StewardMD UI standard" (2026-12-19,
updated 2026-12-20) + dark-mode pure black commit (2026-12-22).
