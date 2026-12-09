import { defineConfig } from 'astro/config';
import UnoCSS from '@unocss/astro';

export default defineConfig({ output: 'static', build: { assets: '_astro' }, integrations: [UnoCSS()] });
