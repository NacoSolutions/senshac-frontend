export const locales = ['es', 'en', 'ca'];
const defaultLocale = 'es';

export function localeFromPath(pathname, fallback = defaultLocale) {
  const firstSegment = pathname.split('/').filter(Boolean)[0];
  return locales.includes(firstSegment) ? firstSegment : fallback;
}

export function localizedPath(locale, pathname = '/') {
  const normalizedLocale = locales.includes(locale) ? locale : defaultLocale;
  const segments = pathname.split('/').filter(Boolean);
  const routeSegments = locales.includes(segments[0]) ? segments.slice(1) : segments;
  return `/${normalizedLocale}/${routeSegments.length ? `${routeSegments.join('/')}/` : ''}`;
}

export function localizedUrl(locale, pathname = '/') {
  return `https://senshac.com${localizedPath(locale, pathname)}`;
}
