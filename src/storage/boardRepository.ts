// Board files: load, save, list, archive. The only code that writes a board file.
// Every write: take the lock → apply → skip if nothing changed → copy the current file to
// <id>.json.1 (the one backup) → write temp → fsync → guard (still our lock?) → rename over <id>.json.
import { copyFile, mkdir, readFile, readdir, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Board, type Result, checkBoardId, err, ok } from "../domain/model.ts";
import { type BoardListing, listingOf, parseBoard } from "../domain/boardFile.ts";
import type { Change } from "../domain/operations.ts";
import { withLock, type Guard, type LockOptions } from "./fileLock.ts";
import { writeFileAtomic } from "./atomicFile.ts";

export class BoardRepository {
  readonly dir: string;
  readonly lockOptions: LockOptions;

  constructor(dir: string, lockOptions: LockOptions = {}) {
    this.dir = dir;
    this.lockOptions = lockOptions;
  }

  path(id: string): string {
    return join(this.dir, `${id}.json`);
  }

  /** The one backup: the version before the last write. */
  backupPath(id: string): string {
    return `${this.path(id)}.1`;
  }

  archivePath(id: string): string {
    return join(this.dir, "archive", `${id}.json`);
  }

  /** Runs `fn(guard)` under the boards folder's write lock (shared with bindings.json). Every write
   *  inside passes `guard` to writeFileAtomic or calls it before its own rename. */
  async locked<T>(fn: (guard: Guard) => Promise<T>): Promise<T> {
    await mkdir(this.dir, { recursive: true });
    return withLock(this.dir, fn, this.lockOptions);
  }

  exists(id: string): boolean {
    return existsSync(this.path(id));
  }

  async load(id: string): Promise<Result<Board>> {
    const idErr = checkBoardId(id);
    if (idErr) return err(idErr);
    let text: string;
    try {
      text = await readFile(this.path(id), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT")
        return existsSync(this.archivePath(id)) ? err(`board "${id}" is archived`) : err(`no board "${id}"`, "no-board");
      throw e;
    }
    const r = parseBoard(text, id);
    if (r.ok || r.code === "wrong-id") return r;
    if (r.code === "not-json") return err(`board "${id}" is not valid JSON (previous version: ${this.backupPath(id)})`);
    return err(`board "${id}": ${r.error}`);
  }

  /** Writes a board (caller holds the lock). Keeps the previous version as <id>.json.1. */
  private async write(board: Board, guard: Guard): Promise<void> {
    const p = this.path(board.id);
    if (existsSync(p)) await copyFile(p, this.backupPath(board.id));
    await writeFileAtomic(p, `${JSON.stringify(board, null, 2)}\n`, guard);
  }

  async create(board: Board): Promise<Result<Board>> {
    const idErr = checkBoardId(board.id);
    if (idErr) return err(idErr);
    return this.locked(async (guard) => {
      if (this.exists(board.id)) return err(`board "${board.id}" already exists`);
      if (existsSync(this.archivePath(board.id))) return err(`board "${board.id}" exists in the archive`);
      await this.write(board, guard);
      return ok(board);
    });
  }

  /** Load → apply → save, all under the lock, so parallel writers never lose an update. A change
   *  that leaves the board identical writes nothing, so the one backup keeps the real previous
   *  version (re-running a command, double clicks). */
  async update(id: string, apply: (board: Board) => Result<Change>): Promise<Result<Change>> {
    return this.locked((guard) => this.updateLocked(id, apply, guard));
  }

  /** update() for a caller that already holds the lock (`guard` is its guard), so it can change
   *  bindings.json in the same lock (task set-id / remove: BindingRepository.retargetLocked). */
  async updateLocked(id: string, apply: (board: Board) => Result<Change>, guard: Guard): Promise<Result<Change>> {
    const loaded = await this.load(id);
    if (!loaded.ok) return loaded;
    const r = apply(loaded.value);
    if (!r.ok) return r;
    if (JSON.stringify(r.value.board) !== JSON.stringify(loaded.value)) await this.write(r.value.board, guard);
    return r;
  }

  /** Every non-archived board, sorted by id. Unreadable files are skipped. */
  async list(): Promise<BoardListing[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const out: BoardListing[] = [];
    for (const name of names.sort()) {
      if (!name.endsWith(".json") || name === "bindings.json") continue;
      const r = await this.load(name.slice(0, -5));
      if (!r.ok || r.value.archived) continue;
      out.push(listingOf(r.value));
    }
    return out;
  }

  /** Marks the board archived and moves it (and its backup) to archive/. */
  async archive(id: string): Promise<Result<Board>> {
    return this.locked(async (guard) => {
      const r = await this.load(id);
      if (!r.ok) return r;
      const board: Board = { ...r.value, archived: true };
      await this.write(board, guard);
      await mkdir(join(this.dir, "archive"), { recursive: true });
      await guard();
      await rename(this.path(id), this.archivePath(id));
      await rm(this.backupPath(id), { force: true });
      return ok(board);
    });
  }
}
