# Knowledge Library / Syndromes

## Discover redesign

User selected option B, Discover: Apple-inspired type hierarchy, a quiet reference header, collection feature, and branch tiles with live counts. The same hierarchy now spans Syndromes, Antibiogram, AWaRe and Guidelines, with tab-specific introductions, filtering and result counts.

- Live `KB_ENRICHMENT.byId` catalog verified in Chrome: 4,804 entries grouped into 12 branches by existing `kbBranch`. Headline uses 4,800+ only when the loaded index reaches that threshold; otherwise it shows the actual count.
- `reasoning.js`: `kbRenderLibrary`, `kbPaintLibrary`, and delegated navigation. Existing abbreviation expansion, relevance ranking and clinical references are reused.
- `knowledge-library.css`: additive Discover presentation, loaded from index.html with a version token. Shared native build copies root CSS automatically.
- First view offers four featured branches; See all exposes every other branch. Search or filters hide discovery content to bring results forward.
- Result rendering starts with 40 entries and supports Show more. Previously the index rendered at most 400 with no way to reach the rest through browsing.
- The overlay is a pinned app surface, not a pullable web sheet. The shell is locked to the visible viewport and only its content region scrolls, with contained overscroll.
- Disease selections open a matching Knowledge Library reader with shared violet accents, large disease hierarchy and consistent evidence cards. The reader keeps the full-screen shell and existing clinical content/actions.
- No new clinical content, scores or source claims. Branch counts count catalog entries, using the existing grouping rules.

## Verification

All shared disease/syndrome evidence views remove displayed page citations, including expanded clinical details. Option C uses one Know more control for the complete reference content, without nested duplicate sections. The footer lists up to three distinct recorded references, with editions and page locators removed; when only one source is recorded, it shows that source. No randomly assigned textbook citations are added. Clinical quantities and emphasis are preserved; original source records remain unchanged.

The separate non-infective syndrome management page no longer shows the generic decision-support/Harrison disclaimer card beneath its content.

Your library now provides device-local favourites and the twelve most recently opened diseases. The disease reader has a save/remove control with storage-failure feedback. The national antibiogram supports checkbox selection for a compact comparison; changing organism resets the selection. This view explicitly labels national data and does not claim hospital-specific data is loaded. Source metadata expansion remains excluded per the user's request.

`node test/run-library-discover-ui.mjs` verifies real catalog counts, 320/390/768/1280px widths, branch selection, pagination, abbreviation search, empty results, infective filtering, all four tabs, pinned scrolling and the disease reader. Screenshots are written to `/tmp/stewardmd-library/`.

User approved the design. The current polish is implemented on the active UI branch, awaiting review before merge.

## Mobile reader fit (2026-09-21)

The disease reader is pinned to all four viewport edges and no longer inherits a narrower phone-width shell. Its content column stays centred with equal gutters. On phones, the header keeps equal flexible columns on both sides of the title, so “Knowledge Library” is centred on the screen even though the Back control exists only on the left.

The browser harness verifies the reader at 320, 375, 390, 393 and 430 CSS-pixel widths, including full-width geometry, zero horizontal overflow, centred title and equal content gutters.


## Disease reader branding (2026-09-22)

The disease-name hero now carries a compact StewardMD Knowledge Base banner and a low-contrast StewardMD logo watermark. Both stay behind the existing disease hierarchy, adapt to dark appearance, and remain non-interactive and decorative for assistive technology. The reader's clinical content and source claims are unchanged.


## Protocols tab (2026-09-25)

A fifth tab, Protocols, joins Syndromes / Antibiogram / AWaRe / Guidelines: bedside clinical protocols
across every specialty, on the same tool-page hierarchy. It lives in its own module, see
[[Clinical Protocols]] (`kb-protocols.js`, flag `smd_kb_protocols`). The four original tabs are
unchanged; app.js still renders them and `kb-protocols.js` appends the fifth button.

## Disease reader de-slop (2026-09-29)

