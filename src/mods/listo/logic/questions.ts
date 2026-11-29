// Where a task's questions go and how they read. While any is open, QUESTIONS moves up to just
// before the steps (after the description, goal and next; panel page and full view), open by default, open ones first and answered ones folded;
// with none open it stays at the bottom, folded, as before. Pure, so Node tests run it.
import type { FoldKey } from "./panelState.ts";

interface Answerable {
  answered: boolean;
}

export const openCount = (qs: readonly Answerable[]): number => qs.filter((q) => !q.answered).length;

/** The QUESTIONS header's fold: "openQuestions" (open by default) while any question is open, else
 *  "questions" (folded by default). Two keys, so folding one never affects the other. */
export const questionsFold = (qs: readonly Answerable[]): FoldKey => (openCount(qs) > 0 ? "openQuestions" : "questions");

/** `parts` with `questions` moved to just before the first part `isAnchor` accepts (the steps)
 *  while any question is open; unchanged otherwise. No anchor: at the end of the others. */
export function placeQuestions<P>(parts: readonly P[], questions: P, open: number, isAnchor: (p: P) => boolean): P[] {
  if (open === 0) return [...parts];
  const rest = parts.filter((p) => p !== questions);
  const at = rest.findIndex(isAnchor);
  return at < 0 ? [...rest, questions] : [...rest.slice(0, at), questions, ...rest.slice(at)];
}

/** The open questions, then the answered ones (shown under "✓ N answered" only when that's open). */
export function splitQuestions<Q extends Answerable>(qs: readonly Q[]): { open: Q[]; answered: Q[] } {
  return { open: qs.filter((q) => !q.answered), answered: qs.filter((q) => q.answered) };
}

/** The small `?N` at the end of a DOING / BLOCKED / UP NEXT row; null when nothing is open. */
export const questionBadge = (open: number): string | null => (open > 0 ? `?${open}` : null);
