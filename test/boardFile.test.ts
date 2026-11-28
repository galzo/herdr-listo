// domain/boardFile.ts: board and bindings text → values, shared by the CLI's storage and the mod.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { listingOf, parseBindings, parseBoard } from "../src/domain/boardFile.ts";
import { emptyBoard, isPlainObject } from "../src/domain/model.ts";
import { addTask, setStatus } from "../src/domain/operations.ts";
import { must } from "./helpers.ts";

const text = (v: unknown) => JSON.stringify(v);

describe("parseBoard", () => {
  test("a good file → the board", () => {
    const b = emptyBoard("app", "App");
    assert.deepEqual(must(parseBoard(text(b), "app")), b);
  });

  test("each way a file is refused, with the code callers word differently", () => {
    const cases: { name: string; text: string; error: RegExp; code?: string }[] = [
      { name: "not JSON", text: "{ nope", error: /^not valid JSON$/, code: "not-json" },
      { name: "id isn't the file name", text: text(emptyBoard("x", "X")), error: /^board file app\.json says its id is "x"$/, code: "wrong-id" },
      { name: "newer format", text: text({ ...emptyBoard("app", "App"), format_version: 99 }), error: /newer than this board CLI/ },
      { name: "not an object", text: "[]", error: /not a JSON object/ },
    ];
    for (const c of cases) {
      const r = parseBoard(c.text, "app");
      assert.equal(r.ok, false, c.name);
      if (r.ok) continue;
      assert.match(r.error, c.error, c.name);
      assert.equal(r.code, c.code, c.name);
    }
  });
});

describe("parseBindings", () => {
  const good = { board: "app", current_task_id: null, tab_name: "App", bound_at: "2026-11-16T00:00:00Z" };
  test("an object → its good entries; current_task_id kept, or null when absent (older files)", () => {
    assert.deepEqual(parseBindings(text({ tb1: good, tb2: { board: "app" } })), { tb1: good });
    const { current_task_id: _c, ...old } = good;
    assert.deepEqual(parseBindings(text({ tb1: old })), { tb1: good });
    assert.deepEqual(parseBindings(text({ tb1: { ...good, current_task_id: "B2" } })), { tb1: { ...good, current_task_id: "B2" } });
    assert.deepEqual(parseBindings("{}"), {});
  });
  test("damaged (not JSON, or not an object) → null", () => {
    for (const t of ["{ nope", "[]", "null", "3", '"x"']) assert.equal(parseBindings(t), null, t);
  });
});

test("listingOf: id, title and the done/total every view shows", () => {
  let b = must(addTask(emptyBoard("app", "App"), { title: "a" })).board;
  b = must(addTask(b, { title: "b" })).board;
  b = must(setStatus(b, "1", "done")).board;
  assert.deepEqual(listingOf(b), { id: "app", title: "App", done: 1, total: 2 });
});

test("isPlainObject", () => {
  assert.ok(isPlainObject({}));
  for (const v of [null, [], "x", 1, undefined]) assert.equal(isPlainObject(v), false, String(v));
});
