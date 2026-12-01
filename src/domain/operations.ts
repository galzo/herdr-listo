// One pure function per change: (board, args) → new board or a one-line error.
// The input board is never mutated. Pure: no fs, no Node, no Herdr.
// Order: boards · tasks (incl. links) · steps · questions · decisions · notes.
import {
  type Bindings,
  type Board,
  type Link,
  type Question,
  type Result,
  type Status,
  type Task,
  NEEDS_REASON,
  checkLine,
  checkMarkdown,
  checkTaskId,
  emptyTask,
  err,
  highestTaskNumber,
  isQuestionId,
  noTaskError,
  ok,
} from "./model.ts";

/** What a change produced: the new board, plus the id it created or touched when useful. */
export interface Change {
  board: Board;
  taskId?: string;
  questionId?: string;
}

type Op = Result<Change>;

const clone = (b: Board): Board => JSON.parse(JSON.stringify(b)) as Board;

function findTask(board: Board, id: string): Task | undefined {
  return board.tasks.find((t) => t.id === id);
}

const noTask = (id: string): Op => err(noTaskError(id));

/** Applies `fn` to a copy of the task `id`. `fn` returns an error string, or nothing, or more
 *  fields for the Change (e.g. the question id it created). */
function editTask(board: Board, id: string, fn: (t: Task, b: Board) => string | void | Omit<Change, "board" | "taskId">): Op {
  const b = clone(board);
  const t = findTask(b, id);
  if (!t) return noTask(id);
  const r = fn(t, b);
  if (typeof r === "string") return err(r);
  return ok({ board: b, taskId: id, ...r });
}

/** The error for a 1-based item number `n` (step, link, decision) outside `list`, or null. */
function itemError(what: string, list: readonly unknown[], taskId: string, n: number): string | null {
  if (Number.isInteger(n) && n >= 1 && n <= list.length) return null;
  return list.length === 0 ? `task "${taskId}" has no ${what}s` : `no ${what} ${n} in task "${taskId}" (it has 1–${list.length})`;
}

/** Item n (1-based) of `list`, or the error saying it isn't there. */
function findItem<T extends object>(what: string, list: T[], taskId: string, n: number): T | string {
  const item = n >= 1 ? list[n - 1] : undefined;
  return item ?? itemError(what, list, taskId, n) ?? `no ${what} ${n} in task "${taskId}"`;
}

/** Question `questionId` of task `t`, or the error saying it isn't there. */
function findQuestion(t: Task, taskId: string, questionId: string): Question | string {
  return t.questions.find((q) => q.id === questionId) ?? `no question "${questionId}" in task "${taskId}"`;
}

/** CRLF and CR → LF. */
const normalizeNewlines = (text: string): string => text.replace(/\r\n?/g, "\n");

// ── boards ──────────────────────────────────────────────────────────────────

export function renameBoard(board: Board, title: string): Op {
  const e = checkLine("title", title);
  if (e) return err(e);
  const b = clone(board);
  b.title = title.trim();
  return ok({ board: b });
}

/** Sets the board's summary (its short description, like a task's; Q23); "" clears it. */
export function setBoardSummary(board: Board, markdown: string): Op {
  const text = summaryText(markdown);
  if (!text.ok) return text;
  return ok({ board: { ...clone(board), summary: text.value } });
}

/** Sets the board's long description (markdown); "" clears it. */
export function setBoardDescription(board: Board, markdown: string): Op {
  const text = descriptionText(markdown);
  if (!text.ok) return text;
  return ok({ board: { ...clone(board), description: text.value } });
}

/** Adds a link to the board itself (e.g. its epic); same rules as a task's links. */
export function addBoardLink(board: Board, link: { kind: string; key?: string; url?: string }): Op {
  const l = makeLink(link);
  if (!l.ok) return l;
  const b = clone(board);
  b.links.push(l.value);
  return ok({ board: b });
}

/** Removes the board's link n (1-based, in the order `listo view` lists them). */
export function removeBoardLink(board: Board, n: number): Op {
  if (!Number.isInteger(n) || n < 1 || n > board.links.length)
    return err(board.links.length === 0 ? `board "${board.id}" has no links` : `no link ${n} on board "${board.id}" (it has 1–${board.links.length})`);
  const b = clone(board);
  b.links.splice(n - 1, 1);
  return ok({ board: b });
}

