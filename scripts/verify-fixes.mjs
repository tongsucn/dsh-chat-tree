/**
 * Verify the fixes end-to-end on the dev server (:3081).
 *  - Chat timeline: right-click on a selection inside an assistant message
 *    opens the composer (with per-guard diagnostics); the 💬 追问 action
 *    button is present; submitting creates a branch in the Tree tab.
 *  - Tree tab: right-click on selection opens composer; right-click on the
 *    selection toolbar opens composer; no-selection right-click in an answer
 *    shows a hint.
 */
import puppeteer from 'puppeteer-core';

const URL = 'http://127.0.0.1:3081/';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PROMPT = '请用三句话介绍什么是哈希索引，它和 B-tree 索引有什么不同。';
const FOLLOWUP = '那哈希索引适合等值查询吗？';

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
const logs = [];
page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (n) => { await page.screenshot({ path: '/tmp/verify-' + n + '.png' }); };

await page.goto(URL, { waitUntil: 'networkidle2', timeout: 30000 });
await sleep(4000);

// ── create a FRESH session (deterministic answer text) ──
console.log('creating a fresh session...');
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').trim() === 'dsh-chat-tree');
  if (b) b.click();
});
await sleep(1000);
await page.evaluate(() => {
  const m = Array.from(document.querySelectorAll('button')).filter((el) => (el.textContent || '').trim() === 'dsh-chat-tree');
  if (m.length >= 2) m[m.length - 1].click();
});
await sleep(2000);
await page.evaluate((prompt) => {
  const ta = Array.from(document.querySelectorAll('textarea')).find((t) => !t.disabled && !t.readOnly);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, prompt);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}, PROMPT);
await sleep(400);
await page.keyboard.press('Enter');
let haveAskBtn = false;
for (let i = 0; i < 480; i++) {
  haveAskBtn = await page.evaluate(() => !!Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').includes('💬 追问')));
  if (haveAskBtn) break;
  await sleep(1000);
}
console.log('timeline 追问 button appeared:', haveAskBtn);
await shot('a1-chat-ask-button');

// arm bubble-phase contextmenu capture
await page.evaluate(() => {
  window.__cm = [];
  document.addEventListener('contextmenu', (e) => {
    window.__cm.push({ defaultPrevented: e.defaultPrevented, targetTag: e.target?.tagName });
  });
});

// ── CHAT VIEW: select REAL answer text, right-click ──
const chatSel = await page.evaluate(() => {
  const btns = Array.from(document.querySelectorAll('button')).filter((el) => (el.textContent || '').includes('💬 追问'));
  if (btns.length === 0) return { diag: { noButtons: true } };
  const btn = btns[btns.length - 1];
  // the assistant body flow item: nearest preceding assistant-step before the turn-tail
  const tail = btn.closest('[data-chat-flow-key]');
  if (!tail) return { diag: { noTail: true } };
  let prev = tail.previousElementSibling;
  let body = null;
  while (prev) {
    if (prev.getAttribute('data-chat-flow-kind') === 'assistant-step') { body = prev; break; }
    prev = prev.previousElementSibling;
  }
  if (!body) return { diag: { noBody: true, siblings: Array.from(tail.parentElement.children).map((c) => c.getAttribute('data-chat-flow-kind')) } };
  // last non-code text node inside the assistant body (body renders after thinking)
  let best = null;
  let bestLen = 0;
  const candidates = [];
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const parent = n.parentElement;
    if (parent && parent.closest('code, pre, time, [class*="time"]')) continue;
    const len = (n.nodeValue || '').trim().length;
    candidates.push({ len, sample: (n.nodeValue || '').slice(0, 25) });
    if (len > 10) { best = n; bestLen = len; }  // keep the LAST qualifying node
  }
  if (!best) return { diag: { bestLen, candidates, bodyLen: body.textContent.length, bodyHead: body.textContent.slice(0, 40) } };
  const text = best.nodeValue;
  const start = Math.floor(text.length / 3);
  const end = Math.min(text.length, start + 10);
  const range = document.createRange();
  range.setStart(best, start);
  range.setEnd(best, end);
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(range);
  const rect = range.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, selected: s.toString(), inBody: best.parentElement.closest('[data-chat-flow-key]') === body };
});
console.log('chat selection:', JSON.stringify(chatSel));

if (chatSel && chatSel.x) {
  await page.mouse.click(chatSel.x, chatSel.y, { button: 'right' });
  await sleep(1000);
}
const chatPanel = await page.evaluate(() => ({
  cm: (window.__cm || []).slice(-2),
  followupTa: Array.from(document.querySelectorAll('textarea')).filter((t) => (t.placeholder || '').includes('追问')).length,
}));
console.log('CHAT right-click result:', JSON.stringify(chatPanel));
await shot('a2-chat-panel');

