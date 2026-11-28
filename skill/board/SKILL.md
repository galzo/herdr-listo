---
name: board
description: Load this Herdr tab's task board (current task, next step, blocked, up next) and the board CLI's rules into the conversation, then do what the user asked about it. Typed by the user as /board [request].
allowed-tools: Bash(board context)
disable-model-invocation: true
argument-hint: "[what to do, e.g. create a board for this work / show task 3]"
---

# The task board for this tab

Read just now with `board context`: this tab's board (or why it has none, with the list of boards),
then the board CLI's guide.

!`board context`

## The user's request

$ARGUMENTS

## What to do now

- **If there is a request above, do it** with `board …` commands, following the guide. For example:
  - "create a board for this work": pick a short lowercase board-id from the work's name,
    `board create <id> "<title>"`, `board tab bind <id>`, then add the tasks you can tell from the
    conversation (`board task add`, steps, goal, links), make the first this tab's current task
    (`board tab set-current-task <id>`) and set it doing. Ask
    before inventing tasks the conversation doesn't support.
  - "show task 3": `board view 3`.
  - "show the whole board", "all the tasks": `board view --all` (the view above cuts long sections
    at 10 and lists done/dropped by id only).
  - In the Herdr app (what's on screen):
    - "open / show the board", "open it here": `board panel open` (the Board in the right panel;
      does nothing if it's already open, never closes it)
    - "close / hide the board": `board panel close`
    - "focus the board", "let me use the keyboard on it": `board panel focus`
    - "show me task 3 in the panel", "open task 3 in the panel": `board panel focus 3` (opens that
      task's page in this tab's panel, with the keyboard on it; it doesn't change the current task)
    - "back to the board", "show the list", "back to the tasks": `board panel list`
    - "expand", "full view", "open it big": `board expand` (or `board expand <task-id>`)
  - The current task (the ▶ one) is per tab. **Starting work always takes both commands**:
    "start task 4", "focus on task 4", "work on that task", "pick it up", "let's do 4" →
    `board tab set-current-task 4` **and** `board task set-status 4 doing` (unless it's already
    doing; if it's blocked, ask first). Being current never changes the status, so skipping the
    second command leaves the task looking unstarted. Only "make it the current task" without
    starting it, or "just show it", skips `doing` (`board panel focus 4` to show it in the panel).
    "No current task" → `board tab clear-current-task`. Other tabs on the same board have their own (`◆ <tab>` in
    `board view`). (`board focus` is the deprecated old name; don't use it.)
  - Board work: "mark step 2
    done" → `board step check <task> 2`; "block 5 on X" → `set-status 5 blocked --reason "X"`;
    "rename the board" → `board rename "…"`; "bind this tab to <board>" → `board tab bind <id>`;
    "describe task 3" / "write up what task 3 is" → both descriptions:
    `board task set-summary 3 "<1–3 lines: what the task is>"` (shown by default) and
    `board task set-description 3 "<markdown: context, scope, approach, risks>"` (shown on "full").
    Each replaces the old one.
  - Renumbering: "renumber task 19 as 3b", "call task 19 3b" → `board task set-id 19 3b` (tabs
    whose current task it was follow it). Task-ids are at most 4 characters: an optional capital, up to 3 digits, an optional
    lowercase letter or `.digit` (`7`, `123`, `3a`, `18.1`, `B12`, `C3a`); suggest one that fits if I
    ask for something longer. Long ids on older boards were renumbered: find them in `board view`.
  - Asking the user anything that needs their answer, including each round of a grilling /
    "grill me" / interview-style skill: first `board question add <task> "…"` per question (on the
    current task, or the task it's about), then ask; on each answer
    `board decision add <task> "…" --answers <qN>`.
  - Fixing mistakes: "remove step 2 of task 3" → `board step remove 3 2`; "reword step 2" →
    `board step rename 3 2 "…"`; same for `question rename|remove`, `decision rename|remove`,
    `task remove-link <task> <n>`, `task rename`, `task remove` (links and decisions are numbered in
    `board view <task>`). Removing a whole task: confirm with me first.
- **If there's no request:**
  - this tab has no board: ask which board to use (the list is shown), or whether to create one;
    then `board tab bind <board-id>`. Don't guess.
  - otherwise: treat the board as the plan; say in one or two lines what the current task and its
    next step are, then carry on with that unless I asked for something else.
- From here on, keep the board updated as the guide says, one `board …` command per change. Don't
  print the board again after each update.
