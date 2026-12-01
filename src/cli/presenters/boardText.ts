// Text for `listo view` (like the compact panel), `listo view --all` (every task) and
// `listo view <task-id>` (every field).
// Uses boardSummary, so it agrees with the panel and the full view. The current task is per tab
// (Q21): CURRENT TASK is the current task of the tab the command runs in (when that tab is bound to
// this board); other tabs' current tasks are tagged "◆ <tab name>" on their lines.
import { type Board, type Bindings, type Link, type Task, isClosed } from "../../domain/model.ts";
import {
  currentTabsByTask,
  currentTaskOf,
  linkLabel,
  sectionCut,
  summarizeBoard,
  nextAction,
  suggestedNext,
  type TaskSummary,
} from "../../domain/boardSummary.ts";
import { plural } from "../../shared/text.ts";
import { clip } from "./resultLine.ts";

/** A text progress bar, e.g. "▰▰▰▰▱▱" for 4 of 6. Width is capped so it fits a narrow terminal. */
export function progressBar(done: number, total: number, width = 6): string {
  if (total <= 0) return "";
  const cells = Math.min(width, total);
  const filled = Math.round((done / total) * cells);
  return "▰".repeat(filled) + "▱".repeat(cells - filled);
}

/** "  ◆ <tab>" for each other tab whose current task `id` is ("" for none). */
type Tags = (id: string) => string;
function tagsFor(board: Board, bindings: Bindings, tabId: string | null): Tags {
  const others = currentTabsByTask(board, bindings, tabId);
  return (id) => (others.get(id) ?? []).map((name) => `  ◆ ${clip(name, 24)}`).join("");
}

/** A section's lines: every task with `all`, else cut like the panel (sectionCut), the last shown
 *  line ending in "+N more (listo view --all)". */
function section(label: string, tasks: TaskSummary[], toLine: (t: TaskSummary) => string, all: boolean): string[] {
  if (!tasks.length) return [];
  const shown = all ? tasks.length : sectionCut(tasks.length);
  const more = tasks.length - shown;
  const lines = tasks.slice(0, shown).map(toLine);
  if (more) lines[lines.length - 1] += `   +${more} more (listo view --all)`;
  return [label, ...lines];
}

/** "epic ENG-400 <https://…>": a link with both a key and a url shows both. */
const linkText = (l: Link): string => (l.key && l.url ? `${linkLabel(l)} <${l.url}>` : linkLabel(l));

/** The board's own summary and numbered links under the title (Q23); its long description too
 *  with `all`. Nothing for a board without them. */
function boardHeader(board: Board, all: boolean): string[] {
  const out = board.summary.trim() ? board.summary.split("\n").map((l) => `  ${l}`) : [];
  if (board.links.length) out.push(`  links: ${board.links.map((l, i) => `${i + 1} ${linkText(l)}`).join(" · ")}`);
  if (all && board.description.trim()) out.push("DESCRIPTION", ...board.description.split("\n").map((l) => `  ${l}`));
  return out;
}

/** `listo view`: like the panel. `all` (`listo view --all`): no section is cut, and DONE and
 *  DROPPED list their tasks in full instead of their ids. `tabId`: the tab the command runs in;
 *  CURRENT TASK shows only when that tab is bound to this board. */
