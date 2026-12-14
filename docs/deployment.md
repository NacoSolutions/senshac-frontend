# Deployment

Status labels: **Live** (what `senshac.com` serves today from `main`), **Dev** (what the `dev` preview builds and what is ready to promote), **Planned**.

## Production (Astro release)

- **Live.** Cloudflare Pages project `senshac-frontend` builds `main` for production. The apex `senshac.com` serves that production deployment. The custom-domain attachment lives in the Cloudflare dashboard, not in this repo.
- **Live.** The legacy "Coming Soon" page is retired. `main` has no root `index.html`; the Astro build produces the whole site. Do not deploy from the repo root with `wrangler pages deploy .` (the old `senshac-coming-soon` path); it is obsolete.
- **Live.** Do not run the dev preview steps against production, and do not change production Pages settings from a feature branch.

## Build (Cloudflare Pages)

- **Live.** Pages build command: `bun install --frozen-lockfile && bun run build`. Build output directory: `dist`.
- **Live.** Pinned Bun: `bun@1.4.4` (`packageManager`). `bun.lock` must be committed and current; `--frozen-lockfile` fails when it is not.
- **Live.** `bun run build` runs, in order: `generate:og` (`bun scripts/generate-og.mjs`), `bun --bun astro build` (output `dist/`), and `bun scripts/flatten-localized-404.mjs`.
- **Live.** `build.sh` runs the same two commands (`bun install --frozen-lockfile`, then `bun run build`) for local use. Pages uses the native command above.
- **Live.** Pages Functions in `functions/` deploy with the site. The middleware only negotiates Markdown for `.md` paths and `Accept: text/markdown`.

## Branches and hosts

| Host | Source | Environment | Form action and Turnstile sitekey at runtime |
| --- | --- | --- | --- |
| `senshac.com` (apex) | `main` production build | Production | Production defaults (no preview variables in the Production environment) |
| `dev.senshac-frontend.pages.dev` | `dev` alias | Preview | Preview values (override host, isolated preview settings) |
| `dev.senshac.com` | `dev` build, custom host | Preview | Production defaults (runtime fallback) |
| Deployment-specific `*.senshac-frontend.pages.dev` hosts | a single deployment | Preview | Production defaults (runtime fallback) |

- **Live.** Pages project `senshac-frontend` builds `main` for production. Only `dev` triggers automatic preview builds. No other branch gets an automatic preview.
- **Live.** Build command: `bun install --frozen-lockfile && bun run build`, output `dist`, Bun `1.4.4`.
- **Dev.** `dev` is the preview branch. Verify the preview URL before promoting `dev` to `main`.
- **Live.** Preview variables are set on the Pages **Preview** environment only. The `dev` alias host is the only host where those values apply at runtime. `dev.senshac.com` and deployment-specific hosts fall back to production defaults in the browser (see below).

## Form isolation

- **Live.** The contact and consultation forms post natively to `<origin>/{lang}/api/contact` with a Turnstile token. The backend serves that path for every locale; a bare-root POST returns 404.
- **Live.** Production defaults, used when the build variables are unset or blank: action origin `https://senshac-backend.estercobles.workers.dev`, Turnstile sitekey `0x4AAAAAACIMTVvMg1ICqqBc`.
- **Live.** Opt-in build-time variables: `PUBLIC_INQUIRY_BACKEND_ORIGIN` (backend origin, `https` only), `PUBLIC_TURNSTILE_SITEKEY` (public sitekey), and `PUBLIC_INQUIRY_OVERRIDE_HOST` (hostname where the two overrides apply).
- **Live.** Set all three only in the Pages **Preview** environment, with `PUBLIC_INQUIRY_OVERRIDE_HOST=dev.senshac-frontend.pages.dev`, the preview Worker origin `https://senshac-backend-preview.estercobles.workers.dev`, and the preview sitekey. Never set them in the Production environment; production builds then keep the defaults above.
- **Live.** The preview Worker's CORS and return URLs are scoped to the exact origin `https://dev.senshac-frontend.pages.dev`, and the preview Turnstile widget's hostname is restricted. Both are exact-origin controls; this doc does not claim they reject every other origin.
- **Live.** Runtime behavior (`src/utils/inquiry-endpoint.mjs`, `src/scripts/turnstile-form.js`): on the override host the built values stand. On any other host, including `dev.senshac.com` and deployment-specific hosts, the script restores the production action and sitekey on form init, before the Turnstile challenge runs.
- **Caveat.** The restore runs in JavaScript. A no-JS load on a non-override host still posts to the value rendered in markup, which for a `dev` build is the preview Worker.
- **Live.** Sitekeys and backend origins are public values. Turnstile secret keys and backend secrets never belong in the frontend, this repo, or these docs.

## External services

- **Live.** Consultation booking: Cal.com embeds, set by `calendarUrl` in `src/data/consultation-pages.json`.
- **Live.** Email delivery: Resend, used by the backend Worker. It is configured outside this repo.
- **Live.** Forms: Cloudflare Turnstile and the backend Worker (see Form isolation).
- **Planned.** Google Workspace integration (dev track). Not configured in this repo.
- **Planned.** Independent CMS content updates (dev track). See [content-boundary.md](content-boundary.md).

## Preflight (before merge or promotion)

1. `bun install --frozen-lockfile` clean.
2. `bun run build` passes.
3. `bun tests/build-artifacts.mjs` passes: OG PNG is 1200×630, SVG viewBox correct, each localized `404.html` is a regular file.
4. Browser checks for the changed area (for example `tests/verify-site.mjs`, `tests/chrome-footer-states.mjs`, `tests/photo-backdrop-parity.mjs`).
5. Check which forms the change touches. The contact and consultation forms post to the backend Worker (production default; preview build variables change it on preview hosts). Their endpoint is an external dependency.

## Smoke test (after a deploy)

- Homepages: `/es/`, `/en/`, `/ca/` return 200 HTML with the expected `<title>`.
- `/` redirects to `/es/`.
- `/images/senshac-social.png` is 1200×630.
- `/en/contact/`, `/en/consultation/`: form renders, Turnstile widget loads. On the apex, the form action is the production backend; on `dev`, the preview backend. Do not submit a live form during smoke tests.
- Language menu switches locale and keeps the route.

## Rollback

- **Live.** Pages keeps prior deployments. Roll back by promoting the previous successful deployment in the Cloudflare dashboard.
- **Live.** Do not change production settings from a feature branch. Promotion and rollback decisions belong to the coordinator.

## Secrets and settings

- Do not commit secrets, tokens, or account identifiers.
- Build-time variables read by the site: `PUBLIC_MEDIA_BASE_URL` (default `https://media.senshac.com`), `PUBLIC_MEDIA_ASSET_VERSION`, and `PUBLIC_THEME_PICKER` (set to `1` to show the hidden theme picker; off by default).
- Form variables (optional; unset or blank keeps production): `PUBLIC_INQUIRY_BACKEND_ORIGIN`, `PUBLIC_TURNSTILE_SITEKEY`, and `PUBLIC_INQUIRY_OVERRIDE_HOST`. Their defaults and isolation rules are in Form isolation above.
- Editing the CMS admin target (`public/admin/config.yml`) is a content-system change, not a deploy change. See [content-boundary.md](content-boundary.md).