Owner picked from three variants: the top of the reader follows "Textbook", the Know more panel
follows "Handbook". The disease name is set in the system serif (New York on Apple), and sections are
separated by hairlines instead of cards. The watermark, kicker pill and brand block are gone from the hero;
"StewardMD Knowledge Base" now sits under the header title. Red is used only for red flags and "Act now".
The practice update (bulletins.js) is a dated note under a rule, with no stripe or pill.
Know more is a handbook table: a narrow small-caps label column (Act now, Exam, Pitfall, Tests, Tip,
Don't miss), a 2px opening rule, and no per-row icons or tags. Inside the reader the `md-*` term colours
are neutralised. Drug names keep the owner's drug-link glow (drug-link.js, 2026-09-24), which rests as
plain bold after about 5 s. Styles: the reader block at the end of `knowledge-library.css`
(two-id scope, no `!important`). The reader was removed from the appearance.css glass-card rules.
The India "unknown" label now reads "Status not confirmed" (the row already says "In India").

## Whole-module de-slop and high-yield bolding (2026-09-30)

Owner asked for the same treatment across the module, a friendlier search, the banner with the logo
kept, and high-yield points bolded in every disease's text.
- **Banner:** one `kbBannerHTML()` (reasoning.js, also `window.SMD_KB_BANNER` for kb-protocols.js):
  `/logo.png` (transparent) beside "StewardMD / Knowledge Base", on Discover, every tab, the disease
  reader hero and the management page. The faded watermark and all uppercase kickers are gone.
- **Search:** `kbSearchHTML()` wraps each input in `.kblib-searchbox` with a drawn magnifier (input ids
  unchanged). Discover shows "Try" suggestions (`[data-kbtry]`, wired in `kbWireLibrary`).
- **Bolding:** `medFormat` highlight classes are bold ink, never colour (global in `evInjectCSS`).
  New MED_RULES: `md-dose` (dose, duration, threshold with units or a comparator: "2 g", "10-14 days",
  "&lt;0.4", "80%", ">50y") and pitfall phrases (do not, avoid, should not, not recommended, beware)
  as `md-abs`. Tests are 600, organisms italic. `window.SMD_MEDFORMAT` also formats protocol steps.
- **Management page** (`openMgmt`): reader layout (`dx-reader dx-mgmt-page`), banner, serif sections,
  medFormat text; from the reader, Back returns to the disease page (`r.back`).
- **Tabs:** 13px, all five fit from 375px (run-kb-protocols-ui rule); below that the row scrolls with an
  edge fade (`can-scroll`/`at-end`) and the active tab centred.
- **Surfaces:** library sections, rows (beats home.js `body.ui-v2 .sbref-row/.sbref-gl !important`),
  AWaRe groups and protocol sections are hairline sections; `appearance.css` no longer puts glass or
  a teal wash on the library. Gotcha: `:has()` nested inside `:is()` is dropped by the browser; write
  those selectors out.

## Live search above the keyboard + iPad fit (2026-09-30)

Owner: on phone/iPad, typing in search left the results below the keyboard. Now:
- Discover has a search mode (`.kblib-searching`, toggled in `kbPaintLibrary`): hero, Try, Your
  library, Refine and the label hide, results sit under the search box.
- Every `.kblib-searchbox` in `#sbrefBody` is sticky; typing on a tool tab calls `kbLiftSearch`
  (scrolls the box to the top); a focused search adds 60vh of scroll room (`::after`).
- Protocols hides its verify-sources note while a query is active (`.kbp-searching`).
- iPad: the shell is full width (was the 900px `.sbref-shell` column), body 840px centred, header
  titled "Knowledge Library". Test: `test/run-kb-live-search-ui.mjs` (short viewport = keyboard up).
  Gotcha: the app applies a zoom on wide screens, so compare computed widths, not rect widths.

## Ask MaiK on every disease page (2026-10-04, branch `kb-nav-askmaik`)

The reader hero has "Ask MaiK" beside Save (`.dx-reader-acts`, `.dx-reader-askmaik`; reasoning.js
`openDiseaseRef`). It calls `window.SMD_askMaikTopic(id, name)` (home.js), which opens MaiK over the page with
that disease as the topic: a clearable "About: <disease>" chip above the composer and an Ask / Research
choice (Research only when `smd_maik_research` is on). The button is not rendered when MaiK is not loaded.
MaiK can also reach these pages by name: "pneumonia" or "open pneumonia" in MaiK gives a card listing the
pneumonia pages (see [[StewardMD Edge]]). Headless check: `test/run-kb-nav-askmaik-ui.mjs`.

## Disease reader card (2026-11-03)

The reading text sits on one raised white sheet (solid fill, 1px border, contact shadow plus a diffuse shadow, faint top edge). The page behind it, including the header, keeps a soft mint-to-lavender wash. The Library control is an outlined pill. Section chips stay white, with the active chip in soft lavender. Presentation only: search, filters, chips, save, Ask MaiK, red flags, figures and the reader body are unchanged.

## Disease reader: phone fit and textbook order (2026-10-09, branch kb-reader-mobile-flow)

- **Overflow root cause:** `.dx-mgmt-body` is a grid with an implicit `auto` column and grid items at
  `min-width:auto`, so the column grew to the widest min-content inside it (the v2 table's
  `min-width:480px`, flowchart SVGs). The pinned panel (`overflow:hidden`) then clipped the right edge.
  Fix in `knowledge-library.css`: `grid-template-columns:minmax(0,1fr)` + `min-width:0` on children;
  wide tables and flowcharts scroll inside their own box (edge shadows), safe-area gutters on both sides.
- **Order:** `kbReaderBodyHTML()` in reasoning.js builds At a glance (summary, first 4 red flags + "N more",
  curated briefing or first 3 pearls), then Causes, Pathophysiology, Diagnosis and investigations,
  Differential diagnosis, Management and treatment, Prognosis, Clinical pearls and pitfalls, References.
  Only sections with content render. A sticky chip row (`.kbr-jump`, `kbWireJump()`) jumps between them.
- **Tables inline:** reader slots carry `data-kbv2-kind` (diagnostic, ddx, treatment, flowchart,
  flowchart-dx, foot); kb-v2-loader.js renders each kind into its slot from the one cached bucket and
  hides a slot-only section that comes back empty. A slot without a kind (differential-card Know more)
  still renders everything. Legacy tables/algorithms/diagrams are placed by title/content.
- **No "Tables PDF" source (owner 2026-11-27):** the internal working source is never named. Its citations were
  removed from `kb/diseases` and `kb/reference` (929 labels; text mentions reworded to "Harrison Table N" or "Harrison tables")
  and `kb/dist/v2` rebuilt (`node kb/tools/build-kb-v2.mjs`); `render()` in kb-v2-loader.js also skips any citation
  label starting "Tables PDF", so a stale bucket cannot show it. Bucket token `kbv24-nopdf`.
- The reader no longer shows the "Know more" Harrison panel; IDSA/Sanford viewers sit in Management.
- Tests: `node test/run-kb-reader-mobile-ui.mjs` (390/360, zoom 0.95 and 1, order, homes, chips, dark, ?kbv2=0).

## Search upgrade and Related topics (2026-10-10, branch kb-search-upgrade-b)

- `kb-search.js` (window.SMD_KBSEARCH, pure ES5, loaded before reasoning.js) is the one disease-search core: `kbBuildIndex`, `kbSearch` (global search) and `kbPaintLibrary` (Discover) call it; the old scoring stays in reasoning.js as a fallback if the script is missing.
- Spelling: haem/hem, ae/oe to e, tumour/tumor, labour/labor collapse on both sides; plurals are stemmed; apostrophes and accents dropped.
- Abbreviations: curated table in kb-search.js (`ABBR`, with the best core id per abbreviation and plain phrases like "heart attack"), plus `window.MAIK_AMBIG` (kb/ai/ambig-abbrev.js, read lazily), plus initialisms built from each entry name (lowest tier).
- Typos: only tokens of 5+ letters that are not a vocabulary word or prefix; 1 edit (5 to 7 letters), 2 edits (8+); a swap counts once; first letter must match.
- Ranking: exact name 1000, exact alias 900, name prefix 800, name phrase 700, all tokens in name 600, alias word 520, initialism 500, typo 350, partly body 250, body 100. Ties: core (not referenceOnly) first, shorter name, A-Z.
- Speed: the index builds names and aliases only (about 110 ms desktop); the 16 MB of clinical text is normalised later in 8 ms idle slices (`SMD_KBSEARCH.warm`). Until an entry is warmed its body is matched raw.
- Related topics: `kbRelatedHTML()` at the end of `kbReaderBodyHTML` (no jump chip). `related()` picks 3 to 6: crossLinks, diseases that list each other in their differentials (parsed from additionalDifferentials and the two mimic lists), one-way differential links, then same system and class. Back from a related page returns to the page you came from (`opts.onBack`, `opts.backLabel`).
- The Protocols tab search (kb-protocols.js) uses the same spelling normaliser and a typo fallback when nothing matches.
- Tests: `test/kb-search.test.mjs` (79 query to top-result cases + ranking, related, speed) and `node test/run-kb-search-ui.mjs`.

## Image Library (2026-11-04)

The Library home carries an "Image Library" entry opening the shared central image bank ([[Image Library]], flag `smd_imglib` default ON): every captioned image in the app by system, including the Library figures. Built by `tools/build-image-library.mjs` into `kb/dist/imglib/`.

## iPad (2026-11-04, vault/plans/iPad-Standards.md)
- All iPad rules live in `ipad-knowledge.css` (scoped `html.smd-tablet` + `min-width: 700px`); module CSS untouched.
- `#sbrefBody` is a size container (`container: kblib`), so the library grids (disease index 2/3 across, guidelines and
  protocol rows 2/3 across, iLearn 3 across) follow the column width, not the viewport.
- Landscape (1,000 px and wider): a disease opened from Syndromes opens beside the library. The library shrinks to a
  380 px list column (phone layout via the container queries) and `#dxOverlay` / `#dxMgmt` start at 380 px. The open
  row gets `aria-current` from `kbOpen` (tablet only). Back ("Library") closes the reader.
- Protocol reader at 1,000 px container width and wider: the section list is a sticky left column.
- `SMD_KB.open()` with no id now opens the Syndromes tab instead of an empty reader (that empty card was what the
  `kb-library` screen of `test/run-ipad-layout-ui.mjs` measured).

## Reader header and hero (owner photo, 2026-11-11)
The disease reader's header now carries the StewardMD Knowledge Base mark (logo + "StewardMD / Knowledge
Base", `.dx-reader-brand-kb`) in place of "Knowledge Library / Clinical disease reference", so the banner is no
longer repeated in the hero. Save is an icon-only star (`.dx-reader-star`, aria-label carries the state) in the
header's right slot (`.dx-reader-topacts`). Ask MaiK sits on the right of the system line
(`.dx-reader-metarow`) as the MaiK logo only, a white 3D orb with the navy mark (`.dx-reader-askorb`, owner "White one"; not the teal bottom-nav
tab; aria-label "Ask MaiK about <disease>"). The hero is just the name. The Management page (`openMgmt`) and the library tabs keep
`kbBannerHTML()`. Code: `reasoning.js` reader render; CSS block at the end of `knowledge-library.css`.
Guard: `test/run-library-discover-ui.mjs`. The red-flags side bar is gone app-wide (see Decisions 2026-11-11).

## Header variants (2026-11-11, flag `smd_kb_head`, default "d")

Owner marked up the Discover screen: drop the "Knowledge Library" bar title, put the StewardMD Knowledge Base brand
in the bar, move the search up. Three variants, picked with localStorage `smd_kb_head` (`a` | `b` | `c`; anything else
keeps today's layout). All three: brand (logo + StewardMD / Knowledge Base) is the bar title on every library tab, the
old title stays for screen readers, the in-page banner and the "Search the library" label go, the placeholder reads
"Search 4,770 diseases" (live count).
- **a, compact:** tabs, then search; the "Find any disease" hero is removed.
- **b, title + search:** tabs, a 28 px "Find any disease" with the count line, search right under it.
- **c, search in the bar:** the Discover search field moves into the bar under the brand (iOS large-title search
  style), tabs and content scroll below; on other tabs the bar has no search.
Code: `kbHeadApply` in `reasoning.js` (called after Discover renders and after each tab), styles `kb-head.css`.
Test: `test/run-kb-head-ui.mjs`. Theme unchanged. Owner to pick one; then make it the default and drop the others.

## Your library rows (2026-11-11, owner mock)

`kbPersonalHTML` (reasoning.js): "Your library" / "Saved on this device", then two `<details>` rows (filled bookmark
for Favourites, history clock for Recently viewed, in `--kl-accent`; label; count; chevron that turns 90 degrees when
open) split by a hairline. A row opens its list in place. When both lists are empty, one grey rounded card (book icon,
"Your library is empty", "Diseases you open will appear here.") replaces the two empty hints. Both rows start closed.
Styles: end of `knowledge-library.css` (`.kbl-*`). Test: `test/run-kb-yourlib-ui.mjs` (light + dark, empty and filled).

**Default "d" (owner's own layout, later the same day; `smd_kb_head` unset = d, `"0"` = the old page, a/b/c still
selectable):** bar = logo, a thin divider, StewardMD / Knowledge Base, close. Then tabs, a hairline, "Search the
library" heading + the search field (original placeholder), the Try chips on ONE line that swipes sideways, "Find any
disease" with the count line, Your library (icon rows), and the whole disease list ("All diseases", refine, 40 at a
time, Show more) right under it; Image Library and the branch tiles come after the list. `kbHeadApply` moves the nodes
after each Discover render; search mode still hides everything but the results.

## Pathway viewer on the iPad (2026-12-05)
`kb/pathways/*.html` pages open full screen in `pathView` (`reasoning.js`). The viewer hands the page its screen size
through `window.__pwLayout` (`kb/pathways/pathway-fit.js`). On a tablet (either way up) the page fits everything on one
screen: `solve()` picks the arrangement (`html.pw-wide`, plus `pw-span` or `pw-stack` in portrait), sets the grid columns
inline and a CSS `zoom` on the control deck's children and the summary card (and Compare's children), re-run on every
change inside `.widget-container` (MutationObserver, one solve per frame). `data-pw-fit` on `<html>` = "text zoom, tree
scale". Phones: one column, scrolled. `pw-zoom` = Zoom button. Off switch `smd_pathview_wide = "0"`.
Gotchas: the app zooms the whole document 1.15x on an iPad, so frame CSS px are bigger on screen (the test multiplies it
in). `.compare-table-wrap` is a scroll box, so in fit mode Compare's children are `flex:none` or the panel never reports
overflow. Bump `pathway-fit.js?v=` / `pathway-theme.css?v=` in all 2,280 pages when either changes.
Test: `node test/run-pathway-view-ui.mjs`.

