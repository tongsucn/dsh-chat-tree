/**
 * Tree view: renders the chatTree projection as a tree of question/answer
 * nodes. Entry points create an anchored follow-up (追问):
 *
 *  1. select a span in an answer → floating "💬 追问此段" toolbar appears
 *  2. right-click a selection in an answer — or right-click the toolbar
 *     itself — → floating composer (native menu is suppressed)
 *  3. hover an answer → "💬" button (uses the current selection when it is
 *     inside that answer, otherwise shows a hint)
 *  4. right-click inside an answer without a selection → hint, native menu kept
 *
 * The floating composer sends the anchored question through chatTree.ask and
 * the new branch appears (pending until the answer lands, streamed live).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeAskRequest, ChatTreeAskResult, ChatTreeProjectionNode, ChatTreeProjectionView } from '../types/types.ts';
import { AskPanel, buildAnchor, contentText, type AskDraft, type Rect } from './ask.tsx';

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
    fontFamily: 'var(--dsw-font-family, system-ui, sans-serif)',
    fontSize: '13px',
    lineHeight: 1.55,
    color: 'var(--dsw-alias-label-primary, #1a1a1a)',
    background: 'var(--dsw-alias-bg-base, #fff)',
    boxSizing: 'border-box' as const,
  },
  toolbar: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', flexWrap: 'wrap' as const },
  hint: { opacity: 0.6, fontSize: '12px' },
  tinyButton: { fontSize: '11px', padding: '2px 8px', cursor: 'pointer', color: 'var(--dsw-alias-label-primary, #1a1a1a)' },
  empty: { opacity: 0.65, padding: '24px 0' },
  emptyGuide: {
    marginTop: '8px',
    padding: '10px 14px',
    borderRadius: '8px',
    border: '1px dashed var(--dsw-alias-border-l2, #bbb)',
    background: 'var(--dsw-alias-interactive-bg-hover, #f6f6f6)',
    fontSize: '12.5px',
    lineHeight: 1.7,
  },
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
    background: 'var(--dsw-alias-bg-layer-1, #fafafa)',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 10px',
    cursor: 'pointer',
    userSelect: 'none' as const,
    background: 'var(--dsw-alias-interactive-bg-hover, #f0f0f0)',
  },
  chevron: { flex: 'none', width: '14px', textAlign: 'center' as const, opacity: 0.7 },
  nodeId: {
    flex: 'none',
    fontSize: '11px',
    fontWeight: 600,
    color: 'var(--dsw-alias-state-business-primary, #4a6ee0)',
    fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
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
    borderLeft: '3px solid var(--dsw-alias-state-business-primary, #4a6ee0)',
    background: 'var(--dsw-alias-interactive-bg-hover, #f0f0f0)',
    borderRadius: '4px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-word' as const,
    fontSize: '12px',
    opacity: 0.9,
  },
  question: { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const },
  answerWrap: { position: 'relative' as const },
  answer: { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const, fontSize: '12.5px', cursor: 'text' },
  mark: { background: 'var(--dsw-alias-state-warn-tertiary, #ffe58f)', color: 'var(--dsw-alias-label-primary, #1a1a1a)', padding: '0 2px', borderRadius: '3px' },
  pending: { opacity: 0.6, fontStyle: 'italic' as const },
  hoverAsk: {
    position: 'absolute' as const,
    top: '-8px',
    right: '0',
    zIndex: 5,
    fontSize: '11px',
    padding: '2px 7px',
    borderRadius: '999px',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    background: 'var(--dsw-alias-bg-layer-1, #fff)',
    color: 'var(--dsw-alias-label-primary, #1a1a1a)',
    cursor: 'pointer',
    boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
  },
  selToolbar: {
    position: 'fixed' as const,
    zIndex: 1000,
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
    background: 'var(--dsw-alias-bg-layer-1, #fff)',
    color: 'var(--dsw-alias-label-primary, #1a1a1a)',
    border: '1px solid var(--dsw-alias-border-l2, #ccc)',
    borderRadius: '999px',
    boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
    padding: '3px 6px',
  },
  selButton: {
    border: 'none',
    background: 'transparent',
    color: 'var(--dsw-alias-label-primary, #1a1a1a)',
    fontSize: '12px',
    padding: '3px 8px',
    borderRadius: '999px',
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
  },
  tip: {
    position: 'fixed' as const,
    zIndex: 1002,
    background: 'var(--dsw-alias-bg-overlay, #333)',
    color: 'var(--dsw-alias-label-primary, #fff)',
    borderRadius: '6px',
    padding: '4px 10px',
    fontSize: '11.5px',
    boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
    pointerEvents: 'none' as const,
  },
} satisfies Record<string, React.CSSProperties>;

// ── content helpers ───────────────────────────────────────────────────────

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

interface TextLike {
  kind?: unknown;
  type?: unknown;
  text?: unknown;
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

// ── selection toolbar ─────────────────────────────────────────────────────

function AskToolbar({
  rect,
  onClick,
  onContextMenu,
}: {
  rect: Rect;
  onClick: () => void;
  onContextMenu: () => void;
}): React.JSX.Element {
  const margin = 6;
  const height = 30;
  // Above the selection when there is room, otherwise below.
  const above = rect.y - height - margin;
  const x = Math.min(Math.max(8, rect.x + rect.width / 2 - 60), window.innerWidth - 140);
  const y = above >= 8 ? above : rect.y + rect.height + margin;
  return (
    <div
      style={{ ...css.selToolbar, left: x, top: y }}
      onMouseDown={(event) => event.preventDefault()}
      onContextMenu={(event) => {
        // Right-clicking the toolbar is also an ask gesture — never the native menu.
        event.preventDefault();
        onContextMenu();
      }}
    >
      <button style={{ ...css.selButton, fontWeight: 600 }} onClick={onClick}>💬 追问此段</button>
    </div>
  );
}

// ── node card ─────────────────────────────────────────────────────────────

function NodeCard({
  node,
  nodes,
  collapsed,
  onToggle,
  onContextAsk,
  onHoverAsk,
  onAskHint,
  streamText,
  children,
}: {
  node: ChatTreeProjectionNode;
  nodes: readonly { seq: number }[];
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onContextAsk: (node: ChatTreeProjectionNode, answerText: string, selection: string, rect: Rect) => void;
  onHoverAsk: (node: ChatTreeProjectionNode, answerText: string, event: React.MouseEvent) => void;
  onAskHint: (x: number, y: number, text: string) => void;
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
  const answerWrapRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState(false);

  /**
   * Open the composer when the current selection belongs to this answer.
   * Returns whether the selection was usable (追问 handled).
   */
  const askFromSelection = (selection: Selection | null): boolean => {
    const selected = selection?.toString().trim();
    if (!selected || selected.length === 0 || selected.length > 2000) return false;
    if (!answerRef.current?.contains(selection?.anchorNode ?? null)) return false;
    if (!answerText || !answerText.includes(selected)) return false;
    if (isPending || !node.answerMessageId) return false;
    const range = selection?.getRangeAt(0);
    const rect = range?.getBoundingClientRect();
    if (!range || !rect) return false;
    onContextAsk(node, answerText, selected, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
    return true;
  };

  const onContextMenu = (event: React.MouseEvent): void => {
    // A usable selection inside this answer: 追问 wins over the native menu —
    // regardless of whether the click landed on the answer text, the hover
    // button, or the quote area of this card.
    if (askFromSelection(window.getSelection())) {
      event.preventDefault();
      return;
    }
    // Right-click inside the answer area without a usable selection: keep the
    // native menu, but explain how to ask instead of failing silently.
    const target = event.target as Node | null;
    if (target && answerWrapRef.current?.contains(target) && !window.getSelection()?.toString().trim()) {
      onAskHint(event.clientX - 70, event.clientY - 30, '先选中这段答复中的文字，再右键发起追问');
    }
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
              <div style={{ ...css.answerWrap, minHeight: '18px' }}>
                <div style={css.answer} data-answer-seq={node.answerSeq ?? undefined}>
                  {streamText}
                  <span style={{ opacity: 0.5 }}>▍</span>
                </div>
              </div>
            ) : (
              <div style={css.pending}>⏳ 等待答复…</div>
            )
          ) : (
            <div
              style={css.answerWrap}
              ref={answerWrapRef}
              onContextMenu={onContextMenu}
              onMouseEnter={() => setHover(true)}
              onMouseLeave={() => setHover(false)}
            >
              {hover && !isPending ? (
                <button
                  style={css.hoverAsk}
                  title="追问此段（先选中要追问的文字）"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={(event) => onHoverAsk(node, answerText ?? '', event)}
                >
                  💬 追问
                </button>
              ) : null}
              <div style={css.answer} ref={answerRef} data-answer-seq={node.answerSeq ?? undefined}>
                {answerText !== null ? <Highlighted text={answerText} anchor={node.anchor?.text ?? null} /> : <span style={css.pending}>（答复在历史窗口之外，加载更多历史后可查看）</span>}
              </div>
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
  const [selToolbar, setSelToolbar] = useState<{ node: ChatTreeProjectionNode; text: string; rect: Rect } | null>(null);
  const [hint, setHint] = useState<{ x: number; y: number; text: string } | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hide the selection toolbar whenever the draft panel takes over.
  useEffect(() => {
    if (draft) setSelToolbar(null);
  }, [draft]);

  // Track selections inside answers: show the floating 追问 toolbar.
  useEffect(() => {
    const onSelectionChange = (): void => {
      if (draft) return;
      const selection = window.getSelection();
      const text = selection?.toString().trim();
      if (!text || text.length === 0 || text.length > 2000) {
        setSelToolbar(null);
        return;
      }
      const anchor = selection?.anchorNode;
      if (!anchor) {
        setSelToolbar(null);
        return;
      }
      const el = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : (anchor.parentElement ?? null);
      const answerEl = el?.closest?.('[data-answer-seq]') ?? null;
      if (!answerEl) {
        setSelToolbar(null);
        return;
      }
      const seq = Number(answerEl.getAttribute('data-answer-seq'));
      const node = tree?.nodes.find((candidate) => candidate.answerSeq === seq);
      if (!node || !node.answerMessageId) {
        setSelToolbar(null);
        return;
      }
      const range = selection?.getRangeAt(0);
      const rect = range?.getBoundingClientRect();
      if (!range || !rect || (rect.width === 0 && rect.height === 0)) {
        setSelToolbar(null);
        return;
      }
      setSelToolbar((current) =>
        current && current.text === text && current.node.id === node.id ? current : { node, text, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } },
      );
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [tree, draft]);

  const showHint = (x: number, y: number, text: string): void => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint({ x, y, text });
    hintTimer.current = setTimeout(() => setHint(null), 2600);
  };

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

  /** Open the composer for a selection inside an answer. */
  const openAsk = (node: ChatTreeProjectionNode, answerText: string, selection: string, rect: Rect): void => {
    const anchor = buildAnchor(node, answerText, selection);
    if (!anchor) return;
    setDraft({ node, anchor, rect });
  };

  const openAskFromToolbar = (): void => {
    if (!selToolbar) return;
    const { node, text, rect } = selToolbar;
    // Look the answer text up again so the anchor offsets are exact.
    const answerText = contentText(snapshot?.nodes ?? [], node.answerSeq) ?? '';
    openAsk(node, answerText, text, rect);
  };

  const openAskFromHover = (node: ChatTreeProjectionNode, answerText: string, event: React.MouseEvent): void => {
    const selection = window.getSelection();
    const selected = selection?.toString().trim();
    if (!selection) {
      showHint(event.clientX - 60, event.clientY - 34, '先在答复中选中要追问的文字，再点这里');
      return;
    }
    // A selection inside THIS answer exists — use it.
    const anchorEl = selection.anchorNode?.nodeType === Node.ELEMENT_NODE
      ? (selection.anchorNode as Element)
      : (selection.anchorNode?.parentElement ?? null);
    const inThisAnswer = !!anchorEl && Number(anchorEl.closest?.('[data-answer-seq]')?.getAttribute('data-answer-seq')) === node.answerSeq;
    if (selected && answerText.includes(selected) && inThisAnswer) {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      openAsk(node, answerText, selected, { x: rect.x, y: rect.y, width: rect.width, height: rect.height });
      return;
    }
    showHint(event.clientX - 60, event.clientY - 34, '先在答复中选中要追问的文字，再点这里');
  };

  const submitAsk = async (question: string): Promise<void> => {
    const sessionId = snapshot?.sessionId;
    if (!sessionId || !draft) return;
    const result = await ask({ sessionId, anchor: draft.anchor, question });
    setLastResult(result.ok ? '✅ 分支已创建' : '❌ ' + (result.error.code ?? 'unknown'));
    setDraft(null);
  };

  const renderNode = (node: ChatTreeProjectionNode): React.JSX.Element => {
    const children = byParent.get(node.id) ?? [];
    return (
      <NodeCard
        key={node.id}
        node={node}
        nodes={snapshot?.nodes ?? []}
        collapsed={collapsed}
        onToggle={toggle}
        onContextAsk={openAsk}
        onHoverAsk={openAskFromHover}
        onAskHint={showHint}
        streamText={streamFor(node)}
      >
        {children.length > 0 ? (
          <div style={css.branch}>
            {children.map((child) => renderNode(child))}
          </div>
        ) : null}
      </NodeCard>
    );
  };

  // The in-flight partial belongs to the running turn — in our sequential
  // ask flow that is always the newest pending node.
  const pendingNodes = (tree?.nodes ?? []).filter((node) => node.answerSeq === null);
  const streamTargetId = pendingNodes.length > 0 ? pendingNodes[pendingNodes.length - 1].id : null;
  const streamFor = (node: ChatTreeProjectionNode): string | null =>
    node.id === streamTargetId ? partialText(snapshot?.partial ?? null) : null;

  const roots = byParent.get(null) ?? [];

  return (
    <div style={css.root} onClick={() => setDraft((current) => (current ? null : current))}>
      <div style={css.toolbar}>
        <strong>🌳 对话树</strong>
        <span style={css.hint}>{tree?.nodes.length ?? 0} 个分支 · 选中答复中的文字即可追问</span>
        {roots.length > 0 ? (
          <span style={{ display: 'flex', gap: '6px' }}>
            <button style={css.tinyButton} onClick={collapseAll}>全部折叠</button>
            <button style={css.tinyButton} onClick={expandAll}>全部展开</button>
          </span>
        ) : null}
        {lastResult ? <span style={{ fontSize: '11px', opacity: 0.8 }}>{lastResult}</span> : null}
      </div>
      {!tree || tree.nodes.length === 0 ? (
        <div style={css.empty}>
          这个会话还没有树状分支。
          <div style={css.emptyGuide}>
            💡 使用方式：<br />
            ① 在时间线（Chat）视图中直接提问 → 形成根分支<br />
            ② 选中 AI 答复中的一段文字 → 选区旁出现 <b>💬 追问此段</b>，或直接<b>右键</b>；时间线里每条答复旁也有 <b>💬 追问</b> 按钮<br />
            ③ 输入追问并发送 → 新分支出现在该答复下方，AI 会针对你选中的文字回答<br />
            ④ 切到「Tree」标签页可查看整棵对话树，随时折叠回任意祖先节点
          </div>
        </div>
      ) : (
        <div style={css.rootList}>
          {roots.map((node) => renderNode(node))}
        </div>
      )}
      {draft ? <AskPanel draft={draft} onCancel={() => setDraft(null)} onSubmit={submitAsk} /> : null}
      {selToolbar && !draft ? <AskToolbar rect={selToolbar.rect} onClick={openAskFromToolbar} onContextMenu={openAskFromToolbar} /> : null}
      {hint ? (
        <div style={{ ...css.tip, left: Math.max(8, Math.min(hint.x, window.innerWidth - 280)), top: Math.max(8, hint.y) }}>{hint.text}</div>
      ) : null}
    </div>
  );
}
