/**
 * Tree view (phase 3): renders the chatTree projection as a tree of
 * question/answer nodes. Selecting a span inside an answer and right-clicking
 * opens the 追问 (follow-up) menu; the floating composer sends an anchored
 * question through chatTree.ask, and the new branch appears (pending until
 * the answer lands).
 */
import { useMemo, useRef, useState } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeAnchor, ChatTreeAskRequest, ChatTreeAskResult, ChatTreeProjectionNode, ChatTreeProjectionView } from '../types/types.ts';

/** Business props provided by the registration inject factory. */
export interface TreeViewInjected {
  ask: (request: ChatTreeAskRequest) => Promise<RemoteResult<ChatTreeAskResult>>;
}

export type TreeViewProps = ConvViewProps & TreeViewInjected;

// ── styles ────────────────────────────────────────────────────────────────

const css = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    overflowY: 'auto',
    padding: '16px 20px 40px',
    fontFamily: 'var(--dsw-font-sans, system-ui, sans-serif)',
    fontSize: '13px',
    lineHeight: 1.55,
    color: 'var(--dsw-alias-text-1, #1a1a1a)',
    boxSizing: 'border-box' as const,
  },
  toolbar: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' as const },
  hint: { opacity: 0.6, fontSize: '12px' },
  tinyButton: { fontSize: '11px', padding: '2px 8px', cursor: 'pointer' },
  empty: { opacity: 0.65, padding: '24px 0' },
  rootList: { display: 'flex', flexDirection: 'column', gap: '12px' },
  branch: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    paddingLeft: '16px',
    marginLeft: '4px',
    borderLeft: '1px solid var(--dsw-alias-border-l2, #d0d0d0)',
  },
  card: {
    borderRadius: '8px',
    border: '1px solid var(--dsw-alias-border-l2, #d0d0d0)',
    background: 'var(--dsw-alias-bg-raised, #fafafa)',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 10px',
    cursor: 'pointer',
    userSelect: 'none' as const,
    background: 'var(--dsw-alias-bg-muted, #f0f0f0)',
  },
  chevron: { flex: 'none', width: '14px', textAlign: 'center' as const, opacity: 0.7 },
  nodeId: {
    flex: 'none',
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--dsw-accent-color, #4a6ee0)',
    fontFamily: 'var(--dsw-font-mono, ui-monospace, monospace)',
  },
  tag: {
    flex: 'none',
    fontSize: '10px',
    padding: '1px 6px',
    borderRadius: '999px',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    opacity: 0.8,
  },
  summary: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  body: { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '8px' },
  quote: {
    margin: 0,
    padding: '6px 10px',
    borderLeft: '3px solid var(--dsw-accent-color, #4a6ee0)',
    background: 'var(--dsw-alias-bg-muted, #f0f0f0)',
    borderRadius: '4px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
    fontSize: '12px',
    opacity: 0.9,
  },
  question: { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const },
  answer: { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const, fontSize: '12.5px', cursor: 'text' },
  mark: { background: 'var(--dsw-accent-soft, #ffe58f)', padding: '0 2px', borderRadius: '3px' },
  pending: { opacity: 0.6, fontStyle: 'italic' as const },
  menu: {
    position: 'fixed' as const,
    zIndex: 1000,
    background: 'var(--dsw-alias-bg-raised, #fff)',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    borderRadius: '8px',
    boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
    padding: '4px',
    minWidth: '140px',
  },
  menuItem: {
    display: 'block',
    width: '100%',
    textAlign: 'left' as const,
    border: 'none',
    background: 'transparent',
    padding: '6px 10px',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '12.5px',
    color: 'inherit',
  },
  panel: {
    position: 'fixed' as const,
    zIndex: 1001,
    width: 'min(420px, calc(100vw - 32px))',
    background: 'var(--dsw-alias-bg-raised, #fff)',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    borderRadius: '10px',
    boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
    padding: '10px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  panelQuote: {
    margin: 0,
    maxHeight: '72px',
    overflowY: 'auto',
    padding: '6px 8px',
    fontSize: '11.5px',
    opacity: 0.8,
    background: 'var(--dsw-alias-bg-muted, #f4f4f4)',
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
    background: 'var(--dsw-alias-bg-input, #fff)',
    color: 'inherit',
  },
  panelActions: { display: 'flex', gap: '8px', justifyContent: 'flex-end' },
  panelError: { fontSize: '11.5px', color: '#c0392b', opacity: 0.9 },
} satisfies Record<string, React.CSSProperties>;

// ── content helpers ───────────────────────────────────────────────────────

