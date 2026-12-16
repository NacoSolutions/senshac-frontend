// Single Alpine runtime for chrome controls: language menu and Auto/Light/Dark theme.
// Imported once from Header.astro; do not import 'alpinejs' anywhere else.
import Alpine from 'alpinejs';
import { contactPreviewForm } from './contact-preview-form.js';

const THEME_KEY = 'senshac-theme';
const THEME_ATTRIBUTE = 'data-chrome-theme';
const CLOSE_DELAY_MS = 200;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Default is Light: the last agreed site default. 'system' (Auto) only applies when chosen explicitly.
export const DEFAULT_PREFERENCE = 'light';
const PREFERENCES = ['light', 'dark', 'system'];
const NEXT = { light: 'dark', dark: 'system', system: 'light' };

const readPreference = () => {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return PREFERENCES.includes(stored) ? stored : DEFAULT_PREFERENCE;
  } catch {
    return DEFAULT_PREFERENCE;
  }
};

const applyTheme = (preference) => {
  const resolved = preference === 'system' ? (systemDark.matches ? 'dark' : 'light') : preference;
  document.documentElement.setAttribute(THEME_ATTRIBUTE, resolved);
};

Alpine.store('theme', {
  pref: readPreference(),
  set(preference) {
    this.pref = preference;
    try {
      localStorage.setItem(THEME_KEY, preference);
    } catch {
      // Storage can be unavailable (private mode); the choice still applies for this page.
    }
    applyTheme(preference);
  },
  cycle() {
    this.set(NEXT[this.pref] ?? DEFAULT_PREFERENCE);
  },
});

systemDark.addEventListener('change', () => {
  if (Alpine.store('theme').pref === 'system') applyTheme('system');
});

Alpine.data('chromeMenu', () => ({
  open: false,
  visible: false,
  hidden: true,
  closeTimer: null,

  get items() {
    return [...this.$refs.menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')];
  },

  show() {
    clearTimeout(this.closeTimer);
    this.open = true;
    this.hidden = false;
    if (reducedMotion()) this.visible = true;
    else requestAnimationFrame(() => { if (this.open) this.visible = true; });
  },

  close(restoreFocus = false) {
    if (!this.open) return;
    this.open = false;
    this.visible = false;
    clearTimeout(this.closeTimer);
    if (reducedMotion()) this.hidden = true;
    else this.closeTimer = setTimeout(() => { this.hidden = true; }, CLOSE_DELAY_MS);
    if (restoreFocus) this.$refs.trigger.focus();
  },

  toggle() {
    if (this.open) this.close();
    else this.show();
  },

  focusItem(index) {
    const focus = () => this.items.at(index)?.focus();
    if (reducedMotion()) focus();
    else requestAnimationFrame(focus);
  },

  openAt(index) {
    this.show();
    this.focusItem(index);
  },

  move(step) {
    const items = this.items;
    const current = items.indexOf(document.activeElement);
    items[(current + step + items.length) % items.length]?.focus();
  },

  onFocusOut() {
    requestAnimationFrame(() => {
      if (!this.$root.contains(document.activeElement)) this.close();
    });
  },
}));

Alpine.data('contactPreviewForm', contactPreviewForm);
if (!window.Alpine) {
  window.Alpine = Alpine;
  Alpine.start();
}
