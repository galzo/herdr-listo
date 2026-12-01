# herdr-listo — roadmap (deferred from v1)

Everything here was deliberately left out of v1 (see `design.md`, Q17). Each section: what it
is, why it waits, and the design points still open.

## Several tabs working on the same board

**What:** a warning when an agent starts a task another tab already has (a "taken by tab X"
marker beyond today's `◆ <tab>` tag).

**Why later:** the current task is per tab now (design Q21) and every view shows other tabs'
current tasks; whether a hard "taken" check is needed will show in real use.

**Open points:** whether "taken" expires when a tab closes; warn or refuse.

## Automatic board pick from branch / repo

**What:** rules 3–4 cut from Q6: pick the board from a ticket key in the git branch name, then
from the repo folder.

**Why later:** two explicit rules (`--board`/`LISTO_BOARD`, tab binding) are predictable; guessing
can silently write to the wrong board.

**Open points:** where the key → board map lives; what happens when two boards match.

## `listo task start <task-id>`

**What:** new Herdr tab + bind + set its current task in one go.

**Why later:** convenience; the three commands exist individually.

**Open points:** tab name, folder and agent to start; whether it also sets status `doing`.

## Drag to reorder; inline text editing in the views

**What:** reorder tasks/steps by dragging; edit titles, goals and notes in the panel.

**Why later:** the panel never writes (Q2); every edit goes through the CLI. Typing needs an
input → CLI round trip and conflict handling.

**Open points:** gpui-kit drag support in a narrow panel; how an edit maps to CLI calls.

## `listo undo`

**What:** restore the previous version of a board.

**Why later:** the `.json.1` backup already exists in v1, so this is cheap to add once wanted.

**Open points:** one level only (we keep one backup) vs a short history; undo across boards.

## A clickable tab-bar button

**What:** a "Board" button next to Files / Changes in Herdr's top bar.

**Why later:** Herdr's `tabs` mod draws the Files and Changes buttons in code
(`mods/tabs/main.js:109-110`); the layout can't add one, and shared `workspace.panels` can only
hide those two. Adding a button means cloning the whole `tabs` mod, which then never gets Herdr's
tab-bar updates. v1 uses `cmd-shift-b` (Q18). Revisit if Herdr lets other mods add panel buttons.
(Listing `"listo"` in `workspace.panels` is already done, so the Board is remembered per space.)

## Spaces on remote machines

**What:** boards for spaces whose machine is not this computer.

**Why later:** `watchFolder` is local-only, and the CLI runs where the agent runs (remote),
while the board files live here.

**Open points:** where the files live; sync vs remote reads. Also: remote tabs carry a `machine/`
prefix in the app's ids (`spaces()`, `focused().tab`) but not in the terminal labels the CLI reads,
so the panel's closed-tab cleanup and the bindings must agree on one form before remote tabs can bind.

## A "working…" marker on a clicked row (review F17)

**What:** while a click's CLI call runs, mark the row, so a slow click (a busy lock waits up to ~8 s)
or a failed one is obvious.

**Why later:** correctness doesn't need it: a repeated click is a no-op write (F3).

## Find an open full-view tab across spaces, or after a rename (review F18)

**What:** ⤢ selects the board's existing full-view tab wherever it is. Today it matches the tab name
`Listo · <title>` in the active space, so another space, or a `listo rename`, opens a second tab.

**Why later:** Herdr's tab info carries no mod props, so it needs a shared board → tab map.

## Split notes out of large boards

**What:** Herdr's `readTextFile` reads at most 1 MiB, so the panel may fail to load a board above
that (boards are ~40 KB today). Keep long notes in their own files if boards ever grow near it.

## `listo doctor`

**What:** a read-only health check of the board folder: every board file and `bindings.json` is valid
JSON in the current format; ids are unique; bindings point at existing boards; backups (`.json.1`)
and damaged copies (`bindings.json.corrupt`) are listed with what they hold. One line per problem,
exit 1 if any.

**Why later:** the CLI already refuses to load a bad board with a clear message, and the review's F1 fix
recovers a damaged `bindings.json` from its backup. A doctor is a convenience for investigating.

**Open points:** whether it offers fixes (`--repair`: restore from `.1`), or only reports.

## History view of past changes

**What:** a log of who changed what, when.

**Why later:** v1 keeps no logs on purpose (see "Footprint").

## Gallery listing and CLI distribution

**What:** list the mods at herdr.dev/mods (`mods/<name>/` built files, `RECIPE.md`, `preview.png`,
topic `herdr-mod`) and decide how the `listo` CLI is published and installed, since the gallery
only copies mods.

## README: more badges

**What:** today the README has only a license badge. Add, as each becomes true: GitHub stars
(once the repo is listed), latest release (once there are tagged releases), CI status (once a
GitHub Actions workflow runs the five checks), npm version (once the CLI is published).

**Why later:** a badge for something that doesn't exist yet reads as broken.

## A project site (GitHub Pages)

**What:** a one-page site, like jlopezlira/herdr-kanso's: the pitch, screenshots, the GIF and
install steps, linked from the repo's "website" field.

**Why later:** the README carries the same story for now; a site is worth it once Listo is in the
gallery and has an install method to point at.

## Light-theme screenshots

**What:** light versions of the README images, served with `<picture>` and
`prefers-color-scheme`, so the README matches GitHub's light theme too.

**Why later:** the first screenshots are dark only (Herdr's default); the logo banner works on both.
