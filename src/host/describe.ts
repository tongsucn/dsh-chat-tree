/**
 * Model-facing text generation for chat-tree.
 *
 * Everything in this file is visible to the model (injected context or the
 * question message itself). The metadata is English (project language
 * decision D6); anchors and questions are embedded verbatim.
 */
import type { ChatTreeFoldState, ChatTreeNodeState } from './fold.ts';
import type { ChatTreeAnchor } from '../types/types.ts';

const QUESTION_SUMMARY_MAX = 64;
const ANCHOR_MAX = 160;

function summarize(text: string, max: number): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= max) return collapsed;
  return collapsed.slice(0, max) + '…';
}

/** One-per-session convention message explaining the tree notation. */
export const SEED_TEXT = [
  '<chat-tree convention>',
  'This conversation is organized as a tree of follow-up questions. Messages wrapped in <branch> blocks',
  'do NOT introduce a new user prompt by themselves: they describe that the user selected a span of one',
  'of your answers and asked a follow-up question anchored to that span. Tree nodes carry stable ids',
  "like t-5 and a parent id. A node's question follows its <branch> block as a normal user message; the",
  "quote inside that message is the exact selected text. Use this structure to understand the user's",
  'chain of thought and to reference earlier answers precisely.',
  '</chat-tree convention>',
].join('\n');

/** One line per node, indented by depth, oldest first. */
export function treeDump(state: ChatTreeFoldState, highlightId?: string): string {
  const byParent = new Map<string | null, ChatTreeNodeState[]>();
  for (const node of state.nodes) {
    const list = byParent.get(node.parentId) ?? [];
    list.push(node);
    byParent.set(node.parentId, list);
  }
  const depthOf = (id: string): number => {
    let depth = 0;
    let current = id;
    const seen = new Set<string>();
    for (let i = 0; i < state.nodes.length && !seen.has(current); i++) {
      seen.add(current);
      const node = state.nodes.find((candidate) => candidate.id === current);
      if (!node || node.parentId === null) break;
      depth += 1;
      current = node.parentId;
    }
    return depth;
  };
  const lines: string[] = [];
  const walk = (parentId: string | null, rootsOrder: string[]): void => {
    // Root level: only roots, in creation order (byParent lists are already
    // creation-ordered). Descendant levels: every child in creation order.
    const all = byParent.get(parentId) ?? [];
    const children = parentId === null ? all.filter((node) => rootsOrder.includes(node.id)) : all;
    for (const node of children) {
      const isRoot = node.parentId === null;
      const label = isRoot ? 'root' : 'branch';
      const marker = node.id === highlightId ? ', this branch, new' : '';
      lines.push('  '.repeat(depthOf(node.id)) + node.id + ' (' + label + marker + ') "' + summarize(node.question || '(no question)', QUESTION_SUMMARY_MAX) + '"');
      walk(node.id, rootsOrder);
    }
  };
  // Roots in creation order, then each root's subtree depth-first.
  const roots = state.nodes.filter((node) => node.parentId === null).map((node) => node.id);
  const order = state.nodes.map((node) => node.id);
  walk(null, order.filter((id) => roots.includes(id)));
  return lines.join('\n');
}

/** The <branch> block injected right before the question message. */
export function branchNotice(state: ChatTreeFoldState, node: ChatTreeNodeState): string {
  const lines: string[] = [];
  lines.push('<branch id="' + node.id + '" parent="' + (node.parentId ?? 'none') + '">');
  if (node.anchor) {
    lines.push('The user selected this text from the answer of node ' + node.parentId + ':');
    lines.push('> "' + summarize(node.anchor.text, ANCHOR_MAX) + '"');
  } else {
    lines.push('The user started a new root question (no anchored text).');
  }
  lines.push('Question: "' + node.question + '"');
  lines.push('');
  lines.push('Current conversation tree:');
  // The new node is not in the committed log yet: dump state + this node.
  lines.push(treeDump({ ...state, nodes: [...state.nodes, node] }, node.id));
  lines.push('</branch>');
  return lines.join('\n');
}

/** Full-tree checkpoint text (injected at session start when the tree exists). */
export function checkpointText(state: ChatTreeFoldState): string {
  const lines: string[] = [];
  lines.push('<chat-tree checkpoint>');
  lines.push('Complete current conversation tree (rebuild your mental model from this if earlier messages were compacted):');
  lines.push(treeDump(state));
  lines.push('</chat-tree checkpoint>');
  return lines.join('\n');
}

/** The visible user message content (quote + question, decision D3). */
export function questionText(anchor: ChatTreeAnchor | null, question: string): string {
  if (!anchor) return question;
  return '> "' + anchor.text + '"\n\n' + question;
}
