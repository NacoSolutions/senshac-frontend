import presetWind4 from '@unocss/preset-wind4';
import { defineConfig } from 'unocss';

export default defineConfig({
  presets: [presetWind4()],
  content: {
    pipeline: {
      include: [/\.(astro|html)($|\?)/, 'src/**/*.{js,ts}'],
    },
  },
});
