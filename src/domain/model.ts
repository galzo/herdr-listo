// The board's data shapes and their validation. Pure: no fs, no Node, no Herdr.
// Shared by the CLI and the mod (scripts/build.ts copies src/domain into the mod).

export const FORMAT_VERSION = 6; // 2: task description; 3: task summary; 4: short task-ids; 5: no listo focus; 6: board summary/description/links (see migrations.ts)

export const STATUSES = ["todo", "doing", "blocked", "done", "dropped"] as const;
export type Status = (typeof STATUSES)[number];

/** Statuses that need a reason (Q3). */
export const NEEDS_REASON: readonly Status[] = ["blocked", "dropped"];

/** Finished with: done or dropped (DONE in the views, not counted as open work). */
export const isClosed = (s: Status): boolean => s === "done" || s === "dropped";

/** The one-character mark of each status, in the CLI's lines and the mod's list and menu. */
export const STATUS_GLYPH: Record<Status, string> = { todo: "○", doing: "◐", blocked: "⛔", done: "✓", dropped: "✗" };

export interface Board {
  format_version: number;
  id: string; //                 board-id, e.g. "my-app"
  title: string; //              "My App"
  summary: string; //            the board's short description, like a task's; "" when empty (format 6)
  description: string; //        the board's long description, markdown; "" when empty (format 6)
  links: Link[]; //              e.g. the epic (format 6)
  archived: boolean;
  tasks: Task[]; //              array order = execution order
}

export interface Task {
  id: string; //                 task-id, e.g. "8", "3a", "18.1", "B2" (see TASK_ID)
  title: string;
  status: Status;
  reason: string | null; //      required when blocked/dropped
  summary: string; //            the short description: 1–3 lines of markdown, shown by default; "" when empty
  description: string; //        the long description: markdown, any length; "" when empty
  goal: string | null; //        one line
  next: string | null; //        one line; null → views show the first unchecked step
  links: Link[];
  steps: Step[];
  questions: Question[];
  decisions: Decision[];
  notes: string; //              markdown, "" when empty
  nextQuestionNumber: number; // counter for question ids, so ids are never reused
}

/** A link to something outside the board (ticket, PR, branch…): at least one of key / url. */
export interface Link {
  kind: string;
  key?: string;
  url?: string;
}

export interface Step {
  text: string;
  done: boolean;
}

/** id "q1", "q2"… (never reused); answered = crossed out, kept. */
export interface Question {
  id: string;
  text: string;
  answered: boolean;
}

/** date YYYY-MM-DD; questionId: the question it answered, if any. */
export interface Decision {
  text: string;
  date: string;
  questionId?: string;
}

/** A tab's binding (bindings.json, keyed by Herdr tab id). `current_task_id`: the task this tab is
 *  on now (the ▶ one, Q21); null = none. A task-id the board no longer has reads as null. */
export interface Binding {
  board: string;
  current_task_id: string | null;
  tab_name: string;
  bound_at: string;
}
export type Bindings = Record<string, Binding>;

/** What kind of failure an error is, for callers that react to it (not just print it):
 *  no-board  the board file doesn't exist; not-json  a board file isn't valid JSON;
 *  wrong-id  a board file's id isn't its file name (both from parseBoard);
 *  no-binding  the tab has no board (BindingRepository.setCurrentTask). */
export type ErrorCode = "no-board" | "not-json" | "wrong-id" | "no-binding";

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; code?: ErrorCode };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T = never>(error: string, code?: ErrorCode): Result<T> => (code ? { ok: false, error, code } : { ok: false, error });

// ── ids and text ────────────────────────────────────────────────────────────

const BOARD_ID = /^[a-z0-9][a-z0-9_-]*$/;
/** A task-id (Q19): an optional capital letter, then up to 3 digits, then an optional suffix (one
 *  lowercase letter, or "." and one digit); 1–4 characters. A suffix needs a digit before it, and a
 *  bare capital stands alone: valid 7, 123, 3a, 18.1, B, B12, C3a, 123a; invalid "", a, .1, B.1,
 *  Ba, b2, 1234, 3-1, 12.10, pentest. */
