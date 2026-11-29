// What the views need from the mod (implemented by main.ts). The state itself and its changes are
// in logic/panelState.ts.
import type { Context } from "gpui-kit";
import type { Board, Link, Status } from "../../domain/model.ts";
import type { CurrentView } from "./logic/currentTask.ts";
import type { Snapshot } from "./boardFiles.ts";
import type { FoldKey, PanelState } from "./logic/panelState.ts";
import type { ScrollTarget } from "../../shared/fullTab.ts";
import type { Theme } from "./widgets.ts";

export interface Host {
  readonly t: Theme;
  readonly snap: Snapshot;
  readonly state: PanelState;
  /** Selects the row with this key (mouse) and redraws. */
  select(key: string, cx: Context): void;
  openTask(id: string, cx: Context): void;
  back(cx: Context): void;
  /** Whether `key` is unfolded, in this view (the panel of the shown tab, or the full view). */
  isOpen(key: FoldKey): boolean;
  toggleFold(key: FoldKey, cx: Context): void;
  /** Shows or hides the ▾ board picker. */
  togglePicker(cx: Context): void;
  openFull(boardId: string, task: string | null, part?: ScrollTarget): void;
  /** This view's current tasks of `listo` (Q21): the panel's tab's, and the other tabs'. */
  current(board: Board): CurrentView;
  openMenu(boardId: string, task: string): void;
  openLink(link: Link, cx: Context): void;
  setStatus(boardId: string, task: string, status: Status): void;
}
