#!/usr/bin/env bash
# StewardMD — assemble the Capacitor web bundle (www/).
# The web app is buildless static files at the repo root. Capacitor copies ONE
# folder into the native apps, so this collects ONLY the runtime files (no .git,
# node_modules, docs, store-assets, test, functions, worker, kb source/build inputs).
# Run: npm run build:www   (also invoked by `npm run sync`).
set -euo pipefail
shopt -s nullglob
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WWW="$ROOT/www"
cd "$ROOT"

rm -rf "$WWW"
mkdir -p "$WWW" "$WWW/kb/dist" "$WWW/kb/ai" "$WWW/kb/treatments" "$WWW/kb/protocols"

# ── 1. Shipping HTML (exclude demos + site-verification pages) ────────────────
for f in index.html onboard-3d.html onboard-3d-world.html onboard-3d-pack.json privacy.html terms.html disclaimer.html support.html copyright.html; do
  [ -f "$f" ] && cp "$f" "$WWW/"
done

# ── 2. All root app JS (buildless app), minus the Capacitor config itself ─────
for f in *.js; do
  case "$f" in
    capacitor.config.js|capacitor.config.ts) : ;;   # native config, not a web asset
    pocketsteth-mock.js) : ;;   # test-only mock, never bundled (pocketsteth)
    *) cp "$f" "$WWW/" ;;
  esac
done
# Multi-hospital core (window.SMD_HOSPITALS, loaded by index.html before
# connect-agent-boot.js). The *.js loop above already copies it; this explicit
# guard keeps the native bundle complete even if that loop ever gains excludes.
[ -f drugs-safety.js ] && cp drugs-safety.js "$WWW/"
[ -f hospital-registry.js ] && cp hospital-registry.js "$WWW/"
[ -f research-ondevice-checkpoint.js ] && cp research-ondevice-checkpoint.js "$WWW/"
[ -f research-ondevice-jobs.js ] && cp research-ondevice-jobs.js "$WWW/"
[ -f research-ondevice-pdf.js ] && cp research-ondevice-pdf.js "$WWW/"
[ -f research-draft-options.js ] && cp research-draft-options.js "$WWW/"
[ -f research-humanizer.js ] && cp research-humanizer.js "$WWW/"
[ -f research-po-prompts.js ] && cp research-po-prompts.js "$WWW/"
[ -f research-po-gates.js ] && cp research-po-gates.js "$WWW/"
[ -f research-ondevice-draft.js ] && cp research-ondevice-draft.js "$WWW/"
[ -f research-stats-worker.js ] && cp research-stats-worker.js "$WWW/"
[ -f research-ondevice-stats.js ] && cp research-ondevice-stats.js "$WWW/"
[ -f research-roc-view.js ] && cp research-roc-view.js "$WWW/"
[ -f research-statfile.js ] && cp research-statfile.js "$WWW/"
[ -f research-screen-strobe.js ] && cp research-screen-strobe.js "$WWW/"
[ -f research-pdf-doc.js ] && cp research-pdf-doc.js "$WWW/"

# ── 2a. Root ES modules. prescription.js dynamic-imports /rx-build.mjs at runtime, so the native
# bundle needs it too; the *.js loop above never matched .mjs, which left that import unresolvable
# inside the app. ─────────────────────────────────────────────────────────────
for f in *.mjs; do
  case "$f" in
    *.test.mjs) : ;;          # node tests are not web assets
    *) cp "$f" "$WWW/" ;;
  esac
done

# ── 2b. Stylesheets (buildless CSS referenced by index.html / home.js) ────────
# index.html + home.js load /ui-v3.css at runtime (the whole .v3/.v4 home layout
# + base font-family live here). On web these are served from the repo root; the
# native bundle must include them or the home renders unstyled (serif + broken).
for f in *.css; do
  cp "$f" "$WWW/"
done

# ── 2d. Vendored libraries (bundled pdf.js) — loaded LOCALLY so PDF import works
# offline / in the native app where the CDN is unreachable (see loadPdfJs in
# icu.js / medlist.js, which try /vendor/pdfjs/ before the CDN fallback). ──────
[ -d vendor ] && cp -R vendor "$WWW/"
# Colour vision plates (MIT, opened by colour-plates-tool.js in the bedside tools).
[ -d colour-plates ] && cp -R colour-plates "$WWW/"

