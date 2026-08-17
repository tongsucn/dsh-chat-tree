/**
 * Tree view (phase 2): renders the chatTree projection as a read-only tree
 * of question/answer nodes with anchored-span highlighting, per-node
 * collapse, and branch lines. Phase 3 adds the anchored 追问 interaction.
 */
import { useMemo, useState } from 'react';
import type { ConvViewProps } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
import type { ChatTreeProjectionNode, ChatTreeProjectionView } from '../types/types.ts';
import type { ChatTreeAskRequest, ChatTreeAskResult } from '../types/types.ts';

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
  answer: { whiteSpace: 'pre-wrap' as const, wordBreak: 'break-word' as const, fontSize: '12.5px' },
  mark: {
    background: 'var(--dsw-accent-soft, #ffe58f)',
    padding: '0 2px',
    borderRadius: '3px',
  },
  pending: { opacity: 0.6, fontStyle: 'italic' as const },
  footer: { marginTop: '16px', paddingTop: '12px', borderTop: '1px dashed var(--dsw-alias-border-l2, #ccc)', opacity: 0.6, fontSize: '11px' },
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

/** Highlight the first occurrence of anchorText inside text (substring match). */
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

// ── node card ─────────────────────────────────────────────────────────────

function NodeCard({
  node,
  nodes,
  collapsed,
  onToggle,
  children,
}: {
  node: ChatTreeProjectionNode;
  nodes: readonly { seq: number }[];
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
  children?: React.ReactNode;
}): React.JSX.Element {
  const isCollapsed = collapsed.has(node.id);
  const questionText = contentText(nodes, node.questionSeq) ?? node.question;
  const answerText = contentText(nodes, node.answerSeq);
  const isRoot = node.parentId === null;
  const isPending = node.answerSeq === null;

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
          {node.anchor ? <blockquote style={css.quote}>“{node.anchor.text}”</blockquote> : null}
          <div style={css.question}>{questionText}</div>
          {isPending ? (
            <div style={css.pending}>⏳ 等待答复…</div>
          ) : (
            <div style={css.answer}>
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
  const [expandedAll, setExpandedAll] = useState(false);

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
    setExpandedAll(false);
  };
  const expandAll = (): void => {
    setCollapsed(new Set());
    setExpandedAll(true);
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

  const renderNode = (node: ChatTreeProjectionNode): React.JSX.Element => {
    const children = byParent.get(node.id) ?? [];
    return (
      <NodeCard key={node.id} node={node} nodes={snapshot?.nodes ?? []} collapsed={collapsed} onToggle={toggle}>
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
    <div style={css.root}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
        <strong>🌳 对话树</strong>
        <span style={{ opacity: 0.6, fontSize: '12px' }}>{tree?.nodes.length ?? 0} 个分支</span>
        {roots.length > 0 ? (
          <span style={{ display: 'flex', gap: '6px' }}>
            <button style={{ fontSize: '11px', padding: '2px 8px' }} onClick={collapseAll}>全部折叠</button>
            <button style={{ fontSize: '11px', padding: '2px 8px' }} onClick={expandAll}>全部展开</button>
          </span>
        ) : null}
      </div>
      {!tree || tree.nodes.length === 0 ? (
        <div style={css.empty}>这个会话还没有树状分支。在时间线视图中直接提问会形成根分支；阶段 3 将支持在答复中选中文本发起追问。</div>
      ) : (
        <div style={css.rootList}>
          {roots.map((node) => renderNode(node))}
        </div>
      )}
      <div style={css.footer}>
        v0.2 骨架 · 右键追问交互在阶段 3。· <code>chatTree.ask</code> RPC 测试按钮保留：
        <RpcTestButton ask={ask} sessionId={snapshot?.sessionId ?? null} />
      </div>
    </div>
  );
}

function RpcTestButton({
  ask,
  sessionId,
}: {
  ask: TreeViewInjected['ask'];
  sessionId: string | null;
}): React.JSX.Element {
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle');
  const [last, setLast] = useState('');
  return (
    <span style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
      <button
        style={{ fontSize: '11px' }}
        disabled={!sessionId || status === 'busy'}
        onClick={async () => {
          if (!sessionId) return;
          setStatus('busy');
          try {
            const result = await ask({ sessionId, anchor: null, question: '(RPC test)' });
            setLast(JSON.stringify(result));
            setStatus('done');
          } catch (error) {
            setLast(String(error));
            setStatus('done');
          }
        }}
      >
        {status === 'busy' ? '…' : 'RPC test'}
      </button>
      {last ? <code style={{ fontSize: '10px' }}>{last}</code> : null}
    </span>
  );
}