## Pathway pages: shared runtime in the app bundle (2026-12-06)
Every `kb/pathways/*.html` repeats the same inline runtime (an 88 KB `<style id="lumi-runtime">`, a 40 KB
`<script id="lumi-a11y-normalizer">` and five smaller blocks): 333 of 420 MB. `scripts/build-www.sh` runs
`tools/pathways-share.mjs` on the www copy only: any `<style>`/`<script>` block of 1 KB+ that is byte-identical in 3+
pages goes to `www/kb/pathways/_shared/<sha1-12>.css|js` (UTF-8 BOM) and the page gets a `<link>`/`<script src>` at the
same spot. App bundle 420 -> 87 MB on the phone, 80 -> 23 MB compressed. Repo pages stay as authored; new imports are
shared automatically; the hash in the name busts caches when the runtime changes. Off switch `SMD_PATHWAYS_SHARE=0`.
Skipped: blocks inside `<!-- -->`, module/JSON scripts, anything with `src`.
Test: `node test/run-pathways-share-ui.mjs` (60 pages, original vs shared: DOM after scripts, pixel screenshot,
`__pwLayout`, page errors), plus `WWW=1 node test/run-pathway-view-ui.mjs` on the built bundle.

## FASTUP 3.1 search worker (2026-12-07)
Typed searches go to `kb-search-worker.js` (flag `smd_fastup_kbworker`, default ON): Library repaints on `smd-kb-results`, universal search awaits `SMD_KB.searchAsync`. The main thread holds only the lite index while searching. Details and numbers: `vault/plans/FASTUP.md` (3.1). Test: `test/run-fastup-kbworker-ui.mjs`.

