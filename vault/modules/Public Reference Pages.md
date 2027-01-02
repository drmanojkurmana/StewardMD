---
tags: [module, seo, pages]
---
# Public Reference Pages

Public, crawlable teaser pages at `https://stewardmd.in/ref/*` that answer high-intent clinical search queries and deep-link clinicians into the StewardMD mobile app.

## Switch and default
- **Server switch:** `SEO_PAGES_ON` read via `String(env && env.SEO_PAGES_ON) === "1"` in `functions/_ref_page.js` and `functions/_middleware.js`.
- **Default:** OFF (`404` on `/ref/*`; static `robots.txt` and `sitemap.xml` served unchanged).
- **Binding-limit note:** Do not add `SEO_PAGES_ON` to `wrangler.toml` `[vars]` / `[env.production.vars]` while off, because Cloudflare Pages production is near its 128 text-binding cap; set it via Pages dashboard env/secret when launching.

## Routes (only when `SEO_PAGES_ON === "1"`)
- `GET /ref/calculators/<id>` (all 875 calculators from `calculators.js`, `calculators-ext.js`, `calculators-how.js`)
- `GET /ref/drugs/<slug>` (top 200 NLEM 2022 drugs)
- `GET /ref/antibiogram/<state>` (14 state-level antibiogram summaries)
- `GET /sitemap.xml` (core static pages + all `/ref/*` URLs)
- `GET /robots.txt` (`Allow:` entries for the three `/ref/*/` prefixes + sitemap pointer; `Disallow: /` and `noindex` on preview hosts)

All other `/ref/*` paths (including `/ref`, `/ref/calculators`, unknown slugs, extra segments, and `.js`/`.json` suffixes) return `404`.

## Key files
- `tools/build-ref-pages.mjs` - build-time generator (`--check` verifies freshness against source clinical data)
- `functions/_ref_data.js` - generated limited teaser metadata (imported by Pages Functions; does not add static files under the 20,000-file Pages cap)
- `functions/_ref_page.js` - script-free HTML renderer with canonical URL, meta description, `MedicalWebPage` JSON-LD, `stewardmd://` deep link, App Store / Google Play badges, source citation, last-reviewed date, and strict CSP
- `functions/ref/[[path]].js` - Pages Function handler for `/ref/*`
- `functions/sitemap.xml.js` - dynamic XML sitemap when on, static passthrough when off
- `functions/robots.txt.js` - dynamic `robots.txt` when on, static passthrough when off
- `functions/_middleware.js` - narrow `/ref/*` allow-list gated by `SEO_PAGES_ON === "1"` and preview `noindex` enforcement

## Data-exposure boundary
Teaser data only:
- No full drug monographs (no PK, adverse effects, contraindications, renal/hepatic tables, or overdose sections)
- No full antibiogram organism-by-antibiotic matrices (up to 8 top-line phenotype indicators with `n >= 30`)
- No question bank items
- No PHI, no executable JavaScript, no em-dashes or en-dashes

## How to test
```bash
node tools/build-ref-pages.mjs --check
node --test --experimental-test-module-mocks test/seo-ref-generator.test.mjs test/seo-ref-pages.test.mjs test/site-gate.test.mjs test/pages-output.test.mjs
node test/run-gate-middleware.mjs
node test/run-seo-ref-ui.mjs
```

## Open owner decisions
1. **Launch switch:** Flip `SEO_PAGES_ON="1"` in Cloudflare Pages production environment when ready to open `/ref/*` to search crawlers.
2. **Calculator deep-link item routing:** Currently `stewardmd://calculators/<id>`, `stewardmd://drugs/<slug>`, and `stewardmd://antibiogram/<state>` open the corresponding module via `SMD_openRoute` in `home.js`; decide later if `native-bridge.js` / `home.js` should also pre-select the specific item by slug/id on launch.
3. **AASA / AssetLinks paths:** Confirm whether `/ref/*` should stay browser-rendered (for Googlebot + Safari/Chrome) or be added to Universal/App Links later.
