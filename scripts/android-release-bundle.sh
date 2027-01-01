#!/usr/bin/env bash
# Signed Play release bundle (AAB). Play caps the base module at 500 MB, so videos and images move into the
# install-time asset pack android/media_pack for the build and move back afterwards (debug APKs keep them).
# Run after scripts/build-www.sh and `npx cap sync android`. Extra args go to gradle.
set -euo pipefail
A="$(cd "$(dirname "$0")/../android" && pwd)"
SRC="$A/app/src/main/assets/public"
# Without it the google-services plugin is skipped silently, Firebase never starts and the app crashes on push registration (build 21).
[ -f "$A/app/google-services.json" ] || { echo "no $A/app/google-services.json: copy ~/.stewardmd-keys/google-services.json there first" >&2; exit 1; }
DST="$A/media_pack/src/main/assets/public"
[ -d "$SRC" ] || { echo "no $SRC: run scripts/build-www.sh and npx cap sync android first" >&2; exit 1; }
# Move every file matching the find tests from $1 to $2, keeping paths (no rsync: macOS openrsync's
# --remove-source-files copies but fails to delete, which leaves each file in both modules).
move() {
  local from="$1" to="$2"; shift 2
  (cd "$from" && find . -type f "$@" -print0) | while IFS= read -r -d '' f; do
    mkdir -p "$to/$(dirname "$f")" && mv "$from/$f" "$to/$f"
  done
}
restore() {
  # Only clear the pack once every file is back, so a failed move never loses media.
  [ -d "$DST" ] && move "$DST" "$SRC" && rm -rf "$A/media_pack/src/main/assets"
}
trap restore EXIT
mkdir -p "$DST"
move "$SRC" "$DST" \( -iname '*.mp4' -o -iname '*.webm' -o -iname '*.mov' -o -iname '*.m4v' -o -iname '*.jpg' -o -iname '*.jpeg' \
  -o -iname '*.png' -o -iname '*.webp' -o -iname '*.avif' -o -iname '*.gif' \)
echo "asset pack: $(du -sh "$DST" | cut -f1), app assets: $(du -sh "$SRC" | cut -f1)"
cd "$A" && ./gradlew :app:bundleRelease "$@"
