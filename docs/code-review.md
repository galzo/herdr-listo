# Code review: agreed suggestions

> History: written when the project was called herdr-taskboard (command `board`, mods `taskboard`). It was renamed to Listo (design Q22); names below are the old ones.

Reviewed on 2026-11-16 by an independent Claude instance, with the author responding. Rounds 1–3
converged on the fix list; Gal then reviewed it, decided F2 (the lock), and round 4 re-checked the
changes, and round 5 confirmed the final F2 plan (`STATUS: CONVERGED` once its two required changes
were applied, which they are). No disagreements remain. Code reviewed: `bed3f2b`. **Status: applied** (see `fix-plan.md`); kept as the record of why.

**Verdict:** no high-severity bugs. Layering, the pure shared domain, atomic writes with a lock (a
20-process race test), the one-line output and an install that refuses to touch files it doesn't
own are all solid. The issues are storage edge cases, one mod logic bug, a few input paths that
break other paths, install bookkeeping, and missing tests for the mods' logic.

**Status (2026-11-16): applied.** Every fix below is implemented and tested (commits after
`bed3f2b`: storage, CLI, panel, then install/cleanup/docs). Deferred items are in `roadmap.md`.

**To build from:** [`fix-plan.md`](fix-plan.md) is the same decisions as a concise, ordered work
plan. This file keeps the full reasoning, examples and options.

Severity: **medium** = a real failure a user can hit · **low** = narrow or cosmetic · **idea** = an improvement.

## Fix

### Storage

**F1 (medium): a corrupt `bindings.json` wipes every binding on the next write.**

