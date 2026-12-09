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
if (!/<h1\s+data-i18n="headline"/.test(homeHtml)) errors.push('homepage: missing hero heading');
const componentStyle = homeHtml.match(/<style>([^]*?)<\/style>/)?.[1] ?? '';
if (/\.page>header\{position:relative\}/.test(componentStyle)) errors.push('homepage component CSS: shared header must retain fixed positioning');
if (!/\.page>main h1\{[^}]*font-family:Jozsika,Georgia,serif[^}]*font-weight:300[^}]*font-size:clamp\(2\.1rem,4\.2vw,3\.4rem\)[^}]*line-height:1\.08[^}]*letter-spacing:-\.01em/.test(componentStyle)) errors.push('homepage component CSS: legacy hero typography rule is missing or incomplete');
if (homeCss.includes('.brand-mark') || homeCss.includes('.lang-')) errors.push('homepage stylesheet: shared brand and language styles must be owned by the Astro header');
if (homeCss.includes('footer')) errors.push('homepage stylesheet: shared footer styles must be owned by the Astro footer');
for (const selector of ['.brand-mark {', '.brand-mark__star {', '.footer-icon {', '.footer-arrow {']) {
  if (new RegExp(`(^|\\n)\\s*${selector.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}`).test(homeCss)) errors.push(`homepage stylesheet: unscoped shared chrome selector ${selector}`);
}
if (!/<footer\b[^>]*x-data=/.test(homeHtml)) errors.push('homepage: shared footer component is missing');
if (preflightIndex < 0 || !builtCssFiles.includes('/styles/home.css')) errors.push('homepage: missing linked home CSS or generated UnoCSS preflight');
else if (homeHtml.indexOf('<style>') < homeHtml.indexOf('href="' + builtCssFiles[preflightIndex] + '"')) errors.push('homepage: component typography must be emitted after generated UnoCSS preflight');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Verified homepage hero typography override and legacy footer rule scoping in built output.');

