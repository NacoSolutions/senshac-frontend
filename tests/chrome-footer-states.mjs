import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/chrome-footer-states.mjs
// Env: CHROME (chromium binary), OUT (evidence dir, default tmpdir),
//      ROUTE (consultation|contact, default consultation),
//      BACKDROP (backdrop selector, default .photo-backdrop-layer).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'consultation-footer-check');
const ROUTE = process.env.ROUTE || 'consultation';
const BACKDROP = process.env.BACKDROP || '.photo-backdrop-layer';
mkdirSync(`${OUT}/shots`, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9337);
const SRV = Number(process.env.PORT || 4399);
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
  const before = getComputedStyle(surf, '::before');
  const bd = document.querySelector(${JSON.stringify(BACKDROP)});
  const bdCs = getComputedStyle(bd);
  const br = bd.getBoundingClientRect();
  const rect = footer.getBoundingClientRect();
  const pictures = [...document.querySelectorAll('picture')]
    .filter((p) => (p.querySelector('img')?.getAttribute('src') || '').includes('reference-intake/contact/background'));
  const bgUrlEls = [...document.querySelectorAll('body, body *')]
    .filter((e) => { const v = getComputedStyle(e).backgroundImage; return v && v !== 'none'; })
    .map((e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
  return {
    scrollY: Math.round(window.scrollY),
    distance: Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY),
    maxY: document.documentElement.scrollHeight - innerHeight,
    chromeState: surf.dataset.chromeState,
    chromeAppearance: surf.dataset.chromeAppearance,
    isScrolledClass: surf.classList.contains('is-scrolled'),
    beforeOpacity: before.opacity,
    beforeBackground: before.backgroundColor,
    footerColor: getComputedStyle(footer).color,
    footerRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    backdrop: { count: document.querySelectorAll(${JSON.stringify(BACKDROP)}).length, position: bdCs.position, zIndex: bdCs.zIndex, rect: [br.left, br.top, br.width, br.height].map(Math.round), viewport: [innerWidth, innerHeight] },
    photoPictureCount: pictures.length,
    backgroundImageElements: bgUrlEls,
  };
})()`;

const CONTRAST = (b64, rect) => new Promise((res) => {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const sx = Math.max(0, Math.floor(rect.left));
    const sy = Math.max(0, Math.floor(rect.top));
    const sw = Math.min(c.width - sx, Math.ceil(rect.width));
    const sh = Math.min(c.height - sy, Math.ceil(rect.height));
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = [];
    for (let i = 0; i < data.length; i += 4 * 5) L.push(0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]));
    L.sort((a, b) => a - b);
    res({ medianLuminance: L[Math.floor(L.length / 2)], sampled: L.length, w: c.width, h: c.height });
  };
  img.src = 'data:image/png;base64,' + b64;
});

const parseRgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
const relLum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
  .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    const ok = await evaluate(`document.readyState === 'complete' && (!document.querySelector(${JSON.stringify(BACKDROP + ' img')}) || document.querySelector(${JSON.stringify(BACKDROP + ' img')}).complete)`);
    if (ok) break;
    await sleep(100);
  }
  await sleep(800);
}

async function sample(name, shotPath, results, combo) {
  const state = await evaluate(STATE);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
  const bg = await evaluate(`(${CONTRAST.toString()})(${JSON.stringify(shot.data)}, ${JSON.stringify(state.footerRect)})`);
  const fg = parseRgb(state.footerColor);
  const contrast = ratio(relLum(fg), bg.medianLuminance);
  results.push({ ...combo, step: name, ...state, screenshot: shotPath, footerTextVsSampledBackground: Number(contrast.toFixed(2)) });
}

const LOCALES = ['es', 'ca', 'en'];
const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844, mobile: true },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
];
const results = [];
await send('Page.enable');
await send('Runtime.enable');
for (const locale of LOCALES) {
  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${SRV}/${locale}/${ROUTE}/` });
    await waitReady();
    const combo = { locale, viewport: vp.name };
    const scrollTo = async (y) => { await evaluate(`window.scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(700); };
    const maxY = await evaluate(`document.documentElement.scrollHeight - innerHeight`);
    await scrollTo(0);
    await sample('top', `${OUT}/shots/${locale}-${vp.name}-top.png`, results, combo);
    await scrollTo(maxY - 80);
    await sample('down-80', `${OUT}/shots/${locale}-${vp.name}-down-80.png`, results, combo);
    await scrollTo(maxY);
    await sample('down-0', `${OUT}/shots/${locale}-${vp.name}-down-0.png`, results, combo);
    await scrollTo(maxY - 80);
    await sample('up-80', `${OUT}/shots/${locale}-${vp.name}-up-80.png`, results, combo);
    await scrollTo(maxY);
    await sample('up-0', `${OUT}/shots/${locale}-${vp.name}-up-0.png`, results, combo);
  }
}

const failures = [];
for (const r of results) {
  if (r.step === 'top') continue; // footer off-screen: contrast sample invalid, only state is checked
  const expectOpaque = r.step.endsWith('-80');
  const expectTransparent = r.step.endsWith('-0');
  if (expectOpaque && (r.chromeAppearance !== 'opaque' || r.beforeOpacity !== '1' || !r.isScrolledClass)) failures.push(`${r.locale} ${r.viewport} ${r.step}: expected opaque`);
  if (expectTransparent && (r.chromeAppearance !== 'transparent' || r.beforeOpacity !== '0' || r.isScrolledClass)) failures.push(`${r.locale} ${r.viewport} ${r.step}: expected transparent`);
  if (r.step !== 'top' && r.photoPictureCount !== 1) failures.push(`${r.locale} ${r.viewport} ${r.step}: photo picture count ${r.photoPictureCount}`);
  if (r.backdrop.count !== 1 || r.backdrop.position !== 'fixed' || r.backdrop.zIndex !== '-1') failures.push(`${r.locale} ${r.viewport}: backdrop not single fixed z-1`);
}
writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, failures }, null, 2));
for (const r of results) {
  console.log([r.locale, r.viewport, r.step, `dist=${r.distance}`, r.chromeAppearance, `before=${r.beforeOpacity}`, `is-scrolled=${r.isScrolledClass}`, `fg=${r.footerColor}`, `contrast=${r.footerTextVsSampledBackground}`, `bgEls=${r.backgroundImageElements.join('|')}`].join(' '));
}
console.log('FAILURES:', failures.length ? failures : 'none');
process.exitCode = failures.length ? 1 : 0;

ws.close();
procs.forEach((p) => p.kill());
