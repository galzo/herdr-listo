# herdr-listo — native task board for the Herdr desktop app

## Context

We moved from the herdr terminal app to the **Herdr desktop app**. An earlier
markdown board (a `board.md` + `focus.md` pair, rendered by glow in a pane) worked, but every update
printed the whole file into the conversation (Edit/sed), which cluttered it. None of the ~40 herdr
plugins found fits: most are terminal UIs, and the native ones are GitHub-only or agent-status
kanbans.

Goal: a **general, tracker-agnostic working board**: an ordered view of what we're actually doing
(now / up next / blocked / done) plus each task's details (goal, steps, decisions, open questions,
notes, links). A **compact summary** sits in Herdr's right panel and a **full view** opens as its
own tab. Agents update it through a one-line CLI, so the chat only ever shows one short line per
update. Shortcut/Jira/etc. stay the tracker; the board only links to tickets.

All decisions below were settled in the grilling session (Q1–Q18) and the first plan review; later ones are added after them (Q19–Q21).

## Decisions (summary)

| # | Question | Decision |
|---|---|---|
| Q1 | Only for one project, or a general tool? | General: any repo or epic can have a board. |
| Q2 | Where do board files live, and who writes them? | `~/.config/herdr-app/data/boards/<board-id>.json`. **Only the `listo` CLI writes**, always the same way: take the write lock (`proper-lockfile`, a `.write-lock` folder; see Q12), write a temp file, rename it over the real one, keep the previous version as `<board-id>.json.1`. The file carries a `format_version`. The panel never writes; its clicks run the CLI. (Pattern from smarzban/tsk `src/store.rs`.) How we stay small: see "Footprint". |
| Q3 | Which statuses can a task have? | `todo · doing · blocked · done · dropped`. Order = position in the list. `blocked` and `dropped` require a **reason**: a short sentence saying why (e.g. "waiting for Slack webhook", "accepted risk, won't do"), shown under the task. |
| Q4 | Can several tasks be in progress at once? | Yes, several `doing`. Each bound tab also has one **current task** pointer: the task that tab is on right now (per tab since Q21; it was one board-level `focusTaskId` before). |
| Q5 | What does a task hold? | The fields in "Task fields". No assignee, dates or priority (the tracker has those). |
| Q6 | How do the panel and CLI know **which board** to use? | **v1: two rules only.** (1) `--board <board-id>` / env `LISTO_BOARD`; (2) the tab's binding. Neither → the panel shows a board picker (picking binds the tab) and the CLI exits with "this tab has no board: run `listo tab bind <board-id>`" plus the list of boards. Branch/repo auto-matching moves to Later. |
| Q7 | How is a Herdr tab tied to a board? | With a **tab binding**: a saved "tab X works on board Y" record (explained below). |
| Q8 | Which commands does the `listo` CLI have? | Grouped by **what they act on** (board, task, step, decision, question, note, tab), with an explicit verb in each command. Reads (`view`, `list`, `guide`) never change anything; every other command writes. Each prints **one short line**. Full list in "CLI". |
| Q9 | Where in the Herdr window does the panel live? | The **right panel**, next to Files and Changes. It belongs to the active tab, so it changes when you switch tabs. |
| Q10 | How do you see the data without clutter? | **Two levels.** **Compact** (right panel): a summary list plus a short task summary. **Full view** (its own Herdr tab): everything. Details in "Views". |
| Q11 | What can you change by clicking? | Check or uncheck a step (only a click on its box; a click elsewhere on the row selects it, Enter / space toggles; decided 2026-11-22), mark an open question **answered** (click selects it, Enter / space answers it, so a stray click never does; decided 2026-11-18), set the tab's current task (Q21), change status from a right-click menu (Blocked…/Drop… ask for the reason), open links. No typing in v1. |
| Q12 | What language? | **TypeScript**, one runtime dependency: `proper-lockfile` for the write lock (decided after the code review, 2026-11-16: a well-tested lock beats "no dependencies"; see `docs/code-review.md` F2). Node 24 runs `.ts` directly for the CLI (checked: `process.features.typescript = "strip"`). A small build script turns the mod's `.ts` into the `.js` Herdr needs, using Node's built-in `module.stripTypeScriptTypes()`. `tsc --noEmit` checks types against Herdr's `herdr.d.ts` / `gpui-kit.d.ts`. `erasableSyntaxOnly` is on, so stripping is always safe. |
| Q13 | Repo name and place? | Started as `~/personalDev/herdr-taskboard` (local git); public at https://github.com/galzo/herdr-listo since Q22's rename. |
| Q14 | How does the board talk to Shortcut/Jira? | It doesn't. It only stores links. A link has a `--key` (e.g. `ABC-123`, `PROJ-123`) and/or a `--url`, both optional but at least one. No URL guessing, no tracker API, no network. |
| Q15 | How do agents learn to use it? | `listo guide` prints the commands plus when to update (works for any agent). A tiny Claude Code skill `listo` just says "run `listo guide` and follow it". Added later: a user-typed `/listo` skill that loads `listo context` (the tab's board + the guide) into the conversation on demand. |
| Q16 | How does an existing project get onto it? | Seed its board with CLI commands built from whatever plan or task list it already has, then slim that doc down to pointers. |
| Q17 | What's in v1? | The v1 list below; everything in "Later" waits. |
| Q18 | How do you open the panel, given Herdr's top bar only has Files/Changes built in? | **Keyboard only**: `cmd-shift-b`. Herdr's top bar stays untouched; it hard-codes its two buttons in `mods/tabs/main.js:109-110` and resets any edit. The key opens a tiny helper mod `listo-toggle` that shows the Listo panel (or hides it if it's already showing), the same way gitview's `cmd-shift-g` works (`mods/gitview-sidebar/main.js:35-36`). Herdr's `tabs` mod restores each space's panel only for ids in shared `workspace.panels`, so the panel adds `"listo"` there: the Board is remembered per space (still no button). |
| Q19 | What may a task-id look like? | **Short, so it fits one narrow column** (decided 2026-11-22): an optional capital letter, then up to 3 digits, then an optional suffix that is one lowercase letter or `.` and one digit; 1–4 characters. A suffix needs at least one digit before it (`3a`, `18.1`, `C3a`; not `Ba`, `B.1`), and a capital may stand alone (`B`). Regex `^(?=.{1,4}$)(?:[A-Z]\|[A-Z]?[0-9]{1,3}(?:[a-z]\|\.[0-9])?)$` (`TASK_ID` in `model.ts`); `checkTaskId` enforces it in `task add`, `task set-id` and validation, and its error states the rule with examples. Auto-numbering is unchanged. **Format 3 → 4** renumbers every id that breaks the rule to the next free number above the board's highest number, in board order (highest 24 → `pentest` 25, `analytics` 26); the (then board-level) focus follows its task; nothing else changes (no notes, titles untouched). Like every migration it runs in memory on each read (CLI and panel, through `parseBoard`), is deterministic, and is saved by the next write. **`listo task set-id <task-id> <new-task-id>`** renumbers by hand (refused if the new id is taken, the same, or breaks the rule). No old → new mapping is kept: a command given an id that breaks the rule, with no such task, answers with a one-line hint that ids are short now and long ones were renumbered (see `listo view`). The panel and full view size their id column to the widest 4-character id (`idColumnPx` in `logic/sizes.ts`). |
| Q20 | How much of a long section do the compact views show? | **At most 10 tasks per section** (decided 2026-11-22), replacing UP NEXT's "fit the panel's height, at least 3" (and `listo view`'s 3). One pure rule, `sectionCut(n)` in `domain/boardSummary.ts` (`SECTION_LIMIT` = 10), used by the panel and `listo view` for DOING, BLOCKED and UP NEXT: n ≤ 11 shows all with no button (a "1 more" row would only replace the task it hides); n ≥ 12 shows 10 plus `X more (show all)` (X = n − 10), which spreads the section out with `show fewer ▴` as its last row. The spread-out state is a per-tab panel fold (`doingAll`, `blockedAll`, `upNextAll`, all closed by default; in memory like the other folds, kept across board switches). The section header still folds the whole section; DONE still shows all when opened; the full view is unchanged (all). **`listo view`** cuts the same way, the last shown line ending in `+X more (listo view --all)`; **`listo view --all`** cuts nothing and lists DONE and DROPPED as full lines (id, title, a dropped task's reason) instead of their ids. `--all` with a task id is a usage error; `listo context` keeps the cut view. |
| Q21 | Whose is the current task? | **Each tab's own** (decided 2026-11-22). Before, the "current task" was one board-level field `focusTaskId`, so every tab bound to the same board fought over it. Now it lives in the tab's binding: `bindings.json` entries are `{ board, current_task_id, tab_name, bound_at }` (`current_task_id`: a task-id or null; absent in older files = null). **Format 4 → 5** simply deletes the board's `focusTaskId` (no seeding into bindings: tabs start with no current task). **CLI:** `listo tab set-current-task <task-id> [--tab <tab-id-or-name>]` and `listo tab clear-current-task [--tab …]`, default this tab (via `HC_TERMINAL_ID`, like `tab bind`); outside Herdr without `--tab` it's a usage error. The tab must be bound, and the task must exist on its board, checked under the lock. Lines: `▶ task 3 is now this tab's current task` / `… the current task of "auth work"`, `▶ this tab has no current task`. `listo tab list` shows each tab's (`auth work → my-app · ▶ B2`). (The old `board focus` alias was removed in the Q22 rename.) `set-status doing` does **not** set the current task. **Consistency:** `task set-id` rewrites `current_task_id` in every binding of that board that pointed at the old id, and `task remove` clears those, in the same lock as the board write (bindings + board file). Anything still dangling (hand edits) reads as no current task everywhere (CLI and mod). **Views:** `summarizeBoard(board, currentTaskId)` takes the tab's current task from the caller; `currentTabsByTask` maps task-id → the tabs it is current in. The panel's CURRENT TASK card is its tab's; tasks current in *other* tabs on the same board carry a dim `◆ <tab name>` tag (long names cut). `f` and the menu's "Set as current task" run `listo tab set-current-task <id> --tab <this panel's tab>`; a panel with no binding (mirroring a full view) has no card, no `f`, no such item. The full view (whose tab has no binding) marks each task with `▶ <tab name>` per tab whose current task it is, and has no "Set as current task" or `f`. `listo view` / `listo context`: CURRENT TASK for the tab the command runs in (when bound to that board), other tabs' tagged `◆ <tab name>`; outside a tab (or `--board` for a board the tab isn't bound to) no card, just the tags. Starting work on a task is always two commands, `tab set-current-task` and `task set-status doing` (2026-11-22: an agent set a task current and left it todo); the skills and the guide say so whatever the user calls it ("focus on", "work on", "start"), and `set-current-task` on a todo or blocked task ends its line with a reminder. |
| Q22 | What is it called? | **Listo** (decided 2026-11-29). "Taskboard" was lost among about ten similar Herdr boards (task boards, kanbans, agent plans). *¡Listo!* is Spanish for "done / ready", *listo* also means "clever", and "list" is inside it. Everything users see is renamed: repo `herdr-listo`, command `listo` (`board list` became `listo boards`), mods `listo` and `listo-toggle`, one Claude Code skill `listo` (auto-loaded, and typed as `/listo`), env `LISTO_DIR` / `LISTO_BOARD`. "Board" stays as the noun (board-id, `--board`), and data stays in `data/boards/`. Install moves a machine set up under the old names, and leaves `~/.local/bin/board` as a one-line notice ("board was renamed to listo"), not an alias. |
| Q23 | How are boards described, and where do board commands live? | **Like a task, under `listo board …`** (decided 2026-12-01). A board gets a `summary` (≤ 400 chars, what it's for), a long markdown `description` and `links` (same rules as a task's: any label, key and/or url, e.g. `epic ENG-400`), format 6. Board commands are a group, like `task`: `listo board create / list / archive / rename / set-summary / set-description / add-link / remove-link`, so the noun says what changes (no aliases for the old top-level `create`, `archive`, `rename`, `boards`; the old `board` stub points at the new names). Reads and the app stay top level (`view`, `context`, `guide`, `panel`, `expand`). Shown on top of the board: the panel has link chips, the summary cut to about two lines and "full ▾" for the description (fold `boardDescription`, hidden when empty); the full view shows the whole summary with the description opening under it; `listo view` (so `context`) prints the summary and numbered links, `view --all` the description too. `board create` takes no new flags (like `task add`). CLI only: no editing in the UI, chips only open. `board list` and the picker stay title-only. |

### Task fields (Q5)

| Field | Type | What it is | Example |
|---|---|---|---|
| task-id | `string` | Short key used in every command (auto-numbered if you skip it). At most 4 characters: an optional capital letter, up to 3 digits, an optional suffix (one lowercase letter, or `.` and one digit); a suffix needs a digit before it (Q19) | valid `7`, `123`, `3a`, `18.1`, `B`, `B12`, `C3a`; invalid `pentest`, `ab`, `b2`, `3-1`, `1234`, `B.1` |
| title | `string` | One-line name | "Prod advisories + blocking audit" |
| status | `"todo" \| "doing" \| "blocked" \| "done" \| "dropped"` | Where it stands (Q3) | `blocked` |
| reason | `string \| null` | Why it's blocked/dropped; required for those two, empty otherwise | "waiting for webhook" |
| links | `Link[]` | Clickable references: `ticket`, `pr`, `branch`, or any label, each with a key and/or url | `ticket ABC-123`, `pr #290` |
| summary | `string` (markdown, ≤ 400 chars) | The short description: 1–3 lines saying what the task is. Shown by default in the panel and the full view. `task set-summary` (replaces; `""` clears). Added in format 3. | "Move every cart total to the pricing API…" |
| description | `string` (markdown) | The long description: context, scope, approach, risks. Shown when you click "full ▾" (in place of the summary). `task set-description` (replaces; `""` clears). Added in format 2. | "Today the cart computes totals locally…" |
| goal | `string \| null` | One line: what "done" means for this task | "`npm audit --omit=dev --audit-level=critical` passes" |
| next | `string \| null` | One line: the very next action. **Optional override:** when empty, the views show the **first unchecked step** as the next action. Set it only when the next action isn't a step (e.g. "wait for review"). | "grill-me, then cut branch" |
| steps | `Step[]` | Ordered checklist of the things to do inside this task. A step is not a task: it has no status, links or fields of its own, just text and checked/unchecked. | ☑ triage alerts · ☐ fix criticals |
| questions | `Question[]` | Open questions still undecided. Each has a stable **question-id** (`q1`, `q2`… per task; never reused, so it doesn't shift when others change). **Answering** one sets `answered: true`: it's crossed out but stays visible. | `q1` "Where do CSP reports go?" |
| decisions | `Decision[]` | Things already decided, one line each, dated automatically. **Optionally** points at the question it answers (`questionId`); recording a decision with `--answers q1` also marks `q1` answered. | "2026-11-15 · reports go to Sentry" (answers `q1`) |
| notes | `string` (markdown) | Free text for anything else: lessons, traps, context | "start:mock hides Rollup CJS bugs" |

### Tab bindings (Q7)

- **What:** a record saying "this Herdr tab works on this board". It lets two agents in the same
  repo, in two tabs, work on two different boards without clashing.
- **Where:** one file, `~/.config/herdr-app/data/boards/bindings.json`:
  `{ "<tab-id>": { "board": "my-app", "current_task_id": "7", "tab_name": "api work", "bound_at": "…" } }`.
  The tab ID is Herdr's own (long and random, e.g. `tbc2f53f…`) and survives app restarts;
  `tab_name` is only for display. Board files don't list their tabs. When a view shows a board's
  tabs, it gets them by searching `bindings.json`. `current_task_id` is the tab's current task
  (Q21; null = none; absent in older files = null).
- **How the CLI knows its tab:** Herdr puts `HC_TERMINAL_ID` (e.g. `t4`) in every terminal's
  environment. The CLI runs `hc get t4`, whose output includes `labels["herdr.tab"]`, the tab ID.
  (Checked on this machine.) Outside Herdr there's no such variable, so only `--board`/`LISTO_BOARD`
  work there.
- **How the panel knows its tab:** `focused().tab` from Herdr's mod API, updated live.
- **Creating and removing:** `listo tab bind <board-id>` in a tab, or picking a board in the
  panel's picker/dropdown → bind. `listo tab unbind`, or × next to a tab in the full view →
  remove. Archiving a board removes all its bindings. Bindings of closed tabs are removed
  automatically when the panel notices the tab is gone.

## Views (Q9–Q11)

The right panel is narrow (~368px), so it only ever shows a **summary**. Everything else is in
the **full view**.

**Compact: right panel (`cmd-shift-b`)**

```
My App ▾                  7/21  ⤢        ← board picker · progress · open full view
ENG-400 ↗                                ← the board's links (Q23; only if any)
Hardening before the launch: deps,       ← its summary, cut to ~2 lines
alerts and the audit gate.   full ▾      ← "full ▾" swaps in its long description
CURRENT TASK
▶ 7 Dependency baseline   ▰▰▰▰▱▱ 4/6     ← this tab's current task (Q21)
  next: Smoke on dev                     ← `next` or first unchecked step
  ⚠ 1 open question                      ← only if any
DOING
  4a Validate headers                    ← other doing tasks, one line each
BLOCKED
  9 Alerts → Slack · needs webhook       ← reason inline
UP NEXT
  8 Prod advisories
  10 Auth cleanup                        ← at most 10 per section (Q20)
DONE (8) ▸                               ← collapsed
```

What each part of the compact list is:

| Part | What it shows | Where it comes from |
|---|---|---|
| **Header** `My App ▾ 7/21 ⤢` | Board title (▾ opens the picker to switch/bind a board), done count / total tasks, ⤢ opens the full view | board title, task statuses |
| **CURRENT TASK** `▶ 7 …` | The one task you're on now, bigger than the rest, with a step progress bar (checked / total steps). Tasks current in other tabs on the board carry a dim `◆ <tab name>` (Q21). | the tab's binding: `current_task_id` |
| ↳ `next:` | The very next action for the current task | task `next`, else its first unchecked step |
| ↳ `⚠ 1 open question` | Only shown when the current task has unanswered questions, so they don't get forgotten | task `questions` |
| **DOING** | Other tasks that are also in progress (Q4 allows several), one line each. The current task isn't repeated here. DOING, BLOCKED and UP NEXT rows end in a small `?N` (warning colour) while the task has N open questions. | `status: doing` |
| **BLOCKED** | Stuck tasks, with their reason on the same line | `status: blocked` + `reason` |
| **UP NEXT** | What's coming, in execution order. DOING, BLOCKED and UP NEXT each show at most 10, then `N more (show all)` (12 or more; 11 show all), which spreads the section out until `show fewer ▴` (Q20) | `status: todo`, list order |
| **DONE (8) ▸** | Folded by default, click to unfold. Dropped tasks are hidden here (visible in the full view) | `status: done` |

**Compact task summary.** Clicking a task in the list **replaces the list, inside the same
panel**, with a short summary of that one task. It's a "zoomed in on one task" page, still compact.
`← My App` at the top goes back to the list.

```
┌───────────────────────────────────────┐
│ ← My App                         ⤢    │  back to the list · open full view on this task
├───────────────────────────────────────┤
│ 7 · Dependency baseline     [doing]   │  task-id · title · status pill
│ ABC-123 ↗   #284 ↗                    │  links (click opens them)
│ Goal: deps current, prod bundle OK    │  goal
├───────────────────────────────────────┤
│ STEPS                     ▰▰▰▰▱▱ 4/6  │  progress over all steps
│  ✓ 4 done ▸                           │  checked steps folded into one line (click to unfold)
│  ☐ Smoke on dev            ◀ next     │  first unchecked = the next action
│  ☐ Plan: mark Done                    │  other unchecked steps
├───────────────────────────────────────┤
│ ? 1 open question                     │  counts only; click any of these three
│ ✔ 3 decisions                         │  → the full view opens on that part
│ ✎ notes                               │
└───────────────────────────────────────┘
```

- Steps are numbered (the number `listo step check` takes), in the panel and the full view.
  Clicking a step's box checks or unchecks it (runs the CLI); a click on the rest of the row only
  selects it.
- **Open questions stand out** (decided 2026-11-18): while the task has any, QUESTIONS moves up to
  just before the steps (after the description, goal and next), open, its header `⚠ OPEN QUESTIONS (N)` in the warning colour; open ones one
  per line, answered ones folded into `✓ N answered ▸`. The header folds to one line and stays in
  place. With none open, QUESTIONS sits at the bottom, folded, as drawn below. Clicking a question
  selects it; Enter / space marks it answered.
- Decisions, questions and notes are **counts only** here, because they're too long for the panel.
  The full view shows them in full.
- Keys: `j/k` move, `Enter` open, `Esc`/`h` back, `J/K` previous/next task, `f` set as this tab's current task,
  `space` check the selected step, `o` open the full view.

**Full view: its own Herdr tab**

Opened by ⤢ / `o`. Runs `tab.new {name: "Listo · My App", mod: "listo", props:
{board, mode: "full", task}}`, so the tab's only pane is the board (Herdr supports mod-only tabs).

```
┌ Listo · My App ───────────────────────────────────────────────────────────┐
│ TASKS (ordered)            │ 7 · Dependency baseline · doing               │
│ ▶ 7 Dep baseline     4/6   │ ABC-123 ↗  #280 ↗ #284 ↗                      │
│   4a Headers               │ Goal: …            Next: Smoke on dev          │
│ ⛔ 9 Alerts → Slack         │ STEPS  ☑ … ☐ …                                │
│   8 Prod advisories        │ DECISIONS  2026-11-15 · pin axios-cc 1.1.1    │
│   …                        │ OPEN QUESTIONS  ☐ … / ~~answered~~             │
│ DONE ▸ (8)                 │ NOTES  (rendered markdown)                    │
│ Tabs: api work ×  docs ×   │                                               │
└───────────────────────────────────────────────────────────────────────────┘
```

- Left: the whole ordered list. Right: every field of the selected task, with notes rendered
  as markdown. Bound tabs at the bottom, each with ×.
- Same clicks and keys as the compact view. Open questions get the same treatment as on the panel's
  task page: `⚠ OPEN QUESTIONS (N)` first in the detail column (under reason and links), answered
  ones folded.
- Several bound tabs and the full view all stay live: they re-read the file when it changes.
- While the full-view tab is the active tab, the right panel (if open) shows that same board: the
  panel always shows the board of the tab you're on, and a full-view tab is about its board.

## CLI (`listo`)

Shape: `listo <thing> <verb> [arguments]`. Params: **board-id** (e.g. `my-app`),
**task-id** (e.g. `8`, `4a`, `18.1`, `B2`; at most 4 characters, see Q19), **step-number** (1-based position inside a task),
**question-id** (e.g. `q1`, stable per task), **tab-id** (Herdr tab name or ID).

**Which board every command acts on:** `--board <board-id>` if given, else env `LISTO_BOARD`, else
**the board bound to the tab the command runs in**. None of those → one-line error + the board
list. (`board list`, `board create`, `board archive`, `tab list` and `guide` need no board.)

```
# ── READ (never change anything) ─────────────────────────────────────────────
listo view                                   # print the current board's summary (like the compact panel)
listo view <task-id>                         # print one task of the current board, every field
listo view --all                             # the summary with every task in every section (Q20)
listo board list                             # list all boards
listo tab list                               # list tab bindings: tab name → board · ▶ its current task
listo guide                                  # commands + when-to-update rules, for agents
listo context [<task-id>]                    # view + task + guide in one read, never fails (for /listo)

# ── BOARDS ────────────────────────────────────────────────────────────────────
listo board create  <board-id> "title"       # make a new empty board
listo board archive <board-id>               # hide it; also removes all its tab bindings
listo board rename  "title"                  # rename the current board (its id stays)
listo board set-summary     "text"           # what the board is for, ≤ 400 chars, shown on top (Q23)
listo board set-description "markdown"       # its long description (view --all; "full ▾" in the views)
listo board add-link   ticket|pr|branch|epic|<label> [--key <key>] [--url <url>]   # e.g. the epic
listo board remove-link <link-number>        # 1-based, as listo view lists them

# ── IN THE HERDR APP (the screen, not the board) ───────────────────────────
listo panel   [open|close|focus]             # Board in the right panel; focus = keyboard on it
listo expand  [<task-id>]                    # the full view in its own tab (reused if open)

# ── TASKS (the ordered list) ─────────────────────────────────────────────────
listo task add        [<task-id>] "title" [--after <task-id>] # new task (end of list, or after one); auto-numbered without an id
listo task move       <task-id> --before|--after <task-id>    # change its place in the order
listo task rename     <task-id> "title"
listo task set-id     <task-id> <new-task-id>   # renumber it (e.g. 19 → 3b); tabs whose current task it was follow it
listo task set-status <task-id> todo|doing|blocked|done|dropped [--reason "why"]
listo task set-goal   <task-id> "text"       # what "done" means
listo task set-next   <task-id> "text"       # override the next action ("" clears it)
listo task add-link   <task-id> ticket|pr|branch|<label> [--key <key>] [--url <url>]
listo task remove-link <task-id> <link-number>   # numbered in view <task>
listo task remove     <task-id>

# ── INSIDE A TASK ────────────────────────────────────────────────────────────
listo step add        <task-id> "text"
listo step check      <task-id> <step-number>
listo step uncheck    <task-id> <step-number>
listo step rename     <task-id> <step-number> "text"
listo step remove     <task-id> <step-number>
listo decision add    <task-id> "text" [--answers <question-id>]   # dated; --answers also marks that question answered
listo decision rename <task-id> <decision-number> "text"   # numbered in view <task>
listo decision remove <task-id> <decision-number>
listo question add    <task-id> "text"       # prints the new question-id, e.g. "? 19 · q1 added"
listo question answer <task-id> <question-id>
listo question rename <task-id> <question-id> "text"
listo question remove <task-id> <question-id>   # its id is never reused
listo note add        <task-id> "markdown"   # appends to the task's notes

# ── TAB BINDINGS ─────────────────────────────────────────────────────────────
listo tab bind   <board-id> [--tab <tab-id-or-name> --tab-name <name>]   # bind THIS tab (the panel passes --tab)
listo tab unbind [--tab <tab-id-or-name> | --all <board-id>]   # no flag = this tab
listo tab set-current-task <task-id> [--tab <tab-id-or-name>]  # the task this tab is on now (Q21)
listo tab clear-current-task [--tab <tab-id-or-name>]          # none

# ── DEPRECATED ───────────────────────────────────────────────────────────────

# Commands that act on a board: --board <board-id>  (else env LISTO_BOARD, else this tab's binding)
```

Output: one line, e.g. `✓ 7 · step 5 checked (5/6)`. Errors: one line + non-zero exit (1 failed, 2 bad usage).

## Data shapes (`src/domain/model.ts`)

```ts
type Status = "todo" | "doing" | "blocked" | "done" | "dropped";

interface Board {
  format_version: number;
  id: string;                 // board-id, e.g. "my-app"
  title: string;              // "My App"
  summary: string;            // short description, ≤ 400 chars; "" when empty (format 6, Q23)
  description: string;        // long description, markdown; "" when empty (format 6)
  links: Link[];              // e.g. the epic (format 6)
  archived: boolean;
  tasks: Task[];              // array order = execution order
}

interface Task {
  id: string;                 // task-id, e.g. "8", "3a", "18.1", "B2": ≤ 4 chars (Q19; format 4)
  title: string;
  status: Status;
  reason: string | null;      // required when blocked/dropped
  summary: string;            // short description, ≤ 400 chars, shown by default; "" when empty (format 3)
  description: string;        // long description, markdown, any length; "" when empty (format 2)
  goal: string | null;        // one line
  next: string | null;        // one line; null → views show the first unchecked step
  links: Link[];
  steps: Step[];
  questions: Question[];
  decisions: Decision[];
  notes: string;              // markdown, "" when empty
  nextQuestionNumber: number; // counter for question ids, so ids are never reused
}

interface Link     { kind: string; key?: string; url?: string }  // at least one of key / url
interface Step     { text: string; done: boolean }
interface Question { id: string; text: string; answered: boolean } // id "q1", "q2"…; answered = crossed out, kept
interface Decision { text: string; date: string; questionId?: string } // date YYYY-MM-DD; optional link to the question it answers

// current_task_id: the tab's current task (the ▶ one, Q21); null = none; dangling reads as null
type Bindings = Record<string, { board: string; current_task_id: string | null; tab_name: string; bound_at: string }>;
```

## Footprint (how we keep it small)

- **Data:** one JSON file per board (~20–40 KB for 25 tasks) + exactly **one** backup copy
  (`.json.1`, overwritten on every real change, so it never piles up) + `bindings.json` (+ its own
  `.1` backup, and `bindings.json.corrupt` only after damage, one file) + a `.write-lock` folder that
  exists only while a write runs. No logs, no history, no trace files, no database.
- **Archive:** `listo board archive` moves the file to `boards/archive/`, out of every list.
- **Process:** no daemon, no background service. The CLI runs and exits (~50 ms).
- **Mod:** no polling timers. It waits on `watchFolder(boardsDir)` (one folder, tiny), and Herdr
  re-renders it on focus changes by itself. Bindings for closed tabs are cleaned up (after a 10 s
  grace period, one short timer per closed tab, not polling).
- **Install:** symlinks (2 mods, 2 skills) + a 5-line CLI wrapper + one block in the layout + one key.
  One runtime dependency, `proper-lockfile` (pinned, with its 3 small dependencies), installed once
  with `npm ci`; `typescript` and the type packages are dev-only.
- **Shared state:** the panel adds `"listo"` to Herdr's shared `workspace.panels`, so Herdr's tab
  bar remembers the Board per space like Files and Changes (no button appears). Uninstall removes it.

## Repo layout

> This is the layout as planned. The as-built file-by-file map, the runtime flows and the exact
> install footprint are in [`architecture.md`](architecture.md), which is kept in sync with the code.

**What Herdr standardizes:** only the *installed* shape. Every mod is one folder in
`~/.config/herdr-app/mods/<name>/` with `main.js` + `mod.json` (+ its own modules/icons).
Herdr has no rule for source repos. Community repos mirror the installed shape: gitview keeps
`herdr-app/mods/<name>/`, and herdr-issues / herdr-github keep `mods/<name>/`. A helper like our
toggle is **a separate, sibling mod**: gitview ships its `cmd-shift-g` helper as its own mod,
`gitview-sidebar`, next to `gitview`. So we keep `src/mods/listo/` and
`src/mods/listo-toggle/` side by side, built to `dist/mods/` and linked one-to-one.

```
~/personalDev/herdr-listo/
│
├── package.json            # scripts: test, typecheck, build, install:local, uninstall:local
├── tsconfig.json           # strict, noEmit, erasableSyntaxOnly; types from Herdr's .d.ts files
├── README.md               # what it is, install, usage
├── AGENTS.md               # how to work on this repo (for agents developing it)
│
├── docs/
│   ├── design.md           # this plan: decisions Q1–Q23, views, CLI, data shapes
│   └── roadmap.md          # everything deferred from v1 (see "Later")
│
├── src/
│   │
│   │   ── LAYERS, top to bottom: cli/ (API: router → controllers → presenters)
│   │      → domain/ (rules) → storage/ + herdr-core/ (files, Herdr). Lower layers never import upper ones.
│   │      mods/ (the Herdr app UI) uses domain/ only.
│   │
│   ├── domain/                     # pure business rules — no fs, no Node, no Herdr. Shared by CLI and mod.
│   │   ├── model.ts                #   types: Board, Task, Step, Question, Decision, Link + validation
│   │   ├── operations.ts           #   one pure function per change: (board, args) → new board or error
│   │   │                           #     e.g. addTask, moveTask, setStatus, checkStep, answerQuestion, addDecision
│   │   ├── boardSummary.ts         #   what the views show, computed from a board: the current task, the
│   │   │                           #     DOING / BLOCKED / UP NEXT / DONE groups, each task's next action
│   │   │                           #     (`next` or first unchecked step), step progress, open-question counts.
│   │   │                           #     Used by the panel, the full view and `listo view`, so all three agree.
│   │   └── migrations.ts           #   upgrade older board files (format_version N → N+1)
│   │
│   ├── storage/                    # reading and writing files (Node only)
│   │   ├── boardRepository.ts      #   board files: load, save (lock → temp → fsync → rename, keep .json.1),
│   │   │                           #     list, archive. The only code that writes a board file.
│   │   ├── bindingRepository.ts    #   bindings.json: get / set / remove / list, under the same lock
│   │   └── fileLock.ts             #   the lock file: create-if-absent, wait, stale timeout
│   │
│   ├── herdr-core/                 # talking to herdr-core (the `hc` tool) from the CLI
│   │   └── currentTab.ts           #   finds the Herdr tab the command runs in:
│   │                               #     HC_TERMINAL_ID → `hc get` → labels["herdr.tab"] (+ tab name)
│   │
│   ├── cli/                        # the `listo` command, built like an API
│   │   ├── main.ts                 #   entry (#!/usr/bin/env node): read argv → router → print → exit code
│   │   ├── router.ts               #   maps "<thing> <verb>" (e.g. "task add") to a controller action,
│   │   │                           #     parses and validates the params (task-id, --after, --reason…)
│   │   ├── boardSelection.ts       #   picks the board a command acts on: --board → LISTO_BOARD → this tab's
│   │   │                           #     binding → error listing boards
│   │   ├── controllers/            #   one file per thing; each action = select board → load (repository)
│   │   │   │                       #     → apply domain operation → save → hand result to a presenter
│   │   │   ├── boardController.ts  #     create, archive, view, list, focus (deprecated)
│   │   │   ├── taskController.ts   #     task add/move/rename/set-status/set-goal/set-next/add-link/remove
│   │   │   ├── stepController.ts   #     step add/check/uncheck
│   │   │   ├── questionController.ts  #  question add/answer
│   │   │   ├── decisionController.ts  #  decision add (--answers)
│   │   │   ├── noteController.ts   #     note add
│   │   │   └── tabController.ts    #     tab bind/unbind/list
│   │   └── presenters/             #   text formatters: turn results into what the terminal prints
│   │       ├── resultLine.ts       #     the confirmation printed after every WRITE command. It is the only
│   │       │                       #     thing an update shows in the chat, so it's one short line that says
│   │       │                       #     what changed and where things stand now. Examples:
│   │       │                       #       listo step check 7 5     → "✓ 7 · step 5 checked (5/6)"
│   │       │                       #       listo task set-status 9 blocked --reason "webhook"
│   │       │                       #                                → "⛔ 9 · blocked: webhook"
│   │       │                       #       listo question add 19 "…" → "? 19 · q1 added"
│   │       ├── boardText.ts        #     text for `listo view` / `listo view <task-id>` (uses boardSummary)
│   │       ├── errorLine.ts        #     one-line errors (+ listo boards when no board is selected)
│   │       └── guideText.ts        #     the text printed by `listo guide`
│   │
│   └── mods/                       # Herdr app mods, one folder per mod (mirrors ~/.config/herdr-app/mods/)
│       │
│       ├── listo/              #   the panel + full view. Reads files itself, never writes:
│       │   │                       #     every click runs the CLI.
│       │   ├── mod.json            #     {"place":"none","focusable":true}
│       │   ├── main.ts             #     View class: compact (panel) or full (tab) by props; per-tab view state
│       │   ├── boardFiles.ts       #     reads board + bindings JSON (Herdr's fs/promises), watchFolder loop
│       │   ├── compactList.ts      #     right panel: the summary list
│       │   ├── compactTask.ts      #     right panel: one task's compact summary
│       │   ├── fullView.ts         #     full-view tab: list column + every field of the selected task
│       │   ├── boardPicker.ts      #     the ▾ picker (runs `listo tab bind`)
│       │   ├── statusMenu.ts       #     right-click status menu + reason prompt
│       │   ├── cliActions.ts       #     every click → exec("board", [...])
│       │   ├── keyboard.ts         #     j/k/Enter/Esc/J/K/f/space/o
│       │   ├── widgets.ts          #     shared UI pieces: pills, progress bar, theme() colors
│       │   └── (no icons/: status glyphs are text characters)
│       │
│       └── listo-toggle/       #   tiny helper mod for cmd-shift-b: show Board in the right panel / hide it
│           ├── mod.json
│           └── main.ts
│
├── dist/mods/              # BUILD OUTPUT (gitignored), each folder symlinked into ~/.config/herdr-app/mods/
│   ├── listo/          #   main.js + modules + domain/*.js + mod.json + icons
│   └── listo-toggle/   #   main.js + mod.json
│
├── scripts/
│   ├── build.ts            # src/mods/* (+ src/domain copied into each mod that uses it) → dist/mods/
│   │                       #   via module.stripTypeScriptTypes(); copies mod.json + icons as-is
│   ├── install.ts          # build, symlinks, layout block, key, skill, herdr-app check (with backups)
│   └── uninstall.ts        # undo install.ts from its backups; never touches board data
│
├── skill/
│   └── listo/SKILL.md      # the Claude Code skill: auto-loaded, or typed as /listo; injects `listo context`
│
└── test/
    ├── operations.test.ts      # every domain operation, incl. --answers marking a question answered
    ├── boardSummary.test.ts    # groups, next-action fallback, progress, counts
    ├── boardRepository.test.ts # atomic write, backup, lock; 20 parallel writers → no lost update
    ├── boardSelection.test.ts  # --board / LISTO_BOARD / tab binding / error (fake `hc`)
    └── cli.test.ts             # each command end to end: output line + exit code
```

## Install (`npm run install:local`, idempotent)

1. Build mods → `dist/mods/`.
2. Symlink `dist/mods/listo` and `dist/mods/listo-toggle` → `~/.config/herdr-app/mods/`.
3. CLI → `~/.local/bin/listo` (already on PATH): a small wrapper script, not a symlink. Herdr's
   `exec` (the panel's clicks) runs with a PATH that may lack nvm's node, so the wrapper names the
   node that ran the install (falling back to PATH).
4. Layout: back up `layouts/main-copy.json` (the copy gitview made), add `{type:"block",
   id:"listo", content:{mod:"listo"}}` to the `panel-body` stack if missing. Never touch
   Herdr's own layouts.
5. keys.json: back up, add `"cmd-shift-b": "mod.open:listo-toggle"` under `global` **only if
   free** (checks `keys.json` only: once a person edits keys, Herdr keeps the whole map there; else
   warn and suggest another key).
6. Symlink `skill/listo` and `skill/listo` → `~/.claude/skills/`.
7. `herdr-app check` both mods.

`npm run uninstall:local` reverses 2–6 from the backups. Board data is never deleted.

## Build order (each step: tests green before the next)

1. Repo scaffold: `git init`, package.json, tsconfig, node --test, build script, README,
   `docs/design.md` (this plan) + `docs/roadmap.md`.
2. `domain/` (model, operations, boardSummary, migrations) + tests.
3. `storage/` (fileLock, boardRepository, bindingRepository) + parallel-writer test.
4. `herdr-core/currentTab` + `cli/boardSelection` + tests (fake `hc`).
5. `cli/` router, controllers, presenters (`view`, `guide`) + tests per command.
6. Mod: compact list → compact task summary → full view → clicks/menu → picker; `herdr-app check`
   after each.
7. Toggle mod + install/uninstall scripts.
8. Skill + AGENTS.md + README. Local commits only (ask before each).
9. Seed a first real board: `listo create`, its tasks in execution order with their steps and
   decisions, and `listo tab bind` in the tab that works on it.

## Where the work happens

After approval: create `~/personalDev/herdr-listo`, `git init`, and **open a new Herdr tab in
that folder** (`tab.new {name: "herdr-listo", folder: "~/personalDev/herdr-listo",
argv: ["claude"], task: <pointer to this plan>}`). Steps 1–8 run there; step 9 runs in the
tab of the project being seeded.

## Later (not v1) → `docs/roadmap.md`

These go into the repo as `docs/roadmap.md` (one section each: what, why it's deferred, open
design points). This plan is saved as `docs/design.md`, so the decisions live with the code.

- **Several tabs working on the same board.** The current task is per tab now (Q21) and other
  tabs' are shown; still later: a warning when an agent starts a task another tab already has.
- Automatic board pick from a branch's ticket key / the repo folder (rules 3–4 cut from Q6).
- `listo task start <task-id>`: new tab + bind + set its current task in one go.
- Drag to reorder; inline text editing in the views.
- `listo undo` (the `.1` backup already exists in v1).
- A clickable tab-bar button (would need our own copy of Herdr's `tabs` mod).
- Spaces on remote machines.
- History view of past changes.
- Listing at herdr.dev/mods, and a way to install the CLI without cloning (see `roadmap.md`).

## Verification

- `npm test` (node --test): ops, view, store (incl. parallel writers), resolve, every CLI
  command's output and exit code.
- `npm run typecheck` (`tsc --noEmit`) clean.
- `herdr-app check ~/.config/herdr-app/mods/listo` and `…/listo-toggle` pass.
- Manual in Herdr:
  - `cmd-shift-b` shows/hides Board.
  - Unbound tab → picker; pick → bound, compact list shows.
  - Compact list: current-task card, doing/blocked/up next (at most 10 each + "N more (show all)", Q20), done collapsed.
  - Click task → compact summary; `space` checks a step → `listo view 7` agrees.
  - `o` / ⤢ → full-view tab with all fields and rendered notes.
  - `listo step uncheck 7 1` in a terminal → panel and full view update live.
  - Two tabs bound to two boards → panel switches with the tab.
  - Unbound tab, CLI without `--board` → one-line error + listo boards.
  - Close a bound tab → binding gone.
- Uninstall → Herdr back to stock panel/keys; reinstall → same state.
