#!/bin/bash
# Rebuild the Rust MaiK book core (rust/maik-book, feature "jni") as the Android library the plugin loads
# (local-plugins/capacitor-maik-book/android/src/main/jniLibs/<abi>/libmaik_book.so, committed so an Android build needs no
# Rust toolchain - the same arrangement as the iOS xcframework from build-maik-book-ios.sh).
# Needs rustup and an Android NDK (r27+). ANDROID_NDK_HOME, ANDROID_NDK_LATEST_HOME (GitHub runners) or ANDROID_NDK_ROOT.
# The "Android MaiK book core" workflow runs this on a GitHub runner, which has the NDK.
set -euo pipefail
cd "$(dirname "$0")/.."
NDK="${ANDROID_NDK_HOME:-${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_ROOT:-}}}"
[ -n "$NDK" ] && [ -d "$NDK" ] || { echo "no Android NDK (set ANDROID_NDK_HOME)" >&2; exit 1; }
BIN="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin"
[ -d "$BIN" ] || BIN="$NDK/toolchains/llvm/prebuilt/darwin-x86_64/bin"
API=26   # = the app's minSdkVersion
OUT=local-plugins/capacitor-maik-book/android/src/main/jniLibs
# arm64-v8a: phones. armeabi-v7a: 32-bit Android Go phones (the plugin reports an open failure if the maps do not fit).
# x86_64: emulators.
for pair in "aarch64-linux-android:arm64-v8a:aarch64-linux-android" "armv7-linux-androideabi:armeabi-v7a:armv7a-linux-androideabi" "x86_64-linux-android:x86_64:x86_64-linux-android"; do
  IFS=: read -r target abi clang <<<"$pair"
  rustup target add "$target" >/dev/null
  up=$(echo "$target" | tr 'a-z-' 'A-Z_')
  export "CARGO_TARGET_${up}_LINKER=$BIN/${clang}${API}-clang"
  export "CC_${target//-/_}=$BIN/${clang}${API}-clang"
  export "AR_${target//-/_}=$BIN/llvm-ar"
  # 16 KB LOAD-segment alignment: required on Android 15 devices with 16 KB pages, and by Play.
  (cd rust/maik-book && RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384" \
    cargo rustc --release --lib --features jni --target "$target" --crate-type cdylib)
  mkdir -p "$OUT/$abi"
  cp "rust/maik-book/target/$target/release/libmaik_book.so" "$OUT/$abi/libmaik_book.so"
  "$BIN/llvm-strip" --strip-unneeded "$OUT/$abi/libmaik_book.so"
  echo "$abi: $(wc -c < "$OUT/$abi/libmaik_book.so") bytes"
done