*What happens today.* `bindings.json` says which tab works on which board. Every change to it
(bind, unbind, the panel's cleanup of closed tabs) does: read the file → change one entry → write
the whole file back. If the read fails, for example because the file was cut short or hand-edited
into invalid JSON, the code pretends the file was empty `{}`. It then adds its one entry and saves.
Every other binding is gone, and unlike boards there's no backup to recover from.

*Example.* Three tabs are bound to boards. `bindings.json` gets damaged. You run
`board tab bind mi --tab tbC` → `✓` → the file now holds only `tbC`; the other two tabs show
"this tab has no board". The panel can trigger this with no one typing anything, through its
closed-tab cleanup.

*Agreed fix: the write flow, step by step* (all under the boards folder's lock):
1. Read `bindings.json`.
   - **Missing** (first bind ever): start from `{}`.
   - **Valid:** use it.
   - **Invalid JSON:** don't treat it as empty:
     1. Copy the damaged file to `bindings.json.corrupt`, so it stays available to inspect or fix by hand.
     2. Try the backup `bindings.json.1`. If it's valid, use it: you lose at most the one change
        made just before the damage.
     3. Only if the backup is also missing or invalid, start from `{}`.
     4. Print one warning line on stderr: `bindings.json was damaged; restored from bindings.json.1
        (damaged copy: bindings.json.corrupt)`.
2. Apply the change (bind / unbind).
3. If nothing changed, stop: no write (same rule as F3).
4. Copy the current `bindings.json` to `bindings.json.1`, replacing the old backup. Exactly one
   backup, as for boards. Skip this when the current file is the damaged one, so a good backup is
   never replaced with garbage.
5. Write the new content to a temp file, fsync, and rename it over `bindings.json` (atomic, as today).

*No pile-up of `.corrupt` files.* There is only ever one: `bindings.json.corrupt` (no timestamp) is
overwritten if damage happens again. So the footprint stays at most three small files:
`bindings.json`, `.1` and `.corrupt`. Damage should be very rare: writes are atomic, so only a
hand edit or a disk problem can cause it. Keeping only the latest damaged copy is enough to
investigate. The data itself is recovered from `.1`, not from `.corrupt`.

*Reads* (the panel, `board view`) stay lenient and never write. If `bindings.json` doesn't parse,
they read `bindings.json.1` instead (round 4, F1a), so between the damage and the next write the
tabs still show their boards. Only if both are unreadable do they show "no bindings". When the panel's cleanup is what triggers the repair, the stderr line goes
nowhere, and `bindings.json.corrupt` is the only trace. architecture.md says so.

*Later (not now): `board doctor`.* A read-only check of every board file and `bindings.json`
(valid JSON, current format, ids, bindings pointing at existing boards), listing problems and the
backups/`.corrupt` files available. It's on the roadmap; see "Deferred".

*Test:* damage the file with a valid `.1` present → the next bind keeps the `.1` bindings, adds the
new one, and leaves `bindings.json.corrupt` holding the damaged text. Damage it twice → still one
`.corrupt` file.

**F2 (medium): taking over a stale lock can let two writers hold it.**

**Decision (Gal, 2026-11-16): option B: the `proper-lockfile` library plus our own "is it still
mine?" check before writing.** The plan is at the end of this section; the background comes first.

*Background.* Every `board` command that writes first creates a lock in the boards folder. Creating
it is atomic: if it already exists, the create fails, and the command waits and tries again.
Whoever created it may write; when done, it deletes the lock. That's how 20 commands running at
once never lose an update.

*The weak spot: stale locks.* If a command crashes while holding the lock (killed, laptop dies),
the lock stays forever and every later command would wait for nothing. So a waiter that sees an
old lock decides "its owner is dead", deletes it, and creates its own.

*Example of it going wrong.* Command X crashed and left an old lock. Commands A and B are both
waiting:
1. A sees the lock is old and deletes it.
2. A creates a new lock. A now holds the lock and starts writing.
3. B had looked at the old lock a moment before step 1 and also decided it was stale. B now deletes
   the lock, but that's **A's fresh lock**, not X's old one.
4. B creates its own lock. A and B both think they hold the lock.
5. Both read the board, both change it, both save. The second save overwrites the first:
   one update is lost.

A second problem: today a command that finishes deletes the lock without checking it's still its
own. And a command that is merely slow (paused over 10 s) looks dead to the others.

It needs a crash plus two commands waiting at that exact moment, so it's rare. But it breaks the
"never lose an update" promise.

*Is a lock file standard in CLI tools?* Yes, it's the common pattern:
- **git** creates `.git/index.lock` the same way. It never takes over a stale lock by itself: after
  a crash, the next command fails with "remove the file manually".
- **npm, cargo, Homebrew** and editors (vim's `.swp`) also use lock files.
- **apt** and others use OS locks (`flock`/`fcntl`) instead. The OS releases those the instant the
  process dies, so there's nothing stale to take over. Node has no built-in OS file locking.

*The underlying limit.* No lock built from files can be perfectly sealed once it takes over a
crashed owner's lock: the waiter has to look first and act after, and something can happen in
between. Only OS locks are truly sealed. So every option leaves a tiny window; they differ in size.

*Options considered:*

| Option | When can two writers both hold the lock? | Slow but running command safe? | Dependencies |
|---|---|---|---|
| A. `proper-lockfile` alone | crash + 2 waiters, a gap of milliseconds | yes (heartbeat) | 1 (+3) |
| **B. `proper-lockfile` + our check (chosen)** | crash + 2 waiters, a gap of microseconds | yes (heartbeat) | 1 (+3) |
| C. our own token lock (rounds 1–3 plan) | crash + 3 commands, a gap of microseconds | yes (dead-pid check) | none |
| git-style, no automatic takeover | never; a person deletes the lock after a crash | n/a | none |

*What `proper-lockfile` does, and doesn't* (checked against its source, v4.1.2, in round 4):
- **Does:** the lock is a folder (`mkdir`, atomic); while a command holds it, the library refreshes
  its timestamp every `update` ms (the heartbeat), so a live but slow holder never looks stale; it
  retries with backoff; it has years of use.
- **Doesn't:** close the race above. Its takeover is the same "check it's old → `rmdir` → `mkdir`",
  and its release removes the folder on disk without checking it's still ours. It only notices
  later, through the heartbeat, after a write that takes milliseconds is long done. That's why B
  adds our own check.

*The plan (B):*
- `src/storage/fileLock.ts`: `withLock(path, fn)` now passes `fn` a **guard** (`fn(guard)`; see "Our
  check" below), so its callers change slightly. Inside:
  `lock(boardsDir, { lockfilePath: <boardsDir>/.write-lock, stale: 5_000, update: 1_000,
  retries: <≈8 s total, above the stale time>, realpath: false, onCompromised })`.
  - **The name `.write-lock`** (not `.lock`): a leftover `.lock` *file* from today's CLI would make
    the library's `rmdir` fail forever (it can't remove a file). Install deletes a leftover `.lock`.
  - **The timings:** 5 s stale is safe because live holders refresh every second. The wait is
    longer than the stale time, so the first command after a crash waits it out instead of failing.
    Both are adjustable through `LockOptions`, so tests use 2 s and stay fast.
- **Our check (the "B" part).** Right after the lock is acquired, record the lock folder's identity
  from `stat`: device + inode + birth time (`birthtimeMs`). Not its modified time, which the heartbeat
  changes every second. Birth time makes it portable: on macOS (APFS) a new folder always gets a new
  inode, but on Linux (ext4) a freed inode is often reused by the very next `mkdir`, and the birth time
  still differs.
  - **The guard.** `withLock` gives the code it runs a `guard()` that `stat`s the folder again and
    throws a one-line refusal if the identity changed (someone deleted our lock and made their own)
    or the library reported the lock compromised.
  - **Every write calls it immediately before its final rename**, not only board saves:
    `writeFileAtomic(path, text, guard)` (used by board saves, `create` and `bindings.json`), and
    `archive` before it renames the board into `archive/`.
  - The guard runs inside `writeFileAtomic`'s `try`, so a refusal also removes the temp file.
  - This shrinks the window from "the whole write" to the microseconds between the guard and the
    rename.
  - We can't put a name tag *inside* the folder: the library takes over with plain `rmdir`, which
    fails on a non-empty folder, so a crashed lock would never be taken over.
- **On a refusal, the lock must not be deleted, now or at exit.** Skipping `release()` isn't enough:
  the library registers an exit hook (`signal-exit`) that deletes every lock still in its in-process
  table when the process ends, which would delete the *other* command's lock. So on a mismatch we
  remove our entry from the library's table without touching the disk:
  `const held = lockfile.getLocks()[boardsDir]; clearTimeout(held.updateTimeout); held.released = true;
  delete lockfile.getLocks()[boardsDir]`.
  - `getLocks` is exported, but this relies on the entry's internal shape, so `proper-lockfile` is
    **pinned to exactly `4.1.2`** (not `^4`). A test catches a change on upgrade.
  - The heartbeat timer is `unref`'d, so it never keeps the CLI alive.
- **A plus of the exit hook:** on ordinary crashes (Ctrl-C, SIGTERM, an uncaught error) it removes
  our lock right away, so most crashes leave no stale lock at all. Only SIGKILL or power loss do,
  and those wait out the 5 s stale time.
- **`onCompromised`:** the library's default throws from a timer, which would crash the CLI with a
  stack trace. Ours only records the error, and the check above turns it into one line.
- **Install:** `install:local` runs nothing if `node_modules/proper-lockfile` already resolves;
  otherwise plain `npm install` (`npm ci` when there's a lockfile). Not `--omit=dev`: in this
  repo, which is also the dev checkout, that would delete TypeScript every time. `--omit=dev` is
  only for a future packaged install. README and install-and-distribution.md say install needs the
  network once.
- **Other places:** `package.json` gets `proper-lockfile` (dependencies) and
  `@types/proper-lockfile` (devDependencies), both pinned to exact versions. design.md Q12 says one runtime dependency (done).
  The mod's `isRelevant`, architecture.md's runtime-data table and the F14 message use the new name.
- **Tests:**
  - the 20-parallel-writer test and the crashed-holder test stay, now against the library
  - a live holder past the stale time is not taken over (the heartbeat works)
  - a lock replaced under a holder → that holder refuses its write with one line, no crash, and
    after it exits **the other holder's `.write-lock` still exists** (the exit-hook case)
  - the guard runs for bindings, `create` and `archive` writes too
  - a leftover `.lock` file doesn't block writes
  - with test-sized timings, the crash-recovery test finishes in about 2–3 s

**F3 (medium): a write that changes nothing overwrites the only backup.**

*Background.* Each board has exactly one backup, `<board>.json.1`: before every write, the current
file is copied there. It's the safety net if something goes wrong, and the base for a future
`board undo`.

*The problem.* Today every write command saves, even when it changes nothing. Saving copies the
current file over the backup first, so after a no-op the backup equals the current file, and the
real previous version is gone.

*Example.*
1. The board has step 3 unchecked. `board step check 7 3` → saved. Now `.json.1` = the board
   *before* the check, which is good: undo would bring step 3 back.
2. The agent, unsure if that worked, runs `board step check 7 3` again. Nothing changes, but the
   command saves anyway: `.json.1` becomes a copy of the current board, where step 3 is already
   checked.
3. The backup no longer holds anything you could go back to.

No-ops are common:
- Agents often repeat idempotent commands (check, answer, focus, set the same status).
- A double-click in the panel sends the same `step check` twice, because both clicks are drawn from
  the same moment.

*Agreed fix.* After applying the change, compare the new board with the loaded one (as JSON text).
If they're identical, don't write anything: no backup copy, no file change, no reload in the
panel. The command still prints its normal line (`✓ 7 · step 3 checked (4/6)`), because "it is
checked" is still true. `bindings.json` already works this way. Test: a repeated command leaves both
`.json` and `.json.1` untouched.

### Mod

**F5 (medium-low): the forget loop can stall.**

*Where this runs.* There's no server and no "tab closed" event. Herdr gives mods no lifecycle hook
or registry to subscribe to, so nothing calls us when a tab closes. Instead:
- **Who:** the copy of the taskboard mod that lives in the right panel, running *inside the Herdr
  app* (Herdr's own JavaScript runtime, gpui-shell), not in Node and not in a separate process.
- **When:** Herdr re-draws a mod whenever its live data changes; closing a tab changes `spaces()`,
  so the panel re-draws. On every draw, and after every reload of the board files, the panel
  compares the tab ids in `bindings.json` with the tabs in `spaces()`.
- **What it does with a gone tab:** it runs `board tab unbind --tab <id>`, the same CLI command a
  person would type, through Herdr's `exec`. The CLI does the actual write.
- **Where the list lives:** in that panel copy's memory, as fields on the view object
  (`this.forgetting`, the loop). The `ForgetQueue` in the fix is a small class held the same way.
  It isn't global or saved anywhere. If Herdr restarts or the mod reloads, the list starts empty,
  and the next comparison simply finds the gone tabs again, because `bindings.json` still has them.
- **The limit:** the panel copy starts the first time the Board panel is shown, then stays alive
  (even while hidden) until Herdr quits. Herdr's AGENTS.md documents this: "A copy starts the first
  time it shows, then stays alive while its block is in the layout, shown or not (a hidden column,
  the other child of a stack…)". If you close bound tabs in a session where you never opened
  the Board, their bindings stay until you next open it. That's harmless: they point at tabs that
  no longer exist.

*Background.* When you close a Herdr tab, its binding should go too ("forget" it). The panel does
this: whenever it reloads or redraws, it compares the bound tab ids with the tabs that exist and
notes the gone ones in a list. Herdr doesn't let a mod start work while drawing, so a separate
background loop does the actual work. The loop sleeps until woken, then runs `board tab unbind
--tab <id>` for each noted id.

*The bug.* The loop can only be woken while it's sleeping. Example:
1. You close tab A. The panel notes A and wakes the loop. The loop starts unbinding A (this takes
   a moment: it starts a process).
2. While that runs, you close tab B. The panel notes B and tries to wake the loop, but the loop
   isn't sleeping (it's busy with A), so the wake is lost.
3. The loop finishes A and goes back to sleep. B is already in the "noted" list.
4. Every later check skips B because it's "already noted" and never wakes the loop again.

B's binding stays until some other tab closes and wakes the loop. Also, if an unbind fails (for
example the CLI is missing), that id is marked handled and never retried.

*Agreed fix, in plain terms:*
- A small, separately testable `ForgetQueue` holds the pending ids.
- **A wake is never lost:** a wake that arrives while the loop is busy sets a "dirty" flag, and the
  loop checks it before going back to sleep. If it's set, the loop does another pass right away. This
  applies on every pass, including a pass that started because of the flag.
- **Each pass tries each pending id once.** An id is removed only when the unbind succeeds, or the
  CLI says the tab "has no board" (already gone).
- **Failures wait.** A failed id stays pending until the next wake (the next reload or redraw that
  notices it), instead of being retried in a tight loop. A missing CLI can't make it spin.

*Tests:* a wake during a pass, and during a follow-up pass, is not lost; a forget that always fails
runs once per wake, not continuously. Then try it by hand in Herdr: bind two tabs, close both
quickly, and both bindings disappear.

**F8 (low): the panel finds `board` through PATH.**

*What `~/.local/bin` is.* A folder in your home for programs you install for yourself, without
admin rights. It's a common convention (the XDG standard on Linux; Python, pipx and Herdr use it too:
`herdr-app` and `hc` are there). Your shell finds programs there because the folder is on your
`PATH`, the list of folders searched when you type a command name. Our install puts the `board`
script there for the same reason: so you and your agents can type `board`.

*How the panel runs the CLI.* Every click calls `exec("board", […])`. Herdr starts that the way a
shell would, so `board` is looked up on the `PATH` that Herdr's `exec` has. Herdr builds that PATH
from your *login* shell setup (`.zprofile` and similar), not your *interactive* one (`.zshrc`).

*The bug (not hit here).* On this machine `~/.local/bin` is on the login PATH, so clicks work. But
if someone adds it to their PATH only in `.zshrc`, then their terminals find `board`, but Herdr's
`exec` doesn't. Every click fails with "command not found", and the error toast says "run npm run
install:local", which won't help. It's the same kind of problem as the node one we already hit and
fixed with the wrapper.

*Fix:* the panel calls the wrapper by its full path, `<home>/.local/bin/board` (Herdr's `home()`
gives the home folder), so PATH doesn't matter. If starting it fails, the panel tries plain
`board` (no extra file check needed).

### CLI and panel input

**F4 (medium): `board tab bind --tab <name>` stores the name as the tab id.** The panel then sees an
unknown tab and unbinds it, so the user sees ✓ and the binding is silently gone.
- Check only on `bind`:
  - A value shaped like a tab id (`/^tb[0-9a-f]{8,}$/`) is accepted without further lookup, so a
    panel click stays one process.
  - A name is looked up with `herdr-app ls` (2 s timeout), mapped to its id, and refused if `ls` is
    unavailable or the name isn't unique.
- `unbind --tab` keeps resolving through `bindings.json`, because closed tabs aren't listed by `ls`.
  Test: unbinding an id `ls` doesn't know succeeds.
- Docs: "tab id or name".

**F7 (low): values starting with `--` break panel actions; an empty `--board=` falls through to
another board.**

*Context.* When you click in the panel, it runs the CLI with a list of arguments ("argv"). For
example, blocking task 9 with the reason you typed:
`["task", "set-status", "9", "blocked", "--reason", "<your text>", "--board", "mi"]`.
The CLI's router reads that list left to right: a word starting with `--` is a flag name, and the
word after it is its value.

*The bug.* If your text itself starts with `--` (a reason like `--no-verify is required`, or a tab
named `--scratch`), the router sees `--reason` followed by something that looks like another flag,
and fails with "--reason needs a value". You get a confusing error toast for a valid reason. Today
these lists are built by hand in several places in `cliActions.ts`, so each could get it wrong.

*What `argvFor` is.* One small function that builds the argument list for every panel action, in
one place, in a form the router can never misread:
- flags are written as one word, `--reason=<text>`: the router splits on the first `=`, so the text
  can be anything
- all flags come first, then `--` (which means "no more flags after this"), then the free-text
  positionals, so a step text or title starting with `--` is safe too

For example: `argvFor({ kind: "setStatus", board: "mi", task: "9", status: "blocked", reason: "--x" })`
→ `["task", "set-status", "--board=mi", "--reason=--x", "--", "9", "blocked"]`.

Because all user text goes after `--`, a reason or title like `-h` or `--help` can never be read as
a request for help (see F13).

It imports nothing from Herdr, so a Node test can call it for every action and feed the result
straight into the real `router.parse`, proving the panel and the CLI agree.

*Also:* reject an empty `--board=` with a usage error (exit 2). Today `--board=` falls through
silently to `BOARD` or the tab's binding, so it can act on a different board than intended.

**F13 (low): small CLI issues.**
- **`-h` / `--help` inside text.** Today the router treats `-h` or `--help` *anywhere* in the command
  as "show help and exit OK". So `board note add 7 "-h"` (a note that is literally "-h"), or a reason
  of `--help`, prints the usage text and writes nothing. To the agent it looks like success. Fix: help
  counts only in two places:
  - **as the first word**, `board -h` / `board --help`: the full usage, as today
  - **right after the command words**, `board task add --help`: that one command's usage line (new,
    and handy)

  Anywhere else, `-h` / `--help` is ordinary text. And text after `--` is always text. The help
  check runs before the argument checks, so `board task add --help` shows usage instead of a
  "missing title" error.
- "1 task", not "1 tasks".
- Reject `--board` on commands that don't act on a board (`create`, `list`, `guide`, `archive`,
  `tab *`). `rename` acts on a board, so it keeps accepting `--board`. The guide, usage text and design.md say "Commands that act on a board: `--board`" instead
  of "Any command".
