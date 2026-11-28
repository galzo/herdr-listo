# Installing herdr-taskboard: your machine today, and anyone else's

Three questions: how Herdr is set up on Gal's machine right now, what was done to get there,
and how someone else would install it today (and how their setup would differ).

## 1. How Herdr is configured on this machine today

Herdr (the desktop app) is driven entirely by files in `~/.config/herdr-app/`. The pieces that
matter for the taskboard:

| Piece | File | State today |
|---|---|---|
| Shown layout | `layouts/main-copy.json` | Your personal clone of Herdr's `main` layout. gitview made it when it was installed. Herdr's own `layouts/main.json` is untouched (Herdr replaces it on every start anyway). |
| Right panel | `main-copy.json` → `panel` column → `panel-body` stack | Three children: `files`, `changes` (gitview), and **`taskboard`** (added by our install). The stack shows one child at a time; the panel is hidden until something shows it. |
| Mods | `mods/` | Herdr's shipped mods, gitview's, plus **`taskboard`** and **`taskboard-toggle`**: symlinks into this repo's `dist/mods/`. |
| Keys | `keys.json` | Your file (already edited by gitview). Our install added `"cmd-shift-b": "mod.open:taskboard-toggle"` under `global`. |
| Click state | `layouts/.state/main-copy.json` | Written by Herdr: whether the panel is shown, which stack child is active, sizes. Never edited by us. |
| Shared state | `shared.json` → `workspace.panels` | `["files", "changes", "taskboard"]`: the panel added `taskboard` so the `tabs` mod remembers the Board per space (see below). |
| Mod type files | `herdr.d.ts`, `gpui-kit.d.ts` | Written by Herdr on every start. `npm run typecheck` links to them; the repo never copies them. |

### What `main-copy.json` is

- **A layout is one file that describes the whole Herdr window**: which blocks exist (sidebar,
  tab bar, panes, right panel, status bar), how they're arranged, and the look. Herdr ships three
  (`main`, `terminals`, `win98`) and redraws the window from the shown one within a second of any
  edit.
- **Herdr's shipped layouts are read-only.** Herdr replaces them whole on every start. If you edit
  `main.json` anyway, the next start moves your version aside to `main-edited.json` and restores
  Herdr's. So nobody, including our install, should edit `main.json`.
- **To change a layout's structure you clone it**: `herdr-app do layout.clone '{"name":"main"}'`
  writes `main-copy.json` (`<name>-copy` is the default clone name) and switches the window to it.
  The clone is yours: Herdr never updates or replaces it. It records where it came from:
  `"cloned_from": {"name": "main", "version": "0.1.15"}`.
- **On this machine, gitview made it.** gitview's installer cloned `main`, then pointed the right
  panel's `changes` block at gitview (`{"mod": "gitview", "props": {"replaces": {"mod": "changes"}}}`)
  instead of Herdr's stock Changes mod. That's why the file exists and why it's the shown layout
  (`herdr-app status` → `"layout": "main-copy"`).
- **Our install only adds one block to it**: `taskboard` as a third child of the `panel-body`
  stack. It would do the same in any other personal layout that has a `panel-body` stack.
- **What you click is stored elsewhere.** Panel shown/hidden, which stack child is active and
  sizes go to `layouts/.state/main-copy.json`, not the layout file. So the layout file only
  changes when someone deliberately edits it.
- **Trade-off of a clone:** later improvements Herdr makes to its own `main` layout don't reach
  `main-copy.json`. To pick them up you'd re-clone and re-apply the edits: gitview's install, then
  `npm run install:local`, which adds the Board block again.
- **If you switch layouts** (`cmd-shift-l` cycles them), e.g. back to Herdr's `main`, that layout
  has no Board block: `cmd-shift-b` shows a "this layout has no Board panel" notice, and gitview's
  panel is gone too. Switching back to `main-copy` brings both back.

### If Herdr's `main` layout changes later

- Herdr updates `main.json`; **`main-copy.json` stays as it is**. Today the two are identical
  apart from gitview's Changes block and our Board block.
- **What still reaches you:** the layout is mostly a frame that names mods (`spaces`, `agents`,
  `tabs`, `files`, `pane`, `workspace-status`…). Those are Herdr's shipped mods, updated in place
  on every release, and the clone points at them. So changes to the tab bar, sidebar, panels,
  pane headers and menus still arrive. The look comes from `settings.json` either way.
- **What doesn't:** changes to the arrangement itself (a new region, blocks moved or resized, new
  pane-frame options, renamed block ids).
