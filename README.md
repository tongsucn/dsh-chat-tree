# dsh-chat-tree

Tree-structured follow-up conversations for the DSH Web UI.

**Status: phases 0–4 core complete — awaiting real-browser verification.** Design doc:
`docs/prototype-design.md` (internal working doc, Chinese).

## What it does (target)

- Select any span of an AI answer, right-click → "追问" ("follow up"), and ask
  a question anchored to that span.
- The conversation grows as a tree of question/answer nodes; every node can
  be collapsed to return to an ancestor.
- The underlying session stays a plain timeline: each follow-up injects a
  compact tree-description message into the model context (via
  `agent.inject`), so the model understands the tree shape and the user's
  chain of thought.
- The tree is never stored separately: it is folded from the session log, so
  it survives refresh, restart, and fork.

## What exists today

- **Host face** (`src/index.ts`): `ChatTreeService` — the `chatTree.ask`
  Remote endpoint. For each anchored follow-up it folds the session log,
  allocates the branch id, resolves the parent node from the anchor, injects
  the `<branch>` tree-description message (`agent.inject`), then queues the
  question as a normal follow-up turn (`agent.followup`).
- **Tree fold** (`src/host/fold.ts`): pure event→tree fold shared by the
  service and the projection unit. Roots (unanchored questions, decision D2),
  branches (anchored), question/answer correlation by turn.
- **Model-facing texts** (`src/host/describe.ts`): session-start convention
  message (deduped via the log), `<branch>` notices with a full tree dump,
  question message with the quoted anchor (decision D3).
- **chatTree projection** (`src/host/projection.ts`): session-projection
  unit publishing the full tree to the browser via `useProjection('chatTree')`.
- **Typert artifacts**: hand-written host manifest + client contribution with
  zod codecs; verified against the loader and both registry faces.
- **Client face**: mounts the Remote and registers a "Tree" view tab (v0
  skeleton; the real tree renderer is phase 2).

## Tests (`npm test`)

- `scripts/test-fold.mjs` — fold unit tests (roots, branches, ids, seed,
  foreign injections).
- `scripts/test-ask.mjs` — ask() through the real gateway with stubbed
  agents: inject-before-followup ordering, id allocation, parent resolution,
  anchor-not-found / invalid-session rejection, seed dedup.
- `scripts/test-projection.mjs` — chatTree unit folded by the REAL
  session-projection registry over REAL detached sessions.
- `scripts/smoke.mjs` — gateway dispatch smoke test.

## Layout

- `src/index.ts` — host face: `ChatTreeService` (Typert Remote).
- `src/typert.host.ts` — host Typert manifest.
- `src/types/types.ts` — wire types + `chat-tree` MessageSourceMap entry.
- `src/host/` — fold, describe (model-facing text), projection unit, schemas.
- `src/client/` — browser face: plugin entry, Remote contribution, Tree view.
- `scripts/build.mjs` — build (tsc + esbuild; `--watch` for HMR dev loop).

## Develop

```sh
npm install
npm run build       # one-shot
npm run watch       # tsc --watch + esbuild --watch (client-hmr hot reload)
npm test
```

### Mount into a profile

```sh
cd ~/.dsh/profiles/web
pnpm add -w link:/path/to/dsh-chat-tree
# append to cordis.patch.yml:
#   - insert:
#       - id: chat-tree
#         name: 'dsh-chat-tree'
# restart dsh web — the "Tree" tab appears in the session header
```

## Roadmap

- Phase 2: read-only tree renderer (anchored spans, branch lines).
- Phase 3: selection → context menu → floating composer → node creation.
- Phase 4: polish (collapse UX, compaction re-injection, streaming).
- Phase 5: open source release (English docs).

## License

MIT
