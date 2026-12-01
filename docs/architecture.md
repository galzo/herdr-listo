# herdr-listo — architecture

How the system is built and how it runs. `design.md` says *what* and *why* (decisions Q1–Q23);
this file says *how*, file by file, and is kept in sync with the code. When they disagree, the
code and this file win; fix `design.md` too.

## 1. The big picture

Two programs share one folder of JSON files:

```
                    writes (only writer)                         reads (never writes)
 agent / person ──► board CLI ──────────► ~/.config/herdr-app/data/boards/ ◄────── listo mod (in Herdr)
   (terminal)       src/cli/               <board-id>.json  (+ .json.1 backup)       src/mods/listo/
                                           bindings.json                                   │
                                           .write-lock/ (only while a write runs)          │ clicks
                                                                                           ▼
                                                                            exec("board", [...]) ──► board CLI
```

- **`listo` CLI** (Node 24, TypeScript run directly): every change goes through it. It takes a
  lock, applies a pure domain operation, writes the file atomically, prints one line, and exits.
  There is no daemon.
- **`listo` mod** (runs inside the Herdr app, in gpui-shell): draws the compact panel and the
  full view. It reads the files when the folder changes (`watchFolder`), and runs the CLI for
  every click. So there is exactly one writer, and every view (panel, full-view tabs, `listo view`)
  shows the same thing.
- **`listo-toggle` mod**: a tiny helper for `cmd-shift-b` that shows or hides the panel.
- **`domain/`** and **`shared/`** are shared: the CLI imports them from `src/`, and the build copies
  them into each mod, so the rules, the summary the views show, and the contract between the two
  programs (names, the full-view tab, the panel commands, where the Board sits in a layout) are the
  same code in both places.

## 2. Layers

```
 src/cli/            API: main → router → controllers → presenters
    │
    ▼
 src/domain/         pure rules: model + validation, operations, boardSummary, migrations, boardFile
    ▲                (no fs, no Node, no Herdr: runs in Node and in gpui-shell)
 src/shared/         pure contract between the CLI, the install scripts and the mods: names
    ▲                (mod id, shared keys, the "has no board" phrase), full-view tab, panel
    │                commands, layout slot, text helpers. Imports only shared/ and domain/.
 src/storage/        files (Node): lock, atomic write, board + binding repositories
 src/herdr-core/     talks to Herdr: herdr-core (`hc`: which tab a terminal is in) and the
                     Herdr app (`herdr-app`: its tabs, its layout, UI commands)

 src/mods/           the Herdr UI; imports domain/ and shared/ only (copied in by the build)
```

Lower layers never import upper ones. `cli`, `herdr-core` and `mods` may import `domain/` and
`shared/`; `domain/` imports nothing else; nothing imports `mods/` (tests excepted: they run the
mods' pure `logic/`). `npm run lint` enforces this (`import-x/no-restricted-paths` in
`eslint.config.js`), plus no `node:` imports in `domain/` and `shared/`.

## 3. Files

### `src/domain/` (pure; shared by CLI and mod)

