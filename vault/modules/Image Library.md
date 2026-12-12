# Image Library

One central image bank of every captioned image in the app, opened to learn from.
Owner request 2026-11-04: a separate Image Library in PrepNucleus and the Knowledge
Library, plus the same screen in Ophthalmós filtered to Eye, and ECGs included.

- **Entry points:** Knowledge Library home "Image Library" entry (`reasoning.js`
  `kbRenderLibrary`) · PrepNucleus subject screen "Image Library" button next to the
  atlases (`prep-imglearn.js` `subjectButton`, act `il-imglib`) · Ophthalmós Learn
  home row (`ophthalmos-learn.js` `imglibRow`, act `lnimglib`, opens filtered to Eye).
  All three call `SMD_IMGLIB.open()`; Ophthalmós passes `{ system: "eye" }`.
- **Flag + default:** `smd_imglib`, default **ON**. `?imglib=0` or
  `localStorage.smd_imglib = "0"` turns it off; every entry point hides and
  `open()` returns false. Rule lives in `image-library.js` (`enabled`).
- **Files:** `image-library.js` (`window.SMD_IMGLIB`, ES5) + `image-library.css`
  (`.igl-*`, follows `body.dark`), loaded in `index.html` at `?v=imglib1`.
- **Data (no hand copying, no image files duplicated):** `tools/build-image-library.mjs`
  reads the Knowledge Library figures (`kb/reference`, `kb/diseases` `figures[]`),
  PrepNucleus lesson images (`prep/lessons/v1` `vis.kind "image"`), cleared ECGs only (`SMD_KARDIOX_CONTENT.ecgs`, `commons`/`stewardmd` origin with non-NC/ND licence — legacy 872 `assets/kardiox-learn/` images withdrawn in `licecg` Phase 1; 634 PTB-XL CC BY 4.0 WebPs under `assets/kardiox-learn-v2/` added in Phase 2), the Eye and PSM chart atlases (`prep/imglearn/*.json`),
  the specialty learn media (`ophthalmos/learn/media/credits.json`, Tokós, Narkē),
  licence-cleared CliniX skill images (`clinix/media/manifest.json`, cleared only) and
  the pearl figures (`prep/pearl-figs/credits.json`). Plus openly licensed pathology and histology
  micrographs from Wikimedia Commons (`kb/imglib/commons-pathology.json`, made by
  `tools/fetch-commons-pathology.mjs`; owner 2026-11-04): CC BY, CC BY-SA, CC0 or public domain only, JPEG or PNG
  400 px or wider, and only files whose uploader wrote an English description (that is the caption, markup stripped,
  never rewritten). Disease tissue sits under its organ system ("Commons pathology", kinds Histopathology, Cytology,
  Immunohistochemistry, Gross specimen), normal tissue under Anatomy ("Commons histology"). The viewer shows author and
  licence and its button opens the Commons file page (`lk: "commons"`, `u` = page URL) through the Capacitor Browser,
  which is the attribution CC BY needs. Re-run the fetch to refresh; it refuses to overwrite with 40% fewer images. It writes
  `kb/dist/imglib/index.json` plus one small file per canonical system (29 systems,
  about 5.7 MB total with the Commons set, 10,199 images, largest file about 630 KB; Commons images fill each system only up to a 680 KB budget so the in-app images always fit), copied by `scripts/build-www.sh`.
  Images load from their existing URLs (the `/api/prep/bank/` R2 bank, the bundled
  learn media, Wikimedia); the bank stores only src, title, caption, alt, aspect
  ratio, kind, origin, source module, credit and licence. An image with no caption
  takes its existing title, alt or finding text; no clinical text is invented.
- **Screen:** systems first (count and a sample thumbnail each), then a lazy
  thumbnail grid with search over title and caption, a "where it is from" filter,
  kind filters (ECG, X-ray, CT, MRI, ultrasound, histology, fundus, OCT and more
  where the data supports it) and a Commons versus StewardMD source filter. Tap
  opens a full-screen viewer: caption, credit, pinch zoom, double-tap zoom, swipe
  or buttons for next and previous, and a link back to the article, lesson or
  module the image comes from. Already-cached systems and images work offline.
- **Licence attribution from captions (licattr, 2026-12-12):** Library and Lessons figures used to ship with
  `cr: ""` and `li: ""` even when the caption tail carried the credit. The builder now runs `attributionOf`
  (structured `author`/`licence`/`credit`/`sourceUrl` first, then the caption tail via `parseAttribution`, then alt)
  and fills `cr`/`li` (plus `u` for a Commons `sourceUrl`). Shapes handled: "Image: A, B., CC BY 2.0, Wikimedia
  Commons." (authors may contain commas and periods), a bare final sentence "Masryyy, CC BY-SA 4.0.",
  "Illustration: StewardMD original.", "[Credit: X]" / "[Credit: X / Wikimedia Commons]" (author only, licence
  stays empty) and "Public-domain micrograph, Wikimedia Commons." (licence only). A truncated tail
  ("Image: Perk") yields nothing rather than a guessed credit. Result at the 2026-12-12 rebuild: all 3,156
  Library entries attributed; Lessons 3,405 of 5,239. The full-screen viewer shows the attribution line
  (`attributionText` in `image-library.js`, credit then licence) under the caption. Items whose licence still
  cannot be determined are listed by source in `docs/image-library-licence-gaps.md`, regenerated by every builder
  run (`--no-gaps` to skip; `licenceGaps`/`gapsReport` exported for tests). At that rebuild: Lessons 1,834,
  Qbank 644 (non-Commons entries carry no licence by construction), ECG library 872 (builder never set `li`).
