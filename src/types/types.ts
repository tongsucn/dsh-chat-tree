/**
 * Wire types for the chat-tree Remote surface.
 *
 * These types describe one anchored follow-up request ("ask"). In later
 * phases the host turns it into an injected <branch> context message plus a
 * follow-up user message; this file owns only the wire contract.
 */

/** A stable anchor into one assistant message: message id plus a normalized plain-text offset range. */
export interface ChatTreeAnchor {
  readonly messageId: string;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** One anchored follow-up request. `anchor` is null for unanchored root questions. */
export interface ChatTreeAskRequest {
  readonly sessionId: string;
  readonly anchor: ChatTreeAnchor | null;
  readonly question: string;
}

/** Accepted: the question was queued as a normal follow-up turn (v0 behavior). */
export interface ChatTreeAskAccepted {
  readonly accepted: true;
}

/** Rejected because the addressed session is not live on this host. */
export interface ChatTreeAskInvalidSession {
  readonly code: 'invalid-session';
  readonly sessionId: string;
}

export type ChatTreeAskResult =
  | { readonly ok: true; readonly value: ChatTreeAskAccepted }
  | { readonly ok: false; readonly error: ChatTreeAskInvalidSession };
