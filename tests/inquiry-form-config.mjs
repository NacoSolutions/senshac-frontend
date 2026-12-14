import assert from 'node:assert/strict';
import { inquiryFormConfig } from '../src/utils/inquiry-endpoint.mjs';

// Usage: node tests/inquiry-form-config.mjs
// Pure check of the build-time override resolution. No network, no browser.
const PROD_ORIGIN = 'https://senshac-backend.estercobles.workers.dev';
const PROD_SITEKEY = '0x4AAAAAACIMTVvMg1ICqqBc';
const PREVIEW_ORIGIN = 'https://senshac-backend-preview.estercobles.workers.dev';
const PREVIEW_SITEKEY = '0x4AAAAAAGuuqMyi4XvZl3a_';
const PREVIEW_HOST = 'dev.senshac-frontend.pages.dev';

for (const lang of ['es', 'ca', 'en']) {
  const prod = inquiryFormConfig(lang, {});
  assert.deepEqual(prod, {
    action: `${PROD_ORIGIN}/${lang}/api/contact`,
    sitekey: PROD_SITEKEY,
    fallbackAction: `${PROD_ORIGIN}/${lang}/api/contact`,
    fallbackSitekey: PROD_SITEKEY,
    overrideHost: undefined,
  }, `production defaults (${lang})`);

  const blank = inquiryFormConfig(lang, { PUBLIC_INQUIRY_BACKEND_ORIGIN: '  ', PUBLIC_TURNSTILE_SITEKEY: '' });
  assert.deepEqual(blank, prod, `blank vars fall back to production (${lang})`);

  const preview = inquiryFormConfig(lang, {
    PUBLIC_INQUIRY_BACKEND_ORIGIN: `${PREVIEW_ORIGIN}/`,
    PUBLIC_TURNSTILE_SITEKEY: PREVIEW_SITEKEY,
    PUBLIC_INQUIRY_OVERRIDE_HOST: PREVIEW_HOST,
  });
  assert.deepEqual(preview, {
    action: `${PREVIEW_ORIGIN}/${lang}/api/contact`,
    sitekey: PREVIEW_SITEKEY,
    fallbackAction: `${PROD_ORIGIN}/${lang}/api/contact`,
    fallbackSitekey: PROD_SITEKEY,
    overrideHost: PREVIEW_HOST,
  }, `preview overrides with production fallback (${lang})`);
}

assert.throws(() => inquiryFormConfig('fr', {}), /unsupported lang "fr"/);
assert.throws(() => inquiryFormConfig('es', { PUBLIC_INQUIRY_BACKEND_ORIGIN: 'http://insecure.example' }), /must be https/);

console.log('inquiry-form-config: ok');
