import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Usage: bun run build && node tests/inquiry-form-contract.mjs
// Env: CHROME (chromium binary), OUT (evidence dir), DIST (built site dir, default ROOT/dist).
// Safe by construction: CDP Fetch answers the Turnstile script and every backend request with mocks.
// Nothing reaches challenges.cloudflare.com or the backend, and the form POST is never sent to the network.
// Each captured request is checked against the backend's field allowlists (backend src/_lib/inquiry-contract.mjs).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'inquiry-form-contract');
const PORT = Number(process.env.CDP_PORT || 9471);
const SRV = Number(process.env.PORT || 4471);
const TURNSTILE_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
const BACKEND_ORIGIN = 'https://senshac-backend.estercobles.workers.dev';
const MOCK_TOKEN = 'mock-token';
const TURNSTILE_OK = `window.turnstile = {
  render(el, opts) { window.__tsOpts = opts; return 'w1'; },
  execute() { setTimeout(() => window.__tsOpts.callback('${MOCK_TOKEN}'), 0); },
};`;

// Field allowlists copied from the backend contract (src/_lib/inquiry-contract.mjs, origin/main).
const DIRECT_FIELDS = ['mode', 'name', 'company', 'email', 'phone', 'message', 'privacy', 'cf-turnstile-response'];
const CONSULTATION_FIELDS = ['mode', 'name', 'email', 'phone', 'company', 'message', 'files', 'privacy', 'cf-turnstile-response'];

const FORMS = [
  { mode: 'direct', form: 'direct-contact-form', success: 'contact-success', allowed: DIRECT_FIELDS, pagePath: (l) => `/${l}/contact/` },
  { mode: 'consultation', form: 'consultation-form', success: 'consultation-success', allowed: CONSULTATION_FIELDS, pagePath: (l) => `/${l}/consultation/`, file: true },
];
const LANGS = ['es', 'ca', 'en'];

// Minimal valid PDF (ASCII), so the backend signature check (%PDF-) would also pass.
const PDF_FIXTURE = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n';

const procs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(join(OUT, 'captured'), { recursive: true });
const fixturePdf = join(OUT, 'fixture-plan.pdf');
writeFileSync(fixturePdf, PDF_FIXTURE);

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(name);
};

const parseFieldNames = (contentType, body) => {
  if (contentType.startsWith('application/x-www-form-urlencoded')) return [...new URLSearchParams(body).keys()];
  if (contentType.startsWith('multipart/form-data')) return [...body.matchAll(/Content-Disposition: form-data; name="([^"]+)"/g)].map((m) => m[1]);
  return [];
};

procs.push(spawn('python3', ['-m', 'http.server', String(SRV), '--bind', '127.0.0.1', '--directory', DIST], { stdio: 'ignore' }));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));

