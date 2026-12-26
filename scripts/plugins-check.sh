#!/usr/bin/env bash
# Typecheck the accessory plugins against the iOS SDK with stand-ins for Capacitor, then run the depth area sum on made-up shapes.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d /tmp/plugins-check.XXXXXX)
sdk=$(xcrun --sdk iphoneos --show-sdk-path)
target=arm64-apple-ios15.0
xcrun swiftc -emit-module -parse-as-library -swift-version 5 -module-name Capacitor -target "$target" -sdk "$sdk" test/native-stubs/Capacitor.swift -emit-module-path "$out/Capacitor.swiftmodule"
for p in head-motion/ios/Sources/HeadMotionPlugin bedside-sensors/ios/Sources/BedsideSensorsPlugin; do
  xcrun swiftc -typecheck -parse-as-library -swift-version 5 -target "$target" -sdk "$sdk" -I "$out" local-plugins/capacitor-$p/*.swift
  echo "typecheck passed: $p"
done
mkdir -p "$out/area"
cp local-plugins/capacitor-bedside-sensors/ios/Sources/BedsideSensorsPlugin/DepthArea.swift "$out/area/"
cp test/depth-area-check.swift "$out/area/main.swift"
(cd "$out/area" && xcrun --sdk macosx swiftc -O DepthArea.swift main.swift -o check && ./check)
