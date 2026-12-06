const langs = new Set(['es', 'ca', 'en']);
export async function onRequestGet(context) {
  const { lang } = context.params;
  if (!langs.has(lang)) return context.next();
  const url = new URL(context.request.url);
  const p = url.searchParams;
  const isGuided = p.get('mode') === 'guided' || p.has('situation') || p.has('service') || p.has('path') || p.has('package');
  return context.env.ASSETS.fetch(new URL(isGuided ? `/${lang}/contact/guided/` : `/${lang}/contact/`, url.origin));
}
