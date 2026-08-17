/**
 * Chat-tree fold: a pure function from session log events to the tree state.
 *
 * Both the host service (id allocation, description text) and the chatTree
 * projection unit (client read model) consume this fold, so the tree is
 * always a deterministic projection of the log — no separate state store.
 *
 * Event rules:
 * - `user/message` with source.kind 'chat-tree' and a nodeId creates the
 *   branch node (the injected <branch> descriptor).
 * - The NEXT `user/message` with source.kind 'user' is that branch's
 *   question (attach questionMessageId). A user message without a pending
 *   branch creates a root node instead (every unanchored question is a new
 *   top-level branch, decision D2).
 * - The last `assistant/message` of a question's turn becomes the node's
 *   answer (attached at `turn/end`).
 */
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type { ChatTreeAnchor } from '../types/types.ts';

/** One tree node as folded from the log. */
export interface ChatTreeNodeState {
  readonly id: string;
  readonly parentId: string | null;
  readonly anchor: ChatTreeAnchor | null;
  readonly question: string;
  readonly questionMessageId: string | null;
  /** Event seq of the question user/message (client content lookup). */
  readonly questionSeq: number | null;
  readonly answerMessageId: string | null;
  /** Event seq of the answer assistant/message (client content lookup). */
  readonly answerSeq: number | null;
  readonly createdAt: number;
}

/** Mutable fold state; apply() returns a new reference whenever it changes. */
export interface ChatTreeFoldState {
  readonly nodes: readonly ChatTreeNodeState[];
  readonly seedInjected: boolean;
  /** Branch descriptor awaiting its follow-up user message. */
  readonly pendingBranchId: string | null;
  readonly currentTurn: number | null;
  /** question message id -> owning turn number. */
  readonly questionTurns: ReadonlyMap<string, number>;
  /** turn number -> last assistant message id of that turn. */
  readonly lastAssistant: ReadonlyMap<number, string>;
  /** turn number -> event seq of the last assistant message of that turn. */
  readonly lastAssistantSeq: ReadonlyMap<number, number>;
}

export function initChatTreeFold(): ChatTreeFoldState {
  return {
    nodes: [],
    seedInjected: false,
    pendingBranchId: null,
    currentTurn: null,
    questionTurns: new Map(),
    lastAssistant: new Map(),
    lastAssistantSeq: new Map(),
  };
}

interface SourceRecord {
  kind?: unknown;
  seed?: unknown;
  checkpoint?: unknown;
  nodes?: unknown;
  nodeId?: unknown;
  parentId?: unknown;
  anchor?: unknown;
  question?: unknown;
}

/** Defensive read of the logged source (the wire union is merge-extensible; compaction may rewrite shapes). */
function readSource(data: unknown): SourceRecord {
  if (typeof data !== 'object' || data === null) return {};
  return data as SourceRecord;
}

