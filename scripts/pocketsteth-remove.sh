#!/usr/bin/env bash
set -euo pipefail

CHECK_ONLY=0
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

while [ $# -gt 0 ]; do
  case "$1" in
    --check)
      CHECK_ONLY=1
      shift
      ;;
    --root)
      ROOT="$(cd "$2" && pwd)"
      shift 2
      ;;
    *)
      echo "Usage: $0 [--check] [--root <dir>]" >&2
      exit 2
      ;;
  esac
done

log_action() {
  if [ "$CHECK_ONLY" -eq 1 ]; then
    echo "[check] would $1"
  else
    echo "[remove] $1"
  fi
}

# 1. Plugin folder
PLUGIN_DIR="$ROOT/local-plugins/capacitor-pocketsteth"
if [ -e "$PLUGIN_DIR" ]; then
  log_action "delete directory: local-plugins/capacitor-pocketsteth"
  if [ "$CHECK_ONLY" -eq 0 ]; then
    rm -rf "$PLUGIN_DIR"
  fi
fi

# 2. Root pocketsteth* files
shopt -s nullglob
for f in "$ROOT"/pocketsteth*; do
  rel="${f#$ROOT/}"
  log_action "delete file: $rel"
  if [ "$CHECK_ONLY" -eq 0 ]; then
    rm -rf "$f"
  fi
done
shopt -u nullglob

# 3. package.json and package-lock.json plugin registration
for jf in package.json package-lock.json; do
  path="$ROOT/$jf"
  [ -f "$path" ] || continue
  if grep -q "capacitor-pocketsteth" "$path"; then
    log_action "remove @stewardmd/capacitor-pocketsteth from $jf"
    if [ "$CHECK_ONLY" -eq 0 ]; then
      node -e '
        const fs = require("fs");
        const p = process.argv[1];
        const data = JSON.parse(fs.readFileSync(p, "utf8"));
        if (data.dependencies) delete data.dependencies["@stewardmd/capacitor-pocketsteth"];
        if (data.packages) {
          if (data.packages[""] && data.packages[""].dependencies) {
            delete data.packages[""].dependencies["@stewardmd/capacitor-pocketsteth"];
          }
          delete data.packages["local-plugins/capacitor-pocketsteth"];
          delete data.packages["node_modules/@stewardmd/capacitor-pocketsteth"];
        }
        fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
      ' "$path"
    fi
  fi
done

# 4. Native plugin registrations
remove_matching_lines() {
  local rel="$1"
  local pattern="$2"
  local path="$ROOT/$rel"
  [ -f "$path" ] || return 0
  if grep -Eq "$pattern" "$path"; then
    local count
    count="$(grep -Ec "$pattern" "$path")"
    log_action "strip $count line(s) matching /$pattern/ from $rel"
    if [ "$CHECK_ONLY" -eq 0 ]; then
      local tmp
      tmp="$(mktemp)"
      grep -Ev "$pattern" "$path" > "$tmp" || true
      mv "$tmp" "$path"
    fi
  fi
}

remove_matching_lines "ios/App/CapApp-SPM/Package.swift" "StewardmdCapacitorPocketsteth|capacitor-pocketsteth"
remove_matching_lines "android/capacitor.settings.gradle" "stewardmd-capacitor-pocketsteth|capacitor-pocketsteth"
remove_matching_lines "android/app/capacitor.build.gradle" "stewardmd-capacitor-pocketsteth"

# 5. Marked lines (carrying "pocketsteth") in CliniX, index.html, and scripts/build-www.sh
TARGETS=()
[ -f "$ROOT/scripts/build-www.sh" ] && TARGETS+=("scripts/build-www.sh")
shopt -s nullglob
for cf in "$ROOT"/clinix*.js "$ROOT"/clinix*.css; do
  TARGETS+=("${cf#$ROOT/}")
done
shopt -u nullglob

for rel in "${TARGETS[@]}"; do
  remove_matching_lines "$rel" "pocketsteth"
done

# 6. Lines CliniX still needs: take out only our words, never the line.
log_action "drop the version marker from index.html and the PocketSteth sentence from Info.plist"
log_action "delete tests: test/pocketsteth*.test.mjs, test/run-pocketsteth-ui.mjs"
if [ "$CHECK_ONLY" -eq 0 ]; then
  sed -i.bak 's/-pocketsteth1//' "$ROOT/index.html"
  sed -i.bak 's/ PocketSteth in CliniX also uses[^<]*//' "$ROOT/ios/App/App/Info.plist"
  rm -f "$ROOT/index.html.bak" "$ROOT/ios/App/App/Info.plist.bak"
  rm -rf "$ROOT/assets/pocketsteth" "$ROOT/tools/pocketsteth"
  rm -f "$ROOT"/test/pocketsteth*.test.mjs "$ROOT/test/run-pocketsteth-ui.mjs" "$ROOT/docs/pocketsteth-murmur.md" "$ROOT/scripts/host-pocketsteth-model.sh"
fi

if [ "$CHECK_ONLY" -eq 1 ]; then
  echo "Check complete. No files were changed."
else
  # Stop loudly if anything is broken or left behind in what ships.
  for f in clinix-flags.js clinix-screens.js clinix.js; do node --check "$ROOT/$f"; done
  if grep -il pocketsteth "$ROOT"/*.js "$ROOT"/*.css "$ROOT/index.html" "$ROOT/package.json" "$ROOT/scripts/build-www.sh" "$ROOT/ios/App/App/Info.plist" \
    "$ROOT/ios/App/CapApp-SPM/Package.swift" "$ROOT/android/capacitor.settings.gradle" "$ROOT/android/app/capacitor.build.gradle"; then
    echo "FAILED: PocketSteth is still mentioned in the files above." >&2
    exit 1
  fi
  echo "Removal complete."
fi
