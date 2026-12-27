import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { env } from 'node:process';
import { existsSync } from 'node:fs';

const executablePath = [
  env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(path => path && existsSync(path));
assert(executablePath, 'Set CHROME_PATH to your Chromium executable');
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const base = server.resolvedUrls.local[0];
const browser = await puppeteer.launch({
  executablePath,
  headless: true
});
const widths = [320, 359, 360, 390, 479, 480, 540, 639, 640, 767, 768, 1023, 1024, 1152, 1280, 1440, 1024];
const roles = {admin:'ADMIN', agent:'TRAVEL_AGENT', hotel:'HOTEL_MANAGER',
  transport:'TRANSPORT_PROVIDER', guide:'TOUR_GUIDE', user:'CUSTOMER'};
async function test([slug, role]) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const user = { id: 55, role, name: 'Layout Test', email: 'layout@example.test' };
  await page.setRequestInterception(true);
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/')) {
      return req.respond({status:200,contentType:'application/json',headers:{
        'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type,x-requested-with'
      },body:JSON.stringify(path === '/api/session' ? user : {})});
    }
    return req.url().startsWith(base) && req.method() === 'GET' ? req.continue() : req.abort();
  });
  if (role) await page.evaluateOnNewDocument(account => {
    sessionStorage.setItem('travelsphere_session_token', 'local-layout-fixture');
    sessionStorage.setItem('travelsphere_active_user', JSON.stringify(account));
  }, user);
  await page.goto(base+'#/'+(role ? slug+'-dashboard' : slug), {waitUntil:'domcontentloaded'});
  await page.waitForSelector(role ? '.ts-dash-navbar' : '.day-card', {timeout:10000});
  await page.bringToFront();
  await page.waitForSelector('#ts-splash', {hidden:true, timeout:8000});
  for (const width of widths) {
    await page.setViewport({width,height:860});
    await new Promise(resolve => setTimeout(resolve, 500));
    const errors = await page.evaluate(dashboard => {
      const bad = [];
      if (!dashboard) {
        for (const e of document.querySelectorAll('.day-card-title,.slot-content,.slot-icon,.day-est-cost')) {
          const r = e.getBoundingClientRect(), card = e.closest('.day-card').getBoundingClientRect();
          if (r.x < card.x-1 || r.right > card.right+1) bad.push(e.className);
        }
        return bad;
      }
      for (const e of document.querySelectorAll('.ts-dash-navbar button,.ts-dash-navbar select')) {
        const r = e.getBoundingClientRect();
        if (!r.width) continue;
        if (r.x < 0 || r.right > innerWidth || !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) bad.push(e.className);
      }
      const nav = document.querySelector('.ts-dash-desktop-tabs');
      if (nav.scrollWidth > nav.clientWidth+1) bad.push('tabs overlap');
      return bad;
    }, !!role);
    if (role && width === 320) {
      await page.click('.ts-dash-hamburger');
      await page.waitForSelector('.ts-dash-drawer-link');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.ts-dash-drawer', {hidden:true});
    }
    if (role && width === 1024 && await page.$('.ts-dash-more-wrap')) {
      await page.click('.ts-dash-more-wrap > button');
      await page.waitForSelector('.ts-dash-more-item');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.ts-dash-more-menu', {hidden:true});
    }
    if (errors.length) console.log(slug,width,errors.slice(0,3));
    assert.equal(errors.length,0,slug+' '+width);
  }
  await ctx.close();
  console.log(slug,'passed');
}
try {
  const checks = await Promise.allSettled([...Object.entries(roles),['itinerary-planner']].map(test));
  for (const result of checks) if (result.status === 'rejected') throw result.reason;
} finally {
  await browser.close();
  await server.close();
}
