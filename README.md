# Sens*hac — Coming Soon Landing Page

Lightweight static WIP / Coming Soon landing page for `senshac.com` while `senshac-web` is staged on `cutover.senshac.com`.

## Deploy to Cloudflare Pages

1. Authenticate Wrangler (if not already logged in):
   ```bash
   wrangler login
   ```
2. Create the Cloudflare Pages project (one-time):
   ```bash
   wrangler pages project create senshac-coming-soon --production-branch main
   ```
3. Deploy:
   ```bash
   wrangler pages deploy . --project-name senshac-coming-soon --branch main
   ```
4. Attach `senshac.com` (and `www.senshac.com`) as custom domains on `senshac-coming-soon` in the Cloudflare Dashboard.

## Cutover to `senshac-web`

When `senshac-web` is ready for production, move `senshac.com` (and `www.senshac.com`) from `senshac-coming-soon` to the `senshac-web` Cloudflare Pages project and delete `senshac-coming-soon`.
