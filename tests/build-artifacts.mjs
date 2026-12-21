import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && bun tests/build-artifacts.mjs
// Checks the OG social image and the localized 404 outputs produced by the Bun build scripts.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

// OG PNG: IHDR width and height at bytes 16-23.
const png = readFileSync(join(ROOT, 'public/images/senshac-social.png'));
check('OG PNG signature', png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])));
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
check('OG PNG is 1200x630', width === 1200 && height === 630, `${width}x${height}`);

const svg = readFileSync(join(ROOT, 'public/images/senshac-social.svg'), 'utf8');
check('OG SVG viewBox is 0 0 1200 630', /viewBox="0 0 1200 630"/.test(svg));
// The card must not fetch anything at render time: only the XML namespaces may be URLs.
const remoteRefs = [...svg.matchAll(/https?:\/\/[^\s"')]+/g)].map((m) => m[0]).filter((u) => !u.startsWith('http://www.w3.org/'));
check('OG SVG has no remote references', remoteRefs.length === 0, remoteRefs.join(', '));

// Reviewed card source: PNG, meta, photo, wordmark artwork, licence notice.
for (const file of ['scripts/og-assets/senshac-social.png', 'scripts/og-assets/senshac-social.meta.json', 'scripts/og-assets/homepage-photo.jpg', 'scripts/og-assets/brand-artwork.inc.svg', 'scripts/og-assets/NOTICE.md']) {
  check(`OG input present: ${file}`, existsSync(join(ROOT, file)) && statSync(join(ROOT, file)).size > 0);
}
// The published SVG is a raster wrapper: no text outlines, no font data, no text elements.
check('OG SVG is a raster wrapper (one PNG image, no paths or text)', /<image\b[^>]*data:image\/png;base64,/.test(svg) && !/<path\b|<text\b|@font-face/.test(svg));
const meta = JSON.parse(readFileSync(join(ROOT, 'scripts/og-assets/senshac-social.meta.json'), 'utf8'));
const sha = (data) => createHash('sha256').update(data).digest('hex');
check('published PNG matches the reviewed source', sha(png) === meta.pngSha256);
// Nonblocking: the card is rendered by hand, so changed copy is reported, not failed.
const home = JSON.parse(readFileSync(join(ROOT, 'src/data/home-copy.json'), 'utf8')).en;
if (sha(JSON.stringify([home.eyebrow, home.headline])) !== meta.copySha256) console.log('WARN OG card is stale: homepage copy (en) changed since the card was rendered; run `bun run og:regenerate` on an authorised machine and review (not a failure)');
// No font binary may be committed.
const strayFonts = execSync('git ls-files scripts public', { cwd: ROOT }).toString().split('\n').filter((f) => /\.(ttf|otf|woff2?)$/.test(f));
check('no font binaries committed under scripts or public', strayFonts.length === 0, strayFonts.join(', '));

// Localized 404: each locale must be a regular HTML file, not a directory.
for (const locale of ['es', 'ca', 'en']) {
  const file = join(ROOT, 'dist', locale, '404.html');
  const isFile = existsSync(file) && statSync(file).isFile();
  check(`${locale}/404.html is a file`, isFile);
  if (isFile) {
    const html = readFileSync(file, 'utf8');
    check(`${locale}/404.html contains an HTML document`, /<html\b/i.test(html) && /<\/html>/i.test(html));
  }
}

// About is intentionally absent from the default dev artifact pending new owner mockups.
for (const locale of ['es', 'ca', 'en']) {
  check(`${locale}/about route is absent`, !existsSync(join(ROOT, 'dist', locale, 'about', 'index.html')));
}
const sitemap = readFileSync(join(ROOT, 'dist', 'sitemap.xml'), 'utf8');
check('sitemap contains no About URLs', !/\/(?:es|ca|en)\/about\//.test(sitemap));
const headers = readFileSync(join(ROOT, 'dist', 'es', 'index.html'), 'utf8');
check('default navigation has no About link', !/nav-about|href="\/es\/about\//.test(headers));

console.log(failures.length ? `FAILURES: ${failures.join('; ')}` : 'FAILURES: none');
process.exit(failures.length ? 1 : 0);
