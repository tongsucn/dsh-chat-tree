/**
 * Fold unit tests: deterministic tree reconstruction from synthetic session
 * events (no host dependencies).
 */
import assert from 'node:assert/strict';
import {
  foldChatTreeLog,
  initChatTreeFold,
  resolveParentId,
} from '../lib/host/fold.js';

let seq = 0;
const ev = (type, data) => ({ seq: seq++, type, time: Date.now(), data });
const chatTreeMsg = (nodeId, parentId, anchor, question) => ev('user/message', {
  id: 'm-' + nodeId,
  content: [{ type: 'text', text: '<branch>' }],
  source: { kind: 'chat-tree', nodeId, parentId, anchor, question },
});
const userMsg = (id, text) => ev('user/message', {
  id,
  content: [{ type: 'text', text }],
  source: { kind: 'user' },
});
const assistantMsg = (turn, id) => ev('assistant/message', {
  turn, step: 0,
  message: { id, role: 'assistant', content: [{ type: 'text', text: 'answer' }], source: { kind: 'model', provider: 'x', model: 'y' } },
});
const turnStart = (turn) => ev('turn/start', { turn });
const turnEnd = (turn) => ev('turn/end', { turn, reason: 'complete' });

// --- 1. root question + answer ---
{
  const log = [
    turnStart(1),
    userMsg('q1', 'How do trees work?'),
    assistantMsg(1, 'a1'),
    turnEnd(1),
  ];
  const state = foldChatTreeLog(log);
  assert.equal(state.nodes.length, 1, 'one root node');
  assert.equal(state.nodes[0].id, 't-1');
  assert.equal(state.nodes[0].parentId, null);
  assert.equal(state.nodes[0].question, 'How do trees work?');
  assert.equal(state.nodes[0].questionMessageId, 'q1');
  assert.equal(state.nodes[0].answerMessageId, 'a1');
  assert.equal(state.seedInjected, false);
  console.log('1. root question + answer: OK');
}

// --- 2. anchored branch: inject then question, then answer ---
{
  const log = [
    turnStart(1),
    userMsg('q1', 'root q'),
    assistantMsg(1, 'a1'),
    turnEnd(1),
    turnStart(2),
    chatTreeMsg('t-2', 't-1', { messageId: 'a1', start: 0, end: 5, text: 'selected span' }, 'what is a leaf?'),
    userMsg('q2', '> "selected span"\n\nwhat is a leaf?'),
    assistantMsg(2, 'a2'),
    turnEnd(2),
  ];
  const state = foldChatTreeLog(log);
  assert.equal(state.nodes.length, 2);
  const branch = state.nodes[1];
  assert.equal(branch.id, 't-2');
  assert.equal(branch.parentId, 't-1');
  assert.equal(branch.question, 'what is a leaf?');
  assert.equal(branch.questionMessageId, 'q2', 'next user message attached');
  assert.equal(branch.answerMessageId, 'a2');
  assert.equal(resolveParentId(state, 'a1'), 't-1');
  assert.equal(resolveParentId(state, 'a2'), 't-2');
  assert.equal(resolveParentId(state, 'nope'), null);
  console.log('2. anchored branch fold: OK');
}

// --- 3. root id allocation continues after branches (deterministic) ---
{
  const log = [
    turnStart(1),
    chatTreeMsg('t-1', null, null, 'first branch is also a root'),
    userMsg('q1', 'first branch'),
    assistantMsg(1, 'a1'),
    turnEnd(1),
    turnStart(2),
    userMsg('q2', 'plain root question'),
    assistantMsg(2, 'a2'),
    turnEnd(2),
  ];
  const state = foldChatTreeLog(log);
  assert.equal(state.nodes.length, 2);
  assert.equal(state.nodes[0].id, 't-1');
  assert.equal(state.nodes[1].id, 't-2', 'root id continues the counter');
  assert.equal(state.nodes[1].parentId, null);
  console.log('3. root id allocation: OK');
}

// --- 4. seed message sets the flag ---
{
  const seed = ev('user/message', {
    id: 'm-seed',
    content: [{ type: 'text', text: '<chat-tree convention>' }],
    source: { kind: 'chat-tree', seed: true },
  });
  const state = foldChatTreeLog([seed]);
  assert.equal(state.seedInjected, true);
  assert.equal(state.nodes.length, 0);
  console.log('4. seed flag: OK');
}

// --- 5. other plugin injections are ignored ---
{
  const log = [
    turnStart(1),
    ev('user/message', { id: 'm-inj', content: [{ type: 'text', text: 'file changed' }], source: { kind: 'plugin', plugin: 'agent-instructions', form: 'notice', summary: 'file changed' } }),
    userMsg('q1', 'real question'),
    assistantMsg(1, 'a1'),
    turnEnd(1),
  ];
  const state = foldChatTreeLog(log);
  assert.equal(state.nodes.length, 1);
  assert.equal(state.nodes[0].questionMessageId, 'q1');
  console.log('5. foreign injections ignored: OK');
}

// --- 5b. checkpoint restores the tree (post-compaction scenario) ---
{
  const log = [
    ev('user/message', {
      id: 'm-ck',
      content: [{ type: 'text', text: '<chat-tree checkpoint>' }],
      source: {
        kind: 'chat-tree',
        checkpoint: true,
        nodes: [
          { id: 't-1', parentId: null, anchor: null, question: 'root', createdAt: 1 },
          { id: 't-2', parentId: 't-1', anchor: { messageId: 'a1', start: 0, end: 2, text: 'ab' }, question: 'leaf', createdAt: 2 },
        ],
      },
    }),
  ];
  const state = foldChatTreeLog(log);
  assert.equal(state.nodes.length, 2);
  assert.equal(state.nodes[0].id, 't-1');
  assert.equal(state.nodes[1].id, 't-2');
  assert.equal(state.nodes[1].parentId, 't-1');
  assert.equal(state.seedInjected, true);
  console.log('5b. checkpoint restore: OK');
}

// --- 6. empty log ---
{
  const state = foldChatTreeLog([]);
  assert.equal(state.nodes.length, 0);
  assert.equal(state.seedInjected, false);
  console.log('6. empty log: OK');
}

console.log('ALL FOLD TESTS PASSED');