## Image Library entry steps aside while searching (2026-12-07)
On a phone with the keyboard up (390x430) the Image Library button pushed the first Discover result below the fold.
It now hides while a query is typed (`image-library.css`, `.kblib-searching`), like "Your library". Its base rule is
`#sbrefBody .kblib-imglib{display:flex}` (an ID), so a hide rule must carry `#sbrefBody` too.
Test harness note: `run-kb-live-search-ui.mjs` on Linux Chrome needs `--hide-scrollbars` (a classic 15 px scrollbar
breaks the iPad centring check; phones and iPads use overlay scrollbars).

## Disease page tidy: figure cards, picture row, chips, relevance (2026-12-16, branch claude/project-thread-9bfg6j)
Owner screenshot (Android, AITL page): "Fix UI looks ugly. And Scroll horizontal not working."
- **Interactive figures** (reasoning.js `kbFigRow`) are cards: play tile, left-aligned title (2 lines max), one line from the
  registry blurb, chevron. Same `data-act="fig-open"` wiring. Styles at the end of knowledge-library.css.
- **Figure relevance** (fig-viewer.js `forArticle`): a drug figure needs a named drug, or its class term said 3+ times.
  "Corticosteroids" said twice in passing on the AITL page linked both steroid figures. `matchText` now returns `named`.