const TASK_ID = /^(?=.{1,4}$)(?:[A-Z]|[A-Z]?[0-9]{1,3}(?:[a-z]|\.[0-9])?)$/;
/** The rule and examples, as error messages and the guide say it. */
export const TASK_ID_RULE = "up to 4 characters: optional capital, up to 3 digits, optional a–z or .digit (e.g. 7, 3a, 18.1, B12, C3a)";
const QUESTION_ID = /^q[1-9][0-9]*$/;

export function checkBoardId(id: string): string | null {
  if (!BOARD_ID.test(id)) return `bad board-id "${id}": use lowercase letters, digits, - or _ (e.g. my-app)`;
  if (id === "bindings" || id === "archive") return `board-id "${id}" is reserved`;
  return null;
}

export function checkTaskId(id: string): string | null {
  if (!TASK_ID.test(id)) return `bad task-id "${id}": ${TASK_ID_RULE}`;
  return null;
}

export const isTaskId = (id: string): boolean => TASK_ID.test(id);

/** The error for a task-id no task has. One that breaks the rule is likely an old long id typed out
 *  of habit (format 4 renumbered those), so it gets a hint instead. `boardId`: name the board. */
export function noTaskError(id: string, boardId?: string): string {
  if (!isTaskId(id)) return `"${id}" isn't a task id any more: ids are short now (e.g. 12, 3a, B2); long ones were renumbered, see listo view`;
  return `no task "${id}"${boardId ? ` in ${boardId}` : ""}`;
}

/** The biggest leading number among `ids` ("4a" and "18.1" count as 4 and 18; "B2" has none), or 0. */
export function highestTaskNumber(ids: Iterable<string>): number {
  let max = 0;
  for (const id of ids) {
    const m = /^(\d+)/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

export function isQuestionId(id: string): boolean {
  return QUESTION_ID.test(id);
}

export function isStatus(s: string): s is Status {
  return (STATUSES as readonly string[]).includes(s);
}

/** One-line text: trimmed, non-empty, no line breaks, no control characters (tab is fine). */
export function checkLine(what: string, text: string): string | null {
  if (text.trim() === "") return `${what} is empty`;
  if (/[\r\n]/.test(text)) return `${what} must be one line`;
  // eslint-disable-next-line no-control-regex -- finding control characters is the point
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(text)) return `${what} contains control characters`;
  return null;
}

/** Multi-line markdown (notes): only newline and tab among control characters. */
export function checkMarkdown(what: string, text: string): string | null {
  if (text.trim() === "") return `${what} is empty`;
  // eslint-disable-next-line no-control-regex -- finding control characters is the point
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(text)) return `${what} contains control characters`;
  return null;
}

// ── validation of a whole board (what we read from disk) ────────────────────

type Obj = Record<string, unknown>;
/** A JSON object (not null, not an array). */
export const isPlainObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const isLinks = (v: unknown): boolean =>
  Array.isArray(v) && v.every((l) => isPlainObject(l) && isStr(l.kind) && l.kind.trim() !== "" && (isStr(l.key) || isStr(l.url)));

/** Checks that `raw` is a Board of the current format. Returns the board or a one-line error. */
export function validateBoard(raw: unknown): Result<Board> {
  if (!isPlainObject(raw)) return err("board file is not a JSON object");
  if (raw.format_version !== FORMAT_VERSION) return err(`unexpected format_version ${String(raw.format_version)}`);
  if (!isStr(raw.id) || checkBoardId(raw.id)) return err("board has a bad id");
  if (!isStr(raw.title)) return err("board has no title");
  if (!isStr(raw.summary)) return err("board summary must be text");
  if (!isStr(raw.description)) return err("board description must be text");
  if (!isLinks(raw.links)) return err("board has bad links");
  if (typeof raw.archived !== "boolean") return err("board archived must be true/false");
  if (!Array.isArray(raw.tasks)) return err("board tasks must be a list");
  const seen = new Set<string>();
  for (const [i, t] of raw.tasks.entries()) {
    const e = taskError(t);
    if (e) return err(`task #${i + 1}: ${e}`);
    const id = (t as Task).id;
    if (seen.has(id)) return err(`task-id "${id}" appears twice`);
    seen.add(id);
  }
  return ok(raw as unknown as Board);
}

