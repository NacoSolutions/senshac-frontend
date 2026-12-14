import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage:
//   bun run build && node tests/chrome-menu-alpine.mjs                    (default build: theme picker unmounted)
//   PUBLIC_THEME_PICKER=1 bunx astro build --outDir <dir>                 (harness build with ThemePicker mounted)
//   DIST=<dir> THEME_PICKER=1 node tests/chrome-menu-alpine.mjs
// Env: CHROME (chromium binary), OUT (evidence dir), DIST (built site dir, default ROOT/dist),
// THEME_PICKER=1 (the build mounts ThemePicker; theme checks run).
// Drives the real header menu with CDP keyboard and mouse input. No network needed.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'chrome-menu-alpine');
const MOUNTED = process.env.THEME_PICKER === '1';
const PORT = Number(process.env.CDP_PORT || 9466);
const SRV = Number(process.env.PORT || 4466);
mkdirSync(`${OUT}/shots`, { recursive: true });
const procs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); if (!ok) failures.push(name); };

procs.push(spawn('python3', ['-m', 'http.server', String(SRV), '--directory', DIST], { stdio: 'ignore' }));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));
for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(100); } }

const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
};
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++nextId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
const center = (selector) => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
const clickSelector = async (selector) => {
  const p = await center(selector);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
};
const key = async (keyName, code, keyCode) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: keyCode });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: keyCode });
};
const KEYS = { Escape: ['Escape', 'Escape', 27], ArrowDown: ['ArrowDown', 'ArrowDown', 40], ArrowUp: ['ArrowUp', 'ArrowUp', 38], End: ['End', 'End', 35] };
const pressKey = (name) => key(...KEYS[name]);
const menuState = () => evaluate(`(() => { const m = document.getElementById('lang-menu'); const t = document.getElementById('lang-trigger'); const a = document.activeElement; return { open: t.getAttribute('aria-expanded'), hidden: m.hidden, isOpen: m.classList.contains('is-open'), inert: m.inert, focus: a?.id || (a?.closest('.lang-menu') ? a.textContent.trim() : a?.tagName) }; })()`);
const theme = () => evaluate(`document.documentElement.getAttribute('data-chrome-theme')`);
const setEmulated = (features) => send('Emulation.setEmulatedMedia', { features });
const setViewport = (width, height = 900) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
const load = async (url) => { await send('Page.navigate', { url }); await sleep(1800); };
const screenshot = async (name, clip) => {
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: clip ? { ...clip, scale: 1 } : undefined });
  writeFileSync(`${OUT}/shots/${name}.png`, Buffer.from(shot.data, 'base64'));
};

await send('Page.enable');
await send('Runtime.enable');
await setViewport(1440);
await setEmulated([{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }]);
const BASE = `http://127.0.0.1:${SRV}`;

await load(`${BASE}/es/consultation/`);
await evaluate(`localStorage.removeItem('senshac-theme')`);
await load(`${BASE}/es/consultation/`);

// 1. Language menu: mouse open/close and fade state
await clickSelector('#lang-trigger');
await sleep(400);
let s = await menuState();
check('click opens language menu', s.open === 'true' && s.hidden === false && s.isOpen === true, JSON.stringify(s));
await clickSelector('body');
await sleep(400);
s = await menuState();
check('click outside closes menu', s.open === 'false' && s.isOpen === false, JSON.stringify(s));
await sleep(300);
s = await menuState();
check('menu hidden after fade', s.hidden === true && s.inert === true, JSON.stringify(s));

// 2. Keyboard: ArrowDown opens and focuses first item; arrows cycle; Escape restores trigger focus
const menuItems = await evaluate(`[...document.querySelectorAll('.lang-menu [role="menuitem"]')].map((a) => a.textContent.trim())`);
check('menu holds only the three language links', JSON.stringify(menuItems) === JSON.stringify(['ES', 'CA', 'EN']), JSON.stringify(menuItems));
await evaluate(`document.getElementById('lang-trigger').focus()`);
await pressKey('ArrowDown');
await sleep(400);
s = await menuState();
check('ArrowDown on trigger opens and focuses first item', s.open === 'true' && s.focus === 'ES', JSON.stringify(s));
await pressKey('ArrowDown');
await sleep(50);
s = await menuState();
check('ArrowDown moves focus to next item', s.focus === 'CA', JSON.stringify(s));
await pressKey('End');
await sleep(50);
s = await menuState();
check('End focuses last item', s.focus === 'EN', JSON.stringify(s));
await pressKey('ArrowDown');
await sleep(50);
s = await menuState();
check('ArrowDown wraps to first item', s.focus === 'ES', JSON.stringify(s));
await pressKey('Escape');
await sleep(50);
s = await menuState();
check('Escape closes and returns focus to trigger', s.open === 'false' && s.focus === 'lang-trigger', JSON.stringify(s));

