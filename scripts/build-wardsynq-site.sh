#!/usr/bin/env bash
# scripts/build-wardsynq-site.sh - assemble and (optionally) deploy wardsynq.com.
#
# wardsynq.com is the Cloudflare Pages project "wardsynq" (direct upload, no git build). This script
# copies the door (wardsynq/site), the SAME clinical surfaces the StewardMD app ships (ward.js,
# discharge.js, patient-register.js, the OPD console, the order-safety workstation) and the assets
# they load into dist-wardsynq/, then `wrangler pages deploy` publishes it. /api/* is forwarded to
# stewardmd.in by dist-wardsynq/_worker.js, so nothing here needs a binding.
#
#   scripts/build-wardsynq-site.sh            build only
#   scripts/build-wardsynq-site.sh --deploy   build and publish to wardsynq.com
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist-wardsynq"
rm -rf "$OUT"
mkdir -p "$OUT/wardsynq/site" "$OUT/wardsynq/ui" "$OUT/wardsynq/adapters" "$OUT/wardsynq/data" "$OUT/assets/fonts" "$OUT/data" "$OUT/kb/protocols"

cp "$ROOT/wardsynq/site/index.html" "$OUT/index.html"
# The patient and family portal (P2.9): its own page, no staff session. portal.js rides the *.js copy below.
cp "$ROOT/wardsynq/site/portal.html" "$OUT/portal.html"
# The same page at the address Admin offers by default for links in patient messages (pages/engage.js). Without this
# copy a patient following that link met the staff sign-in page.
cp "$ROOT/wardsynq/site/portal.html" "$OUT/wardsynq/site/portal.html"
cp "$ROOT/wardsynq/site/_worker.js" "$OUT/_worker.js"
cp "$ROOT/wardsynq/site/"*.js "$ROOT/wardsynq/site/"*.css "$ROOT/wardsynq/site/"*.webmanifest "$OUT/wardsynq/site/"
rm -f "$OUT/wardsynq/site/_worker.js"
cp -R "$ROOT/wardsynq/site/pages" "$OUT/wardsynq/site/pages"
# Per-language catalogs (D6): one file per language, loaded on demand by portal.js's switcher.
cp -R "$ROOT/wardsynq/site/i18n" "$OUT/wardsynq/site/i18n"

# The clinical surfaces, byte-identical to what the app runs.
# discharge.css was missing from this list until 2026-09-12. discharge.js shipped without it, so the
# discharge summary rendered on wardsynq.com with NO stylesheet at all: no card layout, no
# positioning (it fell into normal page flow underneath the ward overlay and looked like it had not
# opened), every Material Symbols ligature printed as its own name — "medicationMedications",
# "fact_checkProvenance" — and the print stylesheet was absent, which is why the printed PDF came out
# as unstyled running text. One file, four symptoms.
for f in hospital-auth.js ward.js ward-offline.js ward-labels.js ward-dicom-viewer.js opd-pulse-model.js opd-offline-desk.js opd-live.js opd-dashboard.js opd-dashboard.css ward.css discharge.js discharge.css patient-register.js patient-register.css opd.html opd-display.html clinic-billing.html; do
  cp "$ROOT/$f" "$OUT/$f"
done
# What the OPD console, the cashier station and the wall display load beside the files above: file-label barcode
# and QR, NFC, the ID scanner, the number helper, motion and iPad styles, the logo. They were missing until
# 2026-12-28 with no visible error: Pages answers a missing path with the sign-in page, so the scanner, NFC and
# label codes were simply not there. test/wardsynq-site-build.test.mjs runs this script and fails if any page
# or script here refers to a file that is not in the output.
for f in motion.css ipad-hospital.css smd-num.js pglog-qr.js barcode128.js smd-nfc.js steward-identity-resolver.js smd-identity-scanner.js logo.png; do
  cp "$ROOT/$f" "$OUT/$f"