// ── tasks ───────────────────────────────────────────────────────────────────

/** The next free numeric task-id: one more than the biggest leading number in use ("4a" counts as 4). */
export function nextTaskId(board: Board): string {
  let n = highestTaskNumber(board.tasks.map((t) => t.id)) + 1;
  while (findTask(board, String(n))) n++;
  return String(n);
}

export function addTask(board: Board, args: { id?: string; title: string; after?: string }): Op {
  const id = args.id ?? nextTaskId(board);
  const idErr = checkTaskId(id);
  if (idErr) return err(idErr);
  if (findTask(board, id)) return err(`task "${id}" already exists`);
  const tErr = checkLine("title", args.title);
  if (tErr) return err(tErr);
  const b = clone(board);
  const task = emptyTask(id, args.title.trim());
  if (args.after !== undefined) {
    const i = b.tasks.findIndex((t) => t.id === args.after);
    if (i < 0) return noTask(args.after);
    b.tasks.splice(i + 1, 0, task);
  } else {
    b.tasks.push(task);
  }
  return ok({ board: b, taskId: id });
}

/** Gives task `id` the new task-id `newId`. (Tabs whose current task it was follow it:
 *  retargetCurrentTask, applied by the caller to the bindings under the same lock.) */
export function setTaskId(board: Board, id: string, newId: string): Op {
  if (!findTask(board, id)) return noTask(id);
  const idErr = checkTaskId(newId);
  if (idErr) return err(idErr);
  if (newId === id) return err(`task "${id}" already has that id`);
  if (findTask(board, newId)) return err(`task "${newId}" already exists`);
  const b = clone(board);
  const t = findTask(b, id);
  if (!t) return noTask(id);
  t.id = newId;
  return ok({ board: b, taskId: newId });
}

export function moveTask(board: Board, id: string, where: { before: string } | { after: string }): Op {
  const anchor = "before" in where ? where.before : where.after;
  if (anchor === id) return err("a task can't move next to itself");
  if (!findTask(board, anchor)) return noTask(anchor);
  const b = clone(board);
  const from = b.tasks.findIndex((t) => t.id === id);
  if (from < 0) return noTask(id);
  const [task] = b.tasks.splice(from, 1);
  if (!task) return noTask(id);
  const to = b.tasks.findIndex((t) => t.id === anchor);
  b.tasks.splice("before" in where ? to : to + 1, 0, task);
  return ok({ board: b, taskId: id });
}

export function renameTask(board: Board, id: string, title: string): Op {
  const e = checkLine("title", title);
  if (e) return err(e);
  return editTask(board, id, (t) => {
    t.title = title.trim();
  });
}

export function setStatus(board: Board, id: string, status: Status, reason?: string): Op {
  let kept: string | null = null;
  if (NEEDS_REASON.includes(status)) {
    if (reason === undefined || reason.trim() === "") return err(`${status} needs --reason "why"`);
    const e = checkLine("reason", reason);
    if (e) return err(e);
    kept = reason.trim();
  } else if (reason !== undefined) {
    return err(`--reason is only for blocked or dropped`);
  }
  return editTask(board, id, (t) => {
    t.status = status;
    t.reason = kept;
  });
}

/** The short description's limit: it's what the panel shows by default. */
export const SUMMARY_MAX = 400;

/** A summary as stored (trimmed; at most SUMMARY_MAX chars), or the error. "" clears. */
function summaryText(markdown: string): Result<string> {
  const text = normalizeNewlines(markdown).trim();
  if (text === "") return ok(text);
  const e = checkMarkdown("summary", text);
  if (e) return err(e);
  if (text.length > SUMMARY_MAX) return err(`summary is ${text.length} chars; keep it to ${SUMMARY_MAX} at most (put the rest in the description)`);
  return ok(text);
}

/** A (long) description as stored (markdown, any length), or the error. "" clears. */
function descriptionText(markdown: string): Result<string> {
  const text = normalizeNewlines(markdown).trimEnd();
  if (text === "") return ok(text);
  const e = checkMarkdown("description", text);
  return e ? err(e) : ok(text);
}