export function foldChatTreeEvent(state: ChatTreeFoldState, event: SessionEvent): ChatTreeFoldState {
  switch (event.type) {
    case 'turn/start': {
      if (state.currentTurn === event.data.turn) return state;
      return { ...state, currentTurn: event.data.turn };
    }
    case 'user/message': {
      const source = readSource(event.data.source);
      if (source.kind === 'chat-tree') {
        if (source.seed === true) {
          return state.seedInjected ? state : { ...state, seedInjected: true };
        }
        if (source.checkpoint === true) {
          // Full-tree checkpoint: replace the node list (restores the tree
          // after compaction consumed the per-branch messages).
          if (!Array.isArray(source.nodes) || source.nodes.length === 0) return state;
          const nodes: ChatTreeNodeState[] = [];
          for (const record of source.nodes) {
            if (typeof record !== 'object' || record === null) continue;
            const candidate = record as { id?: unknown; parentId?: unknown; anchor?: unknown; question?: unknown; createdAt?: unknown };
            if (typeof candidate.id !== 'string' || candidate.id.length === 0) continue;
            nodes.push({
              id: candidate.id,
              parentId: typeof candidate.parentId === 'string' ? candidate.parentId : null,
              anchor: isAnchor(candidate.anchor) ? candidate.anchor : null,
              question: typeof candidate.question === 'string' ? candidate.question : '',
              questionMessageId: null,
              questionSeq: null,
              answerMessageId: null,
              answerSeq: null,
              createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : event.time,
            });
          }
          if (nodes.length === 0) return state;
          return { ...state, nodes, seedInjected: true, pendingBranchId: null };
        }
        const nodeId = typeof source.nodeId === 'string' && source.nodeId.length > 0 ? source.nodeId : null;
        if (nodeId === null) return state;
        const parentId = typeof source.parentId === 'string' ? source.parentId : null;
        const anchor = isAnchor(source.anchor) ? source.anchor : null;
        const question = typeof source.question === 'string' ? source.question : '';
        const node: ChatTreeNodeState = {
          id: nodeId,
          parentId,
          anchor,
          question,
          questionMessageId: null,
          questionSeq: null,
          answerMessageId: null,
          answerSeq: null,
          createdAt: event.time,
        };
        return {
          ...state,
          nodes: [...state.nodes, node],
          pendingBranchId: nodeId,
        };
      }
      if (source.kind === 'user') {
        const messageId = readMessageId(event.data);
        if (messageId === null) return state;
        const questionTurns = new Map(state.questionTurns);
        if (state.currentTurn !== null) questionTurns.set(messageId, state.currentTurn);
        if (state.pendingBranchId !== null) {
          // Attach this question to the pending branch.
          const nodes = state.nodes.map((node) =>
            node.id === state.pendingBranchId
              ? { ...node, questionMessageId: messageId, questionSeq: event.seq }
              : node,
          );
          return { ...state, nodes, pendingBranchId: null, questionTurns };
        }
        // Unanchored question -> new root branch (decision D2).
        const node: ChatTreeNodeState = {
          id: 't-' + String(state.nodes.length + 1),
          parentId: null,
          anchor: null,
          question: plainText(event.data),
          questionMessageId: messageId,
          questionSeq: event.seq,
          answerMessageId: null,
          answerSeq: null,
          createdAt: event.time,
        };
        return { ...state, nodes: [...state.nodes, node], questionTurns };
      }
      return state;
    }
    case 'assistant/message': {
      const messageId = readMessageId(event.data.message);
      if (messageId === null) return state;
      const lastAssistant = new Map(state.lastAssistant);
      lastAssistant.set(event.data.turn, messageId);
      const lastAssistantSeq = new Map(state.lastAssistantSeq);
      lastAssistantSeq.set(event.data.turn, event.seq);
      return { ...state, lastAssistant, lastAssistantSeq };
    }
    case 'turn/end': {
      const turn = event.data.turn;
      const answerId = state.lastAssistant.get(turn) ?? null;
      const answerSeq = state.lastAssistantSeq.get(turn) ?? null;
      if (answerId === null || answerSeq === null) return state;
      let changed = false;
      const questionTurns = state.questionTurns;
      const nodes = state.nodes.map((node) => {
        if (node.answerMessageId !== null || node.questionMessageId === null) return node;
        if (questionTurns.get(node.questionMessageId) !== turn) return node;
        changed = true;
        return { ...node, answerMessageId: answerId, answerSeq };
      });
      if (!changed) return state;
      return { ...state, nodes };
    }
    default:
      return state;
  }
}

export function foldChatTreeLog(events: readonly SessionEvent[]): ChatTreeFoldState {
  let state = initChatTreeFold();
  for (const event of events) state = foldChatTreeEvent(state, event);
  return state;
}

/** Resolve the node whose answer is the given message; null when none. */
export function resolveParentId(state: ChatTreeFoldState, messageId: string): string | null {
  for (const node of state.nodes) if (node.answerMessageId === messageId) return node.id;
  return null;
}

function isAnchor(value: unknown): value is ChatTreeAnchor {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.messageId === 'string' &&
    typeof record.start === 'number' &&
    typeof record.end === 'number' &&
    typeof record.text === 'string'
  );
}

function readMessageId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as { id?: unknown };
  return typeof record.id === 'string' && record.id.length > 0 ? record.id : null;
}

function plainText(data: unknown): string {
  if (typeof data !== 'object' || data === null) return '';
  const record = data as { content?: unknown };
  if (!Array.isArray(record.content)) return '';
  const parts: string[] = [];
  for (const block of record.content) {
    if (typeof block === 'object' && block !== null && (block as { type?: unknown }).type === 'text') {
      const text = (block as { text?: unknown }).text;
      if (typeof text === 'string') parts.push(text);
    }
  }
  return parts.join('\n');
}
