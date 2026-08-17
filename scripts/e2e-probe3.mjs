
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://127.0.0.1:3081/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// click the exact workspace button inside the hero
const clicked = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button'));
  const b = btns.find((el) => (el.textContent || '').trim() === 'dsh-chat-tree');
  if (!b) return false;
  b.click();
  return true;
});
console.log('clicked workspace button:', clicked);
await sleep(1200);
const state = await page.evaluate(() => {
  const texts = [];
  document.querySelectorAll('button, [role="menuitem"], [role="option"], li, [class*="picker" i] div').forEach((el) => {
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (t && t.length > 1) texts.push(el.tagName + ': ' + t);
  });
  // dedupe
  return { items: [...new Set(texts)].slice(0, 40), dialogs: Array.from(document.querySelectorAll('[role="dialog"]')).map((el) => el.textContent?.trim().slice(0, 120)) };
});
console.log(JSON.stringify(state, null, 1));
await page.screenshot({ path: '/tmp/dsh-e2e-probe3.png' });
await browser.close();
