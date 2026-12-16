// Local-only E2E. Usage: BACKEND_REPO=/path/to/senshac-backend BACKEND_COMMIT=2af2131 node tests/contact-contract-e2e.mjs
// Archives the requested backend commit, imports its localized handlers directly, and never edits the backend checkout.
// A same-origin local proxy lets the preview UI talk to the fixture; external HTTP is blocked by the local mail sink.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_REPO = process.env.BACKEND_REPO || '/workspace/NacoSolutions/senshac-backend/main';
const BACKEND_COMMIT = process.env.BACKEND_COMMIT || '2af21313f320bf7517e090fb69f67fa5e145d36b';
const BACKEND_PREFIX = '2af2131';
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const cacheRoot = join(homedir(), '.cache');
mkdirSync(cacheRoot, { recursive: true });
const snapshot = mkdtempSync(join(cacheRoot, 'senshac-contact-contract-'));
const children = [];
let browserWs;
let backendProxy;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const logs = [];
const captures = [];
const deliveries = [];
const transportCalls = [];
const localResponses = [];
const fakeEnv = {
  ALLOW_UNVERIFIED_TURNSTILE: 'true',
  GOOGLE_CLIENT_ID: 'local-test-client-id',
  GOOGLE_CLIENT_SECRET: 'local-test-client-secret',
  GOOGLE_REFRESH_TOKEN: 'local-test-refresh-token',
  CONTACT_EMAIL: 'local-sink@example.test',
};

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function start(command, args, options = {}) {
  const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  children.push(proc);
  proc.stdout?.on('data', (data) => logs.push(data.toString()));
  proc.stderr?.on('data', (data) => logs.push(data.toString()));
  return proc;
}

async function listen(server) {
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  return server.address().port;
}

async function waitHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await globalThis.fetch(url, { redirect: 'manual' });
      if (response.status < 500) return response;
    } catch {}
    await sleep(100);
  }
  throw new Error(`Local server did not become ready: ${url}`);
}

function sendCdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sendCdp.id;
    sendCdp.pending.set(id, { resolve, reject });
    browserWs.send(JSON.stringify({ id, method, params }));
  });
}
sendCdp.id = 0;
sendCdp.pending = new Map();

async function collectBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function decodeMail(raw) {
  const base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(base64, 'base64').toString('utf8');
}

