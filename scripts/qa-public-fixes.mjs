// Run after npm run build. Uses the local bundle only, without a backend or credentials.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { env } from 'node:process';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const executablePath = [
  env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(path => path && existsSync(path));
assert(executablePath, 'Set CHROME_PATH to your Chromium executable');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const base = server.resolvedUrls.local[0];
let browser;

async function check(width, height) {
  const page = await browser.newPage();
  const mobile = width < 1000;
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  page.setDefaultTimeout(6000);
  await page.setRequestInterception(true);
  page.on('request', req => req.url().startsWith(base) && req.method() === 'GET'
    ? req.continue() : req.abort());
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const go = async (path, selector) => {
    await page.goto(base + '#/' + path);
    await page.waitForSelector(selector, { visible: true });
  };
  const activate = async selector => {
    await page.$eval(selector, el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    // A tap during a card's entrance animation can miss the checkbox.
    await page.waitForFunction(async s => {
      const el = document.querySelector(s);
      const start = el.getBoundingClientRect();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = el.getBoundingClientRect();
      return Math.abs(start.y - r.y) < 0.1 && Math.abs(start.x - r.x) < 0.1 &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }, {}, selector);
    if (mobile) await page.tap(selector);
    else await page.click(selector);
  };
  const escape = async (dialog, trigger) => {
    await page.waitForSelector(dialog);
    await page.keyboard.press('Escape');
    await page.waitForSelector(dialog, { hidden: true });
    assert(await page.$eval(trigger, el => el === document.activeElement), trigger + ' should regain focus');
  };

  console.log('Checking', width, height);
  await go('support', '.support-primary-link');
  await activate('.support-primary-link');
  assert(await page.evaluate(() => location.hash === '#/support' && document.activeElement.matches('#message input')));
  await page.focus('.skip-link');
  await page.keyboard.press('Enter');
  assert(await page.evaluate(() => location.hash === '#/support' && document.activeElement.id === 'main-content'));

  await go('destinations', '.destination-search input');
  await page.type('.destination-search input', 'Kyoto');
  await page.waitForFunction(() => location.hash.includes('q=Kyoto') && document.querySelectorAll('.destination-tile').length === 1);
  await go('destinations?region=Europe', '.destination-search input');
  await page.waitForFunction(() => !document.querySelector('.destination-search input').value);
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('.destination-search input').value === 'Kyoto');
  await page.click('[aria-label="Clear search"]');
  await page.waitForFunction(() => location.hash === '#/destinations' && !document.querySelector('.destination-search input').value);

  const rooms = '.hotel-card-actions button';
  await go('hotels', rooms);
  assert(await page.$eval('#hotel-search-input', el => el.ariaLabel));
  assert(await page.$$eval('.hotel-card-image button', buttons =>
    buttons.length && buttons.every(el => el.ariaLabel && el.hasAttribute('aria-pressed'))));
  await activate(rooms);
  await page.waitForSelector('.hotel-modal-close');
  await activate('.hotel-modal-close');
  await page.waitForSelector('.hotel-booking', { hidden: true });
  await activate(rooms);
  await page.waitForSelector('.hotel-reserve');
  for (let swipe = 0; mobile && swipe < 3; swipe++) {
    if (await page.$eval('.hotel-reserve', el => el.getBoundingClientRect().bottom < innerHeight - 24)) break;
    await page.touchscreen.touchStart(width / 2, height * 0.8);
    for (let i = 1; i <= 12; i++) await page.touchscreen.touchMove(width / 2, height * (0.8 - i * 0.05));
    await page.touchscreen.touchEnd();
    await page.waitForFunction(() => document.querySelector('.hotel-booking').scrollTop > 0);
  }
  await page.waitForFunction(() => {
    const button = document.querySelector('.hotel-reserve');
    const rect = button.getBoundingClientRect();
    return rect.bottom <= innerHeight && button.contains(document.elementFromPoint(rect.x + 10, rect.y + 10));
  });
  await escape('.hotel-booking', rooms);

  await go('packages', '.compare-check input');
  for (let i = 1; i <= 2; i++) {
    await activate('.compare-check input:not(:checked)');
    await page.waitForFunction(n => document.querySelectorAll('.compare-check input:checked').length === n, {}, i);
  }
  const compare = '.compare-bar .package-book';
  await page.waitForFunction(() => document.querySelector('.compare-bar strong')?.textContent.startsWith('2 '));
  await page.waitForFunction(selector => {
    const button = document.querySelector(selector);
    const r = button.getBoundingClientRect();
    const chat = document.querySelector('.ts-messenger-launcher')?.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
      (!chat || r.bottom <= chat.top || r.right <= chat.left);
  }, {}, compare);
  await activate(compare);
  await escape('.compare-panel', compare);

  await go('flights', '.transit-book-btn');
  await activate('.transit-book-btn');
  await escape('[aria-label^="Passenger details"]', '.transit-book-btn');
  await go('partner-application', '.register-form-head h1');
  assert.equal(await page.$$eval('h1', nodes => nodes.length), 1);
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  browser = await puppeteer.launch({ executablePath });
  for (const [width, height] of [[320, 640], [360, 740], [390, 844], [844, 390], [1366, 768], [1440, 900]]) {
    await check(width, height);
  }
} finally {
  await browser?.close();
  await server.close();
}
