// The text printed by `board guide`: the commands, plus when to update, for any agent.

export const COMMANDS = `\
# READ (never change anything)
board view                                   # the current board's summary
board view <task-id>                         # one task, every field
board view --all                             # every task in every section
board list                                   # all boards
board tab list                               # tab bindings: tab name → board · ▶ its current task
board guide                                  # this text
board context [<task-id>]                    # view + task + guide in one read (never fails; for /board)

# BOARDS
board create  <board-id> "title"             # new empty board
board archive <board-id>                     # hide it; removes its tab bindings
board rename  "title"                        # rename the current board (its id stays)

# IN THE HERDR APP (what's on screen; needs Herdr running)
board panel open                             # the Board in the right panel (bare \`board panel\` too)
board panel close
board panel focus [<task-id>]                # keyboard on it; on that task's page if given
board panel list                             # back to the task list
board expand  [<task-id>]                    # the full view in its own tab (reused if open)

# TASKS (the ordered list)
board task add        [<task-id>] "title" [--after <task-id>]   # auto-numbered if no id
board task move       <task-id> --before|--after <task-id>
board task rename     <task-id> "title"
board task set-id     <task-id> <new-task-id>   # renumber it, e.g. 19 → 3b (tabs on it follow)
board task set-status <task-id> todo|doing|blocked|done|dropped [--reason "why"]
board task set-summary     <task-id> "text"       # short description, 1–3 lines, shown by default (replaces)
board task set-description <task-id> "markdown"   # long description: context, scope, approach (replaces)
board task set-goal   <task-id> "text"       # what "done" means ("" clears)
board task set-next   <task-id> "text"       # override the next action ("" clears)
board task add-link   <task-id> ticket|pr|branch|<label> [--key <key>] [--url <url>]
board task remove-link <task-id> <link-number>   # 1-based, as view <task> lists them
board task remove     <task-id>

# INSIDE A TASK
board step add        <task-id> "text"
board step check      <task-id> <step-number>   # 1-based
board step uncheck    <task-id> <step-number>
board step rename     <task-id> <step-number> "text"
board step remove     <task-id> <step-number>   # later steps move up
board decision add    <task-id> "text" [--answers <question-id>]
board decision rename <task-id> <decision-number> "text"   # 1-based, oldest first
board decision remove <task-id> <decision-number>
board question add    <task-id> "text"       # prints the new id, e.g. q1
board question answer <task-id> <question-id>
board question rename <task-id> <question-id> "text"
board question remove <task-id> <question-id>
board note add        <task-id> "markdown"   # appends to the notes

# TAB BINDINGS (each bound tab has its own current task, the ▶ one)
board tab bind   <board-id> [--tab <tab-id-or-name> --tab-name <name>]   # default: this tab
board tab unbind [--tab <tab-id-or-name> | --all <board-id>]     # default: this tab
board tab set-current-task <task-id> [--tab <tab-id-or-name>]    # the task this tab is on now
board tab clear-current-task [--tab <tab-id-or-name>]            # none

# TASK-IDS: up to 4 characters: an optional capital, up to 3 digits, an optional a–z or .digit
#   valid:   7  123  3a  18.1  B  B12  C3a  123a
#   invalid: pentest  ab  b2  3-1  1234  B.1  12.10   (a suffix needs a digit before it)
#   Long ids from older boards were renumbered (the next free numbers); \`board view\` shows them.

# DEPRECATED
board focus <task-id> | --clear              # old name of tab set-current-task / clear-current-task

# Commands that act on a board (view, rename, task/step/decision/question/note):
#   --board <board-id> (else env BOARD, else this tab's binding)
# A value starting with -- is written --flag=value. Any command: --help for its usage.`;

export const RULES = `\
WHEN TO UPDATE THE BOARD
- Start of a session: \`board view\`, then \`board view <current-task-id>\` (CURRENT TASK). That is the plan; work from it.
- Starting a task (also when the user says "focus on", "work on" or "pick up" a task): ALWAYS both
  \`board tab set-current-task <id>\` and \`board task set-status <id> doing\`. Being current doesn't
  change the status: a current task left todo reads as "not started" to everyone else.
- Finished a step: \`board step check <id> <n>\` right away, not in a batch at the end.
- Found more work inside the task: \`board step add\`. A separate deliverable: \`board task add\`.
- Something got decided (by the user, or by you with their OK): \`board decision add\`;
  if it settles an open question, add \`--answers <question-id>\`.
- A question only the user can answer: \`board question add <id> "…"\` FIRST, then ask them. This
  includes every round of a question-driven skill or session (grilling, "grill me", interviews,
  clarifying rounds, design trees): one \`question add\` per question, on the current task (or the
  task it's about), before you show the round. When answered: \`board decision add <id> "…" --answers <qN>\`
  (that marks the question answered). A question dropped or merged: \`board question remove\`.
- Stuck on something outside your control: \`board task set-status <id> blocked --reason "…"\`.
- Won't do: \`set-status <id> dropped --reason "…"\`. Done: \`set-status <id> done\`, then
  \`board tab set-current-task <next-id>\` (or \`board tab clear-current-task\`).
- Lessons, traps, context worth keeping: \`board note add <id> "…"\`.
- Next action isn't a step (e.g. "wait for review"): \`board task set-next <id> "…"\`; "" clears it.

HOW
- The current task (▶) is per tab: other tabs on the same board have their own, shown as ◆ <tab name>.
- Every write prints one short line. Don't re-print the board after updates; \`board view\` only when you need it.
- Never edit or cat the board's JSON files; the CLI is the only writer.
- Tickets live in the tracker (Shortcut, Jira…). The board only links to them: \`task add-link <id> ticket --key sc-123\`.
- Keep texts to one line (notes may be longer markdown).
- If a command says this tab has no board, ask the user which board, then \`board tab bind <board-id>\`.`;

export function guideText(): string {
  return `board: the working board for this tab (now / up next / blocked / done, plus each task's details).\n\n${COMMANDS}\n\n${RULES}`;
}

export function usageText(): string {
  return `usage: board <thing> <verb> [arguments]   (\`board guide\` for when to use what)\n\n${COMMANDS}`;
}
