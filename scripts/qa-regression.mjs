import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.QA_BASE_URL || 'https://travel--sphere.vercel.app';
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find(p => fs.existsSync(p));
if (!CHROME) {
  console.error('Chrome binary not found. Set CHROME_PATH env variable.');
  process.exit(1);
}

const PROFILE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-qa-e2e-'));
const PORT = 9277;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assertions = [];
const assertCheck = (name, ok, detail = '') => {
  assertions.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` — ${detail}` : ''}`);
};

const proc = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE_DIR}`,
  'about:blank',
], { stdio: 'ignore' });

try {
  let wsUrl;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find(x => x.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch { /* retry */ }
    await sleep(200);
  }
  if (!wsUrl) throw new Error('Timed out waiting for Chrome DevTools target');

  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let cid = 1;
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = cid++;
    const handler = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id === id) {
        ws.removeEventListener('message', handler);
        msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');

  const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;
  const waitFor = async (expr, maxMs = 7000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      if (await ev(expr)) return true;
      await sleep(200);
    }
    return false;
  };

  // 1. Responsive widths: 390x844, 768x1024, 1024x768, 1280x720, 1440x900
  await send('Page.navigate', { url: `${BASE}/` });
  await waitFor('Boolean(document.querySelector("h1"))');
  await sleep(600);
  for (const vp of [
    { w: 390, h: 844, mob: true },
    { w: 768, h: 1024, mob: false },
    { w: 1024, h: 768, mob: false },
    { w: 1280, h: 720, mob: false },
    { w: 1440, h: 900, mob: false },
  ]) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mob });
    await sleep(300);
    const layout = await ev(`(() => {
      const nav = document.querySelector('nav.navbar');
      const navRect = nav?.getBoundingClientRect();
      const navItems = [...document.querySelectorAll('nav.navbar a, nav.navbar button, nav.navbar select')].filter(el => el.getBoundingClientRect().width > 0);
      const navClip = navItems.some(el => navRect && el.getBoundingClientRect().right > navRect.right + 1);
      const tabs = [...document.querySelectorAll('.hero-search-tab')];
      let tabOverlap = false;
      for (let i = 0; i < tabs.length; i++) {
        const a = tabs[i].getBoundingClientRect();
        for (let j = i + 1; j < tabs.length; j++) {
          const b = tabs[j].getBoundingClientRect();
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) tabOverlap = true;
        }
      }
      const noAlt = [...document.querySelectorAll('img')].filter(i => !i.hasAttribute('alt')).length;
      const h1s = document.querySelectorAll('h1').length;
      return { overflow: document.documentElement.scrollWidth > window.innerWidth, navClip, tabOverlap, noAlt, h1s };
    })()`);
    assertCheck(`Viewport ${vp.w}x${vp.h} no overflow / header clip / tab overlap`, !layout.overflow && !layout.navClip && !layout.tabOverlap && layout.noAlt === 0 && layout.h1s === 1, JSON.stringify(layout));
  }

  // 2. Skip link, Escape focus return on More menu
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev('document.querySelector(".skip-link")?.focus()');
  const skipOk = await ev('document.activeElement?.classList?.contains("skip-link")');
  assertCheck('Skip link is focusable', skipOk);

  await ev('document.querySelector(".nav-menu-button")?.click()');
  await sleep(150);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' });
  await sleep(250);
  const escFocus = await ev('!document.querySelector("#nav-more-menu") && document.activeElement?.classList?.contains("nav-menu-button")');
  assertCheck('More menu closes on Escape and returns focus', escFocus);

  // 3. Homepage carousel forward & backward (01/08 -> 02/08 -> 01/08 -> 08/08)
  await ev('document.querySelector(".destination-gallery")?.scrollIntoView({ behavior: "instant" })');
  await sleep(300);
  const c0 = await ev('({ count: document.querySelector(".destination-gallery-count")?.textContent?.trim(), prevDis: document.querySelector("[aria-label=\\"Previous destination\\"]")?.disabled, nextDis: document.querySelector("[aria-label=\\"Next destination\\"]")?.disabled })');
  await ev('document.querySelector("[aria-label=\\"Next destination\\"]")?.click()');
  await sleep(700);
  const c1 = await ev('({ count: document.querySelector(".destination-gallery-count")?.textContent?.trim(), prevDis: document.querySelector("[aria-label=\\"Previous destination\\"]")?.disabled, nextDis: document.querySelector("[aria-label=\\"Next destination\\"]")?.disabled })');
  await ev('document.querySelector("[aria-label=\\"Previous destination\\"]")?.click()');
  await sleep(700);
  const cBack = await ev('({ count: document.querySelector(".destination-gallery-count")?.textContent?.trim(), prevDis: document.querySelector("[aria-label=\\"Previous destination\\"]")?.disabled })');
  assertCheck('Carousel forward (01->02 enables Prev) and backward (02->01 disables Prev)', c0.count === '01/08' && c0.prevDis === true && c1.count === '02/08' && c1.prevDis === false && cBack.count === '01/08' && cBack.prevDis === true, JSON.stringify({ c0, c1, cBack }));

  // 4. Route titles across public routes (no duplicate | TravelSphere, no stale title)
  const titleRoutes = [
    ['/#/hotels', 'Hotels | TravelSphere'],
    ['/#/packages', 'Tour Packages | TravelSphere'],
    ['/#/privacy', 'Privacy Policy | TravelSphere'],
    ['/#/itinerary-planner', 'AI Trip Planner & Studio | TravelSphere'],
    ['/#/vehicles', 'Vehicles | TravelSphere'],
    ['/#/destinations', 'Destinations | TravelSphere'],
    ['/#/support', 'Support & FAQs | TravelSphere'],
    ['/#/terms', 'Terms of Service | TravelSphere'],
    ['/#/about', 'About Us | TravelSphere'],
    ['/#/contact', 'Contact Us | TravelSphere'],
  ];
  for (const [route, expected] of titleRoutes) {
    await send('Page.navigate', { url: `${BASE}${route}` });
    await waitFor('Boolean(document.querySelector("h1"))', 7000);
    await sleep(250);
    const actual = await ev('document.title');
    const dup = /TravelSphere\s*\|\s*TravelSphere/i.test(actual);
    assertCheck(`Title ${route}`, !dup && actual.includes(expected.split(' | ')[0]) && actual.endsWith('| TravelSphere'), `got "${actual}"`);
  }

  // 5. Hotels & Packages search labels + fav button accessible names
  await send('Page.navigate', { url: `${BASE}/#/hotels` });
  await waitFor('document.querySelectorAll(".hotel-card").length > 0');
  const hotelA11y = await ev(`(() => {
    const search = document.querySelector('#hotel-search-input');
    const unlabeledFav = [...document.querySelectorAll('.hotel-card-image button')].filter(b => !b.getAttribute('aria-label') || !b.hasAttribute('aria-pressed')).length;
    return { searchLabel: search?.getAttribute('aria-label'), unlabeledFav };
  })()`);
  assertCheck('Hotels search labelled and fav buttons exposed with aria-pressed', Boolean(hotelA11y.searchLabel) && hotelA11y.unlabeledFav === 0, JSON.stringify(hotelA11y));

  await send('Page.navigate', { url: `${BASE}/#/packages` });
  await waitFor('document.querySelectorAll(".package-product-card").length > 0');
  const pkgA11y = await ev(`(() => {
    const search = document.querySelector('#package-search-input');
    const unlabeledWish = [...document.querySelectorAll('.package-wish')].filter(b => !b.getAttribute('aria-label') || !b.hasAttribute('aria-pressed')).length;
    return { searchLabel: search?.getAttribute('aria-label'), unlabeledWish };
  })()`);
  assertCheck('Packages search labelled and wishlist hearts exposed with aria-pressed', Boolean(pkgA11y.searchLabel) && pkgA11y.unlabeledWish === 0, JSON.stringify(pkgA11y));

  // 6. Vehicles isolation & Corolla search
  await send('Page.navigate', { url: `${BASE}/#/vehicles` });
  await waitFor('document.querySelectorAll(".vehicle-card").length > 0');
  await sleep(600);
  const vehBefore = await ev('({ count: document.querySelectorAll(".vehicle-card").length, text: document.body.innerText })');
  const noTransitInVeh = !/\b(Air France|Nozomi Shinkansen|Alpine Panorama Luxury Coach)\b/i.test(vehBefore.text);
  await ev(`(() => {
    const inp = document.querySelector('#vehicle-search-input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, 'Corolla');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(300);
  const vehCorolla = await ev('[...document.querySelectorAll(".vehicle-card h3")].map(h => h.textContent.trim())');
  assertCheck('Vehicles isolated (24 models, zero transit) and Corolla search returns only Toyota Corolla', vehBefore.count === 24 && noTransitInVeh && vehCorolla.length === 1 && vehCorolla[0] === 'Toyota Corolla', JSON.stringify({ count: vehBefore.count, noTransitInVeh, vehCorolla }));

  // 7. Contact form validation, error summary, consent, focus first invalid
  await send('Page.navigate', { url: `${BASE}/#/contact` });
  const contactMounted = await waitFor('Boolean(document.querySelector("#contact-consent"))', 12000);
  await sleep(300);
  await ev('document.querySelector(".contact-form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))');
  await sleep(350);
  const contactRes = await ev(`({
    hash: location.hash,
    title: document.title,
    mounted: ${contactMounted},
    forms: document.querySelectorAll('.contact-form').length,
    summary: Boolean(document.querySelector('.contact-error-summary[role="alert"]')),
    firstFocusId: document.activeElement?.id || null,
    consentType: document.querySelector('#contact-consent')?.getAttribute('type') ?? 'MISSING',
    errText: document.querySelector('.contact-error-summary')?.textContent || '',
    bodySnap: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 140)
  })`);
  assertCheck('Contact form error summary, consent checkbox, and focus-first-invalid', contactRes.summary && contactRes.firstFocusId === 'contact-full-name' && contactRes.consentType === 'checkbox' && /Enter your full name/.test(contactRes.errText), JSON.stringify(contactRes));

  // 8. Login required fields & accessible errors
  await send('Page.navigate', { url: `${BASE}/#/login` });
  const loginMounted = await waitFor('Boolean(document.querySelector("#login-email"))', 12000);
  await sleep(300);
  await ev('document.querySelector(".login-submit-new")?.click()');
  await sleep(300);
  const loginRes = await ev(`({
    mounted: ${loginMounted},
    hash: location.hash,
    emailReq: document.querySelector('#login-email')?.hasAttribute('required'),
    passReq: document.querySelector('#login-password')?.hasAttribute('required'),
    emailErr: document.querySelector('#login-email-error')?.textContent?.trim(),
    passErr: document.querySelector('#login-password-error')?.textContent?.trim()
  })`);
  assertCheck('Login fields required with descriptive screen-reader errors', loginRes.emailReq && loginRes.passReq && /Enter your email address/.test(loginRes.emailErr || '') && /Enter your password/.test(loginRes.passErr || ''), JSON.stringify(loginRes));

  // 9. Transit pre-checkout validation blocks empty submit
  await send('Page.navigate', { url: `${BASE}/#/flights` });
  await waitFor('Boolean(document.querySelector(".transit-book-btn"))', 12000);
  await ev('document.querySelector(".transit-book-btn")?.click()');
  await sleep(200);
  await ev('document.querySelector("[role=dialog] button[type=submit]")?.click()');
  await sleep(200);
  const transitBlocked = await ev('Boolean(document.querySelector("[role=dialog] [role=alert]")) && !document.querySelector(".checkout-modal-container")');
  assertCheck('Transit booking blocks checkout until passenger details validated', transitBlocked);

  const failed = assertions.filter(a => !a.ok);
  console.log(`\nSUMMARY: ${assertions.length - failed.length}/${assertions.length} checks passed.`);
  ws.close();
  if (failed.length > 0) process.exit(1);
} finally {
  proc.kill();
  try {
    fs.rmSync(PROFILE_DIR, { recursive: true, force: true });
  } catch { /* ignore Windows file-lock delay */ }
}
