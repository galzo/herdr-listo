// What the panel and the full view remember between renders, and every change to it: which page,
// which task, the selection, and what's folded. Pure (no Herdr), so Node tests run it.

// ── folds ───────────────────────────────────────────────────────────────────

/** Everything that folds, in the panel and in the full view.
 *  Panel list:  current, doing, blocked, next (sections); doingAll, blockedAll, upNextAll (a
 *               section spread out past its first 10 by "N more (show all)"); done (DONE).
 *  Task page:   doneSteps ("✓ N done"); description (long instead of the summary); questions
 *               (QUESTIONS at the bottom, no question open) or openQuestions (⚠ OPEN QUESTIONS at
 *               the top, see logic/questions.ts); answeredQuestions ("✓ N answered" under it);
 *               decisions, notes.
 *  Board top:   boardDescription (the board's long description; panel and full view, Q23).
 *  Full view:   done (its DONE list); description; answeredQuestions. */
export type FoldKey =
  | "current"
  | "doing"
  | "blocked"
  | "next"
  | "doingAll"
  | "blockedAll"
  | "upNextAll"
  | "done"
  | "doneSteps"
  | "description"
  | "questions"
  | "openQuestions"
  | "answeredQuestions"
  | "decisions"
  | "notes"
  | "boardDescription";

/** The panel's foldable sections (besides DONE). */
export type Section = "current" | "doing" | "blocked" | "next";

/** How each starts: the sections and ⚠ OPEN QUESTIONS open, everything else closed. */
export const OPEN_BY_DEFAULT: Record<FoldKey, boolean> = {
  current: true,
  doing: true,
  blocked: true,
  next: true,
  doingAll: false,
  blockedAll: false,
  upNextAll: false,
  done: false,
  doneSteps: false,
  description: false,
  questions: false,
  openQuestions: true,
  answeredQuestions: false,
  decisions: false,
  notes: false,
  boardDescription: false,
};

/** The folds that belong to one task: they start over when another task is shown. */
export const TASK_FOLDS: readonly FoldKey[] = ["doneSteps", "description", "questions", "openQuestions", "answeredQuestions", "decisions", "notes"];

/** Only what the user changed; the rest is OPEN_BY_DEFAULT. */
export type Folds = Partial<Record<FoldKey, boolean>>;

export const isOpen = (open: Folds, key: FoldKey): boolean => open[key] ?? OPEN_BY_DEFAULT[key];

export function toggleFold(open: Folds, key: FoldKey): void {
  open[key] = !isOpen(open, key);
}

function resetTaskFolds(open: Folds): void {
  for (const k of TASK_FOLDS) delete open[k];
}

// ── the panel (one per Herdr tab) ───────────────────────────────────────────

export interface PanelState {
  page: "list" | "task";
  task: string | null;
  sel: number;
  /** The ▾ board picker is showing in place of the page. */
  pickerOpen: boolean;
  open: Folds;
  /** After ← back: the task row to select once the list is drawn again. */
  reselect: string | null;
}

export const newPanelState = (): PanelState => ({ page: "list", task: null, sel: 0, pickerOpen: false, open: {}, reselect: null });

/** Opens a task's page (its folds start over). */
export function showTask(s: PanelState, id: string): void {
  s.page = "task";
  s.task = id;
  s.sel = 0;
  s.pickerOpen = false;
  resetTaskFolds(s.open);
}

/** Back to the list, with the task that was open selected once the list is drawn. */
export function showList(s: PanelState): void {
  s.page = "list";
  s.sel = -1;
  s.reselect = s.task;
  s.pickerOpen = false;
}

/** The open task was removed: back to the top of the list. */
export function taskGone(s: PanelState): void {
  s.page = "list";
  s.task = null;
  s.sel = 0;
}

/** ← / Esc: closes the picker if it's open, else leaves a task's page. */
export function goBack(s: PanelState): void {
  if (s.pickerOpen) closePicker(s);
  else if (s.page === "task") showList(s);
}

export function togglePicker(s: PanelState): void {
  s.pickerOpen = !s.pickerOpen;
  s.sel = 0;
}

export function closePicker(s: PanelState): void {
  s.pickerOpen = false;
}

// ── the full view ───────────────────────────────────────────────────────────

export interface FullState {
  task: string | null;
  sel: number;
  open: Folds;
}

export const newFullState = (task: string | null = null): FullState => ({ task, sel: 0, open: {} });

/** Shows `id` in the detail column, from the top (its folds start over). */
export function selectFullTask(full: FullState, id: string): void {
  full.task = id;
  full.sel = 0;
  resetTaskFolds(full.open);
}
