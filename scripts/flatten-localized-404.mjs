import { readFile, rm, writeFile } from 'node:fs/promises';

const locales = ['es', 'ca', 'en'];

for (const locale of locales) {
  const routeDirectory = `dist/${locale}/404.html`;
  const routePage = `${routeDirectory}/index.html`;
  const html = await readFile(routePage, 'utf8');

  await rm(routeDirectory, { recursive: true });
  await writeFile(routeDirectory, html);
}