- **Where it could break:** shipped mods that rely on block ids. For example, the tab bar's Files
  and Changes buttons show and hide nodes called `panel`, `files` and `changes`. If a future
  `main` renames those, the clone needs redoing. Problems show in `layout.error` / `herdr-app status`.
- **Catching up:** delete or rename the old clone, re-clone `main`, re-run gitview's install, then
  `npm run install:local`. The old clone's `cloned_from` says which Herdr version it came from.

### Why there's no Board button next to Files and Changes

- The Files and Changes buttons aren't in the layout. Herdr's `tabs` mod draws them in code, and
  it hard-codes exactly those two (`mods/tabs/main.js:109-110`). There's no setting to add a button.
- The only way to add one is to clone the `tabs` mod as well and point the layout at the clone.
  A cloned mod is frozen like a cloned layout, but the cost is much bigger: `tabs` *is* the whole
  top bar's code (tab pills, agent status, the + menu, window buttons). All of Herdr's future
  tab-bar improvements would stop reaching you, for one button. So the plan uses `cmd-shift-b`
  (Q18), and a button waits in `roadmap.md`.

### The Board is remembered per space

- The `tabs` mod remembers which right-panel child each space had open and restores it when you
  switch back to that space, but only for ids listed in Herdr's shared value `workspace.panels`
  (default `["files", "changes"]`). Anything else it closes.
- So the taskboard panel adds `"taskboard"` to that list when it starts (stored in Herdr's
  `shared.json`; today it reads `["files", "changes", "taskboard"]`). Now the Board is remembered
  per space like Files and Changes. It adds no button: the `tabs` mod only draws the two it knows.
- `npm run uninstall:local` takes the entry out again. Herdr keeps shared state in memory and saves
  it in the background, so if Herdr is running during uninstall it can write the old list back:
  quit and reopen Herdr afterwards.

Outside Herdr's folder:

| Piece | Where | What |
|---|---|---|
| `board` CLI | `~/.local/bin/board` | A 5-line shell script: runs `src/cli/main.ts` with `/Users/you/.nvm/versions/node/v24.22.1/bin/node`, else `node` from PATH. |
| Claude skills | `~/.claude/skills/taskboard`, `~/.claude/skills/board` | Symlinks to `skill/taskboard/` (Claude loads it when the board is relevant: "run `board guide` and follow it") and `skill/board/` (the `/board [request]` command: injects `board context`, then does the request). |
| Board data | `~/.config/herdr-app/data/boards/` | `tb-dev.json` (+ `.json.1`), `bindings.json` (empty). |
| Install record | `~/.config/herdr-app/data/taskboard-install/` | `state.json` (what install did) and `backups/` (your `keys.json` and `main-copy.json` from before the install). |

What happens at runtime:

- `cmd-shift-b` → Herdr opens `taskboard-toggle` → it selects the `taskboard` child of
  `panel-body` and shows the `panel` column (or hides it if the Board already shows) → closes.
- The `taskboard` copy in the panel reads `data/boards/` and redraws when a file there changes. It
  shows the board bound to the active tab.
- Clicks in the panel run `board …` through Herdr's `exec`, which finds `~/.local/bin/board`.
- Agents in terminals run `board …` directly; Herdr's `HC_TERMINAL_ID` tells the CLI which tab it's in.

## 2. What was done, in order

1. **Repo built** (steps 1–5): domain, storage, CLI. Nothing outside the repo yet.
2. **Early links for testing** (step 6): `mods/taskboard` → `dist/mods/taskboard` and
   `~/.local/bin/board` → `src/cli/main.ts`, created by hand so the mod could be tried in Herdr
   before the install script existed.
