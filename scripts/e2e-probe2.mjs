
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://127.0.0.1:3081/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

// dump all clickable-ish elements in the main pane with their text and roles
const dump = await page.evaluate(() => {
  const out = [];
  const els = document.querySelectorAll('button, [role="button"], [role="menuitem"], [role="option"], [data-conversation-scroll] *, textarea, input');
  for (const el of els) {
    const t = (el.textContent || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!t) continue;
    out.push({ tag: el.tagName, role: el.getAttribute('role') || '', text: t, disabled: el.disabled === true });
  }
  return out.slice(0, 60);
});
console.log(JSON.stringify(dump, null, 1));

// any dialog/popover open?
const dialogs = await page.evaluate(() => {
  return Array.from(document.querySelectorAll('[role="dialog"], [role="menu"], [class*="popover" i], [class*="menu" i]')).map((el) => (el.textContent || '').trim().slice(0, 100));
});
console.log('dialogs:', JSON.stringify(dialogs));
await browser.close();
