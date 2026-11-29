# herdr-taskboard: fix plan (final, all decisions locked)

> History: written when the project was called herdr-taskboard (command `board`, mods `taskboard`). It was renamed to Listo (design Q22); names below are the old ones.

**Status (2026-11-16): applied.** Every fix below is implemented and tested (commits after
`bed3f2b`: storage, CLI, panel, then install/cleanup/docs). Deferred items are in `roadmap.md`.

This is the outcome of the code review of commit `bed3f2b`. The full reasoning, examples and options
behind each decision are in [`code-review.md`](code-review.md). Nothing here is built yet, except
`board rename`, which is already done in the working tree. Each item gives the problem, the decision, and
the tests.

🔧 marks a decision that changed during the review. "Was:" says what it replaced.

The verdict: no high-severity bugs. The design is sound. The fixes are edge cases in storage, one panel bug,
input handling, install bookkeeping, and missing tests.

---

## 1. Storage

### 1.1 Write lock 🔧 (F2, medium)

**Problem.** When a command crashes holding the lock, the next waiter treats the lock as stale and takes it
over. If two commands are waiting at that moment, both can end up holding the lock, and one update is lost.
Today's lock also deletes itself on release without checking it is still ours, and it takes over the lock of
a command that is merely slow.

**Decision: the `proper-lockfile` library plus our own ownership check.**

*Was:* our own lock with a name tag, then the library on its own.

- **Library:** use `proper-lockfile`, pinned to exactly `4.1.2` (our code relies on its internals). It's the
  first runtime dependency. `@types/proper-lockfile` goes in the dev dependencies, also pinned exactly.
- **The lock** is a folder, `<boards>/.write-lock`.
  - Call: `lock(boardsDir, { lockfilePath, stale: 5000, update: 1000, retries: about 8 s in total,
    realpath: false, onCompromised })`.
  - While a command holds the lock, the library refreshes its timestamp every second. So a slow but live
    command is never taken over. A crashed command's lock frees itself after 5 s.
  - Waiters wait about 8 s, longer than the stale time. So the first command after a crash waits it out
    instead of failing.
  - Stale time and wait are options of `withLock`, so tests can use 2 s.
- **Our ownership check:**
  - Right after taking the lock, record the lock folder's identity: device, inode and creation time.
  - `withLock(path, fn)` becomes `withLock(path, (guard) => …)`.
  - `guard()` checks the identity again and that the library hasn't reported the lock compromised. It runs
    right before every rename that publishes a change:
    - a board save
    - a `bindings.json` save
    - `create`
    - `archive` (both its write and its move into `archive/`)
  - `writeFileAtomic(path, text, guard)` calls it inside its `try`, so a refusal also removes the temp file.
- **If the check fails:**
  - Refuse the write with one line.
  - Remove our entry from the library's lock table without touching the disk. Otherwise the library's exit
    hook deletes the *other* command's lock when our process exits.
  - Never call `release()` in this case. On success, `release()` runs in a `finally`.
- **Normal exits:** the library's heartbeat timer doesn't keep the CLI alive (it's `unref`'d). Its exit hook
  removes our lock on ordinary crashes (Ctrl-C, SIGTERM, an uncaught error), so most crashes leave no stale
  lock; only SIGKILL or power loss do, and those wait out the 5 s.
- **Identity on Linux:** creation time is part of the identity because Linux (ext4) often gives a deleted
  folder's inode to the next one created; macOS (APFS) doesn't reuse them.
- **`onCompromised`** only records the error. The library's default throws from a timer and would crash the
  CLI with a stack trace.
- **Error line** when the lock stays busy: `board files are busy (<path>): another board command is running,
  or one crashed less than 5 s ago; try again` (F14).
- **What's still possible:** after a crash, two waiters can collide in the microseconds between the check
  and the rename. This is accepted. Only OS-level locks avoid it, and Node has none built in.
- **Tests:**
  - 20 parallel writers lose no update (kept).
  - A crashed holder's lock is taken over (kept, now about 2–3 s).
  - A live holder past the stale time is **not** taken over.
  - A lock swapped under a holder makes that holder refuse its write with one line. After it exits, the
    other holder's lock folder still exists.
  - A leftover `.lock` file from the old CLI doesn't block writes.

### 1.2 Damaged `bindings.json` 🔧 (F1, medium)

**Problem.** If `bindings.json` doesn't parse, the next bind or unbind treats it as empty and saves. Every
other tab's binding is lost. The panel can trigger this on its own when it cleans up closed tabs.

**Decision.** Each write works like this, under the lock:
1. Read the file:
   - **Missing:** start from `{}`.
   - **Valid:** use it.
   - **Damaged:** copy it to `bindings.json.corrupt` (one file, overwritten each time). Load
     `bindings.json.1` if that is valid, else start from `{}`. Print one warning line.
2. Apply the change. If nothing changed, stop without writing.
3. Copy the current file to `bindings.json.1`, unless the current file is the damaged one.
4. Write atomically: temp file, fsync, guard, rename.

