// Keyboard-list helpers. Pure (no Herdr imports), so Node tests can run them.

export interface SelectableRow {
  selectable: boolean;
}

/** Moves a selection index to the next selectable row in `dir` (no wrap at either end). */
export function moveSel(rows: SelectableRow[], sel: number, dir: 1 | -1): number {
  for (let i = sel + dir; i >= 0 && i < rows.length; i += dir) if (rows[i]?.selectable) return i;
  return sel;
}

/** A valid selection: `sel` if selectable, else the first selectable row (or 0). */
export function clampSel(rows: SelectableRow[], sel: number): number {
  if (rows[sel]?.selectable) return sel;
  const i = rows.findIndex((r) => r.selectable);
  return i < 0 ? 0 : i;
}

/** J/K: the previous/next task id in list order, stopping at the ends; from nothing, the first/last. */
export function neighbourTask(ids: string[], from: string | null, dir: 1 | -1): string | null {
  if (ids.length === 0) return null;
  const i = from === null ? -1 : ids.indexOf(from);
  const j = i < 0 ? (dir === 1 ? 0 : ids.length - 1) : Math.min(ids.length - 1, Math.max(0, i + dir));
  return ids[j] ?? null;
}
