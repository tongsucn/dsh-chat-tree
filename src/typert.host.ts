/**
 * Host-face Typert manifest for dsh-chat-tree (hand-written equivalent of the
 * output of @deepseek-ai/dsh-typert-generator — see packages like
 * dsh-message-feedback for the generated reference shape).
 *
 * dsh-typert-loader discovers this artifact through the package's
 * `./typert` exports subpath and registers it into `ctx.typert`, which the
 * API gateway consults to validate and dispatch Remote invocations.
 */
import { chatTreeAskRequestSchema, chatTreeAskResultSchema } from './host/schemas.ts';

/** One shared invocation descriptor (host manifest and client contribution both consume it). */
export const chatTreeAskDescriptor = {
  id: 'dsh-chat-tree#chatTree/ask',
  service: 'chatTree',
  namespace: 'chatTree',
  method: 'ask',
  invocation: { kind: 'direct' },
  parameters: [
    {
      name: 'request',
      wire: 'request',
      source: 'json',
      codec: {
        mode: 'strict',
        typeSymbol: 'dsh-chat-tree/types#ChatTreeAskRequest',
        schema: chatTreeAskRequestSchema,
      },
    },
  ],
  result: {
    mode: 'strict',
    typeSymbol: 'dsh-chat-tree/types#ChatTreeAskResult',
    schema: chatTreeAskResultSchema,
  },
  sourceLocation: { file: 'src/index.ts', line: 1, column: 1 },
} as const;

export const TYPERT = {
  package: 'dsh-chat-tree',
  face: 'host',
  schemas: [],
  invocations: [chatTreeAskDescriptor],
  model: {
    services: [
      {
        description: 'Accepts anchored follow-up questions for tree-structured conversations.',
        summary: 'Anchored follow-up questions.',
        tags: [],
        jsDoc: '/**\n * Accepts one anchored follow-up question.\n */',
        key: 'chatTree',
        exportName: 'ChatTreeService',
        members: [
          {
            kind: 'method',
            name: 'ask',
            signature: "@Remote('ask') async ask(request: ChatTreeAskRequest): Promise<ChatTreeAskResult>",
            summary: 'Accept one anchored follow-up question.',
            jsDoc: '/**\n * Accept one anchored follow-up question.\n * @param request - the anchored question payload.\n */',
          },
        ],
        types: [
          {
            name: 'ChatTreeAnchor',
            declaration: 'export interface ChatTreeAnchor {\n    readonly messageId: string;\n    readonly start: number;\n    readonly end: number;\n    readonly text: string;\n}',
          },
          {
            name: 'ChatTreeAskRequest',
            declaration: 'export interface ChatTreeAskRequest {\n    readonly sessionId: string;\n    readonly anchor: ChatTreeAnchor | null;\n    readonly question: string;\n}',
          },
          {
            name: 'ChatTreeAskAccepted',
            declaration: 'export interface ChatTreeAskAccepted {\n    readonly accepted: true;\n    readonly nodeId: string;\n}',
          },
          {
            name: 'ChatTreeAskInvalidSession',
            declaration: 'export interface ChatTreeAskInvalidSession {\n    readonly code: \'invalid-session\';\n    readonly sessionId: string;\n}',
          },
          {
            name: 'ChatTreeAskAnchorNotFound',
            declaration: 'export interface ChatTreeAskAnchorNotFound {\n    readonly code: \'anchor-not-found\';\n    readonly messageId: string;\n}',
          },
          {
            name: 'ChatTreeAskResult',
            declaration: 'export type ChatTreeAskResult =\n  | { readonly ok: true; readonly value: ChatTreeAskAccepted }\n  | { readonly ok: false; readonly error: ChatTreeAskInvalidSession | ChatTreeAskAnchorNotFound };',
          },
        ],
      },
    ],
    events: [],
    objects: [],
  },
};

export default TYPERT;
