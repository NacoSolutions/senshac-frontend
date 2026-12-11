#!/usr/bin/env bash
set -euo pipefail
bun install --frozen-lockfile
bun run build
cp -a public/. dist/
cp -a admin dist/admin
cp -a _astro/. dist/_astro/
cp robots.txt llms.txt llms-full.txt favicon.ico favicon-32x32.png favicon-192x192.png apple-touch-icon.png dist/
