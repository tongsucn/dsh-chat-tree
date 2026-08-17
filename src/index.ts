/**
 * dsh-chat-tree host face.
 *
 * The ChatTreeService is a Typert Remote service: the browser calls
 * `chatTree.ask(...)` through the API gateway. In v0 it only validates and
 * acknowledges the request; the injection + follow-up pipeline lands in
 * phase 1.
 */
import { Context } from '@deepseek-ai/cordis';
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeAskRequest, ChatTreeAskResult } from './types/types.ts';

declare module '@deepseek-ai/cordis' {
  interface Context {
    chatTree: ChatTreeService;
  }
}

export class ChatTreeService extends TypertRemoteService {
  constructor(ctx: Context) {
    super(ctx, 'chatTree');
  }

  /**
   * Accept one anchored follow-up question. v0: log and acknowledge.
   * @param request - the anchored question payload.
   */
  @Remote('ask')
  async ask(request: ChatTreeAskRequest): Promise<ChatTreeAskResult> {
    this.ctx.logger.info('[chat-tree] ask received', JSON.stringify(request));
    return { ok: true, value: { accepted: true } };
  }
}

export default ChatTreeService;
