# About and contact preview status

The verified studio HLS manifest is `https://media.senshac.com/videos/redesign/horizontal-1-corto/master.m3u8` (HTTP 200, `application/vnd.apple.mpegurl`); browser playback loaded segments successfully and advanced to 6.9 seconds. No matching verified poster or portrait/phase imagery was found in the frontend or media manifests. The video is rendered with controls but no poster rather than showing an unrelated image; independent imagery remains an explicit asset blocker, and phase controls do not synchronize imagery.

The shared Contact form is rendered on the existing Contact route in local-only preview mode. Its submit handler prevents network submission, presents a local payload for review, and states that no data is sent or saved. Live submission remains disabled until deployment and route parity for the merged backend contract are verified; the newsletter checkbox is clearly disclosed as inquiry-only and does not subscribe anyone.

Earlier read-only review of the pre-#23 handler found an incompatible direct-contact contract. That review is historical; backend PR #23 is now merged as recorded below. No backend repository files were changed.

Backend PR #23 was merged to backend `dev` as `d2d6e6b38fc3e55c17b49c24b3b2d3f477ecb503`. The merged handler contract requires `mode=direct`, name, valid email, privacy acceptance, and configured Turnstile; company, phone, message, absolute HTTP(S) website, repeat service IDs, singular stage ID, and `newsletter_opt_in` (`true`/`false`, omitted false) are optional. Newsletter opt-in is recorded in the inquiry email only; it does not subscribe anyone to a list. The frontend keeps the shared form in local preview mode and does not enable live submission: deployment of this contract is unverified and the local backend checkout has no README; `src/index.js` routes `/<lang>/contact` to the localized direct-contact handler. Do not send preview data to the existing endpoint until deployment and route parity are verified.

Historical About-page browser verification below predates its removal from the default dev output and is retained only as context for the future mockup handoff; it is not evidence for current routes. Contact verification is rerun against the three localized Contact routes in this task.
The shared form starts with all controls in a disabled fieldset and enables them only after Alpine initializes its event handlers; the localized Chromium regression checks verify Enter cannot navigate with field values when JavaScript is disabled. Browser tests cover localized field-level errors and ARIA associations, focus order, whitespace/invalid email/URL/privacy errors, retained entries and selections through correction, clearing stale payloads, privacy-policy links, newsletter disclosure, and stage-chip dimming; all submitted data is fictional and no contact endpoint is requested.

## Isolated backend contract E2E (local only)

Run `BACKEND_REPO=/workspace/NacoSolutions/senshac-backend/main BACKEND_COMMIT=d2d6e6b38fc3e55c17b49c24b3b2d3f477ecb503 node tests/contact-contract-e2e.mjs`. The harness archives that exact backend commit into a disposable `$HOME/.cache` snapshot (without changing the backend checkout), starts Astro dev with the preview flag, and serves the UI through a loopback same-origin proxy that calls the real `src/{es,ca,en}/api/contact.js` handler modules. A capture adapter in the test browser maps values from the actual localized Contact preview controls to the backend multipart wire fields; it is not product code and does not change the preview's local-only behavior. Six localized flows passed, verifying website, repeated and zero services, stage switched and cleared, accepted privacy, newsletter `true`, explicit `false`, and omitted consent defaulting to `false` in the captured email delivery. OAuth and Gmail calls are stubbed to a local sink, which captures the handler-generated message; the sink rejects every unexpected external request and no real email or subscription is created.

The local harness sets only fake Google credentials and the handler's test-only `ALLOW_UNVERIFIED_TURNSTILE=true` escape hatch; it adds a dummy multipart Turnstile field, but does not exercise Turnstile verification or contact the challenge service. The test inspects the backend Worker CORS source and confirms its allowlist contains only HTTPS origins, then uses a same-origin loopback proxy because localhost is not permitted; cross-origin CORS behavior was not runtime-tested and the production allowlist was not relaxed. The backend checkout has no package manifest and its Wrangler config names production account, R2/KV, and cron bindings. Although a global Wrangler binary is available, the harness instead imports the localized handler modules directly under Node to avoid those bindings and production secrets; the test does not execute the Worker's outer routing/CORS wrapper.

## Protected `local.senshac.com` preview

