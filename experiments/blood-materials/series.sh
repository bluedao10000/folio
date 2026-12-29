#!/bin/sh
set -eu
cd "$(dirname "$0")"
for n in 512 1024 2048 4096; do
  for t in 1 4; do
    node run.mjs "$1" "$n" "$t"
  done
done