3. **Scratch board** `tb-dev` created with the CLI, and two temporary tabs opened ("Board ·
   Taskboard Dev", "tb-compact") to take screenshots. Both tabs are closed now.
4. **Found:** Herdr doesn't notice changes behind a symlinked mod folder. Fixed in the build: it
   updates `dist/` in place and touches the installed link.
5. **First `npm run install:local`** (step 7): saw the early links as its own (`=`), added the
   `taskboard-toggle` link, backed up and edited `main-copy.json` (Board block) and `keys.json`
   (`cmd-shift-b`), and ran `herdr-app check` on both mods.
6. **Found:** Herdr's `exec` runs with a PATH that has `~/.local/bin` but not nvm's node, so
   `#!/usr/bin/env node` failed (`env: node: No such file or directory`). Every panel click and
   the closed-tab cleanup failed, and the cleanup toasted each failure (the errors you saw). Fixed:
   install now writes `~/.local/bin/board` as a wrapper script that names node. The second install
   replaced the symlink with it.
7. **Third install** (step 8): linked the skill once `SKILL.md` existed.
8. **Per-space memory fix:** the panel now adds `"taskboard"` to Herdr's shared
   `workspace.panels`, so switching spaces no longer closes the Board (details in §1).

Every install run since then reports `=` for everything (nothing to change).

## 3. How someone else installs it today

There's no published package. The only way is from a clone of the repo.

### What they need

| Need | Why |
|---|---|
| macOS, Herdr desktop app running | The mods run inside it; `herdr-app check` needs it installed. Linux should work but is untested. |
| Node 24+ | Runs the CLI's `.ts` directly and strips types in the build. |
| `~/.local/bin` on PATH | Where `board` goes. (Herdr itself puts `herdr-app` and `hc` there.) |
| A personal layout with a `panel-body` stack | Install never edits Herdr's shipped layouts. Anyone who installed gitview already has `main-copy.json`; otherwise: `herdr-app do layout.clone '{"name":"main"}'` (this also switches Herdr to the clone). |
| `cmd-shift-b` free | Otherwise install warns and leaves `keys.json` alone; they bind another key to `mod.open:taskboard-toggle` themselves. |

Install needs npm and the network **once**: `install:local` runs `npm ci` when the one runtime
dependency, `proper-lockfile` (the write lock), isn't installed yet. After that, nothing needs the
network. The dev dependencies (TypeScript, the type packages, ESLint and Prettier) come with it and
are only used by `npm run typecheck` and `npm run lint`.

### Steps

```sh
git clone <repo> ~/somewhere/herdr-taskboard      # repo is local-only today; needs a remote first
cd ~/somewhere/herdr-taskboard
herdr-app do layout.clone '{"name":"main"}'        # only if they have no personal layout yet
npm run install:local
board create my-board "My board"
board tab bind my-board                            # in the Herdr tab that works on it
```

Then `cmd-shift-b` in Herdr shows the Board.

To update: `git pull && npm run install:local` (rebuilds and touches the links, so Herdr reloads).
To remove: `npm run uninstall:local` (boards are kept).

## 4. Their install vs. yours

### The same

The install is the same mechanism for everyone, so **their machine also runs the taskboard from
the source folder**:

- The mods are symlinks into *their clone's* `dist/mods/`; the CLI wrapper points at *their
  clone's* `src/cli/main.ts`; the skill links to *their clone's* `skill/`.
- Same files touched, same backups, same idempotence, same uninstall.
- Same data location (`~/.config/herdr-app/data/boards/`) and format.

Consequences that apply to both of you:

- **Moving or deleting the clone breaks the install** (dangling links). Re-run `install:local`
  from the new place, or uninstall first.
- **`git pull` changes the CLI immediately** (it runs from `src/`). Mods change only after
  `npm run build` (or `install:local`).
- **The wrapper names the node that ran the install.** If that node goes away (an nvm upgrade),
  the wrapper falls back to `node` on PATH, which may not exist inside Herdr's `exec`. Re-run
  `install:local` after changing node versions.

### Different

| | Your machine | Someone else's |
|---|---|---|
| Role | You develop it: edit `src/`, `npm run build`, Herdr reloads | They use it. Same setup, but they only `git pull` + install |
| Layout | `main-copy.json` already existed (gitview) | May need `layout.clone` first; without gitview the stack has `files` and `changes` instead of gitview's |
| Key | `cmd-shift-b` was free | May be taken; install warns and skips |
| Node path in the wrapper | `~/.nvm/versions/node/v24.22.1/bin/node` | Whatever node they ran the install with (Homebrew, nvm, mise…) |
| Data | `tb-dev` scratch board, plus your own boards | Starts empty |
| `npm install` | Done | Done by `install:local` the first time (`npm ci`) |
| Linux | — | Untested: the build's symlink touch is a macOS workaround; `watchFolder` behaves differently there |
| Commits | Local git only | Needs the repo on a remote (GitHub, later) |

## 5. If it should be shareable without a clone (not built yet)

Two paths, both deferred (see `docs/roadmap.md`):

- **A copy install:** install copies `dist/mods/*` into `~/.config/herdr-app/mods/` (instead of
  linking) and puts a bundled CLI under the app folder. The installed copy then doesn't depend on
  a clone, at the cost of losing live reload from source. A `--copy` flag on `install:local`
  would cover it.
- **herdr.dev/mods:** Herdr's own sharing. A public GitHub repo with the `herdr-mod` topic, a
  `RECIPE.md` and a `preview.png` shows up there. Herdr's agent install flow copies `mods/<name>/`
  into the user's folder and merges a `keys.json`. That covers the two mods, but not the `board`
  CLI or the skill, which still need their own install step.
