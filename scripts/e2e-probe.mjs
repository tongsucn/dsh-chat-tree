
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
const logs = [];
page.on('console', (msg) => logs.push('[' + msg.type() + '] ' + msg.text()));
page.on('pageerror', (err) => logs.push('[pageerror] ' + err.message));
page.on('requestfailed', (req) => logs.push('[reqfail] ' + req.url() + ' ' + (req.failure()?.errorText ?? '')));

await page.goto('http://127.0.0.1:3081/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

// 检查 boot 错误
const bootErrors = logs.filter((l) => l.includes('web boot') || l.includes('FAILED') || l.includes('failed'));
console.log('boot errors:', bootErrors.length ? bootErrors.join('\n') : 'NONE');

// 检查我们的插件 bundle 是否加载
console.log('chat-tree in console logs:', logs.some((l) => l.includes('chat-tree')));

// dump 页面基本信息
const info = await page.evaluate(() => {
  const text = document.body.innerText.slice(0, 600);
  return {
    title: document.title,
    hasRoot: !!document.getElementById('root'),
    text,
    tabTexts: Array.from(document.querySelectorAll('button, [role=tab], a')).map((el) => el.textContent?.trim()).filter(Boolean).slice(0, 30),
  };
});
console.log('title:', info.title);
console.log('body text:', info.text.slice(0, 300).replace(/\n/g, ' | '));
console.log('buttons:', info.tabTexts.join(' / '));

await page.screenshot({ path: '/tmp/dsh-e2e-1-boot.png' });
console.log('screenshot saved');
await browser.close();
