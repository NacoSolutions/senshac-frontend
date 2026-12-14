import pageMetadata from '../data/page-metadata.json';
import projects from '../data/projects.json';
import { locales } from './locales.js';

const OG_LOCALES = { es: 'es_ES', ca: 'ca_ES', en: 'en_US' };

export const mediaVersion = projects.mediaVersion;
export const projectList = projects.projects;
export const indexCopy = projects.index;

export function projectPaths() {
  return locales.flatMap((lang) => projectList.map((project) => ({ params: { lang, slug: project.slug } })));
}

// Reuses the shared home page head (icons, fonts, social image) and swaps the localized text.
export function pageFor({ lang, route, title, description }) {
  const base = pageMetadata.find((entry) => entry.route === '/');
  const fullTitle = `${title} - Sens*Hac`;
  const textFor = (entry) => {
    const { name, property } = entry.attributes ?? {};
    if (entry.tag === 'title') return { ...entry, content: fullTitle };
    if (entry.tag !== 'meta') return entry;
    if (name === 'description' || property === 'og:description' || name === 'twitter:description') {
      return { ...entry, attributes: { ...entry.attributes, content: description } };
    }
    if (property === 'og:title' || name === 'twitter:title') {
      return { ...entry, attributes: { ...entry.attributes, content: fullTitle } };
    }
    if (property === 'og:locale') return { ...entry, attributes: { ...entry.attributes, content: OG_LOCALES[lang] } };
    if (property === 'og:locale:alternate') return null;
    return entry;
  };
  const alternates = locales
    .filter((locale) => locale !== lang)
    .map((locale) => ({ tag: 'meta', attributes: { property: 'og:locale:alternate', content: OG_LOCALES[locale] } }));
  return { ...base, route, lang, metadata: [...base.metadata.map(textFor).filter(Boolean), ...alternates] };
}
