---
name: taskboard
description: The working board for this Herdr tab (now / up next / blocked / done, plus each task's steps, decisions, open questions and notes), updated through the one-line `board` CLI. Use at the start of a session in a tab that has a board, whenever you start or finish a task or step, make a decision, hit a blocker or have a question for the user (including every round of a grilling, "grill me" or interview-style session), and whenever the user mentions "the board", "taskboard" or `board`.
---

# taskboard

Run `board guide` and follow it. It prints every command and the rules for when to update.

- Start of a session: `board view`. If it says this tab has no board, ask the user which board,
  then `board tab bind <board-id>`. Long sections are cut at 10 ("+N more"); `board view --all`
  lists every task in every section, done and dropped included.
- The current task (▶) is per tab. **Starting work on a task always takes two commands**, whatever
  the user calls it ("start", "focus on", "work on", "pick up", "let's do task N"):
  `board tab set-current-task <id>` **and** `board task set-status <id> doing`. Making a task current
  doesn't change its status; a current task left `todo` tells the user and other tabs it hasn't
  started. (If it's blocked, ask before unblocking it.) When it's done: `set-status <id> done`, then
  set the next one current and doing. `board panel focus N` only shows a task in the panel; it
  changes nothing. Tasks marked `◆ <tab>` are other tabs' current tasks: don't pick those.
- **Questions for the user go on the board before you ask them**, every time, including each round
  of a question-driven skill or way of working (grilling / "grill me", interviews, clarifying
  rounds, design trees): `board question add <task-id> "…"` per question, on the current task (or
  the task it's about), then ask. When the user answers: `board decision add <task-id> "…"
  --answers <qN>`, which marks it answered. Then the panel shows what's still open (⚠ OPEN
  QUESTIONS) and what was decided, even after the chat is gone.
- Update the board as you go, one command per change. Each prints one short line, so don't
  print the board again after updating.
- Never edit or cat the board's JSON files; the CLI is the only writer.
- Task-ids are short: at most 4 characters, an optional capital, up to 3 digits, an optional
  lowercase letter or `.digit` (valid `7`, `123`, `3a`, `18.1`, `B`, `B12`, `C3a`; not `pentest`,
  `ab`, `b2`, `3-1`, `1234`). Let `board task add` number new tasks; renumber one with
  `board task set-id <task-id> <new-task-id>`. Older boards' long ids were renumbered: if an id is
  refused as "isn't a task id any more", look it up in `board view`.
