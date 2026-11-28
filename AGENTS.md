# Working on herdr-taskboard

For agents developing this repo. (Agents *using* a board: run `board guide`.)

- `docs/architecture.md`: how it's built: layers, every file, the runtime flows, the install
  footprint. **Keep it in sync**: a commit that adds, moves or changes the job of a file, or
  changes what install touches, updates it too.
- `docs/design.md`: the decisions (Q1–Q21) and why. If a change contradicts it, update it in the
  same commit.
- `docs/roadmap.md`: what's deferred.

## Commands

```sh
npm test               # node --test: domain, storage (20 parallel writers), selection, every CLI command, build, install
npm run typecheck      # tsc twice: Node side (tsconfig.json) and the mods against Herdr's .d.ts (src/mods/tsconfig.json)
npm run lint           # eslint (type-aware, layer boundaries) + prettier --check; npm run format writes
npm run build          # src/mods/* → dist/mods/*, and touches the installed links so Herdr hot-reloads
npm run install:local  # deps (once) + build + links + layout block + key + skill + herdr-app check (idempotent)
npm run uninstall:local
herdr-app check ~/.config/herdr-app/mods/taskboard   # after any mod change; never call a mod done without it
```

All five must pass before a commit: `npm test`, `npm run typecheck`, `npm run lint`,
`npm run build`, and `herdr-app check` on both mods.

## Layers

`cli/` (router → controllers → presenters) → `domain/` (pure rules) → `storage/` + `herdr-core/`.
Lower layers never import upper ones. `cli`, `herdr-core` and `mods` may import `domain/` and
`shared/`; nothing imports `mods/` (only tests, for its pure `logic/`). `shared/` holds what the
CLI, the install scripts and the mods agree on (names, the full-view tab, panel commands, the
layout slot) and imports only `shared/` and `domain/`. The build copies both into each mod.
`domain/` and `shared/` must stay pure: no fs, no Node, no Herdr, so they run in both Node and
gpui-shell. `npm run lint` enforces these imports (`eslint.config.js`).

## Rules that are easy to break

- **Only the CLI writes board files**, always under `withLock` (`storage/fileLock.ts`, built on
  `proper-lockfile` pinned to exactly 4.1.2, because it relies on the library's lock table), and
  every write publishes through `writeFileAtomic(path, text, guard)` or calls `guard()` before its
  own rename. A new write path that skips the guard can be undone by a stale-lock takeover. The mod
  reads files and runs `board …` for every click (built by `logic/argv.ts`).
- **Every write command prints exactly one short line** (`presenters/resultLine.ts`). That line is
  all an agent's chat shows per update; keep it short and say where things stand now.
- **TypeScript is erasable-only** (`erasableSyntaxOnly`): no enums, namespaces or parameter
  properties. Node runs the CLI's `.ts` directly; the build only strips types. Relative imports end
  in `.ts`.
- **Mods run in gpui-shell, not Node**: no `setTimeout`, no Node APIs, no polling timers. Use
  `cx.spawn`, `watchFolder`, `cx.timer` only for data. Never keep a `cx`. Don't start work
  (`cx.spawn`, `exec`) from `render`; note it and let a task do it (see `lookForClosedTabs` and `logic/forgetQueue.ts`).
  `gpui-kit.d.ts` and `herdr.d.ts` in `~/.config/herdr-app/` are the truth (`types/` links to them).
- **Herdr's `exec` PATH may not have the user's node** (nvm), so `~/.local/bin/board` is a wrapper
  that names node, not a symlink.
- **Herdr doesn't see changes behind a symlink**: the build touches the installed link so the mod
  reloads. Build in place; don't delete `dist/mods/<name>`.
- Never edit Herdr's shipped layouts or mods; install only edits personal layouts (`main-copy.json`)
  and `keys.json`, with backups in `~/.config/herdr-app/data/taskboard-install/`.

## Testing the mod

Put new mod logic in `src/mods/taskboard/logic/` (no Herdr imports) so `test/panelLogic.test.ts`
can run it under Node.

## Testing the mod by hand

`herdr-app check` only renders the first frame (the "Loading" state). To see real states, use a
scratch board (`board create tb-dev "Dev"`), open the panel with `cmd-shift-b` or a full view with
`herdr-app do tab.new --name "Board · Dev" --mod taskboard --props '{"mode":"full","board":"tb-dev"}'`,
and screenshot with `herdr-app shot`. Herdr can't take clicks or keys from a script, so click
paths need a person.

## Git

The repo is public at https://github.com/galzo/herdr-taskboard. Ask before every commit and every
push. Commits use the repo-local personal identity (never a work email).
