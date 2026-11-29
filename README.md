# herdr-listo

A working board for the [Herdr](https://herdr.dev) desktop app. Each board is an ordered list
of what you're actually doing (now / up next / blocked / done), plus each task's goal, steps,
decisions, open questions, notes and links. It works with any tracker: Shortcut, Jira and the
rest stay the source of truth, and the board only links to their tickets.

- **Compact panel** in Herdr's right panel (`cmd-shift-b`): this tab's current task, what's doing,
  blocked and up next. It follows the active tab.
- **Full view** as its own Herdr tab (⤢ or `o`): every field of every task, notes as markdown.
- **`listo` CLI** for agents and people. Each update prints one short line, so an agent's chat
  stays clean.

Docs:
- [`docs/architecture.md`](docs/architecture.md): how it's built and installed, file by file
- [`docs/design.md`](docs/design.md): the decisions and why
- [`docs/install-and-distribution.md`](docs/install-and-distribution.md): what install changes on a machine
- [`docs/roadmap.md`](docs/roadmap.md): what's deferred
- History: [`docs/code-review.md`](docs/code-review.md), [`docs/fix-plan.md`](docs/fix-plan.md),
  [`docs/clean-code-plan.md`](docs/clean-code-plan.md) (reviews and the plans that came out of them, all applied)

## Install

Needs Node 24+, npm, git and the Herdr desktop app, with a personal copy of the main layout
(`main-copy.json`; create it with `herdr-app do layout.clone '{"name":"main"}'` if you don't have
one). Tested on macOS.

```sh
git clone https://github.com/galzo/herdr-listo.git
cd herdr-listo
npm run install:local
```

The install runs from the clone, so keep the folder. `~/.local/bin` must be on your `PATH` for the
`listo` command. The install is idempotent. It:
1. installs the one runtime dependency, `proper-lockfile`, if it's missing (`npm ci`: needs the
   network once)
2. builds the mods into `dist/mods/`
3. links `listo` and `listo-toggle` into `~/.config/herdr-app/mods/`
4. writes `~/.local/bin/listo`, a wrapper around `src/cli/main.ts`
5. adds a Board block to the right-panel stack of your personal layouts (never Herdr's own)
6. binds `cmd-shift-b` to the toggle, but only if the key is free
7. links the Claude Code skill to `~/.claude/skills/listo`
8. runs `herdr-app check` on both mods

Files it edits are backed up first to `~/.config/herdr-app/data/listo-install/backups/`.
`npm run uninstall:local` removes exactly what install added. Board data is never deleted.

## Use

```sh
listo create my-app "My App"                # a new board
listo tab bind my-app                       # this Herdr tab works on it
listo task add 7 "Dependency baseline"
listo task set-summary 7 "Bring dependencies up to date safely."   # short, shown by default
listo task set-description 7 "Why it matters, scope, approach… (markdown)"   # long, on "full ▾"
listo tab set-current-task 7               # ▶ task 7 is now this tab's current task
listo task set-status 7 doing               # ▸ 7 · doing
listo step add 7 "Smoke on dev"
listo step check 7 1                        # ✓ 7 · step 1 checked (1/1)
listo question add 7 "Where do CSP reports go?"   # ? 7 · q1 added
listo decision add 7 "reports go to Sentry" --answers q1
listo task add-link 7 ticket --key ABC-123 --url https://tracker.example.com/ABC-123
listo view                                  # summary, like the panel
listo view 7                                # every field of task 7
listo guide                                 # all commands + when to update (for agents)
listo panel open|close|focus|list           # the Board in Herdr's right panel
listo expand [7]                            # the full view in its own tab
```

**Which board a command acts on:** `--board <board-id>`, else env `LISTO_BOARD`, else the board bound
to the Herdr tab the command runs in. With none of these, the command prints a one-line error and
the list of boards.

**In the panel:** click a task for its summary; click a step's box to check it; right-click a task
for its status (Blocked…/Drop… ask for the reason); ▾ next to the title switches the tab's board.
Keys: `j/k` move, `Enter` open, `Esc`/`h` back, `J/K` previous/next task, `f` set as current task,
`space` check the selected step, `o` open the full view.

**Agents (Claude Code):**
- **`/listo [request]`**: type it in a Claude Code session to load this tab's board, plus the rules
  for keeping it updated, straight into the conversation. Anything after it is a request the agent
  then carries out, e.g. `/listo create a new board for this work` or `/listo show task 3`. It runs
  `listo context`, which never fails: in a tab without a board it shows the list of boards, and with no
  request the agent asks which board to bind (or whether to create one).
- **The same `listo` skill** also loads on its own when the board is relevant (you mention the
  board, a task starts or finishes…), so the agent keeps it updated without being asked.

Other agents (Codex, Cursor…) don't read Claude skills: tell them once to run `listo guide`, or put
that line in the repo's `AGENTS.md`.

## Where things live

| What | Where |
|---|---|
| Boards | `~/.config/herdr-app/data/boards/<board-id>.json` (+ one backup, `.json.1`) |
| Tab bindings | `~/.config/herdr-app/data/boards/bindings.json` |
| Archived boards | `~/.config/herdr-app/data/boards/archive/` |

There's no daemon and no polling. The CLI runs and exits, and the panel waits on folder changes.

## Develop

See [`AGENTS.md`](AGENTS.md). In short: `npm test`, `npm run typecheck`, `npm run lint`,
`npm run build`, then `herdr-app check` on both mods.

## License

MIT, see [`LICENSE`](LICENSE).