done
# The published legal and help pages, byte-identical to stewardmd.in: /privacy, /terms, /support, /copyright,
# /disclaimer, /refunds. Pages serves name.html at /name.
for f in privacy.html terms.html support.html copyright.html disclaimer.html refunds.html; do
  cp "$ROOT/$f" "$OUT/$f"
done
# The QR encoder (MIT, vendored) the Patients page draws ABDM Scan and Share counter QR codes with.
mkdir -p "$OUT/vendor" && cp "$ROOT/vendor/qrcode-generator.js" "$OUT/vendor/qrcode-generator.js"
# The order-safety workstation and the WardSynQ client libraries it imports.
cp "$ROOT/wardsynq/ui/"* "$OUT/wardsynq/ui/" 2>/dev/null || true
cp -R "$ROOT/wardsynq/ui/brand" "$OUT/wardsynq/ui/brand"
cp "$ROOT/wardsynq/"*.js "$OUT/wardsynq/"
cp "$ROOT/wardsynq/adapters/"*.js "$OUT/wardsynq/adapters/"
cp "$ROOT/wardsynq/data/"*.json "$OUT/wardsynq/data/"
cp "$ROOT/data/interaction-rules.json" "$OUT/data/"
# Fonts the ward, the OPD console and the door self-host (no CDN at first paint).
cp "$ROOT/assets/fonts/"*.woff2 "$OUT/assets/fonts/"
# Oncology protocol templates the OPD console loads client-side.
cp "$ROOT/kb/protocols/"*.json "$OUT/kb/protocols/" 2>/dev/null || true

# Nothing under this site is a public page.
# OPS-06/F6: this ships the SAME clinical surfaces the StewardMD app ships (ward.js, discharge.js,
# patient-register.js, the OPD console, the order-safety workstation), but until now had none of the
# four headers the root _headers file (stewardmd.in) already carries. With no X-Frame-Options/
# frame-ancestors, an attacker could <iframe> a ward board or a critical-result acknowledgement screen
# and mount a clickjacking/UI-redress attack against a logged-in clinician (auth here is header/token
# via localStorage, not cookies, so a framed page still renders the signed-in state). Missing HSTS
# means a hospital-WiFi downgrade attempt on a first-touch connection is not blocked by the browser.
# Mirrors the root _headers file's four headers and ENFORCES a Content-Security-Policy (owner decision
# 2026-10-04, after OPS-27 shipped it Report-Only). No report endpoint exists (no report-uri/report-to), so
# the policy was checked in a real browser instead: every page this site serves, with the policy enforced and
# a report-uri pointed at a local collector (see the PR for the violations found and what was allowed).
#
#   script-src: 'unsafe-inline' stays. index.html, opd.html and clinic-billing.html each ship inline <script>
#     blocks, and ward.js builds markup with inline onchange= handlers; dropping it needs nonces or hashes
#     and a rewrite of those handlers. 'unsafe-eval' is NOT allowed and nothing needs it.
#   https://www.gstatic.com            the Firebase compat SDK scripts.
#   https://apis.google.com            Firebase signInWithPopup (Google sign-in on the door) loads gapi from here.
#   cdn.jsdelivr.net .../dicomParser.min.js   the DICOM viewer's parser, ONE exact file (not the whole CDN),
#     and it is also pinned by an SRI hash in ward-dicom-viewer.js. Keep this URL equal to PARSER_URL there.
#   frame-src https://stewardmd-498ec.firebaseapp.com   Firebase's sign-in popup helper frame.
#   connect-src https://stewardmd.in   opd.html and clinic-billing.html call the record service directly
#     when served from wardsynq.com (stewardmd.in answers CORS for the wardsynq.com origin). The Firebase
#     hosts are the account sign-in.
#   frame-ancestors 'none' (also in its own always-enforced header) and X-Frame-Options DENY stop clickjacking.
#
# Caching. Pages, data and the stamp: no-store, never kept. Scripts and styles: no-cache, which lets the browser keep
# the file but makes it ask on every load; an unchanged file is a 304 with no body, so a second sign-in does not
# download about 4 MB again. They are NOT immutable on purpose: a _headers rule matches the path and cannot see the ?v=
# token, the tokens are bumped by hand and have been missed, and a stale ward.js is a clinical risk. Long caching
# needs a content hash in the path and a check that the answer is really the script, which belongs in _worker.js.
CSP="default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://apis.google.com https://cdn.jsdelivr.net/npm/dicom-parser@1.8.21/dist/dicomParser.min.js; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://stewardmd.in https://www.gstatic.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com; frame-src 'self' https://stewardmd-498ec.firebaseapp.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
printf '/*\n  X-Robots-Tag: noindex\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Strict-Transport-Security: max-age=31536000; includeSubDomains\n  Permissions-Policy: geolocation=(), camera=(self), microphone=(self), payment=(), nfc=(self)\n  Content-Security-Policy: %s\n  Cache-Control: no-store\n/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=604800\n/*.js\n  ! Cache-Control\n  Cache-Control: no-cache\n/*.css\n  ! Cache-Control\n  Cache-Control: no-cache\n' "$CSP" > "$OUT/_headers"

