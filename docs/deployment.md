# Deployment

Status labels: **Live** (what `senshac.com` serves today), **Dev** (what this branch builds), **Planned**.

## What is live today

- **Live.** `main` is a static "Coming Soon" page (`index.html`, `<title>Sens*hac</title>`). It has no `package.json`, no Astro build, and no build step.
- **Live.** Its README deploys it from the repo root with `wrangler pages deploy . --project-name senshac-coming-soon --branch main`. Custom domains are attached in the Cloudflare dashboard.
- **Live.** `main` is not the site described in the rest of this document. Do not run the dev build steps against production.

## Dev build (Pages command)

- **Dev.** Cloudflare Pages build command: `bash build.sh`.
- **Dev.** `build.sh` is a thin wrapper: `bun install --frozen-lockfile`, then `bun run build`. The command is a wrapper today and is not yet the native Bun command, which is the intended end state.
- **Dev.** `bun run build` runs, in order: the Bun `prebuild` script (`publish:og` then `scripts/fetch-og-cards.mjs`), `bun --bun astro build` (output `dist/`), and `bun scripts/flatten-localized-404.mjs`.
- **Dev.** Pinned Bun: `bun@1.4.4` (`packageManager`). `bun.lock` must be committed and current; `--frozen-lockfile` fails when it is not.
- **Dev.** Pages Functions in `functions/` deploy with the site. The middleware only negotiates Markdown for `.md` paths and `Accept: text/markdown`.

## Preflight (before merge or promotion)

1. `bun install --frozen-lockfile` clean.
2. `bun run build` passes.
3. `bun tests/build-artifacts.mjs` passes: OG PNG is 1200×630, SVG viewBox correct, each localized `404.html` is a regular file.
4. Browser checks for the changed area (for example `tests/verify-site.mjs`, `tests/chrome-footer-states.mjs`, `tests/photo-backdrop-parity.mjs`, `tests/story-gestures.mjs`).
5. Check which forms the change touches. The contact and consultation forms post to `https://senshac-backend.estercobles.workers.dev` (native POST with a Turnstile token). Their endpoint is an external dependency.

## Smoke test (after a deploy)

- Homepages: `/es/`, `/en/`, `/ca/` return 200 HTML with the expected `<title>`.
- `/` redirects to `/es/`.
- `/images/senshac-social.png` is 1200×630.
- `/en/contact/`, `/en/consultation/`: form renders, Turnstile widget loads.
- Language menu switches locale and keeps the route.

## Rollback

- **Dev.** Pages keeps prior deployments. Roll back by promoting the previous successful deployment in the Cloudflare dashboard.
- **Live.** Do not change production settings from a feature branch. Promotion and rollback decisions belong to the coordinator.

## Preview versus production

- **Dev.** Non-production branch deployments are previews. Verify the preview URL before promoting `dev`.
- **Dev.** Production is the `production` branch of the Pages project (confirm in the dashboard; the repo does not record it).
- **Planned.** A documented production branch and cutover from the Coming Soon page. Not decided in this repo.

## Secrets and settings

- **Dev Pages builds only.** Set `OG_CARD_API_URL` and `OG_CARD_API_TOKEN` as server-side build environment values to generate localized cards from `src/data/home-copy.json`; both must be set together. These values are consumed by the Bun prebuild script only and are never exposed to browser code or HTML. When both are unset, builds use the committed reviewed card at `/images/senshac-social.png`. This setup applies to Cloudflare Pages dev builds only; production configuration remains unchanged.
- Do not commit secrets, tokens, or account identifiers.
- Build-time variables read by the site: `PUBLIC_MEDIA_BASE_URL` (default `https://media.senshac.com`), `PUBLIC_MEDIA_ASSET_VERSION`, and `PUBLIC_THEME_PICKER` (set to `1` to show the hidden theme picker; off by default).
- Form configuration (optional; unset or blank keeps production): `PUBLIC_INQUIRY_BACKEND_ORIGIN` (default `https://senshac-backend.estercobles.workers.dev`), `PUBLIC_TURNSTILE_SITEKEY` (default `0x4AAAAAACIMTVvMg1ICqqBc`), and `PUBLIC_INQUIRY_OVERRIDE_HOST` (hostname where the two overrides apply). On any other host the runtime falls back to production action and sitekey, so a branch preview does not use preview credentials. Set all three only in the Pages preview environment, with `PUBLIC_INQUIRY_OVERRIDE_HOST=dev.senshac-frontend.pages.dev`. Caveat: the fallback runs in JavaScript, so a no-JS load on another host still posts to the override origin.
- The shared localized Contact form remains no-send by default. To enable its direct multipart submission on the Pages `dev` deployment only, set `PUBLIC_CONTACT_FORM_MODE=dev-live`, `PUBLIC_INQUIRY_BACKEND_ORIGIN=https://dev.api.senshac.com`, and an approved dev `PUBLIC_TURNSTILE_SITEKEY` paired with the backend dev secret in the Pages dev build environment. The dev-live config rejects non-dev origins and renders an unavailable notice (with no form or request path) when the origin or sitekey is absent; never use the production key for the dev backend.
- Editing the CMS admin target (`public/admin/config.yml`) is a content-system change, not a deploy change. See [content-boundary.md](content-boundary.md).
