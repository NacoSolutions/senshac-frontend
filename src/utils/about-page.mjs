const locale = { es: 'es_ES', ca: 'ca_ES', en: 'en_US' };
const titles = { es: 'Conócenos', ca: 'Coneix-nos', en: 'About' };
const descriptions = {
  es: 'Conoce el estudio Sens*hac, su misión, el proceso de trabajo y a Ester Cobles.',
  ca: 'Coneix l’estudi Sens*hac, la seva missió, el procés de treball i l’Ester Cobles.',
  en: 'Meet Sens*hac, our mission, process, and founder Ester Cobles.',
};
export function aboutPage(lang) {
  const canonical = `https://senshac.com/${lang}/about/`;
  const title = `${titles[lang]} - Sens*Hac`;
  const description = descriptions[lang];
  return {
    route: `/${lang}/about/`, lang,
    metadata: [
      { tag: 'title', content: title },
      { tag: 'meta', attributes: { name: 'description', content: description } },
      { tag: 'meta', attributes: { name: 'robots', content: 'index, follow' } },
      { tag: 'meta', attributes: { name: 'author', content: 'Sens*Hac - Ester Cobles Pérez' } },
      { tag: 'meta', attributes: { property: 'og:type', content: 'website' } },
      { tag: 'meta', attributes: { property: 'og:url', content: canonical } },
      { tag: 'meta', attributes: { property: 'og:title', content: title } },
      { tag: 'meta', attributes: { property: 'og:description', content: description } },
      { tag: 'meta', attributes: { property: 'og:image', content: '/images/senshac-social.png' } },
      { tag: 'meta', attributes: { property: 'og:site_name', content: 'Sens*Hac' } },
      { tag: 'meta', attributes: { property: 'og:locale', content: locale[lang] } },
      ...['es', 'ca', 'en'].filter((other) => other !== lang).map((other) => ({ tag: 'meta', attributes: { property: 'og:locale:alternate', content: locale[other] } })),
      { tag: 'meta', attributes: { name: 'twitter:card', content: 'summary_large_image' } },
      { tag: 'meta', attributes: { name: 'twitter:title', content: title } },
      { tag: 'meta', attributes: { name: 'twitter:description', content: description } },
      { tag: 'meta', attributes: { name: 'twitter:image', content: '/images/senshac-social.png' } },
    ],
  };
}
