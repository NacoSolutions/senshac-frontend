import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/image-divider-colors.mjs
// Checks the computed colour of the 3px seam between neighbouring images on the home carousel and the project story.
// Also checks the footer scroll indicator (position thumb bar) gray per theme.
// Expected: opaque white (rgb(255, 255, 255)) under the light theme, opaque black (rgb(0, 0, 0)) under the dark theme.
// Modes cover the stored preference (light, dark, system) against the OS colour scheme; no stored value means light.
// Env: CHROME (chromium binary), OUT (profile dir, default tmpdir), CDP_PORT, PORT (static server port).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'image-divider-colors');
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9338);
const SRV = Number(process.env.PORT || 4400);
const procs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

procs.push(spawn('python3', ['-m', 'http.server', String(SRV), '--directory', DIST], { stdio: 'ignore' }));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));

for (let i = 0; i < 100; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(100); }
}
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
  }
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++nextId;
  pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

// Every 3px pseudo-element seam inside the home carousel or the story, with its computed background.
const SEAMS = `(() => {
  const out = [];
  for (const root of document.querySelectorAll('.project-carousel, [data-story]')) {
    for (const el of root.querySelectorAll('*')) {
      for (const pseudo of ['::before', '::after']) {
        const cs = getComputedStyle(el, pseudo);
        if (cs.content === 'none' || cs.content === 'normal' || cs.width !== '3px') continue;
        out.push({ background: cs.backgroundColor, position: cs.position, pseudo });
      }
    }
  }
  const indicators = [...document.querySelectorAll('[data-position-thumb]:not([hidden]) .position-thumb__bar')]
    .map((bar) => getComputedStyle(bar).backgroundColor);
  return { theme: document.documentElement.dataset.chromeTheme, seams: out, indicators };
})()`;

const EXPECTED = { light: 'rgb(255, 255, 255)', dark: 'rgb(0, 0, 0)' };
// Footer scroll indicator (position thumb bar): --chrome-indicator per theme.
const EXPECTED_INDICATOR = { light: 'rgb(75, 85, 99)', dark: 'rgb(156, 163, 175)' };
// Each mode: stored preference (null = no stored key), OS colour scheme, and the theme the page must resolve to.
const MODES = [
  { name: 'default (no stored key, OS dark)', stored: null, os: 'dark', theme: 'light' },
  { name: 'system, OS light', stored: 'system', os: 'light', theme: 'light' },
  { name: 'system, OS dark', stored: 'system', os: 'dark', theme: 'dark' },
  { name: 'light override, OS dark', stored: 'light', os: 'dark', theme: 'light' },
  { name: 'dark override, OS light', stored: 'dark', os: 'light', theme: 'dark' },
];
const LOCALES = ['es', 'en', 'ca'];
const ROUTES = [
  { name: 'home', path: '' },
  { name: 'story la-trobada', path: 'projects/la-trobada/' },
];
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, mobile: false },
  { name: 'mobile', width: 390, height: 844, mobile: true },
];

const failures = [];
let checks = 0;
await send('Page.enable');
await send('Runtime.enable');
for (const vp of VIEWPORTS) {
  await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  for (const locale of LOCALES) {
    for (const route of ROUTES) {
      for (const mode of MODES) {
        const url = `http://127.0.0.1:${SRV}/${locale}/${route.path}`;
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode.os }] });
        await send('Page.navigate', { url });
        await sleep(600);
        // Set the stored preference, then reload so the pre-paint script resolves it on a fresh load.
        await evaluate(mode.stored === null
          ? `localStorage.removeItem('senshac-theme')`
          : `localStorage.setItem('senshac-theme', ${JSON.stringify(mode.stored)})`);
        await send('Page.navigate', { url });
        await sleep(1000);
        const { theme, seams, indicators } = await evaluate(SEAMS);
        const label = `${vp.name} ${locale} ${route.name} [${mode.name}]`;
        checks++;
        if (theme !== mode.theme) failures.push(`${label}: resolved theme ${theme}, expected ${mode.theme}`);
        if (seams.length === 0) failures.push(`${label}: no 3px seams found`);
        if (indicators.length === 0) failures.push(`${label}: no visible footer indicator`);
        for (const colour of indicators) {
          if (colour !== EXPECTED_INDICATOR[mode.theme]) {
            failures.push(`${label}: indicator ${colour}, expected ${EXPECTED_INDICATOR[mode.theme]}`);
          }
        }
        for (const seam of seams) {
          if (seam.background !== EXPECTED[mode.theme]) {
            failures.push(`${label}: seam ${seam.pseudo} background ${seam.background}, expected ${EXPECTED[mode.theme]}`);
          }
        }
        console.log(`${label}: theme=${theme} seams=${seams.length} colours=${[...new Set(seams.map((s) => s.background))].join(',') || 'none'} indicator=${[...new Set(indicators)].join(',') || 'none'}`);
      }
    }
  }
}

for (const p of procs) p.kill();
ws.close();
console.log(`\n${checks} page states checked, ${failures.length} failure(s)`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
