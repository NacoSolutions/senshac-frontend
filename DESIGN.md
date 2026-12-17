# Design system and visual QA

This guide separates shipped implementation from recommendations. “Current” describes code on this branch; “Guideline” is a direction for new work, not a claim that every route or size already conforms. Check code and screenshots before extending either.

## Composition and brand

- **Current:** the site shell shares one responsive content rail: header and footer use `--page-shell-width` in `src/styles/mobile-shells.css`; the wide editorial pages use that same rail. At desktop, editorial pages use a 12-column grid with a 4-column left rail, a 1-column gap, and a 7-column main rail. At narrow widths these rails stack. Align content edges with the header/footer, not the viewport edge.
- **Current:** the homepage and project stories are image-led stages between opaque header/footer chrome. Contact, Consultation and legal pages use photo/frosted surfaces. Do not copy their backdrop treatment onto unrelated routes or redesign them while changing another route.
- **Current brand roles:** body, nav and form UI use `--site-font-body` (Sinteca); display headings use `--site-font-display` (Jozsika) and `--site-display-transform` (normally uppercase); labels use Space Mono via `--font-mono`. Font assets are served from the media host, not committed. These preset variables may change roles; use the variables, not font literals.
- **Guideline:** keep content hierarchy clear, use a small number of consistent type and spacing roles, and preserve the Sens*hac wordmark and restrained image-led presentation. Avoid decorative ratios, palette overrides and novel typography without a brief.

## Layout and spacing

- **Current:** `--chrome-gutter` is the horizontal chrome spacing token; the shared shell is `--page-shell-width` (defined in `mobile-shells.css`) and automatically adapts. Desktop editorial grid columns begin at 768px; page breakpoint values are documented in `src/lib/breakpoints.mjs`. Header/footer and page content should share shell edges.
- **Current:** `--chrome-vertical-space` is half `--chrome-gutter`. `--chrome-golden-ratio: 1.618` and `--chrome-golden-inset` are used for the header top inset and footer top padding. This is a specific chrome rhythm implementation, not a universal layout formula. The legal title token also uses 1.618 times its body token. Do not derive every size or column from the golden ratio.
- **Guideline:** use a 4px base rhythm for new spacing and sizing, with responsive `clamp()`/breakpoint adjustments where readability or fit requires it. A Fibonacci-derived, rounded-to-4px reference sequence is 4, 8, 12, 20, 32, 52, 84 CSS px. Useful roles: fine separation 4/8; compact control or label gaps 12; component/paragraph spacing 20; section starts 32; large section separation 52; exceptional hero separation 84. These are recommendations, not a shipped global token set. Existing CSS uses many rem, clamp, utility, and route-specific values; do not mechanically change them to match this list.
- Keep text measures readable, use min-width: 0 in grid children, and stack rails in logical reading order on mobile. Horizontal carousels may scroll; their controls must remain reachable and stateful.

## Type, controls and accessibility

- **Current:** responsive type tokens (`--type-h1`, `--type-h2`, `--type-h3`, `--type-body`, `--type-body-compact`, `--type-label`, etc.) are in `src/styles/typography.css`. Legal copy has dedicated body, leading and measure tokens. Use existing role tokens before introducing route-specific sizes.
- **Guideline:** interactive targets should be at least 44×44 CSS px, including icon-only controls; preserve visible focus, meaningful labels, semantic headings, keyboard operation and adequate text contrast. Avoid relying on color alone for active states.
- **Current:** chrome can be light or dark (`data-chrome-theme`); chrome and frosted surfaces have paired tokens in `chrome-theme.css`. The theme picker is build-flag gated. Check both theme states where enabled and ensure route backgrounds, text, rules, media and focus indicators remain legible.
- **Current:** use `prefers-reduced-motion` to disable or simplify nonessential animation. Scrolling and carousel interaction must continue to work without smooth motion; avoid continuous decorative motion.

## Media and visual QA

- Use `R2Picture`/`R2Video` and established media IDs; do not invent URLs, add unverified imagery, or use unrelated stock. A video should retain a stable aspect ratio, not autoplay unless specifically approved, and expose native controls. Only set a poster when it is verified to match the approved source. Note missing owner-supplied assets rather than substituting.
- Before review, check representative desktop and mobile widths, all supported locales, light/dark when available, keyboard/focus, reduced-motion, horizontal overflow, shell alignment, carousel scrolling/state, media dimensions and playback. Compare screenshots to the approved brief/mockup and note any unavailable assets, remote-media/CORS limits, or unverified playback. HTTP success alone is not visual approval; owner/admin sign-off is required before merge.

## Current implementation notes

- Shared header/footer are opaque in both chrome themes. `PageLayout.astro` measures their heights for backdrop/story placement; do not assume fixed measurements except the CSS fallback tokens.
- Contact and Consultation share frosted form tokens and their current form safety behavior. About's contact-preview form is build-flag gated and is no-send; do not change production form behavior or contact copy as part of visual work.
- Language menu is the Alpine `chromeMenu` component. Theme picker (`ThemePicker.astro`) is included only with `PUBLIC_THEME_PICKER=1`; default builds omit it.
- The footer has different compact arrangements at mobile and desktop; its actual implementation in `Footer.astro` is authoritative. Attribution content in `src/data/attribution.json` may be unused on routes.
- Social-card generation and its licensing constraints are in `scripts/publish-og.mjs`; do not commit font binaries or text outlines. Remote inputs belong in `flake.lock`-pinned published sources, never local workspace paths.
- HTMX, hyperscript, and CMS editing remain planned only; see `docs/content-boundary.md` for the content boundary.
