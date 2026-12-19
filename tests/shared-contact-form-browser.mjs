// Usage: PUBLIC_CONTACT_FORM_PREVIEW=1 bun run build && node tests/shared-contact-form-browser.mjs
// Uses a local static server and Chromium only. All entered values are fictional; no backend is contacted.
import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const browserMode = process.env.CONTACT_FORM_BROWSER_MODE || 'preview';
const liveMode = browserMode === 'live';
const missingKeyMode = browserMode === 'missing-key';
const DIST = process.env.DIST || join(ROOT, 'dist');
const CHROME = process.env.CHROME || '/usr/bin/chromium';
const OUT = process.env.OUT || join(tmpdir(), 'shared-contact-form-browser');
const CDP_PORT = Number(process.env.CDP_PORT || 9341);
const HTTP_PORT = Number(process.env.PORT || 4403);
const STATIC_PORT = Number(process.env.STATIC_PORT || HTTP_PORT + 100);
const mockPosts = [];
let localServer;
const ORIGIN = `http://127.0.0.1:${HTTP_PORT}`;
const routes = ['/es/contact/', '/ca/contact/', '/en/contact/'];
const procs = [];
let ws;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(OUT, { recursive: true });
procs.push(spawn('python3', ['-m', 'http.server', String(STATIC_PORT), '--directory', DIST], { stdio: 'ignore' }));
localServer = createServer(async (incoming, outgoing) => {
  const mockMatch = incoming.url?.match(/^\/mock-contact\/(es|ca|en)\?result=(success|error)$/);
  if (incoming.method === 'POST' && mockMatch) {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
      const request = new Request(`${ORIGIN}${incoming.url}`, { method: 'POST', headers: incoming.headers, body: Buffer.concat(chunks) });
      const fields = Array.from(await request.formData(), ([key, value]) => [key, String(value)]);
      mockPosts.push({ lang: mockMatch[1], fields });
      const returnPath = `/${mockMatch[1]}/contact/?contact_${mockMatch[2] === 'success' ? 'success=1' : 'error=invalidEmail'}`;
      outgoing.writeHead(303, { Location: returnPath });
      outgoing.end();
    } catch {
      outgoing.writeHead(400);
      outgoing.end();
    }
    return;
  }
  const upstream = httpRequest({ hostname: '127.0.0.1', port: STATIC_PORT, method: incoming.method, path: incoming.url, headers: incoming.headers }, (response) => {
    outgoing.writeHead(response.statusCode || 502, response.headers);
    response.pipe(outgoing);
  });
  upstream.on('error', () => { outgoing.writeHead(502); outgoing.end(); });
  incoming.pipe(upstream);
});
await new Promise((resolve, reject) => localServer.listen(HTTP_PORT, '127.0.0.1', resolve).once('error', reject));
procs.push(spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${OUT}/profile`, 'about:blank'], { stdio: 'ignore' }));
const cleanup = () => { try { ws?.close(); } catch {} localServer?.close(); procs.forEach((proc) => proc.kill()); };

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
    if (liveMode || missingKeyMode) {
      const html = readFileSync(join(DIST, route.slice(1), 'index.html'), 'utf8');
      if (liveMode) check(`${route} live no-JS markup keeps all controls fail-closed`, /<form[^>]*data-shared-contact-live[^>]*>[\s\S]*?<fieldset disabled[^>]*>[\s\S]*?<button[^>]*type="submit" disabled/.test(html));
      else check(`${route} no-key mode renders unavailable notice with no form`, html.includes('shared-contact__notice') && !html.includes('data-shared-contact-live') && !html.includes('data-contact-preview'));
      await send('Emulation.setScriptExecutionDisabled', { value: false });
      return;
    }
    const formSelector = liveMode ? '[data-shared-contact-live]' : '[data-contact-preview]';
    const formNode = await evaluate(`(() => { const f=document.querySelector(${JSON.stringify(formSelector)}); return f ? {disabled:f.querySelector('[data-contact-controls]').disabled, submitDisabled:f.querySelector('[data-contact-submit]').disabled, named:Array.from(f.querySelectorAll('[name]')).every((e)=>e.matches(':disabled')), policy:f.querySelector('a[href*="privacy-policy"]')?.getAttribute('href')} : null })()`);
    if (missingKeyMode) {
      const unavailable = await evaluate(`!!document.querySelector('[data-shared-contact-live]') === false && !!document.querySelector('[data-contact-preview]') === false && !!document.querySelector('.shared-contact__notice')`);
      check(`${route} no-key mode renders unavailable notice with no form`, unavailable);
      await send('Emulation.setScriptExecutionDisabled', { value: false });
      return;
    }
    check(`${route} no-JS controls stay fail-closed`, formNode?.disabled && formNode.submitDisabled && formNode.named, JSON.stringify({formNode,formSelector}));
    await evaluate(`(() => { const f=document.querySelector(${JSON.stringify(formSelector)}); f.querySelector('[name=name]').value='No JS Fictional Visitor'; f.querySelector('[name=email]').value='no-js@example.test'; return true; })()`);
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
    if (missingKeyMode) {
      await waitFor(`document.querySelector('.shared-contact__notice')`);
      check(`${route} missing-key mode has localized unavailable notice`, await evaluate(`!!document.querySelector('.shared-contact__notice') && !document.querySelector('[data-shared-contact-live]')`));
      return;
    }
    const formSelector = liveMode ? '[data-shared-contact-live]' : '[data-contact-preview]';
    const enabled = await waitFor(`(() => { const f=document.querySelector(${JSON.stringify(formSelector)}); return f && !f.querySelector('[data-contact-controls]').disabled && !f.querySelector('[data-contact-submit]').disabled })()`);
    check(`${route} Alpine enables after binding`, enabled, JSON.stringify(await evaluate(`(() => {const f=document.querySelector(${JSON.stringify(formSelector)});return {url:location.href,found:!!f,shared:!!document.querySelector('.shared-contact'),formCount:document.forms.length,formHtml:document.forms[0]?.outerHTML.slice(0,200),body:document.body.innerText.slice(0,120),controls:f?.querySelector('[data-contact-controls]')?.disabled,submit:f?.querySelector('[data-contact-submit]')?.disabled,alpine:!!window.Alpine}})()`)));
    if (liveMode) {
      const live = await evaluate(`(async () => {
        const f=document.querySelector('[data-shared-contact-live]');
        const action=f.action, method=f.method, enctype=f.enctype;
        window.__tsExecutions=0; window.turnstile={render:()=>1,execute:()=>window.__tsExecutions++,reset:()=>{}};
        const email=f.querySelector('[name=email]'), name=f.querySelector('[name=name]'), privacy=f.querySelector('[name=privacy]');
        const services=[...f.querySelectorAll('[name=services]')];
        const stageOne=f.querySelector('[data-stage-option="first-space"]');
        const stageTwo=f.querySelector('[data-stage-option="growth"]');
        const errors=field=>document.getElementById(field.getAttribute('aria-describedby'));
        stageOne.click(); stageTwo.click(); stageTwo.click();
        services[1].checked=true; services[6].checked=true;
        f.querySelector('[data-newsletter-checkbox]').click();
        f.querySelector('[data-contact-submit]').click(); await new Promise(r=>setTimeout(r,80));
        const invalid={focus:document.activeElement.name,nameInvalid:name.getAttribute('aria-invalid'),emailInvalid:email.getAttribute('aria-invalid'),privacyInvalid:privacy.getAttribute('aria-invalid'),nameError:errors(name).textContent,challengeExecutions:window.__tsExecutions};
        const selectedServices=services.filter(x=>x.checked).map(x=>x.value);
        name.value='Local Test Visitor'; name.dispatchEvent(new Event('input',{bubbles:true}));
        email.value='visitor@example.test'; email.dispatchEvent(new Event('input',{bubbles:true}));
        privacy.checked=true; privacy.dispatchEvent(new Event('change',{bubbles:true}));
        f.querySelector('[name=cf-turnstile-response]').value='local-test-turnstile-token';
        await new Promise(r=>setTimeout(r,30));
        const corrected={name:name.getAttribute('aria-invalid'),email:email.getAttribute('aria-invalid'),privacy:privacy.getAttribute('aria-invalid'),nameError:errors(name).hidden,emailError:errors(email).hidden};
        f.action=location.origin+'/mock-contact/'+location.pathname.split('/')[1]+'?result=error';
        sessionStorage.setItem('__sharedContactTest',JSON.stringify({action,method,enctype,invalid,corrected,selectedServices}));
        f.requestSubmit();
      })()`);
      check(`${route} live form uses dev multipart POST`, await evaluate(`(() => {const f=document.querySelector('[data-shared-contact-live]');return f.method === 'post' && f.enctype === 'multipart/form-data'})()`), `configured action for ${route.slice(1,3)} is dev-only`);
      check(`${route} live validation retains selections and focuses required fields`, await waitFor(`location.search.includes('contact_error=invalidEmail')`));
      const validation = await evaluate(`JSON.parse(sessionStorage.getItem('__sharedContactTest'))`);
      check(`${route} live action is the localized dev endpoint only`, validation.action === `https://dev.api.senshac.com/${route.slice(1,3)}/contact` && validation.method === 'post' && validation.enctype === 'multipart/form-data');
      check(`${route} live validation focuses and retains selections`, validation.invalid.nameInvalid === 'true' && validation.invalid.emailInvalid === 'true' && validation.invalid.privacyInvalid === 'true' && validation.invalid.focus === 'name' && validation.invalid.challengeExecutions === 0 && validation.selectedServices.length === 2, JSON.stringify(validation.invalid));
      check(`${route} live correction clears required-field errors`, validation.corrected.name === 'false' && validation.corrected.email === 'false' && validation.corrected.privacy === 'false' && validation.corrected.nameError && validation.corrected.emailError, JSON.stringify(validation.corrected));
      check(`${route} local same-origin mock receives multipart and returns error redirect`, mockPosts.length >= 1 && mockPosts.at(-1).lang === route.slice(1,3));
      const errorWire = mockPosts.at(-1).fields;
      const errorKeys = errorWire.map(([key])=>key);
      check(`${route} mock receives exact direct multipart fields with repeated service values`, JSON.stringify(errorKeys) === JSON.stringify(['mode','cf-turnstile-response','services','services','stage','name','email','company','website','phone','message','privacy','newsletter_opt_in']) && errorWire[0][1] === 'direct' && errorWire[1][1] === 'local-test-turnstile-token' && errorWire[2][1] === 'layout-flows' && errorWire[3][1] === 'lighting' && errorWire[4][1] === '' && errorWire[5][1] === 'Local Test Visitor' && errorWire[6][1] === 'visitor@example.test' && errorWire.slice(7,11).every(([,value])=>value === '') && errorWire[11][1] === 'accepted' && errorWire[12][1] === 'true', errorKeys.join(','));
      check(`${route} mock backend error renders localized status with no PII URL`, await evaluate(`(() => {const e=document.querySelector('[data-contact-response]');return e && !e.hidden && e.textContent.trim().length>0 && location.search === '?contact_error=invalidEmail'})()`));

      await send('Page.navigate', { url: `${ORIGIN}${route}` });
      check(`${route} form is ready for second mock submission`, await waitFor(`(() => {const f=document.querySelector('[data-shared-contact-live]');return f && !f.querySelector('[data-contact-controls]').disabled})()`));
      await evaluate(`(async () => {
        const f=document.querySelector('[data-shared-contact-live]');
        window.turnstile={render:()=>1,execute:()=>{},reset:()=>{}};
        f.querySelector('[name=name]').value='Local Test Visitor';
        f.querySelector('[name=email]').value='visitor@example.test';
        f.querySelector('[name=privacy]').checked=true;
        f.querySelector('[name=cf-turnstile-response]').value='local-test-turnstile-token';
        f.querySelector('[data-stage-option="first-space"]').click();
        await new Promise(r=>setTimeout(r,30));
        f.action=location.origin+'/mock-contact/'+location.pathname.split('/')[1]+'?result=success';
        f.requestSubmit();
      })()`);
      check(`${route} local mock success redirect replaces the form`, await waitFor(`(() => {const s=document.querySelector('[data-contact-success]');return s && !s.hidden && document.querySelector('[data-shared-contact-live]').hidden})()`));
      const successWire = mockPosts.at(-1).fields;
      const successKeys = successWire.map(([key])=>key);
      check(`${route} zero-service mock wire keeps optional stage and explicit newsletter false`, successKeys.join(',') === 'mode,cf-turnstile-response,stage,name,email,company,website,phone,message,privacy,newsletter_opt_in' && successWire[2][1] === 'first-space' && successWire.at(-1)[1] === 'false', successKeys.join(','));
      check(`${route} live tests sent no Cloudflare or external API requests`, requests.every(url=>!url.includes('dev.api.senshac.com')&&!url.includes('challenges.cloudflare.com')));
      return;
    }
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
  const screenshotSelector = liveMode ? '[data-shared-contact-live]' : '[data-contact-preview]';
  await waitFor(`document.querySelector(${JSON.stringify(screenshotSelector)}) || document.querySelector('.shared-contact__notice')`);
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
