const LANGS = new Set(['es', 'ca', 'en']);
const DEV_ORIGIN = 'https://dev.api.senshac.com';

export function sharedContactConfig(lang, env = {}) {
  if (!LANGS.has(lang)) throw new Error(`sharedContactConfig: unsupported lang "${lang}"`);
  const mode = env.PUBLIC_CONTACT_FORM_MODE?.trim() === 'dev-live' ? 'dev-live' : 'preview';
  if (mode !== 'dev-live') return { mode, enabled: false };

  const origin = env.PUBLIC_INQUIRY_BACKEND_ORIGIN?.trim();
  if (!origin) return { mode, enabled: false, unavailableReason: 'missing-origin' };
  let parsed;
  try { parsed = new URL(origin); } catch { throw new Error('PUBLIC_INQUIRY_BACKEND_ORIGIN must be the stable dev API origin'); }
  if (parsed.origin !== DEV_ORIGIN || parsed.pathname !== '/' || parsed.search || parsed.hash || origin.replace(/\/$/, '') !== DEV_ORIGIN) {
    throw new Error('PUBLIC_INQUIRY_BACKEND_ORIGIN must be the stable dev API origin https://dev.api.senshac.com');
  }
  const sitekey = env.PUBLIC_TURNSTILE_SITEKEY?.trim();
  if (!sitekey) return { mode, enabled: false, unavailableReason: 'missing-sitekey' };
  return { mode, enabled: true, action: `${DEV_ORIGIN}/${lang}/contact`, sitekey };
}