try {
  const actualCommit = execFileSync('git', ['rev-parse', '--verify', `${BACKEND_COMMIT}^{commit}`], { cwd: BACKEND_REPO, encoding: 'utf8' }).trim();
  assert.ok(actualCommit.startsWith(BACKEND_PREFIX), `Expected backend PR commit ${BACKEND_PREFIX}, got ${actualCommit}`);
  const archive = execFileSync('git', ['archive', '--format=tar', actualCommit], { cwd: BACKEND_REPO, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-', '-C', snapshot], { input: archive });
  // The backend snapshot has no package manifest; mark only this disposable archive as ESM for Node's module loader.
  writeFileSync(join(snapshot, 'package.json'), JSON.stringify({ type: 'module' }));
  const sourceIndex = readFileSync(join(snapshot, 'src/index.js'), 'utf8');
  const corsBlock = sourceIndex.match(/const corsOrigins\s*=\s*new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(corsBlock, 'Could not find the Worker CORS allowlist in the archived source');
  const corsOrigins = [...corsBlock[1].matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]);
  assert.ok(corsOrigins.every((origin) => origin.startsWith('https://')), `Unexpected non-HTTPS CORS origin: ${corsOrigins.join(', ')}`);
  const handlers = new Map();
  for (const lang of ['es', 'ca', 'en']) {
    const moduleUrl = pathToFileURL(join(snapshot, `src/${lang}/api/contact.js`)).href;
    handlers.set(lang, await import(moduleUrl));
  }

  const realFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return realFetch(input, init);
    transportCalls.push(url.href);
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(init.body);
      assert.equal(form.get('client_id'), fakeEnv.GOOGLE_CLIENT_ID);
      assert.equal(form.get('client_secret'), fakeEnv.GOOGLE_CLIENT_SECRET);
      assert.equal(form.get('refresh_token'), fakeEnv.GOOGLE_REFRESH_TOKEN);
      assert.equal(form.get('grant_type'), 'refresh_token');
      return Response.json({ access_token: 'local-test-access-token' });
    }
    if (url.href === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
      const body = JSON.parse(init.body);
      deliveries.push(decodeMail(body.raw));
      return Response.json({ id: `local-sink-${deliveries.length}` });
    }
    throw new Error(`Blocked unexpected external network request: ${url.href}`);
  };

  const astroPort = await freePort();
  const astro = start('bun', ['run', 'dev', '--host', '127.0.0.1', '--port', String(astroPort), '--strictPort'], {
    cwd: ROOT,
    env: { ...process.env, PUBLIC_CONTACT_FORM_PREVIEW: '1' },
  });
  await waitHttp(`http://127.0.0.1:${astroPort}/es/about/`);
  if (astro.exitCode !== null) throw new Error(`Astro dev exited early (${astro.exitCode})`);

  const proxy = createHttpServer(async (incoming, outgoing) => {
    const match = incoming.url?.match(/^\/(es|ca|en)\/contact\/?(?:\?.*)?$/);
    if (match && incoming.method === 'POST') {
      try {
        const lang = match[1];
        const body = await collectBody(incoming);
        const headers = new Headers();
        for (const [name, value] of Object.entries(incoming.headers)) {
          if (typeof value === 'string' && !['host', 'connection'].includes(name.toLowerCase())) headers.set(name, value);
        }
        const request = new Request(`http://127.0.0.1:${proxyPort}${incoming.url}`, { method: 'POST', headers, body });
        const contentType = request.headers.get('content-type') || '';
        const fields = await request.clone().formData();
        const wire = {
          lang,
          contentType,
          origin: request.headers.get('origin'),
          mode: fields.get('mode'),
          name: fields.get('name'),
          email: fields.get('email'),
          website: fields.get('website'),
          message: fields.get('message'),
          privacy: fields.get('privacy'),
          services: fields.getAll('services'),
          stage: fields.get('stage'),
          newsletterOptIn: fields.get('newsletter_opt_in'),
          turnstile: fields.get('cf-turnstile-response'),
        };
        captures.push(wire);
        const handler = handlers.get(lang);
        const response = await handler.onRequestPost({ request, params: { lang }, env: fakeEnv });
        const location = response.headers.get('location');
        localResponses.push({ lang, status: response.status, location, cors: response.headers.get('access-control-allow-origin') });
        outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        outgoing.end(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
      } catch (error) {
        outgoing.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        outgoing.end(error instanceof Error ? error.message : String(error));
      }
      return;
    }
    const upstream = httpRequest({ hostname: '127.0.0.1', port: astroPort, method: incoming.method, path: incoming.url, headers: { ...incoming.headers, host: `127.0.0.1:${astroPort}` } }, (response) => {
      outgoing.writeHead(response.statusCode || 502, response.headers);
      response.pipe(outgoing);
    });
    upstream.on('error', (error) => { outgoing.writeHead(502); outgoing.end(error.message); });
    incoming.pipe(upstream);
  });
  const proxyPort = await listen(proxy);
  backendProxy = proxy;
  const origin = `http://127.0.0.1:${proxyPort}`;
  await waitHttp(`${origin}/es/about/`);

  const cdpPort = await freePort();
  const profile = join(snapshot, 'chromium-profile');
  mkdirSync(profile);
  start(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`, 'about:blank']);
  let version;
  for (let i = 0; i < 100; i++) {
    try { version = await (await realFetch(`http://127.0.0.1:${cdpPort}/json/version`)).json(); break; } catch { await sleep(100); }
  }
  if (!version) throw new Error('Chromium CDP did not start');
  const target = await (await realFetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
  browserWs = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { browserWs.onopen = resolve; browserWs.onerror = reject; });
  browserWs.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !sendCdp.pending.has(message.id)) return;
    const { resolve, reject } = sendCdp.pending.get(message.id);
    sendCdp.pending.delete(message.id);
    message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
  };
  await sendCdp('Page.enable');
  await sendCdp('Runtime.enable');
  await sendCdp('Network.enable');
  await sendCdp('Network.setBlockedURLs', { urls: ['https://*'] });
  const evaluate = async (expression) => {
    const result = await sendCdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 10000) => {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      try { if (await evaluate(expression)) return true; } catch {}
      await sleep(50);
    }
    return false;
  };

  const scenarios = [
    { page: '/es/about/', lang: 'es', services: ['spatial-branding', 'lighting'], stageClicks: ['first-space', 'growth', 'growth'], stage: '', newsletter: 'true' },
    { page: '/es/contact/', lang: 'es', services: [], stageClicks: ['first-space', 'growth'], stage: 'growth', newsletter: 'false' },
    { page: '/ca/about/', lang: 'ca', services: ['visual-impact'], stageClicks: ['validating-location'], stage: 'validating-location', newsletter: 'omit' },
    { page: '/ca/contact/', lang: 'ca', services: ['materials-finishes', 'furniture'], stageClicks: ['first-space', 'first-space'], stage: '', newsletter: 'false' },
    { page: '/en/about/', lang: 'en', services: ['layout-flows', 'lighting'], stageClicks: ['growth'], stage: 'growth', newsletter: 'true' },
    { page: '/en/contact/', lang: 'en', services: [], stageClicks: [], stage: '', newsletter: 'omit' },
  ];
  const testInstall = `(() => {
    window.__contractReplies = [];
    document.addEventListener('submit', (event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || !form.matches('[data-contact-preview]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const source = new FormData(form);
      const body = new FormData();
      body.set('mode', 'direct');
      for (const name of ['name', 'email', 'website', 'phone', 'message']) {
        const value = source.get(name);
        if (value !== null && value !== '') body.set(name, value);
      }
      if (source.get('privacy') === 'accepted') body.set('privacy', 'accepted');
      for (const service of source.getAll('services')) body.append('services', service);
      const stage = String(source.get('stage') || '').trim();
      if (stage) body.set('stage', stage);
      if (!window.__omitNewsletter) body.set('newsletter_opt_in', String(source.get('newsletter_opt_in') || 'false'));
      body.set('cf-turnstile-response', 'local-test-turnstile-token');
      fetch('/' + location.pathname.split('/')[1] + '/contact', { method: 'POST', body })
        .then((response) => window.__contractReplies.push({ status: response.status, redirected: response.redirected, url: response.url, type: response.type }))
        .catch((error) => window.__contractReplies.push({ error: String(error) }));
    }, true);
  })()`;

  for (const [index, scenario] of scenarios.entries()) {
    await sendCdp('Page.navigate', { url: `${origin}${scenario.page}` });
    assert.ok(await waitFor(`(() => { const f=document.querySelector('[data-contact-preview]'); return f && !f.querySelector('[data-contact-controls]').disabled && !f.querySelector('[data-contact-submit]').disabled })()`), `${scenario.page} preview form did not initialize`);
    const liveForms = await evaluate(`({ direct: !!document.getElementById('direct-contact-form'), consultation: !!document.getElementById('consultation-form') })`);
    assert.deepEqual(liveForms, { direct: false, consultation: false }, `${scenario.page} no-send preview exposed a live production form`);
    await evaluate(testInstall);
    const website = `https://fixture-${scenario.lang}-${scenario.page.includes('/about/') ? 'about' : 'contact'}.example.test`;
    const email = `fictional-${scenario.lang}-${scenario.page.includes('/about/') ? 'about' : 'contact'}@example.test`;
    const setup = `(async () => {
      const scenario = ${JSON.stringify(scenario)};
      const f = document.querySelector('[data-contact-preview]');
      window.__omitNewsletter = scenario.newsletter === 'omit';
      const field = (name) => f.querySelector('[name="' + name + '"]');
      field('name').value = 'Local E2E Visitor'; field('name').dispatchEvent(new Event('input', {bubbles:true}));
      field('email').value = ${JSON.stringify(email)}; field('email').dispatchEvent(new Event('input', {bubbles:true}));
      field('website').value = ${JSON.stringify(website)}; field('website').dispatchEvent(new Event('input', {bubbles:true}));
      field('privacy').checked = true; field('privacy').dispatchEvent(new Event('change', {bubbles:true}));
      for (const service of scenario.services) { const input = f.querySelector('[name="services"][value="' + service + '"]'); input.checked = true; input.dispatchEvent(new Event('change', {bubbles:true})); }
      for (const value of scenario.stageClicks) f.querySelector('[data-stage-option="' + value + '"]').click();
      if (scenario.newsletter === 'true') f.querySelector('[data-newsletter-checkbox]').click();
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { stage: field('stage').value, services: Array.from(f.querySelectorAll('[name="services"]:checked')).map((input) => input.value), privacy: field('privacy').checked, newsletter: field('newsletter_opt_in').value };
    })()`;
    const uiState = await evaluate(setup);
    assert.equal(uiState.stage, scenario.stage, `${scenario.page} stage selection/switch/clear mismatch`);
    assert.deepEqual(uiState.services, scenario.services, `${scenario.page} services mismatch`);
    assert.equal(uiState.privacy, true, `${scenario.page} privacy not selected`);
    assert.equal(uiState.newsletter, scenario.newsletter === 'true' ? 'true' : 'false');
    await evaluate(`document.querySelector('[data-contact-submit]').click()`);
    assert.ok(await waitFor('window.__contractReplies?.length === 1'), `${scenario.page} local backend request did not complete`);
    const reply = await evaluate('window.__contractReplies[0]');
    assert.equal(reply.error, undefined, `${scenario.page} local backend error: ${reply.error || ''}`);
    assert.equal(reply.status, 200, `${scenario.page} local backend final response failed: ${JSON.stringify(reply)}`);
    assert.equal(reply.redirected, true, `${scenario.page} did not follow the handler's success redirect: ${JSON.stringify(reply)}`);
    const localResponse = localResponses.at(-1);
    assert.equal(localResponse.status, 303, `${scenario.page} expected the localized handler's 303 success redirect`);
    assert.match(localResponse.location || '', /contact_success=1/, `${scenario.page} handler did not return success: ${localResponse.location}`);

    const wire = captures.at(-1);
    assert.equal(wire.lang, scenario.lang);
    assert.match(wire.contentType, /^multipart\/form-data; boundary=/);
    assert.equal(wire.origin, origin);
    assert.equal(wire.mode, 'direct');
    assert.equal(wire.name, 'Local E2E Visitor');
    assert.equal(wire.email, email);
    assert.equal(wire.website, website);
    assert.equal(wire.message, null, 'optional message should be omitted in this scenario');
    assert.equal(wire.privacy, 'accepted');
    assert.deepEqual(wire.services, scenario.services);
    assert.equal(wire.stage || '', scenario.stage);
    assert.equal(wire.newsletterOptIn, scenario.newsletter === 'omit' ? null : scenario.newsletter);
    assert.equal(wire.turnstile, 'local-test-turnstile-token');

    const mail = deliveries.at(-1);
    for (const expected of [
      'Name: Local E2E Visitor', `Email: ${email}`, `Website: ${website}`,
      `Services: ${scenario.services.length ? scenario.services.join(', ') : 'Not provided'}`,
      `Stage: ${scenario.stage || 'Not provided'}`, 'Message: Not provided',
      'Privacy accepted: Yes', `Newsletter opt-in: ${scenario.newsletter === 'true' ? 'Yes' : 'No'}`,
      '(recorded with inquiry only; no mailing-list subscription is performed)', `Language: ${scenario.lang}`,
    ]) assert.ok(mail.includes(expected), `${scenario.page} delivered message missing ${expected}\n${mail}`);
    console.log(`PASS ${scenario.page} -> /${scenario.lang}/contact: multipart contract and mock delivery verified`);
  }

  await sendCdp('Page.navigate', { url: `${origin}/en/consultation/` });
  assert.ok(await waitFor(`document.querySelector('[data-contact-preview]')`), 'consultation no-send preview form did not initialize');
  const consultationForms = await evaluate(`({ direct: !!document.getElementById('direct-contact-form'), consultation: !!document.getElementById('consultation-form'), preview: !!document.querySelector('[data-contact-preview]') })`);
  assert.deepEqual(consultationForms, { direct: false, consultation: false, preview: true }, 'local preview must not expose production submission forms on consultation');
  console.log('PASS /en/consultation/ uses the no-send preview and exposes no production form.');

  assert.equal(captures.length, scenarios.length);
  assert.equal(deliveries.length, scenarios.length);
  assert.equal(transportCalls.length, scenarios.length * 2, 'only mocked OAuth and Gmail calls should occur');
  assert.ok(transportCalls.every((url) => url === 'https://oauth2.googleapis.com/token' || url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'));
  assert.ok(localResponses.every((response) => response.status === 303 && response.cors === null), 'local same-origin fixture must not add CORS headers');
  assert.ok(corsOrigins.every((origin) => !origin.includes('127.0.0.1') && !origin.includes('localhost')));
  console.log(`PASS ${scenarios.length} localized handler deliveries captured by a local Gmail sink; no external network calls were permitted.`);
  console.log(`CORS allowlist remains HTTPS-only (${corsOrigins.join(', ')}); this test used a same-origin local proxy, not cross-origin browser CORS.`);
  console.log('Turnstile verification was bypassed only in the isolated fixture via ALLOW_UNVERIFIED_TURNSTILE=true; real Turnstile was not exercised.');
} catch (error) {
  console.error(error);
  if (logs.length) console.error('\nLocal process output:\n' + logs.join(''));
  process.exitCode = 1;
} finally {
  try { browserWs?.close(); } catch {}
  try { backendProxy?.close(); } catch {}
  for (const child of children) child.kill();
  rmSync(snapshot, { recursive: true, force: true });
}
