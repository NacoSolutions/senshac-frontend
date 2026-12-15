import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

// Usage: bun run build && node tests/story-gestures.mjs   (env: CHROME, PORT, CDP_PORT)
// Drives La Trobada in headless Chromium: layers, geometry, mouse drag 1:1, drag vs click, Shift+wheel, touch swipe, keyboard.
const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const SRV = Number(process.env.PORT || 4421), CDP = Number(process.env.CDP_PORT || 9421);
const tmp = mkdtempSync(join(tmpdir(), 'story-gestures-'));
const procs = [spawn('python3', ['-m', 'http.server', String(SRV), '--directory', DIST], { stdio: 'ignore' }),
  spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${CDP}`, `--user-data-dir=${tmp}`, 'about:blank'], { stdio: 'ignore' })];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => { procs.forEach((p) => p.kill()); rmSync(tmp, { recursive: true, force: true }); };
for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${CDP}/json/version`); break; } catch { await sleep(100); } }
const t = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let n = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const id = ++n; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.value;
const failures = [];
const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) failures.push(msg); };
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });

for (const [name, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
  for (const lang of ['en', 'es', 'ca']) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Page.navigate', { url: `http://127.0.0.1:${SRV}/${lang}/projects/la-trobada/` });
    await sleep(1500);
    const label = `${name} ${lang}`;
    const g = await ev(`(() => { const tr = document.querySelector('[data-story-track]'), st = document.querySelector('.story'), ft = document.querySelector('.site-footer-surface'), pr = document.querySelector('.story__progress').getBoundingClientRect(), fr = ft.getBoundingClientRect(), sr = st.getBoundingClientRect(); return { layers: document.querySelectorAll('.photo-backdrop-layer').length, headerBottom: document.querySelector('.site-header-surface').getBoundingClientRect().bottom, storyTop: sr.top, storyBottom: sr.bottom, vh: innerHeight, footerTop: fr.top, footerBottom: fr.bottom, progBottom: pr.bottom, rules: getComputedStyle(ft.querySelector('.footer-bar')).borderTopColor, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, max: tr.scrollWidth - tr.clientWidth }; })()`);
    check(g.layers === 0, `${label}: no PhotoBackdrop layer`);
    check(Math.abs(g.storyTop - g.headerBottom) < 1 && Math.abs(g.storyBottom - g.footerTop) < 1, `${label}: story sits between the opaque header and footer`);
    check(g.footerBottom <= g.vh + 1 && g.footerTop >= g.vh * 0.5, `${label}: footer inside viewport at bottom`);
    check(g.progBottom > g.footerTop && g.progBottom < g.footerTop + 40, `${label}: progress sits at the footer top`);
    check(!/0, 0, 0, 0\)|transparent/.test(g.rules), `${label}: shared 1px footer divider is kept (${g.rules})`);
    check(g.sw <= g.cw && g.sh <= g.vh + 1, `${label}: no overflow / no page scroll`);
    const y = Math.round(h * 0.4);
    if (!mobile) {
      await ev(`document.querySelector('[data-story-track]').scrollLeft = 0`);
      await mouse('mouseMoved', 600, y, { buttons: 0 });
      await mouse('mousePressed', 600, y);
      for (let dx = 10; dx <= 200; dx += 10) await mouse('mouseMoved', 600 - dx, y);
      await mouse('mouseReleased', 400, y);
      await sleep(100);
      const moved = await ev(`document.querySelector('[data-story-track]').scrollLeft`);
      check(Math.abs(moved - 200) <= 2, `${label}: mouse drag 1:1 (200px -> ${moved})`);
      await sleep(400);
      // Drag over info control must not open it.
      const open = await ev(`document.querySelector('.info-modal-root [aria-expanded="true"]') !== null`);
      check(!open, `${label}: drag did not trigger click`);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y, deltaX: 0, deltaY: 150, modifiers: 8 });
      await sleep(200);
      const shifted = await ev(`document.querySelector('[data-story-track]').scrollLeft`);
      check(shifted > moved + 100, `${label}: Shift+wheel scrolls horizontally (${moved} -> ${shifted})`);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y, deltaX: 120, deltaY: 0 });
      await sleep(300);
      const track = await ev(`document.querySelector('[data-story-track]').scrollLeft`);
      check(track > shifted + 80, `${label}: trackpad horizontal wheel (${shifted} -> ${track})`);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y, deltaX: 0, deltaY: 150 });
      await sleep(300);
      const plain = await ev(`document.querySelector('[data-story-track]').scrollLeft`);
      check(plain > track + 100 && await ev(`scrollY === 0`), `${label}: plain vertical wheel scrolls horizontally (${track} -> ${plain})`);
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 600, y, deltaX: 0, deltaY: 150, modifiers: 2 });
      await sleep(200);
      check(await ev(`document.querySelector('[data-story-track]').scrollLeft`) === plain, `${label}: ctrl+wheel is left to the browser`);
      await ev(`document.querySelector('[data-story-track]').focus()`);
      await ev(`document.querySelector('[data-story-track]').scrollLeft = 0`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
      await sleep(900);
      check(await ev(`document.querySelector('[data-story-track]').scrollLeft > 100`), `${label}: ArrowRight steps to next panel`);
      const bar = await ev(`document.querySelector('.story__progress .position-thumb__bar').style.transform`);
      check(/translateX\([1-9][\d.]*px\)/.test(bar), `${label}: progress thumb follows scroll (${bar})`);
    } else {
      await ev(`document.querySelector('[data-story-track]').scrollLeft = 0`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 320, y }] });
      for (let dx = 10; dx <= 150; dx += 10) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 320 - dx, y }] }); await sleep(16); }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(900);
      const sx = await ev(`document.querySelector('[data-story-track]').scrollLeft`);
      check(sx > 100 && sx < 200, `${label}: touch swipe pans the track (${sx})`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
      for (let dy = 10; dy <= 200; dy += 10) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 600 - dy }] }); await sleep(16); }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(400);
      check(await ev(`scrollY === 0`), `${label}: vertical swipe does not scroll a one-viewport page`);
    }
  }
}
cleanup();
if (failures.length) { console.log(`\nFAILURES: ${failures.length}`); process.exit(1); }
console.log('\nFAILURES: none');
