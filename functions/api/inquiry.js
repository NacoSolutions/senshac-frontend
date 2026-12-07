const upstream = 'https://senshac-web.pages.dev/api/inquiry';
export async function onRequest({ request }) {
  if (!['GET', 'POST', 'OPTIONS'].includes(request.method)) return new Response('Method not allowed', { status: 405 });
  const headers = new Headers();
  for (const key of ['content-type', 'accept', 'user-agent']) { const value = request.headers.get(key); if (value) headers.set(key, value); }
  if (request.method === 'POST') headers.set('origin', 'https://senshac-web.pages.dev');
  const response = await fetch(upstream, { method: request.method, headers, body: ['GET', 'OPTIONS'].includes(request.method) ? undefined : request.body, redirect: 'manual' });
  if (request.method === 'GET') { const body = (await response.text()).replaceAll('https://cutover.senshac.com', new URL(request.url).origin).replaceAll('https://senshac-web.pages.dev', new URL(request.url).origin); return new Response(body, { status: response.status, headers: response.headers }); }
  return new Response(response.body, { status: response.status, headers: response.headers });
}