Reads (the panel, `board view`) never write. If the file is damaged, they read `.1` instead.

When the panel's cleanup is what triggers the repair, the warning line goes nowhere, so
`bindings.json.corrupt` is the only trace. architecture.md says so.

*Was:* timestamped `.corrupt-<time>` files and a fresh start, and reads saw "no bindings".

**Tests:**
- Damaged file with a good `.1`: the bind keeps the `.1` bindings, adds the new one, and leaves `.corrupt`.
- Damaged twice: still one `.corrupt`.
- A read of a damaged file shows the `.1` bindings.

### 1.3 Writes that change nothing (F3, medium)

**Problem.** A repeated command, such as checking a step that's already checked, still saves. That overwrites
the only backup (`<board>.json.1`) with the current state.

**Decision.** In `update`, if the new board's JSON is identical to the loaded one, don't write. The command
prints its normal line.

**Test:** a repeated command leaves `.json` and `.json.1` untouched.

---

## 2. Panel (the Herdr mod)

### 2.1 Cleanup of closed tabs 🔧 (F5, medium-low)

**How the cleanup works today.** When you close a tab, its binding should be removed too. Herdr sends
no "tab closed" event, so the panel checks for itself. Each time it redraws, it compares the bound tabs
with the open tabs and puts any gone tab on a to-do list.

Herdr doesn't allow starting a command while the panel is drawing. So the actual removal
(`board tab unbind --tab <id>`) is done by a separate background task. That task sleeps until the panel
pokes it, then works through the list. That poke is the **wake-up**.

**Problem.** The poke only reaches the background task while it's asleep. If you close tab B while the
task is busy removing tab A, the poke for B is lost. B is already on the list, so the panel never pokes for
it again. B's binding stays until some other tab closes and the task wakes up again. Also, if a removal
fails (for example, the CLI is missing), that tab is marked handled and never retried.

**Decision.** A small, testable `ForgetQueue`:
- Each pass tries every pending id once.
- An id is removed only when the unbind succeeds, or the CLI says the tab has no board.
- A failed id waits for the next poke. It is never retried in a tight loop.
- A poke that arrives while the task is busy isn't lost. It sets a "dirty" flag, and before going back to
  sleep the task checks the flag and makes another pass if it's set. This also applies to the extra pass
  itself.

