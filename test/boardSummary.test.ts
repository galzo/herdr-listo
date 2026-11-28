// What the views show: groups, the current-task card, next action, the suggested next task, and
// which tabs have which task as current (Q21).
import { test } from "node:test";
import assert from "node:assert/strict";
import { STATUSES, STATUS_GLYPH, emptyBoard, isClosed, type Bindings, type Board } from "../src/domain/model.ts";
import * as op from "../src/domain/operations.ts";
import {
  SECTION_LIMIT,
  currentTabsByTask,
  currentTaskOf,
  linkLabel,
  sectionCut,
  summarizeBoard,
  nextAction,
  summarizeTask,
  suggestedNext,
} from "../src/domain/boardSummary.ts";
import { must } from "./helpers.ts";

function build(): Board {
  let b = emptyBoard("app", "My App");
  const add = (id: string, title: string) => (b = must(op.addTask(b, { id, title })).board);
  ["0", "1", "7", "4a", "9", "8", "10", "11", "12", "13"].forEach((id) => add(id, `Task ${id}`));
  b = must(op.setStatus(b, "0", "done")).board;
  b = must(op.setStatus(b, "1", "dropped", "accepted risk")).board;
  b = must(op.setStatus(b, "7", "doing")).board;
  b = must(op.setStatus(b, "4a", "doing")).board;
  b = must(op.setStatus(b, "9", "blocked", "needs webhook")).board;
  for (const s of ["a", "b", "c", "d", "Smoke on dev", "Plan: mark Done"]) b = must(op.addStep(b, "7", s)).board;
  for (const n of [1, 2, 3, 4]) b = must(op.checkStep(b, "7", n)).board;
  b = must(op.addQuestion(b, "7", "open?")).board;
  b = must(op.addQuestion(b, "7", "closed?")).board;
  b = must(op.answerQuestion(b, "7", "q2")).board;
  b = must(op.addDecision(b, "7", "d", "2026-11-15")).board;
  return b;
}

test("groups: the current task pulled out, doing/blocked/upNext/done/dropped in list order", () => {
  const s = summarizeBoard(build(), "7");
  assert.equal(s.current?.id, "7");
  assert.deepEqual(
    s.doing.map((t) => t.id),
    ["4a"],
  );
  assert.deepEqual(
    s.blocked.map((t) => [t.id, t.reason]),
    [["9", "needs webhook"]],
  );
  assert.deepEqual(
    s.upNext.map((t) => t.id),
    ["8", "10", "11", "12", "13"],
  );
  assert.deepEqual(
    s.doneTasks.map((t) => t.id),
    ["0"],
  );
  assert.deepEqual(
    s.dropped.map((t) => t.id),
    ["1"],
  );
  assert.equal(s.done, 1);
  assert.equal(s.total, 9, "dropped tasks don't count toward the total");
});

test("current card: progress, next = first unchecked step, open-question count", () => {
  const f = summarizeBoard(build(), "7").current!;
  assert.equal(f.stepsDone, 4);
  assert.equal(f.stepsTotal, 6);
  assert.deepEqual(f.next, { text: "Smoke on dev", step: 5 });
  assert.equal(f.openQuestions, 1);
  assert.equal(f.isCurrent, true);
});

test("next action: override wins; none when all steps done and no override", () => {
  let b = build();
  b = must(op.setNext(b, "7", "wait for review")).board;
  assert.deepEqual(nextAction(b.tasks[2]!), { text: "wait for review", step: null });
  b = must(op.setNext(b, "7", "")).board;
  for (const n of [5, 6]) b = must(op.checkStep(b, "7", n)).board;
  assert.equal(nextAction(b.tasks[2]!), null);
  assert.equal(summarizeTask(b.tasks[0]!).next, null);
});

test("no current task (none given, or one the board doesn't have): nothing is hidden from the groups", () => {
  assert.equal(summarizeBoard(build(), "99").current, null);
  const s = summarizeBoard(build());
  assert.equal(s.current, null);
  assert.deepEqual(
    s.doing.map((t) => t.id),
    ["7", "4a"],
  );
});

