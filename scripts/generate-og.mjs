import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const output = new URL('../public/images/senshac-social.svg', import.meta.url);
const pngOutput = new URL('../public/images/senshac-social.png', import.meta.url);
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-labelledby="title description">
  <title id="title">Sens*Hac — Space, Brand Identity &amp; Strategy</title>
  <desc id="description">Sens*Hac creates spaces for brands with something to say.</desc>
  <rect width="1200" height="630" fill="#0d0d0d"/>
  <path d="M840 0h360v630H640z" fill="#171717"/>
  <path d="M840 0h360v2H840z" fill="#fff" opacity=".18"/>
  <circle cx="1010" cy="315" r="190" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>
  <circle cx="1010" cy="315" r="140" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>
  <text x="88" y="112" fill="#fff" font-family="Arial, sans-serif" font-size="42" font-weight="700" letter-spacing="-2">Sens<tspan font-family="monospace" font-size="34">*</tspan>Hac</text>
  <path d="M1010 205l19 83 83 27-83 27-19 83-27-83-83-27 83-27z" fill="#fff"/>
  <text x="90" y="295" fill="#fff" font-family="Georgia, serif" font-size="54" font-weight="400">Space, Brand Identity</text>
  <text x="90" y="363" fill="#fff" font-family="Georgia, serif" font-size="54" font-weight="400">&amp; Strategy.</text>
  <path d="M90 424h74" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
  <text x="90" y="474" fill="#fff" fill-opacity=".72" font-family="Arial, sans-serif" font-size="25">We design spaces for brands with something to say.</text>
  <text x="90" y="570" fill="#fff" fill-opacity=".48" font-family="Arial, sans-serif" font-size="16" letter-spacing="4">SENSHAC.COM</text>
</svg>`;
await mkdir(new URL('../public/images/', import.meta.url), { recursive: true });
await writeFile(output, svg);
const render = spawnSync('magick', ['-background', '#0d0d0d', `${output.pathname}[0]`, '-resize', '1200x630!', '-type', 'TrueColor', '-colorspace', 'sRGB', '-strip', '-define', 'png:compression-level=9', pngOutput.pathname], { stdio: 'inherit' });
if (render.error) throw render.error;
if (render.status !== 0) throw new Error(`ImageMagick exited with status ${render.status}`);
console.log(`Generated ${output.pathname} and ${pngOutput.pathname}`);
