/**
 * Wire types and message-source types for dsh-chat-tree.
 *
 * The tree is never stored separately: every mutation is a `user/message`
 * log event whose source carries the structured chat-tree payload, so the
 * tree rebuilds deterministically from the session log.
 */

/** A stable anchor into one assistant message: message id plus a normalized plain-text offset range. */
export interface ChatTreeAnchor {
  readonly messageId: string;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/**
 * Producer-declared source for chat-tree injected context.
 *
 * Extends the merge-extensible MessageSourceMap (dsh-llm): the timeline
 * renders these as collapsed context rows; the tree view reads the structured
 * fields directly.
 */
export interface ChatTreeSourceNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly anchor: ChatTreeAnchor | null;
  readonly question: string;
  readonly createdAt: number;
}

export type ChatTreeSource =
  /** Session-start convention message explaining the tree notation. */
  | { readonly kind: 'chat-tree'; readonly seed: true }
  /** Full-tree checkpoint: the complete node list (survives compaction). */
  | { readonly kind: 'chat-tree'; readonly checkpoint: true; readonly nodes: readonly ChatTreeSourceNode[] }
  /** One branch descriptor: a new node anchored to a span of an answer. */
  | {
      readonly kind: 'chat-tree';
      readonly nodeId: string;
      readonly parentId: string | null;
      readonly anchor: ChatTreeAnchor | null;
      readonly question: string;
    };

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'chat-tree': ChatTreeSource;
  }
}

/** The chatTree projection value type (declared here so host and client share it). */
export interface ChatTreeProjectionNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly anchor: ChatTreeAnchor | null;
  readonly question: string;
  readonly questionSeq: number | null;
  readonly answerSeq: number | null;
  readonly answerMessageId: string | null;
  readonly createdAt: number;
}

export interface ChatTreeProjectionView {
  readonly version: 3;
  readonly seedInjected: boolean;
  readonly nodes: readonly ChatTreeProjectionNode[];
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    chatTree: ChatTreeProjectionView;
  }
}

/** One anchored follow-up request. `anchor` is null for unanchored root questions. */
export interface ChatTreeAskRequest {
  readonly sessionId: string;
  readonly anchor: ChatTreeAnchor | null;
  readonly question: string;
}

/** Accepted: the branch was created and the follow-up queued as a normal turn. */
export interface ChatTreeAskAccepted {
  readonly accepted: true;
  /** Allocated branch id (e.g. `t-5`). */
  readonly nodeId: string;
}

/** Rejected because the addressed session is not live on this host. */
export interface ChatTreeAskInvalidSession {
  readonly code: 'invalid-session';
  readonly sessionId: string;
}

/** Rejected because the anchor message does not belong to any tree node's answer. */
export interface ChatTreeAskAnchorNotFound {
  readonly code: 'anchor-not-found';
  readonly messageId: string;
}

export type ChatTreeAskResult =
  | { readonly ok: true; readonly value: ChatTreeAskAccepted }
  | { readonly ok: false; readonly error: ChatTreeAskInvalidSession | ChatTreeAskAnchorNotFound };
