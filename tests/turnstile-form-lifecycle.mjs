import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/turnstile-form-lifecycle.mjs
// Env: CHROME (chromium binary), OUT (evidence dir), DIST (built site dir, default ROOT/dist).
// Safe by construction: the Turnstile script and the form backend are answered by CDP Fetch
// mocks. Nothing reaches challenges.cloudflare.com or senshac-backend; POST bodies are recorded only.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'turnstile-form-lifecycle');
const PORT = Number(process.env.CDP_PORT || 9339);
const SRV = Number(process.env.PORT || 4401);
const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const BACKEND_URL = 'https://senshac-backend.estercobles.workers.dev';
const MOCK_TOKEN = 'mock-token';

const MOCK_SCRIPTS = {
  ok: `window.turnstile = {
    render(el, opts) { window.__tsOpts = opts; return 'w1'; },
    execute() { setTimeout(() => window.__tsOpts.callback('${MOCK_TOKEN}'), 0); },
  };`,
  error: `window.turnstile = {
    render(el, opts) { window.__tsOpts = opts; return 'w1'; },
    execute() { setTimeout(() => window.__tsOpts['error-callback'](), 0); },
  };`,
};

const ROUTES = [
  { path: '/en/contact/', form: 'direct-contact-form', success: 'contact-success', error: 'contact-error' },
  { path: '/en/consultation/', form: 'consultation-form', success: 'consultation-success', error: 'consultation-error', fileInput: 'consultation-files', fileList: 'consultation-file-list' },
];

const procs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
procs.push(spawn('python3', ['-m', 'http.server', String(SRV), '--directory', DIST], { stdio: 'ignore' }));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));

let ws;
const cleanup = () => {
  try { ws?.close(); } catch {}
  procs.forEach((p) => p.kill());
};

