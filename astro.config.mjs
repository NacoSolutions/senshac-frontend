import UnoCSS from '@unocss/astro';
import { defineConfig } from 'astro/config';

const localPreview = process.env.SENSHAC_LOCAL_PREVIEW === '1';
const allowedHosts = localPreview ? ['local.senshac.com'] : [];

export default defineConfig({
  output: 'static',
  integrations: [UnoCSS({ injectReset: false })],
  build: { format: 'directory' },
  vite: {
    server: {
      allowedHosts,
      ...(localPreview ? { host: '127.0.0.1', port: 4329, strictPort: true } : {}),
    },
  },
});
