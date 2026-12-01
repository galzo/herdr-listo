// Clamping a long markdown text for the narrow panel. Pure, so Node tests run it.

/** The first `maxLines` lines (and at most `maxChars`), cut at a line end where possible. */
export function clampMarkdown(text: string, maxLines = 6, maxChars = 600): { text: string; clamped: boolean } {
  const lines = text.split("\n");
  let out = lines.slice(0, maxLines).join("\n");
  if (out.length > maxChars) {
    const cut = out.lastIndexOf("\n", maxChars);
    out = out.slice(0, cut > maxChars / 2 ? cut : maxChars).trimEnd() + "…";
  }
  const clamped = out.length < text.length;
  return { text: clamped && !out.endsWith("…") ? `${out.trimEnd()}\n\n…` : out, clamped };
}

/** What a description area shows: the summary by default, the full description when opened.
 *  Without a summary, the description's first lines stand in for it. `toggle`: whether there's
 *  more to show (so a "full ▾" / "short ▴" control is needed). */
export function descriptionView(summary: string, description: string, open: boolean): { text: string; toggle: boolean } {
  const s = summary.trim();
  const d = description.trim();
  if (!s && !d) return { text: "", toggle: false };
  if (s) return d ? { text: open ? d : s, toggle: true } : { text: s, toggle: false };
  const c = clampMarkdown(d);
  return { text: open ? d : c.text, toggle: c.clamped };
}

/** About two lines of the panel's text (it's ~368px wide). */
export const PANEL_TWO_LINES = 110;

/** `text` on one line, cut at a word to at most `max` chars with "…". */
export function clampChars(text: string, max: number): { text: string; clamped: boolean } {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return { text: one, clamped: false };
  const cut = one.lastIndexOf(" ", max - 1);
  return { text: `${one.slice(0, cut > max / 2 ? cut : max - 1).trimEnd()}…`, clamped: true };
}

/** The board's description area in the panel (Q23): the summary cut to about two lines, or, open,
 *  the long description (the whole summary when there's none). Without a summary, the
 *  description's start stands in for it. `toggle`: whether "full ▾" / "short ▴" is needed. */
export function boardDescriptionView(summary: string, description: string, open: boolean): { text: string; toggle: boolean } {
  const s = summary.trim();
  const d = description.trim();
  const short = clampChars(s || d, PANEL_TWO_LINES);
  const toggle = short.clamped || (s !== "" && d !== "");
  if (!toggle) return { text: short.text, toggle: false };
  return { text: open ? d || s : short.text, toggle: true };
}
