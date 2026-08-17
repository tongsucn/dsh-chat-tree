/**
 * chatTree session projection unit.
 *
 * Registers into the session-projection seam (when composed): the browser
 * reads the full tree through `useProjection('chatTree')` regardless of
 * event-window paging. The fold itself is shared with the host service.
 */
import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-session-projection';
import { chatTreeProjectionSchema, type ChatTreeProjectionView } from './schemas.ts';
import { foldChatTreeEvent, initChatTreeFold, type ChatTreeFoldState } from './fold.ts';

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    chatTree: ChatTreeProjectionView;
  }
}

/** Register the chatTree unit on the projection seam (effect-bound). */
export function registerChatTreeProjection(ctx: Context): void {
  ctx.inject(['sessionProjections'], (projectionCtx) => {
    projectionCtx.sessionProjections.register({
      key: 'chatTree',
      schema: chatTreeProjectionSchema,
      init: initChatTreeFold,
      apply: (state, event) => foldChatTreeEvent(state, event),
      view: (state) => ({
        version: 1,
        seedInjected: state.seedInjected,
        nodes: state.nodes.map((node) => ({
          id: node.id,
          parentId: node.parentId,
          anchor: node.anchor,
          question: node.question,
          questionMessageId: node.questionMessageId,
          answerMessageId: node.answerMessageId,
          createdAt: node.createdAt,
        })),
      }),
      stateVersion: 1,
    });
  });
}
