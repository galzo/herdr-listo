// Upgrades older board files (format_version N → N+1) and validates the result.
// Pure: no fs, no Node, no Herdr.
import { type Board, type Result, FORMAT_VERSION, err, highestTaskNumber, isPlainObject, isTaskId, ok, repairBoard, validateBoard } from "./model.ts";

/** A parsed board file of some format version, before validation. */
export type Raw = Record<string, unknown>;
export type Migration = (raw: Raw) => Raw;

/** A migration that gives every task that lacks `field` the value `value`. */
const addTaskField =
  (field: string, value: unknown): Migration =>
  (raw) => ({
    ...raw,
    tasks: Array.isArray(raw.tasks)
      ? raw.tasks.map((t: unknown) => (typeof t === "object" && t !== null && !(field in t) ? { ...t, [field]: value } : t))
      : raw.tasks,
  });

/** 3 → 4: task-ids got short (Q19). Each task whose id breaks the new rule ("pentest", "3-1")
 *  gets the next free number above the board's highest one, in board order (highest 24 →
 *  pentest 25, analytics 26); the (then board-level) focus follows its task. Depends only on the file, so every
 *  reader (CLI, panel) renumbers the same way until the next write saves it. */
export const renumberLongTaskIds: Migration = (raw) => {
  if (!Array.isArray(raw.tasks)) return raw;
  const idOf = (t: unknown): string | null => (isPlainObject(t) && typeof t.id === "string" ? t.id : null);
  const ids = raw.tasks.map(idOf).filter((id): id is string => id !== null);
  const taken = new Set(ids);
  let n = highestTaskNumber(ids.filter(isTaskId));
  const renamed = new Map<string, string>();
  const tasks = raw.tasks.map((t: unknown) => {
    const id = idOf(t);
    if (id === null || isTaskId(id)) return t;
    do n++;
    while (taken.has(String(n)));
    const newId = String(n);
    taken.add(newId);
    if (!renamed.has(id)) renamed.set(id, newId);
    return { ...(t as Raw), id: newId };
  });
  if (renamed.size === 0) return raw;
  const focus = typeof raw.focusTaskId === "string" ? (renamed.get(raw.focusTaskId) ?? raw.focusTaskId) : raw.focusTaskId;
  return { ...raw, tasks, focusTaskId: focus };
};

/** 4 → 5: the current task moved from the board to each tab's binding (Q21). The board's
 *  focusTaskId is simply dropped: tabs start with no current task. */
export const dropBoardFocus: Migration = (raw) => {
  if (!("focusTaskId" in raw)) return raw;
  const { focusTaskId: _dropped, ...rest } = raw;
  return rest;
};

/** 5 → 6: a board gets a summary, a description and links, like a task (Q23). */
export const addBoardHeader: Migration = (raw) => ({ summary: "", description: "", links: [], ...raw });

/** MIGRATIONS[n] upgrades a version-n object to version n+1. */
export const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2: every task gets a description (markdown, "" = none).
  1: addTaskField("description", ""),
  // 2 → 3: every task gets a summary (the short description, "" = none).
  2: addTaskField("summary", ""),
  // 3 → 4: long task-ids ("pentest") become the next free numbers (renumberLongTaskIds).
  3: renumberLongTaskIds,
  // 4 → 5: the board's focusTaskId goes; the current task lives in each tab's binding (dropBoardFocus).
  4: dropBoardFocus,
  // 5 → 6: every board gets summary "", description "" and links [] (addBoardHeader).
  5: addBoardHeader,
};

/** Runs `migrations` on a parsed file until it is format `target`. Refuses a newer format, a
 *  missing format_version, and a gap in the chain. Doesn't validate (migrateBoard does). */
export function runMigrations(raw: unknown, migrations: Record<number, Migration>, target: number): Result<Raw> {
  if (!isPlainObject(raw)) return err("board file is not a JSON object");
  let obj: Raw = raw;
  let v = obj.format_version;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) return err("board file has no format_version");
  if (v > target) return err(`board file is format ${v}, newer than this listo CLI understands (${target}): update listo`);
  while (v < target) {
    const step = migrations[v];
    if (!step) return err(`no migration from format ${v}`);
    obj = { ...step(obj), format_version: v + 1 };
    v++;
  }
  return ok(obj);
}

/** Brings a parsed board file up to FORMAT_VERSION, then validates and repairs it. */
export function migrateBoard(raw: unknown): Result<Board> {
  const r = runMigrations(raw, MIGRATIONS, FORMAT_VERSION);
  if (!r.ok) return r;
  const checked = validateBoard(r.value);
  return checked.ok ? ok(repairBoard(checked.value)) : checked;
}
