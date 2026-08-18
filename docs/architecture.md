# dsh-chat-tree architecture

This document describes how dsh-chat-tree works and the exact protocol the
plugin uses to communicate the tree structure to the model.

## Data model

The tree is a projection of the session log — there is no separate state
store. Every tree mutation is a `user/message` log event.

### Message source: `chat-tree`

The plugin extends the merge-extensible `MessageSourceMap` (dsh-llm) with a
`chat-tree` kind:

```ts
type ChatTreeSource =
  // Session-start convention message explaining the tree notation.
  | { kind: 'chat-tree'; seed: true }
  // Full-tree checkpoint: the complete node list (survives compaction).
  | { kind: 'chat-tree'; checkpoint: true; nodes: ChatTreeSourceNode[] }
  // One branch descriptor: a new node anchored to a span of an answer.
  | {
      kind: 'chat-tree';
      nodeId: string;
      parentId: string | null;
      anchor: ChatTreeAnchor | null;   // { messageId, start, end, text }
      question: string;
    };
```

In the timeline view these messages render as tiny collapsed "context
injection" rows (label `chat-tree`), never as user bubbles.

### Tree node

```ts
interface TreeNode {
  id: string;                  // t-1, t-2, … (monotonic, log-deterministic)
  parentId: string | null;     // null for roots
  anchor: ChatTreeAnchor | null;   // the selected span of the parent's answer
  question: string;
  questionMessageId: string | null; // the follow-up user message
  answerMessageId: string | null;   // the turn's assistant message
}
```

Fold rules (pure function over log events):

- A `user/message` with `source.kind === 'chat-tree'` creates the branch node
  (the injected descriptor) and marks it *pending*.
- The **next** `user/message` with `source.kind === 'user'` is that branch's
  question. A user message with no pending branch creates a **root** node
  instead (every unanchored question starts a new top-level branch).
- The last `assistant/message` of the question's turn becomes the node's
  answer (attached at `turn/end`).
- A `chat-tree` checkpoint message replaces the node list — this is how the
  tree survives compaction.
- Foreign injections (skills, workspace instructions, cron notices…) have
  other source kinds and are ignored.

## Flow of one anchored follow-up

```
browser                          host (ChatTreeService)
  │  chatTree.ask({sessionId, anchor, question})
  │──────────────────────────────────────────────▶
  │                              1. fold session.events → tree
  │                              2. nodeId = t-<count+1>
  │                              3. parentId = node whose answer
  │                                   messageId === anchor.messageId
  │                              4. agent.inject(<branch> message)
  │                              5. agent.followup(question message)
  │◀──────────────────────────────────────────────
  │  {ok: true, value: {accepted: true, nodeId}}
```

`agent.inject` queues the description for the next pre-step **without waking
the driver**; `agent.followup` then wakes it — the pre-step claims both
messages in order, so the model always sees the branch description
immediately before the question. The question message itself includes the
quoted anchor, so the model never depends on injection timing.

## Model-facing context protocol

### 1. Session-start convention (once per session, deduped via the log)

```
<chat-tree convention>
This conversation is organized as a tree of follow-up questions. Messages wrapped in <branch> blocks
do NOT introduce a new user prompt by themselves: they describe that the user selected a span of one
of your answers and asked a follow-up question anchored to that span. Tree nodes carry stable ids
like t-5 and a parent id. A node's question follows its <branch> block as a normal user message; the
quote inside that message is the exact selected text. Use this structure to understand the user's
chain of thought and to reference earlier answers precisely.
</chat-tree convention>
```

### 2. Per-branch description (injected before each question)

```
<branch id="t-5" parent="t-2">
The user selected this text from the answer of node t-2:
> "…selected text…"
Question: "…question…"

Current conversation tree:
  t-1 (root) "…"
  └─ t-2 (branch) "…"
     └─ t-5 (branch, this branch, new) "…"
</branch>
```

The tree dump is one line per node (id, role, highlighted new branch,
truncated question summary) — the model always holds the complete structure.

### 3. The question message

```
> "…selected text…"

…question…
```

### 4. Session-start checkpoint (tree exists on resume/restart)

```
<chat-tree checkpoint>
Complete current conversation tree (rebuild your mental model from this if earlier messages were compacted):
  t-1 (root) "…"
  └─ t-2 (branch) "…"
</chat-tree checkpoint>
```

## Client

- The client face mounts the Remote contribution and registers two entries:
  - a `conversation.view` entry ("Tree" tab), and
  - a `conversation.chat.assistant-actions` entry: one `💬 追问` action per
    finalized assistant message in the Chat timeline, which also hijacks
    right-click on selections inside that message (the message's
    `[data-slot="conversation.chat.node"]` wrapper disambiguates which
    message owns a selection).
- The tree structure arrives through the `chatTree` session projection
  (always complete, independent of message-window paging); message content is
  looked up from the conversation snapshot by event seq.
- Entry points, all feeding the same floating composer → `chatTree.ask`:
  - Tree tab: selection → right-click (or the floating `追问此段` toolbar,
    including right-clicking the toolbar itself) → composer.
  - Chat timeline: selection inside an assistant message → right-click, or
    hover the message and click `💬 追问`.
- Anchor offsets are normalized plain-text offsets; the view highlights the
  anchored span in the parent's answer.

## Known limitations

- The tree view renders answers as plain text (markdown rendering is a future
  enhancement).
- The anchor must reference a *finished* answer (streaming answers are not
  anchorable until the turn ends).
- `anchor-not-found` is returned when the selected text belongs to a message
  outside the tree (e.g. a continuation turn without a question node).

## Repository layout

```
src/
  index.ts            host face: ChatTreeService (Typert Remote)
  typert.host.ts      host Typert manifest (hand-written generated-style artifact)
  types/types.ts      wire types + chat-tree MessageSourceMap entry + projection types
  host/
    fold.ts           pure event→tree fold
    describe.ts       model-facing text generation
    projection.ts     chatTree session-projection unit
    schemas.ts        shared zod schemas (wire codecs + projection view)
  client/
    index.ts          browser plugin entry (mount + view/action registration)
    remote.ts         client Remote contribution + type projection
    ask.tsx           shared floating composer + anchor/content helpers
    view.tsx          Tree view tab (projection renderer + tree right-click)
    timeline.tsx      per-message 追问 action + timeline right-click hijack
    view.tsx          Tree view (renderer + follow-up interaction)
scripts/
  build.mjs           tsc (host) + esbuild (browser bundle) build
  e2e.mjs             real-browser end-to-end suite (puppeteer-core)
  test-fold.mjs       fold unit tests
  test-ask.mjs        ask() integration tests
  test-projection.mjs projection integration tests
  smoke.mjs           gateway dispatch smoke test
```
