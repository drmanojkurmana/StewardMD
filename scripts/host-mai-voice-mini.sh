#!/usr/bin/env bash
# StewardMD: publish the on-device Mai-Voice Mini streaming ASR pack to Cloudflare R2.
# Verifies exact byte size and SHA-256 against mai-voice-mini.js PACK before uploading.
set -euo pipefail

SRC="${1:-}"
[ -n "$SRC" ] && [ -d "$SRC" ] || { echo "usage: $0 /path/to/stewardvoice_v5_r13"; exit 2; }

BUCKET="${MAI_VOICE_MINI_R2_BUCKET:-stewardmd-models}"
PREFIX="voice/mai-voice-mini-v1"

# file:bytes:sha256:content_type (must match mai-voice-mini.js PACK.files)
FILES=(
  "encoder.int8.onnx:131415811:6de0f6600a8bf87c29510980ea59db09b9fd3255fa0556ff20b9ba18d192cc8e:application/octet-stream"
  "decoder.int8.onnx:5921946:561d102aabc4521917d03de81e69e143ef1a3cad313f83b8fe10bf8473c04c84:application/octet-stream"
  "joiner.int8.onnx:3386556:4e19e1b062b1f08fdc1d2dc1373adf8d0108f0e1534bb41465f84089c7276b11:application/octet-stream"
  "tokens.txt:62248:f94cc0595957a693ac763cb21a1b798b5b10de2b9d61181acd3fc63799008c59:text/plain; charset=utf-8"
)

echo "Bucket: $BUCKET  prefix: /$PREFIX  source: $SRC"

for entry in "${FILES[@]}"; do
  IFS=':' read -r file want_bytes want_sha ct <<< "$entry"
  path="$SRC/$file"
  [ -f "$path" ] || { echo "MISSING: $path"; exit 1; }
  got_bytes="$(wc -c < "$path" | tr -d ' ')"
  if [ "$got_bytes" != "$want_bytes" ]; then
    echo "SIZE MISMATCH for $file: expected $want_bytes, got $got_bytes"
    exit 1
  fi
  got_sha="$(shasum -a 256 "$path" | awk '{print $1}')"
  if [ "$got_sha" != "$want_sha" ]; then
    echo "SHA-256 MISMATCH for $file: expected $want_sha, got $got_sha"
    exit 1
  fi
  echo "Verified $file ($got_bytes bytes, sha256 ok). Uploading..."
  npx wrangler r2 object put "$BUCKET/$PREFIX/$file" \
    --file="$path" \
    --content-type="$ct" \
    --remote
done

echo "All 4 Mai-Voice Mini files uploaded to https://models.stewardmd.in/$PREFIX/"
