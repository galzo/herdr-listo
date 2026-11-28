// The write lock (proper-lockfile + our guard) and the guarded atomic write.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmdirSync, readFileSync, writeFileSync, existsSync, readdirSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { emptyBoard } from "../src/domain/model.ts";
import { addTask } from "../src/domain/operations.ts";
import { BoardRepository } from "../src/storage/boardRepository.ts";
import { withLock, LockBusyError, LockLostError, LOCK_NAME } from "../src/storage/fileLock.ts";
import { writeFileAtomic } from "../src/storage/atomicFile.ts";
import { must } from "./helpers.ts";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), "tb-lock-"));

describe("fileLock (proper-lockfile + guard)", () => {
  const run = (args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      const p = spawn(process.execPath, [join(here, "fixtures", "lockHolder.ts"), ...args], { stdio: ["ignore", "pipe", "inherit"] });
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("exit", (code) => resolve({ code: code ?? 1, out }));
    });

  test("serializes holders in one process and removes the lock folder after", async () => {
    const dir = tmp();
    const order: string[] = [];
    await Promise.all([
      withLock(dir, async () => {
        order.push("a+");
        await new Promise((r) => setTimeout(r, 50));
        order.push("a-");
      }),
      new Promise((r) => setTimeout(r, 5)).then(() => withLock(dir, async () => void order.push("b"))),
    ]);
    assert.deepEqual(order, ["a+", "a-", "b"]);
    assert.ok(!existsSync(join(dir, LOCK_NAME)));
  });

  test("a crashed holder's lock (no heartbeat) is taken over after the stale time", async () => {
    const dir = tmp();
    mkdirSync(join(dir, LOCK_NAME));
    const old = new Date(Date.now() - 60_000);
    utimesSync(join(dir, LOCK_NAME), old, old);
    assert.equal(await withLock(dir, async () => 42, { staleMs: 2000, waitMs: 3000 }), 42);
  });

  test("a live holder past the stale time is NOT taken over (heartbeat); waiting gives a one-line busy error", async () => {
    const dir = tmp();
    const holder = run(["hold", dir, "3500"]);
    while (!existsSync(join(dir, LOCK_NAME))) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 2300)); // past the 2 s stale time
    await assert.rejects(
      withLock(dir, async () => 1, { staleMs: 2000, waitMs: 500 }),
      (e: Error) => {
        assert.ok(e instanceof LockBusyError);
        assert.match(e.message, /^board files are busy \(.*\.write-lock\): another board command is running/);
        return true;
      },
    );
    assert.equal((await holder).code, 0);
    assert.equal(await withLock(dir, async () => "after", { staleMs: 2000 }), "after");
  });

  test("a lock swapped under a holder: its guarded write is refused, and after it exits the other lock still exists", async () => {
    const dir = tmp();
    const r = await run(["swap", dir]);
    assert.equal(r.code, 0);
    assert.equal(r.out.trim(), "refused");
    assert.ok(existsSync(join(dir, LOCK_NAME)), "the exit hook must not delete the other command's lock");
  });

  test("a refused guard leaves no temp file and doesn't write", async () => {
    const dir = tmp();
    const file = join(dir, "x.json");
    writeFileSync(file, "old");
    await withLock(dir, async (guard) => {
      rmdirSync(join(dir, LOCK_NAME));
      mkdirSync(join(dir, LOCK_NAME));
      await assert.rejects(writeFileAtomic(file, "new", guard), LockLostError);
    });
    assert.equal(readFileSync(file, "utf8"), "old");
    assert.deepEqual(readdirSync(dir).sort(), [LOCK_NAME, "x.json"]);
  });

  test("a leftover .lock file from the old CLI doesn't block writes", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("app", "App")));
    writeFileSync(join(dir, ".lock"), "");
    must(await repo.update("app", (b) => addTask(b, { title: "t" })));
  });
});
