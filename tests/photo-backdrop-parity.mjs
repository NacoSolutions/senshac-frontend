import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/photo-backdrop-parity.mjs
// Env: CHROME (chromium binary), OUT (evidence dir), DIST (built site dir, default ROOT/dist).
// Captures every page family in es/ca/en plus the root home and root 404, at mobile and
// desktop widths, scrolled top / down / up. Writes results.json and one PNG per step.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'photo-backdrop-parity');
const PORT = Number(process.env.CDP_PORT || 9338);
const SRV = Number(process.env.PORT || 4400);
mkdirSync(`${OUT}/shots`, { recursive: true });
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

const STATE = `(() => {
  const surf = document.querySelector('.site-footer-surface');
  const footer = surf.querySelector('.site-footer');
  const header = document.querySelector('.site-header-surface');
  const layers = [...document.querySelectorAll('.photo-backdrop-layer')];
  const layer = layers[0];
  const img = layer?.querySelector('img');
  const layerCs = layer ? getComputedStyle(layer) : null;
  const imgCs = img ? getComputedStyle(img) : null;
  const scrimCs = layer ? getComputedStyle(layer.querySelector('.photo-backdrop-layer__scrim')) : null;
  const rect = footer.getBoundingClientRect();
  const bodyBgImage = getComputedStyle(document.body).backgroundImage;
  const layerRect = layer ? layer.getBoundingClientRect() : null;
  return {
    scrollY: Math.round(window.scrollY),
    maxY: document.documentElement.scrollHeight - innerHeight,
    headerBackground: getComputedStyle(header).backgroundColor,
    footerBackground: getComputedStyle(surf).backgroundColor,
    carouselCount: document.querySelectorAll('.project-carousel').length,
    footerColor: getComputedStyle(footer).color,
    footerRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    layerCount: layers.length,
    layer: layer ? {
      position: layerCs.position, zIndex: layerCs.zIndex,
      rect: [layerRect.left, layerRect.top, layerRect.width, layerRect.height].map(Math.round),
      imgCurrentSrc: (img.currentSrc || '').replace(/^https?:\\/\\/[^/]+/, ''),
      imgNaturalSize: [img.naturalWidth, img.naturalHeight],
      objectFit: imgCs.objectFit,
      objectPosition: imgCs.objectPosition,
      scrimBackground: scrimCs.backgroundImage !== 'none' ? scrimCs.backgroundImage : scrimCs.backgroundColor,
    } : null,
    bodyBackgroundImage: bodyBgImage,
  };
})()`;

const READY = (selector) => `document.readyState === 'complete' && (!document.querySelector(${JSON.stringify(selector)}) || document.querySelector(${JSON.stringify(selector + ' img')}).complete)`;

const ROUTES = [
  '/', '/es/', '/ca/', '/en/',
  '/404.html', '/es/404.html', '/ca/404.html', '/en/404.html',
  ...['es', 'ca', 'en'].flatMap((l) => [`/${l}/privacy-policy/`, `/${l}/legal-notice/`, `/${l}/contact/`, `/${l}/consultation/`]),
];
const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844, mobile: true },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
];

const results = [];
await send('Page.enable');
await send('Runtime.enable');
for (const route of ROUTES) {
  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${SRV}${route}` });
    for (let i = 0; i < 100; i++) {
      if (await evaluate(READY('.photo-backdrop-layer')) || await evaluate(`document.readyState === 'complete'`)) break;
      await sleep(100);
    }
    await sleep(800);
    const maxY = await evaluate(`document.documentElement.scrollHeight - innerHeight`);
    // The -80 steps need 80px of scroll range; shorter pages cannot reach that target, so they are skipped
    // instead of clamped (a clamped target would sit at the top and wrongly expect an opaque footer).
    const steps = [['top', 0], ['down-80', maxY - 80], ['down-0', maxY], ['up-80', maxY - 80], ['up-0', maxY]]
      .filter(([step, y]) => !(step.endsWith('-80') && y < 0));
    for (const [step, y] of steps) {
      await evaluate(`window.scrollTo({ top: ${y}, behavior: 'instant' })`);
      await sleep(700);
      const state = await evaluate(STATE);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const name = `${route.replace(/[^a-z0-9]+/gi, '_')}-${vp.name}-${step}`;
      const screenshot = `${OUT}/shots/${name}.png`;
      writeFileSync(screenshot, Buffer.from(shot.data, 'base64'));
      results.push({ route, viewport: vp.name, step, ...state, screenshot });
    }
  }
}

// Expectations: exactly one imagery layer (photo backdrop, or the homepage carousel); fixed, z-index -1; header and footer
// are opaque at every step (no transparent state).
const failures = [];
for (const r of results) {
  if (r.layerCount + r.carouselCount !== 1) failures.push(`${r.route} ${r.viewport} ${r.step}: imagery layer count ${r.layerCount + r.carouselCount}`);
  if (r.layer && (r.layer.position !== 'fixed' || r.layer.zIndex !== '-1')) failures.push(`${r.route} ${r.viewport} ${r.step}: layer not fixed z-1`);
  for (const [name, bg] of [['header', r.headerBackground], ['footer', r.footerBackground]]) {
    if (!/^rgb\(/.test(bg)) failures.push(`${r.route} ${r.viewport} ${r.step}: ${name} not opaque (${bg})`);
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, failures }, null, 2));
console.log(`captured ${results.length} steps across ${ROUTES.length} routes`);
console.log('FAILURES:', failures.length ? failures : 'none');
process.exitCode = failures.length ? 1 : 0;

ws.close();
procs.forEach((p) => p.kill());
