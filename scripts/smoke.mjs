/**
 * In-process smoke test: gateway dispatch of chatTree.ask without HTTP.
 * Exercises the exact code path the browser RPC takes on the host side:
 * descriptor resolution -> argument validation -> service call -> result
 * validation — with stubbed sessions/agents capturing the inject/followup
 * calls.
 */
import { Context } from '@deepseek-ai/cordis';
import TypertRegistry from '@deepseek-ai/dsh-typert-registry';
import TypertGateway from '@deepseek-ai/dsh-api-gateway';
import ChatTreeService from '../lib/index.js';
import { TYPERT } from '../lib/typert.host.js';

const calls = [];
const stubSession = { events: [] };
const stubAgent = {
  id: 'sess-1',
  session: stubSession,
  inject: (message) => calls.push(['inject', message]),
  followup: (message) => calls.push(['followup', message]),
};

const app = new Context();
app.provide('sessions', { get: (id) => (id === 'sess-1' ? stubSession : undefined) });
app.provide('agents', { get: (id) => (id === 'sess-1' ? stubAgent : undefined) });
app.plugin(TypertRegistry);
app.plugin(TypertGateway);
app.plugin(ChatTreeService);

const waitFor = async (probe, label) => {
  for (let i = 0; i < 50; i++) {
    const value = probe();
    if (value !== undefined && value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('timeout waiting for ' + label);
};

const gateway = await waitFor(() => app.typertGateway, 'typertGateway');
await waitFor(() => app.typert, 'typert');
await waitFor(() => app.chatTree, 'chatTree');

// Register the manifest exactly as typert-loader does (ctx.typert.register).
const dispose = app.typert.register(TYPERT);

// 1. happy path
const ok = await gateway.invoke({
  namespace: 'chatTree',
  method: 'ask',
  args: { request: { sessionId: 'sess-1', anchor: null, question: 'hello tree' } },
});
console.log('1. happy path:', JSON.stringify(ok));
console.log('   calls:', calls.map(([kind]) => kind).join(' -> '), '| nodeId:', calls[1] && calls[1][1].source.nodeId);

// 2. invalid payload must be rejected by the codec
try {
  await gateway.invoke({
    namespace: 'chatTree',
    method: 'ask',
    args: { request: { sessionId: '', anchor: null, question: 42 } },
  });
  console.log('2. ERROR: invalid payload was accepted');
} catch (e) {
  console.log('2. invalid payload rejected:', e.constructor.name);
}

// 3. unknown method must fail
try {
  await gateway.invoke({ namespace: 'chatTree', method: 'nope', args: {} });
  console.log('3. ERROR: unknown method was accepted');
} catch (e) {
  console.log('3. unknown method rejected:', e.constructor.name);
}

dispose();
console.log('SMOKE OK');
