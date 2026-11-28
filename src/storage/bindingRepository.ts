// bindings.json: which Herdr tab works on which board. Written under the same lock as the board
// files, with the same guarded atomic replace and one backup (bindings.json.1).
//
// A damaged bindings.json is never treated as empty on a write (that would wipe every binding):
// the damaged text is kept as bindings.json.corrupt (one file, overwritten), the bindings come back
// from bindings.json.1 if that's valid, else start empty, and one warning line goes to stderr.
// Reads never write; on a damaged file they read bindings.json.1 instead.
import { copyFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { type Binding, type Bindings, type Board, type Result, err, noTaskError, ok } from "../domain/model.ts";
import { parseBindings } from "../domain/boardFile.ts";
import { retargetCurrentTask } from "../domain/operations.ts";
import { writeFileAtomic } from "./atomicFile.ts";
import type { Guard } from "./fileLock.ts";

/** Runs `fn` under the boards folder's write lock (BoardRepository.locked). */
export type Locked = <T>(fn: (guard: Guard) => Promise<T>) => Promise<T>;

type Parsed = { state: "missing" } | { state: "ok"; bindings: Bindings } | { state: "damaged" };

async function parseFile(path: string): Promise<Parsed> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { state: "missing" };
    throw e;
  }
  const bindings = parseBindings(text);
  return bindings ? { state: "ok", bindings } : { state: "damaged" };
}

export class BindingRepository {
  /** The boards folder; bindings.json lives in it. */
  readonly dir: string;
  readonly locked: Locked;
  /** Where repair warnings go (stderr by default; tests capture them). */
  readonly warn: (line: string) => void;

  constructor(dir: string, locked: Locked, opts: { warn?: (line: string) => void } = {}) {
    this.dir = dir;
    this.locked = locked;
    this.warn = opts.warn ?? ((line) => void process.stderr.write(`${line}\n`));
  }

  get path(): string {
    return join(this.dir, "bindings.json");
  }

  get backupPath(): string {
    return `${this.path}.1`;
  }

  get corruptPath(): string {
    return `${this.path}.corrupt`;
  }

  /** Lenient read for views: never writes; a damaged file falls back to the backup, else {}. */
  async all(): Promise<Bindings> {
    try {
      const cur = await parseFile(this.path);
      if (cur.state === "ok") return cur.bindings;
      if (cur.state === "missing") return {};
      const bak = await parseFile(this.backupPath);
      return bak.state === "ok" ? bak.bindings : {};
    } catch {
      return {};
    }
  }

  async get(tabId: string): Promise<Binding | null> {
    return (await this.all())[tabId] ?? null;
  }

  /** Changes bindings under the lock; `fn` edits the object in place and returns a value. */
  private async change<T>(fn: (b: Bindings) => T | Promise<T>): Promise<T> {
    return this.locked((guard) => this.changeLocked(guard, fn));
  }

  /** change() for a caller that already holds the lock (`guard` is its guard). */
  private async changeLocked<T>(guard: Guard, fn: (b: Bindings) => T | Promise<T>): Promise<T> {
    const cur = await parseFile(this.path);
    let b: Bindings;
    let repaired = false;
    if (cur.state === "ok") b = cur.bindings;
    else if (cur.state === "missing") b = {};
    else {
      await copyFile(this.path, this.corruptPath);
      const bak = await parseFile(this.backupPath);
      b = bak.state === "ok" ? bak.bindings : {};
      repaired = true;
      this.warn(
        `bindings.json was damaged; ${bak.state === "ok" ? "restored from bindings.json.1" : "no usable backup, started empty"} (damaged copy: ${this.corruptPath})`,
      );
    }
    const before = JSON.stringify(b);
    const out = await fn(b);
    if (JSON.stringify(b) === before && !repaired) return out;
    if (cur.state === "ok") await copyFile(this.path, this.backupPath); // never back up a damaged file
    await writeFileAtomic(this.path, `${JSON.stringify(b, null, 2)}\n`, guard);
    return out;
  }

  async set(tabId: string, binding: Binding): Promise<void> {
    await this.change((b) => {
      b[tabId] = binding;
    });
  }

  /** Removes one tab's binding; returns what it was bound to, or null. */
  async remove(tabId: string): Promise<Binding | null> {
    return this.change((b) => {
      const old = b[tabId] ?? null;
      delete b[tabId];
      return old;
    });
  }

  /** Removes every binding to `boardId`; returns how many went. */
  async removeBoard(boardId: string): Promise<number> {
    return this.change((b) => {
      let n = 0;
      for (const [tab, v] of Object.entries(b)) {
        if (v.board !== boardId) continue;
        delete b[tab];
        n++;
      }
      return n;
    });
  }

  /** Sets (or, with null, clears) the current task of tab `tabId` (Q21), under the lock. The tab must
   *  be bound (else error code "no-binding"); a task must exist on its board, read with `loadBoard`
   *  inside the same lock. Returns the tab's binding as saved. */
  async setCurrentTask(tabId: string, taskId: string | null, loadBoard: (id: string) => Promise<Result<Board>>): Promise<Result<Binding>> {
    return this.change(async (b): Promise<Result<Binding>> => {
      const binding = b[tabId];
      if (!binding) return err("tab has no board", "no-binding");
      if (taskId !== null) {
        const r = await loadBoard(binding.board);
        if (!r.ok) return r;
        if (!r.value.tasks.some((t) => t.id === taskId)) return err(noTaskError(taskId, binding.board));
      }
      binding.current_task_id = taskId;
      return ok(binding);
    });
  }

  /** Task `from` of board `boardId` became `to` (set-id) or is gone (null: remove): every tab whose
   *  current task it was follows it. The caller holds the lock (`guard`), so the board file and
   *  bindings.json change together. Returns how many tabs changed. */
  async retargetLocked(guard: Guard, boardId: string, from: string, to: string | null): Promise<number> {
    return this.changeLocked(guard, (b) => {
      const r = retargetCurrentTask(b, boardId, from, to);
      Object.assign(b, r.bindings);
      return r.changed;
    });
  }
}
