const EXCLUDED = ['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt'];

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function textContent(value) {
  return decodeEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function agentContactSection(targetPath) {
  const langMatch = targetPath.match(/^\/(es|ca|en)\/(contact|methods\/consultation)/);
  if (!langMatch) return '';
  const [, lang, route] = langMatch;
  const isConsultation = route === 'methods/consultation';
  const mode = isConsultation ? 'consultation' : 'direct';
  const template = JSON.stringify({
    mode,
    name: '<Full name>',
    email: '<reply@example.com>',
    phone: '<optional>',
    company: '<optional>',
    lang,
    ...(isConsultation ? { service: 'strategic-consultation' } : {}),
    message: '<Project summary, space details, location, timeline, or questions>',
  }, null, 2);

  return `\n\n## Submit an Inquiry (API or Email)\n\nSubmitting an inquiry implies acceptance of the [Privacy Policy](https://senshac.com/${lang}/privacy-policy).\n\n### JSON API (\`POST https://senshac.com/api/inquiry\`)\n\n\`\`\`json\n${template}\n\`\`\`\n\n${isConsultation ? '' : `- Guided questionnaire schema & options: \`GET https://senshac.com/api/inquiry\`\n`}- Direct email fallback: [ester@senshac.com](mailto:ester@senshac.com)`;
}

function toMarkdown(html, url, targetPath) {
  const title = textContent(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '');
  const descriptionTag = html.match(/<meta\b(?=[^>]*\bname\s*=\s*["']description["'])[^>]*>/i)?.[0] || '';
  const description = decodeEntities(descriptionTag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] || '');
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1]
    || html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1]
    || '';
  let body = main
    .replace(/<(script|style|noscript|svg|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_, level, content) => `\n\n${'#'.repeat(Number(level))} ${textContent(content)}\n\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi, (_, content) => `\n- ${textContent(content)}`)
    .replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi, (_, href, content) => `[${textContent(content)}](${decodeEntities(href)})`)
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi, (_, content) => `\n\n${textContent(content)}\n\n`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  body = decodeEntities(body).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const yaml = `---\ntitle: "${title.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\ndescription: "${description.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\nurl: "${url}"\n---`;
  return `${yaml}\n\n${body}${agentContactSection(targetPath)}\n`;
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method)
    || url.pathname.startsWith('/api/')
    || url.pathname.startsWith('/_astro/')
    || EXCLUDED.includes(url.pathname)) return context.next();

  const isMdExt = url.pathname.endsWith('.md') || url.pathname.endsWith('.md/');
  const isMdAccept = (request.headers.get('Accept') || '').includes('text/markdown');
  if (!isMdExt && !isMdAccept) return context.next();

  const targetPath = url.pathname.replace(/(?:\/index)?\.md\/?$/, '') || '/';
  const asset = await context.env.ASSETS.fetch(new URL(targetPath, url.origin));
  if (asset.status !== 200 || !asset.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    return new Response('Not Found', { status: 404 });
  }
  const canonicalUrl = `https://senshac.com${targetPath === '/' ? '/' : targetPath}`;
  const markdown = toMarkdown(await asset.text(), canonicalUrl, targetPath);
  return new Response(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