# ── 2e. Connect Hospital phone discovery engine (ES modules loaded via dynamic
# import() in the app WebView; connect-agent-onboarding.js is the only caller).
# Only the phone-runtime pieces ship: the phone engine itself, plus the shared
# discovery/policy/camofox-transport modules connect-agent/phone/** imports from.
if [ -d connect-agent/phone ]; then
  mkdir -p "$WWW/connect-agent/phone"
  cp connect-agent/phone/*.mjs "$WWW/connect-agent/phone/"
fi
for f in connect-agent/discovery.mjs connect-agent/policy.mjs connect-agent/camofox-client.mjs; do
  [ -f "$f" ] && mkdir -p "$WWW/connect-agent" && cp "$f" "$WWW/connect-agent/"
done

# Code Blue Inter variable font (self-hosted, OFL): must ship in www/fonts.
if [ -d fonts ]; then mkdir -p "$WWW/fonts"; cp fonts/* "$WWW/fonts/" 2>/dev/null || true; fi

# ── 3. Manifest + service worker ──────────────────────────────────────────────
[ -f site.webmanifest ] && cp site.webmanifest "$WWW/"
[ -f sw.js ] && cp sw.js "$WWW/"

# ── 4. Root icons / images ────────────────────────────────────────────────────
for f in *.png *.webp *.ico *.svg *.gif *.jpg *.jpeg; do
  cp "$f" "$WWW/"
done

# ── 4a. Self-hosted fonts (Material Symbols Rounded woff2) — the icon font MUST ship
# in the bundle, else the native WebView can't reach the CDN and every ligature icon
# renders as its text name ("monitor_heart"…). @font-face lives in redesign-system.css. ─
if [ -d assets/fonts ]; then mkdir -p "$WWW/assets/fonts"; cp assets/fonts/* "$WWW/assets/fonts/" 2>/dev/null || true; fi
# Knowledge Base clinical diagrams (kb-protocols.js "diagrams": annotated ECG/X-ray/CT SVGs under
# assets/kb-diagrams/, referenced as /assets/kb-diagrams/<name>.svg). Small vector files, so they
# ship in the bundle and render offline; without this the reader's <img> 404s on-device.
if [ -d assets/kb-diagrams ]; then mkdir -p "$WWW/assets/kb-diagrams"; cp assets/kb-diagrams/*.svg "$WWW/assets/kb-diagrams/" 2>/dev/null || true; fi
# The MaiK AI mark (maik-ai-mark.js injects it as a sprite for every "Ask MaiK" icon): one SVG, replaceable in place.
[ -f assets/maik-ai-mark.svg ] && mkdir -p "$WWW/assets" && cp assets/maik-ai-mark.svg "$WWW/assets/"
# ONCQIS brand: the vector mark (light + dark variants) that onco-home.js shows in its header, plus the
# transparent PNG lockup and a 1024px raster mark for anywhere an <img> needs a bitmap.
mkdir -p "$WWW/assets" && cp assets/oncqis-* "$WWW/assets/" 2>/dev/null || true
# MaiK logo (circle), the icon on every Ask MaiK entry: maik-ai-mark.js renders it at 128/256/512 px.
mkdir -p "$WWW/assets" && cp assets/maik-logo-*.webp "$WWW/assets/" 2>/dev/null || true
# Home hero (reference look): stethoscope crop cropped from the owner reference, ships offline + OTA.
[ -f assets/home-hero.webp ] && cp assets/home-hero.webp "$WWW/assets/"
# "You are the boss" clips + stills (boss-cele.js): boss-male/female .mp4 and their start/end .webp, about 3 MB.
# Code Blue example film (onboard-demos.js t_codeblue): the Apple Watch compression assist, about 1.5 MB.
if [ -d assets/codeblue ]; then mkdir -p "$WWW/assets/codeblue"; cp assets/codeblue/* "$WWW/assets/codeblue/" 2>/dev/null || true; fi
if [ -d assets/pocketsteth ]; then mkdir -p "$WWW/assets/pocketsteth"; cp assets/pocketsteth/*.webp "$WWW/assets/pocketsteth/"; fi  # PocketSteth body pictures (pocketsteth)
if [ -d assets/celebrate ]; then mkdir -p "$WWW/assets/celebrate"; cp assets/celebrate/* "$WWW/assets/celebrate/" 2>/dev/null || true; fi
[ -f assets/maik-mark-white.webp ] && cp assets/maik-mark-white.webp "$WWW/assets/"
# Knowledge Base real clinical images (authentic X-rays, CTs, ECGs, photographs under assets/kb-real-images/)
if [ -d assets/kb-real-images ]; then mkdir -p "$WWW/assets/kb-real-images"; cp assets/kb-real-images/* "$WWW/assets/kb-real-images/" 2>/dev/null || true; fi
# Endoscopy Lab real mucosa textures (tiles made from HyperKvasir photos, CC BY 4.0; credits in assets/endolab/CREDITS.md)
if [ -d assets/endolab ]; then mkdir -p "$WWW/assets/endolab"; cp assets/endolab/* "$WWW/assets/endolab/" 2>/dev/null || true; fi
# Learn-ECG atlas images (bundled ECGs for kardiox-content-pack.js lessons)
# Learn-ECG atlas images (~182 MB, 1,007 lessons) are intentionally NOT bundled — that would
# bloat the native download. They are served on-demand from Pages (stewardmd.in/assets/kardiox-learn);
# kardiox-screens.js rewrites /assets/kardiox-learn/* to the live origin when running natively.
# (To bundle them for full offline use instead, restore the cp here.)

# Study Studio geometry engine (WebAssembly, loaded by study-core.js).
[ -f assets/study-core.wasm ] && mkdir -p "$WWW/assets" && cp assets/study-core.wasm "$WWW/assets/"
# ── 4a-bis. Vendored third-party assets (e.g. FundX AI's local MediaPipe wasm/model
# under assets/vendor/mediapipe/). Copied recursively so a vendored copy actually ships
# in the bundle + OTA; without this the "vendor locally" path silently 404s at runtime. ─
if [ -d assets/vendor ]; then mkdir -p "$WWW/assets/vendor"; cp -R assets/vendor/. "$WWW/assets/vendor/" 2>/dev/null || true; fi

# ── 4b. Offline clinical bundle (native drug monographs, lazy-loaded by
# offline-clinical.js). Built by scripts/build-offline-clinical.mjs. ────────────
[ -f data/offline-clinical.json.gz ] && cp data/offline-clinical.json.gz "$WWW/"
# The 104 authored monographs the SQL-derived bundle never contained (scripts/build-clinical-supplement.mjs)
# and the name/class search index over both (scripts/build-clinical-index.mjs). Without the index the
# Drugs Database can only search the 109-molecule formulary in drugs.js and answers "No drugs match"
# for molecules whose full monograph is sitting in the bundle beside it.
[ -f data/clinical-supplement.json.gz ] && cp data/clinical-supplement.json.gz "$WWW/"
# Dose calculator rules (scripts/build-dose-rules.mjs), loaded lazily by the calculator.
[ -f data/dose-rules.json.gz ] && cp data/dose-rules.json.gz "$WWW/"
# Neonatal layer (smd_neo): the quoted clinical data files, fetched lazily by neo-*.js from /data/neo/.
# data/neo/sources.json.gz (provenance snapshots for scripts/neo/validate.mjs) is NOT shipped.
if [ -d data/neo ]; then mkdir -p "$WWW/data/neo"; cp data/neo/*.json "$WWW/data/neo/"; fi
# Adult normal values (adult-ref.js fetches /data/ref/adult-ref-values.json).
if [ -d data/ref ]; then mkdir -p "$WWW/data/ref"; cp data/ref/*.json "$WWW/data/ref/"; fi
# Ordinary words (opd-emr.js fetches /data/scribe/ordinary-words.json for the brand suggestions).
if [ -d data/scribe ]; then mkdir -p "$WWW/data/scribe"; cp data/scribe/*.json "$WWW/data/scribe/"; fi
# Today in Medical History (today-history.js fetches /data/history/MM.json). source/ is the raw input, not shipped.
if [ -d data/history ]; then mkdir -p "$WWW/data/history"; cp data/history/*.json "$WWW/data/history/"; fi
if [ -d data/history/img ]; then mkdir -p "$WWW/data/history/img"; cp data/history/img/*.webp "$WWW/data/history/img/" 2>/dev/null || true; fi
[ -f data/clinical-index.js ] && cp data/clinical-index.js "$WWW/"
# FDA-label monographs for drugs with no bundled record (scripts/build-fda-monographs.py): one small JSON per
# drug, fetched by offline-clinical.js when that drug is opened. Not in the bundle, so startup stays small.
if [ -d data/fda-labels ]; then mkdir -p "$WWW/data/fda-labels"; cp data/fda-labels/*.json "$WWW/data/fda-labels/"; fi
# StewardMD-authored DRAFT monographs (no regulatory label exists; shown only with smd_drug_drafts on).
if [ -d data/authored ]; then mkdir -p "$WWW/data/authored"; cp data/authored/*.json "$WWW/data/authored/"; fi
# India access on Clinical Bulletins cards (bulletins.js): NLEM 2022 (scripts/india/build_nlem.py) and, when the
# owner has run scripts/india/fetch-janaushadhi.mjs, the Jan Aushadhi price list. Read offline from the bundle.
if ls data/india/*.json >/dev/null 2>&1; then mkdir -p "$WWW/data/india"; cp data/india/*.json "$WWW/data/india/"; fi
# ResearchMD consent templates, 58-university guidelines, 208-institution crosswalk & logos.
[ -f data/research-consent-templates.json ] && mkdir -p "$WWW/data" && cp data/research-consent-templates.json "$WWW/data/"
[ -f data/indian-medical-universities.json ] && mkdir -p "$WWW/data" && cp data/indian-medical-universities.json "$WWW/data/"
[ -f data/institution-registry.json ] && mkdir -p "$WWW/data" && cp data/institution-registry.json "$WWW/data/"
if [ -d assets/india_medical_institution_logos ]; then mkdir -p "$WWW/assets/india_medical_institution_logos"; cp -R assets/india_medical_institution_logos/. "$WWW/assets/india_medical_institution_logos/"; fi
# CME/CPD state medical council requirements table (cme-store.js fetches /data/cme/councils.json).
if ls data/cme/*.json >/dev/null 2>&1; then mkdir -p "$WWW/data/cme"; cp data/cme/*.json "$WWW/data/cme/"; fi

# ── 4c. WardSynQ clinical surface ─────────────────────────────────────────────
# The EMR surface and the modules it imports. Copied WHOLE rather than cherry-picked:
# these are native ES modules that import each other by relative path, so a partial
# copy produces a surface that loads until it reaches the one module nobody listed.
#
# NOTE: shipping these files does NOT make WardSynQ reachable to a user. Nothing in
# the StewardMD app links to wardsynq.html and no flag turns it on; it is present so
# the offline shell and the assets are cached and testable, not so a clinician can
# open it. Reachability is a separate, deliberate decision that has not been taken.
# Medical Core: ES modules (dynamic-imported by medcore-boot.js) plus its clinical packs
# (units / freshness / change bands, fetched at runtime). The root *.js loop above already
# copies medcore-flags.js and medcore-boot.js; this ships the medcore/ directory they need.
if [ -d medcore ]; then
  mkdir -p "$WWW/medcore"
  cp -R medcore/. "$WWW/medcore/"
  echo "  medcore: $(find "$WWW/medcore" -type f | wc -l | tr -d ' ') files"
fi

if [ -d wardsynq ]; then
  mkdir -p "$WWW/wardsynq"
  cp -R wardsynq/. "$WWW/wardsynq/"
  # Test fixtures and seed data used only by node --test are not runtime assets.
  rm -rf "$WWW/wardsynq/data/"*.seed.json.bak 2>/dev/null || true
  echo "  wardsynq: $(find "$WWW/wardsynq" -type f | wc -l | tr -d ' ') files"
fi

# ── 5. Knowledge base — RUNTIME pieces only ───────────────────────────────────
# Loaded by index.html + steward-ai.browser.js; the 13 MB kb.index.json and all
# source/dev dirs (diseases, reference, validation, tools, schema, manifest…) are
# NOT fetched at runtime and are deliberately excluded.
for f in kb/dist/kb.core.js kb/dist/kb.clinical.js kb/dist/kb.othernames.js kb/dist/kb.enrichment.js \
         kb/dist/kb.enrichment.2.js kb/dist/kb.expanded.js kb/dist/kb.rag.js; do
  [ -f "$f" ] && cp "$f" "$WWW/kb/dist/"
done
# FASTUP 1.1: the same enrichment as ~1 MB JSON chunks + manifest (kb-loader.js, flag smd_fastup_kb).
# Derived from the two files above, so the data cannot drift. The scripts stay as the fallback.
# Costs about 43 MB on disk / 9.6 MB compressed while both forms ship; once smd_fastup_kb is default ON,
# drop the two scripts from www. SMD_FASTUP_KB_CHUNKS=0 skips the chunks (the flag then falls back).
if [ "${SMD_FASTUP_KB_CHUNKS:-1}" = "1" ] && [ -f kb/dist/kb.enrichment.js ] && [ -f kb/dist/kb.enrichment.2.js ]; then
  node tools/kb-enrich-chunks.mjs "$WWW/kb/dist/enrich" kb/dist
fi
[ -d kb/ai ] && cp -R kb/ai/. "$WWW/kb/ai/"
# Interactive pathway pages the KB reader opens in a frame (algorithms[].page)
[ -d kb/pathways ] && mkdir -p "$WWW/kb/pathways" && cp kb/pathways/*.html kb/pathways/pathway-theme.css kb/pathways/pathway-fit.js "$WWW/kb/pathways/"
# Each page repeats the same ~145 KB runtime: move those blocks into kb/pathways/_shared/ (420 -> 87 MB, pages
# unchanged; test/run-pathways-share-ui.mjs). SMD_PATHWAYS_SHARE=0 ships them inline as before.
if [ -d "$WWW/kb/pathways" ] && [ "${SMD_PATHWAYS_SHARE:-1}" = "1" ]; then node tools/pathways-share.mjs "$WWW/kb/pathways"; fi
# Schema v2 disease tables and flowcharts: 64 on-demand buckets (kb/tools/build-kb-v2.mjs), read by kb-v2-loader.js.
[ -d kb/dist/v2 ] && mkdir -p "$WWW/kb/dist/v2" && cp kb/dist/v2/*.json "$WWW/kb/dist/v2/"
# Image Library index (tools/build-image-library.mjs): one small JSON per system, lazy loaded by image-library.js.
[ -d kb/dist/imglib ] && mkdir -p "$WWW/kb/dist/imglib" && cp kb/dist/imglib/*.json "$WWW/kb/dist/imglib/"
# Redrawn textbook figure links for CliniX and PrepNucleus (tools/build-redraw-links.mjs); encrypted inside www/kb/.
[ -f kb/imglib/redraw-figures-links.json ] && mkdir -p "$WWW/kb/imglib" && cp kb/imglib/redraw-figures-links.json "$WWW/kb/imglib/"
# Which bank picture goes after which paragraph of each screen (tools/place-images.py; SMD_IMGLIB.inline reads it).
[ -d kb/dist/imglib/place ] && mkdir -p "$WWW/kb/dist/imglib/place" && cp kb/dist/imglib/place/*.json "$WWW/kb/dist/imglib/place/"
# Teaching animations (still WebP poster + AV1 and HEVC MP4) shared by every module; kb/imglib/gifs.json lists them for the Image Library.
# With SMD_REMOTE_MEDIA=1 they are left out below and load from R2 (app/media/anim/).
[ -d media/anim ] && mkdir -p "$WWW/media/anim" && cp media/anim/*.webp media/anim/*.mp4 "$WWW/media/anim/"
# Owner plates (kb/imglib/owner-plates.json): StewardMD original plates added straight to the
# Image Library. Always bundled (not a remote-media prefix), so they show offline and in OTA builds.
[ -d media/plates ] && mkdir -p "$WWW/media/plates" && cp media/plates/*.webp "$WWW/media/plates/"
# BugCompass 3D characters (~1.2 MB WebP): always bundled, so the Antibiogram tab works offline and is not
# subject to SMD_REMOTE_MEDIA (media/bugcompass is not a remote-media prefix).
[ -d media/bugcompass ] && mkdir -p "$WWW/media/bugcompass/bugs" "$WWW/media/bugcompass/warriors" && cp media/bugcompass/*.webp "$WWW/media/bugcompass/" 2>/dev/null; [ -d media/bugcompass ] && cp media/bugcompass/bugs/*.webp "$WWW/media/bugcompass/bugs/" && cp media/bugcompass/warriors/*.webp "$WWW/media/bugcompass/warriors/"
# Patient handouts: 64 on-demand buckets (kb/tools/build-handouts.mjs), plain JSON.
[ -d kb/dist/handouts ] && mkdir -p "$WWW/kb/dist/handouts" && cp kb/dist/handouts/*.json "$WWW/kb/dist/handouts/"
[ -d kb/treatments ] && cp -R kb/treatments/. "$WWW/kb/treatments/"
# Oncology protocol templates (static, plain JSON - same trust tier as kb/treatments, NOT the
# encrypted Pro KB). Fetched directly by the client, no kb-loader.js change (Phase 3).
[ -d kb/protocols ] && cp -R kb/protocols/. "$WWW/kb/protocols/"
# Knowledge Library clinical protocols (kb-protocols.js): the catalogue + one JSON per protocol, plain
# static content in the same trust tier. Built/validated by scripts/build-clinical-protocols.mjs.
[ -d kb/cards ] && mkdir -p "$WWW/kb/cards" && cp kb/cards/*.json "$WWW/kb/cards/"   # offline MaiK card answers
[ -d kb/clinical-protocols ] && mkdir -p "$WWW/kb/clinical-protocols" && cp kb/clinical-protocols/*.json "$WWW/kb/clinical-protocols/"
# Specialty kits (specialty-kits.js): the built kit bundle, plus the WHO growth-standard LMS tables the
# paediatric growth tool fetches on first use. Plain static content, same trust tier. Built/validated by
# scripts/build-specialty-kits.mjs (kits) and scripts/build-who-growth.mjs (growth tables).
[ -f kb/specialty-kits/kits.json ] && mkdir -p "$WWW/kb/specialty-kits" && cp kb/specialty-kits/kits.json "$WWW/kb/specialty-kits/"
[ -f kb/growth/who-growth.json ] && mkdir -p "$WWW/kb/growth" && cp kb/growth/who-growth.json "$WWW/kb/growth/"
# Clinical documents (clinical-docs.js): consent templates + handout translations. scripts/build-documents.mjs.
[ -f kb/documents/documents.json ] && mkdir -p "$WWW/kb/documents" && cp kb/documents/documents.json "$WWW/kb/documents/"
# Antibiogram bundle (antibiogram-store.js): every source validated by scripts/build-antibiogram.mjs.
[ -f kb/antibiogram/antibiogram.json ] && mkdir -p "$WWW/kb/antibiogram" && cp kb/antibiogram/antibiogram.json "$WWW/kb/antibiogram/"
[ -f kb/antibiogram/antibiogram-detail.json ] && cp kb/antibiogram/antibiogram-detail.json "$WWW/kb/antibiogram/"
# ONCOTREE navigator graphs (static JSON; same trust tier as kb/protocols).
[ -d kb/oncotree ] && mkdir -p "$WWW/kb/oncotree" && cp -R kb/oncotree/. "$WWW/kb/oncotree/"
# Oncology reference catalogs: AJCC/TNM staging index, CTCAE catalog, irAE (IO toxicity) catalog -
# fetched at runtime by onco-staging.js / onco-ctcae.js / onco-iotox.js. (Was missing -> those views
# rendered empty on the device because the data never reached www/.)
[ -d kb/onco ] && mkdir -p "$WWW/kb/onco" && cp -R kb/onco/. "$WWW/kb/onco/"
# MaiK Ask clinical pathways (fetched at runtime by pathways.js SMD_PATHWAYS.loadAll)
# AnatoMotion (anatomotion-loader.js / anatomotion.mjs): the manifests (*.json) and the muscle facts ship in the bundle.
# The 3D geometry packs (*.<hash>.bin.gz) are NOT in git (owner 2026-12-18: "loads from server only on app so no one
# can steal it"): they live on R2 at prep-bank/app/anatomotion/ and the app loads them, signed in, through
# /api/prep/bank/app/anatomotion/ (tools/upload-app-media.mjs). A local pack (pipeline output, or fetched by the
# anatomotion-ui workflow) is copied for test builds only; SMD_REMOTE_MEDIA=1 (OTA) never ships one.
if [ -d anatomotion ]; then
  mkdir -p "$WWW/anatomotion"
  cp anatomotion/*.json "$WWW/anatomotion/"
  if [ "${SMD_REMOTE_MEDIA:-}" != "1" ]; then
    for f in anatomotion/*.bin.gz; do [ -f "$f" ] && cp "$f" "$WWW/anatomotion/"; done
  fi
fi

# RadioAnatome: ship the JSON but NOT the .webp slices -- those stay on Pages and
# atlas.js rewrites their URLs natively, mirroring kardiox-screens.js kxImg().
if [ -d atlas ]; then
  mkdir -p "$WWW/atlas"
  cp atlas/modules.json "$WWW/atlas/" 2>/dev/null || true
  # Structure search index + review-gated clinical notes (explicit allowlist: a new file here
  # silently does not ship unless it is named).
  for f in index.json notes.json; do [ -f "atlas/$f" ] && cp "atlas/$f" "$WWW/atlas/"; done
  for d in atlas/*/; do [ -f "$d/atlas.json" ] && mkdir -p "$WWW/$d" && cp "$d/atlas.json" "$WWW/$d"; done
  # 3D layer (atlas3d.js): ship the manifest + canonical index, NOT the 31 MB of .bin.gz
  # geometry -- atlas3d.js dataUrl() fetches those from the live origin natively.
  if [ -d atlas/3d ]; then
    mkdir -p "$WWW/atlas/3d"
    cp atlas/3d/manifest.json atlas/3d/index.json "$WWW/atlas/3d/" 2>/dev/null || true
  fi
  if [ -d atlas/anatoscale ]; then
    mkdir -p "$WWW/atlas/anatoscale"
    cp atlas/anatoscale/manifest.json "$WWW/atlas/anatoscale/" 2>/dev/null || true
    if [ "${SMD_REMOTE_MEDIA:-}" != "1" ]; then
      # only the packs the manifest names: replaced ones stay in the repository but not in the app
      for f in atlas/anatoscale/*.bin.gz; do [ -f "$f" ] && grep -q "$(basename "$f")" atlas/anatoscale/manifest.json && cp "$f" "$WWW/atlas/anatoscale/"; done
    fi
  fi
fi
# Ophthalmós: ship tracks.json + decks/*.json (JSON only, no images -- the 6,241 WebP
# fundus/OCT images stay off Pages, same reasoning as atlas above; images load from
# window.SMD_OPHTHALMOS_IMG once an R2 bucket is provisioned).
if [ -d ophthalmos ]; then
  mkdir -p "$WWW/ophthalmos/decks"
  cp ophthalmos/tracks.json "$WWW/ophthalmos/" 2>/dev/null || true
  cp ophthalmos/notes.json "$WWW/ophthalmos/" 2>/dev/null || true
  cp -R ophthalmos/decks/. "$WWW/ophthalmos/decks/"
  # Learn tab (ophthalmos-learn.js): index, glossary, lessons, diagrams and the ~1.6 MB media library
  # (photos, illustrations, animations + credits.json). Small, so it ships in the bundle and works offline;
  # the fundus/OCT deck images stay on R2. 107 lessons in 19 units; the app reads index.json at open and fetches a
  # lesson file only when it is opened. ophthalmos-explore.js / .css (Learn > Explore) ship with the root *.js / *.css.
  [ -d ophthalmos/learn ] && cp -R ophthalmos/learn "$WWW/ophthalmos/" && rm -f "$WWW/ophthalmos/learn/README.md"
  echo "  ophthalmos: $(find "$WWW/ophthalmos" -type f | wc -l | tr -d ' ') files"
fi
[ -d clinical-pathways ] && mkdir -p "$WWW/clinical-pathways" && cp -R clinical-pathways/. "$WWW/clinical-pathways/"
# CliniX clinical-learning content (catalog + skill packs + disease pathways + the media licence
# registry). All plain JSON, fetched at runtime by clinix-content.js on first open. This copy is
# load-bearing: without it the module loads, the tile appears, and every pathway renders empty on the
# device - exactly the kb/onco failure recorded above. Media assets are NOT copied: like
# assets/kardiox-learn/, they stay on Pages and clinix-content.js cxMedia() rewrites their URLs
# natively, so the native bundle never carries them.
[ -d clinix ] && mkdir -p "$WWW/clinix" && cp -R clinix/. "$WWW/clinix/"

# Offline ICD-10 index (icd/icd10.min.json, built by scripts/icd/build-offline-index.mjs) - the
# on-device fallback icd.js's window.SMD_ICD.localSearch() serves when maik-engine.js
# icdCandidates() can't reach /api/icd/search. Same rule and failure mode as clinix above: the
# root *.js glob copies icd.js, DATA DIRECTORIES ARE NOT COPIED - without this line the offline
# ICD lookup silently returns nothing on-device.
[ -d icd ] && mkdir -p "$WWW/icd" && cp -R icd/. "$WWW/icd/"

# SURGX content (protocols / procedures / steps / cases / evidence / media manifest). Same rule and
# the same failure mode as clinix above: root *.js and *.css are globbed, DATA DIRECTORIES ARE NOT.
# Without this line the module loads, the tile appears, and every section renders empty on the device.
# The surgical DECISION logic is not here - it lives in ws-surgery.js, which the root *.js glob
# already copies, so there is nothing extra to do for it.
[ -d surgx ] && mkdir -p "$WWW/surgx" && cp -R surgx/. "$WWW/surgx/"

# Tokós (tokos.js on the specialty engine): tracks, decks, rationale and CTG trace SVGs. Root tokos-*.js / tokos.css are globbed;
# the tokos/ DATA directory is not. tools/tokos-ctg-prep.mjs and docs/tokos are authoring only and do not ship.
[ -d tokos ] && mkdir -p "$WWW/tokos" && cp -R tokos/. "$WWW/tokos/"
# Learn authoring inputs (unit files, per-unit credits, the NMC competency list and map) are folded into learn/index.json,
# glossary.json and media/credits.json by tools/tokos-learn-index.mjs; the app never reads them.
rm -rf "$WWW/tokos/learn/units" "$WWW/tokos/learn/media"/credits-*.json "$WWW/tokos/learn/competencies.json" "$WWW/tokos/learn/competency-map.json"
# Tokós models (tokos-models/*.js, listed in tokos/models.json and loaded on first open by tokos-loader.js): a
# subdirectory, so the root *.js glob misses it. The engine files (specialty-*.js, specialty.css) are root globs.
[ -d tokos-models ] && mkdir -p "$WWW/tokos-models" && cp -R tokos-models/. "$WWW/tokos-models/"
# Narkē (narke.js on the specialty engine, Anaesthesia): the same layout as Tokós. Unit sources, per-unit credits and
# the competency files are build inputs for tools/tokos-learn-index.mjs; the app never reads them.
[ -d narke ] && mkdir -p "$WWW/narke" && cp -R narke/. "$WWW/narke/"
rm -rf "$WWW/narke/learn/units" "$WWW/narke/learn/media"/credits-*.json "$WWW/narke/learn/competencies.json" "$WWW/narke/learn/competency-map.json"
[ -d narke-models ] && mkdir -p "$WWW/narke-models" && cp -R narke-models/. "$WWW/narke-models/"
# Otós (otos.js on the specialty engine, Ear, Nose and Throat): the same layout as Tokós.
[ -d otos ] && mkdir -p "$WWW/otos" && cp -R otos/. "$WWW/otos/"
rm -rf "$WWW/otos/learn/units" "$WWW/otos/learn/media"/credits-*.json "$WWW/otos/learn/competencies.json" "$WWW/otos/learn/competency-map.json" "$WWW/otos/vertigo/truth.json"
# The shared 3D patient (specialty-patient.mjs). Dropped again below when the media comes from R2.
[ -d patient ] && mkdir -p "$WWW/patient" && cp patient/*.glb patient/*.webp "$WWW/patient/"
# The living patient (living-exam.js, living-face*.mjs at the root): shape, skin and eyes of three made-up people. Small enough to ship inside the app, so it works offline.
[ -d living-face ] && mkdir -p "$WWW/living-face" && cp living-face/* "$WWW/living-face/"
[ -d otos-models ] && mkdir -p "$WWW/otos-models" && cp -R otos-models/. "$WWW/otos-models/"
# Psychē (psyche.js on the specialty engine, Psychiatry): content only, no models folder.
[ -d psyche ] && mkdir -p "$WWW/psyche" && cp -R psyche/. "$WWW/psyche/" && rm -rf "$WWW/psyche/learn/units"
# Ostéon (osteon.js on the specialty engine, Orthopaedics): content and drawn films, no models folder.
[ -d osteon ] && mkdir -p "$WWW/osteon" && cp -R osteon/. "$WWW/osteon/" && rm -rf "$WWW/osteon/learn/units"
# Neûron (neuron.js on the specialty engine, Neurology): the same layout. The check table is for tests only.
[ -d neuron ] && mkdir -p "$WWW/neuron" && cp -R neuron/. "$WWW/neuron/" && rm -rf "$WWW/neuron/lesion/truth.json" "$WWW/neuron/learn/units"
[ -d neuron-models ] && mkdir -p "$WWW/neuron-models" && cp -R neuron-models/. "$WWW/neuron-models/"
# Kardia (kardia.js on the specialty engine, Echo + ECG learning): the same layout as Tokós. The root
# kardia-*.js / kardia.css files are copied by the root globs; the kardia/ DATA directory is not, so it
# needs this line (tracks.json, fetched on first open by the engine). Same failure mode as clinix/surgx:
# without it the module loads, the tile appears, and the first open renders the load-error state.
[ -d kardia ] && mkdir -p "$WWW/kardia" && cp -R kardia/. "$WWW/kardia/"
# EchoSuite Probe Lab (Echo Lab default pane, owner 2026-10-26): the whole
# local copy under kardia/probelab/ ships so it works offline in the app.
# The recursive copy above already carries it; this explicit copy keeps
# that guarantee if the kardia copy ever gains excludes.
# The loader fetches sim/AorticTrial.rgba via its packed .gz; shipping both breaks
# Android mergeDebugAssets ("Duplicate resources"), so drop the raw copy.
if [ -d kardia/probelab ]; then mkdir -p "$WWW/kardia/probelab"; cp -R kardia/probelab/. "$WWW/kardia/probelab/"; rm -f "$WWW/kardia/probelab/assets/sim/AorticTrial.rgba"; echo "  probelab: $(find "$WWW/kardia/probelab" -type f | wc -l | tr -d ' ') files"; fi
# AngioView coronary simulator (Angio Lab tab): the whole local copy under
# kardia/angiolab/ ships so the lab works offline in the app. The recursive
# copy above already carries it; this explicit copy keeps that guarantee
# if the kardia copy ever gains excludes.
if [ -d kardia/angiolab ]; then mkdir -p "$WWW/kardia/angiolab"; cp -R kardia/angiolab/. "$WWW/kardia/angiolab/"; echo "  angiolab: $(find "$WWW/kardia/angiolab" -type f | wc -l | tr -d ' ') files"; fi
# Bundled real echo clips (kardia/media/clips/*.mp4, de-identified, with
# credits merged into kardia/media/credits.json): they ship inside the app
# so Scan Lab and Echo Lab play them offline with no hosting. The recursive
# copy above already carries them; this explicit copy keeps that guarantee
# if the kardia copy ever gains excludes.
if [ -d kardia/media/clips ]; then mkdir -p "$WWW/kardia/media/clips"; cp kardia/media/clips/*.mp4 "$WWW/kardia/media/clips/" 2>/dev/null || true; fi
# Scan Lab body models (kardia/media/k2-assets/: manifest + GLB/bin.gz, about
# 4.9 MB) and calculator figure media (kardia/media/calc/): bundled so the
# body loads on-device offline at /kardia/media/k2-assets/manifest.json.
# The recursive copy above already carries them; these explicit copies keep
# that guarantee if the kardia copy ever gains excludes.
if [ -d kardia/media/k2-assets ]; then mkdir -p "$WWW/kardia/media/k2-assets"; cp kardia/media/k2-assets/* "$WWW/kardia/media/k2-assets/" 2>/dev/null || true; fi
if [ -d kardia/media/calc ]; then mkdir -p "$WWW/kardia/media/calc"; cp kardia/media/calc/* "$WWW/kardia/media/calc/" 2>/dev/null || true; fi
# K3 Sim renderer (Cine / Sim switch): lazy loaded only when Sim is first
# chosen, so it must ship in www without joining the boot bundle.
if [ -d kardia/media/k3-volume ]; then mkdir -p "$WWW/kardia/media/k3-volume"; cp kardia/media/k3-volume/* "$WWW/kardia/media/k3-volume/" 2>/dev/null || true; fi

# PrepNucleus (prep.js, loaded by prep-loader.js): the module tree and the per-subject index files (MCQ counts) ship
# in the app, about 1 MB. The question files (prep/bank/v1/*/mcq/, search.json, about 180 MB) do NOT: the app fetches
# a module from /api/prep/bank/ (R2) the first time it opens and keeps it in IndexedDB. prep/build and prep/fill are
# build-tool outputs, never shipped.
if [ -f prep/taxonomy.json ]; then
  mkdir -p "$WWW/prep" && cp prep/taxonomy.json "$WWW/prep/"
  # Public accuracy numbers (tools/prep-accuracy.mjs; PrepSocial.openAccuracy() reads it), a few KB.
  [ -f prep/accuracy.json ] && cp prep/accuracy.json "$WWW/prep/"
  # MaiK lines (prep.js, after a set) and the device table for Ask MaiK on this phone (prep-ask.js), a few KB each.
  for j in maik-lines device-capability; do [ -f "prep/$j.json" ] && cp "prep/$j.json" "$WWW/prep/"; done
  [ -d prep/profiles ] && mkdir -p "$WWW/prep/profiles" && cp prep/profiles/*.json "$WWW/prep/profiles/"
  # Nucleus360 topic list and floor map (prep-nucleus360.js reads prep/nucleus360/topics.json from the app bundle; without it the hub is empty).
  [ -d prep/nucleus360 ] && mkdir -p "$WWW/prep/nucleus360" && cp prep/nucleus360/*.json "$WWW/prep/nucleus360/"
  # Illustrations (home sky, brand banner, logo icon, onboarding, finish screens, Arena lobby, empty states).
  [ -d prep/art ] && mkdir -p "$WWW/prep/art" && for a in prep/art/*.webp; do case "$a" in *-4k.webp) ;; *) cp "$a" "$WWW/prep/art/";; esac; done  # 4K masters and PNGs stay out of the app bundle
  # Startup logo reveal clips (vertical + horizontal MP4s and start/end stills, prep-startup.js).
  [ -d prep/startup ] && mkdir -p "$WWW/prep/startup" && cp prep/startup/* "$WWW/prep/startup/" 2>/dev/null || true
  BV=$(sed -n 's/.*VER = G.SMD_PREP_BANK_VER || "\(v[0-9]*\)".*/\1/p' prep.js); for ix in prep/bank/${BV:-v1}/*/index.json; do [ -f "$ix" ] && mkdir -p "$WWW/$(dirname "$ix")" && cp "$ix" "$WWW/$ix"; done
  # The bank manifest (a few KB): prep.js stamps cached module files with each subject's bytes from it, so a module file
  # republished in place (explanations added) is fetched again instead of served from IndexedDB forever.
  [ -f "prep/bank/${BV:-v1}/manifest.json" ] && cp "prep/bank/${BV:-v1}/manifest.json" "$WWW/prep/bank/${BV:-v1}/"
  # A subject piloted in its own bank version (taxonomy "bv", e.g. ss-radiology in v6) ships that version's index.
  for p in $(node -e 'const t=require("./prep/taxonomy.json");for(const b of t.branches)for(const s of b.subjects)if(s.bv)console.log(s.bv+"/"+s.id)' 2>/dev/null); do ix="prep/bank/$p/index.json"; [ -f "$ix" ] && mkdir -p "$WWW/$(dirname "$ix")" && cp "$ix" "$WWW/$ix"; done
  # Overlay item counts per module (tools/prep-overlay-counts.mjs, a few KB): the module and subject counts include them.
  [ -f prep/bank/overlay-counts.json ] && mkdir -p "$WWW/prep/bank" && cp prep/bank/overlay-counts.json "$WWW/prep/bank/"
  # Lessons (prep-lessons.js): the committed pilot lessons, their index and their original diagrams, a few KB each.
  # tools/prep-lessons.mjs work files (prep/lessons/work) never ship.
  # Image learning manifests (prep-imglearn.js Eye and PSM atlases; prep-play.js spot diagnosis): read from the bundle at
  # prep/imglearn/*.json, the images themselves from R2 through /api/prep/bank/img/. Without these the atlases are empty.
  [ -d prep/imglearn ] && mkdir -p "$WWW/prep/imglearn" && cp prep/imglearn/*.json "$WWW/prep/imglearn/"
  if [ -f prep/lessons/v1/index.json ]; then
    mkdir -p "$WWW/prep/lessons/v1" && cp prep/lessons/v1/*.json "$WWW/prep/lessons/v1/"
    [ -d prep/lessons/media ] && mkdir -p "$WWW/prep/lessons/media" && cp prep/lessons/media/* "$WWW/prep/lessons/media/"
  fi
  # Natural lesson voice (prep-voice.js): nothing to copy here. The runtime ships from vendor/phonon-tts (copied with vendor/), the
  # 64.5 MB model is not bundled: the app downloads it from Hugging Face on the first tap of Play.
  # Interactive figures (fig-viewer.js): self-contained pages built with the Anima kit (MIT), dark + light, with their licence.
  # Guided tour helpers (fig-guide.js, loaded beside fig-viewer.js). The root *.js loop already copies it;
  # this keeps the file if that loop ever gains an exclude.
  [ -f fig-guide.js ] && cp fig-guide.js "$WWW/"
  if [ -d prep/figures ]; then
    mkdir -p "$WWW/prep/figures" && cp prep/figures/*.html prep/figures/figures.json prep/figures/ANIMA-LICENSE.txt prep/figures/ANATOMY-LICENSE.txt "$WWW/prep/figures/"
    # Mechanism mastery (fig-viewer.js "Steps" sheet): Trigger, Target, Mechanism, Manifestation, Intervention per figure.
    [ -f prep/figures/mastery.json ] && cp prep/figures/mastery.json "$WWW/prep/figures/"
    # One page per figure: the light twins are the dark pages with one attribute changed (about 42 MB). The dark
    # page switches itself to light from the frame name fig-viewer.js gives it. SMD_KEEP_FIG_TWINS=1 ships both.
    if [ "${SMD_KEEP_FIG_TWINS:-}" != "1" ]; then node "$ROOT/scripts/slim-figures.mjs" "$WWW" || { echo "  figure slim FAILED"; exit 1; }; fi
  fi
  # Cards (prep-flash.js): the committed pilot decks and their index (occlusion images come from prep/lessons/media).
  # A full generated set (prep/cards/gen) goes to R2, not here; tools/prep-cards.mjs work files never ship.
  if [ -f prep/cards/v1/index.json ]; then
    mkdir -p "$WWW/prep/cards/v1" && cp prep/cards/v1/*.json "$WWW/prep/cards/v1/"
  fi
fi

# NMC Logbook curriculum packs + assessment templates. Same rule and the same failure mode as clinix
# and surgx above: the root *.js glob copies the module code, DATA DIRECTORIES ARE NOT COPIED. Without
# this line pglog loads, the tile appears, and every requirement list is empty on the device — which
# for THIS module means a logbook that cannot tell a resident what the NMC requires. These are small
# plain-JSON files (well under a MB in total), so they are bundled rather than fetched from Pages.
[ -d pglog ] && mkdir -p "$WWW/pglog" && cp -R pglog/. "$WWW/pglog/"
# NOTE: pglog-sources/ (the extracted text of the NMC PDFs, ~900 KB) is deliberately NOT copied. It is
# the evidence the provenance test checks the packs against, not a runtime asset, and it lives outside
# pglog/ precisely so this line cannot pick it up.

# ── 4z. Learning content served from R2 on first view (owner 2026-11-12) ─────────────────────────────────────
# SMD_REMOTE_MEDIA=1 leaves the bundled PrepNucleus lesson files and diagrams and the CliniX photos OUT of the app and
# sets window.SMD_REMOTE_MEDIA_ON=1: prep-lessons.js then reads lessons from /api/prep/bank/app/prep/lessons/v1/ and
# remote-media.js loads the pictures from /api/prep/bank/app/<same path>, signed-in only, kept on the phone after the
# first view. ONLY build with it after tools/upload-app-media.mjs has put the same files on R2 (it prints a check),
# otherwise those lessons and photos are missing from the app. Unset (default): everything ships as before.
if [ "${SMD_REMOTE_MEDIA:-}" = "1" ]; then
  find "$WWW/prep/lessons/v1" -name '*.json' ! -name 'index.json' -delete 2>/dev/null || true
  find "$WWW/prep/lessons/media" -type f \( -name '*.svg' -o -name '*.webp' \) -delete 2>/dev/null || true
  rm -rf "$WWW/clinix/media/practicals" "$WWW/clinix/media/skills" "$WWW/media/anim"
  # Two small files stay (0.2 MB): the first-open tour shows the Otos ear canal and the room behind the couch before sign-in.
  find "$WWW/patient" -type f ! -name 'labyrinth-1.glb' ! -name 'room-1.webp' -delete 2>/dev/null || true
  # Pictures and clips only. Every .json stays (manifests and credits). SurgX GIFs stay (three files).
  # ProbeLab stays: its iframe loads hashed scripts that fetch same-origin files and never see this loader.
  # Tokos explorer mechanism frames stay: they are not under tokos/media or tokos/learn.
  find "$WWW/surgx/media" -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' \) -delete 2>/dev/null || true
  find "$WWW/kardia/media/clips" -type f -name '*.mp4' -delete 2>/dev/null || true
  # CliniX Heart and Lung sounds clips (AAC audio in .mp4, ~12 MB). The lesson JSON stays; clinix-sounds.js resolves each clip.
  rm -rf "$WWW/clinix/heart-sounds/audio" "$WWW/clinix/lung-sounds/audio"
  find "$WWW/kardia/learn/diagrams" -type f -name '*.svg' -delete 2>/dev/null || true
  find "$WWW/tokos/media" -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.svg' \) -delete 2>/dev/null || true
  find "$WWW/tokos/learn" -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.svg' \) -delete 2>/dev/null || true
  find "$WWW/ophthalmos/learn/media" -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.svg' \) -delete 2>/dev/null || true
  find "$WWW/ophthalmos/learn/diagrams" -type f \( -name '*.svg' -o -name '*.webp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' \) -delete 2>/dev/null || true
  grep -q "window.SMD_REMOTE_MEDIA_ON=0;" "$WWW/index.html" || { echo "  remote media: index.html has no SMD_REMOTE_MEDIA_ON flag"; exit 1; }
  sed -i.bak 's/window\.SMD_REMOTE_MEDIA_ON=0;/window.SMD_REMOTE_MEDIA_ON=1;/' "$WWW/index.html" && rm -f "$WWW/index.html.bak"
  echo "  remote media: lessons, diagrams, CliniX photos, SurgX, Kardia clips, Tokos and Ophthalmos pictures load from R2 (SMD_REMOTE_MEDIA_ON=1)"
fi

# ── 5a. No textbook citations or page numbers in the shipped bundle (copyright, owner 2026-09-24) ─────
# Specific citations become the subject's standard-textbook line, page/chapter locators are removed;
# the repo keeps its authoring provenance. Runs BEFORE encryption so the .enc blobs are clean too.
# SMD_KEEP_SOURCES=1 skips it (internal/debug builds only).
if [ "${SMD_KEEP_SOURCES:-}" != "1" ]; then
  node "$ROOT/scripts/sanitize-sources.mjs" "$WWW" || { echo "  source sanitize FAILED"; exit 1; }
fi

# ── 5b. Minify bundled JSON (whitespace only; the app reads every one with JSON.parse). The repo keeps the
# pretty-printed sources. SMD_KEEP_JSON_PRETTY=1 skips it. ────────────────────────────────────────────────
if [ "${SMD_KEEP_JSON_PRETTY:-}" != "1" ]; then
  node "$ROOT/scripts/minify-json.mjs" "$WWW" || { echo "  json minify FAILED"; exit 1; }
fi

# Native-only license lock (Phase 2b): when KB_ENCRYPT=1 (+ env KB_KEY = the server APP_KB_KEY secret,
# base64 32B), AES-GCM-encrypt the KB blobs the loader gates, ship ONLY the .enc (drop the plaintext KB),
# and flip window.SMD_KB_ENC=1 so kb-loader.js takes the licensed path. Default (unset) = plaintext, unchanged.
if [ "${KB_ENCRYPT:-}" = "1" ]; then
  [ -n "${KB_KEY:-}" ] || { echo "  KB_ENCRYPT=1 requires env KB_KEY (base64 32-byte key = the APP_KB_KEY Pages secret)"; exit 1; }
  KBENC="kb/dist/kb.core.js kb/dist/kb.clinical.js kb/dist/kb.othernames.js kb/dist/kb.enrichment.js kb/dist/kb.enrichment.2.js kb/dist/kb.expanded.js"
  # read the SANITIZED copies in www/ (not the repo sources), so the encrypted KB carries no citations
  ( cd "$WWW" && node "$ROOT/scripts/encrypt-kb.mjs" --out "$WWW" $KBENC >/dev/null ) || { echo "  KB encrypt FAILED"; exit 1; }
  for f in $KBENC; do rm -f "$WWW/$f"; done   # ship ONLY the .enc; the plaintext KB never reaches the bundle
  [ -f "$WWW/index.html" ] && sed -i.bak 's/window\.SMD_KB_ENC=0;/window.SMD_KB_ENC=1;/' "$WWW/index.html" && rm -f "$WWW/index.html.bak"
  echo "  KB ENCRYPTED (SMD_KB_ENC=1, .enc only; plaintext KB dropped from www/)"
fi

# Content JSON encryption (Security 4 / SMDE1): AES-256-GCM in place under www/{kb,data,prep/lessons,
# prep/bank,prep/nucleus360}. Release CI sets CONTENT_ENCRYPT=1 (or inherits it from KB_ENCRYPT=1) with
# SMD_CONTENT_KEY + SMD_CONTENT_KEY_ID; local dev skips and ships plain JSON unless asked.
if [ "${CONTENT_ENCRYPT:-}" = "1" ] || { [ "${KB_ENCRYPT:-}" = "1" ] && [ -n "${SMD_CONTENT_KEY:-}" ]; }; then
  export CONTENT_ENCRYPT=1
  [ -n "${SMD_CONTENT_KEY:-}" ] && [ -n "${SMD_CONTENT_KEY_ID:-}" ] || {
    echo "  CONTENT_ENCRYPT=1 requires env SMD_CONTENT_KEY (base64 32B) and SMD_CONTENT_KEY_ID"; exit 1;
  }
  node "$ROOT/tools/encrypt-bundle.mjs" --root "$WWW" --require || { echo "  content encrypt FAILED"; exit 1; }
  echo "  CONTENT JSON ENCRYPTED (SMDE1 under kb/ data/ prep/{lessons,bank,nucleus360})"
elif [ -n "${CI:-}${GITHUB_ACTIONS:-}" ] && [ "${SMD_RELEASE:-}" = "1" ]; then
  echo "  CONTENT ENCRYPT missing in CI release build (set CONTENT_ENCRYPT=1 + SMD_CONTENT_KEY + SMD_CONTENT_KEY_ID)"; exit 1
else
  echo "  content JSON left plain (set CONTENT_ENCRYPT=1 to encrypt)"
fi

# Connect EMR owner console (bundled so the owner-only in-app "Connect EMR" button in home.js opens it in-app).
[ -f admin/connect-emr.html ] && cp admin/connect-emr.html "$WWW/connect-emr.html"

# ── 6. Stamp a UNIQUE build number into the version display ───────────────────
# Every build:www stamps the current git commit-count as the build number into the
# About "· build N" line, so each build is uniquely identifiable (like the gold-NNN
# cache tags). The source keeps a placeholder; the shipped www/ always gets the real
# number, so the About page reflects exactly which build is running.
BN="$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 0)"
if [ "$BN" != "0" ] && [ -f "$WWW/index.html" ]; then
  sed -i.bak "s/· build [0-9][0-9]*/· build $BN/g" "$WWW/index.html" && rm -f "$WWW/index.html.bak"
  echo "  build: #$BN"
fi

# ── summary ───────────────────────────────────────────────────────────────────
echo "www/ assembled at: $WWW"
echo "  size:  $(du -sh "$WWW" | cut -f1)"
echo "  files: $(find "$WWW" -type f | wc -l | tr -d ' ')"
echo "  html:  $(cd "$WWW" && ls *.html 2>/dev/null | tr '\n' ' ')"
