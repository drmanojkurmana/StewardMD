#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
CPP_DIR="$(cd "$DIR/.." && pwd)"
OUT_DIR="${PS_DSP_TEST_OUT:-$(mktemp -d)}"
trap 'if [ -z "${PS_DSP_TEST_OUT:-}" ]; then rm -rf "$OUT_DIR"; fi' EXIT

BIN="$OUT_DIR/ps_dsp_test"
TSAN_BIN="$OUT_DIR/ps_ring_tsan_test"

clang++ -std=c++17 -O2 -Wall -Wextra -Werror \
  -fsanitize=address,undefined -fno-omit-frame-pointer \
  -I"$CPP_DIR/include" \
  "$CPP_DIR/src/ps_dsp.cpp" \
  "$DIR/ps_dsp_test.cpp" \
  -o "$BIN"

"$BIN"

clang++ -std=c++17 -O2 -Wall -Wextra -Werror -Wno-unused-function \
  -fsanitize=thread -fno-omit-frame-pointer \
  -DPS_RING_TSAN_ONLY \
  -I"$CPP_DIR/include" \
  "$CPP_DIR/src/ps_dsp.cpp" \
  "$DIR/ps_dsp_test.cpp" \
  -o "$TSAN_BIN"

"$TSAN_BIN"
