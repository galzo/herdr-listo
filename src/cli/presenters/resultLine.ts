// The confirmation printed after every WRITE command. It is the only thing an update shows in
// the chat, so it's one short line: what changed, and where things stand now.
//   listo step check 7 5                       → "✓ 7 · step 5 checked (5/6)"
//   listo task set-status 9 blocked --reason x → "⛔ 9 · blocked: x"
//   listo question add 19 "…"                  → "? 19 · q1 added"
// Grouped like `listo guide`: boards · tasks · steps · decisions · questions · notes · tabs.
//   listo tab set-current-task 3               → "▶ task 3 is now this tab's current task"
import { type Board, type Status, type Task, STATUS_GLYPH } from "../../domain/model.ts";
import { boardProgress, linkLabel, nextAction } from "../../domain/boardSummary.ts";
import { plural } from "../../shared/text.ts";

const MAX = 60;
/** Shortens free text so the line stays one short line. */
export function clip(text: string, max = MAX): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}

/** The task the command just changed; the operation succeeded, so it exists. */
function task(b: Board, id: string): Task {
  const t = b.tasks.find((t) => t.id === id);
  if (!t) throw new Error(`task ${id} is gone after changing it`);
  return t;
}
const stepsOf = (t: Task) => `${t.steps.filter((s) => s.done).length}/${t.steps.length}`;
const openOf = (t: Task) => t.questions.filter((q) => !q.answered).length;
const doneOf = (b: Board) => {
  const p = boardProgress(b);
  return `${p.done}/${p.total}`;
};