const chromeRoutes = ['index.html', ...['es', 'ca', 'en'].flatMap(locale => [
  `${locale}/contact/index.html`, `${locale}/consultation/index.html`,
  `${locale}/privacy-policy/index.html`, `${locale}/legal-notice/index.html`,
])];
const chromeCopy = {
  es: ['Consultoría', 'Contacto', 'Síguenos', 'Política de Privacidad', 'Aviso Legal'],
  ca: ['Consultoria', 'Contacte', 'Segueix-nos', 'Política de Privacitat', 'Avís Legal'],
  en: ['Consultation', 'Contact', 'Follow us', 'Privacy Policy', 'Legal Notice'],
};
for (const route of chromeRoutes) {
  const html = await readFile(path.join(root, route), 'utf8');
  const locale = route === 'index.html' ? 'es' : route.split('/')[0];
  const page = route === 'index.html' ? 'home' : route.split('/')[1];
  if ((html.match(/<header\b/g) ?? []).length !== 1) errors.push(`${route}: expected exactly one shared header`);
  if ((html.match(/<footer\b/g) ?? []).length !== 1) errors.push(`${route}: expected exactly one shared footer`);
  if (!html.includes('lang-menu') || !html.includes(`href="/${locale}/contact"`)) errors.push(`${route}: missing locale menu or contact link`);
  const homeUrl = `/${locale}/`;
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? '';
  const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0] ?? '';
  const homeAnchors = section => [...section.matchAll(/<a\b([^>]*)>/g)].filter(([, attributes]) => /aria-label="Senshac home"/.test(attributes));
  const headerHomeAnchors = homeAnchors(header);
  const footerHomeAnchors = homeAnchors(footer);
  if (headerHomeAnchors.length !== 1 || !headerHomeAnchors[0][1].includes(`href="${homeUrl}"`)) errors.push(`${route}: header wordmark must link to ${homeUrl}`);
  if (footerHomeAnchors.length !== 1 || !footerHomeAnchors[0][1].includes(`href="${homeUrl}"`)) errors.push(`${route}: footer star must link to ${homeUrl}`);
  if (!/<span class="brand-mark brand-mark--wordmark brand-mark--header"[^>]*>/.test(header)) errors.push(`${route}: header wordmark markup is missing`);
  const languageTargets = page === 'home' ? ['es', 'ca', 'en'].map(language => `/${language}/`) : ['es', 'ca', 'en'].map(language => `/${language}/${page}`);
  for (const target of languageTargets) if (!html.includes(`href="${target}"`)) errors.push(`${route}: language menu is missing ${target}`);
  if (page === 'contact' || page === 'consultation') {
    const active = page === 'contact' ? `href="/${locale}/contact" aria-current="page"` : `href="/${locale}/consultation" aria-current="page"`;
    if (!html.includes(active)) errors.push(`${route}: active navigation state is missing`);
  }
  for (const label of chromeCopy[locale]) if (!html.includes(label)) errors.push(`${route}: missing localized chrome copy ${label}`);
  const file = route === 'index.html' ? 'src/pages/index.astro' : `src/pages/${locale}/${route.split('/')[1]}/index.astro`;
  const source = await readFile(path.join(process.cwd(), file), 'utf8');
  if (!source.includes('import Header from') || !source.includes('import Footer from')) errors.push(`${file}: route does not use shared chrome components`);
  if (/<header\b|<footer\b/.test(source)) errors.push(`${file}: duplicate inline chrome remains`);
}
const sharedChromeCss = (await Promise.all(builtCssFiles.map(file => readFile(path.join(root, file.slice(1)), 'utf8')))).join('\n');
if (!/\.brand-mark--wordmark(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-family:Sinteca,system-ui,sans-serif[^}]*font-size:2rem[^}]*font-weight:700/.test(sharedChromeCss)) errors.push('shared header: missing 2rem bold Sinteca wordmark styling');
if (!/\.brand-mark--wordmark(?:\[data-astro-cid-[^\]]+\])? \.brand-mark__star(?:\[data-astro-cid-[^\]]+\])?\{[^}]*font-size:\.7em[^}]*vertical-align:super/.test(sharedChromeCss)) errors.push('shared header: missing superscript wordmark star styling');
if (!/\.footer-link(?:\[data-astro-cid-[^\]]+\])?\{[^}]*display:inline-flex/.test(sharedChromeCss)) errors.push('homepage: missing compiled inline-flex footer link styling');
if (!/\.lang-menu(?:\[data-astro-cid-[^\]]+\])?\{[^}]*backdrop-filter:blur\(10px\)/.test(sharedChromeCss)) errors.push('shared header: missing compiled language menu styling');
if (!/header\[data-astro-cid-[^\]]+\]\[data-header-style=transparent\]\.bg-transparent:after\{content:none;display:none;border:0\}/.test(sharedChromeCss)) errors.push('shared header: legacy page-boundary rule is not suppressed');
if (!/footer\[data-astro-cid-[^\]]+\]:before\{content:none;display:none;border:0\}/.test(sharedChromeCss)) errors.push('shared footer: legacy page-boundary rule is not suppressed');
if (!sharedChromeCss.includes('.footer-grid') || !sharedChromeCss.includes('.footer-star-column')) errors.push('shared footer: compact layout rules are missing');
const home = await readFile(path.join(root, 'index.html'), 'utf8');
if (home.includes('href="/?lang=es"')) errors.push('homepage: query-string home link remains');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`Verified shared header/footer output, localization, and route source imports on ${chromeRoutes.length} routes.`);

const contactCss = await readFile(path.join(root, 'styles/contact.css'), 'utf8');
if (!contactCss.includes('.contact-form__choices-title{margin:0;font-size:1.15rem;font-weight:600}')) errors.push('contact stylesheet: project details heading lost legacy styling');
if (/\.contact-form__choices-title\s*\{[^}]*font-family\s*:|\.contact-form__choices-title\s*\{[^}]*font-weight\s*:\s*700/.test(contactCss)) errors.push('contact stylesheet: project details heading has an overriding font family or weight');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
