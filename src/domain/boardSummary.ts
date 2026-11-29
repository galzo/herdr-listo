// What the views show, computed from a board (and, for the current task, the tab bindings). Used by
// the panel, the full view and `listo view`, so all three agree. Pure: no fs, no Node, no Herdr.
import { type Bindings, type Binding, type Board, type Link, type Status, type Task, isClosed } from "./model.ts";

/** The compact views (the panel, `listo view`) list at most this many tasks per section (DOING,
 *  BLOCKED, UP NEXT) before "N more". */
export const SECTION_LIMIT = 10;

/** How many of a section's `n` tasks the compact views show before "N more": all of them while
 *  n ≤ limit + 1 (a "1 more" row would only take the place of the one task it hides), else `limit`. */
export function sectionCut(n: number, limit = SECTION_LIMIT): number {
  return n <= limit + 1 ? n : limit;
}

export interface NextAction {
  text: string;
  /** 1-based step number when the action is the first unchecked step; null for a `next` override. */
  step: number | null;
}

export interface TaskSummary {
  id: string;
  title: string;
  status: Status;
  reason: string | null;
  next: NextAction | null;
  stepsDone: number;
  stepsTotal: number;
  openQuestions: number;
  /** It is the current task of the tab the view is for. */
  isCurrent: boolean;
}

export interface BoardSummary {
  id: string;
  title: string;
  /** Done tasks / all tasks except dropped ones (the header's "7/21"). */
  done: number;
  total: number;
  /** The current task of the tab the view is for (Q21); it is not repeated in the groups below. */
  current: TaskSummary | null;
  doing: TaskSummary[];
  blocked: TaskSummary[];
  /** Every todo task in list order; compact views cut it with sectionCut, like DOING and BLOCKED. */
  upNext: TaskSummary[];
  doneTasks: TaskSummary[];
  dropped: TaskSummary[];
}

/** The very next action: the task's `next` override, else its first unchecked step. */
export function nextAction(task: Task): NextAction | null {
  if (task.next) return { text: task.next, step: null };
  const i = task.steps.findIndex((s) => !s.done);
  const step = task.steps[i];
  return step ? { text: step.text, step: i + 1 } : null;
}

export function summarizeTask(task: Task, currentTaskId: string | null = null): TaskSummary {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    reason: task.reason,
    next: nextAction(task),
    stepsDone: task.steps.filter((s) => s.done).length,
    stepsTotal: task.steps.length,
    openQuestions: task.questions.filter((q) => !q.answered).length,
    isCurrent: task.id === currentTaskId,
  };
}

/** Done tasks / all tasks except dropped ones (the "7/21" every view shows). */
export function boardProgress(board: Board): { done: number; total: number } {
  return {
    done: board.tasks.filter((t) => t.status === "done").length,
    total: board.tasks.filter((t) => t.status !== "dropped").length,
  };
}

/** When the current task is done or dropped: the task to suggest next (first doing, else first todo). */
export function suggestedNext(s: BoardSummary): string | null {
  if (!s.current || !isClosed(s.current.status)) return null;
  return s.doing[0]?.id ?? s.upNext[0]?.id ?? null;
}

/** How a link reads. "full" (the CLI, the full view): its kind, then its key, or without a key its
 *  url ("ticket sc-1", "pr https://…"). "short" (the panel's card): its key, else its kind. */
export function linkLabel(l: Link, style: "full" | "short" = "full"): string {
  if (style === "short") return l.key ?? l.kind;
  return [l.kind, l.key || l.url].filter(Boolean).join(" ");
}

/** `currentTaskId`: the current task of the tab the view is for (currentTaskOf), or null (no tab,
 *  or none set); a task-id the board doesn't have is the same as null. */
export function summarizeBoard(board: Board, currentTaskId: string | null = null): BoardSummary {
  const all = board.tasks.map((t) => summarizeTask(t, currentTaskId));
  const progress = boardProgress(board);
  const current = all.find((t) => t.isCurrent) ?? null;
  const rest = all.filter((t) => !t.isCurrent);
  const by = (s: Status) => rest.filter((t) => t.status === s);
  return {
    id: board.id,
    title: board.title,
    done: progress.done,
    total: progress.total,
    current,
    doing: by("doing"),
    blocked: by("blocked"),
    upNext: by("todo"),
    doneTasks: by("done"),
    dropped: by("dropped"),
  };
}

// ── the current task of each tab (Q21) ──────────────────────────────────────

/** The current task of the tab bound by `binding`, on `listo`: null when the binding is for another
 *  board, sets none, or names a task the board no longer has (dangling reads as none everywhere). */
export function currentTaskOf(board: Board, binding: Binding | null | undefined): string | null {
  const id = binding?.board === board.id ? binding.current_task_id : null;
  return id !== null && board.tasks.some((t) => t.id === id) ? id : null;
}

/** Which tabs have which task of `listo` as their current task: task-id → tab names, in bindings
 *  order. `exceptTab`: leave that tab out (the one the view is for, shown by its own card). */
export function currentTabsByTask(board: Board, bindings: Bindings, exceptTab: string | null = null): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [tab, b] of Object.entries(bindings)) {
    if (tab === exceptTab) continue;
    const id = currentTaskOf(board, b);
    if (id !== null) out.set(id, [...(out.get(id) ?? []), b.tab_name]);
  }
  return out;
}
