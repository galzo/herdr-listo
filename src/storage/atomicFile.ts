// Atomic replace: write a temp file next to the target, fsync it, check we still hold the lock
// (`guard`), then rename it over the target. Readers (the mod) never lock; they always see a whole
// old file or a whole new one. A refused guard removes the temp file and writes nothing.
import { open, rename, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import type { Guard } from "./fileLock.ts";

export async function writeFileAtomic(path: string, text: string, guard: Guard): Promise<void> {
  const tmp = `${path}.tmp-${process.pid}-${randomBytes(4).toString("hex")}`;
  try {
    const fh = await open(tmp, "w");
    try {
      await fh.writeFile(text, "utf8");
      await fh.sync();
    } finally {
      await fh.close();
    }
    await guard();
    await rename(tmp, path);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
}
