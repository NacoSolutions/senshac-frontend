# OG card inputs: provenance and licences

| Input | What it is | Provenance |
| --- | --- | --- |
| `senshac-social.png` | The reviewed 1200×630 social card, a static raster. | Rendered once with the owner's locally licensed Sinteca (Complete Family Logo License; the public Yukita EULA §2.3 permits commercial static digital images and logo/tagline use). Published only as this image. |
| `senshac-social.meta.json` | Copy text, copy hash and PNG hash recorded at render time. | Used by the build and tests to validate the PNG and flag stale copy. |
| `homepage-photo.jpg` | Homepage photo `redesign/photos/img-9212`, 1200px wide. | Site photography, used as approved for the social card. |
| `brand-artwork.inc.svg` | Outlined wordmark `sens*hac`, an input to the manual regeneration only. | Already in the repository before this change (the tagline outline was removed). It is composited into the PNG and is not published as vector. |

Publication rules (Yukita EULA §3 restricts font distribution and derivatives):
- No font binary is committed, embedded or served for the card. The published SVG wraps the PNG and has no outline paths.
- No new reusable outline paths are added. `brand-artwork.inc.svg` was already committed; do not copy it into public output.
- The licence lists two users / two computers and OTF/TTF. Regeneration runs only on an authorised machine with the local file.
- The licence certificate and the licensee's personal details are not kept in this repository.
