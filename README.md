# Sens*hac frontend

Static Astro site for the Sens*hac landing page and localized contact, consultation, and legal routes.

Localized homepages use `/es/`, `/en/`, and `/ca/`; interior routes keep the same slug under each locale. `/` redirects to the Spanish homepage. Locale menus preserve the current route, and canonical, hreflang, and sitemap URLs use the locale paths.

## Build

Cloudflare Pages build command: `bash build.sh`

The script installs dependencies with Bun's frozen lockfile, builds Astro into `dist/`, then copies the Pages admin, public redirects, and root metadata files into the publish directory. Astro generates the locale-aware sitemap. Pages Functions remain in `functions/` and are deployed by Cloudflare Pages.