export const lines = {
  // boards
  boardCreated: (b: Board) => `✓ ${b.id} · board "${b.title}" created`,
  boardArchived: (b: Board, unbound: number) => `✓ ${b.id} · archived${unbound ? ` (${plural(unbound, "tab binding")} removed)` : ""}`,
  boardRenamed: (b: Board) => `✓ ${b.id} · renamed: ${clip(b.title)}`,
  boardSummarySet: (b: Board) => (b.summary ? `✓ ${b.id} · summary: ${clip(b.summary)}` : `✓ ${b.id} · summary cleared`),
  boardDescriptionSet: (b: Board) =>
    b.description
      ? `✓ ${b.id} · description set (${plural(b.description.split("\n").length, "line")}, ${b.description.length} chars)`
      : `✓ ${b.id} · description cleared`,
  boardLinkAdded: (b: Board) => `🔗 ${b.id} · ${linkLabel(b.links.at(-1) ?? { kind: "link" })} added`,
  boardLinkRemoved: (b: Board, n: number) => `✗ ${b.id} · link ${n} removed (${plural(b.links.length, "link")} left)`,

  // tasks
  taskAdded: (b: Board, id: string, after?: string) =>
    `+ ${id} · added: ${clip(task(b, id).title)}${after ? ` (after ${after})` : ""} · ${plural(b.tasks.length, "task")}`,
  taskMoved: (b: Board, id: string, where: string) => `↕ ${id} · moved ${where} (now ${b.tasks.findIndex((t) => t.id === id) + 1}/${b.tasks.length})`,
  taskRenamed: (b: Board, id: string) => `✓ ${id} · renamed: ${clip(task(b, id).title)}`,
  taskIdSet: (oldId: string, id: string, currentIn: number) =>
    `✓ task ${oldId} is now ${id}${currentIn ? ` (still current in ${plural(currentIn, "tab")})` : ""}`,
  statusSet: (b: Board, id: string, s: Status) => {
    const t = task(b, id);
    if (t.reason) return `${STATUS_GLYPH[s]} ${id} · ${s}: ${clip(t.reason)}`;
    return `${STATUS_GLYPH[s]} ${id} · ${s}${s === "done" ? ` (${doneOf(b)} done)` : ""}`;
  },
  summarySet: (b: Board, id: string) => {
    const s = task(b, id).summary;
    return s ? `✓ ${id} · summary: ${clip(s)}` : `✓ ${id} · summary cleared`;
  },
  descriptionSet: (b: Board, id: string) => {
    const d = task(b, id).description;
    if (!d) return `✓ ${id} · description cleared`;
    return `✓ ${id} · description set (${plural(d.split("\n").length, "line")}, ${d.length} chars)`;
  },
  goalSet: (b: Board, id: string) => {
    const g = task(b, id).goal;
    return g ? `✓ ${id} · goal: ${clip(g)}` : `✓ ${id} · goal cleared`;
  },
  nextSet: (b: Board, id: string) => {
    const t = task(b, id);
    if (t.next) return `✓ ${id} · next: ${clip(t.next)}`;
    const n = nextAction(t);
    return `✓ ${id} · next cleared${n ? ` (now step ${n.step}: ${clip(n.text, 40)})` : ""}`;
  },
  linkAdded: (b: Board, id: string) => {
    const t = task(b, id);
    return `🔗 ${id} · ${linkLabel(t.links.at(-1) ?? { kind: "link" })} added`;
  },
  linkRemoved: (b: Board, id: string, n: number) => `✗ ${id} · link ${n} removed (${plural(task(b, id).links.length, "link")} left)`,
  taskRemoved: (b: Board, id: string, currentIn = 0) =>
    `✗ ${id} · removed (${plural(b.tasks.length, "task")} left${currentIn ? `; was current in ${plural(currentIn, "tab")}` : ""})`,

  // steps
  stepAdded: (b: Board, id: string) => {
    const t = task(b, id);
    return `+ ${id} · step ${t.steps.length} added (${stepsOf(t)})`;
  },
  stepChecked: (b: Board, id: string, n: number, done: boolean) =>
    `${done ? "✓" : "☐"} ${id} · step ${n} ${done ? "checked" : "unchecked"} (${stepsOf(task(b, id))})`,
  stepRenamed: (b: Board, id: string, n: number) => `✓ ${id} · step ${n}: ${clip(task(b, id).steps[n - 1]?.text ?? "")}`,
  stepRemoved: (b: Board, id: string, n: number) => `✗ ${id} · step ${n} removed (${stepsOf(task(b, id))})`,

  // decisions
  decisionAdded: (b: Board, id: string, answers?: string) =>
    `✔ ${id} · decision added${answers ? ` (answers ${answers})` : ""} · ${task(b, id).decisions.length} total`,
  decisionRenamed: (b: Board, id: string, n: number) => `✓ ${id} · decision ${n}: ${clip(task(b, id).decisions[n - 1]?.text ?? "")}`,
  decisionRemoved: (b: Board, id: string, n: number) => `✗ ${id} · decision ${n} removed (${task(b, id).decisions.length} left)`,

  // questions
  questionAdded: (id: string, qid: string) => `? ${id} · ${qid} added`,
  questionAnswered: (b: Board, id: string, qid: string) => `✓ ${id} · ${qid} answered (${openOf(task(b, id))} open)`,
  questionRenamed: (b: Board, id: string, qid: string) => `✓ ${id} · ${qid}: ${clip(task(b, id).questions.find((q) => q.id === qid)?.text ?? "")}`,
  questionRemoved: (b: Board, id: string, qid: string) => `✗ ${id} · ${qid} removed (${openOf(task(b, id))} open)`,

  // notes
  noteAdded: (id: string) => `✎ ${id} · note added`,

  // tabs
  tabBound: (tabName: string, boardId: string, was?: string) => `✓ tab "${clip(tabName, 40)}" → ${boardId}${was && was !== boardId ? ` (was ${was})` : ""}`,
  tabUnbound: (tabName: string, was: string) => `✓ tab "${clip(tabName, 40)}" unbound (was ${was})`,
  tabsUnboundFromBoard: (boardId: string, n: number) => `✓ ${plural(n, "tab")} unbound from ${boardId}`,
  /** `tabName`: the --tab it was for; null = this tab. `status`: the task's, so a task that isn't
   *  started yet gets a reminder (being current doesn't change its status). */
  currentTaskSet: (id: string, tabName: string | null, status?: Status) =>
    (tabName === null ? `▶ task ${id} is now this tab's current task` : `▶ task ${id} is now the current task of "${clip(tabName, 40)}"`) +
    (status === "todo" || status === "blocked" ? ` (still ${status}: \`listo task set-status ${id} doing\` when you start it)` : ""),
  currentTaskCleared: (tabName: string | null) => (tabName === null ? "▶ this tab has no current task" : `▶ tab "${clip(tabName, 40)}" has no current task`),
};
