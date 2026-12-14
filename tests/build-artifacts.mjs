import { execSync } from 'node:child_process';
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

// Offline inputs for the generator: photo, outlined brand artwork, the two bundled OFL faces, and licence notices.
for (const file of ['scripts/og-assets/homepage-photo.jpg', 'scripts/og-assets/brand-artwork.inc.svg', 'scripts/og-assets/fonts/jozsika-light.ttf', 'scripts/og-assets/fonts/space-mono-bold.ttf', 'scripts/og-assets/fonts/OFL.txt', 'scripts/og-assets/NOTICE.md']) {
  check(`OG input present: ${file}`, existsSync(join(ROOT, file)) && statSync(join(ROOT, file)).size > 0);
}
// No font binary other than the two OFL subsets may be committed.
const strayFonts = execSync('git ls-files scripts/og-assets public', { cwd: ROOT }).toString().split('\n').filter((f) => /\.(ttf|otf|woff2?)$/.test(f) && !/(jozsika-light|space-mono-bold)\.ttf$/.test(f));
check('no unlicensed font binaries committed under scripts/og-assets or public', strayFonts.length === 0, strayFonts.join(', '));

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

console.log(failures.length ? `FAILURES: ${failures.join('; ')}` : 'FAILURES: none');
process.exit(failures.length ? 1 : 0);
