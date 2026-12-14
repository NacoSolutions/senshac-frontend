# Sens*hac frontend

Static Astro site for the Sens*hac landing page and localized contact, consultation, and legal routes.

Localized homepages use `/es/`, `/en/`, and `/ca/`; interior routes keep the same slug under each locale. `/` redirects to the Spanish homepage. Locale menus preserve the current route, and canonical, hreflang, and sitemap URLs use the locale paths.

## Build

Cloudflare Pages build command: `bash build.sh`

The script installs dependencies with Bun's frozen lockfile and builds Astro into `dist/`. Static files in `public/` (including Pages admin, redirects, metadata, icons, and legacy route assets) are copied by Astro. Astro generates the locale-aware sitemap. Pages Functions remain in `functions/` and are deployed by Cloudflare Pages.

### Runtimes

- Build scripts are Bun: `generate:og` runs `bun scripts/generate-og.mjs`, and the localized 404 step runs `bun scripts/flatten-localized-404.mjs`. Node built-in imports (`node:fs/promises`, `node:url`) run fine under Bun.
- Astro's CLI bin is a Node shebang (`#!/usr/bin/env node`). A plain `astro build` under `bun run` would still start Node, so the build script uses `bun --bun astro build` to run it under Bun. This was verified with a `node` shim on `PATH` that fails on any call: the build still succeeds and `dist/` is byte-identical to the Node-built output.
- `build.sh` stays a thin wrapper: `bun install --frozen-lockfile` then `bun run build`. The Cloudflare command is unchanged. The pinned Bun version is `packageManager` in `package.json` (`bun@1.4.4`).
- `scripts/sync-pages.mjs` was removed: it pointed to the retired `cutover.senshac.com` and no file in the repo referenced it.

Checks: `bun tests/build-artifacts.mjs` verifies the OG PNG (1200x630) and SVG viewBox, and that each localized `404.html` is a regular HTML file.