/** Sets the task's summary (the short description, at most SUMMARY_MAX chars); replaces it, "" clears it. */
export function setSummary(board: Board, id: string, markdown: string): Op {
  const text = summaryText(markdown);
  if (!text.ok) return text;
  return editTask(board, id, (t) => {
    t.summary = text.value;
  });
}

/** Sets the task's (long) description (markdown, any length); replaces it, "" clears it. */
export function setDescription(board: Board, id: string, markdown: string): Op {
  const text = descriptionText(markdown);
  if (!text.ok) return text;
  return editTask(board, id, (t) => {
    t.description = text.value;
  });
}

/** Sets a one-line optional field (goal, next); "" clears it. */
function setOptionalLine(board: Board, id: string, field: "goal" | "next", text: string): Op {
  if (text !== "") {
    const e = checkLine(field, text);
    if (e) return err(e);
  }
  return editTask(board, id, (t) => {
    t[field] = text.trim() === "" ? null : text.trim();
  });
}

/** What "done" means for the task; "" clears it. */
export const setGoal = (board: Board, id: string, goal: string): Op => setOptionalLine(board, id, "goal", goal);

/** Sets the next-action override; "" clears it (the views then show the first unchecked step). */
export const setNext = (board: Board, id: string, next: string): Op => setOptionalLine(board, id, "next", next);

/** A link as stored (trimmed, no empty key/url), or the error. Shared by task and board links. */
function makeLink(link: { kind: string; key?: string; url?: string }): Result<Link> {
  const kErr = checkLine("link kind", link.kind);
  if (kErr) return err(kErr);
  const key = link.key?.trim() || undefined;
  const url = link.url?.trim() || undefined;
  if (!key && !url) return err("a link needs --key and/or --url");
  if (url && !/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(url)) return err(`bad url "${url}"`);
  // stored without empty keys, so the file has no "key": undefined
  return ok({ kind: link.kind.trim(), ...(key ? { key } : {}), ...(url ? { url } : {}) });
}

export function addLink(board: Board, id: string, link: { kind: string; key?: string; url?: string }): Op {
  const l = makeLink(link);
  if (!l.ok) return l;
  return editTask(board, id, (t) => {
    t.links.push(l.value);
  });
}

/** Removes link n (1-based, in the order `listo view <task>` lists them). */
export function removeLink(board: Board, id: string, n: number): Op {
  return editTask(board, id, (t) => {
    const e = itemError("link", t.links, id, n);
    if (e) return e;
    t.links.splice(n - 1, 1);
  });
}

export function removeTask(board: Board, id: string): Op {
  if (!findTask(board, id)) return noTask(id);
  const b = clone(board);
  b.tasks = b.tasks.filter((t) => t.id !== id);
  return ok({ board: b, taskId: id });
}

// ── steps ───────────────────────────────────────────────────────────────────

export function addStep(board: Board, id: string, text: string): Op {
  const e = checkLine("step", text);
  if (e) return err(e);
  return editTask(board, id, (t) => {
    t.steps.push({ text: text.trim(), done: false });
  });
}

function setStepDone(board: Board, id: string, n: number, done: boolean): Op {
  return editTask(board, id, (t) => {
    const step = findItem("step", t.steps, id, n);
    if (typeof step === "string") return step;
    step.done = done;
  });
}

export const checkStep = (board: Board, id: string, n: number): Op => setStepDone(board, id, n, true);
export const uncheckStep = (board: Board, id: string, n: number): Op => setStepDone(board, id, n, false);

/** Changes step n's text (keeps whether it's checked). */
export function renameStep(board: Board, id: string, n: number, text: string): Op {
  const le = checkLine("step", text);
  if (le) return err(le);
  return editTask(board, id, (t) => {
    const step = findItem("step", t.steps, id, n);
    if (typeof step === "string") return step;
    step.text = text.trim();
  });
}

/** Removes step n; later steps move up one number. */
export function removeStep(board: Board, id: string, n: number): Op {
  return editTask(board, id, (t) => {
    const e = itemError("step", t.steps, id, n);
    if (e) return e;
    t.steps.splice(n - 1, 1);
  });
}