function taskError(t: unknown): string | null {
  if (!isPlainObject(t)) return "not an object";
  if (!isStr(t.id) || checkTaskId(t.id)) return "bad id";
  if (!isStr(t.title)) return "no title";
  if (!isStr(t.status) || !isStatus(t.status)) return `bad status ${String(t.status)}`;
  if (!isStrOrNull(t.reason) || !isStrOrNull(t.goal) || !isStrOrNull(t.next)) return "reason/goal/next must be text or null";
  if (!isStr(t.notes)) return "notes must be text";
  if (!isStr(t.description)) return "description must be text";
  if (!isStr(t.summary)) return "summary must be text";
  if (typeof t.nextQuestionNumber !== "number" || !Number.isInteger(t.nextQuestionNumber) || t.nextQuestionNumber < 1) return "bad nextQuestionNumber";
  if (!isLinks(t.links)) return "bad links";
  if (!Array.isArray(t.steps) || !t.steps.every((s) => isPlainObject(s) && isStr(s.text) && typeof s.done === "boolean")) return "bad steps";
  if (!Array.isArray(t.questions) || !t.questions.every((q) => isPlainObject(q) && isStr(q.id) && isStr(q.text) && typeof q.answered === "boolean"))
    return "bad questions";
  if (new Set(t.questions.map((q) => (q as Obj).id)).size !== t.questions.length) return "duplicate question ids";
  if (
    !Array.isArray(t.decisions) ||
    !t.decisions.every((d) => isPlainObject(d) && isStr(d.text) && isStr(d.date) && (d.questionId === undefined || isStr(d.questionId)))
  )
    return "bad decisions";
  return null;
}

/** Checks a bindings.json value. Bad entries are dropped rather than failing everything. A missing
 *  or malformed `current_task_id` (files from before Q21) reads as null. */
export function validateBindings(raw: unknown): Bindings {
  const out: Bindings = {};
  if (!isPlainObject(raw)) return out;
  for (const [tab, b] of Object.entries(raw)) {
    if (isPlainObject(b) && isStr(b.board) && isStr(b.tab_name) && isStr(b.bound_at)) {
      const current = isStr(b.current_task_id) ? b.current_task_id : null;
      out[tab] = { board: b.board, current_task_id: current, tab_name: b.tab_name, bound_at: b.bound_at };
    }
  }
  return out;
}

/** Repairs what a hand edit can break harmlessly: the question counter must be past every existing
 *  qN, so a new question never reuses an id. Returns the same board if nothing needed fixing. */
export function repairBoard(board: Board): Board {
  let changed = false;
  const tasks = board.tasks.map((t) => {
    const max = Math.max(0, ...t.questions.map((q) => Number(/^q(\d+)$/.exec(q.id)?.[1] ?? 0)));
    if (t.nextQuestionNumber > max) return t;
    changed = true;
    return { ...t, nextQuestionNumber: max + 1 };
  });
  return changed ? { ...board, tasks } : board;
}

export function emptyBoard(id: string, title: string): Board {
  return { format_version: FORMAT_VERSION, id, title, summary: "", description: "", links: [], archived: false, tasks: [] };
}

export function emptyTask(id: string, title: string): Task {
  return {
    id,
    title,
    status: "todo",
    reason: null,
    goal: null,
    next: null,
    links: [],
    steps: [],
    questions: [],
    decisions: [],
    summary: "",
    description: "",
    notes: "",
    nextQuestionNumber: 1,
  };
}