// 3. Theme picker: unmounted by default, default theme Light even when the OS is dark
const themeControls = await evaluate(`document.querySelectorAll('.theme-toggle, .lang-menu__group').length`);
if (!MOUNTED) {
  check('theme picker is unmounted by default', themeControls === 0, String(themeControls));
  await evaluate(`localStorage.removeItem('senshac-theme')`);
  await setEmulated([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await load(`${BASE}/es/consultation/`);
  check('default theme is Light with no stored choice, even when OS is dark', (await theme()) === 'light', await theme());
  await setEmulated([{ name: 'prefers-color-scheme', value: 'light' }]);
} else {
  check('theme toggle is mounted', themeControls === 1, String(themeControls));
}

// 4. Mounted theme picker: icon toggle cycles Light -> Dark -> Auto; persists; Auto follows OS live
if (MOUNTED) {
  await evaluate(`localStorage.removeItem('senshac-theme')`);
  await load(`${BASE}/es/consultation/`);
  const toggleName = () => evaluate(`document.querySelector('.theme-toggle')?.textContent.replace(/\\s+/g, ' ').trim()`);
  check('toggle starts on Light', (await theme()) === 'light' && (await toggleName()).includes('Claro'), await toggleName());
  await clickSelector('.theme-toggle');
  await sleep(100);
  check('toggle cycles Light to Dark', (await theme()) === 'dark' && (await evaluate(`localStorage.getItem('senshac-theme')`)) === 'dark', await theme());
  await clickSelector('.theme-toggle');
  await sleep(100);
  check('toggle cycles Dark to Auto (stored explicitly)', (await evaluate(`localStorage.getItem('senshac-theme')`)) === 'system', await evaluate(`localStorage.getItem('senshac-theme')`));
  await setEmulated([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await sleep(150);
  check('Auto follows OS dark live', (await theme()) === 'dark', await theme());
  await setEmulated([{ name: 'prefers-color-scheme', value: 'light' }]);
  await sleep(150);
  check('Auto follows OS light live', (await theme()) === 'light', await theme());
  await evaluate(`localStorage.setItem('senshac-theme', 'dark')`);
  await load(`${BASE}/en/consultation/`);
  check('stored Dark restored on reload', (await theme()) === 'dark', await theme());
  await evaluate(`localStorage.removeItem('senshac-theme')`);
}

// 5. Reduced motion: no fade delay
await setEmulated([{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }]);
await load(`${BASE}/es/consultation/`);
await clickSelector('#lang-trigger');
const reducedOpen = await evaluate(`(() => { const m = document.getElementById('lang-menu'); return { isOpen: m.classList.contains('is-open'), hidden: m.hidden }; })()`);
check('reduced motion: menu visible immediately', reducedOpen.isOpen === true && reducedOpen.hidden === false, JSON.stringify(reducedOpen));
await clickSelector('body');
await sleep(20);
const reducedClosed = await evaluate(`document.getElementById('lang-menu').hidden`);
check('reduced motion: menu hidden immediately on close', reducedClosed === true);

// 6. Narrow header layout across locales and widths: no horizontal overflow, targets 44px
for (const width of [320, 390, 1440]) {
  await setViewport(width);
  await setEmulated([{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }]);
  for (const lang of ['es', 'ca', 'en']) {
    await load(`${BASE}/${lang}/consultation/`);
    const layout = await evaluate(`(() => { const h = document.querySelector('.site-header'); const t = document.getElementById('lang-trigger').getBoundingClientRect(); return { overflow: h.scrollWidth - h.clientWidth, trigger: Math.round(t.height), navLinks: [...document.querySelectorAll('.header-nav a')].map((a) => Math.round(a.getBoundingClientRect().height)) }; })()`);
    check(`${lang} ${width}px header no overflow`, layout.overflow <= 1, `overflow ${layout.overflow}`);
    check(`${lang} ${width}px language trigger >= 44px`, layout.trigger >= 44, `${layout.trigger}px`);
    check(`${lang} ${width}px nav links >= 44px`, layout.navLinks.every((h) => h >= 44), layout.navLinks.join(','));
    await clickSelector('#lang-trigger');
    await sleep(350);
    const itemTargets = await evaluate(`[...document.querySelectorAll('.lang-menu__item')].map((b) => Math.round(b.getBoundingClientRect().height))`);
    check(`${lang} ${width}px menu items >= 44px`, itemTargets.length === 3 && itemTargets.every((h) => h >= 44), itemTargets.join(','));
    await screenshot(`${MOUNTED ? 'mounted' : 'unmounted'}-menu-${lang}-${width}`, width === 1440 ? { x: 1100, y: 0, width: 340, height: 260 } : { x: 0, y: 0, width, height: 260 });
    await clickSelector('body');
    await sleep(300);
  }
}

writeFileSync(`${OUT}/results.json`, JSON.stringify({ mounted: MOUNTED, failures }, null, 2));
ws.close();
for (const p of procs) p.kill();
console.log(failures.length ? `FAILURES: ${failures.join('; ')}` : 'FAILURES: none');
process.exit(failures.length ? 1 : 0);
