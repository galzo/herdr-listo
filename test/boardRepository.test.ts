// Board files: load (with its error kinds), atomic update with one backup, list, archive, parallel writers.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { emptyBoard } from "../src/domain/model.ts";
import { addTask, addStep, checkStep } from "../src/domain/operations.ts";
import { BoardRepository } from "../src/storage/boardRepository.ts";
import { LOCK_NAME } from "../src/storage/fileLock.ts";
import { must, fails } from "./helpers.ts";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), "tb-repo-"));

describe("boardRepository", () => {
  test("create → load round-trips; duplicate create fails", async () => {
    const repo = new BoardRepository(tmp());
    must(await repo.create(emptyBoard("app", "App")));
    const b = must(await repo.load("app"));
    assert.equal(b.title, "App");
    fails(await repo.create(emptyBoard("app", "again")), /already exists/);
    const missing = await repo.load("nope");
    fails(missing, /no board "nope"/);
    assert.equal(!missing.ok && missing.code, "no-board", "a missing board says so in its code, not just its text");
    fails(await repo.load("Bad Id"), /bad board-id/);
  });

  test("update writes atomically, keeps exactly one .json.1 backup, leaves no temp/lock files", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("app", "App")));
    must(await repo.update("app", (b) => addTask(b, { id: "1", title: "one" })));
    must(await repo.update("app", (b) => addTask(b, { id: "2", title: "two" })));
    const cur = JSON.parse(readFileSync(join(dir, "app.json"), "utf8"));
    const bak = JSON.parse(readFileSync(join(dir, "app.json.1"), "utf8"));
    assert.deepEqual(
      cur.tasks.map((t: { id: string }) => t.id),
      ["1", "2"],
    );
    assert.deepEqual(
      bak.tasks.map((t: { id: string }) => t.id),
      ["1"],
    );
    assert.deepEqual(readdirSync(dir).sort(), ["app.json", "app.json.1"]);
  });

  test("a failed operation writes nothing", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("app", "App")));
    const before = readFileSync(join(dir, "app.json"), "utf8");
    fails(await repo.update("app", (b) => addStep(b, "99", "x")), /no task "99"/);
    assert.equal(readFileSync(join(dir, "app.json"), "utf8"), before);
    assert.ok(!existsSync(join(dir, "app.json.1")));
  });

  test("a change that leaves the board identical writes nothing (the backup keeps the real previous version)", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("app", "App")));
    must(await repo.update("app", (b) => addTask(b, { id: "1", title: "one" })));
    must(await repo.update("app", (b) => addStep(b, "1", "s")));
    const cur = readFileSync(join(dir, "app.json"), "utf8");
    const bak = readFileSync(join(dir, "app.json.1"), "utf8");
    must(await repo.update("app", (b) => checkStep(b, "1", 1)));
    const cur2 = readFileSync(join(dir, "app.json"), "utf8");
    must(await repo.update("app", (b) => checkStep(b, "1", 1))); // again: no-op
    assert.equal(readFileSync(join(dir, "app.json"), "utf8"), cur2);
    assert.equal(readFileSync(join(dir, "app.json.1"), "utf8"), cur, "backup still holds the version before the real change");
    assert.notEqual(cur, bak);
  });

  test("corrupt or too-new files give a one-line error", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    writeFileSync(join(dir, "bad.json"), "{ nope");
    fails(await repo.load("bad"), /not valid JSON/);
    writeFileSync(join(dir, "new.json"), JSON.stringify({ ...emptyBoard("new", "N"), format_version: 9 }));
    fails(await repo.load("new"), /newer than this board CLI/);
    writeFileSync(join(dir, "other.json"), JSON.stringify(emptyBoard("x", "X")));
    fails(await repo.load("other"), /says its id is "x"/);
  });

  test("list skips archived boards and bindings.json; archive moves the file", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("b", "Bee")));
    must(await repo.create(emptyBoard("a", "Ay")));
    must(await repo.update("a", (b) => addTask(b, { title: "t" })));
    writeFileSync(join(dir, "bindings.json"), "{}");
    assert.deepEqual(await repo.list(), [
      { id: "a", title: "Ay", done: 0, total: 1 },
      { id: "b", title: "Bee", done: 0, total: 0 },
    ]);
    const archived = must(await repo.archive("a"));
    assert.equal(archived.archived, true);
    assert.ok(existsSync(join(dir, "archive", "a.json")));
    assert.ok(!existsSync(join(dir, "a.json")) && !existsSync(join(dir, "a.json.1")));
    assert.deepEqual(
      (await repo.list()).map((b) => b.id),
      ["b"],
    );
    const gone = await repo.load("a");
    fails(gone, /is archived/);
    assert.equal(!gone.ok && gone.code, undefined, "archived is not 'no board'");
    fails(await repo.create(emptyBoard("a", "again")), /in the archive/);
  });

  test("20 parallel writer processes → no lost update", async () => {
    const dir = tmp();
    const repo = new BoardRepository(dir);
    must(await repo.create(emptyBoard("race", "Race")));
    const N = 20;
    const codes = await Promise.all(
      Array.from(
        { length: N },
        (_, i) =>
          new Promise<number>((resolve) => {
            const p = spawn(process.execPath, [join(here, "fixtures", "writer.ts"), dir, String(i)], { stdio: ["ignore", "ignore", "inherit"] });
            p.on("exit", (code) => resolve(code ?? 1));
          }),
      ),
    );
    assert.deepEqual(codes, Array(N).fill(0));
    const b = must(await repo.load("race"));
    assert.equal(b.tasks.length, N);
    assert.deepEqual(new Set(b.tasks.map((t) => t.id)), new Set(Array.from({ length: N }, (_, i) => `W${i}`)));
    assert.ok(!existsSync(join(dir, LOCK_NAME)));
  });
});
