/**
 * Host-face Typert manifest for dsh-chat-tree (hand-written equivalent of the
 * output of @deepseek-ai/dsh-typert-generator — see packages like
 * dsh-message-feedback for the generated reference shape).
 *
 * dsh-typert-loader discovers this artifact through the package's
 * `./typert` exports subpath and registers it into `ctx.typert`, which the
 * API gateway consults to validate and dispatch Remote invocations.
 */
import { z } from 'zod';

const anchorSchema = z.object({
  messageId: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  text: z.string(),
}).readonly();

const askRequestSchema = z.object({
  sessionId: z.string().min(1),
  anchor: z.union([anchorSchema, z.null()]).readonly(),
  question: z.string(),
}).readonly();

const askAcceptedSchema = z.object({
  accepted: z.literal(true),
}).readonly();

const askInvalidSessionSchema = z.object({
  code: z.literal('invalid-session'),
  sessionId: z.string().min(1),
}).readonly();

const askResultSchema = z.union([
  z.object({ ok: z.literal(true), value: askAcceptedSchema }).readonly(),
  z.object({ ok: z.literal(false), error: askInvalidSessionSchema }).readonly(),
]);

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
        schema: askRequestSchema,
      },
    },
  ],
  result: {
    mode: 'strict',
    typeSymbol: 'dsh-chat-tree/types#ChatTreeAskResult',
    schema: askResultSchema,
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
            declaration: 'export interface ChatTreeAskAccepted {\n    readonly accepted: true;\n}',
          },
          {
            name: 'ChatTreeAskInvalidSession',
            declaration: 'export interface ChatTreeAskInvalidSession {\n    readonly code: \'invalid-session\';\n    readonly sessionId: string;\n}',
          },
          {
            name: 'ChatTreeAskResult',
            declaration: 'export type ChatTreeAskResult =\n  | { readonly ok: true; readonly value: ChatTreeAskAccepted }\n  | { readonly ok: false; readonly error: ChatTreeAskInvalidSession };',
          },
        ],
      },
    ],
    events: [],
    objects: [],
  },
};

export default TYPERT;
