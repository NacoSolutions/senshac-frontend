// Generates the 1200x630 social card: homepage photo, dark scrim, canonical wordmark, headline.
// Offline and deterministic: inputs are committed under scripts/og-assets/, and only those fonts
// are loaded (system fonts are disabled), so the output does not depend on the build machine.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { Resvg } from '@resvg/resvg-js';

const assets = new URL('./og-assets/', import.meta.url);
const outputSvg = new URL('../public/images/senshac-social.svg', import.meta.url);
const outputPng = new URL('../public/images/senshac-social.png', import.meta.url);

const WIDTH = 1200;
const HEIGHT = 630;
// Photo is 1200px wide (see og-assets/homepage-photo.jpg); this offset centres the band that holds the tiles and the cup.
const PHOTO_Y = -492;

const photo = (await readFile(new URL('homepage-photo.jpg', assets))).toString('base64');

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="title description">
  <title id="title">sens*hac — We design spaces for brands with something to say.</title>
  <desc id="description">Space, Brand Identity &amp; Strategy. sens*hac homepage social card.</desc>
  <defs>
    <linearGradient id="scrim-x" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#0a0a0a" stop-opacity="0.84"/>
      <stop offset="0.55" stop-color="#0a0a0a" stop-opacity="0.66"/>
      <stop offset="1" stop-color="#0a0a0a" stop-opacity="0.38"/>
    </linearGradient>
    <linearGradient id="scrim-y" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a0a0a" stop-opacity="0.12"/>
      <stop offset="0.6" stop-color="#0a0a0a" stop-opacity="0.2"/>
      <stop offset="1" stop-color="#0a0a0a" stop-opacity="0.6"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#0d0d0d"/>
  <image x="0" y="${PHOTO_Y}" width="${WIDTH}" height="1801" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,${photo}" href="data:image/jpeg;base64,${photo}"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#scrim-x)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#scrim-y)"/>

  <text x="72" y="104" fill="#ffffff" font-family="Jozsika Light" font-weight="400" font-size="52" letter-spacing="-1">sens<tspan font-family="Space Mono" font-weight="700" font-size="34" letter-spacing="0" dy="-20">*</tspan><tspan dy="20">hac</tspan></text>

  <text font-family="Jozsika Light" font-weight="400" font-size="64" fill="#ffffff" letter-spacing="0">
    <tspan x="72" y="330">We design spaces for brands</tspan>
    <tspan x="72" dy="80">with something to say.</tspan>
  </text>

  <path d="M72 452h72" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2"/>
  <text x="72" y="500" fill="#ffffff" fill-opacity="0.9" font-family="Jozsika Light" font-weight="400" font-size="36">Space, Brand Identity &amp; Strategy</text>
  <text x="72" y="578" fill="#ffffff" fill-opacity="0.6" font-family="Space Mono" font-weight="700" font-size="16" letter-spacing="3">SENSHAC.COM</text>
</svg>
`;

await mkdir(new URL('../public/images/', import.meta.url), { recursive: true });
await writeFile(outputSvg, svg);

// Only SIL OFL 1.1 faces are bundled. Sinteca is proprietary (© Yukita Creative) and must not be committed or rasterised here.
const fontFiles = ['jozsika-light.ttf', 'space-mono-bold.ttf'].map((name) => new URL(name, new URL('fonts/', assets)).pathname);
const renderer = new Resvg(svg, {
  background: '#0d0d0d',
  fitTo: { mode: 'width', value: WIDTH },
  font: {
    loadSystemFonts: false,
    fontFiles,
    defaultFontFamily: 'Jozsika Light',
  },
});
await writeFile(outputPng, renderer.render().asPng());
console.log(`Generated ${outputSvg.pathname} and ${outputPng.pathname}`);