- **Tests:** `test/image-library.test.mjs` (builder counts, src and caption on
  every entry, no duplicates, per-system sizes, pure search and filters) and the
  headless `test/run-image-library-ui.mjs` (all three entry points, grid, search,
  viewer, back, 390 px, light and dark, flag off, no uncaught error).
- **Gotchas:** source system names are free text, so the builder folds them into
  canonical specialties (`canonicalSystem` in the builder); keep substring traps
  in mind (`adrenal` contains `renal`, `developmental` contains `mental`). ECG
  tracings shared by several textbook entries are deduped by image URL. The
  Ophthalmós Learn row is a StewardMD-side edit to a synced file: its hash in
  `test/ophthalmos-sync.json` was regenerated here, and the same change must be
  ported to the Ophthalmós module repo before the next sync or it is overwritten.
- **Lesson and PYQ figures carry it in-line (owner 2026-11-13):** before this only the full-screen viewer did.
  `prep-lessons.js` wmImg/wmOv put the overlay on plain, spot, label and compare figures; `prep-pyq.js figure` on
  question images. `.pn-wmh` hugs the picture (`--ar` from lesson data, or set on load for PYQ) so the corner lockup
  never lands in a letterbox. Checked in `test/run-prep-lessons-ui.mjs` (step 5).
- **Watermark (owner 2026-11-11):** `image-watermark.js` overlays carry two looks and `image-viewer.css` picks by
  ancestry: inside `#smdPrep` (PrepNucleus, exists only while open) or `.igl-overlay` (this library, grid and viewer) =
  one faint centre PrepNucleus mark + the "PrepNucleus | Powered by StewardMD" lockup in the bottom right corner;
  anywhere else (Knowledge Library figures, the shared viewer opened outside PrepNucleus) = one small StewardMD logo in
  the bottom right corner. Press and hold an image (260 ms, still) fades the corner badges to 14% (`.smd-wm-peek`; the centre mark never fades), release
  restores. Gotcha: `.igl-viewer` needs its `z-index: 5; isolation: isolate`; without it the grid's thumbnail
  overlays (z-index 1) painted through the viewer as a 5 x 3 grid of PrepNucleus marks over the image and caption
  panel on iPad. Tests: `test/image-report.test.mjs`, `test/run-image-report-ui.mjs`.
- **Where to read (owner 2026-11-13):** each entry may carry `ls`/`lm`/`lsj`/`lst` (the PrepNucleus lesson that shows it,
  best title match when several reuse the image) and `ka`/`kn` (the shipped KB article holding it, via
  `kb/tools/kb-placement.mjs`). The viewer shows "Open the lesson" (Pro; paywall without) and "Read the article"
  (opens `SMD_KB.open(ka)` and scrolls to the figure); entries with neither keep the old single link.
  Test: `test/run-imglib-links-ui.mjs`. Larger entries leave a little less of each system's Commons budget.
- **Teaching animations (owner 2026-11-23):** one GIF per mechanism, shared by every module (KB, PrepNucleus, CliniX,
  Drugs, SurgX). Each is three files in `media/anim/` (owner 2026-11-24, "both"): `NAME.webp` a still poster (middle frame; the grid, strip and thumbnails stay `<img>`), `NAME.av1.mp4` (SVT-AV1 crf 32) and `NAME.mp4` (HEVC crf 24, `hvc1` tag), encoded from the Gemini GIFs at the same timing. The viewer (`playAnim` in `image-library.js`) plays a muted looping `<video>`, AV1 when `canPlayType` says so, else HEVC. About 4 to 5 times smaller than the GIFs; animated WebP was dropped because it saved only 28% and was bigger than the GIF for 45 of 311. Owner 2026-11-23: kept in Cloudflare storage. `scripts/build-www.sh` copies them, and with `SMD_REMOTE_MEDIA=1` leaves them out: `remote-media.js` then loads `/media/anim/*` from R2 `app/media/anim/` (signed-in, cached on the phone), uploaded by `tools/upload-app-media.mjs`, listed with title, caption and system in
  `kb/imglib/gifs.json`; the builder adds them as kind "Animation", from "Animations", credit "AI-generated with Google
  Gemini", licence "StewardMD original". The 3 SurgX GIFs stay in `surgx/media/` and are listed in place. Made by
  Gemini (Nano Banana keyframes, Python only to join them and write the labels) from prompts GIF1 to GIF4, topics
  ranked by how many modules mention them. GIF2, GIF3 and GIF4 are in (158 GIFs with GIF1, about 150 MB). Left out for errors: gif077 P2Y12 (platelets drawn as red cells), gif114 urinary catheter (balloon labelled in the urethra). Not yet shown inline
  inside KB articles, lessons or drug pages; that needs a topic-to-GIF lookup per module.
