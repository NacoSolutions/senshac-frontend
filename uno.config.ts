import presetWind4 from '@unocss/preset-wind4';
import { defineConfig } from 'unocss';

export default defineConfig({
  presets: [presetWind4()],
  shortcuts: {
    'editorial-shell': 'w-[min(100%-3rem,1440px)] mx-auto',
  },
  theme: {
    font: {
      sans: "var(--site-font-body, 'Sinteca', system-ui, sans-serif)",
      jozsika: "var(--site-font-display, 'Jozsika', serif)",
    },
    fontFamily: {
      sans: "var(--site-font-body, 'Sinteca', system-ui, sans-serif)",
      jozsika: "var(--site-font-display, 'Jozsika', serif)",
    },
  },
  content: {
    pipeline: {
      include: [/\.(astro|html)($|\?)/, 'src/**/*.{js,ts}'],
    },
  },
});
