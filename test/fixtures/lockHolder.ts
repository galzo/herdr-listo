// Lock fixtures for fileLock tests, run as their own process.
//   hold <dir> <ms>  take the lock (stale 2 s, heartbeat 1 s), print "held", hold it for <ms>, release
//   swap <dir>       take the lock, replace the lock folder as another command would, then try a
//                    guarded step: it must refuse; print "refused" and exit normally (the exit hook
//                    must leave the other command's lock alone)
import { mkdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { withLock, LOCK_NAME, LockLostError } from "../../src/storage/fileLock.ts";

const [mode, dir, ms] = process.argv.slice(2) as [string, string, string];
if (mode === "hold") {
  await withLock(
    dir,
    async () => {
      process.stdout.write("held\n");
      await new Promise((r) => setTimeout(r, Number(ms)));
    },
    { staleMs: 2000, updateMs: 1000 },
  );
} else if (mode === "swap") {
  await withLock(dir, async (guard) => {
    rmdirSync(join(dir, LOCK_NAME));
    mkdirSync(join(dir, LOCK_NAME));
    try {
      await guard();
      process.stdout.write("not refused\n");
    } catch (e) {
      process.stdout.write(e instanceof LockLostError ? "refused\n" : `other: ${(e as Error).message}\n`);
    }
  });
}