| File | What it does |
|---|---|
| `model.ts` | Types (`Board`, `Task`, `Step`, `Question`, `Decision`, `Link`, `Bindings`), `FORMAT_VERSION`, `STATUSES`, `NEEDS_REASON`, `isClosed` (done or dropped), `STATUS_GLYPH` (the one mark per status: `○ ◐ ⛔ ✓ ✗`, in the CLI's lines and the mod's list and menu), `Result<T>` (`ok`/`err`; an error may carry a `code`: `"no-board"`, `"not-json"`, `"wrong-id"`, `"no-binding"`, for callers that react to the kind of failure), `isPlainObject` (the one "is a JSON object" check), id checks (`checkTaskId` against `TASK_ID`: ≤ 4 characters, optional capital, up to 3 digits, optional `a`–`z` or `.digit`, design Q19; its error says the rule via `TASK_ID_RULE`; `isTaskId`; `noTaskError`: "no task", or for an id that breaks the rule the hint that long ids were renumbered; `highestTaskNumber`), text checks (`checkLine`: one line, no control characters; `checkMarkdown` for notes), `validateBoard` (what's read from disk, incl. the board's own `summary` / `description` / `links`, design Q23; rejects duplicate question ids and empty link kinds; `isLinks` checks task and board links alike), `repairBoard` (moves the question counter past every existing `qN`), `validateBindings` (a binding is `{board, current_task_id, tab_name, bound_at}`; a missing or non-text `current_task_id` reads as null, design Q21), `emptyBoard`/`emptyTask`. |
| `operations.ts` | One pure function per change: `(board, args) → Result<Change>`. Never mutates its input (works on a JSON clone). `Change` = new board + the task/question id it touched or created. Board-level: `renameBoard`, `setBoardSummary`, `setBoardDescription`, `addBoardLink`, `removeBoardLink` (Q23), sharing `summaryText` / `descriptionText` / `makeLink` with the task versions. Ordered boards · tasks (incl. links) · steps · questions · decisions · notes. E.g. `addTask` (auto-numbers), `setTaskId` (renumber a task), `moveTask`, `setStatus` (reason rules), `checkStep`, `addQuestion` (stable `qN` ids from `nextQuestionNumber`), `addDecision` (`--answers` marks the question answered), `addNote`. Shared checks: `itemError` / `findItem` (1-based step/link/decision numbers), `findQuestion`. Plus one op on bindings: `retargetCurrentTask(bindings, boardId, from, to)` (tabs whose current task was `from` follow it to `to`, or lose it with null; returns new bindings and how many changed). |
| `boardSummary.ts` | What the views show: `summarizeBoard(board, currentTaskId)` → the current task of the tab the view is for (given by the caller, design Q21), DOING / BLOCKED / UP NEXT / DONE / DROPPED groups, done/total via `boardProgress` (dropped excluded; the one place every view and the CLI count it); `suggestedNext` (the next task to suggest under a done/dropped current task); `currentTaskOf(board, binding)` (a binding's current task on this board; another board, none or a dangling id read as null); `currentTabsByTask(board, bindings, exceptTab?)` (task-id → names of the tabs whose current task it is); `nextAction` (the `next` override, else the first unchecked step); step progress; open-question counts; `sectionCut(n)` / `SECTION_LIMIT` (the compact views list at most 10 tasks per section: all while n ≤ 11, else 10 and "N more"; design Q20); `linkLabel(link, "full" | "short")` (how a link reads: `ticket sc-1` in the CLI and the full view, the key alone on the panel's card). Used by `listo view`, the panel and the full view. |
| `boardFile.ts` | Text → value for the files in the boards folder, used by both the CLI's storage and the mod (each does only its own reading): `parseBoard(text, expectedId)` = JSON parse → `migrateBoard` → the id must match the file name (codes `"not-json"`, `"wrong-id"`); `parseBindings(text)` (null when damaged); `BoardListing` + `listingOf(board)` (id, title, done/total). |
| `migrations.ts` | `runMigrations(raw, migrations, target)`: refuses newer formats, runs `MIGRATIONS[n]` for each older version. `migrateBoard(raw)` = that up to `FORMAT_VERSION`, then validate and repair (the only path production code uses). Format 2 added the task `description` (`MIGRATIONS[1]`), format 3 the `summary` (`MIGRATIONS[2]`), each giving every task an empty one; format 4 made task-ids short (`MIGRATIONS[3]` = `renumberLongTaskIds`: every id that breaks the rule becomes the next free number above the board's highest, in board order, and the then board-level focus follows; deterministic, so the CLI and the panel renumber alike); format 5 moved the current task to the tab bindings (`MIGRATIONS[4]` = `dropBoardFocus`: deletes the board's `focusTaskId`, seeding nothing; design Q21); format 6 gave the board its own `summary`, `description` and `links` (`MIGRATIONS[5]` = `addBoardHeader`: empty values, design Q23). Older files load (and are saved in the new format on their next change). |

### `src/shared/` (pure; what the CLI, the install scripts and the mods agree on)

| File | What it does |
|---|---|
| `names.ts` | `MOD_ID` (`"listo"`), `TOGGLE_MOD_ID`, `PANELS_KEY` (`"workspace.panels"`), `GOTO_KEY` (`"listo.goto"`), `NO_BOARD` (the "has no board" phrase `listo tab unbind` prints and the forget queue reads). |
| `fullTab.ts` | The full-view tab: `fullTabName` (`Listo · <title>`), `fullViewBoard` (which board a tab mirrors), `ScrollTarget`, and `fullViewTab(board, task?, part?)`: the one `tab.new` args builder `listo expand` and the mod's ⤢ both use. |
| `commands.ts` | The commands sent to the panel (`herdrCommand(c)` = `listo.<c>`): `focus`, `task_<tab>_<task>`, `list_<tab>`; `parsePanelCommand`. |
| `slot.ts` | `LayoutNode` (the one layout-node type) and `boardSlot`: where the Board block sits in a layout and whether it shows (the toggle mod, `listo panel`, install). |
| `text.ts` | `plural`. |

### `src/storage/` (Node; the only code that touches board files)

