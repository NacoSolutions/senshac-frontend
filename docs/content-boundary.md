# Content boundary

Status labels: **Live** (current, in use on `main`), **Dev** (on `dev`, not yet promoted), **Planned** (not built).

## Current state

- **Live.** Locale copy lives in `src/data/*.json` and in Astro components (`src/components/*.astro`). Headlines and legal text are partly inline in markup.
- **Live.** `public/admin/config.yml` points the CMS at `NacoSolutions/senshac-content`, branch `main`, with two collections: `config` and `translations`. Its backend `base_url` is the backend Worker.
- **Live.** The content repo `senshac-content` is not archived. A snapshot branch `pre-frontend-content-migration` (created at `main` `ddbbdce`) preserves the state before any migration. Leave `main` and existing consumers intact.
- **Live.** Structured data: `src/data/contact-structured-data.json`. Navigation and chrome: `src/data/chrome.json`. Page metadata: `src/data/pages.json`. Localized native pages: `src/data/native-pages.json`. Consultation pages: `src/data/consultation-pages.json`.

## Principles (Planned)

- Editable content is structured data: plain text and locale keys, not HTML blobs. Keep legal semantics (for example privacy and legal-notice meaning) as named fields, not free-form markup.
- Separate four things: editable content, presentation settings (allowlisted tokens such as colors or a theme default), behavior (Alpine components, forms), and operational settings (secrets, endpoints, Pages config). Only the first two can be edited by an owner.
- Validate content at build time with typed schemas. Fail the build clearly on invalid data. Keep the last known-good content as the fallback.
- Keep localized copy complete for `es`, `ca`, `en`. A missing key fails the build.

## Planned sequence

1. **Inventory.** List every consumer of `src/data/*.json` and every hard-coded copy string in components. (Planned.)
2. **Schema.** Define typed structures for one bounded page family first. The first candidate is the homepage copy or the legal page structure, whichever is simplest. (Planned.)
3. **Parity.** Move that family's copy into validated data with no change in rendered output. Compare built HTML and screenshots before and after. (Planned.)
4. **Adapter.** Build-time sync from `senshac-content` into the frontend data path. Explicit, not runtime. (Planned.)
5. **Write target.** Point the CMS at the content repo only after the adapter and parity pass. (Planned.)
6. **Cutover and archive.** Retire any remaining consumers. Archive a repo only after both repos and the CMS write target are migrated, or after an explicit decision to retire it. (Planned.)

Until step 5, `public/admin/config.yml` and existing consumers stay as they are.

## Owner editing (Planned)

- Owners edit text, site settings, and metadata in the content repo without frontend commits.
- A content change triggers a preview or production rebuild with no frontend code commit.
- Draft, preview, and publish map to branches and environments. Mapping is not yet decided.
- Editable presentation settings are an allowlist. Secrets, runtime, and deploy settings are never editable through the CMS.
- Do not configure production CMS credentials until the plan is verified.

## Future CMS mapping (Planned)

- Sveltia CMS is the candidate editor. The mapping from current `public/admin/config.yml` collections to typed structures is not written yet.
