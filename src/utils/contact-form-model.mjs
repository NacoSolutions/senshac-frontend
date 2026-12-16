export const SERVICE_VALUES = ['spatial-branding', 'layout-flows', 'visual-impact', 'customer-experience', 'materials-finishes', 'furniture', 'lighting', 'site-coordination', 'other'];
export const STAGE_VALUES = ['first-space', 'validating-location', 'existing-renovation', 'restyling', 'growth', 'specific-change', 'quick-advice', 'other'];

export function toggleStage(current, next) {
  if (!STAGE_VALUES.includes(next)) return current;
  return current === next ? '' : next;
}

export function contactPayload(formData) {
  const services = formData.getAll('services').filter((value) => SERVICE_VALUES.includes(value));
  const stage = String(formData.get('stage') || '');
  return {
    name: String(formData.get('name') || '').trim(),
    email: String(formData.get('email') || '').trim(),
    website: String(formData.get('website') || '').trim(),
    phone: String(formData.get('phone') || '').trim(),
    message: String(formData.get('message') || '').trim(),
    services,
    stage: STAGE_VALUES.includes(stage) ? stage : '',
    privacyAccepted: formData.get('privacy') === 'accepted',
    newsletterOptIn: formData.get('newsletter_opt_in') === 'true',
  };
}

export function validateContactPayload(payload) {
  return Boolean(payload.name && payload.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) && payload.privacyAccepted);
}
