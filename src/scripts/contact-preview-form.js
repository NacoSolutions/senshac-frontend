import { contactPayload, validateContactPayload, toggleStage } from '../utils/contact-form-model.mjs';

export const contactPreviewForm = () => ({
  stage: '',
  newsletterOptIn: false,
  attempted: false,
  errors: {},

  init() {
    this.$nextTick(() => {
      this.$refs.controls.disabled = false;
      this.$refs.submit.disabled = false;
    });
  },

  toggleStage(next) {
    this.stage = toggleStage(this.stage, next);
    this.clearPreview();
  },

  fieldMessage(field) {
    const messages = {
      name: this.$el.dataset.nameRequired,
      email: this.$refs.email.value.trim() ? this.$el.dataset.emailInvalid : this.$el.dataset.emailRequired,
      website: this.$el.dataset.websiteInvalid,
      privacy: this.$el.dataset.privacyRequired,
    };
    return messages[field] || '';
  },

  validateField(field) {
    const input = this.$refs[field];
    let invalid = false;
    if (field === 'name') invalid = !input.value.trim();
    if (field === 'email') invalid = !input.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
    if (field === 'website') invalid = Boolean(input.value.trim()) && (!input.validity.valid || !/^https?:\/\//i.test(input.value.trim()));
    if (field === 'privacy') invalid = !input.checked;
    this.errors[field] = invalid ? this.fieldMessage(field) : '';
  },

  handleFieldChange(target) {
    const field = target?.name;
    if (['name', 'email', 'website', 'privacy'].includes(field) && (this.attempted || this.errors[field])) this.validateField(field);
    this.clearPreview();
  },

  validateAll() {
    this.attempted = true;
    for (const field of ['name', 'email', 'website', 'privacy']) this.validateField(field);
    return !Object.values(this.errors).some(Boolean);
  },

  clearPreview() {
    if (this.$refs.payload) {
      this.$refs.payload.hidden = true;
      this.$refs.payload.textContent = '';
    }
    if (this.$refs.status) {
      this.$refs.status.hidden = true;
      this.$refs.status.textContent = '';
    }
  },

  submit(event) {
    this.clearPreview();
    const valid = this.validateAll();
    if (!valid) {
      event?.preventDefault();
      this.$refs.status.textContent = this.$el.dataset.validationMessage;
      this.$refs.status.hidden = false;
      const firstInvalid = ['name', 'email', 'website', 'privacy'].find((field) => this.errors[field]);
      this.$refs[firstInvalid]?.focus();
      return;
    }

    const payload = contactPayload(new FormData(this.$el));
    if (!validateContactPayload(payload)) {
      event?.preventDefault();
      this.$refs.status.textContent = this.$el.dataset.validationMessage;
      this.$refs.status.hidden = false;
      return;
    }

    // Live mode uses the native multipart POST, with Turnstile intercepted by turnstile-form.js.
    if (this.$el.matches('[data-shared-contact-live]')) return;
    event?.preventDefault();
    this.$refs.status.textContent = this.$el.dataset.successMessage;
    this.$refs.status.hidden = false;
    this.$refs.payload.textContent = JSON.stringify(payload, null, 2);
    this.$refs.payload.hidden = false;
  },
});