interface TextLike {
  kind?: unknown;
  type?: unknown;
  text?: unknown;
}

/** Concatenated plain text of one conversation node (by seq), or null when out of window. */
function contentText(nodes: readonly { seq: number }[], seq: number | null): string | null {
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

/** Plain text of the in-flight assistant output (text blocks only). */
function partialText(partial: { blocks: readonly TextLike[] } | null): string | null {
  if (!partial) return null;
  const parts: string[] = [];
  for (const block of partial.blocks) {
    if (typeof block !== 'object' || block === null) continue;
    if (block.kind === 'text' && typeof block.text === 'string') parts.push(block.text);
  }
  return parts.length > 0 ? parts.join('\n') : null;
}

function Highlighted({ text, anchor }: { text: string; anchor: string | null }): React.JSX.Element {
  if (!anchor) return <span>{text}</span>;
  const index = text.indexOf(anchor);
  if (index < 0) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, index)}
      <mark style={css.mark}>{anchor}</mark>
      {text.slice(index + anchor.length)}
    </span>
  );
}

// ── 追问 menu + floating composer ─────────────────────────────────────────

interface AskDraft {
  /** The node whose answer contains the selection (its parent). */
  node: ChatTreeProjectionNode;
  anchor: ChatTreeAnchor;
  /** Selection rect for positioning (before the panel opens). */
  rect: { x: number; y: number; width: number; height: number };
}

function clampRect(rect: { x: number; y: number; width: number; height: number }): { x: number; y: number } {
  const margin = 8;
  const x = Math.min(Math.max(margin, rect.x), window.innerWidth - 200);
  const y = Math.min(Math.max(margin, rect.y + rect.height + 6), window.innerHeight - 120);
  return { x, y };
}

