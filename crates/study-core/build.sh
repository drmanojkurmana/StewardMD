#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
RUSTUP="${RUSTUP:-/opt/homebrew/bin/rustup}"

if [ ! -x "$RUSTUP" ]; then
  RUSTUP="$(command -v rustup)"
fi

cd "$DIR"
TOOLCHAIN_BIN="$(dirname "$("$RUSTUP" which rustc)")"
export PATH="$TOOLCHAIN_BIN:$PATH"
"$RUSTUP" run stable cargo build --release --target wasm32-unknown-unknown

WASM_SRC="$DIR/target/wasm32-unknown-unknown/release/study_core.wasm"
WASM_DST="$ROOT/assets/study-core.wasm"
mkdir -p "$ROOT/assets"
cp "$WASM_SRC" "$WASM_DST"
ls -lh "$WASM_DST"