- **Picture relevance** (image-library.js `related(phrases, max, strict)`, KB reader passes `strict: id`): when the page's
  last word is a topic ending ("lymphoma", "pneumonia"), parent top-up keys must end in it, a one-word side topic
  ("diffuse") is dropped, and a picture naming another kind of that head ("Hepatosplenic T-cell lymphoma" on AITL) is left
  off (`foreignHead`, spelling- and accent-tolerant). Pictures of the page's own full-name topic, or filed under the page's
  id (`ka`), always stay. Other modules' strips are unchanged. Checked over ~2,600 disease names: wrong-kind pictures drop,
  pages left with no picture went 464 -> 468.
- **Sideways scroll**: not reproduced (no device in the session). Likely cause: `.dx-mgmt-body` had `touch-action: pan-y`
  (reasoning-workspace.css); an engine that intersects touch-action up the tree refuses a sideways pan on the picture row
  inside it. The reader now sets `pan-x pan-y` on its scroller (overflow-x hidden + `overscroll-behavior-x: none`, so the
  page itself still cannot move sideways), and `kbStripNav` adds prev/next arrow buttons beside the heading as a sure way
  through the row. If a swipe still fails on a phone, check the live WebView's computed touch-action on `.igl-strip-row`.
- **Section chips**: visible pill 34 px inside the 44 px tap area, 13.5 px text.

