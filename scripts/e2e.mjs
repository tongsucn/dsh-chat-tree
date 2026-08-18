
import puppeteer from 'puppeteer-core';

const URL = 'http://127.0.0.1:3081/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROMPT = '请用三句话介绍什么是哈希索引，它和 B-tree 索引有什么不同。';
const FOLLOWUP = '那哈希索引适合等值查询吗？';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const logs = [];
page.on('console', (msg) => logs.push('[' + msg.type() + '] ' + msg.text()));
page.on('pageerror', (err) => logs.push('[pageerror] ' + err.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { await page.screenshot({ path: '/tmp/dsh-e2e-' + name + '.png' }); console.log('📸', name); };
const waitFor = async (probe, label, timeoutMs = 30000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await probe()) return true;
    await sleep(500);
  }
  console.log('⚠️ timeout:', label);
  return false;
};

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 30000 });
await sleep(4000);
const bootErrors = logs.filter((l) => l.includes('web boot') || l.includes('FAILED'));
if (bootErrors.length) { console.log('BOOT ERRORS:\n' + bootErrors.join('\n')); process.exit(1); }
console.log('✅ boot OK');

// create session: hero workspace button -> picker -> workspace
await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button'));
  btns.find((el) => (el.textContent || '').trim() === 'dsh-chat-tree')?.click();
});
await sleep(1000);
await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button'));
  const matches = btns.filter((el) => (el.textContent || '').trim() === 'dsh-chat-tree');
  if (matches.length >= 2) matches[matches.length - 1].click();
});
await sleep(2000);

// type + send prompt
await page.evaluate((prompt) => {
  const ta = Array.from(document.querySelectorAll('textarea')).find((t) => !t.disabled && !t.readOnly);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, prompt);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}, PROMPT);
await sleep(400);
await page.keyboard.press('Enter');
console.log('⏳ prompt sent, switching to Tree tab...');

// switch to Tree tab early
await waitFor(async () => {
  return page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').trim() === 'Tree');
    if (b) { b.click(); return true; }
    return false;
  });
}, 'Tree tab', 15000);
console.log('tree tab active');

// wait for the root answer (pending marker disappears) — up to 5 min
const answered = await waitFor(async () => {
  const hasPending = await page.evaluate(() => document.body.innerText.includes('等待答复'));
  return !hasPending;
}, 'root answer', 300000);
console.log('root answer arrived:', answered);
await sleep(2000);
await shot('10-root-answered');
const treeState = await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ').slice(0, 700));
console.log('🌳 tree:', treeState.slice(0, 500));

// select text in the answer (LAST pre-wrap block: the answer div), then REAL right-click
const selInfo = await page.evaluate(() => {
  const candidates = Array.from(document.querySelectorAll('div')).filter((el) => {
    const s = getComputedStyle(el);
    return s.whiteSpace === 'pre-wrap' && el.textContent.length > 20;
  });
  const answer = candidates[candidates.length - 1];
  if (!answer) return null;
  const text = answer.textContent;
  const start = Math.floor(text.length / 3);
  const end = Math.min(text.length, start + 12);
  const findTextNode = (el) => {
    if (el.nodeType === Node.TEXT_NODE) return el;
    for (const c of el.childNodes) { const r = findTextNode(c); if (r) return r; }
    return null;
  };
  const tn = findTextNode(answer);
  if (!tn) return null;
  const range = document.createRange();
  range.setStart(tn, start);
  range.setEnd(tn, end);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const rect = range.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, selected: sel.toString(), len: text.length };
});
console.log('selection:', JSON.stringify(selInfo));
await sleep(800);
const toolbarShown = await page.evaluate(() => document.body.innerText.includes('追问此段'));
console.log('selection toolbar shown:', toolbarShown);
await shot('11-toolbar');

// Path A: click the selection toolbar button (no right-click needed).
if (toolbarShown) {
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').includes('追问此段'));
    if (b) b.click();
  });
}
await sleep(800);
const panelShownA = await page.evaluate(() => document.body.innerText.includes('输入你的追问'));
console.log('ask panel shown (toolbar path):', panelShownA);
await shot('12-panel');

// Path B (right-click still works): select another span, real right-click.
if (!panelShownA) {
  const selInfo2 = await page.evaluate(() => {
    const candidates = Array.from(document.querySelectorAll('div')).filter((el) => {
      const s = getComputedStyle(el);
      return s.whiteSpace === 'pre-wrap' && el.textContent.length > 20;
    });
    const answer = candidates[candidates.length - 1];
    if (!answer) return null;
    const text = answer.textContent;
    const start = Math.floor(text.length / 2);
    const end = Math.min(text.length, start + 10);
    const findTextNode = (el) => {
      if (el.nodeType === Node.TEXT_NODE) return el;
      for (const c of el.childNodes) { const r = findTextNode(c); if (r) return r; }
      return null;
    };
    const tn = findTextNode(answer);
    if (!tn) return null;
    const range = document.createRange();
    range.setStart(tn, start);
    range.setEnd(tn, end);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const rect = range.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  if (selInfo2) {
    await page.mouse.click(selInfo2.x, selInfo2.y, { button: 'right' });
  }
  await sleep(800);
  const menuShown = await page.evaluate(() => document.body.innerText.includes('追问此段'));
  console.log('context menu shown (right-click path):', menuShown);
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').includes('追问此段'));
    if (b) b.click();
  });
  await sleep(800);
}
const panelShown = await page.evaluate(() => document.body.innerText.includes('输入你的追问'));
console.log('ask panel shown (final):', panelShown);
await shot('13-panel');

await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').includes('追问此段'));
  if (b) b.click();
});
await sleep(800);
console.log('panel shown:', await page.evaluate(() => document.body.innerText.includes('输入你的追问')));
await shot('12-panel');

// type follow-up + send
await page.evaluate((q) => {
  const ta = Array.from(document.querySelectorAll('textarea')).find((t) => t.placeholder && t.placeholder.includes('追问'));
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, q);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, FOLLOWUP);
await sleep(400);
await page.keyboard.press('Enter');
console.log('⏳ follow-up sent, waiting for branch answer...');

const branchDone = await waitFor(async () => {
  const t = await page.evaluate(() => document.body.innerText);
  const branchCount = (t.match(/t-\d+/g) || []).length;
  return branchCount >= 2 && !t.includes('等待答复');
}, 'branch answer', 300000);
console.log('branch done:', branchDone);
await sleep(2000);
await shot('13-branch');

const finalState = await page.evaluate(() => {
  const t = document.body.innerText;
  return {
    branchIds: (t.match(/t-\d+/g) || []).slice(0, 8),
    hasFollowup: t.includes('等值查询'),
    hasBranchTag: t.includes('branch'),
    sample: t.replace(/\n+/g, ' | ').slice(0, 1000),
  };
});
console.log('FINAL:', JSON.stringify(finalState, null, 1));

// switch to Chat view and check the context row
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').trim() === 'Chat');
  if (b) b.click();
});
await sleep(1200);
const chatState = await page.evaluate(() => {
  const t = document.body.innerText;
  return {
    hasChatTreeContext: t.includes('chat-tree'),
    hasBranchText: t.includes('<branch'),
    sample: t.replace(/\n+/g, ' | ').slice(0, 800),
  };
});
console.log('CHAT VIEW:', JSON.stringify(chatState, null, 1));
await shot('14-chat-timeline');

console.log('E2E COMPLETE');
await browser.close();