// ── questions ───────────────────────────────────────────────────────────────

export function addQuestion(board: Board, id: string, text: string): Op {
  const e = checkLine("question", text);
  if (e) return err(e);
  return editTask(board, id, (t) => {
    const questionId = `q${t.nextQuestionNumber}`;
    t.nextQuestionNumber++;
    t.questions.push({ id: questionId, text: text.trim(), answered: false });
    return { questionId };
  });
}

export function answerQuestion(board: Board, id: string, questionId: string): Op {
  return editTask(board, id, (t) => {
    const q = findQuestion(t, id, questionId);
    if (typeof q === "string") return q;
    q.answered = true;
    return { questionId };
  });
}

/** Changes a question's text (keeps its id and whether it's answered). */
export function renameQuestion(board: Board, id: string, questionId: string, text: string): Op {
  const le = checkLine("question", text);
  if (le) return err(le);
  return editTask(board, id, (t) => {
    const q = findQuestion(t, id, questionId);
    if (typeof q === "string") return q;
    q.text = text.trim();
  });
}

/** Removes a question. Its id is never reused; decisions that answered it keep their text. */
export function removeQuestion(board: Board, id: string, questionId: string): Op {
  return editTask(board, id, (t) => {
    const q = findQuestion(t, id, questionId);
    if (typeof q === "string") return q;
    t.questions.splice(t.questions.indexOf(q), 1);
  });
}

// ── decisions ───────────────────────────────────────────────────────────────

/** Records a dated decision; `answers` also marks that question answered. */
export function addDecision(board: Board, id: string, text: string, date: string, answers?: string): Op {
  const e = checkLine("decision", text);
  if (e) return err(e);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return err(`bad date "${date}"`);
  if (answers !== undefined && !isQuestionId(answers)) return err(`bad question-id "${answers}" (e.g. q1)`);
  return editTask(board, id, (t) => {
    if (answers === undefined) {
      t.decisions.push({ text: text.trim(), date });
      return;
    }
    const q = findQuestion(t, id, answers);
    if (typeof q === "string") return q;
    q.answered = true;
    t.decisions.push({ text: text.trim(), date, questionId: answers });
    return { questionId: answers };
  });
}

/** Changes decision n's text (keeps its date and the question it answers). */
export function renameDecision(board: Board, id: string, n: number, text: string): Op {
  const le = checkLine("decision", text);
  if (le) return err(le);
  return editTask(board, id, (t) => {
    const d = findItem("decision", t.decisions, id, n);
    if (typeof d === "string") return d;
    d.text = text.trim();
  });
}

/** Removes decision n (1-based, oldest first, as `listo view <task>` lists them). */
export function removeDecision(board: Board, id: string, n: number): Op {
  return editTask(board, id, (t) => {
    const e = itemError("decision", t.decisions, id, n);
    if (e) return e;
    t.decisions.splice(n - 1, 1);
  });
}

// ── notes ───────────────────────────────────────────────────────────────────

/** Appends markdown to the task's notes, separated from what's there by a blank line. */
export function addNote(board: Board, id: string, markdown: string): Op {
  const text = normalizeNewlines(markdown);
  const e = checkMarkdown("note", text);
  if (e) return err(e);
  return editTask(board, id, (t) => {
    const add = text.trimEnd();
    t.notes = t.notes === "" ? add : `${t.notes.trimEnd()}\n\n${add}`;
  });
}

// ── tab bindings ────────────────────────────────────────────────────────────

/** The bindings after task `from` of board `boardId` became `to` (set-id) or went away (null:
 *  remove): every tab whose current task it was follows it. Returns new bindings and how many
 *  tabs changed; `bindings` is not mutated. */
export function retargetCurrentTask(bindings: Bindings, boardId: string, from: string, to: string | null): { bindings: Bindings; changed: number } {
  let changed = 0;
  const out: Bindings = {};
  for (const [tab, b] of Object.entries(bindings)) {
    if (b.board === boardId && b.current_task_id === from) {
      out[tab] = { ...b, current_task_id: to };
      changed++;
    } else out[tab] = b;
  }
  return { bindings: out, changed };
}
