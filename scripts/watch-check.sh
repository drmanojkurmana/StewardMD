#!/usr/bin/env bash
# Compile the shared package and every Apple Watch app source against the watchOS SDK. No signing, no packages, no install.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d /tmp/watch-check.XXXXXX)
sdk=$(xcrun --sdk watchos --show-sdk-path)
target=arm64-apple-watchos10.0
core=(); while IFS= read -r f; do core+=("$f"); done < <(find Packages/StewardMDWatchCore/Sources/StewardMDWatchCore -name '*.swift')
app=(); while IFS= read -r f; do app+=("$f"); done < <(find ios/StewardMDWatch -name '*.swift')
xcrun swiftc -emit-module -parse-as-library -swift-version 5 -module-name StewardMDWatchCore -target "$target" -sdk "$sdk" \
  "${core[@]}" -emit-module-path "$out/StewardMDWatchCore.swiftmodule"
xcrun swiftc -typecheck -parse-as-library -swift-version 5 -module-name StewardMDWatch -target "$target" -sdk "$sdk" -I "$out" "${app[@]}"
echo "Apple Watch app typecheck passed (${#app[@]} files)"
