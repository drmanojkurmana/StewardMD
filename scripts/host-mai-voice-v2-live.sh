#!/usr/bin/env bash
# StewardMD: publish the Mai-Voice V2 Live parts to Cloudflare R2.
# Checks every file against index.json, and index.json against mai-voice-v2-live.js, before uploading.
set -euo pipefail
SRC="${1:-}"; [ -f "$SRC/index.json" ] || { echo "usage: $0 /path/to/parts"; exit 2; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"; BUCKET="${MAI_VOICE_R2_BUCKET:-stewardmd-models}"; PREFIX="voice/mai-voice-v2.2-live-v1"
IX="$(shasum -a 256 "$SRC/index.json" | awk '{print $1}')"
grep -q "$IX" "$HERE/mai-voice-v2-live.js" || { echo "index.json does not match mai-voice-v2-live.js"; exit 1; }
node -e 'const fs=require("fs"),c=require("crypto"),d=process.argv[1],x=JSON.parse(fs.readFileSync(d+"/index.json"));for(const p of x.parts){const b=fs.readFileSync(d+"/"+p.name);if(b.length!==p.bytes||c.createHash("sha256").update(b).digest("hex")!==p.sha256){console.error("MISMATCH "+p.name);process.exit(1)}console.log(p.name)}' "$SRC" > "${TMPDIR:-/tmp}/mv2.txt"
put() { npx --yes wrangler r2 object put "$BUCKET/$PREFIX/$1" --file="$SRC/$1" --content-type="$2" --remote >/dev/null 2>&1 && echo "sent $1" || { echo "FAILED $1"; return 1; }; }
export -f put; export BUCKET PREFIX SRC
xargs -P 4 -I{} bash -c 'put {} application/octet-stream' < "${TMPDIR:-/tmp}/mv2.txt"
# The index goes last: a phone never sees a list of parts that are not there yet.
put index.json application/json
echo "https://models.stewardmd.in/$PREFIX/"