`bun run dev:local-preview` starts Astro on `127.0.0.1:4329` with `PUBLIC_CONTACT_FORM_PREVIEW=1`; the only additional Vite allowed host is the exact hostname `local.senshac.com`, enabled only by this script. The Contact page renders the shared local-only form instead of the production Turnstile form, and Consultation uses the same no-send preview. Contact/Consultation preview submissions stay in the browser and must not call the inquiry endpoint. The script does not start a tunnel, read credentials, or change Cloudflare settings. Astro's Vite host allowlist is not a CORS policy.
### About motion behavior

About hero and Reel playback deliberately no longer loops continuously: with no visible pause/play control, each eligible muted clip plays at most once for five seconds, pauses when offscreen or the document is hidden, and does not restart after its playback window ends. Reduced-motion preferences suppress automatic playback; users can still swipe or use carousel navigation to browse frames.

After the coordinator confirms a named tunnel route for `local.senshac.com` to `http://127.0.0.1:4329` and a Cloudflare Access application/policy that denies unauthenticated requests, run only the coordinator-provided, untracked config and tunnel name:

```bash
cloudflared tunnel ingress validate --config "$HOME/.cloudflared/<approved-config>.yml"
cloudflared tunnel --config "$HOME/.cloudflared/<approved-config>.yml" run <approved-tunnel-name>
```

Do not use a quick tunnel (`cloudflared tunnel --url ...`) or expose Astro on `0.0.0.0`. With no cookies or authorization, check Access before using a logged-in browser:

```bash
curl -sS -D - -o /dev/null https://local.senshac.com/es/contact/
```

Expected: an Access login redirect or 403, never the Astro page's 200 response. Then use an approved browser session to visit the localized Contact pages and `/en/consultation/`; submit only fictional `.test` values and confirm the preview reports that nothing was sent, no production form is present, and no contact request is made.

### Media CORS ownership and check

`media.senshac.com` is a separate origin from `local.senshac.com`. The frontend has no `_headers` file or media-origin response-header rule; Pages `_headers` or Vite `allowedHosts` cannot authorize browser reads from R2 media. `senshac-infra/docs/pages-r2-media-cutover.md` assigns R2 bucket CORS and Cloudflare media configuration to `senshac-infra`; the media runner/frontend object credentials do not own bucket CORS. A public response alone cannot establish whether `Access-Control-Allow-Origin` came from R2 bucket CORS or a Cloudflare edge response rule; the infra owner must inspect sanitized Cloudflare GET evidence to identify the source.

Read-only public checks performed with `Origin: https://local.senshac.com` returned the Jozsika font (206 for a one-byte range) and the known HLS manifest (200), but neither response included `Access-Control-Allow-Origin`. The same font returned `Access-Control-Allow-Origin: https://senshac.com` for the production origin. Therefore the local hostname currently cannot load the custom font through CORS, and HLS.js playback from that origin remains unverified/blocked pending infra review. No CORS, edge, DNS, or Access policy was changed. After an approved change, check the exact font and manifest (and each media segment referenced by the manifest) with:

```bash
curl -sS -D - -o /dev/null -H 'Origin: https://local.senshac.com' -H 'Range: bytes=0-0' 'https://media.senshac.com/fonts/jozsika-light-cb357743.woff2'
curl -sS -D - -o /dev/null -H 'Origin: https://local.senshac.com' 'https://media.senshac.com/videos/redesign/horizontal-1-corto/master.m3u8'
```

The approved response must include `Access-Control-Allow-Origin: https://local.senshac.com`; validate the fonts and HLS segments in the authorized browser as well. Do not add localhost, wildcard, or credentialed origins to production media policy to make the preview work.

### Permissions and blockers

The Astro preview itself needs no Cloudflare token. Per the infra cutover runbook, sanitized bucket-policy inspection requires a separate short-lived **R2 Storage: Read** token scoped to the media buckets; DNS/Workers-route discovery, if needed, uses **Zone: Read**, **DNS: Read**, and **Workers Routes: Read**. Never use S3 object credentials for account policy, and do not obtain write scopes for this preview. Tunnel creation/DNS routing/Access policy setup remains coordinator-owned; the tunnel runner needs only the already-provisioned named-tunnel credentials/config outside Git. `cloudflared` is not installed in this workspace, so the tunnel commands cannot be run here. `wrangler` is not needed for this Astro dev server and no Wrangler Pages/runtime binding is used.
