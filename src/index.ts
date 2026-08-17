/**
 * dsh-chat-tree host face.
 *
 * ChatTreeService is a Typert Remote service. The browser calls
 * `chatTree.ask(...)` for one anchored follow-up; the host then:
 *
 *   1. folds the session log into the current tree (id allocation, parent
 *      resolution, description text — everything derives from the log),
 *   2. injects the <branch> tree-description message via `agent.inject`
 *      (queued for the next pre-step, does not wake the driver),
 *   3. queues the question as an ordinary follow-up turn via
 *      `agent.followup` (wakes the driver; the pre-step claims both
 *      messages in order).
 *
 * The chatTree projection unit (see host/projection.ts) publishes the same
 * fold to the browser. A session-start hook injects the one-time convention
 * message when the log lacks it (dedup via the fold).
 */
import { Context, Service } from '@deepseek-ai/cordis';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Session, SessionId } from '@deepseek-ai/dsh-session';
import type { ChatTreeAskRequest, ChatTreeAskResult } from './types/types.ts';
import { foldChatTreeLog, resolveParentId, type ChatTreeNodeState } from './host/fold.ts';
import { branchNotice, checkpointText, questionText, SEED_TEXT } from './host/describe.ts';
import { registerChatTreeProjection } from './host/projection.ts';

declare module '@deepseek-ai/cordis' {
  interface Context {
    chatTree: ChatTreeService;
  }
}

const textBlock = (text: string): { type: 'text'; text: string } => ({ type: 'text', text });

/** Shared by the session-start hook: seed the convention, or checkpoint the tree. */
export function maybeInjectSeed(ctx: Context, agent: Agent): void {
  const state = foldChatTreeLog(agent.session.events);
  if (state.nodes.length > 0) {
    // Tree exists: publish a full checkpoint so the model (and, after a
    // compaction, the fold on restart) can rebuild the structure.
    agent.inject(createUserMessage({
      content: [textBlock(checkpointText(state))],
      source: {
        kind: 'chat-tree',
        checkpoint: true,
        nodes: state.nodes.map((node) => ({
          id: node.id,
          parentId: node.parentId,
          anchor: node.anchor,
          question: node.question,
          createdAt: node.createdAt,
        })),
      },
    }));
    ctx.logger.info('[chat-tree] tree checkpoint injected for session', agent.id);
    return;
  }
  if (state.seedInjected) return;
  agent.inject(createUserMessage({
    content: [textBlock(SEED_TEXT)],
    source: { kind: 'chat-tree', seed: true },
  }));
  ctx.logger.info('[chat-tree] seed convention injected for session', agent.id);
}

export class ChatTreeService extends TypertRemoteService {
  static inject = ['agents', 'sessions'];

  /** Per-session serialization of ask(): keeps id allocation race-free. */
  private readonly operationTails = new Map<SessionId, Promise<void>>();

  constructor(ctx: Context) {
    super(ctx, 'chatTree');
    registerChatTreeProjection(ctx);
    ctx.on('agent/session-start', ({ agent }) => {
      try {
        maybeInjectSeed(ctx, agent);
      } catch (error) {
        ctx.logger.warn('[chat-tree] seed injection failed', error);
      }
    });
  }

  /**
   * Accept one anchored follow-up question: allocate the branch id, inject
   * the tree-description message, then queue the question as a follow-up.
   */
  @Remote('ask')
  async ask(request: ChatTreeAskRequest): Promise<ChatTreeAskResult> {
    return this.enqueue(request.sessionId as SessionId, () => this.runAsk(request));
  }

  private async runAsk(request: ChatTreeAskRequest): Promise<ChatTreeAskResult> {
    const { sessionId, anchor, question } = request;
    const session = this.ctx.sessions.get(sessionId as SessionId);
    const agent = this.ctx.agents.get(sessionId as SessionId);
    if (!session || !agent) {
      return { ok: false, error: { code: 'invalid-session', sessionId } };
    }

    const state = foldChatTreeLog(session.events);

    let parentId: string | null = null;
    if (anchor) {
      parentId = resolveParentId(state, anchor.messageId);
      if (parentId === null) {
        return { ok: false, error: { code: 'anchor-not-found', messageId: anchor.messageId } };
      }
    }

    const nodeId = 't-' + String(state.nodes.length + 1);
    const node: ChatTreeNodeState = {
      id: nodeId,
      parentId,
      anchor: anchor ?? null,
      question,
      questionMessageId: null,
      questionSeq: null,
      answerMessageId: null,
      answerSeq: null,
      createdAt: Date.now(),
    };

    // 1. Inject the tree description BEFORE the question (same pre-step batch).
    agent.inject(createUserMessage({
      content: [textBlock(branchNotice(state, node))],
      source: {
        kind: 'chat-tree',
        nodeId,
        parentId,
        anchor: anchor ?? null,
        question,
      },
    }));

    // 2. Queue the question as an ordinary follow-up turn (wakes the driver).
    agent.followup(createUserMessage({
      content: [textBlock(questionText(anchor, question))],
      source: { kind: 'user' },
    }));

    this.ctx.logger.info('[chat-tree] branch accepted', { sessionId, nodeId, parentId });
    return { ok: true, value: { accepted: true, nodeId } };
  }

  private enqueue<T>(sessionId: SessionId, operation: () => Promise<T>): Promise<T> {
    const result = (this.operationTails.get(sessionId) ?? Promise.resolve()).then(operation, operation);
    const tail = result.then(() => void 0, () => void 0);
    this.operationTails.set(sessionId, tail);
    return result.finally(() => {
      if (this.operationTails.get(sessionId) === tail) this.operationTails.delete(sessionId);
    });
  }
}

export default ChatTreeService;
