// The write lock for the boards folder: `proper-lockfile` (a folder `<dir>/.write-lock`, created with
// mkdir, kept fresh by a heartbeat while held, taken over only when its heartbeat has stopped) plus
// our own ownership check, the guard.
//
// Why the guard: the library's stale takeover is "stat → rmdir → mkdir", so two waiters that both saw
// a crashed holder's lock can both end up holding it. Every write calls `guard()` right before the
// rename that publishes it; the guard checks the lock folder is still the one we created (device +
// inode + birth time; not mtime, which the heartbeat changes) and that the library hasn't reported it
// compromised. That shrinks the remaining window to microseconds. (Only OS-level locks avoid it fully,
// and Node has none built in.)
//
// On a failed check we refuse the write and drop our entry from the library's lock table WITHOUT
// touching the disk: otherwise the library's exit hook would rmdir the folder, which is now the other
// command's lock. That relies on the table's internal shape, so the library is pinned to exactly 4.1.2.
import { stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { lock } from "proper-lockfile";

export const LOCK_NAME = ".write-lock";

export interface LockOptions {
  /** A lock whose heartbeat stopped this long ago is taken over (the library's minimum is 2000). */
  staleMs?: number;
  /** Heartbeat interval (minimum 1000, at most staleMs / 2). */
  updateMs?: number;
  /** How long to wait for a busy lock before giving up; keep it above staleMs. */
  waitMs?: number;
}

/** The lock stayed busy for the whole wait. */
export class LockBusyError extends Error {}
/** Our lock was taken over while we held it; the write was refused. */
export class LockLostError extends Error {}

/** Checks we still own the lock; throws LockLostError if not. Call right before publishing a write. */
export type Guard = () => Promise<void>;

interface LibLock {
  updateTimeout?: ReturnType<typeof setTimeout> | null;
  released?: boolean;
}
// The library's in-process lock table (exported from lib/, not from the package entry).
const require = createRequire(import.meta.url);
const internals = require("proper-lockfile/lib/lockfile.js") as { getLocks(): Record<string, LibLock> };

/** retry options whose total wait is about `waitMs` (backoff 25, 50, 100, 200, then 250 ms). */
function retriesFor(waitMs: number) {
  const steps = [25, 50, 100, 200];
  let total = 0;
  let n = 0;
  for (; total < waitMs; n++) total += steps[n] ?? 250;
  return { retries: n, factor: 2, minTimeout: 25, maxTimeout: 250 };
}

type Identity = { dev: number; ino: number; birth: number };
const identity = async (path: string): Promise<Identity | null> => {
  const st = await stat(path).catch(() => null);
  return st ? { dev: st.dev, ino: st.ino, birth: st.birthtimeMs } : null;
};
const same = (a: Identity | null, b: Identity | null) => !!a && !!b && a.dev === b.dev && a.ino === b.ino && a.birth === b.birth;

/** Runs `fn(guard)` while holding the write lock of folder `dir`. */
export async function withLock<T>(dir: string, fn: (guard: Guard) => Promise<T>, options: LockOptions = {}): Promise<T> {
  const target = resolve(dir);
  const lockPath = join(target, LOCK_NAME);
  const staleMs = options.staleMs ?? 5000;
  let compromised: Error | null = null;

  let release: () => Promise<void>;
  try {
    release = await lock(target, {
      lockfilePath: lockPath,
      realpath: false,
      stale: staleMs,
      update: options.updateMs ?? 1000,
      retries: retriesFor(options.waitMs ?? 8000),
      onCompromised: (e) => void (compromised = e),
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ELOCKED")
      throw new LockBusyError(
        `board files are busy (${lockPath}): another listo command is running, or one crashed less than ${Math.round(staleMs / 1000)} s ago; try again`,
      );
    throw e;
  }

  const mine = await identity(lockPath);
  let lost = false;
  const guard: Guard = async () => {
    if (compromised || !same(mine, await identity(lockPath))) {
      lost = true;
      throw new LockLostError(`write refused: the board lock (${lockPath}) was taken over by another command; run the command again`);
    }
  };

  try {
    return await fn(guard);
  } finally {
    if (lost || compromised) forget(target);
    else await release().catch(() => {});
  }
}

/** Drops our entry from the library's table without touching the disk (see the header). */
function forget(target: string): void {
  const table = internals.getLocks();
  const held = table[target];
  if (!held) return;
  if (held.updateTimeout) clearTimeout(held.updateTimeout);
  held.released = true;
  delete table[target];
}
