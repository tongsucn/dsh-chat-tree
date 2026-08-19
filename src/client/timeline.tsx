/**
 * Chat-timeline 追问 entry: rendered inside every finalized assistant
 * message's action strip (conversation.chat.assistant-actions slot).
 *
 * Two entry points, both anchored to the chatTree node whose answer is this
 * message:
 *
 *  1. select a span inside the message → right-click → the native menu is
 *     replaced by the floating 追问 composer (contextmenu hijack)
 *  2. hover the message → click the "💬 追问" action (uses the current
 *     selection when it belongs to this message, otherwise a hint)
 *
 * The composer reuses the same AskPanel as the Tree view and sends through
 * chatTree.ask; the new branch shows up in the Tree tab.
 */
import { useEffect, useRef, useState } from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeAskRequest, ChatTreeAskResult } from '../types/types.ts';
import { AskPanel, buildAnchor, contentText, type AskDraft, type Rect } from './ask.tsx';

/** Business props provided by the registration inject factory. */
export interface TimelineAskInjected {
  ask: (request: ChatTreeAskRequest) => Promise<RemoteResult<ChatTreeAskResult>>;
}

export type TimelineAskActionProps = PropsRuntime<'conversation.chat.assistant-actions'> & TimelineAskInjected;

/**
 * The turn-tail flow item holding this message's action strip.
 * Chat-view nodes render one flow item each; the assistant message body lives
 * in the nearest PRECEDING flow item of kind `assistant-step` (the closing
 * step of the same turn), so the strip and the body are different flow items.
 */
const FLOW_ITEM = '[data-chat-flow-key]';

export function TimelineAskAction({ messageId, sessionId, useSession, useProjection, ask }: TimelineAskActionProps): React.JSX.Element | null {
  const snapshot = useSession((s) => s);
  const tree = useProjection('chatTree');
  const node = (tree?.nodes ?? []).find((candidate) => candidate.answerMessageId === messageId) ?? null;
  const answerText = node ? contentText(snapshot?.nodes ?? [], node.answerSeq) : null;

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [draft, setDraft] = useState<AskDraft | null>(null);
  const [hint, setHint] = useState<{ x: number; y: number; text: string } | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);

  /** This message's assistant-body flow item (nearest preceding assistant-step). */
  const messageWrap = (): Element | null => {
    const tail = buttonRef.current?.closest(FLOW_ITEM) ?? null;
    if (!tail) return null;
    let prev = tail.previousElementSibling;
    while (prev) {
      if (prev.getAttribute('data-chat-flow-kind') === 'assistant-step') return prev;
      prev = prev.previousElementSibling;
    }
    return null;
  };

  const showHint = (x: number, y: number, text: string): void => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint({ x, y, text });
    hintTimer.current = setTimeout(() => setHint(null), 2600);
  };

  /**
   * The current selection as a follow-up anchor, but only when it starts
   * inside THIS message's DOM node and matches this message's answer text.
   */
  const selectionInMessage = (): { selected: string; rect: Rect } | null => {
    if (!answerText) return null;
    const selection = window.getSelection();
    if (!selection) return null;
    const selected = selection.toString().trim();
    if (!selected || selected.length === 0 || selected.length > 2000) return null;
    if (!answerText.includes(selected)) return null;
    const anchorEl = selection.anchorNode?.nodeType === Node.ELEMENT_NODE
      ? (selection.anchorNode as Element)
      : (selection.anchorNode?.parentElement ?? null);
    const mine = messageWrap();
    if (!mine || !anchorEl) return null;
    // The selection must start inside THIS message's body flow item.
    const anchorFlow = anchorEl.closest?.(FLOW_ITEM) ?? null;
    if (anchorFlow !== mine) return null;
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!range || !rect || (rect.width === 0 && rect.height === 0)) return null;
    return { selected, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
  };

  const openAsk = (hit: { selected: string; rect: Rect }): void => {
    if (!node || !answerText) return;
    const anchor = buildAnchor(node, answerText, hit.selected);
    if (!anchor) return;
    setDraft({ node, anchor, rect: hit.rect });
  };

  // Hijack right-click on selections inside this message.
  useEffect(() => {
    if (!node || !answerText) return;
    const onContextMenu = (event: MouseEvent): void => {
      const target = event.target as Element | null;
      // Our own UI (composer, tree, this button) handles its own gestures.
      if (target?.closest?.('[data-chat-tree-ui]')) return;
      const hit = selectionInMessage();
      if (!hit) return;
      event.preventDefault();
      openAsk(hit);
    };
    document.addEventListener('contextmenu', onContextMenu);
    return () => document.removeEventListener('contextmenu', onContextMenu);
    // Re-attach whenever the projection node or answer text changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node, answerText, messageId]);

  const onAskClick = (event: React.MouseEvent): void => {
    const hit = selectionInMessage();
    if (hit) {
      openAsk(hit);
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    showHint(rect.x - 60, rect.y - 30, '先选中这段答复中的文字，再点这里');
  };

  const submitAsk = async (question: string): Promise<void> => {
    if (!sessionId || !draft) return;
    const result = await ask({ sessionId, anchor: draft.anchor, question });
    setLastResult(result.ok ? '✅ 分支已创建，可在 Tree 标签页查看' : '❌ ' + (result.error.code ?? 'unknown'));
    setDraft(null);
  };

  if (!node || !answerText) return null;

  return (
    <>
      <button
        ref={buttonRef}
        data-chat-tree-ui
        onClick={onAskClick}
        onContextMenu={(event) => {
          const hit = selectionInMessage();
          if (hit) {
            event.preventDefault();
            openAsk(hit);
          }
        }}
        title="追问此段（先选中这段答复中的文字）"
        style={{
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          fontSize: '12px',
          padding: '2px 4px',
          opacity: 0.85,
          color: 'inherit',
        }}
      >
        💬 追问
      </button>
      {draft ? <AskPanel draft={draft} onCancel={() => setDraft(null)} onSubmit={submitAsk} /> : null}
      {lastResult ? (
        <span
          style={{
            position: 'fixed',
            right: '16px',
            bottom: '12px',
            zIndex: 1003,
            fontSize: '11.5px',
            opacity: 0.9,
            background: 'var(--dsw-alias-bg-layer-1, #fff)',
            color: 'var(--dsw-alias-label-primary, #1a1a1a)',
            border: '1px solid var(--dsw-alias-border-l2, #ccc)',
            borderRadius: '6px',
            padding: '4px 10px',
          }}
        >
          {lastResult}
        </span>
      ) : null}
      {hint ? (
        <div
          style={{
            position: 'fixed',
            zIndex: 1002,
            left: Math.max(8, Math.min(hint.x, window.innerWidth - 280)),
            top: Math.max(8, hint.y),
            background: 'var(--dsw-alias-bg-overlay, #333)',
            color: 'var(--dsw-alias-label-primary, #fff)',
            borderRadius: '6px',
            padding: '4px 10px',
            fontSize: '11.5px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
            pointerEvents: 'none',
          }}
        >
          {hint.text}
        </div>
      ) : null}
    </>
  );
}
