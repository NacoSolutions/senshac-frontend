import { mkdir, readFile, writeFile } from 'node:fs/promises';

const origin = 'https://cutover.senshac.com';
const langs = ['es', 'ca', 'en'];
const routes = ['contact', 'consultation', 'privacy-policy', 'legal-notice'];
const labels = { es: ['Consultoría', 'Contacto'], ca: ['Consultoria', 'Contacte'], en: ['Consultation', 'Contact'] };
const back = { es: '← Volver al inicio', ca: "← Tornar a l'inici", en: '← Back to home' };
const assets = new Set();
const translations = {};
for (const lang of langs) {
  try { translations[lang] = JSON.parse(await readFile(`/workspace/NacoSolutions/senshac-content/main/translations/${lang}.json`, 'utf8')).contactForm; } catch { translations[lang] = {}; }
}
function contactScript(lang, guided) {
  const t = translations[lang] || {};
  const message = (key, fallback) => JSON.stringify(t[key] || fallback);
  return `<script>(()=>{const run=()=>{const p=new URLSearchParams(location.search);document.querySelectorAll('.lang-menu a').forEach(a=>{const l=a.textContent.trim().toLowerCase();if(['es','ca','en'].includes(l))a.href='/'+l+'/contact'+location.search});const container=document.querySelector('#contact-form-container');if(p.get('contact_success')==='1'&&container){container.innerHTML='<div class="border border-green-300 p-6 text-green-900" id="contact-form"><p class="text-lg font-medium">'+${message('success','Thank you. Your message has been sent.')}+'</p></div>';return}if(${guided}&&(p.has('situation')||p.has('service')||p.has('path')||p.has('package'))){const situation=document.querySelector('#business-situation'),service=document.querySelector('#desired-service');if(situation&&service){situation.value=p.get('situation')||'';service.value=p.get('service')||'';const situations=[...situation.options].map(o=>o.value),services=[...service.options].map(o=>o.value);const allowed=situation.value?JSON.parse(situation.selectedOptions[0]?.dataset.serviceIds||'[]'):null;const invalid=p.has('path')||p.has('package')||p.getAll('situation').length>1||p.getAll('service').length>1||(Boolean(situation.value)&&!situations.includes(situation.value))||(Boolean(service.value)&&!services.includes(service.value))||Boolean(situation.value&&service.value&&allowed&&!allowed.includes(service.value));if(invalid){const alert=document.createElement('p');alert.id='inquiry-alert';alert.className='mb-6 border border-red-300 p-4 text-red-900';alert.setAttribute('role','alert');alert.textContent=${message('invalidSelection','Please select a valid situation and service.')} ;document.querySelector('#inquiry-selection')?.before(alert)}else service.dispatchEvent(new Event('change',{bubbles:true}))}}const key=p.get('contact_error');if(key&&container){const m={missingFields:${message('missingFields','Please complete all required fields.')},invalidEmail:${message('invalidEmail','Please enter a valid email address.')},invalidFile:${message('invalidFile','The selected file is invalid.')},invalidSelection:${message('invalidSelection','Please select a valid option.')},turnstileFailed:${message('turnstileFailed','Please complete the security check.')},error:${message('error','Something went wrong. Please try again.')}};const alert=document.createElement('p');alert.className='mb-6 border border-red-300 p-4 text-red-900';alert.setAttribute('role','alert');alert.textContent=m[key]||m.error;container.prepend(alert)}};document.addEventListener('DOMContentLoaded',run)})();</script>`;
}
for (const lang of langs) for (const route of routes) {
  const contact = route === 'contact';
  const modes = contact ? [{ guided: false, query: '', folder: `${lang}/contact` }, { guided: true, query: '?mode=guided', folder: `${lang}/contact/guided` }] : [{ guided: false, query: '/', folder: `${lang}/${route}` }];
  for (const mode of modes) {
    const url = `${origin}/${lang}/${route === 'consultation' ? 'methods/consultation' : route}${mode.query}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    let html = (await response.text()).replaceAll(origin, 'https://senshac.com').replaceAll(/\/(?:es|ca|en)\/methods\/consultation/g, (value) => value.replace('/methods/consultation', '/consultation'))
      .replace(/<meta[^>]+astro-view-transitions-(?:enabled|fallback)[^>]*>/gi, '')
      .replace(/<script[^>]+ClientRouter[^>]*><\/script>/gi, '')
      .replace(/<link([^>]*?)href="(\/_astro\/global-[^"]+\.css)"([^>]*?)as="style"[^>]*>/gi, '<link rel="stylesheet" href="$2">');
    const consultationHref = `/${lang}/consultation`, contactHref = `/${lang}/contact`;
    html = html.replace(/href="\/(?:es|ca|en)\/"/g, `href="/?lang=${lang}"`)
      .replace(/href="\/(?:es|ca|en)\/methods"/g, `href="/?lang=${lang}"`)
      .replace(/← (?:Volver a servicios|Tornar a serveis|Back to services)/g, back[lang]);
    const appearance = route.includes('policy') || route.includes('legal') ? 'transparent-dark' : 'transparent-light';
    const color = appearance === 'transparent-dark' ? 'text-gray-800 hover:text-black' : 'text-white hover:opacity-75';
    html = html.replace(/<ul\s+class="order-3[^"]*"[^>]*>[\s\S]*?<\/ul>/, `<ul class="order-3 flex w-full list-none items-center justify-end gap-6 overflow-x-auto p-0 text-[11px] sm:gap-8 sm:text-xs lg:order-2 lg:col-[6/11] lg:row-start-1 lg:w-full lg:justify-end lg:gap-8 lg:overflow-visible"><li><a href="${consultationHref}" class="whitespace-nowrap text-[11px] uppercase tracking-[0.06em] transition-colors sm:text-xs lg:text-[var(--type-nav)] lg:tracking-[0.1em]${route === 'consultation' ? ' font-medium' : ''}" x-bind:class="appearance === '${appearance}' ? '${color}' : 'text-gray-800 hover:text-black'"${route === 'consultation' ? ' aria-current="page"' : ''}><span>${labels[lang][0]}</span></a></li><li><a href="${contactHref}" class="whitespace-nowrap text-[11px] uppercase tracking-[0.06em] transition-colors sm:text-xs lg:text-[var(--type-nav)] lg:tracking-[0.1em]${route === 'contact' ? ' font-medium' : ''}" x-bind:class="appearance === '${appearance}' ? '${color}' : 'text-gray-800 hover:text-black'"${route === 'contact' ? ' aria-current="page"' : ''}><span>${labels[lang][1]}</span></a></li></ul>`);
    if (contact) html = html.replace('</body>', `${contactScript(lang, mode.guided)}</body>`);
    for (const match of html.matchAll(/(?:href|src)="(\/_astro\/[^\"]+\.(?:css|js))"/g)) assets.add(match[1].slice(7));
    await mkdir(mode.folder, { recursive: true });
    await writeFile(`${mode.folder}/index.html`, html);
  }
}
for (const file of assets) { await mkdir('_astro', { recursive: true }); const res = await fetch(`${origin}/_astro/${file}`); if (!res.ok) throw new Error(`asset ${file}: ${res.status}`); await writeFile(`_astro/${file}`, Buffer.from(await res.arrayBuffer())); }
console.log(`Synced ${langs.length * 5} pages and ${assets.size} assets`);
