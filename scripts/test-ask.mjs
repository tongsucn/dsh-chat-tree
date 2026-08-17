/**
 * ask() integration test: real service + real gateway dispatch, with stubbed
 * sessions/agents capturing inject/followup calls.
 */
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import TypertRegistry from '@deepseek-ai/dsh-typert-registry';
import TypertGateway from '@deepseek-ai/dsh-api-gateway';
import ChatTreeService, { maybeInjectSeed } from '../lib/index.js';
import { TYPERT } from '../lib/typert.host.js';
import { foldChatTreeLog } from '../lib/host/fold.js';

// --- build a stub session log (root question + answer) ---
let seq = 0;
const ev = (type, data) => ({ seq: seq++, type, time: Date.now(), data });
const userMsg = (id, text) => ev('user/message', {
  id, content: [{ type: 'text', text }], source: { kind: 'user' },
});
const assistantMsg = (turn, id) => ev('assistant/message', {
  turn, step: 0,
  message: { id, role: 'assistant', content: [{ type: 'text', text: 'answer' }], source: { kind: 'model', provider: 'x', model: 'y' } },
});
const rootLog = [
  ev('turn/start', { turn: 1 }),
  userMsg('q1', 'root question'),
  assistantMsg(1, 'a1'),
  ev('turn/end', { turn: 1, reason: 'complete' }),
];

const calls = [];
const stubSession = { events: rootLog };
const stubAgent = {
  id: 'sess-1',
  session: stubSession,
  inject: (message) => calls.push(['inject', message]),
  followup: (message) => calls.push(['followup', message]),
};
const sessions = { get: (id) => (id === 'sess-1' ? stubSession : undefined) };
const agents = { get: (id) => (id === 'sess-1' ? stubAgent : undefined) };

const app = new Context();
app.plugin(TypertRegistry);
app.plugin(TypertGateway);
app.provide('sessions', sessions);
app.provide('agents', agents);
new ChatTreeService(app);