export function boardText(board: Board, bindings: Bindings = {}, all = false, tabId: string | null = null): string {
  const binding = tabId !== null ? bindings[tabId] : undefined;
  const s = summarizeBoard(board, currentTaskOf(board, binding));
  const tags = tagsFor(board, bindings, tabId);
  const line = (t: TaskSummary, extra = "") => `  ${t.id} ${t.title}${extra}${tags(t.id)}`;
  const withReason = (t: TaskSummary) => line(t, t.reason ? ` · ${t.reason}` : "");
  const out: string[] = [`${s.title} (${s.id})  ${s.done}/${s.total} done`, ...boardHeader(board, all)];
  if (s.current) {
    const f = s.current;
    const prog = f.stepsTotal ? `   ${progressBar(f.stepsDone, f.stepsTotal)} ${f.stepsDone}/${f.stepsTotal}` : "";
    out.push("CURRENT TASK", `▶ ${f.id} ${f.title} [${f.status}]${prog}${tags(f.id)}`);
    if (f.status === "blocked" && f.reason) out.push(`  blocked: ${f.reason}`);
    if (isClosed(f.status)) {
      const next = suggestedNext(s);
      out.push(`  ${f.status}: listo tab set-current-task ${next ?? "<task-id>"} (or listo tab clear-current-task)`);
    }
    if (f.next) out.push(`  next: ${f.next.text}`);
    if (f.openQuestions) out.push(`  ⚠ ${plural(f.openQuestions, "open question")}`);
  } else if (binding?.board === board.id) {
    out.push("CURRENT TASK", "  (none: listo tab set-current-task <task-id>)");
  }
  out.push(...section("DOING", s.doing, (t) => line(t), all));
  out.push(...section("BLOCKED", s.blocked, withReason, all));
  out.push(...section("UP NEXT", s.upNext, (t) => line(t), all));
  if (all) {
    if (s.doneTasks.length) out.push(`DONE (${s.doneTasks.length})`, ...s.doneTasks.map((t) => line(t)));
    if (s.dropped.length) out.push(`DROPPED (${s.dropped.length})`, ...s.dropped.map(withReason));
  } else {
    if (s.doneTasks.length) out.push(`DONE (${s.doneTasks.length}): ${s.doneTasks.map((t) => t.id).join(", ")}`);
    if (s.dropped.length) out.push(`DROPPED (${s.dropped.length}): ${s.dropped.map((t) => t.id).join(", ")}`);
  }
  const tabs = Object.values(bindings)
    .filter((b) => b.board === board.id)
    .map((b) => b.tab_name);
  if (tabs.length) out.push(`tabs: ${tabs.join(", ")}`);
  return out.join("\n");
}

/** `listo view <task-id>`. "▶ current" when it is the current task of the tab the command runs in
 *  (`tabId`), "◆ <tab>" for each other tab whose current task it is. */
export function taskText(board: Board, t: Task, bindings: Bindings = {}, tabId: string | null = null): string {
  const mine = currentTaskOf(board, tabId !== null ? bindings[tabId] : undefined) === t.id;
  const out: string[] = [`${t.id} · ${t.title}  [${t.status}]${mine ? "  ▶ current" : ""}${tagsFor(board, bindings, tabId)(t.id)}`];
  if (t.reason) out.push(`reason: ${t.reason}`);
  if (t.links.length) {
    out.push("LINKS");
    t.links.forEach((l, i) => out.push(`  ${i + 1} ${linkText(l)}`));
  }
  if (t.summary.trim()) out.push("SUMMARY", ...t.summary.split("\n").map((l) => `  ${l}`));
  if (t.description.trim()) out.push("DESCRIPTION", ...t.description.split("\n").map((l) => `  ${l}`));
  if (t.goal) out.push(`goal: ${t.goal}`);
  const n = nextAction(t);
  if (n) out.push(`next: ${n.text}${n.step ? ` (step ${n.step})` : ""}`);
  if (t.steps.length) {
    const done = t.steps.filter((s) => s.done).length;
    out.push(`STEPS ${progressBar(done, t.steps.length)} ${done}/${t.steps.length}`);
    t.steps.forEach((s, i) => out.push(`  ${i + 1} ${s.done ? "☑" : "☐"} ${s.text}${n?.step === i + 1 ? "   ◀ next" : ""}`));
  }
  if (t.questions.length) {
    out.push("QUESTIONS");
    for (const q of t.questions) out.push(`  ${q.id} ${q.answered ? "✓" : "?"} ${q.text}${q.answered ? " (answered)" : ""}`);
  }
  if (t.decisions.length) {
    out.push("DECISIONS");
    t.decisions.forEach((d, i) => out.push(`  ${i + 1} ${d.date} · ${d.text}${d.questionId ? ` (answers ${d.questionId})` : ""}`));
  }
  if (t.notes.trim()) out.push("NOTES", ...t.notes.split("\n").map((l) => `  ${l}`));
  return out.join("\n");
}
