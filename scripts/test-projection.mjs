/**
 * Projection integration test: the chatTree unit folded by the REAL
 * session-projection registry over a REAL (detached) session log.
 */
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { Session } from '@deepseek-ai/dsh-session';
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection';
import ChatTreeService from '../lib/index.js';

const app = new Context();
app.provide('sessions', { get: () => undefined });
app.provide('agents', { get: () => undefined });
app.plugin(SessionProjectionRegistry);
app.plugin(ChatTreeService);

const waitFor = async (probe, label) => {
  for (let i = 0; i < 50; i++) {
    const value = probe();
    if (value !== undefined && value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timeout waiting for ' + label);
};
await waitFor(() => app.sessionProjections, 'sessionProjections');

// Build a detached session with a root Q&A + one anchored branch.
let seq = 0;
const ev = (type, data) => ({ seq: seq++, type, time: Date.now(), data });
const surface = (type, data) => ({ seq: seq++, type, time: Date.now(), data, surfaceOp: 'append' });
const log = [
  ev('turn/start', { turn: 1 }),
  surface('user/message', {
    id: 'q1',
    role: 'user',
    content: [{ type: 'text', text: 'root question' }],
    source: { kind: 'user' },
  }),
  surface('assistant/message', {
    turn: 1, step: 0,
    message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: 'answer' }], source: { kind: 'model', provider: 'x', model: 'y' } },
  }),
  ev('turn/end', { turn: 1, reason: 'complete' }),
  ev('turn/start', { turn: 2 }),
  surface('user/message', {
    id: 'm-b1',
    role: 'user',
    content: [{ type: 'text', text: '<branch>' }],
    source: { kind: 'chat-tree', nodeId: 't-2', parentId: 't-1', anchor: { messageId: 'a1', start: 0, end: 6, text: 'answer' }, question: 'leaf q?' },
  }),
  surface('user/message', {
    id: 'q2',
    role: 'user',
    content: [{ type: 'text', text: '> "answer"\n\nleaf q?' }],
    source: { kind: 'user' },
  }),
  surface('assistant/message', {
    turn: 2, step: 0,
    message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: 'leaf answer' }], source: { kind: 'model', provider: 'x', model: 'y' } },
  }),
  ev('turn/end', { turn: 2, reason: 'complete' }),
];

const session = Session.create('sess-proj-1' /* @ts-ignore */, log);
const snapshot = app.sessionProjections.snapshot(session);
const tree = snapshot.values['chatTree'];

assert.ok(tree, 'chatTree projection present');
assert.equal(tree.version, 3);
assert.equal(tree.nodes.length, 2);
assert.equal(tree.nodes[0].id, 't-1');
assert.equal(tree.nodes[0].answerSeq, 2);
assert.equal(tree.nodes[1].id, 't-2');
assert.equal(tree.nodes[1].parentId, 't-1');
assert.equal(tree.nodes[1].question, 'leaf q?');
assert.equal(tree.nodes[1].questionSeq, 6);
assert.equal(tree.nodes[1].answerSeq, 7);
assert.equal(tree.nodes[1].answerMessageId, 'a2');
assert.equal(tree.seedInjected, false);
console.log('projection snapshot:', JSON.stringify(tree, null, 1));

// Seed in the log flips the flag.
seq = 0;
const seededSession = Session.create('sess-proj-2' /* @ts-ignore */, [
  surface('user/message', { id: 'm-s', role: 'user', content: [{ type: 'text', text: 'seed' }], source: { kind: 'chat-tree', seed: true } }),
]);
const seeded = app.sessionProjections.snapshot(seededSession).values['chatTree'];
assert.equal(seeded.seedInjected, true);
assert.equal(seeded.nodes.length, 0);
console.log('PROJECTION TESTS PASSED');
