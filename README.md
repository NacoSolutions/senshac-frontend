# Sens*hac frontend

Static Astro site for the Sens*hac landing page and its localized contact, consultation, and legal routes.

Status labels used across these docs:

- **Live**: what `main` serves to `senshac.com` today.
- **Dev**: what this branch builds and what is ready to promote.
- **Planned**: not shipped. Do not treat as current behavior.

## Quick start

Requires Bun `1.4.4` (pinned in `package.json` as `packageManager`).

```bash
bun install --frozen-lockfile   # install from bun.lock
bun run dev                     # local dev server
bun run build                   # OG card, Astro build, localized 404 step into dist/
bun run preview                 # serve dist/ locally
bun tests/build-artifacts.mjs   # OG PNG/SVG and localized 404 checks
```

`bash build.sh` is the Cloudflare Pages build command for dev. It runs `bun install --frozen-lockfile` and then `bun run build`. See [docs/deployment.md](docs/deployment.md).

## Routes and locales

- Homepages: `/es/`, `/en/`, `/ca/`. `/` redirects to `/es/`.
- Interior routes keep the same slug under each locale (for example `/en/contact/`, `/ca/consultation/`).
- Canonical, hreflang, and sitemap URLs use locale paths. Locale menus keep the current route.
- About routes and navigation are intentionally absent from the default `dev` output pending the next owner mockups; the preserved implementation remains on `RogerNavelsaker/about-preserve-current`.
- Contact currently uses a local-only shared form preview; live submission is disabled pending verification of backend deployment.

## Layout

| Path | Purpose |
| --- | --- |
| `src/pages/` | Astro routes |
| `src/components/` | Page and chrome components (`Header`, `Footer`, `LanguagePicker`, `ThemePicker`, forms) |
| `src/layouts/PageLayout.astro` | Shared shell: head, photo backdrop, chrome, pre-paint theme script |
| `src/styles/` | Tokens: chrome, typography, brand mark, mobile shells |
| `src/scripts/` | Client behavior: `chrome-menu.js` (Alpine), turnstile form, reveal lifecycle |
| `src/data/` | Locale copy and structured data (see [docs/content-boundary.md](docs/content-boundary.md)) |
| `functions/_middleware.js` | Pages Functions: Markdown negotiation for `.md` and `Accept: text/markdown` |
| `public/` | Static files copied into `dist/`, including Pages admin config and `_redirects` |
| `scripts/` | Build helpers: `publish-og.mjs` and `fetch-og-cards.mjs` (build), `generate-og.mjs` (manual regeneration), `flatten-localized-404.mjs`, and `og-assets/` |
| `tests/` | Browser (CDP) and artifact checks |

## Runtime notes

- **Alpine.js** (`alpinejs` 3) is shipped and drives the language menu. Theme controls exist but are hidden by default (see [DESIGN.md](DESIGN.md)).
- **Astro's CLI** has a Node shebang, so `build` runs `bun --bun astro build`.
- Build helpers are Bun scripts. Node built-ins (`node:fs/promises`, `node:url`) run under Bun.

## Docs

- [DESIGN.md](DESIGN.md): grid, spacing, typography, backdrop and chrome states, accessibility, social card rules, planned scope.
- [docs/deployment.md](docs/deployment.md): Pages build, preflight, smoke test, rollback, preview versus production.
- [docs/content-boundary.md](docs/content-boundary.md): where editable content lives today, and the planned CMS separation (planned).
