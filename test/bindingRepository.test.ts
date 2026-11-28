// bindings.json: set/get/remove under the lock, one backup, and recovery from a damaged file.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoardRepository } from "../src/storage/boardRepository.ts";
import { BindingRepository } from "../src/storage/bindingRepository.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "tb-bindings-"));

describe("bindingRepository", () => {
  const at = "2026-11-16T10:00:00.000Z";
  const setup = () => {
    const dir = tmp();
    const boards = new BoardRepository(dir);
    const warnings: string[] = [];
    const bindings = new BindingRepository(dir, (fn) => boards.locked(fn), { warn: (l) => void warnings.push(l) });
    return { dir, bindings, warnings };
  };

  test("set / get / remove / removeBoard, keeping one backup", async () => {
    const { dir, bindings } = setup();
    assert.deepEqual(await bindings.all(), {});
    await bindings.set("tab1", { board: "app", current_task_id: null, tab_name: "api work", bound_at: at });
    await bindings.set("tab2", { board: "app", current_task_id: null, tab_name: "docs", bound_at: at });
    await bindings.set("tab3", { board: "other", current_task_id: null, tab_name: "x", bound_at: at });
    assert.equal((await bindings.get("tab1"))?.board, "app");
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, "bindings.json.1"), "utf8"))), ["tab1", "tab2"]);
    assert.equal((await bindings.remove("tab3"))?.board, "other");
    assert.equal(await bindings.remove("tab3"), null);
    assert.equal(await bindings.removeBoard("app"), 2);
    assert.deepEqual(await bindings.all(), {});
  });

  test("a damaged file: reads fall back to .1; the next write restores from .1 and keeps one .corrupt copy", async () => {
    const { dir, bindings, warnings } = setup();
    await bindings.set("tabA", { board: "app", current_task_id: null, tab_name: "A", bound_at: at });
    await bindings.set("tabB", { board: "app", current_task_id: null, tab_name: "B", bound_at: at }); // .1 = {tabA}
    writeFileSync(join(dir, "bindings.json"), "{broken");
    assert.deepEqual(Object.keys(await bindings.all()), ["tabA"], "reads use the backup, and never write");
    assert.equal(readFileSync(join(dir, "bindings.json"), "utf8"), "{broken");
    await bindings.set("tabC", { board: "app", current_task_id: null, tab_name: "C", bound_at: at });
    assert.deepEqual(Object.keys(await bindings.all()).sort(), ["tabA", "tabC"]);
    assert.equal(readFileSync(join(dir, "bindings.json.corrupt"), "utf8"), "{broken");
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, "bindings.json.1"), "utf8"))), ["tabA"], "a damaged file never becomes the backup");
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /restored from bindings.json.1/);
    writeFileSync(join(dir, "bindings.json"), "[1,2]");
    await bindings.set("tabD", { board: "app", current_task_id: null, tab_name: "D", bound_at: at });
    assert.equal(readdirSync(dir).filter((f) => f.includes("corrupt")).length, 1);
  });

  test("damaged with no usable backup: starts empty, with a warning", async () => {
    const { dir, bindings, warnings } = setup();
    writeFileSync(join(dir, "bindings.json"), "nope");
    await bindings.set("t1", { board: "app", current_task_id: null, tab_name: "x", bound_at: at });
    assert.deepEqual(Object.keys(await bindings.all()), ["t1"]);
    assert.match(warnings[0]!, /no usable backup, started empty/);
  });
});
