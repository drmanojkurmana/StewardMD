#!/bin/bash
# Rebuild the Rust MaiK book core (rust/maik-book) as the xcframework the iOS plugin links
# (local-plugins/capacitor-maik-book/ios/MaikBookCore.xcframework, committed so an iOS build needs no Rust toolchain).
# Needs rustup with aarch64-apple-ios + aarch64-apple-ios-sim, and Xcode.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export IPHONEOS_DEPLOYMENT_TARGET=15.0
OUT=local-plugins/capacitor-maik-book/ios/MaikBookCore.xcframework
TMP=$(mktemp -d)
mkdir -p "$TMP/include"
cat > "$TMP/include/maik_book.h" <<'H'
#pragma once
#include <stdint.h>
typedef struct MaikBook MaikBook;
/* Opens index (.mbx) + book (.jsonl). NULL on failure, with an error string in *err (free with mb_free). */
MaikBook *mb_open(const char *mbx, const char *book, char **err);
/* JSON request -> JSON {"hits":[[score,row],...]} or {"error":...}. Free with mb_free. */
char *mb_search(const MaikBook *h, const char *req);
/* JSON [row ids] -> JSON {"rows":["<json line>",...]}. Free with mb_free. */
char *mb_rows(const MaikBook *h, const char *ids);
/* Maps the meaning-search vectors (int8, rows x dims). NULL on success, else an error string (free with mb_free). */
char *mb_open_vec(MaikBook *h, const char *path, uint32_t dims);
/* JSON {"q":[floats],"k":n,"scale":s} -> JSON {"hits":[[cosine,row],...]} or {"error":...}. Free with mb_free. */
char *mb_vec_search(const MaikBook *h, const char *req);
void mb_free(char *s);
void mb_close(MaikBook *h);
typedef struct MaikMultiBook MaikMultiBook;
MaikMultiBook *mb_multi_open(const char *pairs_json, char **err);
char *mb_multi_search(const MaikMultiBook *h, const char *req);
void mb_multi_close(MaikMultiBook *h);
H
cat > "$TMP/include/module.modulemap" <<'M'
module MaikBookCore {
  header "maik_book.h"
  export *
}
M
for t in aarch64-apple-ios aarch64-apple-ios-sim; do
  (cd rust/maik-book && cargo build --release --lib --target $t)
  cp rust/maik-book/target/$t/release/libmaik_book.a "$TMP/$t.a"
  strip -S -x "$TMP/$t.a"
done
rm -rf "$OUT"
xcodebuild -create-xcframework \
  -library "$TMP/aarch64-apple-ios.a" -headers "$TMP/include" \
  -library "$TMP/aarch64-apple-ios-sim.a" -headers "$TMP/include" \
  -output "$OUT"
rm -rf "$TMP"
du -sh "$OUT"
