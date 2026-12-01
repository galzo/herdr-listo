// The text printed by `listo guide`: the commands, plus when to update, for any agent.

export const COMMANDS = `\
# READ (never change anything)
listo view                                   # the current board's summary
listo view <task-id>                         # one task, every field
listo view --all                             # every task in every section
listo board list                             # all boards
listo tab list                               # tab bindings: tab name → board · ▶ its current task
listo guide                                  # this text
listo context [<task-id>]                    # view + task + guide in one read (never fails; for /board)

# BOARDS (the board itself; \`listo view\` shows its summary and links under the title)
listo board create  <board-id> "title"       # new empty board
listo board archive <board-id>               # hide it; removes its tab bindings
listo board rename  "title"                  # rename the current board (its id stays)
listo board set-summary     "text"           # what the board is for, 1–3 lines, shown on top (replaces)
listo board set-description "markdown"       # long description: context, scope, plan (replaces; view --all)
listo board add-link   ticket|pr|branch|epic|<label> [--key <key>] [--url <url>]   # e.g. the epic
listo board remove-link <link-number>        # 1-based, as listo view lists them

# IN THE HERDR APP (what's on screen; needs Herdr running)
listo panel open                             # the Board in the right panel (bare \`listo panel\` too)
listo panel close
listo panel focus [<task-id>]                # keyboard on it; on that task's page if given
listo panel list                             # back to the task list
listo expand  [<task-id>]                    # the full view in its own tab (reused if open)

# TASKS (the ordered list)
listo task add        [<task-id>] "title" [--after <task-id>]   # auto-numbered if no id
listo task move       <task-id> --before|--after <task-id>
listo task rename     <task-id> "title"
listo task set-id     <task-id> <new-task-id>   # renumber it, e.g. 19 → 3b (tabs on it follow)
listo task set-status <task-id> todo|doing|blocked|done|dropped [--reason "why"]
listo task set-summary     <task-id> "text"       # short description, 1–3 lines, shown by default (replaces)
listo task set-description <task-id> "markdown"   # long description: context, scope, approach (replaces)
listo task set-goal   <task-id> "text"       # what "done" means ("" clears)
listo task set-next   <task-id> "text"       # override the next action ("" clears)
listo task add-link   <task-id> ticket|pr|branch|<label> [--key <key>] [--url <url>]
listo task remove-link <task-id> <link-number>   # 1-based, as view <task> lists them
listo task remove     <task-id>

# INSIDE A TASK
listo step add        <task-id> "text"
listo step check      <task-id> <step-number>   # 1-based
listo step uncheck    <task-id> <step-number>
listo step rename     <task-id> <step-number> "text"
listo step remove     <task-id> <step-number>   # later steps move up
listo decision add    <task-id> "text" [--answers <question-id>]
listo decision rename <task-id> <decision-number> "text"   # 1-based, oldest first
listo decision remove <task-id> <decision-number>
listo question add    <task-id> "text"       # prints the new id, e.g. q1
listo question answer <task-id> <question-id>
listo question rename <task-id> <question-id> "text"
listo question remove <task-id> <question-id>
listo note add        <task-id> "markdown"   # appends to the notes

# TAB BINDINGS (each bound tab has its own current task, the ▶ one)
listo tab bind   <board-id> [--tab <tab-id-or-name> --tab-name <name>]   # default: this tab
listo tab unbind [--tab <tab-id-or-name> | --all <board-id>]     # default: this tab
listo tab set-current-task <task-id> [--tab <tab-id-or-name>]    # the task this tab is on now
listo tab clear-current-task [--tab <tab-id-or-name>]            # none

# TASK-IDS: up to 4 characters: an optional capital, up to 3 digits, an optional a–z or .digit
#   valid:   7  123  3a  18.1  B  B12  C3a  123a
#   invalid: pentest  ab  b2  3-1  1234  B.1  12.10   (a suffix needs a digit before it)
#   Long ids from older boards were renumbered (the next free numbers); \`listo view\` shows them.

# Commands that act on a board (view, board rename/set-…/…-link, task/step/decision/question/note):
#   --board <board-id> (else env LISTO_BOARD, else this tab's binding)
# A value starting with -- is written --flag=value. Any command: --help for its usage.`;

export const RULES = `\
WHEN TO UPDATE THE BOARD
- Creating a board for an epic or project: \`listo board set-summary "…"\` (what it's for, 1–2 lines)
  and \`listo board add-link epic --key … --url …\` (the epic or ticket it belongs to).
- Start of a session: \`listo view\`, then \`listo view <current-task-id>\` (CURRENT TASK). That is the plan; work from it.
- Starting a task (also when the user says "focus on", "work on" or "pick up" a task): ALWAYS both
  \`listo tab set-current-task <id>\` and \`listo task set-status <id> doing\`. Being current doesn't
  change the status: a current task left todo reads as "not started" to everyone else.
- Finished a step: \`listo step check <id> <n>\` right away, not in a batch at the end.
- Found more work inside the task: \`listo step add\`. A separate deliverable: \`listo task add\`.
- Something got decided (by the user, or by you with their OK): \`listo decision add\`;
  if it settles an open question, add \`--answers <question-id>\`.
- A question only the user can answer: \`listo question add <id> "…"\` FIRST, then ask them. This
  includes every round of a question-driven skill or session (grilling, "grill me", interviews,
  clarifying rounds, design trees): one \`question add\` per question, on the current task (or the
  task it's about), before you show the round. When answered: \`listo decision add <id> "…" --answers <qN>\`
  (that marks the question answered). A question dropped or merged: \`listo question remove\`.
- Stuck on something outside your control: \`listo task set-status <id> blocked --reason "…"\`.
- Won't do: \`set-status <id> dropped --reason "…"\`. Done: \`set-status <id> done\`, then
  \`listo tab set-current-task <next-id>\` (or \`listo tab clear-current-task\`).
- Lessons, traps, context worth keeping: \`listo note add <id> "…"\`.
- Next action isn't a step (e.g. "wait for review"): \`listo task set-next <id> "…"\`; "" clears it.

HOW
- The current task (▶) is per tab: other tabs on the same board have their own, shown as ◆ <tab name>.
- Every write prints one short line. Don't re-print the board after updates; \`listo view\` only when you need it.
- Never edit or cat the board's JSON files; the CLI is the only writer.
- Tickets live in the tracker (Shortcut, Jira…). The board only links to them: \`task add-link <id> ticket --key sc-123\`.
- Keep texts to one line (notes may be longer markdown).
- If a command says this tab has no board, ask the user which board, then \`listo tab bind <board-id>\`.`;

export function guideText(): string {
  return `board: the working board for this tab (now / up next / blocked / done, plus each task's details).\n\n${COMMANDS}\n\n${RULES}`;
}

export function usageText(): string {
  return `usage: listo <thing> <verb> [arguments]   (\`listo guide\` for when to use what)\n\n${COMMANDS}`;
}
