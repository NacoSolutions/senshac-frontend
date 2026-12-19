import { describe, expect, it } from 'bun:test';
import { sharedContactConfig } from '../src/utils/shared-contact-config.mjs';

const env = (overrides = {}) => ({
  PUBLIC_CONTACT_FORM_MODE: 'dev-live',
  PUBLIC_INQUIRY_BACKEND_ORIGIN: 'https://dev.api.senshac.com',
  PUBLIC_TURNSTILE_SITEKEY: '0x4AAAAA-fake-test-key',
  ...overrides,
});
describe('shared contact form build configuration', () => {
  it('allows the dev-live mode only for the stable dev API and a supplied sitekey', () => {
    expect(sharedContactConfig('en', env())).toEqual({
      mode: 'dev-live',
      enabled: true,
      action: 'https://dev.api.senshac.com/en/contact',
      sitekey: '0x4AAAAA-fake-test-key',
    });
  });

  it('keeps unspecified and preview builds no-send', () => {
    expect(sharedContactConfig('es', {})).toEqual({ mode: 'preview', enabled: false });
    expect(sharedContactConfig('ca', env({ PUBLIC_CONTACT_FORM_MODE: 'preview' }))).toEqual({ mode: 'preview', enabled: false });
  });

  it('fails closed without a public sitekey or explicit dev API origin', () => {
    expect(sharedContactConfig('es', env({ PUBLIC_TURNSTILE_SITEKEY: ' ' }))).toEqual({
      mode: 'dev-live', enabled: false, unavailableReason: 'missing-sitekey',
    });
    expect(sharedContactConfig('en', env({ PUBLIC_INQUIRY_BACKEND_ORIGIN: '' }))).toEqual({
      mode: 'dev-live', enabled: false, unavailableReason: 'missing-origin',
    });
  });

  it('rejects every origin except the stable dev API', () => {
    for (const origin of ['https://senshac-backend.estercobles.workers.dev', 'https://dev.api.senshac.com.evil.test', 'http://dev.api.senshac.com', 'https://dev.api.senshac.com/path']) {
      expect(() => sharedContactConfig('en', env({ PUBLIC_INQUIRY_BACKEND_ORIGIN: origin }))).toThrow(/dev API origin/);
    }
  });

  it('rejects unsupported locales', () => {
    expect(() => sharedContactConfig('fr', env())).toThrow(/unsupported lang/);
  });
});
