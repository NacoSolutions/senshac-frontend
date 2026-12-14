import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
const root = path.join(process.cwd(), 'dist');
const htmlFiles = [];
async function walk(dir) { for (const entry of await readdir(dir, { withFileTypes: true })) { if (entry.name === '_astro') continue; const file = path.join(dir, entry.name); if (entry.isDirectory()) await walk(file); else if (entry.name.endsWith('.html')) htmlFiles.push(file); } }
await walk(root);
const expected = ['index.html', ...['es','ca','en'].flatMap(l => [`${l}/contact/index.html`,`${l}/consultation/index.html`,`${l}/privacy-policy/index.html`,`${l}/legal-notice/index.html`, `${l}/projects/index.html`, ...['la-trobada','doley','calma'].map(s => `${l}/projects/${s}/index.html`)])];
for (const file of expected) await access(path.join(root, file));
const errors=[];
for (const file of htmlFiles) { const html=await readFile(file,'utf8'); for(const token of ['cutover.senshac.com','ClientRouter','/es/works','/ca/works','/en/works','/es/studio','/ca/studio','/en/studio','href="/es/methods"']) if(html.includes(token)) errors.push(`${file}: ${token}`); for(const m of html.matchAll(/(?:href|src)="(\/_astro\/[^\"]+|\/favicon[^\"]*)"/g)) { const target=path.join(root,m[1]); try { await access(target); } catch { errors.push(`${file}: missing ${m[1]}`); } } }
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log(`Verified ${expected.length} required HTML outputs; scanned ${htmlFiles.length} HTML files.`);

for (const file of ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt']) await access(path.join(root, file));
await access(path.join(process.cwd(), 'functions/_middleware.js'));
for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt', ...htmlFiles]) {
  const content = await readFile(path.isAbsolute(file) ? file : path.join(root, file), 'utf8');
  if (content.includes('/methods/consultation')) errors.push(`${file}: contains legacy consultation route`);
}
const sitemap = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
if (!/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(sitemap)) errors.push('sitemap.xml: invalid or missing urlset');
if (/https:\/\/senshac\.com\/(?:works|studio)(?:\/|<)/.test(sitemap)) errors.push('sitemap.xml: contains an unlaunched route');
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log('Verified discovery files and sitemap route scope.');

const functionFiles = [];
async function walkFunctions(dir) { for (const entry of await readdir(dir, { withFileTypes: true })) { const file = path.join(dir, entry.name); if (entry.isDirectory()) await walkFunctions(file); else if (/\.(?:js|mjs)$/.test(entry.name)) functionFiles.push(file); } }
await walkFunctions(path.join(process.cwd(), 'functions'));
for (const file of [...functionFiles.map(file => path.relative(root, file))]) {
  const { spawnSync } = await import('node:child_process');
  const check = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
  if (check.status !== 0) errors.push(`${file}: syntax check failed: ${check.stderr.trim()}`);
}
for (const file of functionFiles) if ((await readFile(file, 'utf8')).includes('senshac-web.pages.dev')) errors.push(`${path.relative(root, file)}: contains proxy host`);

if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; } else console.log(`Verified ${functionFiles.length} Cloudflare Function JavaScript files and proxy removal.`);
