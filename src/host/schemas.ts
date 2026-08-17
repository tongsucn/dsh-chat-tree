/**
 * Shared zod schemas: Remote wire codecs (Typert artifacts) and the chatTree
 * projection view. Kept in one module so the hand-written generated artifacts
 * and the projection unit cannot drift.
 */
import { z } from 'zod';

export const chatTreeAnchorSchema = z.object({
  messageId: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  text: z.string(),
}).readonly();

export const chatTreeAskRequestSchema = z.object({
  sessionId: z.string().min(1),
  anchor: z.union([chatTreeAnchorSchema, z.null()]).readonly(),
  question: z.string(),
}).readonly();

export const chatTreeAskAcceptedSchema = z.object({
  accepted: z.literal(true),
  nodeId: z.string().min(1),
}).readonly();

export const chatTreeAskInvalidSessionSchema = z.object({
  code: z.literal('invalid-session'),
  sessionId: z.string().min(1),
}).readonly();

export const chatTreeAskAnchorNotFoundSchema = z.object({
  code: z.literal('anchor-not-found'),
  messageId: z.string().min(1),
}).readonly();

export const chatTreeAskResultSchema = z.union([
  z.object({ ok: z.literal(true), value: chatTreeAskAcceptedSchema }).readonly(),
  z.object({ ok: z.literal(false), error: chatTreeAskInvalidSessionSchema }).readonly(),
  z.object({ ok: z.literal(false), error: chatTreeAskAnchorNotFoundSchema }).readonly(),
]);

/** One tree node as published to the browser (content is looked up by seq). */
export const chatTreeProjectionNodeSchema = z.object({
  id: z.string().min(1),
  parentId: z.union([z.string(), z.null()]),
  anchor: z.union([chatTreeAnchorSchema, z.null()]),
  question: z.string(),
  questionSeq: z.union([z.number().int().nonnegative(), z.null()]),
  answerSeq: z.union([z.number().int().nonnegative(), z.null()]),
  answerMessageId: z.union([z.string().min(1), z.null()]),
  createdAt: z.number(),
}).readonly();

/** View shape of the chatTree projection (what the browser reads). */
export const chatTreeProjectionSchema = z.object({
  version: z.literal(3),
  seedInjected: z.boolean(),
  nodes: z.array(chatTreeProjectionNodeSchema),
}).readonly();

export type ChatTreeProjectionView = z.infer<typeof chatTreeProjectionSchema>;
