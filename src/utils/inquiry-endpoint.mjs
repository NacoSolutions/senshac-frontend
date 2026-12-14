// Native form target and Turnstile sitekey for the contact and consultation forms.
// The backend serves POST /{lang}/api/contact for every locale (see backend src/index.js, handleInquiry).
// A bare-root POST returns 404, so the locale path is required.
//
// Build-time overrides (all optional; unset or blank means production default):
//   PUBLIC_INQUIRY_BACKEND_ORIGIN  backend origin for the form action (preview Worker)
//   PUBLIC_TURNSTILE_SITEKEY       Turnstile public sitekey for the widget (preview key)
//   PUBLIC_INQUIRY_OVERRIDE_HOST   hostname where the overrides apply (e.g. dev.senshac-frontend.pages.dev).
//                                  Other hosts get production values at runtime (see turnstile-form.js).
export const INQUIRY_BACKEND_ORIGIN = 'https://senshac-backend.estercobles.workers.dev';
export const TURNSTILE_SITEKEY = '0x4AAAAAACIMTVvMg1ICqqBc';
const LANGS = new Set(['es', 'ca', 'en']);

const pick = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

const actionFor = (origin, lang) => {
  if (!LANGS.has(lang)) throw new Error(`inquiryFormConfig: unsupported lang "${lang}"`);
  return `${origin.replace(/\/$/, '')}/${lang}/api/contact`;
};

export const inquiryFormConfig = (lang, env = {}) => {
  const origin = pick(env.PUBLIC_INQUIRY_BACKEND_ORIGIN, INQUIRY_BACKEND_ORIGIN);
  if (!origin.startsWith('https://')) throw new Error(`PUBLIC_INQUIRY_BACKEND_ORIGIN must be https: "${origin}"`);
  const sitekey = pick(env.PUBLIC_TURNSTILE_SITEKEY, TURNSTILE_SITEKEY);
  const overrideHost = pick(env.PUBLIC_INQUIRY_OVERRIDE_HOST, '');
  return {
    action: actionFor(origin, lang),
    sitekey,
    // Production values, rendered beside the overrides so the browser can fall back on other hosts.
    fallbackAction: actionFor(INQUIRY_BACKEND_ORIGIN, lang),
    fallbackSitekey: TURNSTILE_SITEKEY,
    overrideHost: overrideHost || undefined,
  };
};