test("suggestedNext: only under a done or dropped current task; first doing, else first todo", () => {
  const b = build();
  assert.equal(suggestedNext(summarizeBoard(b, "7")), null, "current 7 is doing");
  const done = must(op.setStatus(b, "7", "done")).board;
  assert.equal(suggestedNext(summarizeBoard(done, "7")), "4a", "the first doing task");
  const noDoing = must(op.setStatus(done, "4a", "todo")).board;
  assert.equal(suggestedNext(summarizeBoard(noDoing, "7")), "4a", "then the first todo, in list order");
  const dropped = must(op.setStatus(b, "7", "dropped", "not needed")).board;
  assert.equal(suggestedNext(summarizeBoard(dropped, "7")), "4a");
  assert.equal(suggestedNext(summarizeBoard(done)), null, "no current task");
});

test("currentTaskOf: the binding's task on this board; another board, none or dangling read as null", () => {
  const b = build();
  const at = "2026-11-22T00:00:00Z";
  assert.equal(currentTaskOf(b, { board: "app", current_task_id: "7", tab_name: "A", bound_at: at }), "7");
  assert.equal(currentTaskOf(b, { board: "other", current_task_id: "7", tab_name: "A", bound_at: at }), null);
  assert.equal(currentTaskOf(b, { board: "app", current_task_id: null, tab_name: "A", bound_at: at }), null);
  assert.equal(currentTaskOf(b, { board: "app", current_task_id: "gone", tab_name: "A", bound_at: at }), null, "dangling");
  assert.equal(currentTaskOf(b, undefined), null);
});

test("currentTabsByTask: task-id → tab names for this board, in bindings order; leaves out one tab, other boards and dangling ids", () => {
  const b = build();
  const at = "2026-11-22T00:00:00Z";
  const bindings: Bindings = {
    tA: { board: "app", current_task_id: "7", tab_name: "A", bound_at: at },
    tB: { board: "app", current_task_id: "9", tab_name: "B", bound_at: at },
    tC: { board: "app", current_task_id: "7", tab_name: "C", bound_at: at },
    tD: { board: "other", current_task_id: "7", tab_name: "D", bound_at: at },
    tE: { board: "app", current_task_id: "gone", tab_name: "E", bound_at: at },
    tF: { board: "app", current_task_id: null, tab_name: "F", bound_at: at },
  };
  assert.deepEqual(
    [...currentTabsByTask(b, bindings)],
    [
      ["7", ["A", "C"]],
      ["9", ["B"]],
    ],
  );
  assert.deepEqual(
    [...currentTabsByTask(b, bindings, "tA")],
    [
      ["9", ["B"]],
      ["7", ["C"]],
    ],
  );
});

test("linkLabel: full = kind and key, else kind and url; short = key, else kind", () => {
  const cases: [Parameters<typeof linkLabel>[0], string, string][] = [
    [{ kind: "ticket", key: "sc-1" }, "ticket sc-1", "sc-1"],
    [{ kind: "pr", key: "#2", url: "https://x/2" }, "pr #2", "#2"],
    [{ kind: "pr", url: "https://x/2" }, "pr https://x/2", "pr"],
  ];
  for (const [l, full, short] of cases) {
    assert.equal(linkLabel(l), full);
    assert.equal(linkLabel(l, "short"), short);
  }
});

test("isClosed: done and dropped; every status has one glyph", () => {
  assert.deepEqual(STATUSES.filter(isClosed), ["done", "dropped"]);
  assert.deepEqual(
    STATUSES.map((s) => STATUS_GLYPH[s]),
    ["○", "◐", "⛔", "✓", "✗"],
  );
});

test('sectionCut: all up to 11 (no "1 more" row), else the first 10', () => {
  assert.equal(SECTION_LIMIT, 10);
  for (const [n, shown] of [
    [0, 0],
    [1, 1],
    [10, 10],
    [11, 11],
    [12, 10],
    [25, 10],
  ] as const)
    assert.equal(sectionCut(n), shown, `n = ${n}`);
  assert.equal(sectionCut(5, 3), 3, "another limit");
  assert.equal(sectionCut(4, 3), 4);
});
