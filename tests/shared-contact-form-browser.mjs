// Usage: PUBLIC_CONTACT_FORM_PREVIEW=1 bun run build && node tests/shared-contact-form-browser.mjs
// Uses a local static server and Chromium only. All entered values are fictional; no backend is contacted.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'shared-contact-form-browser');
const CDP_PORT = Number(process.env.CDP_PORT || 9341);
const HTTP_PORT = Number(process.env.PORT || 4403);
const ORIGIN = `http://127.0.0.1:${HTTP_PORT}`;
const routes = ['/es/contact/', '/ca/contact/', '/en/contact/'];
const procs = [];
let ws;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(OUT, { recursive: true });
procs.push(spawn('python3', ['-m', 'http.server', String(HTTP_PORT), '--directory', DIST], { stdio: 'ignore' }));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));
const cleanup = () => { try { ws?.close(); } catch {} procs.forEach((proc) => proc.kill()); };

try {
  let version;
  for (let i = 0; i < 100; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); break; } catch { await sleep(100); }
  }
  if (!version) throw new Error('Chromium CDP did not start');
  const target = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 0;
  const pending = new Map();
  const requests = [];
  const navigations = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    else if (message.method === 'Page.frameNavigated' && message.params.frame.parentId === undefined) navigations.push(message.params.frame.url);
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, timeout = 7000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try { if (await evaluate(expression)) return true; } catch {}
      await sleep(50);
    }
    return false;
  };
  const check = (name, condition, detail = '') => {
    if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ''}`);
    console.log(`PASS ${name}`);
  };
  const noJsRoute = async (route) => {
    requests.length = 0;
    navigations.length = 0;
    await send('Emulation.setScriptExecutionDisabled', { value: true });
    await send('Page.navigate', { url: `${ORIGIN}${route}` });
    await sleep(700);
    const tree = await send('Page.getFrameTree');
    check(`${route} no-JS page loaded`, tree.frameTree.frame.url === `${ORIGIN}${route}`, tree.frameTree.frame.url);
    const formNode = await evaluate(`(() => { const f=document.querySelector('[data-contact-preview]'); return f ? {disabled:f.querySelector('[data-contact-controls]').disabled, submitDisabled:f.querySelector('[data-contact-submit]').disabled, named:Array.from(f.querySelectorAll('[name]')).every((e)=>e.matches(':disabled')), policy:f.querySelector('a[href*="privacy-policy"]').getAttribute('href')} : null })()`);
    check(`${route} no-JS controls stay fail-closed`, formNode?.disabled && formNode.submitDisabled && formNode.named, JSON.stringify(formNode));
    await evaluate(`(() => { const f=document.querySelector('[data-contact-preview]'); f.querySelector('[name=name]').value='No JS Fictional Visitor'; f.querySelector('[name=email]').value='no-js@example.test'; return true; })()`);
    check(`${route} privacy link is localized`, formNode?.policy === `/${route.slice(1, 3)}/privacy-policy/`, formNode?.policy);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ENTER', code: 'Enter', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ENTER', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(250);
    const afterEnter = await send('Page.getFrameTree');
    check(`${route} Enter cannot navigate or leak values`, afterEnter.frameTree.frame.url === `${ORIGIN}${route}` && !navigations.some((url) => url.includes('?')) && !requests.some((url) => url.includes('?name=') || url.includes('No%20JS') || url.includes('no-js%40example.test')));
  };

  const normalRoute = async (route) => {
    requests.length = 0;
    await send('Emulation.setScriptExecutionDisabled', { value: false });
    await send('Page.navigate', { url: `${ORIGIN}${route}` });
    check(`${route} Alpine enables after binding`, await waitFor(`(() => { const f=document.querySelector('[data-contact-preview]'); return f && !f.querySelector('[data-contact-controls]').disabled && !f.querySelector('[data-contact-submit]').disabled })()`));
    const result = await evaluate(`(async () => {
      const f = document.querySelector('[data-contact-preview]');
      const email = f.querySelector('[name=email]');
      const name = f.querySelector('[name=name]');
      const website = f.querySelector('[name=website]');
      const privacy = f.querySelector('[name=privacy]');
      const service = f.querySelector('[name=services]');
      const stage = f.querySelector('[data-stage-option="first-space"]');
      const chips = stage.parentElement;
      const policy = f.querySelector('a[href*="privacy-policy"]').getAttribute('href');
      const newsletterLabel = f.querySelector('[data-newsletter-checkbox]').parentElement.textContent;
      const error = (field) => document.getElementById(field.getAttribute('aria-describedby'));
      const beforeOpacity = getComputedStyle(stage).opacity;
      stage.click();
      await new Promise(r=>setTimeout(r,20));
      const selectedOpacity = getComputedStyle(chips.querySelector('[aria-pressed="false"]')).opacity;
      stage.click();
      await new Promise(r=>setTimeout(r,20));
      const clearedOpacity = getComputedStyle(stage).opacity;
      stage.click();
      await new Promise(r=>setTimeout(r,20));
      const untouched = {email: email.getAttribute('aria-invalid'), emailError: error(email).hidden, privacy: privacy.getAttribute('aria-invalid')};
      f.querySelector('[data-contact-submit]').click();
      await new Promise(r=>setTimeout(r,80));
      const missing = {name:name.getAttribute('aria-invalid'), nameText:error(name).textContent, email:email.getAttribute('aria-invalid'), emailText:error(email).textContent, privacy:privacy.getAttribute('aria-invalid'), privacyText:error(privacy).textContent, focus:document.activeElement.name};
      name.value = '  '; name.dispatchEvent(new Event('input', {bubbles:true}));
      await new Promise(r=>setTimeout(r,20));
      const whitespaceName = {invalid:name.getAttribute('aria-invalid'), text:error(name).textContent};
      name.value = 'Sample Preview Visitor'; name.dispatchEvent(new Event('input', {bubbles:true}));
      email.value = 'not-an-email'; email.dispatchEvent(new Event('input', {bubbles:true}));
      website.value = 'ftp://malformed.example.test'; website.dispatchEvent(new Event('input', {bubbles:true}));
      service.checked = true; service.dispatchEvent(new Event('change', {bubbles:true}));
      f.querySelector('[data-newsletter-checkbox]').click();
      f.querySelector('[data-contact-submit]').click();
      await new Promise(r=>setTimeout(r,80));
      const invalid = {email: email.getAttribute('aria-invalid'), emailText: error(email).textContent, emailHidden: error(email).hidden, website: website.getAttribute('aria-invalid'), websiteText:error(website).textContent, privacy: privacy.getAttribute('aria-invalid'), privacyText:error(privacy).textContent, nameError:error(name).hidden, focus: document.activeElement.name, value:name.value, service:service.checked, stage: f.querySelector('[name=stage]').value, newsletter:f.querySelector('[name=newsletter_opt_in]').value, payload:f.querySelector('[data-contact-payload]').textContent};
      email.value = 'fictional@example.test'; email.dispatchEvent(new Event('input', {bubbles:true}));
      await new Promise(r=>setTimeout(r,20));
      website.value = 'https://fictional.example.test'; website.dispatchEvent(new Event('input', {bubbles:true}));
      await new Promise(r=>setTimeout(r,20));
      const corrected = {email: email.getAttribute('aria-invalid'), emailHidden:error(email).hidden, website:website.getAttribute('aria-invalid'), websiteHidden:error(website).hidden, privacy:privacy.checked, privacyInvalid:privacy.getAttribute('aria-invalid'), name:name.value, service:service.checked, stage:f.querySelector('[name=stage]').value, newsletter:f.querySelector('[name=newsletter_opt_in]').value};
      privacy.checked = true; privacy.dispatchEvent(new Event('change', {bubbles:true}));
      f.querySelector('[data-contact-submit]').click();
      await new Promise(r=>setTimeout(r,80));
      const payload = JSON.parse(f.querySelector('[data-contact-payload]').textContent);
      email.value = 'bad'; email.dispatchEvent(new Event('input', {bubbles:true}));
      const cleared = {hidden:f.querySelector('[data-contact-payload]').hidden, text:f.querySelector('[data-contact-payload]').textContent};
      return {beforeOpacity, selectedOpacity, clearedOpacity, untouched, missing, whitespaceName, invalid, corrected, payload, cleared, policy, newsletterLabel, noApi: performance.getEntriesByType('resource').every(e=>!e.name.includes('/api/contact'))};
    })()`);
    check(`${route} unselected stage chips remain undimmed`, result.beforeOpacity === '1' && result.selectedOpacity === '0.8' && result.clearedOpacity === '1', JSON.stringify([result.beforeOpacity, result.selectedOpacity]));
    check(`${route} untouched fields are not prematurely marked`, result.untouched.email === 'false' && result.untouched.emailError && result.untouched.privacy === 'false', JSON.stringify(result.untouched));
    check(`${route} required-field messages distinguish missing name, email, and privacy`, result.missing.name === 'true' && result.missing.nameText && result.missing.email === 'true' && result.missing.emailText && result.missing.privacy === 'true' && result.missing.privacyText && result.missing.focus === 'name', JSON.stringify(result.missing));
    check(`${route} whitespace-only name remains invalid`, result.whitespaceName.invalid === 'true' && result.whitespaceName.text === result.missing.nameText, JSON.stringify(result.whitespaceName));
    check(`${route} invalid fields are localized, associated, and focused`, result.invalid.email === 'true' && result.invalid.emailText && result.invalid.website === 'true' && result.invalid.websiteText && result.invalid.privacy === 'true' && result.invalid.privacyText && result.invalid.nameError && result.invalid.focus === 'email', JSON.stringify(result.invalid));
    check(`${route} validation preserves entries and selected state`, result.invalid.value === 'Sample Preview Visitor' && result.invalid.service && result.invalid.stage === 'first-space' && result.invalid.newsletter === 'true' && result.invalid.payload === '', JSON.stringify(result.invalid));
    check(`${route} correction clears only corrected errors and preserves privacy state`, result.corrected.email === 'false' && result.corrected.emailHidden && result.corrected.website === 'false' && result.corrected.websiteHidden && !result.corrected.privacy && result.corrected.privacyInvalid === 'true' && result.corrected.name === 'Sample Preview Visitor' && result.corrected.service && result.corrected.stage === 'first-space' && result.corrected.newsletter === 'true', JSON.stringify(result.corrected));
    check(`${route} local preview payload uses fictional values and no API request`, result.payload.name === 'Sample Preview Visitor' && result.payload.email === 'fictional@example.test' && result.payload.services.includes('spatial-branding') && result.payload.stage === 'first-space' && result.payload.privacyAccepted && result.payload.newsletterOptIn && result.noApi, JSON.stringify(result.payload));
    check(`${route} invalid resubmission clears stale payload`, result.cleared.hidden && result.cleared.text === '', JSON.stringify(result.cleared));
    check(`${route} privacy link is localized`, result.policy === `/${route.slice(1, 3)}/privacy-policy/`, result.policy);
    const noSubscriptionCopy = route.startsWith('/en/') ? result.newsletterLabel.includes('no subscription is created') : route.startsWith('/ca/') ? result.newsletterLabel.includes('no se’n crea cap subscripció') : result.newsletterLabel.includes('no se realiza ninguna suscripción');
    check(`${route} newsletter option is clearly preview-only`, noSubscriptionCopy, result.newsletterLabel);
    check(`${route} no contact endpoint was requested`, requests.every((url) => !url.includes('/api/contact')), requests.filter((url) => url.includes('/api/contact')).join(','));
  };

  for (const route of routes) await noJsRoute(route);
  for (const route of routes) await normalRoute(route);
  await send('Page.navigate', { url: `${ORIGIN}/en/contact/` });
  await waitFor(`document.querySelector('[data-contact-preview]')`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await sleep(250);
  const desktop = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(OUT, 'contact-desktop.png'), Buffer.from(desktop.data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(250);
  const mobile = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(OUT, 'contact-mobile.png'), Buffer.from(mobile.data, 'base64'));
  console.log(`Screenshots saved to ${OUT}/contact-{desktop,mobile}.png`);
  console.log(`Verified no-JS and initialized interactions on all ${routes.length} localized Contact routes.`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  cleanup();
}
