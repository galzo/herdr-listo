---
name: listo
description: Listo, the working board for this Herdr tab (now / up next / blocked / done, plus each task's steps, decisions, open questions and notes), updated through the one-line `listo` CLI. Use at the start of a session in a tab that has a board, whenever you start or finish a task or step, make a decision, hit a blocker or have a question for the user (including every round of a grilling, "grill me" or interview-style session), and whenever the user mentions "the board", "listo", "taskboard" or `listo`. Also typed by the user as /listo [request].
allowed-tools: Bash(listo context)
argument-hint: "[what to do, e.g. create a board for this work / show task 3]"
---

# Listo: the task board for this tab

Read just now with `listo context`: this tab's board (or why it has none, with the list of boards),
then the CLI's guide, which lists every command and the rules for when to update.

!`listo context`

## The user's request (when typed as /listo)

$ARGUMENTS

## What to do now

- **If there is a request above, do it** with `listo …` commands, following the guide. For example:
  - "create a board for this work": pick a short lowercase board-id from the work's name,
    `listo board create <id> "<title>"`, `listo tab bind <id>`, `listo board set-summary "<what it's for>"`
    and, when the work has an epic or ticket, `listo board add-link epic --key <key> --url <url>`; then add the tasks you can tell from the
    conversation (`listo task add`, steps, goal, links), make the first this tab's current task and
    set it doing. Ask before inventing tasks the conversation doesn't support.
  - "show task 3": `listo view 3`. "Show the whole board", "all the tasks": `listo view --all`
    (the view above cuts long sections at 10 and lists done/dropped by id only).
  - In the Herdr app (what's on screen):
    - "open / show the board": `listo panel open` (does nothing if it's already open)
    - "close / hide the board": `listo panel close`
    - "focus the board", "let me use the keyboard on it": `listo panel focus`
    - "show me task 3 in the panel": `listo panel focus 3` (it doesn't change the current task)
    - "back to the board", "show the list": `listo panel list`
    - "expand", "full view", "open it big": `listo expand` (or `listo expand <task-id>`)
  - Board work: "mark step 2 done" → `listo step check <task> 2`; "block 5 on X" →
    `listo task set-status 5 blocked --reason "X"`; "rename the board" → `listo board rename "…"`; "describe the board" →
    `listo board set-summary` (and `board set-description`); "link the epic" → `listo board add-link epic …`;
    "bind this tab to <board>" → `listo tab bind <id>`; "describe task 3" → both
    `listo task set-summary 3 "<1–3 lines>"` and `listo task set-description 3 "<markdown>"`.
  - Renumbering: "call task 19 3b" → `listo task set-id 19 3b` (tabs whose current task it was
    follow it).
  - Fixing mistakes: `listo step remove|rename`, `question rename|remove`,
    `decision rename|remove`, `task remove-link`, `board remove-link`, `task rename`, `task remove` (links and decisions
    are numbered in `listo view <task>`). Removing a whole task: confirm with the user first.
- **If there's no request:**
  - this tab has no board: ask which board to use (the list is shown), or whether to create one;
    then `listo tab bind <board-id>`. Don't guess.
  - otherwise: treat the board as the plan; say in one or two lines what the current task and its
    next step are, then carry on with that unless the user asked for something else.

## Rules that are easy to miss

- The current task (▶) is per tab. **Starting work on a task always takes two commands**, whatever
  the user calls it ("start", "focus on", "work on", "pick up", "let's do task N"):
  `listo tab set-current-task <id>` **and** `listo task set-status <id> doing`. Making a task current
  doesn't change its status; a current task left `todo` tells the user and other tabs it hasn't
  started. (If it's blocked, ask before unblocking it.) When it's done: `set-status <id> done`, then
  set the next one current and doing. `listo panel focus N` only shows a task in the panel; it
  changes nothing. Tasks marked `◆ <tab>` are other tabs' current tasks: don't pick those.
- **Questions for the user go on the board before you ask them**, every time, including each round
  of a question-driven skill or way of working (grilling / "grill me", interviews, clarifying
  rounds, design trees): `listo question add <task-id> "…"` per question, on the current task (or
  the task it's about), then ask. When the user answers: `listo decision add <task-id> "…"
  --answers <qN>`, which marks it answered.
- Update the board as you go, one command per change. Each prints one short line, so don't print
  the board again after updating.
- Never edit or cat the board's JSON files; the CLI is the only writer.
- Task-ids are short: at most 4 characters, an optional capital, up to 3 digits, an optional
  lowercase letter or `.digit` (valid `7`, `123`, `3a`, `18.1`, `B`, `B12`, `C3a`; not `pentest`,
  `ab`, `b2`, `3-1`, `1234`). Let `listo task add` number new tasks; renumber one with
  `listo task set-id <task-id> <new-task-id>`.
- If the shell says `board was renamed to listo`, use `listo` with the same words.
