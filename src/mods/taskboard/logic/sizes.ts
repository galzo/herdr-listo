// Layout sizes (logical px) shared by the views. Pure, so Node tests can use it.

/** The panel's header bar (title ▾ · done/total · ⤢, or ← back · ⤢). */
export const HEADER_PX = 34;
/** A selectable row's minimum height (rowBox). */
export const ROW_MIN_H = 24;
/** The gap between rows in the panel's scrolling list. */
export const ROW_GAP = 1;
/** The scrolling list's padding above and below its rows. */
export const LIST_PAD_PX = 2;
/** A fold header's top margin ("DOING (2) ▾"). */
export const FOLD_MT = 4;
/** The width of a task-id column at font size `fontPx`, so every valid id fits on one line: the
 *  widest is 4 characters (a capital, two digits, a lowercase letter, e.g. "W99m"), about 3.1em in
 *  the UI font; rounded up. Fixed per font size, so ids and titles line up from row to row. */
export const idColumnPx = (fontPx: number): number => Math.ceil(fontPx * 3.1);
