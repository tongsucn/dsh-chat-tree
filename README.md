# dsh-chat-tree

Tree-structured follow-up conversations for the DSH Web UI.

**Status: phase 0 complete (skeleton verified end-to-end).** Design doc:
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

## What exists today (phase 0)

- **Host face**: `ChatTreeService` — a Typert Remote service (`chatTree.ask`)
  registered through the API gateway; currently validates + acknowledges.
- **Typert artifacts**: hand-written equivalents of the generator output
  (`src/typert.host.ts` host manifest, `src/client/remote.ts` client
  contribution), verified against the loader and both registry faces.
- **Client face**: a Cordis plugin that mounts the Remote contribution and
  registers a "Tree" view tab (conversation.view slot) with an RPC test
  panel — proves slot registration, session standard kit, and the full
  client→host Remote round trip.
- **Build**: `scripts/build.mjs` — tsc (host ESM + d.ts) + esbuild
  (browser bundle in `window.__ModuleLoader__.load` format).
- **Smoke test**: `scripts/smoke.mjs` — in-process gateway dispatch of
  `chatTree.ask` (happy path + codec rejection + unknown method).

## Layout

- `src/index.ts` — host face: `ChatTreeService` (Typert Remote).
- `src/typert.host.ts` — host Typert manifest.
- `src/types/types.ts` — wire types for the Remote surface.
- `src/client/` — browser face: plugin entry, Remote contribution, Tree view.
- `scripts/build.mjs` — build (tsc + esbuild; `--watch` for HMR dev loop).
- `scripts/smoke.mjs` — in-process gateway smoke test.

## Develop

```sh
npm install
npm run build       # one-shot
npm run watch       # tsc --watch + esbuild --watch (client-hmr hot reload)
node scripts/smoke.mjs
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

- Phase 1: injection pipeline — `agent.inject` (tree description) +
  `agent.followup` (question), chatTree session projection.
- Phase 2: read-only tree renderer (anchored spans, branch lines).
- Phase 3: selection → context menu → floating composer → node creation.
- Phase 4: polish (collapse UX, compaction re-injection, streaming).
- Phase 5: open source release (English docs).

## License

MIT