const waitFor = async (probe, label) => {
  for (let i = 0; i < 50; i++) {
    const value = probe();
    if (value !== undefined && value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timeout waiting for ' + label);
};

await waitFor(() => app.typertGateway, 'typertGateway');
const dispose = app.typert.register(TYPERT);

// --- 1. happy path through the gateway ---
{
  const result = await app.typertGateway.invoke({
    namespace: 'chatTree',
    method: 'ask',
    args: {
      request: {
        sessionId: 'sess-1',
        anchor: { messageId: 'a1', start: 0, end: 6, text: 'answer' },
        question: 'what is a leaf?',
      },
    },
  });
  assert.deepEqual(result, { ok: true, value: { accepted: true, nodeId: 't-2' } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0], 'inject', 'inject must come first');
  assert.equal(calls[1][0], 'followup', 'followup second');
  const injectMsg = calls[0][1];
  const questionMsg = calls[1][1];
  assert.equal(injectMsg.source.kind, 'chat-tree');
  assert.equal(injectMsg.source.nodeId, 't-2');
  assert.equal(injectMsg.source.parentId, 't-1');
  assert.equal(injectMsg.source.question, 'what is a leaf?');
  const notice = injectMsg.content[0].text;
  assert.ok(notice.includes('<branch id="t-2" parent="t-1">'), 'branch header');
  assert.ok(notice.includes('Current conversation tree:'), 'tree dump');
  assert.ok(notice.includes('t-1 (root)'), 'root line');
  assert.ok(notice.includes('t-2 (branch, this branch, new)'), 'highlight marker');
  assert.equal(questionMsg.source.kind, 'user');
  const questionText = questionMsg.content[0].text;
  assert.ok(questionText.includes('> "answer"'), 'quote block in question');
  assert.ok(questionText.includes('what is a leaf?'));
  console.log('1. happy path via gateway: OK');
}

// --- 2. second ask allocates t-3 and dumps both nodes ---
{
  calls.length = 0;
  stubSession.events = [...rootLog, ...callsToEvents()];
  const result = await app.typertGateway.invoke({
    namespace: 'chatTree',
    method: 'ask',
    args: {
      request: { sessionId: 'sess-1', anchor: null, question: 'root follow-up' },
    },
  });
  assert.deepEqual(result, { ok: true, value: { accepted: true, nodeId: 't-3' } });
  console.log('2. sequential id allocation: OK');
}

// --- 3. unknown session rejected ---
{
  const result = await app.typertGateway.invoke({
    namespace: 'chatTree',
    method: 'ask',
    args: { request: { sessionId: 'nope', anchor: null, question: 'x' } },
  });
  assert.deepEqual(result, { ok: false, error: { code: 'invalid-session', sessionId: 'nope' } });
  console.log('3. invalid session: OK');
}

// --- 4. anchor not in tree rejected ---
{
  calls.length = 0;
  stubSession.events = rootLog;
  const result = await app.typertGateway.invoke({
    namespace: 'chatTree',
    method: 'ask',
    args: {
      request: { sessionId: 'sess-1', anchor: { messageId: 'mystery', start: 0, end: 1, text: 'x' }, question: 'q' },
    },
  });
  assert.deepEqual(result, { ok: false, error: { code: 'anchor-not-found', messageId: 'mystery' } });
  assert.equal(calls.length, 0, 'no messages for rejected anchor');
  console.log('4. anchor not found: OK');
}

// --- 5. seed injection (once) ---
{
  const seedCalls = [];
  const agentNoSeed = {
    id: 'sess-2',
    session: { events: [] },
    inject: (message) => seedCalls.push(message),
  };
  maybeInjectSeed(app, agentNoSeed);
  assert.equal(seedCalls.length, 1);
  assert.equal(seedCalls[0].source.seed, true);
  assert.ok(seedCalls[0].content[0].text.includes('<chat-tree convention>'));
  // a session whose log already contains the seed -> no-op (dedup is log-based)
  const agentSeeded = {
    id: 'sess-3',
    session: {
      events: [ev('user/message', { id: 'm-s', content: [{ type: 'text', text: 'seed' }], source: { kind: 'chat-tree', seed: true } })],
    },
    inject: (message) => seedCalls.push(message),
  };
  maybeInjectSeed(app, agentSeeded);
  assert.equal(seedCalls.length, 1, 'no duplicate seed for seeded session');
  console.log('5. seed injection + dedup: OK');
}

// --- 6. describe: seed text, branch notice with 3-node dump ---
{
  const { SEED_TEXT, branchNotice, treeDump } = await import('../lib/host/describe.js');
  assert.ok(SEED_TEXT.length > 100);
  const events = [
    ...rootLog,
    ev('turn/start', { turn: 2 }),
    ev('user/message', { id: 'm-b', content: [{ type: 'text', text: 'b' }], source: { kind: 'chat-tree', nodeId: 't-2', parentId: 't-1', anchor: null, question: 'b q' } }),
    userMsg('q2', 'b q'),
    assistantMsg(2, 'a2'),
    ev('turn/end', { turn: 2, reason: 'complete' }),
  ];
  const state = foldChatTreeLog(events);
  const dump = treeDump(state);
  assert.ok(dump.includes('t-1 (root)'), 'root line');
  assert.ok(dump.includes('t-2 (branch)'), 'branch line');
  console.log('6. describe texts: OK');
}

dispose();
console.log('ASK TESTS PASSED');

// helper: the events our stubbed agent would have logged after test 1
function callsToEvents() {
  return [
    ev('turn/start', { turn: 2 }),
    ev('user/message', { id: 'm-b1', content: [{ type: 'text', text: 'b1' }], source: { kind: 'chat-tree', nodeId: 't-2', parentId: 't-1', anchor: null, question: 'what is a leaf?' } }),
    userMsg('q2', 'what is a leaf?'),
    assistantMsg(2, 'a2'),
    ev('turn/end', { turn: 2, reason: 'complete' }),
  ];
}