/** Floating composer: quote + textarea + send/cancel. */
function AskPanel({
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
    <div style={{ ...css.panel, left: x, top: y }} onClick={(event) => event.stopPropagation()}>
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

// ── node card ─────────────────────────────────────────────────────────────

function NodeCard({
  node,
  nodes,
  collapsed,
  onToggle,
  onAsk,
  streamText,
  children,
}: {
  node: ChatTreeProjectionNode;
  nodes: readonly { seq: number }[];
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onAsk: (node: ChatTreeProjectionNode, answerText: string, selection: string, rect: AskDraft['rect']) => void;
  /** Live text of the in-flight answer (streaming), when this node owns the running turn. */
  streamText?: string | null;
  children?: React.ReactNode;
}): React.JSX.Element {
  const isCollapsed = collapsed.has(node.id);
  const questionLoaded = contentText(nodes, node.questionSeq) !== null;
  const questionText = contentText(nodes, node.questionSeq) ?? node.question;
  const answerText = contentText(nodes, node.answerSeq);
  const isRoot = node.parentId === null;
  const isPending = node.answerSeq === null || node.answerMessageId === null;
  const answerRef = useRef<HTMLDivElement | null>(null);

  const onContextMenu = (event: React.MouseEvent): void => {
    // 追问 only on a non-empty selection inside this answer.
    const selection = window.getSelection();
    const selected = selection?.toString().trim();
    if (!selected || selected.length === 0 || selected.length > 2000) return;
    if (!answerRef.current?.contains(selection?.anchorNode ?? null)) return;
    if (!answerText || !answerText.includes(selected)) return;
    if (isPending || !node.answerMessageId) return;
    event.preventDefault();
    const range = selection?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    if (!range || !rect) return;
    const start = answerText.indexOf(selected);
    onAsk(node, answerText, selected, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  };

  return (
    <div style={css.card}>
      <div style={css.header} onClick={() => onToggle(node.id)} title={isCollapsed ? '展开' : '折叠'}>
        <span style={css.chevron}>{isCollapsed ? '▶' : '▼'}</span>
        <span style={css.nodeId}>{node.id}</span>
        {isRoot ? <span style={css.tag}>root</span> : <span style={css.tag}>branch</span>}
        {isPending ? <span style={css.tag}>…</span> : null}
        <span style={css.summary}>
          {node.question ? (node.question.length > 80 ? node.question.slice(0, 80) + '…' : node.question) : '(no question)'}
        </span>
      </div>
      {!isCollapsed ? (
        <div style={css.body}>
          {/* The question message already quotes the anchor when its content is loaded. */}
          {node.anchor && !questionLoaded ? <blockquote style={css.quote}>“{node.anchor.text}”</blockquote> : null}
          <div style={css.question}>{questionText}</div>
          {isPending ? (
            streamText ? (
              <div style={css.answer}>
                {streamText}
                <span style={{ opacity: 0.5 }}>▍</span>
              </div>
            ) : (
              <div style={css.pending}>⏳ 等待答复…</div>
            )
          ) : (
            <div style={css.answer} ref={answerRef} onContextMenu={onContextMenu}>
              {answerText !== null ? <Highlighted text={answerText} anchor={node.anchor?.text ?? null} /> : <span style={css.pending}>（答复在历史窗口之外，加载更多历史后可查看）</span>}
            </div>
          )}
          {children}
        </div>
      ) : null}
    </div>
  );
}

// ── the view ──────────────────────────────────────────────────────────────

export function TreeView({ useSession, useProjection, ask }: TreeViewProps): React.JSX.Element {
  const snapshot = useSession((s) => s);
  const tree = useProjection('chatTree');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState<AskDraft | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const toggle = (id: string): void => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseAll = (): void => {
    setCollapsed(new Set(tree?.nodes.map((node) => node.id) ?? []));
  };
  const expandAll = (): void => {
    setCollapsed(new Set());
  };

  const byParent = useMemo(() => {
    const map = new Map<string | null, ChatTreeProjectionNode[]>();
    for (const node of tree?.nodes ?? []) {
      const list = map.get(node.parentId) ?? [];
      list.push(node);
      map.set(node.parentId, list);
    }
    return map;
  }, [tree]);

  const openAsk = (node: ChatTreeProjectionNode, _answerText: string, selection: string, rect: AskDraft['rect']): void => {
    if (!node.answerMessageId) return;
    const start = _answerText.indexOf(selection);
    setDraft({
      node,
      anchor: {
        messageId: node.answerMessageId,
        start: start >= 0 ? start : 0,
        end: start >= 0 ? start + selection.length : selection.length,
        text: selection,
      },
      rect,
    });
  };

  const submitAsk = async (question: string): Promise<void> => {
    const sessionId = snapshot?.sessionId;
    if (!sessionId || !draft) return;
    const result = await ask({ sessionId, anchor: draft.anchor, question });
    setLastResult(result.ok ? '✅ 分支已创建' : '❌ ' + (result.error.code ?? 'unknown'));
    setDraft(null);
  };

  // The in-flight partial belongs to the running turn — in our sequential
  // ask flow that is always the newest pending node.
  const pendingNodes = (tree?.nodes ?? []).filter((node) => node.answerSeq === null);
  const streamTargetId = pendingNodes.length > 0 ? pendingNodes[pendingNodes.length - 1].id : null;
  const streamFor = (node: ChatTreeProjectionNode): string | null =>
    node.id === streamTargetId ? partialText(snapshot?.partial ?? null) : null;

  const renderNode = (node: ChatTreeProjectionNode): React.JSX.Element => {
    const children = byParent.get(node.id) ?? [];
    return (
      <NodeCard key={node.id} node={node} nodes={snapshot?.nodes ?? []} collapsed={collapsed} onToggle={toggle} onAsk={openAsk} streamText={streamFor(node)}>
        {children.length > 0 ? (
          <div style={css.branch}>
            {children.map((child) => renderNode(child))}
          </div>
        ) : null}
      </NodeCard>
    );
  };

  const roots = byParent.get(null) ?? [];

  return (
    <div style={css.root} onClick={() => setDraft((current) => (current ? null : current))}>
      <div style={css.toolbar}>
        <strong>🌳 对话树</strong>
        <span style={css.hint}>{tree?.nodes.length ?? 0} 个分支 · 在答复中选中文字后右键可发起追问</span>
        {roots.length > 0 ? (
          <span style={{ display: 'flex', gap: '6px' }}>
            <button style={css.tinyButton} onClick={collapseAll}>全部折叠</button>
            <button style={css.tinyButton} onClick={expandAll}>全部展开</button>
          </span>
        ) : null}
        {lastResult ? <span style={{ fontSize: '11px', opacity: 0.8 }}>{lastResult}</span> : null}
      </div>
      {!tree || tree.nodes.length === 0 ? (
        <div style={css.empty}>这个会话还没有树状分支。在时间线视图中直接提问会形成根分支；在树视图中对答复选中文字右键即可发起追问。</div>
      ) : (
        <div style={css.rootList}>
          {roots.map((node) => renderNode(node))}
        </div>
      )}
      {draft ? (
        <AskPanel
          draft={draft}
          onCancel={() => setDraft(null)}
          onSubmit={submitAsk}
        />
      ) : null}
    </div>
  );
}
