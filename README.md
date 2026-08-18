# dsh-chat-tree

**Tree-structured follow-up conversations for the DSH Web UI.**

Turn any long AI answer into an explorable tree: select a span of an answer,
right-click → **追问 (follow up)**, and ask a question anchored to that span.
The conversation grows as a tree of question/answer nodes — every node can be
collapsed to return to an ancestor. Underneath, the session stays a plain
timeline the model understands perfectly: each follow-up injects a compact
tree-description message into the model context, so the AI always sees the
tree shape and can follow your chain of thought.

![demo flow: ask -> select -> right-click -> follow up -> branch](docs/demo.gif)

## How it works

The tree is never stored separately. Every mutation is a `user/message` log
event whose structured source (`kind: 'chat-tree'`) carries the node id,
parent id, and anchor — so the whole tree is **deterministically rebuilt from
the session log**, surviving refresh, restart, and fork.

For each anchored follow-up, the host:

1. folds the session log into the current tree (id allocation, parent
   resolution),
2. calls `agent.inject()` with a `<branch>` description (the anchor quote
   plus a full tree dump — the model always has the complete structure),
3. calls `agent.followup()` with the question (the quote is included in the
   message itself, so the model never depends on injection timing).

The browser renders the tree from a session projection
(`useProjection('chatTree')`) — complete regardless of message-window paging.

## Features

- **Anchored follow-ups, everywhere answers appear** — select any span of an
  answer and ask:
  - in the **Chat timeline**, every finished AI answer has a hover **💬 追问**
    action, and **right-clicking a selection inside the message** opens the
    floating composer directly (no need to switch views);
  - in the **Tree tab**, select a span → the floating **💬 追问此段** toolbar
    appears, and right-clicking the selection (or the toolbar) opens the same
    composer. Enter to send, Esc to cancel.
- **Tree view tab** — roots and branches with branch lines, anchored-span
  highlighting, per-node collapse, collapse/expand all.
- **Model-aware structure** — a session-start convention message plus per-branch
  descriptions with full tree dumps; the AI understands the tree and the user's
  thinking chain.
- **Durable by construction** — the tree folds from the session log; a
  full-tree checkpoint message is re-injected at session start, so even
  context compaction cannot destroy the structure.
- **Timeline preserved** — the original Chat view stays intact; injected
  messages render as tiny collapsed context rows.

## Install

```sh
# from the profile directory (e.g. ~/.dsh/profiles/web)
pnpm add -w link:/path/to/dsh-chat-tree

# append to cordis.patch.yml:
#   - insert:
#       - id: chat-tree
#         name: 'dsh-chat-tree'

# restart dsh web
```

After the restart, a **Tree** tab appears in the session header, and every
finished AI answer in the timeline gains a **💬 追问** action.

## Develop

```sh
npm install
npm run build       # tsc (host) + esbuild (browser bundle)
npm run watch       # + HMR via dsh-client-hmr
npm test            # unit + integration suites
```

### Tests

| Suite | What it verifies |
|---|---|
| `scripts/test-fold.mjs` | Tree fold over synthetic session logs (roots, branches, ids, seed, checkpoint, foreign injections) |
| `scripts/test-ask.mjs` | `chatTree.ask` through the real Typert gateway with stubbed agents (ordering, id allocation, anchor resolution, rejection paths, seed dedup) |
| `scripts/test-projection.mjs` | The chatTree unit folded by the REAL session-projection registry over REAL sessions |
| `scripts/smoke.mjs` | Gateway dispatch smoke test |
| `scripts/e2e.mjs` | Real-browser end-to-end (puppeteer-core + system Chrome against a running `dsh --profile web`): create session, ask, select, right-click, follow up, verify the branch |

## Architecture

See [docs/architecture.md](docs/architecture.md) for the full design,
including the **model-facing context protocol** (the exact text the AI
receives) and the data model.

## Roadmap

- [x] Phase 0 — dual-face skeleton, Remote RPC verified
- [x] Phase 1 — injection pipeline (fold, inject+followup, projection)
- [x] Phase 2 — read-only tree view
- [x] Phase 3 — anchored follow-up interaction
- [x] Phase 4 — compaction survival (checkpoints) + real-browser e2e
- [ ] Phase 5 — polish (streaming answer rendering, i18n, theming)

## License

MIT