- **One picture bank reused by every module (owner 2026-11-23):** the builder tags every picture with the topics its
  title and caption name (KB disease and reference names and aliases, drug generics from `drugs.js` and
  `prep/figures/figures.json`, drug classes via the figure `terms` so a class picture reaches every drug in the class,
  SurgX operation titles and aliases, short picture titles, animation titles) and writes `kb/dist/imglib/topics.json`
  (about 11,700 topics, 700 KB, up to 16 pictures each; title hits before caption hits, then animation, own, Commons).
  Qualifier words ("severe", "early", "management"...) and organ words are never topics (`TOPIC_GENERIC`).
  Client: `SMD_IMGLIB.strip(host, phrases, {before, skip})` finds the longest topics named in the screen's title
  (`topicKeys`, same key rule as the builder; brackets dropped; a thin topic tops up from the shorter topic inside it)
  and draws a "Pictures and animations" row; tap opens the viewer over the module (`.igl-top`), Back closes only the
  viewer. Shown on: Drugs monograph (`api.js renderDetail`: generic + class), Knowledge Library article
  (`reasoning.js openDiseaseRef`, minus pictures the article already has), PrepNucleus lesson finished screen
  (`prep-lessons.js draw`, minus the lesson's own), CliniX topic (`clinix-screens.js renderDisease`), SurgX operation
  first section (`surgx-screens.js relatedPictures`). Test: `test/run-imglib-strip-ui.mjs`; topic unit tests in
  `test/image-library.test.mjs`.
- **Pictures inside the reading text, placed by meaning (owner 2026-12-03: "dont place just by name, understand
  content and concept and place them"; trigger was HTN retinopathy fundus pictures not used):** a picture follows the
  paragraph it illustrates, and one picture may serve any number of screens in any module. A first name-match attempt
  (n-gram topics) was dropped: it placed pressure-ulcer and coronary pictures in Hypertensive emergency.
  - Offline, two dev-only steps. `node tools/extract-image-blocks.mjs` renders every KB article (after
    KB_ENRICHMENT loads), every CliniX skill lesson turn (the topic screen is only a menu) and every SurgX chapter in
    headless Chromium and reads the blocks through `SMD_IMGLIB._blocks` with `PLACE_PROFILES`, keyed by
    `blockKey` (FNV-1a of the lowercased letters and digits); PrepNucleus steps without a picture come from the lesson
    files keyed by step index. Then `tools/place-images.py` (venv with torch + sentence-transformers; models in the HF
    cache) embeds each picture's own words (credit and licence lines removed) and each block with bge-base-en-v1.5,
    takes the 40 best pairs per screen, and judges them with the bge-reranker-v2-m3 cross-encoder. Writes
    `kb/dist/imglib/place/` (index + 108 shards by FNV(screen id), about 0.5 MB); `--write-only --min X` re-cuts
    the saved scores without the models.
  - Cut at 0.8, chosen on a hand-checked sample of 200 pairs (2026-12-03): good fit about 70% at 0.4 to 0.6, 79% at
    0.6 to 0.7, 87% at 0.7 to 0.8, 95% at 0.8 and above. At 0.8: 10,692 placements; screens with pictures KB
    2,790/5,310, CliniX skills 687/1,440, SurgX 89/140, lessons 755/1,411. At most 3 after one block, 12 per screen.
  - Phone: `SMD_IMGLIB.inline(host, {screen, id})` fetches the shard and puts a `figure.igl-inl` after each block
    whose key the map lists. Wired: KB reader (`reasoning.js openDiseaseRef`, before the strip, which then skips
    them), CliniX lesson turns (`clinix-screens.js renderLesson`, keyed by skill id), SurgX chapters
    (`surgx-screens.js relatedPictures`), PrepNucleus steps with no picture of their own (`prep-lessons.js
    inlinePictures`). A changed paragraph simply loses its picture until the next build; rerun both steps after
    content or bank changes (bank item order must not change between the build and the map). `scripts/build-www.sh`
    copies `place/`. Kill switch: `?imginline=0` or `localStorage.smd_imginline = "0"`.
  - The reader shows a shorter article if opened before KB_ENRICHMENT loads; the map is keyed on the full one.
  - Tests: `test/run-imglib-inline-ui.mjs` (fundus after the funduscopy line, the old wrong pictures absent, no
    repeats, every module), map coverage and `blockKey` in `test/image-library.test.mjs`.
  - Fixed on the way: `captionOf` in the builder turned `{en, hi}` captions into "[object Object]" (505 Ophthalmós,
    Tokós and Narkē pictures).
