# Clean-code plan

> History: written when the project was called herdr-taskboard (command `board`, mods `taskboard`). It was renamed to Listo (design Q22); names below are the old ones.

From the clean-code review (2026-11-17): an independent Claude (Fable) reviewed the repo at
`f8294de` for coding standards and clean code; the author answered; the review converged in
round 2. 24 findings (C1–C24): 19 fixes, 5 decisions, all decided by Gal below.
No behaviour change is intended except where a finding says so (marked **visible**).

## Decisions (Gal)

| # | Question | Decision |
|---|---|---|
| C1 | Where does code shared by the CLI and the mods live? | New `src/shared/` folder, vendored into each mod like `domain/`. Nothing imports `mods/`. |
| C5 | Split `mods/taskboard/main.ts` (one class, four modes)? | Extract methods now (`renderPicker`, `renderTaskPage`, `renderList`, `onCommand`), after C4/C6. Full split by mode later if it keeps growing. |
| C14 | One status glyph set? | One set in `domain/`, the mod's: todo `○`, doing `◐`, blocked `⛔`, done `✓`, dropped `✗`. **Visible** in CLI output. |
| C23 | `board panel` sub-verbs | Normal routes `panel open|close|focus [<task>]|list`; bare `board panel` = `open`. Keep `tab unbind --all <board-id>`. Fixes `board panel focus --help` being read as a task id. |
| C24 | Lint / format | ESLint (typescript-eslint, type-aware) + Prettier, dev-only. `npm run lint` joins the must-pass list. Layer rule enforced by an import-boundary rule. `exactOptionalPropertyTypes` stays off. |

## Phase 1: mechanical fixes (no decision needed)

- **C2 (CLI half)** `err` gets an optional `code` (`"no-board"`); `BoardRepository.load` sets it;
  one `loadError(r)` in `cli/context.ts` replaces the four `startsWith("no board")` call sites,
  which also makes `tab bind` list boards only when the board is missing.
- **C3** `Theme` interface with every key the mod uses as required (herdr.d.ts:272-277 documents
  all of them, incl. `working`, `blocked`, `done`); `colors()` is the one cast. All 133 `t.x!` go,
  and the dead `?? fallback` colours go with them.
- **C8** `args.ts`: `pos(a, i)`, `positiveInt(a, i, what)`; `usageError(route)`;
  `findTaskOrThrow(board, id)` in `context.ts`. No more `as [string, string]` / `a.pos[0]!`.
  (`uiController.ts` waits for C23.)
- **C9** Test in `cli.test.ts`: every route's usage appears in `board guide` (one stated
  exception: the two-line `view`). Fix the two drifts (`tab unbind --tab <tab-id-or-name>`,
  `set-summary`). Reorder `ROUTES` to the guide's order.
- **C10** `operations.ts`: `itemError(what, list, taskId, n)` for steps/links/decisions,
  `findQuestion`, `setOptionalLine` (goal/next), `normalizeNewlines`, `trimEnd()`; `editTask`'s
  callback can return extra `Change` fields (no `let qid`); reorder to the banners (boards · tasks
  incl. links · steps · questions · decisions · notes); one quoting style in messages.
- **C13** `STATUS_MARK`, `progressBar`, the CLI's UP NEXT limit move to `cli/presenters/`; one
  shared minimum "3" for `fit.ts` and the CLI; delete unused `TaskSummary` fields (`goal`,
  `links`, `decisions`, `hasNotes`) and their assertions.
- **C15** `resultLine.ts`: `<thing><Verb>` names (`taskRenamed`, `statusSet`, `decisionAdded`,
  `noteAdded`…), grouped in guide order, `plural()` everywhere, no unused `_b`.
- **C16** `HEADER_PX`, `ROW_MIN_H`, `ROW_GAP`, `LIST_BOTTOM_PX` in one module used by `widgets.ts`
  and `logic/fit.ts`; menu height from its item count; `fullView.ts` `PART_INDEX` derived from a
  `{ part, el }` list; `detailRows` returns `{ steps, questions }`.
- **C18** Stale comments and docs: installLib header, build.ts param name, controller headers,
  `SUMMARY_MAX` "at most", `main.ts` 34 px comment, `TAB_ID` comment (remote ids not handled yet),
  trailing-brace comments in `model.ts` → `/** */`, long lines, double blank lines,
  `architecture.md` (UP NEXT fits the height; `logic/` list adds `clamp.ts`, `fit.ts`, `fullTab.ts`;
  one sentence: `herdr-core/` talks to both `hc` and `herdr-app`).
- **C19** Tests mirror `src/`: split `fileLock.test.ts`, `bindingRepository.test.ts`,
  `fixtures/fake-herdr-app.ts`; regroup "review fixes" and `model + migrations` by behaviour; static
  imports in `panelLogic.test.ts`; split the 20-assert test; fake clock instead of real 10 ms
  timeouts; drop unused `helpers.board`; narrow on `kind`. New direct tests (table-driven, after
  C10): `removeStep`, `renameStep`, `removeLink`, `remove/renameQuestion`,
  `rename/removeDecision`, `suggestedFocus`, `validateBindings`, `checkTaskId` (24 chars), `clip`,
  `focusCardPx`.
- **C20 (part)** `installSteps`/`uninstall` become one function per step (`linkMods`,
  `installCli`, `addLayoutBlock`, `bindKey`, `linkSkills`, `removeOldLock`); scripts import
  `appHome` from `storage/paths.ts`.
