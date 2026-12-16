// EXPLICIT, MANUAL regeneration of the social card. Not part of `bun run build`, and not run in CI.
//
//   OG_SINTECA_FILE=/path/to/Sinteca-Regular.otf OG_SINTECA_SEMIBOLD_FILE=/path/to/Sinteca-Semibold.otf bun run og:regenerate
//
// Requires locally licensed Sinteca Regular and Semibold OTF/TTF files. No fonts are fetched or
// committed. The tagline uses Semibold; the headline uses Regular. Text is rasterized directly, so
// no font data or outlines are published. Review the PNG and metadata before committing both.
import { readFile, writeFile } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';
import { create } from 'fontkitten';
import { WIDTH, HEIGHT, copyHash, currentCopy, pngProblems, sha256Hex } from './og-card.mjs';

const regularFontPath = process.env.OG_SINTECA_FILE;
const semiboldFontPath = process.env.OG_SINTECA_SEMIBOLD_FILE;
if (!regularFontPath || !semiboldFontPath) {
  throw new Error('OG card: set OG_SINTECA_FILE and OG_SINTECA_SEMIBOLD_FILE to locally licensed Sinteca Regular and Semibold .otf/.ttf files. Nothing is fetched.');
}
for (const fontPath of [regularFontPath, semiboldFontPath]) {
  if (!/\.(otf|ttf)$/i.test(fontPath)) throw new Error('OG card: Sinteca font files must be .otf or .ttf files.');
}

const assets = new URL('./og-assets/', import.meta.url);
const regularFont = create(await readFile(regularFontPath));
const semiboldFont = create(await readFile(semiboldFontPath));
const family = regularFont.familyName;
const semiboldFamily = semiboldFont.familyName;
if (!family?.startsWith('Sinteca') || !semiboldFamily?.startsWith('Sinteca')) {
  throw new Error('OG card: supplied font files must be Sinteca Regular and Semibold.');
}

const PHOTO_Y = -492; // 1200px-wide photo; centres the band with the tiles and the cup
const MARGIN = WIDTH * 0.06; // shared 88% shell
const GUTTER = 24;
const COLUMN = (WIDTH - 2 * MARGIN - 11 * GUTTER) / 12;
const COPY_X = MARGIN + 4 * (COLUMN + GUTTER); // column 5
const COPY_WIDTH = WIDTH - MARGIN - COPY_X;
const COPY_CENTER_Y = 420; // two-thirds down
// Homepage ratios (headline 54.4 : tagline 17.3 : wordmark 32), scaled for thumbnails.
const HEADLINE_SIZE = 66, HEADLINE_LEADING = 1.08, HEADLINE_TRACKING = -0.01;
const TAGLINE_SIZE = 22, TAGLINE_GAP = 22;

const round = (v) => Math.round(v * 100) / 100;
const measure = (text, size, tracking) => {
  let width = 0;
  for (const char of text) width += (regularFont.glyphForCodePoint(char.codePointAt(0)).advanceWidth / regularFont.unitsPerEm) * size + tracking * size;
  return width;
};
function wrap(text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, HEADLINE_SIZE, HEADLINE_TRACKING) > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  return lines;
}
const escape = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const copy = currentCopy();
const lines = wrap(copy.headline, COPY_WIDTH);
const leading = HEADLINE_SIZE * HEADLINE_LEADING;
const cap = regularFont.capHeight / regularFont.unitsPerEm;
const groupHeight = TAGLINE_SIZE * cap + TAGLINE_GAP + cap * HEADLINE_SIZE + (lines.length - 1) * leading;
const taglineY = COPY_CENTER_Y - groupHeight / 2 + TAGLINE_SIZE * cap;
const headlineY = taglineY + TAGLINE_GAP + HEADLINE_SIZE * cap;

const photo = (await readFile(new URL('homepage-photo.jpg', assets))).toString('base64');
const brandArtwork = await readFile(new URL('brand-artwork.inc.svg', assets), 'utf8');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="scrim-x" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0a0a0a" stop-opacity="0.5"/><stop offset="0.3" stop-color="#0a0a0a" stop-opacity="0.62"/><stop offset="1" stop-color="#0a0a0a" stop-opacity="0.8"/></linearGradient>
    <linearGradient id="scrim-y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0a0a" stop-opacity="0.2"/><stop offset="0.6" stop-color="#0a0a0a" stop-opacity="0.12"/><stop offset="1" stop-color="#0a0a0a" stop-opacity="0.4"/></linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#0d0d0d"/>
  <image x="0" y="${PHOTO_Y}" width="${WIDTH}" height="1801" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,${photo}"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#scrim-x)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#scrim-y)"/>
  ${brandArtwork.trim()}
  <text x="${round(COPY_X)}" y="${round(taglineY)}" font-family="${escape(semiboldFamily)}" font-weight="600" font-size="${TAGLINE_SIZE}" fill="#ffffff" fill-opacity="0.9">${escape(copy.eyebrow)}</text>
  ${lines.map((line, i) => `<text x="${round(COPY_X)}" y="${round(headlineY + i * leading)}" font-family="${escape(family)}" font-weight="400" font-size="${HEADLINE_SIZE}" letter-spacing="${round(HEADLINE_TRACKING * HEADLINE_SIZE)}" fill="#ffffff">${escape(line)}</text>`).join('\n  ')}
</svg>`;

const png = new Resvg(svg, {
  background: '#0d0d0d',
  fitTo: { mode: 'width', value: WIDTH },
  font: { loadSystemFonts: false, fontFiles: [regularFontPath, semiboldFontPath], defaultFontFamily: family },
}).render().asPng();
const problems = pngProblems(png);
if (problems.length) throw new Error(`OG card: ${problems.join('; ')}`);

await writeFile(new URL('senshac-social.png', assets), png);
await writeFile(new URL('senshac-social.meta.json', assets), `${JSON.stringify({
  note: 'Rendered by scripts/generate-og.mjs from locally licensed Sinteca Regular and Semibold files (tagline Semibold, headline Regular). Static raster; no font data or outlines are published.',
  copy,
  copySha256: copyHash(copy),
  pngSha256: sha256Hex(png),
}, null, 2)}\n`);
console.log(`Wrote scripts/og-assets/senshac-social.png (${png.length} bytes). Review it, then commit the PNG and meta.`);
