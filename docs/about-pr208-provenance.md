# About page review notes (PR #208)

## Owner copy provenance

`/workspace/senshac-owner-review.bryIez/about.idml` is the text reference; `about.pdf` is the approved visual reference. The Spanish copy retained in `src/data/about-copy.json` maps to these IDML stories:

- `Story_u6`: the two opening paragraphs (design approach and customer/team/operations).
- `Story_u14`: mission statement.
- `Story_u15`: the three objectives and their supporting text.
- `Story_u8` / `Story_u7`: “Hola, soy Ester... sin hache. Y este es mi estudio.” and the two biography paragraphs.
- `Story_u9`: Ester Cobles’ founder/creative-director credit.
- `Story_u1f`: “La coletilla”; its accompanying phonetic explanation is in the owner layout.
- `Story_uc`, `Story_u12`, `Story_uf`, and `Story_u10`: recognition heading and the INTERCIDEC, Argo Awards, and CODIC entries.
- `Story_u17`: “El proceso”.
- `Story_u20`: “¿Empezamos?”.

The Spanish award rows now use the owner wording, with award years kept in their own right-aligned column as in the PDF. Catalan and English are faithful localized versions; project title “Agua, una dosis de realidad” remains unchanged.

The visible opening and process-intro copy are not treated alike: both opening paragraphs are present in `Story_u6` and the PDF, so they remain; the separate “Un proceso compartido…” paragraph had no owner-source support and was removed. The visible eyebrow, video caption, objective/award numbering, and standalone Instagram promo heading/profile link were also removed. “¿Empezamos?” remains because it is in `Story_u20`; the extra CTA paragraph and link were removed. The existing Contact form preview remains opt-in and its implementation/behavior is untouched.

## Items needing owner resolution

- `Story_ub` in the IDML contains the “Antes de graduarme en la Massana…” trajectory passage. The approved PDF does not show a separate trajectory section, and that passage repeats some of the biography’s studio-history material. It is omitted from the page to follow the PDF layout; please confirm if the IDML passage should be restored elsewhere.
- The PDF’s phase 02 reads: “Si hacemos match, voy a tu local. Tomo medidas y estudio a fondo tu marca, lo que ofreces y cómo funcionas.” The existing phase content reads: “Si hacemos match, voy a tu local, tomo medidas y estudio a fondo tu marca y lo que ofreces.” The prior owner approval on [PR #206](https://github.com/NacoSolutions/senshac-frontend/pull/206) explicitly requested preserving the existing About phase copy, so the five previously approved phase cards and their localized versions are retained pending clarification. Phases 04–05 are not shown in the PDF preview; they are retained under that same approval. No editorial wording has been invented to reconcile the differences.

## Layout and accessibility

The orchestration admin direction for PR #208 intentionally overrides the PDF’s process-section left/right placement: on desktop the independent R2 process image occupies the left third and the process heading/cards/controls occupy the right two-thirds. On mobile the DOM reading order remains heading, phases and controls, then image; no CSS `order` is used. The image is independent of the phase carousel. The phase rail remains touch-scrollable, keyboard-focusable with arrow-key support, and synchronized with the 44px previous/next buttons and current-phase state.

This visual divergence must be kept explicit when sharing the PR screenshots. The existing localized motion controls, reduced-motion default, session persistence, muted looping playback, and one-Reel arbitration are unchanged. The retained UI-only labels (hidden localized page H1, video accessible name, process-region/control labels, Instagram region/track labels, and per-card outbound-link names) are navigation/accessibility labels, not new editorial copy. Instagram captions remain feed-provided card content.

## Screenshots

Headless Chromium screenshots of `/es/about/` were captured at 1440×3900 (desktop) and 390×5000 (mobile). They show the deliberate desktop image-left/content-right divergence noted above. Current artifacts: `/tmp/pr208-about-desktop-final.png` and `/tmp/pr208-about-mobile-final.png`.