- Shorten long tab names in result lines, as other text already is.
- One-line text rejects control characters (tab allowed). Notes reject them except `\n` and `\t`.

**F14 (low): a lock timeout prints as "unexpected".**
- Map the library's "lock held" error (`ELOCKED`) to one line: `board files are busy (<path>):
  another board command is running, or one crashed less than 5 s ago; try again`. No "delete it"
  advice: with the library, a crashed command's lock frees itself.

**F19 (low): the tab name comes from splitting the `where` label on its first `" / "`.**
- Split on the last one instead, so a space name containing " / " doesn't break the display name.

### Domain

**F10 (low): dead code, and a done task stays the current task.**
- ~~Add `board rename "title"`~~ **Done** (2026-11-16): `board rename "title"` renames the current
  board and keeps its id. Prints `✓ mi · renamed: <title>`. In the guide, design.md and tests.
- Add `board focus --clear`.
- Don't clear the focus automatically when its task becomes done or dropped. Instead, `board view` and
  the panel show a hint under it: "done: board focus <next>" (next = first doing, else first todo).

**F12 (low): validation accepts states the operations never produce.**
- On load, repair `nextQuestionNumber` to at least one more than the highest `qN`, so ids are never reused.
- Reject duplicate question ids and empty link kinds.
- Leave cosmetic inconsistencies alone, such as `blocked` without a reason, or a decision pointing at a
  removed question. Rejecting them would make the whole board unreadable.

### Install

**F6 (medium-low): install saves its state only at the end.** If it fails partway, uninstall can't
find the layout edit.
- Save the state in a `finally` block.
- A `keys.json` that fails to parse becomes a warning, not a crash.

### Tests

**F11 (low): no tests for the mods' logic.** Move the pure parts into files without Herdr imports,
and test them under Node:
- `rows.ts` (`moveSel` / `clampSel`)
- `slot.ts` (the toggle's `boardSlot`)
- `forgetQueue.ts`
- `argvFor`
- `handleKey`, `isRelevant` (taking the folder as a parameter), `stepTask`

The picker rows need gpui's `div()`, so they're skipped.

### Code standards and docs

**F16 (low): leftovers and inconsistencies.**
- `cliActions.ts`: drop the stale JSDoc line on `forget`.
- `statusMenu.ts`: switch keys on `keystroke`, like `keyboard.ts` (`key` makes shift-j act like j).
- `main.ts`: `pendingSelectTask` moves into `PanelState`, so it's per tab.
- `context.ts`: merge the two imports from `model.ts`. `statusMenu.ts`: use a top-level
  `import type { Color }`.
- Done/total is computed in four places. Add `boardProgress(board)` to `boardSummary.ts` and use it
  in all of them.
- Drop `bin` from `package.json`: `npm link` would bring back the `env node` symlink the wrapper
  replaces.

**F9 (low): docs behind the code.**
- design.md:
  - The key check reads `keys.json` only.
  - The status glyphs are text characters, not `icons/`.
  - Add the `workspace.panels` entry to Footprint and Q18.
- architecture.md: the `mod.json` row includes `title` and the overlay size.

**F15 (low): Herdr's `readTextFile` reads up to 1 MiB.** A board would need about 25× today's size
to hit it.
- architecture.md notes that the panel may fail to load a larger board.
- Roadmap: "split notes out if boards grow large".

**Q1 (remote tab ids):** remote tabs carry a `machine/` prefix in the app but not in labels.
- Add to the roadmap's remote-spaces entry: handle the prefix before remote tabs can bind.

## Deferred to the roadmap

- **F17 (idea): a pending marker on a clicked row** while the CLI runs. A click on a held lock shows
  nothing for a few seconds. Not needed for correctness: F3 already makes a double-click harmless.
- **F18 (idea): find an open full-view tab across spaces and after a rename.** Herdr's tab info has no
  mod props, so it would need a shared map. That's not worth it for a rare second tab.
  Note: `board rename` (now added) makes this reachable: after a rename, ⤢ opens a second full view,
  because the tab name `Board · <title>` changed.

- **`board doctor` (Gal's idea while reviewing F1):** a read-only check of every board file and
  `bindings.json` (valid JSON, current format, ids, bindings that point at existing boards), listing
  problems and which backups exist. In the roadmap.

## Settled questions

- **Tab ids:** locally, `focused().tab`, `spaces()` and `hc`'s `labels["herdr.tab"]` are the same
  string. Checked on this machine.
- **Files over 1 MiB:** unknown whether Herdr truncates or rejects them; covered by the F15 docs note.
- **The toggle's 150 ms wait before focusing the panel:** the same pattern gitview ships. Worst case,
  the panel doesn't take the keyboard and you click it.

## Before committing the fixes

Per AGENTS.md, all four checks must pass: `npm test`, `npm run typecheck`, `npm run build`, and
`herdr-app check` on both mods. Then try a few things by hand in Herdr:
- closing a bound tab removes its binding (F5)
- a panel click with a reason starting `--` works (F7)
- `bind --tab "<name>"` works (F4)

Round-by-round files (brief, five reviews, four responses) are in the session scratchpad, not the repo.
