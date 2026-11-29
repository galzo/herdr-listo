// The full-view tab. A full view opens as its own Herdr tab named "Listo · <title>" whose only pane
// is the listo mod (props.mode "full"); that tab has no binding, so the panel "mirrors" it: it
// shows the board the tab is the full view of. `listo expand` and the mod's ⤢ open it the same way
// (fullViewTab). Pure.
import { MOD_ID } from "./names.ts";

export const FULL_TAB_PREFIX = "Listo · ";

/** The parts of a task the full view can scroll to. */
export const SCROLL_TARGETS = ["steps", "questions", "decisions", "notes"] as const;
export type ScrollTarget = (typeof SCROLL_TARGETS)[number];

export const fullTabName = (title: string): string => `${FULL_TAB_PREFIX}${title}`;

/** The board a tab is the full view of, or null. `hasBoardPane`: the tab has a listo mod pane. */
export function fullViewBoard(tabName: string, hasBoardPane: boolean, boards: { id: string; title: string }[]): string | null {
  if (!hasBoardPane || !tabName.startsWith(FULL_TAB_PREFIX)) return null;
  const title = tabName.slice(FULL_TAB_PREFIX.length);
  return boards.find((b) => b.title === title)?.id ?? null;
}

/** The `tab.new` arguments that open `listo`'s full view, on `task` (and scrolled to `part`) if
 *  given. Absent fields are left out; the mod reads a missing one as null. */
export function fullViewTab(board: { id: string; title: string }, task?: string | null, part?: ScrollTarget | null) {
  const props: { mode: "full"; board: string; task?: string; part?: ScrollTarget } = { mode: "full", board: board.id };
  if (task) props.task = task;
  if (part) props.part = part;
  return { name: fullTabName(board.title), mod: MOD_ID, props };
}