let ws;
const cleanup = () => { try { ws?.close(); } catch {} procs.forEach((p) => p.kill()); };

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

  const backendRequests = [];
  let redirectTo = null;
  const onPaused = async ({ requestId, request, responseStatusCode }) => {
    if (request.url.startsWith(TURNSTILE_URL)) {
      return send('Fetch.fulfillRequest', {
        requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }],
        body: Buffer.from(TURNSTILE_OK).toString('base64'),
      });
    }
    if (request.url.startsWith(BACKEND_ORIGIN)) {
      const headers = request.headers || {};
      const contentType = headers['Content-Type'] || headers['content-type'] || '';
      backendRequests.push({ method: request.method, url: request.url, contentType, postData: request.postData || '' });
      // Mimic the backend contract: 303 back to the referring contact or consultation page with a success flag.
      return send('Fetch.fulfillRequest', {
        requestId, responseCode: 303,
        responseHeaders: [{ name: 'Location', value: redirectTo }, { name: 'Content-Type', value: 'text/plain' }],
        body: Buffer.from('').toString('base64'),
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: `${TURNSTILE_URL}*` }, { urlPattern: `${BACKEND_ORIGIN}/*` }, { urlPattern: `http://127.0.0.1:${SRV}/*`, requestStage: 'Request' }] });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) return `EXC:${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`;
    return r.result.value;
  };
  const waitFor = async (expression, timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await evaluate(expression) === true) return true;
      await sleep(60);
    }
    return false;
  };
  const waitNode = async (predicate, timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) { if (predicate()) return true; await sleep(60); }
    return false;
  };
  const navigate = (path) => send('Page.navigate', { url: `http://127.0.0.1:${SRV}${path}` });
  const readyExpr = (form) => `document.readyState === 'complete' && document.getElementById('${form}')?.dataset.turnstileFormBound === 'true'`;

  for (const lang of LANGS) {
    for (const spec of FORMS) {
      const label = `${lang} ${spec.mode}`;
      const pagePath = spec.pagePath(lang);
      if (!existsSync(join(DIST, pagePath, 'index.html'))) { check(`${label} page built`, false, pagePath); continue; }

      if (spec.mode === 'direct') {
        await navigate(pagePath);
        check(`${label} uses the fail-closed shared preview`, await waitFor(`!!document.querySelector('[data-contact-preview]') && !document.getElementById('direct-contact-form')`));
        continue;
      }
      backendRequests.length = 0;
      redirectTo = `http://127.0.0.1:${SRV}${pagePath}?contact_success=1`;
      await navigate(pagePath);
      check(`${label} form ready`, await waitFor(readyExpr(spec.form)));

      const fill = (name, value) => evaluate(`(() => { const el = document.querySelector('#${spec.form} [name="${name}"]'); if (!el) return 'missing'; el.value = ${JSON.stringify(value)}; return 'ok'; })()`);
      await fill('name', 'Fixture Name');
      await fill('email', 'fixture@example.com');
      await fill('message', 'Fixture message for the contract test.');
      await evaluate(`(() => { const c = document.querySelector('#${spec.form} [name="privacy"]'); c.checked = true; return true; })()`);
      if (spec.file) {
        const doc = await send('DOM.getDocument', { depth: -1 });
        const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: `#${spec.form} input[type="file"]` });
        await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [fixturePdf] });
      }

      await evaluate(`document.getElementById('${spec.form}').requestSubmit()`);
      const captured = await waitNode(() => backendRequests.length >= 1);
      check(`${label} one backend POST captured`, captured && backendRequests.length === 1, `got ${backendRequests.length}`);
      const req = backendRequests[0];
      if (!req) continue;

      const expectedUrl = `${BACKEND_ORIGIN}/${lang}/api/contact`;
      check(`${label} method is POST`, req.method === 'POST', req.method);
      check(`${label} URL is locale route`, req.url === expectedUrl, req.url);
      const expectedType = spec.file ? 'multipart/form-data' : 'application/x-www-form-urlencoded';
      check(`${label} content type`, req.contentType.startsWith(expectedType), req.contentType);

      const names = parseFieldNames(req.contentType, req.postData);
      const unknown = names.filter((n) => !spec.allowed.includes(n));
      check(`${label} no fields outside backend allowlist`, unknown.length === 0, unknown.join(', ') || 'none');
      for (const required of ['mode', 'name', 'email', 'message', 'privacy', 'cf-turnstile-response']) {
        check(`${label} sends ${required}`, names.includes(required));
      }
      check(`${label} mode value is ${spec.mode}`, new RegExp(`name="mode"\\s*\\r?\\n\\r?\\n${spec.mode}`).test(req.postData) || new URLSearchParams(req.postData).get('mode') === spec.mode);
      check(`${label} Turnstile token is posted`, req.postData.includes(MOCK_TOKEN));
      if (spec.file) check(`${label} attachment part present`, /name="files"; filename="fixture-plan\.pdf"/.test(req.postData));

      // The 303 redirect must land on the page with the success flag, and the success state must show.
      check(`${label} redirected to success page`, await waitFor(`location.search.includes('contact_success=1')`));
      check(`${label} success state shown`, await waitFor(`document.getElementById('${spec.success}')?.hidden === false`));

      writeFileSync(join(OUT, 'captured', `${lang}-${spec.mode}.json`), JSON.stringify({
        method: req.method, url: req.url, contentType: req.contentType, fieldNames: names, postData: req.postData,
      }, null, 2));
    }
  }

  console.log(failures.length ? `FAILURES: ${failures.length}` : 'FAILURES: none');
  console.log(`evidence: ${OUT}/captured`);
  cleanup();
  process.exit(failures.length ? 1 : 0);
} catch (error) {
  console.error(error);
  cleanup();
  process.exit(1);
}
