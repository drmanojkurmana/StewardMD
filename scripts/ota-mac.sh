#!/usr/bin/env bash
# Phone updates (OTA) from the owner's Mac, with no GitHub Actions minutes. Same build and same scripts as
# .github/workflows/ota-stage.yml and ota-publish.yml; those keep working unchanged whenever Actions has budget.
#
#   bash scripts/ota-mac.sh check              reads only: is this Mac ready, what is live, what is staged
#   bash scripts/ota-mac.sh stage              builds origin/main and stages it. No phone gets anything.
#   bash scripts/ota-mac.sh publish <commit>   sends the staged build to EVERY phone. Only on the owner's own word for it.
#
# Keys (already on the owner's Mac, never printed): ~/.stewardmd-secrets/r2-s3.env and ~/.config/stewardmd/tool-token.
# The build runs in its own folder (~/.stewardmd-ota/build), so work in other checkouts is neither used nor touched.
set -euo pipefail
unset CLOUDFLARE_API_TOKEN   # with it set, the OTA scripts would go through wrangler instead of the R2 keys
TOOLS="$(cd "$(dirname "$0")/.." && pwd)"
HOME_OTA="$HOME/.stewardmd-ota"
BUILD="$HOME_OTA/build"
LOCK="$HOME_OTA/lock"
die() { echo "✗ $*" >&2; exit 1; }

show() { node "$TOOLS/scripts/ota-mac-status.mjs" "$@"; }

preflight() {
  local bad=0
  for c in git node zip; do command -v "$c" >/dev/null || { echo "✗ $c is not installed"; bad=1; }; done
  [ "$bad" = 0 ] || exit 1
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || die "Node 22 or newer is needed, this is $(node -v)"
  [ -f "$HOME/.stewardmd-secrets/r2-s3.env" ] || die "no R2 keys at ~/.stewardmd-secrets/r2-s3.env"
  [ -s "$HOME/.config/stewardmd/tool-token" ] || die "no tools credential at ~/.config/stewardmd/tool-token"
  mkdir -p "$HOME_OTA"
  local free; free="$(df -Pk "$HOME_OTA" | awk 'NR==2 {print int($4/1048576)}')"
  [ "$free" -ge 8 ] || die "only $free GB free on this disk, the build needs 8"
}

lock() {
  mkdir "$LOCK" 2>/dev/null || die "another update is running here (if none is, remove the empty folder $LOCK)"
  trap 'rmdir "$LOCK"' EXIT
}

# Puts exactly commit $1 in the build folder, with nothing left over from an earlier build.
checkout() {
  if [ ! -e "$BUILD/.git" ]; then
    git -C "$TOOLS" worktree prune
    git -C "$TOOLS" worktree add --quiet --detach "$BUILD" "$1"
  else
    git -C "$BUILD" checkout --quiet --force --detach "$1"
  fi
  git -C "$BUILD" clean -ffdxq
}

case "${1:-}" in
  check)
    preflight
    git -C "$TOOLS" fetch --quiet origin main
    show
    echo "✔ this Mac can build and stage updates (main is at $(git -C "$TOOLS" rev-parse --short=9 origin/main))"
    ;;
  stage)
    preflight; lock
    git -C "$TOOLS" fetch --quiet origin main
    sha="$(git -C "$TOOLS" rev-parse origin/main)"
    checkout "$sha"
    # SMD_REMOTE_MEDIA=1: same setting as ota-stage.yml (pictures and clips load from R2, not from the update).
    (cd "$BUILD" && SMD_REMOTE_MEDIA=1 bash scripts/build-www.sh)
    node "$TOOLS/scripts/ota-stage.mjs" --www "$BUILD/www" --commit "$sha" --message "$(git -C "$BUILD" log -1 --format=%s)"
    show --changes "$TOOLS"
    echo "To send it to every phone, after the owner says so: bash scripts/ota-mac.sh publish ${sha:0:9}"
    ;;
  publish)
    [ -n "${2:-}" ] || die "say which staged build: bash scripts/ota-mac.sh publish <commit>"
    preflight; lock
    git -C "$TOOLS" fetch --quiet origin main
    sha="$(git -C "$TOOLS" rev-parse --verify --quiet "$2^{commit}")" || die "unknown commit $2"
    show --expect "$sha"
    checkout "$sha"
    # The two checks ota-publish.yml runs first: content in R2, and the bank gate answers the iPhone app.
    (cd "$BUILD" && node tools/prep-r2-parity.mjs && node tools/prep-gate-smoke.mjs)
    node "$TOOLS/scripts/ota-publish.mjs" --expect "$sha"
    ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