# build.json: when this copy was built and the hash of each script and style, so scripts/check-wardsynq-deploy.mjs can
# say whether wardsynq.com and stewardmd.in are running the same files. No commit id (as /api/health, 2026-12-21).
node "$ROOT/scripts/wardsynq-build-stamp.mjs" "$OUT"

echo "built $OUT ($(find "$OUT" -type f | wc -l | tr -d ' ') files)"
if [ "${1:-}" = "--deploy" ]; then
  # Published from a fresh folder OUTSIDE the repo, with a config of its own. Wrangler looks for wrangler.json, .jsonc,
  # .toml and .wrangler/deploy/config.json in the current folder and EVERY folder above it, and --project-name changes the
  # project but not the config it found. So until 2027-01-02 a publish from inside dist-wardsynq/ read the repo's
  # wrangler.toml, and each one gave the wardsynq project StewardMD's databases, storage and variables.
  # The config below names this project and lists no bindings ON PURPOSE: what a config does not list, a publish removes,
  # while publishing with no config at all keeps whatever the project already has. Secrets are not in a config and stay
  # (WSQ_CLIENT_IP_KEY: wrangler pages secret put). A binding this site ever needs goes in this config.
  PUB="$(mktemp -d "${TMPDIR:-/tmp}/wardsynq-site.XXXXXX")"
  trap 'rm -rf "$PUB"' EXIT
  PUB="$(cd "$PUB" && pwd -P)"
  dir="$(dirname "$PUB")"
  while :; do
    for f in wrangler.json wrangler.jsonc wrangler.toml .wrangler/deploy/config.json; do
      if [ -e "$dir/$f" ]; then
        echo "NOT PUBLISHED: $dir/$f is above the publish folder, so Wrangler could apply another project's settings to wardsynq.com. Move it, or set TMPDIR to a folder with no Wrangler config above it, and run this again." >&2
        exit 1
      fi
    done
    if [ "$dir" = "/" ]; then break; fi
    dir="$(dirname "$dir")"
  done
  cp -R "$OUT" "$PUB/site"
  # Beside the site and not in it: a config inside the folder would be published as a page.
  printf '{\n  "name": "wardsynq",\n  "pages_build_output_dir": "./site",\n  "compatibility_date": "2026-06-28"\n}\n' > "$PUB/wrangler.json"
  # Outside the repo Wrangler finds neither the account it last used here nor the commit, so both are handed over.
  if [ -z "${WRANGLER_CACHE_DIR:-}" ] && [ -d "$ROOT/node_modules/.cache/wrangler" ]; then export WRANGLER_CACHE_DIR="$ROOT/node_modules/.cache/wrangler"; fi
  COMMIT="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || true)"
  cd "$PUB"
  npx --yes --prefix "$ROOT" wrangler pages deploy site --project-name wardsynq --branch main --commit-dirty=true ${COMMIT:+--commit-hash "$COMMIT"}
  cd "$ROOT"
  echo "Now run: node scripts/check-wardsynq-deploy.mjs   (compares wardsynq.com with stewardmd.in)"
fi