| File | What it does |
|---|---|
| `paths.ts` | `appHome()` = `$HERDR_APP_HOME`, else `~/.config/herdr-app` (the scripts use it too); `boardsDir()` = `$LISTO_DIR`, else `<appHome>/data/boards`. |
| `fileLock.ts` | `withLock(dir, (guard) => …)`: the write lock, using **`proper-lockfile` 4.1.2** (pinned; the only runtime dependency). The lock is a folder `<dir>/.write-lock`, created atomically; while held, the library refreshes it every 1 s (heartbeat), so a slow but live holder is never taken over; a lock whose heartbeat stopped for 5 s is taken over; waiters give up after ~8 s with a one-line "busy" error. **The guard**: right before every publishing rename, it checks the lock folder is still ours (device + inode + birth time) and not reported compromised; if not, the write is refused with one line and our entry is dropped from the library's table *without touching the disk*, so its exit hook can't delete the other command's lock. The remaining window (microseconds between guard and rename, after a crash with two waiters) is accepted: only OS locks avoid it. Ordinary crashes (Ctrl-C, SIGTERM) clear our lock at once via the library's exit hook. |
| `atomicFile.ts` | `writeFileAtomic(path, text, guard)`: write `<file>.tmp-<pid>-<rand>` → fsync → guard → rename over the target; a refusal removes the temp file. Readers see a whole old file or a whole new one. |
| `boardRepository.ts` | `load` (reads the file, then `parseBoard`, adding the board id and backup path to its errors; a missing board's error has code `"no-board"`), `create`, `update(id, op)` (= `updateLocked` inside the lock; `updateLocked(id, op, guard)` lets a caller holding the lock also change bindings) = lock → load → apply → **skip the write if nothing changed** → copy the current file to `<id>.json.1` (the one backup) → guarded atomic write, so parallel writers never lose an update and no-ops don't overwrite the backup; `list` (non-archived); `archive` (marks archived, guard, moves to `archive/`, drops the backup). |
| `bindingRepository.ts` | `bindings.json` (built from the boards folder and its `locked`, plus an optional `warn`): `all`, `get`, `set`, `remove`, `removeBoard`, `setCurrentTask(tab, task|null, loadBoard)` (the tab must be bound, error code `"no-binding"`; the task must be on its board, read inside the lock), `retargetLocked(guard, board, from, to)` (for a caller already holding the lock: task set-id / remove), under the same lock, with one backup `bindings.json.1`. A damaged file is never treated as empty on a write: it's copied to `bindings.json.corrupt` (one file, overwritten), the bindings come back from `.1` (else `{}`), and one warning line goes to stderr. Reads never write and fall back to `.1`. Parsing is `parseBindings`. |

### `src/herdr-core/`

| File | What it does |
|---|---|
| `currentTab.ts` | Finds the Herdr tab a command runs in: `$HC_TERMINAL_ID` (Herdr sets it, e.g. `t5`) → `hc get t5 --json` → `labels["herdr.tab"]` is the tab id; the tab name comes from the `where` label (`"<space> / <tab>"`, split on the last " / "). Outside Herdr: `outside`. |
| `exec.ts` | The one way to run `hc` / `herdr-app`: `execText` (stdout; 5 s timeout; a failure is one line: the tool's JSON `error`, else stderr, stdout, a fallback) and `execJson` (returns `unknown`; callers narrow it). |
| `herdrApp.ts` | The Herdr app, for `listo panel` / `listo expand` / `tab bind --tab <name>`: `herdr-app status` (shown layout) + the layout file + Herdr's click state (`layouts/.state/<name>.json`, read only) → the toggle's `boardSlot`; `activeTabs()` and `allTabs()` from one `herdr-app ls` parser (`parseLs`); `herdr-app do <command> <json>`. The one `Tab` type; `TAB_ID` is the shape of a tab id (`tb` + hex), which skips the name lookup (remote tabs' `machine/` ids aren't handled yet). |

### `src/cli/` (the `listo` command)

| File | What it does |
|---|---|
| `main.ts` | Entry (`#!/usr/bin/env node`). `run(argv, env)` → `{code, stdout, stderr}` (tests call it in-process); prints and sets the exit code: 0 ok, 1 failed, 2 bad usage. |
| `router.ts` | `ROUTES` (in `listo guide`'s order; a test checks every usage appears in the guide): `"<thing> <verb>"` → `{usage, note?, min/max positionals, allowed flags, run}`; `note` is a line `--help` prints under the usage (`task add` and `task set-id` give the task-id rule). `DEFAULT_VERB`: a thing given no verb (bare `listo panel` = `panel open`). `listo <thing> --help` lists its verbs' usages, then their notes once. `parse` splits argv (only `--x` tokens are flags, so a note like `"- item"` stays text; `--` ends flags; `--x=v` works), checks arity and flags, pulls out `--board`. A name that is a value-less switch for one command and a flag for another (`view --all` vs `tab unbind --all <board-id>`) is read by `isSwitch` against the command when its words came first (before them: a switch unless a plain value follows). |
| `args.ts` | `Args` (positionals, flags, the route's usage) and how controllers read them: `pos(a, i)`, `positiveInt(a, i, what)` (step/link/decision numbers), `flag(a, name)`, `usageError(a)`. |
| `context.ts` | `Ctx` handed to every action: repositories, env, `today()`, a memoized `tab()` lookup, `boardId()` (runs board selection), `load()`, `update(op)`, `updateAndRetarget(op, from, to)` (board write and the bindings' `current_task_id` follow-up in one lock: task set-id / remove), `tabId()` (this terminal's tab id or null). `CliError` = a one-line failure (+ `listBoards`, exit code); `loadError(r)` (the list of boards only for a missing board), `findTaskOrThrow(board, id)`. |
| `boardSelection.ts` | The v1 rules: `--board` → `$LISTO_BOARD` → this tab's binding → structured error (unbound tab / outside Herdr / tab unknown). |
| `controllers/*.ts` | One file per thing (`board` (also `view` and `context`), `task`, `step`, `question`, `decision`, `note`, `tab`). Each action: select the board → `ctx.update(op)` → hand the result to a presenter. `tabController` also does `tab set-current-task` / `clear-current-task` (`changeCurrentTask`: `--tab` id or bound name, else this tab) and `tab list` (with `▶ <task>`); `taskController.setId` / `remove` use `ctx.updateAndRetarget`. |
| `controllers/uiController.ts` | `panel open`, `panel close`, `panel focus [<task-id>]`, `panel list` (one route each; show the Board in the right panel only if hidden, hide it only if it shows, or show it and send `listo.focus`; with a task id it sends `listo.task_<this tab>_<task>` instead, which opens that task's page in *this* tab's panel state, wherever you're looking; `list` sends `listo.list_<this tab>`: back to the task list) and `expand [<task-id>]` (select the board's full-view tab if open in the active space, else `tab.new` one with `fullViewTab`). Changes the screen, not the board; its lines come from `presenters/uiLine.ts`. |
| `presenters/resultLine.ts` | The one line every write prints (`✓ 7 · step 5 checked (5/6)`), named `<thing><Verb>` and grouped like the guide; status marks from `STATUS_GLYPH`; `clip`; `currentTaskSet` / `currentTaskCleared`. It's all an agent's chat shows per update. `currentTaskSet` reminds to set the task doing when it is still todo or blocked. |
| `presenters/uiLine.ts` | What `listo panel …` and `listo expand` print (`uiLines`), and their Herdr errors. |
| `presenters/boardText.ts` | `listo view` (like the panel: DOING, BLOCKED and UP NEXT cut by `sectionCut`, the last shown line ending in `+N more (listo view --all)`), `listo view --all` (no cut; DONE and DROPPED as full lines) and `listo view <task-id>` (every field; `--all` with it is a usage error); `progressBar`. Under the title line, the board's summary and numbered links (`--all` adds its description; design Q23). CURRENT TASK is the current task of the tab the command runs in, shown only when that tab is bound to the board; tasks current in other tabs end in `◆ <tab name>` (design Q21). |
| `presenters/errorLine.ts` | `✗ message` (+ `boards: a, b` when no board could be selected). |
| `presenters/guideText.ts` | `listo guide`: commands + when-to-update rules for agents; `usageText` for `listo` / `--help`. |

### `src/mods/listo/` (the Herdr mod; one View, four modes)

`main.ts` default-exports `Taskboard`. `props().mode` picks what the copy is:

| Mode | Where it lives | Opened by |
|---|---|---|
| *(none)* panel | the `listo` block in the layout's right-panel stack | `cmd-shift-b` (toggle mod) |
| `full` | a Herdr tab whose only pane is this mod | ⤢ / `o` / menu → `tab.new` with `fullViewTab` (`{mod: "listo", props: {mode: "full", board, task?, part?}}`) |
| `menu` | a popup overlay | right-click a task |
| `reason` | a dialog overlay | menu → Blocked… / Drop… |

| File | What it does |
|---|---|
| `main.ts` | State and wiring. `init`: starts the watch loop (`watchFolder(boardsDir)` → `reload` → `notify`), the `nextCommand` loop (`onCommand`: `"focus"` → take the keyboard; `task_…`/`list_…` → that tab's panel state) and, in panel mode, the `ForgetQueue`'s loop. Props are checked by `logic/props.ts` (a menu or prompt missing a field closes itself). Implements `Host`/`FullHost` (select, open task, back, `isOpen`/`toggleFold` on this view's folds, `togglePicker`, open full view, open menu, open link) by calling `logic/panelState.ts`. Panel state is kept **per Herdr tab** (`panelFor(tabId)`, keyed by `focused().tab`), so switching tabs switches boards and keeps each tab's place. A full-view tab has no binding: the panel **mirrors** it, showing the board that tab is the full view of (`shared/fullTab.ts`: a tab with a listo pane, named `Listo · <title>`). `render` picks the mode; the panel's `renderPanel` picks the page (`renderPicker`, `renderTaskPage`, `renderList`), each building `Row[]` and keeping them, so mouse and keys act on what's drawn. |
| `boardFiles.ts` | Reads the folder with Herdr's `readdir`/`readTextFile` into a `Snapshot` (boards, unreadable files + why, bindings, listing). Parsing is `domain/boardFile.ts`, so a file the CLI refuses (bad JSON, bad format, an id that isn't its name) is listed under `errors` with the same reason (the picker shows it). A damaged `bindings.json` reads as its backup `.1`. `isRelevant` ignores watch batches that only touched the lock folder or temp files. Never writes (it only `mkdir`s the folder so it can be watched). |
| `cliActions.ts` | Every click → `exec(<home>/.local/bin/listo, argvFor(action))` (by path, so PATH doesn't matter; plain `listo` if that can't start). A failure becomes an error toast with the CLI's one-line message. `forget` is the quiet variant used by the forget queue (`unbindSucceeded`: worked, or the CLI said `NO_BOARD`). |
| `compactList.ts` | Panel list: header (title ▾ · done/total · ⤢), the board's top (Q23: link chips, the summary cut to about two lines and "full ▾" swapping in the long description, fold `boardDescription`, `logic/clamp.ts` `boardDescriptionView`; rows only when set, then a divider), CURRENT TASK card (this tab's current task, from its binding; no card when the panel's tab isn't bound to the board, e.g. mirroring a full view), DOING, BLOCKED (with reason), UP NEXT, each cut by `sectionCut` (at most 10, then a centred, accent-coloured `N more (show all) ▾` link row that spreads the section out, `show fewer ▴` to fold it back; folds `doingAll` / `blockedAll` / `upNextAll`), DONE folded. DOING, BLOCKED and UP NEXT rows end in a warning-coloured `?N` while the task has open questions (`logic/questions.ts` `questionBadge`). A task current in another tab on the board carries a dim `◆ <tab>` tag (`logic/currentTask.ts`). |
| `compactTask.ts` | Panel task page: ← back · ⤢; the card (id · title · status pill, `▶ current` / `◆ <tab>`, reason, links); the **summary** (short description) as markdown, with "full ▾" swapping in the long **description** and "short ▴" back (`logic/clamp.ts` `descriptionView`; without a summary, the description's first lines stand in); goal and next; steps (checked ones folded); then **QUESTIONS**, **DECISIONS** and **NOTES** (markdown), each folded until opened (task folds start over when another task opens). While a question is open, QUESTIONS moves up to just before the steps instead, after the description, goal and next (`logic/questions.ts` `placeQuestions` over the page's part list), open by default (fold `openQuestions`), headed `⚠ OPEN QUESTIONS (N)` in the warning colour: open ones (with their id), then `✓ N answered` folding the rest (fold `answeredQuestions`). A click selects a question; Enter / space answers it. |
| `fullView.ts` | Full-view tab: under the title bar, the board's top (`boardTop`, Q23: link chips, the whole summary, "full ▾" opening the description under it); ordered list (done/dropped folded) + bound tabs with × on the left; every field of the selected task on the right (under the links, the summary with the same "full ▾" toggle to the long description, and the notes, as `TextView.markdown`). The detail column is built from a list of `{ part, el }`, so scrolling to a part (a `ScrollHandle`) finds its index there; `detailRows` returns the keyboard rows as `{ all, steps, questions, open }` (`all` in drawn order; the shared `stepRow`/`questionRow` with `FULL_ROW`: a number/id column, larger text). While a question is open, `⚠ OPEN QUESTIONS (N)` comes just before the steps (after the description, goal and next; `placeQuestions`), answered ones behind `✓ N answered`. Each task some tab is on is marked `▶ <tab name>` (one per tab), in the list and on the title line; there is no "Set as current task" and `f` does nothing (this tab has no binding). |
| `boardPicker.ts` | The ▾ picker (and the page an unbound tab shows): boards, broken files, "Unbind this tab". Picking runs `listo tab bind <id> --tab <tab-id> --tab-name <name>`. |
| `statusMenu.ts` | `StatusMenu` (menu mode; its height comes from its item count) and `ReasonPrompt` (reason mode, an `Input`), each built with its typed props. Both run the CLI and close themselves. The menu's "Set as current task" (`listo tab set-current-task <id> --tab <tab>`) shows only when its props carry a bound `tab` (the panel's, not the full view's). `chooseStatus`: a status that needs a reason (`NEEDS_REASON`) asks for it first; the menu and the panel both use it. |
| `navigation.ts` | `openFullView`: if the board's full-view tab (`Listo · <title>`) is already open in this space, select it and send it a `GOTO_KEY` shared value (a `Goto`: task/part, read back with `parseGoto`); otherwise `tab.new` with `fullViewTab`. |
| `widgets.ts` | `Row` type, the `Theme` interface (every color the mod uses; `colors()` is the one cast from `theme()`), status colors, pill, progress bar, section header, row frame, `foldRow` (with an optional count and colour), `finishedFoldRow` (`✓ N done` / `✓ N answered`), `hint`, `iconButton` (⤢), `headerBar`, `linkChips` (links as accent chips that open on click; a task's card and the board's top, short or full labels), and the step and question rows both views use: `stepRow`/`questionRow` with `ItemRowOpts` (text size, truncate, a leading id column for questions; steps are always numbered). A click on a step's box checks it (the rest of the row only selects); a click on a question only selects it (Enter / space toggles a step or answers a question). Colors are `theme()` names, so light and dark themes work. |
| `logic/` | The pure parts, with no Herdr imports, so Node tests run them: `rows.ts` (`moveSel`, `clampSel`, `neighbourTask` for J/K), `keys.ts` (`handleKey` by keystroke: j/k, Enter, space, Esc/h, shift-j/k, f, o), `relevance.ts` (`isRelevant`), `currentTask.ts` (`currentView(board, bindings, tabId)`: the bound tab, its current task, the other tabs' by task; `tabTags` / `shortTabName`: the `◆`/`▶ <tab>` tags), `argv.ts` (`argvFor`: every CLI command the panel runs, incl. `tab set-current-task --tab=<tab>`, flags first as `--name=value`, then `--`, then text, so user text never reads as a flag or as help), `clamp.ts` (`clampMarkdown`, `descriptionView`: summary vs long description; `clampChars`, `boardDescriptionView`: the board's summary cut to about two panel lines, `PANEL_TWO_LINES`), `questions.ts` (`openCount`, `splitQuestions`, `questionsFold`: `openQuestions` while one is open else `questions`, `placeQuestions`: QUESTIONS first while one is open, `questionBadge`: the list's `?N`), `sizes.ts` (layout sizes the views share: header, row height and gap, list padding, fold margin; `idColumnPx(fontPx)`: the task-id column width that fits the widest 4-character id, used by the list rows, current-task card, task card and full view), `panelState.ts` (`PanelState`/`FullState` and every change to them: `showTask`, `showList` (always closes the picker), `goBack`, `taskGone`, `togglePicker`, `selectFullTask`; folds are one map of overrides over `OPEN_BY_DEFAULT`, read with `isOpen`, flipped with `toggleFold`), `props.ts` (`parseProps`: props → a union on `mode`; `parseGoto`), `forgetQueue.ts` (below; and `unbindSucceeded`). |
| `state.ts` | The `Host` interface the views call. |
| `mod.json` | `{"place": "none", "focusable": true, "title": …, "overlay": {"width": 220, "height": 260}}`: never auto-docked; `pane.go` can give it the keyboard; the overlay size is the default for its popups. |

**Remembered per space.** Herdr's `tabs` mod restores each space's right-panel choice, but only
for ids in shared `workspace.panels` (`PANELS_KEY`). The panel copy adds `"listo"` there when it starts
(`rememberPanelPerSpace` in `main.ts`), so switching spaces doesn't close the Board. No button
appears: the `tabs` mod only draws Files and Changes.

**Closed tabs.** Herdr has no "tab closed" event, so the panel copy checks for itself.
- **When it looks:** on every redraw (Herdr redraws when tabs change) and after every reload,
  `lookForClosedTabs` compares `bindings.json` with `spaces()`. It only looks when every machine's
  layout is `ready` and at least one tab exists, so a loading screen never looks like "all tabs
  closed".
- **The `ForgetQueue`** (`logic/forgetQueue.ts`, in the panel copy's memory only; `bindings.json`
  stays the source of truth) notes each bound-but-missing tab with the time. A tab that reappears
  is dropped (Herdr's list flickered). One background loop sleeps until poked, unbinds only tabs
  missing for **10 s** (`listo tab unbind --tab <id>`), sleeps until the next note is due and asks
  the panel to look again first; if Herdr can't be trusted at that moment, the grace period starts
  over.
- **Robustness:** pokes while it's busy aren't lost (the map is drained before it sleeps); a failed
  unbind waits for later activity rather than retrying in a loop; tabs it already unbound are
  ignored while the panel's snapshot catches up. Render itself starts no work, which Herdr doesn't
  allow.
- **Done hint:** when the current task is done or dropped, the panel shows the suggested next task
  (`suggestedNext`), like `listo view`.

### `src/mods/listo-toggle/`

`main.ts` (with `shared/slot.ts`'s `boardSlot`) opens as an invisible 2×2 window (`mod.json` overlay), finds the `listo` block in
`layout()`, and either hides its panel (when the Board already shows) or runs `layout.select
{stack, child}` + `layout.show {panel}` and sends `listo.focus`. Then it closes itself. Same
pattern as gitview's `cmd-shift-g`.

### `skill/` (Claude Code)

| Skill | How it's triggered | What it does |
|---|---|---|
| `listo/SKILL.md` | Both ways: Claude loads it by itself when its description matches (session start in a bound tab, the board is mentioned, a task starts/finishes…), and the user can type `/listo [request]` | Runs `listo context` while it loads (inline `!` command, allowed by `allowed-tools: Bash(listo context)`) and puts the output in the conversation: the tab's board and the guide. Text after `/listo` is passed to the agent as a request (`$ARGUMENTS`), never to the command, so free text can't break it. `listo context` always exits 0 (an unbound tab gets the reason and the list of boards), because a failing inline command would abort the skill. Then: the rules that are easy to miss (starting a task = current + doing, questions on the board first). |

### `scripts/`

| File | What it does |
|---|---|
| `build.ts` | `src/mods/<name>/` → `dist/mods/<name>/`. `.ts` → `.js` with Node's `module.stripTypeScriptTypes()` and relative `.ts` imports rewritten to `.js`; an import into one of the `VENDORED` folders (`domain`, `shared`) makes it copy that folder into the mod's own `domain/` or `shared/` (Herdr loads a mod only from its folder; the copies sit side by side as in `src/`, so `shared/` → `domain/` imports keep working). Assets copied. Updates in place (only changed files, stale ones removed) and then touches the installed symlink: Herdr watches `~/.config/herdr-app/mods`, and macOS reports no change behind a symlink. |
| `typecheck.ts` | Links Herdr's `herdr.d.ts` / `gpui-kit.d.ts` into `types/` (Herdr rewrites them on every start), then runs `tsc` (TypeScript 6) on both projects. |
| `installLib.ts` | `install(paths)` / `uninstall(paths)` (see §5), one function per step (`linkMods`, `installCli`, `addLayoutBlock`, `bindKey`, `linkSkills`, `removeOldLock`, …). Records what it did in a state file, saved even if a step fails, so uninstall removes exactly that. |
| `install.ts`, `uninstall.ts` | Thin wrappers for `npm run install:local` / `uninstall:local`. |
| `demo/*.sh` | Demo only, not part of Listo: set the scene for the README's screenshots and GIF on the made-up board `demo-api` (`seed`, `stage`, `play`, `clean`; see `demo/README.md`). Touch no other board. |

`docs/images/` holds the README's images (`logo.png`, screenshots, the GIF).

### Two TypeScript projects

| Config | Covers | Types |
|---|---|---|
| `tsconfig.json` | domain, shared, storage, herdr-core, cli, scripts, test | `@types/node` |
| `src/mods/tsconfig.json` | mods + domain + shared | Herdr's `herdr.d.ts` (path-mapped to `"herdr"`) and `gpui-kit.d.ts`; no Node types (they clash) |

Both extend `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `erasableSyntaxOnly` (no
enums, namespaces or parameter properties, so stripping types is always safe),
`allowImportingTsExtensions`.

### Lint and format (dev only)

`npm run lint` = `eslint .` + `prettier --check .`; `npm run format` = `prettier --write .`.
`eslint.config.js`: typescript-eslint's type-checked rules over both tsconfigs, the layer rule
(`import-x/no-restricted-paths`), no `node:` imports in `domain/`/`shared/`,
`no-non-null-assertion` and `no-unused-vars` as errors (tests are exempt from the promise, `any`
and `!` rules), then `eslint-config-prettier`. Prettier: `.prettierrc.json` (print width 160,
otherwise defaults); `.prettierignore` skips `dist/`, `types/`, the lockfile and Markdown.
TypeScript is pinned to 6.x for everything: typescript-eslint needs TypeScript's JS API, which
TypeScript 7 doesn't have yet. Move to 7 once typescript-eslint supports it. None of the dev
dependencies are needed to install or run the CLI.

## 4. How things flow

**An agent updates the board** (`listo step check 7 5` in a Herdr terminal):

1. `router.parse` → route `step check`, args `["7", "5"]`.
2. `ctx.boardId()`: no `--board`, no `$LISTO_BOARD` → `currentTab`: `hc get $HC_TERMINAL_ID --json` →
   tab id → `bindings.json` → `my-app`.
3. `repo.update("my-app", b => checkStep(b, "7", 5))`: lock → load + migrate → pure op →
   (unchanged? stop) → copy current to `.json.1` → temp + fsync → guard → rename → unlock.
4. `resultLine` → `✓ 7 · step 5 checked (5/6)`; exit 0.
5. Herdr's `watchFolder` wakes every listo copy (panel, full-view tabs) → `reload` → redraw.

**You click a step's box in the panel** (a click on the rest of the row only selects it): `act.checkStep` → `exec(~/.local/bin/listo, ["step", "check",
"--board=my-app", "--", "7", "5"])` → same path from step 3. The panel changes nothing itself; it
redraws when the file changes.

**You switch tabs:** Herdr re-renders the panel; `focused().tab` is now another tab, so the panel
reads that tab's binding and its own `PanelState`.

## 5. How it's installed (`npm run install:local`)

Idempotent; every edited file is backed up once (the first backup is the pre-install original).

| # | What | Where | How |
|---|---|---|---|
| 0 | Dependencies | `node_modules/proper-lockfile` | only if it doesn't resolve: `npm ci` (or `npm install`), which needs the network once. Never `--omit=dev` (this repo is also the dev checkout). |
| 1 | Build | `dist/mods/listo`, `dist/mods/listo-toggle` | `scripts/build.ts` |
| 2 | Mods | `~/.config/herdr-app/mods/listo` → `dist/mods/listo`, same for `listo-toggle` | symlinks; edit + `npm run build` = live reload |
| 3 | CLI | `~/.local/bin/listo` | a 5-line **wrapper script** (not a symlink): `exec <node that ran the install> src/cli/main.ts "$@"`, falling back to `node` on PATH. Herdr's `exec` (the panel's clicks) runs with a PATH that may not include nvm's node, so `#!/usr/bin/env node` alone fails there. |
| 4 | Panel block | every **personal** layout with a `panel-body` stack (here: `layouts/main-copy.json`) | appends `{"type": "block", "id": "listo", "content": {"mod": "listo"}}`; Herdr's shipped layouts are never touched |
| 5 | Key | `~/.config/herdr-app/keys.json` → `global."cmd-shift-b": "mod.open:listo-toggle"` | only if no section binds `cmd-shift-b` already; else a warning. A `keys.json` that isn't valid JSON is left alone, with a warning. |
| 6 | Skill | `~/.claude/skills/listo` → `skill/listo` | symlink |
| 6a | Old name | a machine set up as herdr-taskboard | `migrateOldName`: renames the layout block, the key and the `workspace.panels` entry to `listo`, drops `taskboard.goto`, removes the old mod/skill links and old `dist/mods/taskboard*`, moves `data/taskboard-install/` to `listo-install/`, and turns our old `~/.local/bin/board` wrapper into a one-line notice ("board was renamed to listo") |
| 6b | Old lock | `data/boards/.lock` | removed if it's a leftover file from the old CLI (the lock is now `.write-lock/`) |
| 7 | Check | `herdr-app check` on both installed mods | fails the install if a mod doesn't load |

Install bookkeeping lives in `~/.config/herdr-app/data/listo-install/`:
`state.json` (what was installed) and `backups/` (`keys.json`, `layouts__main-copy.json`).

`npm run uninstall:local` removes the two mod links, the CLI wrapper (and the old `board` notice), the skill link, the
`listo` block from the recorded layouts, the key (only if it still maps to the toggle), and
`"listo"` from `shared.json`'s `workspace.panels` (restart Herdr if it was running, or it may
save the old value back).
It removes just those entries instead of restoring whole backups, so later edits to your layout
and keys survive. It never touches `data/boards/`. Nothing it doesn't recognize as its own is
replaced or removed.

**Runtime data** (not part of the install; kept across uninstall):

| Path | What |
|---|---|
| `~/.config/herdr-app/data/boards/<id>.json` | a board (~20–40 KB for 25 tasks) |
| `~/.config/herdr-app/data/boards/<id>.json.1` | its previous version (one backup, overwritten each write) |
| `~/.config/herdr-app/data/boards/bindings.json` | tab id → `{board, current_task_id, tab_name, bound_at}` |
| `~/.config/herdr-app/data/boards/bindings.json.1` | its previous version (one backup) |
| `~/.config/herdr-app/data/boards/bindings.json.corrupt` | only after damage: the damaged text, one file, overwritten if it happens again. When the panel's cleanup triggered the repair, this file is the only trace. |
| `~/.config/herdr-app/data/boards/archive/` | archived boards |
| `~/.config/herdr-app/data/boards/.write-lock/` | a folder that exists only while a write runs |
| `~/.config/herdr-app/data/listo/`, `…/listo-toggle/` | Herdr's own per-mod folders (it creates one for every mod) |
| `~/.config/herdr-app/shared.json` → `workspace.panels` | gets `"listo"` added by the panel (see "Remembered per space"); uninstall removes it |

## 6. Testing

Herdr's `readTextFile` reads at most 1 MiB, so the panel may fail to load a board above that
(~25× today's size; boards are ~40 KB). The CLI isn't limited. See the roadmap.

`npm test` runs `node --test test/**/*.test.ts` (30 s per-test timeout):

| File | Covers |
|---|---|
| `operations.test.ts` | every domain operation (the numbered-item ops table-driven: range errors for steps, links, decisions), immutability, validation (duplicate question ids, empty link kinds, the task-id rule's valid/invalid table, bindings), `setTaskId`, the old-id hint, the question-counter repair, migrations (`runMigrations` on a synthetic chain; 3 → 4 renumbering: order, focus, determinism, taken numbers, short boards unchanged; 4 → 5 drops `focusTaskId`), `retargetCurrentTask`, `validateBindings` with/without `current_task_id` |
| `boardSummary.test.ts` | groups, next-action fallback, progress, counts, `suggestedNext`, `currentTaskOf` (dangling = none), `currentTabsByTask`, `linkLabel`, `isClosed`/`STATUS_GLYPH`, `sectionCut` (0, 10, 11, 12, 25) |
| `presenters.test.ts` | the CLI's text helpers: `clip`, `progressBar` |
| `shared.test.ts` | `src/shared/`: `boardSlot`, `fullViewBoard`, `fullViewTab`, panel commands and `herdrCommand`, `plural` |
| `boardFile.test.ts` | `parseBoard` (each refusal and its code), `parseBindings`, `listingOf`, `isPlainObject` |
| `boardRepository.test.ts` | atomic write + one backup, failed ops and no-op changes write nothing, corrupt/new files, the `"no-board"` error code, archive, **20 parallel writer processes → no lost update** |
| `fileLock.test.ts` | crashed holder taken over, live holder *not* taken over (heartbeat), a lock swapped under a holder → its write refused and the other lock survives its exit, a refused guard leaves no temp file, an old `.lock` file doesn't block |
| `bindingRepository.test.ts` | backup, damaged-file recovery from `.1`, one `.corrupt` |
| `herdrCore.test.ts` | `execText`/`execJson` (the one-line failure rule) against `sh`; `parseLs` |
| `boardSelection.test.ts` | `currentTab` against a fake `hc` on PATH; `--board` / `LISTO_BOARD` / binding / errors |
| `ui.test.ts` | `listo panel open/close/focus/list` (bare `panel` = `open`, per-verb `--help`, a bad verb) and `listo expand` against a fake `herdr-app` that logs every `do`, with a fake layout and click state |
| `cli.test.ts` | every command's printed line and exit code, in-process via `run()`, plus the real executable; grouped boards · tasks · inside a task · reads · selection and tabs · usage. Boards include the `board` group (Q23: create / list / archive / rename, the board's summary, description and links in `view` and `view --all`, the old top-level names refused). Tab names via a fake `herdr-app`, the list of boards only for a missing board, help rules, every route's usage appears in `listo guide`, `listo view`'s cut and `--all` (DONE/DROPPED in full; refused with a task id; `--all` before the command; `context` keeps the cut), `--board` scope, the current task per tab (set/clear for this tab and `--tab` by id or name, unbound / outside Herdr / unknown task errors, `set-status doing` leaves it alone, set-id / remove follow it in the bindings, dangling reads as none, old bindings without it, `tab list`, `listo view` card + `◆` tags + outside a tab) and the done hint, control characters, `task set-id`, the task-id rule in errors and `--help`, the old-id hint, and a format-3 file read (renumbered, not rewritten) then saved by the next write (as format 5) |
| `panelLogic.test.ts` | the mods' pure logic: rows, keys, `isRelevant`, `idColumnPx`, every `argvFor` action through the real router, the `ForgetQueue` with a fake clock (grace period, flicker, pokes while busy, failures don't spin, untrusted rechecks), `unbindSucceeded` against the real `listo tab unbind` on an unbound tab, `clampMarkdown`/`descriptionView`, `panelState` (fold defaults, every transition), `questions` (split, fold choice, placement, `?N`), `parseProps`/`parseGoto`, `currentView` / `tabTags` (the per-tab current task, dangling, tags) |
| `build.test.ts` | import rewriting, domain and shared vendoring (and the domain files shared imports), in-place updates |
| `install.test.ts` | install/uninstall against a fake home: links, wrapper (runs with a bare PATH), layout block, key, idempotence, taken key, foreign files left alone, upgrading the older symlink install, `workspace.panels`, state saved when a step fails, a broken `keys.json`, the old `.lock` file |

Tests use `LISTO_DIR`, `LISTO_TODAY`, `HERDR_APP_HOME` and a fake home, so they never
touch the real data. Fixtures (`test/fixtures/`): `fake-hc.ts` and `fake-herdr-app.ts` (executables
put first on PATH), `writer.ts` and `lockHolder.ts` (child processes for the lock tests). The mods are checked with `herdr-app check` (first render only) and by hand
in Herdr (see `AGENTS.md`).
