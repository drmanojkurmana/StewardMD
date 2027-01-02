#!/bin/bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
plugin=local-plugins/capacitor-llama
source_dir="$plugin/android/src/main/cpp/llama-cpp"
revision=ceefd16daa2093730bf3340315fa2b84b286ddbc
output="$PWD/$plugin/.build/b11696"
if [[ "$(git ls-tree HEAD "$source_dir" | awk '{print $3}')" != "$revision" ]]; then
  echo "Check the simulator revision against Package.swift and the llama.cpp submodule." >&2
  exit 1
fi
if [[ ! -f "$output/llama.xcframework/Info.plist" ]]; then
  git -C "$source_dir" cat-file -e "$revision^{commit}" 2>/dev/null || {
    echo "Run git submodule update --init -- $source_dir first." >&2
    exit 1
  }
  mkdir -p "$output"
  scratch=$(mktemp -d "$output/build.XXXXXX")
  trap 'rm -rf "$scratch"' EXIT
  git -C "$source_dir" archive "$revision" | tar -x -C "$scratch"
  (cd "$scratch" && bash build-xcframework.sh ios-sim)
  mv "$scratch/build-apple/llama.xcframework" "$output/"
fi
echo "Use SMD_LLAMA_SIMULATOR=1 with xcodebuild for an iOS Simulator destination."
