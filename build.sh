#!/usr/bin/env bash
set -euo pipefail

if [[ -f package.json ]]; then
  bun run build
else
  mkdir -p dist
  tar \
    --exclude=.git \
    --exclude=node_modules \
    --exclude=dist \
    -cf - . | tar -xf - -C dist
fi