- **C21** `findLastIndex` in `slot.ts`; no comma expressions; one `addTaskField` migration
  helper; `BindingRepository` takes `dir` + `locked` (and `warn` as an option); one backup-path
  helper; no second repo in `main.ts`'s catch; `boardView(ctx)`/`taskView(ctx, id)` shared by
  `view` and `context`; `NEEDS_REASON` from the domain in the menu; no `clampSel` re-export;
  `answerQuestion` naming in `argv.ts`; one CLI timeout constant; delete the conditional spreads
  (`taskController.ts:11,66`, `main.ts:23`, `cliActions.ts:35`) but **keep** them where stored
  objects are built (`operations.ts` links and decisions) so stored shapes stay identical.
- **C22** `runMigrations(raw, migrations, target): Result<Raw>` (what the synthetic test uses) +
  `migrateBoard(raw)` = run + validate + repair. No unvalidated-board path in production code.

Order inside the phase: C3 before C7; C10 before C19's new tests.

## Phase 2: pure logic out of the mod, with tests

- **C4** `logic/panelState.ts` (with `PanelState`, `newPanelState` moved from `state.ts`):
  `showTask`, `showList` (always closes the picker), `taskGone`, `selectFullTask`; `panelFor(tabId)`
  on the class. Node tests for the transitions.
- **C6** One fold map: `open: Partial<Record<FoldKey, boolean>>` + `OPEN_BY_DEFAULT`, `isOpen`,
  one `Host.toggleFold(key)`; `togglePicker` separate; `Part` → `ScrollTarget`. Replaces
  `doneOpen`/`stepsOpen`/`upNextOpen`/`folded`/`taskOpen` and five toggle methods.
- **C12** `domain/`: `isPlainObject`, `parseBoard(text, expectedId)`, `parseBindings(text)`,
  `BoardListing` + `listingOf`. Storage and the mod keep only I/O. The mod now refuses a file
  whose id doesn't match its name and lists it in `snap.errors` with the CLI's reason (**visible**
  in the board picker).
- **C17** `logic/props.ts`: `parseProps(raw: unknown)` → union on `mode`; `parseGoto`. Overlay
  classes take typed props. Node tests.
- **C11** `herdr-core/`: one `execText` / `execJson` (returns `unknown`, narrowed);
  `herdrTabs.ts` folds into `HerdrApp` (`allTabs()`, `activeTabs()` from one `ls()` parser); one
  `Tab` type. Folder name stays.

## Phase 3: the decided items

- **C1** Create `src/shared/`: move `slot.ts`, `logic/fullTab.ts`, `logic/commands.ts`; add the
  constants (mod id `"taskboard"`, `PANELS_KEY`, `GOTO_KEY`, the "has no board" phrase) and one
  full-view `tab.new` props builder used by `board expand` and the mod's `openFullView`.
  `scripts/build.ts` vendors a list of folders (`domain/`, `shared/`). Update the layer rule in
  `AGENTS.md` and `architecture.md`: "`cli`, `herdr-core`, `mods` may import `domain/` and
  `shared/`; nothing imports `mods/`."
- **C2 (mod half)** The forget queue uses the shared "has no board" phrase; a test runs the real
  `board tab unbind` on an unbound tab and checks the queue counts it as done.
- **C20 (rest)** `installLib.ts` uses the shared `LayoutNode` and constants (no local `Node` type,
  no string literals).
- **C7** In `widgets.ts`: `hint`, `iconButton`, one `foldRow(count?)`, shared `stepRow` /
  `questionRow` with size options used by both the panel and the full view; in `domain/`:
  `isClosed(status)`, one `linkLabel(link)`. The question row shows the id in both views (the full
  view's "click: answered" goes): **visible**.
- **C14** One `STATUS_GLYPH` in `domain/`, used by the CLI and the mod: **visible** (CLI shows
  `○`/`◐` for todo/doing).
- **C23** Routes `panel open`, `panel close`, `panel focus [<task-id>]`, `panel list`; router rule
  for a default verb (bare `board panel` → `open`); `uiController` UI strings move to presenters.
  Guide and `skill/board/SKILL.md` checked (they already name the verbs).
- **C5** After C4/C6: extract `renderPicker`, `renderTaskPage`, `renderList`, `onCommand` from
  `main.ts`.
- **C24** ESLint flat config with typescript-eslint (type-aware, both tsconfigs), import-boundary
  rule for the layers, `no-non-null-assertion` (warn where unavoidable), unused exports/imports;
  Prettier with the repo's current wide print width and `eslint-config-prettier`. One formatting
  commit on its own (no logic). `npm run lint` added to the must-pass list in `AGENTS.md`.

## Verification

Each phase: `npm test`, `npm run typecheck`, `npm run build`, `herdr-app check` on both mods,
and (phase 3) `npm run lint`. Hand checks in Herdr (scripts can't click): panel list/task page,
folds, full view, status menu + reason prompt, `cmd-shift-b`, `board panel focus 3`,
`board panel list`, `board expand`.

## Commits

One commit per phase (C24's formatting pass as its own commit). Ask Gal before each.

## After phase 3: open questions stand out (decided 2026-11-18)

Not a clean-code item; built on C7's shared question row.

- **Task page (panel):** when the task has open questions, QUESTIONS moves up to just before the
  steps (after the summary/description, goal and next; changed 2026-11-18 after a look in Herdr), open by default, header in the warning colour: `⚠ OPEN QUESTIONS (2)`.
  Open questions listed one per line; answered ones fold into `✓ N answered ▸` (like done steps).
  The header can be folded; folded, it stays there as one line. No open questions: QUESTIONS
  stays at the bottom, folded, as today.
- **Full view:** same treatment in the detail column (open questions first, warning colour,
  answered folded).
- **List rows:** DOING, BLOCKED and UP NEXT rows with open questions show a small `?N` in the
  warning colour (the focus card keeps its `⚠ N open questions`).
- **Answering:** a click selects a question; Enter / space marks it answered (both views). No more
  answer-on-click.

Then: the task-id rule (Q1 of the task-id grilling, still open).
