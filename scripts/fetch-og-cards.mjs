// Fetches content-addressed localized social cards during the build when API credentials are set.
// With neither variable configured, the reviewed local card remains the deterministic fallback.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const locales = ['en', 'es', 'ca'];
const copyPath = new URL('../src/data/home-copy.json', import.meta.url);
const outputPath = new URL('../.astro/generated-og-cards.json', import.meta.url);
const apiUrl = process.env.OG_CARD_API_URL;
const apiToken = process.env.OG_CARD_API_TOKEN;
const hasApiUrl = typeof apiUrl === 'string' && apiUrl.length > 0;
const hasApiToken = typeof apiToken === 'string' && apiToken.length > 0;

if (hasApiUrl !== hasApiToken) {
  throw new Error('OG card generation requires both OG_CARD_API_URL and OG_CARD_API_TOKEN; configure both or neither.');
}

let cards = Object.fromEntries(locales.map((locale) => [locale, {
  key: 'senshac-social',
  url: '/images/senshac-social.png',
  contentHash: 'reviewed-fallback',
}]));

if (hasApiUrl) {
  const homeCopy = JSON.parse(await readFile(copyPath, 'utf8'));
  const request = { cards: Object.fromEntries(locales.map((locale) => [locale, {
    tagline: homeCopy[locale].eyebrow,
    headline: homeCopy[locale].headline,
  }])) };
  let response;
  try {
    response = await fetch(`${apiUrl.replace(/\/+$/, '')}/api/og-cards/generate`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error('OG card API request failed; check OG_CARD_API_URL and network access.');
  }
  if (!response.ok) {
    throw new Error(`OG card API returned HTTP ${response.status}; check the build configuration and API availability.`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('OG card API returned invalid JSON.');
  }
  if (!payload?.cards || locales.some((locale) => {
    const card = payload.cards[locale];
    return !card || ['key', 'url', 'contentHash'].some((field) => typeof card[field] !== 'string' || !card[field]);
  })) {
    throw new Error('OG card API response must contain key, url, and contentHash strings for en, es, and ca.');
  }
  cards = Object.fromEntries(locales.map((locale) => [locale, payload.cards[locale]]));
}

await mkdir(new URL('../.astro/', import.meta.url), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(cards, null, 2)}\n`);
console.log(hasApiUrl ? 'Generated localized OG card references from the build API.' : 'Using the committed reviewed OG card for offline build.');
