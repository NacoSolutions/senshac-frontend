import { describe, expect, it } from 'bun:test';
import { contactPayload, toggleStage, validateContactPayload } from '../src/utils/contact-form-model.mjs';

const baseForm = () => {
  const form = new FormData();
  form.set('name', ' Alex Example ');
  form.set('email', 'alex@example.com');
  form.set('privacy', 'accepted');
  return form;
};

describe('shared contact form payload', () => {
  it('clears a selected stage when it is selected again and replaces it when a different stage is selected', () => {
    expect(toggleStage('', 'first-space')).toBe('first-space');
    expect(toggleStage('first-space', 'first-space')).toBe('');
    expect(toggleStage('first-space', 'growth')).toBe('growth');
    expect(toggleStage('growth', 'not-a-stage')).toBe('growth');
  });

  it('preserves zero or multiple service selections and an empty stage', () => {
    const empty = contactPayload(baseForm());
    expect(empty.services).toEqual([]);
    expect(empty.stage).toBe('');

    const form = baseForm();
    form.append('services', 'spatial-branding');
    form.append('services', 'lighting');
    form.set('stage', 'growth');
    const payload = contactPayload(form);
    expect(payload.services).toEqual(['spatial-branding', 'lighting']);
    expect(payload.stage).toBe('growth');
  });

  it('validates required name, email and privacy only', () => {
    const payload = contactPayload(baseForm());
    expect(validateContactPayload(payload)).toBe(true);
    expect(validateContactPayload({ ...payload, website: '', phone: '', message: '', services: [], stage: '' })).toBe(true);
    expect(validateContactPayload({ ...payload, email: 'bad' })).toBe(false);
    expect(validateContactPayload({ ...payload, name: '' })).toBe(false);
    expect(validateContactPayload({ ...payload, privacyAccepted: false })).toBe(false);
  });

  it('keeps newsletter opt-in explicitly false unless separately checked', () => {
    const form = baseForm();
    form.set('newsletter_opt_in', 'false');
    expect(contactPayload(form).newsletterOptIn).toBe(false);
    form.set('newsletter_opt_in', 'true');
    expect(contactPayload(form).newsletterOptIn).toBe(true);
  });

  it('preserves optional website and message in the generated payload', () => {
    const form = baseForm();
    form.set('website', 'https://example.com');
    form.set('message', 'New project details');
    const payload = contactPayload(form);
    expect(payload.website).toBe('https://example.com');
    expect(payload.message).toBe('New project details');
  });
});
