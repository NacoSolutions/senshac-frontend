// Single Alpine runtime for chrome controls: language menu and Auto/Light/Dark theme.
// Imported once from Header.astro; do not import 'alpinejs' anywhere else.
import Alpine from 'alpinejs';

const THEME_KEY = 'senshac-theme';
const THEME_ATTRIBUTE = 'data-chrome-theme';
const CLOSE_DELAY_MS = 200;
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 'system' means no stored choice: follow the OS and react to changes.
const readPreference = () => {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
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
      if (preference === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, preference);
    } catch {
      // Storage can be unavailable (private mode); the choice still applies for this page.
    }
    applyTheme(preference);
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

if (!window.Alpine) {
  window.Alpine = Alpine;
  Alpine.start();
}
