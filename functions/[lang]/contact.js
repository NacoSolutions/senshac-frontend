const langs = new Set(['es', 'ca', 'en']);
export async function onRequestGet(context) {
  const { lang } = context.params;
  if (!langs.has(lang)) return context.next();
  const url = new URL(context.request.url);
  const p = url.searchParams;
  const isGuided = p.get('mode') === 'guided' || p.has('situation') || p.has('service') || p.has('path') || p.has('package');
  const assetPath = isGuided ? `/${lang}/contact/guided` : `/${lang}/contact`;
  let res = await context.env.ASSETS.fetch(new URL(assetPath, url.origin));
  if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
    res = await context.env.ASSETS.fetch(new URL(res.headers.get('location'), url.origin));
  }
  return new Response(res.body, { status: res.status, headers: res.headers });
}
