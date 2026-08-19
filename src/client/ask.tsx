/**
 * Shared anchored-follow-up UI pieces, used by both the Tree view and the
 * Chat-timeline 追问 entry.
 */
import { useState } from 'react';
import type { ChatTreeAnchor, ChatTreeProjectionNode } from '../types/types.ts';

// ── content helpers ───────────────────────────────────────────────────────

interface TextLike {
  kind?: unknown;
  type?: unknown;
  text?: unknown;
}

/** Concatenated plain text of one conversation node (by seq), or null when out of window. */
export function contentText(nodes: readonly { seq: number }[], seq: number | null): string | null {
  if (seq === null) return null;
  const node = nodes.find((candidate) => candidate.seq === seq);
  if (!node) return null;
  const record = node as { content?: unknown; blocks?: unknown };
  const blocks = Array.isArray(record.content) ? record.content : Array.isArray(record.blocks) ? record.blocks : [];
  const parts: string[] = [];
  for (const block of blocks as TextLike[]) {
    if (typeof block !== 'object' || block === null) continue;
    if (block.type === 'text' || block.kind === 'text') {
      if (typeof block.text === 'string') parts.push(block.text);
    }
  }
  return parts.length > 0 ? parts.join('\n') : null;
}

/** Build the wire anchor for one node answer from a selected substring. */
export function buildAnchor(node: ChatTreeProjectionNode, answerText: string, selection: string): ChatTreeAnchor | null {
  if (!node.answerMessageId) return null;
  const index = answerText.indexOf(selection);
  return {
    messageId: node.answerMessageId,
    start: index >= 0 ? index : 0,
    end: index >= 0 ? index + selection.length : selection.length,
    text: selection,
  };
}

// ── draft types ───────────────────────────────────────────────────────────

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AskDraft {
  node: ChatTreeProjectionNode;
  anchor: ChatTreeAnchor;
  rect: Rect;
}

export function clampRect(rect: Rect, width = 200, height = 120): { x: number; y: number } {
  const margin = 8;
  const x = Math.min(Math.max(margin, rect.x), window.innerWidth - width);
  const y = Math.min(Math.max(margin, rect.y + rect.height + 6), window.innerHeight - height);
  return { x, y };
}

// ── floating composer ─────────────────────────────────────────────────────

const css = {
  panel: {
    position: 'fixed' as const,
    zIndex: 1001,
    width: 'min(420px, calc(100vw - 32px))',
    background: 'var(--dsw-alias-bg-layer-1, #fff)',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    borderRadius: '10px',
    boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
    padding: '10px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '8px',
  },
  panelQuote: {
    margin: 0,
    maxHeight: '72px',
    overflowY: 'auto' as const,
    padding: '6px 8px',
    fontSize: '11.5px',
    opacity: 0.8,
    background: 'var(--dsw-alias-interactive-bg-hover, #f4f4f4)',
    borderRadius: '6px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
  },
  textarea: {
    width: '100%',
    boxSizing: 'border-box' as const,
    minHeight: '56px',
    resize: 'vertical' as const,
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    borderRadius: '6px',
    padding: '6px 8px',
    fontSize: '13px',
    fontFamily: 'inherit',
    background: 'var(--dsw-specific-input-major, #fff)',
    color: 'inherit',
  },
  panelActions: { display: 'flex', gap: '8px', justifyContent: 'flex-end' },
  panelError: { fontSize: '11.5px', color: 'var(--dsw-alias-state-error-primary, #c0392b)', opacity: 0.9 },
  tinyButton: { fontSize: '11px', padding: '2px 8px', cursor: 'pointer', color: 'var(--dsw-alias-label-primary, #1a1a1a)' },
} satisfies Record<string, React.CSSProperties>;

export function AskPanel({
  draft,
  onCancel,
  onSubmit,
}: {
  draft: AskDraft;
  onCancel: () => void;
  onSubmit: (question: string) => Promise<void>;
}): React.JSX.Element {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { x, y } = clampRect(draft.rect);

  const submit = async (): Promise<void> => {
    if (busy || question.trim().length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(question.trim());
    } catch (caught) {
      setError(String(caught));
      setBusy(false);
    }
  };

  return (
    <div data-chat-tree-ui style={{ ...css.panel, left: x, top: y }} onClick={(event) => event.stopPropagation()}>
      <div style={{ fontWeight: 600, fontSize: '12px', opacity: 0.85 }}>💬 追问此段</div>
      <blockquote style={css.panelQuote}>“{draft.anchor.text}”</blockquote>
      <textarea
        style={css.textarea}
        autoFocus
        value={question}
        placeholder="输入你的追问…（Enter 发送，Shift+Enter 换行，Esc 取消）"
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void submit();
          } else if (event.key === 'Escape') {
            onCancel();
          }
        }}
      />
      {error ? <div style={css.panelError}>{error}</div> : null}
      <div style={css.panelActions}>
        <button style={css.tinyButton} onClick={onCancel} disabled={busy}>取消</button>
        <button
          style={{ ...css.tinyButton, fontWeight: 600 }}
          onClick={() => void submit()}
          disabled={busy || question.trim().length === 0}
        >
          {busy ? '发送中…' : '发送'}
        </button>
      </div>
    </div>
  );
}