- **Grace period (added with Gal after the review):** a bound tab that's missing from Herdr's tab list is
  first only noted ("missing since <time>") and a one-time 10 s timer is set. If the tab shows up again
  meanwhile (Herdr's list flickered, e.g. during a reconnect), the note is dropped. Only a tab still missing
  after 10 s is handed to the worker. The timer fires once per sighting; it's not polling.

*Was:* "repeat until nothing is pending", which spins forever if the CLI is missing.

**Tests:**
- A poke during a pass, and during an extra pass, is not lost.
- A removal that always fails runs once per poke.
- A tab missing for less than the grace period is not removed; one that reappears is forgotten; one still
  missing after it is removed.

**By hand in Herdr:** bind two tabs, close both quickly, and check that both bindings are gone.

### 2.2 How the panel builds CLI arguments 🔧 (F7, low)

**Problem.** A reason or tab name typed in the panel that starts with `--` makes the CLI fail with
"needs a value".

**Decision.** One function, `argvFor(action)`, builds every panel command:
- flags first, in one-word form: `--board=…`, `--reason=…`, `--tab-name=…`
- then `--`
- then the positional values

All user text goes after `--`, so it can never be read as a flag or as `--help`. The function has no Herdr
imports, so it can be tested under Node.

*Was:* `--` placed before the text, which would have turned the `--board` appended at the end into text.

**Test:** every action's arguments go through the real `router.parse` and come out as intended.

### 2.3 Finding the `board` command (F8, low)

**Problem.** The panel finds `board` through PATH. That breaks if `~/.local/bin` is on the PATH only in
`.zshrc`.

**Decision.** Run `<home>/.local/bin/board` by its full path. If it fails to start, try plain `board`.

---

## 3. CLI

### 3.1 `tab bind --tab <value>` 🔧 (F4, medium)

**Problem.** A tab *name* passed to `--tab` is stored as if it were a tab id. The panel sees an unknown tab
and silently deletes the binding.

**Decision:**
- Only `bind` checks the value:
  - A value shaped like a tab id (`tb` + hex) is accepted as is, so a panel click stays one process.
  - Anything else is treated as a name. It's looked up with `herdr-app ls` (5 s timeout) and mapped to its
    id. It's refused if `ls` fails or the name isn't unique.
- `unbind --tab` keeps looking the value up in `bindings.json`, because closed tabs aren't listed by `ls`.
- Docs say "tab id or name".

*Was:* checking on every command, which would have broken the cleanup of closed tabs.

**Tests:**
- Binding by name works.
- Binding an unknown name is refused.
- Unbinding an id `ls` doesn't know succeeds.

### 3.2 Help, `--board` and small fixes 🔧 (F7, F13, F14, F19, low)

- **Help:** `-h` / `--help` counts only in two places:
  - as the first word, which prints the full usage
  - right after the command words, as in `board task add --help`, which prints that command's usage
  
  Anywhere else it is ordinary text. The help check runs before argument checks.

  *Was:* help anywhere, which made `board note add 7 "-h"` silently do nothing.
- **`--board`:**
  - Rejected on commands that don't act on a board: `create`, `list`, `guide`, `archive`, `tab …`.
  - `rename` keeps it.
  - An empty `--board=` is a usage error (exit 2).
  - The guide says "Commands that act on a board: `--board`".
- **Text:**
  - One-line fields reject control characters (tab allowed).
  - Notes allow only newline and tab.
- **Output:**
  - "1 task", not "1 tasks".
  - Long tab names are shortened in result lines.
  - A busy lock prints the line from 1.1, not "unexpected: …".
- **Tab name:** the tab name from `hc` is split on the *last* " / ", so a space name containing " / " is
  handled.

### 3.3 Focus and board title 🔧 (F10, low)

- `board rename "title"` is **done**: it renames the current board and keeps its id.
- Add `board focus --clear`.
- When the focus task is done or dropped, it stays shown as current. `board view` and the panel show a hint
  under it: `done: board focus <next>`, where next is the first doing task, else the first todo task.

*Was:* clear the focus automatically. Rejected, because the done ▶ task is the cue to pick the next one.

---

## 4. Domain validation 🔧 (F12, low)

When a board loads:
- Repair `nextQuestionNumber` to one more than the highest `qN`, so question ids are never reused.
- Reject duplicate question ids and empty link kinds.
- Leave harmless inconsistencies alone, such as "blocked" without a reason, or a decision pointing at a
  removed question.

*Was:* reject every inconsistency, which would make a whole board unreadable over a cosmetic issue.

---

## 5. Install (F6, low)

- Save install's state in a `finally` block, so a failure partway still lets uninstall undo what was done.
- A `keys.json` that doesn't parse gives a warning, not a crash.
- Install `proper-lockfile` only if it's missing (see 1.1): plain `npm install`, or `npm ci` when there's a
  lockfile. Never `--omit=dev`: this repo is also the dev checkout, and that would remove TypeScript.
- Delete a leftover `.lock` file from the old CLI.

---

## 6. Tests for the panel's logic (F11, low)

Move the pure parts into files without Herdr imports and test them under Node:
- `rows.ts`: `moveSel`, `clampSel`
- `slot.ts`: the toggle's `boardSlot`
- `forgetQueue.ts`
- `argvFor`
- `handleKey`
- `isRelevant` (taking the folder as a parameter)
- `stepTask`

The picker rows depend on gpui's `div()`, so they're not tested.

---

## 7. Code cleanup (F16, low)

- `cliActions.ts`: remove the stale doc comment on `forget`.
- `statusMenu.ts`: read keys from `keystroke`, like `keyboard.ts` does.
- `main.ts`: move `pendingSelectTask` into the per-tab `PanelState`.
- `context.ts`: merge the duplicate imports. `statusMenu.ts`: use a top-level `import type { Color }`.
- Add `boardProgress(board)` to `boardSummary.ts`. Use it in the four places that compute done/total today.
- Remove `bin` from `package.json`.

---

## 8. Docs (F9, F15)

- **design.md:**
  - Q12: one runtime dependency (done).
  - The key check reads `keys.json` only.
  - Status glyphs are text, not icons.
  - Footprint and Q18 mention the `workspace.panels` entry.
- **architecture.md:**
  - The `mod.json` row includes the title and overlay size.
  - Lock, bindings and install rows match sections 1 and 5.
  - Runtime data lists `.write-lock`, `bindings.json.1` and `bindings.json.corrupt`.
  - A note that the panel may fail to load a board over 1 MiB.
- **README** and **install-and-distribution.md:** install needs the network once, for `npm install`.

---

## 9. Deferred to the roadmap

- **A "working…" marker on a clicked row** while the CLI runs (F17).
- **Finding an already open full-view tab across spaces, or after a rename.** After a rename, ⤢ opens a
  second full-view tab (F18).
- **`board doctor`:** a read-only health check of every board file and `bindings.json`.
- **Splitting notes out** if boards ever grow near 1 MiB.
- **Remote spaces:** remote tab ids carry a `machine/` prefix in the app but not in labels. This must be
  handled before remote tabs can bind.

---

## 10. Order of work, and when it's done

1. Storage: 1.1 lock, 1.2 bindings, 1.3 no-op writes, and their tests.
2. CLI: section 3 and section 4.
3. Panel: section 2 and the tests in section 6.
4. Install (section 5), cleanup (section 7), docs (section 8).

**Done when:**
- `npm test`, `npm run typecheck`, `npm run build` and `herdr-app check` on both mods all pass.
- These work by hand in Herdr:
  - closing bound tabs removes their bindings
  - a block reason starting with `--` works
  - `board tab bind <id> --tab "<name>"` works
  - `cmd-shift-b` still shows and hides the Board
