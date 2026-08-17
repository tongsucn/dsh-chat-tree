/**
 * Client-face Remote contribution for dsh-chat-tree (hand-written equivalent
 * of the output of @deepseek-ai/dsh-typert-generator).
 *
 * The client plugin mounts this through `ctx.remote.$mount(...)`, which
 * installs the `chatTree` namespace and its `ask` method on the browser
 * Remote service. The module augmentation below projects the typed surface.
 */
import { z } from 'zod';
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol';
import { chatTreeAskDescriptor } from '../typert.host.ts';
import type { ChatTreeAskRequest, ChatTreeAskResult } from '../types/types.ts';

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespace$6368617454726565 {
    ask: (request: ChatTreeAskRequest) => Promise<RemoteResult<ChatTreeAskResult>>;
  }
  interface TypertRemoteMap {
    'chatTree/ask': (request: ChatTreeAskRequest) => Promise<RemoteResult<ChatTreeAskResult>>;
  }
  interface TypertRemoteNamespaceMap {
    chatTree: TypertRemoteNamespace$6368617454726565;
  }
}

export const TYPERT_REMOTE: TypertRemoteContribution = {
  package: 'dsh-chat-tree',
  descriptors: [chatTreeAskDescriptor],
};

export default TYPERT_REMOTE;
