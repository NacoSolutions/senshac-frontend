const langs = new Set(['es', 'ca', 'en']);
export async function onRequest({ request, params }) { return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } }); }
export async function onRequestPost({ request, params }) {
  const lang = params.lang;
  if (!langs.has(lang)) return new Response('Not found', { status: 404 });
  const upstreamUrl = `https://senshac-web.pages.dev/${lang}/api/contact`;
  const headers = new Headers();
  for (const key of ['content-type', 'accept', 'user-agent']) { const value = request.headers.get(key); if (value) headers.set(key, value); }
  headers.set('origin', 'https://senshac-web.pages.dev');
  const referer = request.headers.get('referer');
  if (referer) { const parsed = new URL(referer); if (parsed.origin === new URL(request.url).origin) { parsed.host = 'senshac-web.pages.dev'; parsed.protocol = 'https:'; headers.set('referer', parsed.toString()); } }
  const response = await fetch(upstreamUrl, { method: 'POST', headers, body: request.body, redirect: 'manual' });
  const location = response.headers.get('location');
  if (response.status >= 301 && response.status <= 308 && location) {
    const target = new URL(location, upstreamUrl);
    if (['senshac-web.pages.dev', 'cutover.senshac.com'].includes(target.hostname)) { target.protocol = new URL(request.url).protocol; target.host = new URL(request.url).host; return Response.redirect(target.toString(), response.status); }
  }
  return new Response(response.body, { status: response.status, headers: response.headers });
}
