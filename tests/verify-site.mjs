import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
const root = path.join(process.cwd(), 'dist');
const htmlFiles = [];
async function walk(dir) { for (const entry of await readdir(dir, { withFileTypes: true })) { if (entry.name === '_astro') continue; const file = path.join(dir, entry.name); if (entry.isDirectory()) await walk(file); else if (entry.name.endsWith('.html')) htmlFiles.push(file); } }
await walk(root);
const expected = ['index.html', ...['es','ca','en'].flatMap(l => [`${l}/contact/index.html`,`${l}/contact/guided/index.html`,`${l}/consultation/index.html`,`${l}/privacy-policy/index.html`,`${l}/legal-notice/index.html`])];
for (const file of expected) await access(path.join(root, file));
const errors=[];
for (const file of htmlFiles) { const html=await readFile(file,'utf8'); for(const token of ['cutover.senshac.com','ClientRouter','/es/works','/ca/works','/en/works','/es/studio','/ca/studio','/en/studio','href="/es/methods"']) if(html.includes(token)) errors.push(`${file}: ${token}`); for(const m of html.matchAll(/(?:href|src)="(\/_astro\/[^\"]+|\/favicon[^\"]*)"/g)) { const target=path.join(root,m[1]); try { await access(target); } catch { errors.push(`${file}: missing ${m[1]}`); } } }
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log(`Verified ${expected.length} required HTML outputs; scanned ${htmlFiles.length} HTML files.`);

for (const file of ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt', 'admin/index.html']) await access(path.join(root, file));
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
for (const file of functionFiles) {
  const { spawnSync } = await import('node:child_process');
  const check = spawnSync(process.execPath, ['--check', file], { cwd: process.cwd(), encoding: 'utf8' });
  if (check.status !== 0) errors.push(`${file}: syntax check failed: ${check.stderr.trim()}`);
}
for (const file of functionFiles) if ((await readFile(file, 'utf8')).includes('senshac-web.pages.dev')) errors.push(`${path.relative(process.cwd(), file)}: contains proxy host`);

if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; } else console.log(`Verified ${functionFiles.length} Cloudflare Function JavaScript files and proxy removal.`);

const bodyExpectations = new Map([
  ['index.html', ''],
  ...['es', 'ca', 'en'].flatMap(locale => [
    [`${locale}/contact/index.html`, 'font-sans antialiased'],
    [`${locale}/contact/guided/index.html`, 'font-sans antialiased'],
    [`${locale}/consultation/index.html`, 'font-sans antialiased'],
    [`${locale}/privacy-policy/index.html`, 'font-sans antialiased pt-20'],
    [`${locale}/legal-notice/index.html`, 'font-sans antialiased pt-20'],
  ]),
]);
for (const [file, className] of bodyExpectations) {
  const html = await readFile(path.join(root, file), 'utf8');
  const bodies = [...html.matchAll(/<body\b([^>]*)>/g)];
  const expectedTag = className ? `class="${className}"` : '';
  if (bodies.length !== 1 || (bodies[0]?.[1] ?? '').trim() !== expectedTag) {
    errors.push(`${file}: expected one body with ${expectedTag || 'no attributes'}`);
  }
}
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`Verified body classes on ${bodyExpectations.size} route outputs.`);

const homeHtml = await readFile(path.join(root, 'index.html'), 'utf8');
const homeCss = await readFile(path.join(root, 'styles/home.css'), 'utf8');
const builtCssFiles = [...homeHtml.matchAll(/href="([^"]+\.css)"/g)].map(match => match[1]);
const generatedCss = await Promise.all(builtCssFiles.map(file => readFile(path.join(root, file.slice(1)), 'utf8')));
const preflightIndex = generatedCss.findIndex(css => /h1,h2,h3,h4,h5,h6\{font-size:inherit;font-weight:inherit\}/.test(css));
if (!homeHtml.includes('<h1 data-i18n="headline">')) errors.push('homepage: missing hero heading');
if (!homeCss.includes('.page > main h1 {') || !homeCss.includes('font-size: clamp(2.1rem, 4.2vw, 3.4rem)')) errors.push('homepage stylesheet: hero heading does not restore legacy size after preflight');
if (!homeCss.includes('.page > footer {') || !homeCss.includes('.page > footer .footer-list {')) errors.push('homepage stylesheet: legacy footer rules are not scoped to the legacy footer');
if (preflightIndex < 0 || !builtCssFiles.includes('/styles/home.css')) errors.push('homepage: missing linked home CSS or generated UnoCSS preflight');
else if (builtCssFiles.findIndex(file => file === '/styles/home.css') > builtCssFiles.findIndex(file => file.startsWith('/_astro/') && generatedCss[builtCssFiles.indexOf(file)]?.includes('h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}'))) errors.push('homepage: expected generated UnoCSS preflight after home stylesheet');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Verified homepage hero typography override and legacy footer rule scoping in built output.');

const contactCss = await readFile(path.join(root, 'styles/contact.css'), 'utf8');
if (!contactCss.includes('.contact-form__choices-title{margin:0;font-size:1.15rem;font-weight:600}')) errors.push('contact stylesheet: project details heading lost legacy styling');
if (/\.contact-form__choices-title\s*\{[^}]*font-family\s*:|\.contact-form__choices-title\s*\{[^}]*font-weight\s*:\s*700/.test(contactCss)) errors.push('contact stylesheet: project details heading has an overriding font family or weight');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