## Missing-disease project (2027-01-02, branch `kb-missing-diseases-1`)

- Why pages were missing: the library was built from textbook topic lists and was never compared with a disease registry.
  `kb/manifest` coverage counts only 484 diseases, so the gap was not visible.
- Compared by name and exact synonym with MONDO (release 2026-12-01, CC BY 4.0, which carries Orphanet, OMIM and ICD
  links). About 6,300 standalone terms still have no page; this is an upper limit, because some will merge.
- 42 pages added, all `ai_drafted`. Their `citations` list only references that were opened for that page.
- 272 more pages added on 2 Jan 2027 (batches two and three), same rules, all `ai_drafted` and not clinician-reviewed.
- After adding pages, rebuild: `build-kb-enrichment.mjs`, `build-disease-ids.mjs`, `scripts/build-kb-table-index.mjs`,
  `scripts/build-maik-source-names.mjs`, then bump the KB tokens in kb-loader.js, kb-v2-loader.js and dutypack-core.js.
- Gotcha: a full `build-kb-v2.mjs` run changes 366 existing entries, because `kb/dist/v2` was edited after its last build
  (commit b5198a2c, reference wording). Only the new entries were added to the buckets.
- The two enrichment bundles are 23.0 and 21.7 MB against a 25 MiB limit, about 1,300 more pages of this size.
  A third part, or on-demand loading, is needed before then.
- `kb.disease-docs.json` and `kb.disease-vectors.ndjson` (MaiK meaning search) were not rebuilt; they need the embedding service.

## Other names under every disease (2027-01-02)

Each disease shows its other names (synonyms, eponyms, abbreviations) as a quiet subtitle: under the name in the index
(two lines at most), in search results, recently viewed and related topics, and in full as "Also known as" under the title
of the disease page. A disease with none has no line at all.

- Source of truth: `kb/other-names.json` (`names` by disease id, plus `none`: reviewed, has no other name). Build and check
  with `node kb/tools/build-other-names.mjs` (writes `kb/dist/kb.othernames.js`, about 320 KB, loaded by `kb-loader.js`
  before the enrichment). The script prints disease pages nobody has reviewed yet; they show nothing until someone does.
- A page's `aliases` are search words. They mix in subtypes, genes, treatments and topic headings, so they are never shown.
- Rule for a name: it means the same disease. No subtypes, broader groups, genes, organisms, treatments or title repeats.
- Every stored alias was read page by page against MONDO, HPO and Disease Ontology; common infections and emergencies also
  against MedlinePlus, CDC and the MSD Manual. No clinician has reviewed the list.
- The names are searchable on the main thread and in the worker (`kb-search.js` `buildEntry`, worker `init.other`). An alias
  that starts with the query no longer ranks an entry below its own name.
- Kill switch: `?kbother=0` or `localStorage smd_kb_other = "0"`. Bump `?v=othN` in `kb-loader.js` and `kbOtherVer` in
  `dutypack-core.js` together when the names change.
- Tests: `test/kb-other-names.test.mjs`, `test/run-kb-othernames-ui.mjs` (built bundle).
