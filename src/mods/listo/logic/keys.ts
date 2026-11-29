// j/k move · Enter open · Esc/h back · J/K previous/next task · f set as current task · space check the
// selected step · o open the full view. Pure (generic over the event context), so Node tests run it.
import { moveSel } from "./rows.ts";

export interface KeyRow<C> {
  selectable: boolean;
  /** Enter / click. */
  enter?: (cx: C) => void;
  /** Space (check a step). */
  space?: (cx: C) => void;
}

export interface Nav<C> {
  rows: KeyRow<C>[];
  sel: number;
  setSel(i: number): void;
  back?(cx: C): void;
  /** J / K. */
  stepTask?(dir: 1 | -1, cx: C): void;
  /** f: make the selected row's task (or the open task) this tab's current task. Absent where the
   *  view has no bound tab (the full view), so f does nothing there. */
  focusTask?(): void;
  /** o */
  openFull?(): void;
}

/** Handles one key (by its chord, e.g. "shift-j"); returns true when it did something. */
export function handleKey<C>(e: { keystroke: string }, nav: Nav<C>, cx: C): boolean {
  const row = nav.rows[nav.sel];
  switch (e.keystroke) {
    case "j":
    case "down":
      nav.setSel(moveSel(nav.rows, nav.sel, 1));
      return true;
    case "k":
    case "up":
      nav.setSel(moveSel(nav.rows, nav.sel, -1));
      return true;
    case "enter":
      if (!row?.enter) return false;
      row.enter(cx);
      return true;
    case "space":
      if (!row?.space) return false;
      row.space(cx);
      return true;
    case "escape":
    case "h":
    case "left":
      if (!nav.back) return false;
      nav.back(cx);
      return true;
    case "shift-j":
      if (!nav.stepTask) return false;
      nav.stepTask(1, cx);
      return true;
    case "shift-k":
      if (!nav.stepTask) return false;
      nav.stepTask(-1, cx);
      return true;
    case "f":
      if (!nav.focusTask) return false;
      nav.focusTask();
      return true;
    case "o":
      if (!nav.openFull) return false;
      nav.openFull();
      return true;
    default:
      return false;
  }
}
