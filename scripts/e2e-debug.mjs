
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const logs = [];
page.on('console', (msg) => logs.push('[' + msg.type() + '] ' + msg.text()));
page.on('pageerror', (err) => logs.push('[pageerror] ' + err.message));
await page.goto('http://127.0.0.1:3081/', { waitUntil: 'networkidle2', timeout: 30000 });
await new Promise((r) => setTimeout(r, 4000));

// open the previous session (哈希索引与B-tree索引差异) to avoid re-answering
// click the session row in the sidebar
await page.evaluate(() => {
  const els = Array.from(document.querySelectorAll('button, div'));
  const b = els.find((el) => (el.textContent || '').includes('哈希索引与B-tree索引差异') && el.textContent.length < 80);
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 2500));
// switch to Tree tab
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').trim() === 'Tree');
  if (b) b.click();
});
await new Promise((r) => setTimeout(r, 1500));

const debugInfo = await page.evaluate(() => {
  const out = { steps: {}, selected: null, answerText: null, textContent: null };
  const candidates = Array.from(document.querySelectorAll('div')).filter((el) => {
    const s = getComputedStyle(el);
    return s.whiteSpace === 'pre-wrap' && el.textContent.length > 20;
  });
  out.steps.candidateCount = candidates.length;
  const answer = candidates[0];
  if (!answer) return out;
  const text = answer.textContent;
  out.textContent = text.slice(0, 80);
  const start = Math.floor(text.length / 3);
  const end = Math.min(text.length, start + 12);
  const findTextNode = (el) => {
    if (el.nodeType === Node.TEXT_NODE) return el;
    for (const c of el.childNodes) { const r = findTextNode(c); if (r) return r; }
    return null;
  };
  const tn = findTextNode(answer);
  out.steps.hasTextNode = !!tn;
  if (!tn) return out;
  const range = document.createRange();
  range.setStart(tn, start);
  range.setEnd(tn, end);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  out.selected = sel.toString();
  out.steps.selectionLength = sel.toString().length;
  out.steps.anchorNodeInAnswer = answer.contains(sel.anchorNode);
  out.steps.answerHasSelection = text.includes(sel.toString().trim());
  // now dispatch and see if anything appears
  const rect = range.getBoundingClientRect();
  const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 });
  const dispatched = answer.dispatchEvent(evt);
  out.steps.dispatched = dispatched;
  out.steps.defaultPrevented = evt.defaultPrevented;
  return out;
});
console.log(JSON.stringify(debugInfo, null, 1));
await new Promise((r) => setTimeout(r, 1000));
console.log('menu after dispatch:', await page.evaluate(() => document.body.innerText.includes('追问此段')));
console.log('--- page logs ---');
console.log(logs.slice(-10).join('\n'));
await browser.close();
