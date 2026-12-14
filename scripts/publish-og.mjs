// Publishes the reviewed social card. Runs at the start of `bun run build`.
//
// The card is a static raster image rendered once, offline, on an authorised machine (see
// `bun run og:regenerate`). This script only validates and copies it: no fonts, no network, no
// rendering. The SVG URL stays valid as a thin wrapper around the same PNG, so it carries no text
// outlines and no font data.
//
// This automates PUBLICATION of the reviewed image. It does not re-render the card when the
// homepage copy changes. If src/data/home-copy.json no longer matches the copy recorded in
// scripts/og-assets/senshac-social.meta.json, this prints a warning (it never fails the build);
// regenerate and review the card to bring them back in line.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { WIDTH, HEIGHT, copyHash, currentCopy, pngProblems, sha256Hex } from './og-card.mjs';

const source = new URL('./og-assets/senshac-social.png', import.meta.url);
const metaFile = new URL('./og-assets/senshac-social.meta.json', import.meta.url);
const outDir = new URL('../public/images/', import.meta.url);

const png = await readFile(source);
const meta = JSON.parse(await readFile(metaFile, 'utf8'));

const problems = pngProblems(png);
if (sha256Hex(png) !== meta.pngSha256) problems.push('PNG does not match pngSha256 in senshac-social.meta.json (re-run og:regenerate or update the meta after review)');
if (problems.length) throw new Error(`OG card: ${problems.join('; ')}`);

if (copyHash(currentCopy()) !== meta.copySha256) {
  console.warn('WARNING OG card is stale: src/data/home-copy.json (en) changed since the card was rendered. Publishing the last reviewed card; run `bun run og:regenerate` on an authorised machine and review it.');
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title description">
  <title id="title">sens*hac — ${escape(meta.copy.headline)}</title>
  <desc id="description">${escape(meta.copy.eyebrow)} sens*hac homepage social card.</desc>
  <image width="${WIDTH}" height="${HEIGHT}" xlink:href="data:image/png;base64,${png.toString('base64')}" href="data:image/png;base64,${png.toString('base64')}"/>
</svg>
`;

await mkdir(outDir, { recursive: true });
await writeFile(new URL('senshac-social.png', outDir), png);
await writeFile(new URL('senshac-social.svg', outDir), svg);
console.log('Published senshac-social.png and raster-wrapper senshac-social.svg');
