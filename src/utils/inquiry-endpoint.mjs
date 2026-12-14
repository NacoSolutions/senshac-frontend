// Native form target for the contact and consultation forms.
// The backend serves POST /{lang}/api/contact for every locale (see backend src/index.js, handleInquiry).
// A bare-root POST returns 404, so the locale path is required.
export const INQUIRY_BACKEND_ORIGIN = 'https://senshac-backend.estercobles.workers.dev';
const LANGS = new Set(['es', 'ca', 'en']);

export const inquiryFormAction = (lang) => {
  if (!LANGS.has(lang)) throw new Error(`inquiryFormAction: unsupported lang "${lang}"`);
  return `${INQUIRY_BACKEND_ORIGIN}/${lang}/api/contact`;
};
