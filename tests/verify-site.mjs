import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const htmlFiles = [];
async function walk(dir) { for (const entry of await readdir(dir, { withFileTypes: true })) { if (entry.name === '.git' || entry.name === '_astro') continue; const file = path.join(dir, entry.name); if (entry.isDirectory()) await walk(file); else if (entry.name.endsWith('.html')) htmlFiles.push(file); } }
await walk(root);
const expected = ['index.html', ...['es','ca','en'].flatMap(l => [`${l}/contact/index.html`,`${l}/contact/guided/index.html`,`${l}/methods/consultation/index.html`,`${l}/privacy-policy/index.html`,`${l}/legal-notice/index.html`])];
for (const file of expected) await access(file);
const errors=[];
for (const file of htmlFiles) { const html=await readFile(file,'utf8'); for(const token of ['cutover.senshac.com','ClientRouter','/es/works','/ca/works','/en/works','/es/studio','/ca/studio','/en/studio','href="/es/methods"']) if(html.includes(token)) errors.push(`${file}: ${token}`); for(const m of html.matchAll(/(?:href|src)="(\/_astro\/[^\"]+|\/favicon[^\"]*)"/g)) { const target=path.join(root,m[1]); try { await access(target); } catch { errors.push(`${file}: missing ${m[1]}`); } } }
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}else console.log(`Verified ${expected.length} required HTML outputs; scanned ${htmlFiles.length} HTML files.`);
