// The current task in the mod's views (Q21): each tab has its own, kept in its binding. The panel
// shows its tab's as CURRENT TASK and tags tasks that are current in other tabs ("◆ <tab>"); the
// full view (whose tab has no binding) marks every tab's ("▶ <tab>"). Pure (no Herdr), so Node
// tests run it.
import type { Bindings, Board } from "../../../domain/model.ts";
import { currentTabsByTask, currentTaskOf } from "../../../domain/boardSummary.ts";

export interface CurrentView {
  /** The tab whose current task `f` and "Set as current task" change: the panel's tab when it is
   *  bound to this board; null otherwise (a full view, or a panel mirroring one). */
  tab: string | null;
  /** That tab's current task (null: none, or a task the board no longer has). */
  current: string | null;
  /** task-id → names of the other tabs whose current task it is. */
  others: Map<string, string[]>;
}

/** What a view for tab `tabId` (null: the full view) shows of `listo`'s current tasks. */
export function currentView(board: Board, bindings: Bindings, tabId: string | null): CurrentView {
  const binding = tabId !== null ? bindings[tabId] : undefined;
  return {
    tab: binding?.board === board.id ? tabId : null,
    current: currentTaskOf(board, binding),
    others: currentTabsByTask(board, bindings, tabId),
  };
}

/** A tab name cut to `max` characters ("…" at the end when cut), for a tag. */
export function shortTabName(name: string, max = TAB_TAG_MAX): string {
  const one = name.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}

/** The longest tab name a tag shows in full. */
export const TAB_TAG_MAX = 18;

/** One tag per tab: `${mark} <short name>` ("◆" in the panel, "▶" in the full view). */
export function tabTags(names: readonly string[] | undefined, mark: "◆" | "▶"): string[] {
  return (names ?? []).map((n) => `${mark} ${shortTabName(n)}`);
}
