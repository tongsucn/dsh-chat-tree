/**
 * dsh-chat-tree client face.
 *
 * A Cordis plugin entry booted by the web shell. It mounts the chatTree
 * Remote contribution and registers the "Tree" view tab through the
 * conversation view ring (conversation.view slot).
 *
 * The namespace service `remote.chatTree` is created by `$mount` during this
 * plugin's own apply, so it cannot be listed in the entry-level `inject`
 * (that would deadlock the entry against itself). Instead we wait for the
 * mount, then use `ctx.inject(['remote.chatTree'], ...)` — the namespace
 * resolves on the injection fiber, and the ask closure captures the
 * namespace instance directly (no per-call ctx resolution).
 */
import type { Context } from '@deepseek-ai/cordis';
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client';
import type { RemoteResult, TypertClientRemote } from '@deepseek-ai/dsh-typert-protocol';
import { TYPERT_REMOTE } from './remote.ts';
import { TreeView } from './view.tsx';
import { TimelineAskAction } from './timeline.tsx';
import type { ChatTreeAskRequest, ChatTreeAskResult } from '../types/types.ts';

/**
 * The `remote` service is provided by the api-remotes assembly; mirror its
 * Context declaration locally so this package type-checks without importing
 * that assembly's full type chain.
 */
declare module '@deepseek-ai/cordis' {
  interface Context {
    remote: TypertClientRemote;
  }
}

/** Client ctx service keys required by this plugin fiber. */
export const inject = ['slots', 'remote'];

/** Mount the chatTree Remote and register the Tree view tab. */
export function apply(ctx: ClientContext & Context): void {
  const slots = ctx.slots;
  const remote = ctx.remote;

  // Mount the Remote contribution; failures are loud (boot problem, not a UI bug).
  const mount = remote.$mount(TYPERT_REMOTE);
  mount.catch((error: unknown) => {
    console.error('[chat-tree] remote mount failed:', error);
  });

  // Register the views only after the namespace exists, and resolve the
  // namespace through an injection fiber so `remote.chatTree` is injectable.
  void mount.then(() => {
    ctx.inject(['remote.chatTree'], (injectCtx) => {
      const chatTreeRemote = injectCtx.remote.chatTree;
      const ask = async (request: ChatTreeAskRequest): Promise<RemoteResult<ChatTreeAskResult>> => {
        return chatTreeRemote.ask(request);
      };
      // Tree view tab (conversation.view ring).
      slots.inject('conversation.view', () =>
        slots.register({
          name: 'conversation.view',
          id: 'chat-tree',
          order: 10,
          label: () => 'Tree',
          inject: () => ({ ask }),
        }, TreeView),
      );
      // Chat-timeline 追问 entry: one action per finalized assistant message.
      slots.inject('conversation.chat.assistant-actions', () =>
        slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'chat-tree',
          order: 10,
          inject: () => ({ ask }),
        }, TimelineAskAction),
      );
    });
  });
}