// submit the follow-up from the chat view (only if the panel opened)
const followupSent = await page.evaluate((q) => {
  const ta = Array.from(document.querySelectorAll('textarea')).find((t) => (t.placeholder || '').includes('追问'));
  if (!ta) return false;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(ta, q);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}, FOLLOWUP);
await sleep(400);
if (followupSent) {
  await page.keyboard.press('Enter');
  console.log('⏳ follow-up sent from timeline, waiting for branch...');
  for (let i = 0; i < 300; i++) {
    const t = await page.evaluate(() => document.body.innerText);
    if (t.includes('分支已创建')) break;
    await sleep(1000);
  }
  console.log('timeline submit result note:', await page.evaluate(() => document.body.innerText.includes('分支已创建')));
  await shot('a3-chat-submitted');
} else {
  console.log('⚠️ follow-up composer did not open — skipping submit');
}

// wait for the branch answer
await sleep(8000);

// ── TREE TAB: verify branch + right-click behaviors ──
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').trim() === 'Tree');
  if (b) b.click();
});
await sleep(2000);
for (let i = 0; i < 300; i++) {
  const t = await page.evaluate(() => document.body.innerText);
  if ((t.match(/t-\d+/g) || []).length >= 2 && !t.includes('等待答复')) break;
  await sleep(1000);
}
console.log('TREE state:', JSON.stringify(await page.evaluate(() => ({
  branchIds: (document.body.innerText.match(/t-\d+/g) || []).slice(0, 6),
  hasFollowup: document.body.innerText.includes('等值查询'),
}))));
await shot('b1-tree-branches');

const selectInTree = () => page.evaluate(() => {
  const candidates = Array.from(document.querySelectorAll('div')).filter((el) => {
    const s = getComputedStyle(el);
    return s.whiteSpace === 'pre-wrap' && el.textContent.length > 20 && el.hasAttribute('data-answer-seq');
  });
  const answer = candidates[candidates.length - 1];
  if (!answer) return null;
  const text = answer.textContent;
  const start = Math.floor(text.length / 2);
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
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(range);
  const rect = range.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, selected: s.toString() };
});

const probePanel = () => page.evaluate(() => ({
  followupTa: Array.from(document.querySelectorAll('textarea')).filter((t) => (t.placeholder || '').includes('追问')).length,
  cm: (window.__cm || []).slice(-2),
  hint: document.body.innerText.includes('先选中这段答复中的文字，再右键发起追问'),
}));

// B2: right-click on a selection inside a tree answer → composer
const s1 = await selectInTree();
console.log('tree selection:', JSON.stringify(s1 && { x: s1.x, y: s1.y, selected: s1.selected }));
await sleep(600);
if (s1) {
  await page.mouse.click(s1.x, s1.y, { button: 'right' });
  await sleep(900);
}
console.log('B2 tree right-click on selection:', JSON.stringify(await probePanel()));
await shot('b2-tree-selection');
await page.keyboard.press('Escape');
await sleep(400);

// B3: right-click on the selection toolbar → composer (was native menu before)
await selectInTree();
await sleep(700);
const tbRect = await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button')).find((el) => (el.textContent || '').includes('追问此段'));
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (tbRect) {
  await page.mouse.click(tbRect.x, tbRect.y, { button: 'right' });
  await sleep(900);
}
console.log('B3 toolbar right-click:', JSON.stringify(await probePanel()));
await shot('b3-toolbar-rightclick');
await page.keyboard.press('Escape');
await sleep(400);

// B4: right-click in an answer WITHOUT a selection → hint shown, native menu kept
await page.evaluate(() => window.getSelection().removeAllRanges());
const noSel = await page.evaluate(() => {
  const candidates = Array.from(document.querySelectorAll('div')).filter((el) => {
    const s = getComputedStyle(el);
    return s.whiteSpace === 'pre-wrap' && el.textContent.length > 20 && el.hasAttribute('data-answer-seq');
  });
  const answer = candidates[candidates.length - 1];
  if (!answer) return null;
  const r = answer.getBoundingClientRect();
  return { x: r.x + 40, y: r.y + r.height / 2 };
});
if (noSel) {
  await page.mouse.click(noSel.x, noSel.y, { button: 'right' });
  await sleep(700);
}
console.log('B4 no-selection right-click:', JSON.stringify(await probePanel()));
await shot('b4-noselection-hint');

console.log('pageerrors:', logs.filter((l) => l.startsWith('[pageerror]')));
console.log('console errors:', logs.filter((l) => l.startsWith('[console.error]')).slice(0, 5));
await browser.close();
