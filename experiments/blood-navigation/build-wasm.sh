#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NATIVE_DIR="$ROOT_DIR/experiments/blood-navigation/native"
OUT_DIR="$ROOT_DIR/.local/blood-navigation"
OUT_WASM="$OUT_DIR/nav.wasm"

mkdir -p "$OUT_DIR"

if [[ -z "${BLOOD_WASM_LD:-}" ]]; then
  CANDIDATE="$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld"
  if [[ -x "$CANDIDATE" ]]; then
    export BLOOD_WASM_LD="$CANDIDATE"
  fi
fi

(
  cd "$NATIVE_DIR"
  blood check
  blood lint
  blood build nav --target wasm32-unknown-unknown --emit cdylib --opt 3 -o "$OUT_WASM"
)

ls -lh "$OUT_WASM"
