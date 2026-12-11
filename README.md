# Sens*hac frontend

Static Astro site for the Sens*hac landing page and localized contact, consultation, and legal routes.

## Build

Cloudflare Pages build command: `bash build.sh`

The script installs dependencies with Bun's frozen lockfile, builds Astro into `dist/`, then copies the existing Pages admin, redirects, and root metadata files into the publish directory. Pages Functions remain in `functions/` and are deployed by Cloudflare Pages.
