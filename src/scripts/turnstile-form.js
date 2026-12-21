const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TOKEN_SELECTOR = '[name="cf-turnstile-response"]';
const WIDGET_SELECTOR = '.cf-turnstile';

let turnstilePromise = null;

// Shared across forms on the page: the Turnstile script is injected at most once.
export const loadTurnstile = () => {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstilePromise) return turnstilePromise;
  turnstilePromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => resolve(window.turnstile || null), { once: true });
    script.addEventListener('error', () => resolve(null), { once: true });
    document.head.appendChild(script);
  });
  return turnstilePromise;
};

const redirectWithError = (key) => {
  const url = new URL(window.location.href);
  url.searchParams.set('contact_error', key);
  window.location.assign(url);
};

const applyUrlStatus = (form, success, error) => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('contact_success') === '1' && success) {
    success.hidden = false;
    form.hidden = true;
  }
  const errorKey = params.get('contact_error');
  if (!errorKey || !error) return;
  let messages = {};
  try {
    messages = JSON.parse(form.dataset.errorMessages || '{}');
  } catch {
    messages = {};
  }
  error.textContent = messages[errorKey] || messages.error || '';
  error.hidden = !error.textContent;
};

const bindSubmit = (form) => {
  let widgetId;
  form.addEventListener('submit', (event) => {
    if (event.defaultPrevented) return;
    const token = form.querySelector(TOKEN_SELECTOR);
    const widget = form.querySelector(WIDGET_SELECTOR);
    if (!token || token.value || !widget) return;
    event.preventDefault();

    const runChallenge = (turnstile) => {
      // A blocked or failed script must not leave the submit silently dead.
      if (!turnstile) {
        redirectWithError('turnstileFailed');
        return;
      }
      if (widgetId === undefined) {
        widgetId = turnstile.render(widget, {
          sitekey: widget.dataset.sitekey,
          size: 'invisible',
          callback: (response) => {
            token.value = response;
            form.requestSubmit();
          },
          'error-callback': () => redirectWithError('turnstileFailed'),
        });
      }
      turnstile.execute(widgetId);
    };

    if (window.turnstile) runChallenge(window.turnstile);
    else void loadTurnstile().then(runChallenge);
  });
};

// Preview overrides (preview Worker + sitekey) apply only on the override host.
// Any other host, such as a branch preview, gets the production action and sitekey.
const applyHostGuard = (form) => {
  const { overrideHost, fallbackAction, fallbackSitekey } = form.dataset;
  if (!overrideHost || window.location.hostname === overrideHost) return;
  if (fallbackAction) form.action = fallbackAction;
  const widget = form.querySelector(WIDGET_SELECTOR);
  if (widget && fallbackSitekey) widget.dataset.sitekey = fallbackSitekey;
};

export const initTurnstileForm = (form, { success = null, error = null } = {}) => {
  if (!form || form.dataset.turnstileFormBound === 'true') return;
  form.dataset.turnstileFormBound = 'true';
  applyHostGuard(form);
  applyUrlStatus(form, success, error);
  const preload = () => { void loadTurnstile(); };
  form.addEventListener('focusin', preload, { once: true });
  form.addEventListener('pointerdown', preload, { once: true });
  bindSubmit(form);
};
