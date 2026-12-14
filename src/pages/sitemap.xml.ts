import pages from '../data/pages.json';
import nativePages from '../data/native-pages.json';
import { projectList } from '../lib/project-pages.mjs';
import { locales, localizedUrl } from '../lib/locales.js';

export const prerender = true;

const paths = new Set(['/']);
for (const page of [...pages, ...nativePages]) {
  if (page.route === '/') continue;
  const [, ...segments] = page.route.split('/').filter(Boolean);
  paths.add(`/${segments.join('/')}/`);
}

paths.add('/projects/');
for (const { slug } of projectList) paths.add(`/projects/${slug}/`);

const urls = [...paths].flatMap((path) => locales.map((locale) => ({
  loc: localizedUrl(locale, path),
  alternates: locales.map((alternate) => ({
    lang: alternate,
    href: localizedUrl(alternate, path),
  })),
})));

export function GET() {
  const entries = urls.map(({ loc, alternates }) => {
    const xDefault = alternates.find(({ lang }) => lang === 'es')?.href;
    return `  <url>\n    <loc>${loc}</loc>\n${alternates.map(({ lang, href }) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}" />`).join('\n')}\n    <xhtml:link rel="alternate" hreflang="x-default" href="${xDefault}" />\n  </url>`;
  }).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries}\n</urlset>`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
