// What a copy of the mod is given (Herdr's props(), untyped), and the shared "goto" value the
// full view reads, checked and typed. Pure (no Herdr), so Node tests run it.
import { type Status, isPlainObject, isStatus } from "../../../domain/model.ts";
import { SCROLL_TARGETS, type ScrollTarget } from "../../../shared/fullTab.ts";

/** The compact panel (no mode, or one we don't know). */
export interface PanelProps {
  mode: "panel";
}

/** The full-view tab: { mode: "full", board, task?, part? }. */
export interface FullProps {
  mode: "full";
  board: string | null;
  task: string | null;
  part: ScrollTarget | null;
}

/** The right-click status menu (a popup): { mode: "menu", board, title?, task, tab?, overlay }. */
export interface MenuProps {
  mode: "menu";
  overlay: string;
  board: string;
  /** The board's title, for the full view's tab name; the board id when not given. */
  title: string;
  task: string;
  /** The bound tab whose current task "Set as current task" sets; null (the full view, or a panel
   *  with no binding to this board): the menu has no such item. */
  tab: string | null;
}

/** The Blocked…/Drop… reason prompt (a dialog): { mode: "reason", board, task, status, overlay }. */
export interface ReasonProps {
  mode: "reason";
  overlay: string;
  board: string;
  task: string;
  status: Status;
}

/** A menu or reason overlay whose props are missing something: it closes itself. */
export interface InvalidOverlayProps {
  mode: "invalid";
  overlay: string | null;
}

export type ModProps = PanelProps | FullProps | MenuProps | ReasonProps | InvalidOverlayProps;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function isScrollTarget(v: unknown): v is ScrollTarget {
  return typeof v === "string" && (SCROLL_TARGETS as readonly string[]).includes(v);
}

export function parseProps(raw: unknown): ModProps {
  const p: Record<string, unknown> = isPlainObject(raw) ? raw : {};
  const overlay = str(p.overlay);
  const board = str(p.board);
  const task = str(p.task);
  switch (p.mode) {
    case "full":
      return { mode: "full", board, task, part: isScrollTarget(p.part) ? p.part : null };
    case "menu":
      if (overlay === null || board === null || task === null) return { mode: "invalid", overlay };
      return { mode: "menu", overlay, board, title: str(p.title) ?? board, task, tab: str(p.tab) };
    case "reason": {
      const status = str(p.status);
      if (overlay === null || board === null || task === null || status === null || !isStatus(status)) return { mode: "invalid", overlay };
      return { mode: "reason", overlay, board, task, status };
    }
    default:
      return { mode: "panel" };
  }
}

/** Shared GOTO_KEY (shared/names.ts): tells an open full-view tab which task/part to show. `n` (a time) tells a new
 *  request from one already handled. */
export interface Goto {
  board: string;
  task: string | null;
  part: ScrollTarget | null;
  n: number;
}

export function parseGoto(raw: unknown): Goto | null {
  if (!isPlainObject(raw)) return null;
  const board = str(raw.board);
  if (board === null || typeof raw.n !== "number") return null;
  return { board, task: str(raw.task), part: isScrollTarget(raw.part) ? raw.part : null, n: raw.n };
}
