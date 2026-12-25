#!/usr/bin/env bash
# StewardMD — publish the PocketSteth murmur model to Cloudflare R2.
# ---------------------------------------------------------------------------------------
# The app downloads these ONNX weights ONCE, at first murmur check, from a StewardMD-owned
# origin (models.stewardmd.in/pocketsteth — the SAME bucket the Whisper/KardioX models use),
# caches them via @capacitor/filesystem, and can delete them. This script uploads the local
# model file and VERIFIES the pinned SHA-256 (must equal pocketsteth-murmur.js
# MODEL_SHA256 / MODEL_BYTES), so the integrity the app enforces matches what is served.
# The 77 MB binary is never committed to git and never bundled in the app.
#
# PREREQUISITE: authenticate to Cloudflare —
#     wrangler login          (interactive) OR
#     export CLOUDFLARE_API_TOKEN=<token with R2 Storage: Edit>
#
# The custom domain models.stewardmd.in is already attached to this bucket (Whisper uses
# it), so no manual step is needed — the URL resolves as soon as the object is uploaded.
#
# Usage:  bash scripts/host-pocketsteth-model.sh /path/to/dbres_fp16.onnx
set -euo pipefail

SRC="${1:-}"
[ -n "$SRC" ] && [ -f "$SRC" ] || { echo "usage: $0 /path/to/dbres_fp16.onnx"; exit 2; }
BUCKET="${POCKETSTETH_R2_BUCKET:-stewardmd-models}"
PREFIX="pocketsteth"
FILE="dbres_fp16.onnx"
WANT_SHA="86fb297a319cbc2a864c33c31d4b6656c9860b95bbbf10fd54b91e1c1ca86a6d"
WANT_BYTES=76966462

got_bytes="$(wc -c < "$SRC" | tr -d ' ')"
if [ "$got_bytes" != "$WANT_BYTES" ]; then
  echo "  ✗ SIZE MISMATCH for $SRC — refusing to upload"
  echo "    expected $WANT_BYTES bytes, got $got_bytes"
  exit 1
fi
got_sha="$(shasum -a 256 "$SRC" | awk '{print $1}')"
if [ "$got_sha" != "$WANT_SHA" ]; then
  echo "  ✗ SHA-256 MISMATCH for $SRC — refusing to upload"
  echo "    expected $WANT_SHA"
  echo "    got      $got_sha"
  exit 1
fi
echo "▸ $FILE  ✓ size + sha256 verified"
echo "▸ Bucket: $BUCKET   prefix: /$PREFIX"
npx wrangler r2 bucket create "$BUCKET" 2>/dev/null && echo "  created bucket" || echo "  bucket exists (ok)"
npx wrangler r2 object put "$BUCKET/$PREFIX/$FILE" --file="$SRC" \
    --content-type="application/octet-stream" --remote

cat <<EOF

──────────────────────────────────────────────────────────────────────────────
Verify from anywhere:
  curl -sIL https://models.stewardmd.in/$PREFIX/$FILE | grep -i -E 'HTTP/|content-length'
  # expect HTTP 200 and content-length: $WANT_BYTES

That URL is exactly what pocketsteth-murmur.js HOST already points to — no app change.
──────────────────────────────────────────────────────────────────────────────
EOF
echo "Done."
