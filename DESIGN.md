# Design

Status labels: **Live** (on `main` today), **Dev** (this branch), **Planned** (not shipped).

## Grid and gutters

- **Dev.** Header and homepage use a shared 12-column grid: `repeat(12, minmax(0, 1fr))` (`Header.astro`, `HomePage.astro`, `mobile-shells.css`). Homepage headline starts at column 5.
- **Dev.** Chrome gutter is `--chrome-gutter` (`src/styles/chrome-theme.css`).

## Spacing

- **Dev.** `--chrome-golden-ratio: 1.618`.
- **Dev.** `--chrome-golden-inset = --chrome-vertical-space × 1.618`. The header top inset and footer top padding use this token.
- **Dev.** Example: with a vertical space of `16px`, the golden inset is about `25.9px`. Use the token, not a literal.
- **Dev.** Consultation intro spacing uses scoped gap tokens in `ConsultationPage.astro` (title, offer, summary gaps), not margin overrides on children.

## Typography

Brand faces, as the site uses them:

| Role | Face | Token |
| --- | --- | --- |
| Body, nav, forms | Sinteca | `--site-font-body` |
| Display headlines | Jozsika | `--site-font-display` |
| Star (`*`) and mono labels | Space Mono Bold | `.brand-mark__star` |

- **Dev.** Type scale tokens live in `src/styles/typography.css`: `--type-h1`, `--type-hero-title`, `--type-body`, `--type-label`, `--type-legal-*`.
- **Dev.** Legal pages: body `1.125rem`, title `1.125rem × 1.618`, measure `68ch` (`LegalPage.astro`).
- **Licence.** Sinteca is proprietary. The site serves it from the media host. The repository commits no font binary. The social card is a static raster (see Social card).

## Backdrop and chrome states

- **Dev.** Photo backdrop (`PhotoBackdrop.astro`) on the homepage, 404, legal pages, contact, and consultation. Each route has its own scrim strength (`PageLayout.astro`).
- **Dev.** Header and footer are always opaque in both themes and at every scroll position (`--chrome-opaque-background`, `--chrome-opaque-foreground`). No transparent or scroll-state variant exists.
- **Dev.** Imagery sits strictly between the chrome bounds: `PageLayout.astro` measures the header and footer into `--chrome-header-height` and `--chrome-footer-height`; the photo backdrop and homepage carousel start at the header bottom, and stop at the footer top only where the footer is in the first viewport (`body.chrome-footer-in-view`: homepage and project pages). Stories and the single-photo project hero fill the same stage.
- **Dev.** Chrome theme: `data-chrome-theme` on `<html>`, set by an inline pre-paint script from `localStorage` key `senshac-theme`. Default is **light**.
- **Dev.** Language menu (`LanguagePicker.astro`) is the Alpine `chromeMenu` component.
- **Dev, hidden.** Theme picker (`ThemePicker.astro`) is mounted only when the build sets `PUBLIC_THEME_PICKER=1`. Default builds omit it. Its cycle is light → dark → system.

## Footer

- **Dev.** The shared footer is two lines on desktop: a divider, then one compact row with the Privacy and Legal links and a small brand star to their right. On narrow screens (up to 767px) the row is contact icons left, the star centred, social icons right; Privacy and Legal sit centred on a second row. Visuals are small; each link and the star keep a 44px tap area.
- **Dev.** On the homepage and project pages the footer sits at the bottom of the first viewport (hero height is `100svh - --chrome-footer-height`, measured in `PageLayout.astro`; fallback `5rem`). Very short viewports keep a minimum hero height and scroll. The footer is opaque in both themes.
- **Dev.** Contact and social entries live in `ContactLinks.astro` and render in the Contact page left rail (two groups side by side on mobile).
- **Dev.** Design/development attribution copy is kept in `src/data/attribution.json`, unused until the About page exists.

## Accessibility and motion

- **Dev.** Menus support keyboard navigation: open, move between items, close with focus restore.
- **Dev.** Touch targets are at least 44px in the menus.
- **Dev.** Reduced motion: menu fades, reveal animations, and the cursor respect `prefers-reduced-motion`.
- **Dev.** Forms are protected by Turnstile. A failed or blocked challenge shows an error and does not leave submit silently dead.

## Social card

- **Dev.** `public/images/senshac-social.{png,svg}`, 1200×630. The reviewed local card remains the fallback; configured builds publish the returned locale-specific image URL in homepage `og:image` metadata.
- **Dev.** The committed reviewed PNG is validated and copied by `scripts/publish-og.mjs`. The Bun prebuild script then calls the Worker API when both `OG_CARD_API_URL` and `OG_CARD_API_TOKEN` are configured, passing localized copy from `src/data/home-copy.json`; without either variable, it uses the deterministic reviewed-card fallback. The response references content-addressed remote objects, so unchanged copy reuses them.
- **Dev.** To manually regenerate the reviewed fallback, on an authorised machine with locally licensed Sinteca Regular and Semibold OTF/TTF files: `OG_SINTECA_FILE=/path/to/Sinteca-Regular.otf OG_SINTECA_SEMIBOLD_FILE=/path/to/Sinteca-Semibold.otf bun run og:regenerate`. Nothing is fetched and no font is committed. Review the PNG, then commit it with the meta file.
- **Dev.** Selected design: white brandmark; tagline and headline on the right two-thirds of the 12-column composition (starting at column 5); no printed domain or divider. Typography is Sinteca Semibold for the tagline and Sinteca Regular for the headline.
- **Rule.** Do not commit, embed or serve a font or text outlines for the card. Do not add remote inputs.

## Planned scope

Not shipped. Do not describe these as current.

- **Planned.** HTMX and hyperscript. Neither is in `package.json` or `src/`.
- **Planned.** Editable content through a CMS (see [docs/content-boundary.md](docs/content-boundary.md)).
- **Planned.** Theme picker placement in the header grid. The picker is hidden until a layout is designed.