try {
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(100); }
  }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

  let nextId = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++nextId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });

  let mode = 'ok';
  const challengeRequests = [];
  const backendPosts = [];
  const onPaused = async ({ requestId, request }) => {
    if (request.url.startsWith(TURNSTILE_URL)) {
      challengeRequests.push(request.url);
      if (mode === 'blocked') return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      return send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }],
        body: Buffer.from(MOCK_SCRIPTS[mode]).toString('base64'),
      });
    }
    if (request.url.startsWith(BACKEND_URL)) {
      if (request.method === 'POST') backendPosts.push(request.postData || '');
      return send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }],
        body: Buffer.from('mock-ok').toString('base64'),
      });
    }
    return send('Fetch.continueRequest', { requestId });
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    } else if (m.method === 'Fetch.requestPaused') {
      onPaused(m.params).catch((error) => console.error('mock handler failed', error.message));
    }
  };

  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Fetch.enable', {
    patterns: [{ urlPattern: `${TURNSTILE_URL}*` }, { urlPattern: `${BACKEND_URL}/*` }],
  });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return `EXC:${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`;
    return r.result.value;
  };
  const waitFor = async (expression, timeoutMs = 5000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return true;
      await sleep(50);
    }
    return false;
  };
  const waitNode = async (predicate, timeoutMs = 5000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (predicate()) return true;
      await sleep(50);
    }
    return false;
  };
  const navigate = async (path) => {
    await send('Page.navigate', { url: `http://127.0.0.1:${SRV}${path}` });
  };
  const readyExpr = (form) => `document.readyState === 'complete' && document.getElementById('${form}')?.dataset.turnstileFormBound === 'true'`;
  const resetCounters = () => { challengeRequests.length = 0; backendPosts.length = 0; };

  const failures = [];
  const results = [];
  const check = (label, ok, detail = '') => {
    results.push({ label, ok });
    if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
  };

  for (const route of ROUTES) {
    const { path, form } = route;
    const submitButton = `document.getElementById('${form}').querySelector('button[type="submit"]')`;
    const fillRequired = `(() => {
      const f = document.getElementById('${form}');
      f.querySelectorAll('[required]').forEach((el) => {
        if (el.type === 'checkbox') el.checked = true;
        else if (el.type === 'email') el.value = 'visitor@example.com';
        else el.value = 'Visitor';
      });
      return true;
    })()`;

    // Scenario 1: preload on focus, mocked success, one challenge fetch, token posted to mocked backend.
    mode = 'ok';
    resetCounters();
    await navigate(path);
    check(`${path} ready`, await waitFor(readyExpr(form)));
    await sleep(300);
    check(`${path} no Turnstile fetch before interaction`, challengeRequests.length === 0, `got ${challengeRequests.length}`);
    await evaluate(`document.querySelector('#${form} input[name="name"]').focus()`);
    check(`${path} focus preloads Turnstile`, await waitNode(() => challengeRequests.length === 1));
    await evaluate(`document.querySelector('#${form} input[name="email"]').focus()`);
    await evaluate(`document.querySelector('#${form} input[name="name"]').focus()`);
    await sleep(200);
    check(`${path} Turnstile loaded once`, challengeRequests.length === 1, `got ${challengeRequests.length}`);
    await evaluate(fillRequired);
    if (route.fileInput) {
      await evaluate(`(() => {
        const input = document.getElementById('${route.fileInput}');
        const dt = new DataTransfer();
        dt.items.add(new File(['x'], 'plan.pdf', { type: 'application/pdf' }));
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
      })()`);
      const listText = await evaluate(`document.getElementById('${route.fileList}').textContent`);
      const listVisible = await evaluate(`!document.getElementById('${route.fileList}').hidden`);
      check(`${path} file list shows selected file`, listText === 'plan.pdf' && listVisible === true, listText);
    }

    await evaluate(`${submitButton}.click()`);
    check(`${path} submit posts once with mock token`, await waitNode(() => backendPosts.length === 1));
    check(`${path} posted token is mocked token`, backendPosts[0]?.includes(MOCK_TOKEN) === true, backendPosts[0]?.slice(0, 120));
    check(`${path} posted mode field`, /mode[^a-z]+(direct|consultation)/.test(backendPosts[0] || ''));
    check(`${path} still one Turnstile fetch`, challengeRequests.length === 1, `got ${challengeRequests.length}`);

    // Scenario 2: Turnstile reports an error; user is redirected with the mapped error and nothing posts.
    mode = 'error';
    resetCounters();
    await navigate(path);
    check(`${path} error-mode ready`, await waitFor(readyExpr(form)));
    await evaluate(fillRequired);
    await evaluate(`${submitButton}.click()`);
    check(`${path} error-callback redirects with turnstileFailed`, await waitFor(`location.search.includes('contact_error=turnstileFailed')`));
    check(`${path} error-callback posts nothing`, backendPosts.length === 0, `got ${backendPosts.length}`);
    await waitFor(`!document.getElementById('${route.error}').hidden`);
    const errorText = await evaluate(`document.getElementById('${route.error}').textContent`);
    check(`${path} error banner shown`, errorText.length > 0, errorText);

    // Scenario 3: Turnstile script blocked; previously a silent dead end, now surfaces turnstileFailed.
    mode = 'blocked';
    resetCounters();
    await navigate(path);
    check(`${path} blocked-mode ready`, await waitFor(readyExpr(form)));
    await evaluate(fillRequired);
    await evaluate(`${submitButton}.click()`);
    check(`${path} blocked script redirects with turnstileFailed`, await waitFor(`location.search.includes('contact_error=turnstileFailed')`));
    check(`${path} blocked script posts nothing`, backendPosts.length === 0, `got ${backendPosts.length}`);
    check(`${path} blocked script fetch attempted`, challengeRequests.length >= 1);

    // Scenario 4: success redirect hides the form and shows the status banner without loading Turnstile.
    mode = 'ok';
    resetCounters();
    await navigate(`${path}?contact_success=1`);
    check(`${path} success-mode ready`, await waitFor(readyExpr(form)));
    const successVisible = await evaluate(`!document.getElementById('${route.success}').hidden && document.getElementById('${form}').hidden`);
    check(`${path} success banner shown and form hidden`, successVisible === true);
    await evaluate(`document.querySelector('#${form} input[name="name"]').focus()`);
    await sleep(300);
    check(`${path} success page does not load Turnstile on focus`, challengeRequests.length === 0, `got ${challengeRequests.length}`);
  }

  const scriptTags = await evaluate(`document.querySelectorAll('script[src*="challenges.cloudflare.com"]').length`);
  check('no direct Turnstile script tag in markup', scriptTags === 0, `got ${scriptTags}`);

  console.log(`ran ${results.length} checks across ${ROUTES.length} routes`);
  console.log('FAILURES:', failures.length ? failures : 'none');
  process.exitCode = failures.length ? 1 : 0;
} finally {
  cleanup();
}
