import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/chrome-footer-states.mjs
// Header and footer are opaque in both themes at every scroll position. The imagery (photo backdrop or carousel)
// sits between the header bottom and, where the footer is in the first viewport, the footer top.
// Env: CHROME (chromium binary), OUT (evidence dir, default tmpdir), ROUTE (consultation|contact|legal-notice|projects|
//      projects/<slug>, or empty for the homepage; default consultation), BACKDROP (backdrop selector, default
//      .photo-backdrop-layer; .project-carousel on the homepage; none for stories).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'consultation-footer-check');
const ROUTE = process.env.ROUTE ?? 'consultation';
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
  const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
  const header = document.querySelector('.site-header-surface');
  const footer = document.querySelector('.site-footer-surface');
  const footerInner = footer.querySelector('.site-footer');
  const bd = document.querySelector(${JSON.stringify(BACKDROP)});
  const bdCs = bd ? getComputedStyle(bd) : null;
  const box = (els) => { const bs = els.map((e) => e.getBoundingClientRect()); return { left: Math.min(...bs.map((b) => b.left)), right: Math.max(...bs.map((b) => b.right)), top: Math.min(...bs.map((b) => b.top)), bottom: Math.max(...bs.map((b) => b.bottom)) }; };
  const targets = [...footer.querySelectorAll('.footer-icons a, .footer-legal a, .footer-brand')].map((e) => { const b = e.getBoundingClientRect(); return Math.min(b.width, b.height); });
  const footerLayout = {
    bar: box([footer.querySelector('.footer-bar')]),
    star: box([footer.querySelector('.footer-brand')]),
    contact: box([...footer.querySelectorAll('.footer-icons__group:first-child a')]),
    socialLinks: footer.querySelectorAll('.footer-icons a[href*="instagram"], .footer-icons a[href*="pinterest"], .footer-icons a[href*="linkedin"]').length,
    legal: box([footer.querySelector('.footer-legal')]),
    minTarget: Math.round(Math.min(...targets) * 10) / 10,
  };
  return {
    footerLayout,
    appliedTheme: document.documentElement.dataset.chromeTheme,
    scrollY: Math.round(window.scrollY),
    distance: Math.round(document.documentElement.scrollHeight - innerHeight - window.scrollY),
    maxY: document.documentElement.scrollHeight - innerHeight,
    footerInView: document.body.classList.contains('chrome-footer-in-view'),
    headerBg: getComputedStyle(header).backgroundColor,
    footerBg: getComputedStyle(footer).backgroundColor,
    headerColor: getComputedStyle(header).color,
    footerColor: getComputedStyle(footerInner).color,
    footerLinkColor: getComputedStyle(footer.querySelector('.footer-legal a')).color,
    header: r(header),
    footer: r(footer),
    chromeHeightVar: getComputedStyle(document.documentElement).getPropertyValue('--chrome-header-height').trim(),
    backdrop: bd ? { count: document.querySelectorAll(${JSON.stringify(BACKDROP)}).length, position: bdCs.position, zIndex: bdCs.zIndex, rect: r(bd) } : { count: 0 },
  };
})()`;

// Relative luminance and WCAG contrast ratio for rgb()/rgba() strings. Used on the footer text against its solid surface.
const parseRgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
const relLum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
  .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

const EXPECTED = {
  light: { bg: 'rgb(255, 255, 255)', fg: 'rgb(31, 41, 55)' },
  dark: { bg: 'rgb(13, 13, 13)', fg: 'rgb(255, 255, 255)' },
};

async function waitReady() {
  for (let i = 0; i < 100; i++) {
    const ok = await evaluate(`document.readyState === 'complete' && (!document.querySelector(${JSON.stringify(BACKDROP + ' img')}) || document.querySelector(${JSON.stringify(BACKDROP + ' img')}).complete)`);
    if (ok) break;
    await sleep(100);
  }
  await sleep(800);
}

async function setTheme(theme) {
  await evaluate(`localStorage.setItem('senshac-theme', ${JSON.stringify(theme)})`);
}

const LOCALES = ['es', 'ca', 'en'];
const THEMES = ['light', 'dark'];
const VIEWPORTS = [
  { name: 'mobile320', width: 320, height: 640, mobile: true },
  { name: 'mobile', width: 390, height: 844, mobile: true },
  { name: 'desktop', width: 1440, height: 900, mobile: false },
];
const results = [];
await send('Page.enable');
await send('Runtime.enable');
for (const locale of LOCALES) {
  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    for (const theme of THEMES) {
      await send('Page.navigate', { url: `http://127.0.0.1:${SRV}/${locale}/${ROUTE ? ROUTE + '/' : ''}` });
      await waitReady();
      await setTheme(theme);
      await send('Page.navigate', { url: `http://127.0.0.1:${SRV}/${locale}/${ROUTE ? ROUTE + '/' : ''}` });
      await waitReady();
      const combo = { locale, viewport: vp.name, theme };
      const scrollTo = async (y) => { await evaluate(`window.scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(700); };
      const maxY = await evaluate(`document.documentElement.scrollHeight - innerHeight`);
      const steps = [['top', 0], ['mid', Math.round(maxY / 2)], ['down-80', maxY - 80], ['down-0', maxY], ['up-80', maxY - 80], ['up-0', 0]];
      for (const [name, y] of steps) {
        await scrollTo(Math.max(0, y));
        const state = await evaluate(STATE);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const shotPath = `${OUT}/shots/${locale}-${vp.name}-${theme}-${name}.png`;
        writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
        const contrast = ratio(relLum(parseRgb(state.footerLinkColor)), relLum(parseRgb(state.footerBg)));
        results.push({ ...combo, step: name, ...state, screenshot: shotPath, footerLinkContrast: Number(contrast.toFixed(2)) });
      }
    }
  }
}

const failures = [];
for (const r of results) {
  const label = `${r.locale} ${r.viewport} ${r.theme} ${r.step}`;
  const expected = EXPECTED[r.theme];
  if (r.appliedTheme !== r.theme) failures.push(`${label}: applied theme ${r.appliedTheme}`);
  if (r.headerBg !== expected.bg) failures.push(`${label}: header background ${r.headerBg}, expected opaque ${expected.bg}`);
  if (r.footerBg !== expected.bg) failures.push(`${label}: footer background ${r.footerBg}, expected opaque ${expected.bg}`);
  if (r.headerColor !== expected.fg) failures.push(`${label}: header colour ${r.headerColor}`);
  if (r.footerColor !== expected.fg) failures.push(`${label}: footer colour ${r.footerColor}`);
  if (r.footerLinkContrast < 4.5) failures.push(`${label}: footer link contrast ${r.footerLinkContrast} < 4.5`);
  if (r.viewport.startsWith('mobile')) {
    const { bar, star, contact, socialLinks, legal, minTarget } = r.footerLayout;
    const center = (b) => (b.left + b.right) / 2;
    if (socialLinks !== 0) failures.push(`${label}: ${socialLinks} social links in shared footer`);
    if (Math.abs(center(star) - center(bar)) > 1) failures.push(`${label}: star not centred (${center(star)} vs ${center(bar)})`);
    if (contact.right > star.left) failures.push(`${label}: contact icons overlap the star`);
    if (contact.left < bar.left - 0.5 || contact.right > bar.right + 0.5) failures.push(`${label}: contact icons outside the bar`);
    if (Math.abs(contact.top - star.top) > 4) failures.push(`${label}: icon row not on one line`);
    if (legal.top < contact.bottom - 0.5) failures.push(`${label}: legal row overlaps icon row`);
    if (Math.abs(center(legal) - center(bar)) > 1) failures.push(`${label}: legal row not centred`);
    if (minTarget < 24) failures.push(`${label}: target ${minTarget}px < 24px`);
  }
  if (BACKDROP !== 'none' && (r.backdrop.count !== 1 || r.backdrop.position !== 'fixed' || r.backdrop.zIndex !== '-1')) failures.push(`${label}: backdrop not single fixed z-1`);
  if (r.backdrop.count === 1) {
    const [, bdTop, , bdBottom] = r.backdrop.rect;
    const headerBottom = r.header[3];
    if (bdTop < headerBottom - 1) failures.push(`${label}: backdrop top ${bdTop} under header bottom ${headerBottom}`);
    if (r.footerInView && bdBottom > r.footer[1] + 1) failures.push(`${label}: backdrop bottom ${bdBottom} under footer top ${r.footer[1]}`);
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, failures }, null, 2));
for (const r of results) {
  console.log([r.locale, r.viewport, r.theme, r.step, `dist=${r.distance}`, `hdr=${r.headerBg}`, `ftr=${r.footerBg}`, `fg=${r.footerColor}`, `contrast=${r.footerLinkContrast}`].join(' '));
}
console.log('FAILURES:', failures.length ? failures : 'none');
process.exitCode = failures.length ? 1 : 0;

ws.close();
procs.forEach((p) => p.kill());
