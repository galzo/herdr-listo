// The domain: every operation, validation, migrations.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  emptyBoard,
  emptyTask,
  validateBoard,
  validateBindings,
  checkBoardId,
  checkTaskId,
  noTaskError,
  type Bindings,
  type Board,
  type Result,
} from "../src/domain/model.ts";
import * as op from "../src/domain/operations.ts";
import { addBoardHeader, dropBoardFocus, migrateBoard, renumberLongTaskIds, runMigrations, type Raw } from "../src/domain/migrations.ts";
import { must, fails } from "./helpers.ts";

const seed = (): Board => {
  let b = emptyBoard("app", "My App");
  for (const [id, title] of [
    ["7", "Dependency baseline"],
    ["4a", "Validate headers"],
    ["9", "Alerts"],
  ] as const)
    b = must(op.addTask(b, { id, title })).board;
  return b;
};

describe("tasks", () => {
  test("addTask appends, auto-numbers past the biggest leading number, and inserts --after", () => {
    let b = seed();
    const c = must(op.addTask(b, { title: "next one" }));
    assert.equal(c.taskId, "10");
    b = must(op.addTask(c.board, { id: "B", title: "between", after: "7" })).board;
    assert.deepEqual(
      b.tasks.map((t) => t.id),
      ["7", "B", "4a", "9", "10"],
    );
    fails(op.addTask(b, { id: "7", title: "dup" }), /already exists/);
    fails(op.addTask(b, { id: "-x", title: "t" }), /bad task-id/);
    fails(op.addTask(b, { title: "  " }), /empty/);
    fails(op.addTask(b, { title: "a\nb" }), /one line/);
    fails(op.addTask(b, { title: "t", after: "99" }), /no task "99"/);
  });

  test("operations never mutate their input", () => {
    const b = seed();
    const before = JSON.stringify(b);
    must(op.addTask(b, { title: "x" }));
    must(op.setStatus(b, "7", "blocked", "why"));
    must(op.addStep(b, "7", "s"));
    assert.equal(JSON.stringify(b), before);
  });

  test("moveTask --before / --after", () => {
    let b = seed();
    b = must(op.moveTask(b, "9", { before: "7" })).board;
    assert.deepEqual(
      b.tasks.map((t) => t.id),
      ["9", "7", "4a"],
    );
    b = must(op.moveTask(b, "9", { after: "4a" })).board;
    assert.deepEqual(
      b.tasks.map((t) => t.id),
      ["7", "4a", "9"],
    );
    fails(op.moveTask(b, "9", { after: "9" }), /itself/);
    fails(op.moveTask(b, "8", { after: "9" }), /no task "8"/);
  });

  test('rename, set-goal, set-next ("" clears)', () => {
    let b = seed();
    b = must(op.renameTask(b, "7", "Deps")).board;
    b = must(op.setGoal(b, "7", "audit passes")).board;
    b = must(op.setNext(b, "7", "wait for review")).board;
    assert.equal(b.tasks[0]!.title, "Deps");
    assert.equal(b.tasks[0]!.goal, "audit passes");
    assert.equal(b.tasks[0]!.next, "wait for review");
    b = must(op.setNext(b, "7", "")).board;
    assert.equal(b.tasks[0]!.next, null);
  });

  test('setSummary: trims, replaces, "" clears, refuses past the limit', () => {
    let b = must(op.setSummary(seed(), "7", "  Short and sweet.  ")).board;
    assert.equal(b.tasks[0]!.summary, "Short and sweet.");
    b = must(op.setSummary(b, "7", "")).board;
    assert.equal(b.tasks[0]!.summary, "");
    fails(op.setSummary(b, "7", "x".repeat(op.SUMMARY_MAX + 1)), /keep it to 400 at most/);
  });

  test('setDescription replaces, trims the end, normalizes CRLF; "" clears', () => {
    let b = must(op.setDescription(seed(), "7", "a\r\nb  \n")).board;
    assert.equal(b.tasks[0]!.description, "a\nb");
    b = must(op.setDescription(b, "7", "")).board;
    assert.equal(b.tasks[0]!.description, "");
  });

  test("setStatus: blocked/dropped need a reason; others clear it and refuse one", () => {
    let b = seed();
    fails(op.setStatus(b, "9", "blocked"), /needs --reason/);
    fails(op.setStatus(b, "9", "dropped", " "), /needs --reason/);
    b = must(op.setStatus(b, "9", "blocked", "waiting for webhook")).board;
    assert.equal(b.tasks[2]!.reason, "waiting for webhook");
    fails(op.setStatus(b, "9", "doing", "x"), /only for blocked or dropped/);
    b = must(op.setStatus(b, "9", "doing")).board;
    assert.equal(b.tasks[2]!.status, "doing");
    assert.equal(b.tasks[2]!.reason, null);
  });

  test("addLink needs key or url, validates url", () => {
    let b = seed();
    b = must(op.addLink(b, "7", { kind: "ticket", key: "ABC-123" })).board;
    b = must(op.addLink(b, "7", { kind: "pr", key: "#284", url: "https://github.com/x/y/pull/284" })).board;
    assert.deepEqual(b.tasks[0]!.links, [
      { kind: "ticket", key: "ABC-123" },
      { kind: "pr", key: "#284", url: "https://github.com/x/y/pull/284" },
    ]);
    fails(op.addLink(b, "7", { kind: "pr" }), /--key and\/or --url/);
    fails(op.addLink(b, "7", { kind: "pr", url: "not a url" }), /bad url/);
  });

  test("removeTask removes it", () => {
    const b = must(op.removeTask(seed(), "7")).board;
    assert.deepEqual(
      b.tasks.map((t) => t.id),
      ["4a", "9"],
    );
    fails(op.removeTask(b, "7"), /no task "7"/);
  });

  test("retargetCurrentTask: tabs of this board whose current task it was follow it (or lose it); others untouched", () => {
    const at = "2026-11-22T00:00:00Z";
    const bindings: Bindings = {
      tA: { board: "app", current_task_id: "9", tab_name: "A", bound_at: at },
      tB: { board: "app", current_task_id: "7", tab_name: "B", bound_at: at },
      tC: { board: "other", current_task_id: "9", tab_name: "C", bound_at: at },
      tD: { board: "app", current_task_id: "9", tab_name: "D", bound_at: at },
    };
    const before = JSON.stringify(bindings);
    const moved = op.retargetCurrentTask(bindings, "app", "9", "3b");
    assert.equal(moved.changed, 2);
    assert.deepEqual(
      Object.values(moved.bindings).map((b) => b.current_task_id),
      ["3b", "7", "9", "3b"],
    );
    assert.equal(JSON.stringify(bindings), before, "the input is not mutated");
    const gone = op.retargetCurrentTask(bindings, "app", "7", null);
    assert.equal(gone.changed, 1);
    assert.equal(gone.bindings.tB?.current_task_id, null);
  });

  test("setTaskId renumbers in place and refuses a bad, taken or same id", () => {
    let b = seed();
    const c = must(op.setTaskId(b, "9", "3b"));
    assert.equal(c.taskId, "3b");
    b = c.board;
    assert.deepEqual(
      b.tasks.map((t) => [t.id, t.title]),
      [
        ["7", "Dependency baseline"],
        ["4a", "Validate headers"],
        ["3b", "Alerts"],
      ],
    );
    b = must(op.setTaskId(b, "7", "B2")).board;
    fails(op.setTaskId(b, "B2", "pentest"), /bad task-id "pentest"/);
    fails(op.setTaskId(b, "B2", "4a"), /task "4a" already exists/);
    fails(op.setTaskId(b, "B2", "B2"), /already has that id/);
    fails(op.setTaskId(b, "99", "5"), /no task "99"/);
    must(validateBoard(JSON.parse(JSON.stringify(b))));
  });
});

describe("inside a task", () => {
  test("steps: add, check, uncheck, range errors", () => {
    let b = seed();
    fails(op.checkStep(b, "7", 1), /has no steps/);
    b = must(op.addStep(b, "7", "triage")).board;
    b = must(op.addStep(b, "7", "fix criticals")).board;
    b = must(op.checkStep(b, "7", 2)).board;
    assert.deepEqual(b.tasks[0]!.steps, [
      { text: "triage", done: false },
      { text: "fix criticals", done: true },
    ]);
    b = must(op.uncheckStep(b, "7", 2)).board;
    assert.equal(b.tasks[0]!.steps[1]!.done, false);
    fails(op.checkStep(b, "7", 3), /no step 3 in task "7" \(it has 1–2\)/);
    fails(op.checkStep(b, "7", 0), /no step 0/);
  });

  test("questions get stable ids that are never reused", () => {
    let b = seed();
    let c = must(op.addQuestion(b, "7", "Where do CSP reports go?"));
    assert.equal(c.questionId, "q1");
    c = must(op.addQuestion(c.board, "7", "Second?"));
    assert.equal(c.questionId, "q2");
    b = must(op.answerQuestion(c.board, "7", "q1")).board;
    assert.equal(b.tasks[0]!.questions[0]!.answered, true);
    assert.equal(must(op.addQuestion(b, "7", "Third?")).questionId, "q3");
    fails(op.answerQuestion(b, "7", "q9"), /no question "q9" in task "7"/);
  });

  test("decision --answers marks the question answered and links it", () => {
    let b = must(op.addQuestion(seed(), "7", "Where do reports go?")).board;
    b = must(op.addDecision(b, "7", "reports go to Sentry", "2026-11-15", "q1")).board;
    const t = b.tasks[0]!;
    assert.deepEqual(t.decisions, [{ text: "reports go to Sentry", date: "2026-11-15", questionId: "q1" }]);
    assert.equal(t.questions[0]!.answered, true);
    b = must(op.addDecision(b, "7", "pin axios", "2026-11-16")).board;
    assert.equal(b.tasks[0]!.decisions[1]!.questionId, undefined);
    fails(op.addDecision(b, "7", "x", "2026-11-16", "q7"), /no question "q7"/);
    fails(op.addDecision(b, "7", "x", "2026-11-16", "7"), /bad question-id/);
    fails(op.addDecision(b, "7", "x", "16/11/2026"), /bad date/);
  });

  describe("numbered items (steps, links, decisions): range errors", () => {
    // A task with 2 steps, 2 links, 2 decisions; and the same ops on a task with none.
    const full = () => {
      let b = seed();
      for (const s of ["a", "b"]) b = must(op.addStep(b, "7", s)).board;
      for (const k of ["sc-1", "sc-2"]) b = must(op.addLink(b, "7", { kind: "ticket", key: k })).board;
      for (const d of ["d1", "d2"]) b = must(op.addDecision(b, "7", d, "2026-11-16")).board;
      return b;
    };
    const cases: [string, string, (b: Board, n: number) => Result<op.Change>][] = [
      ["removeStep", "step", (b, n) => op.removeStep(b, "7", n)],
      ["renameStep", "step", (b, n) => op.renameStep(b, "7", n, "x")],
      ["checkStep", "step", (b, n) => op.checkStep(b, "7", n)],
      ["removeLink", "link", (b, n) => op.removeLink(b, "7", n)],
      ["renameDecision", "decision", (b, n) => op.renameDecision(b, "7", n, "x")],
      ["removeDecision", "decision", (b, n) => op.removeDecision(b, "7", n)],
    ];
    for (const [name, what, run] of cases)
      test(name, () => {
        must(run(full(), 2));
        fails(run(full(), 3), new RegExp(`^no ${what} 3 in task "7" \\(it has 1–2\\)$`));
        fails(run(full(), 0), new RegExp(`^no ${what} 0 in task "7"`));
        fails(run(full(), 1.5), new RegExp(`^no ${what} 1.5 in task "7"`));
        fails(run(seed(), 1), new RegExp(`^task "7" has no ${what}s$`));
        fails(run({ ...full(), tasks: [] }, 1), /no task "7"/);
      });

    test("each changes the right item", () => {
      const b = full();
      assert.deepEqual(must(op.removeStep(b, "7", 1)).board.tasks[0]!.steps, [{ text: "b", done: false }]);
      assert.deepEqual(must(op.renameStep(b, "7", 2, " B ")).board.tasks[0]!.steps[1], { text: "B", done: false });
      assert.deepEqual(must(op.removeLink(b, "7", 1)).board.tasks[0]!.links, [{ kind: "ticket", key: "sc-2" }]);
      assert.deepEqual(must(op.renameDecision(b, "7", 1, "D1")).board.tasks[0]!.decisions[0], { text: "D1", date: "2026-11-16" });
      assert.deepEqual(
        must(op.removeDecision(b, "7", 2)).board.tasks[0]!.decisions.map((d) => d.text),
        ["d1"],
      );
      fails(op.renameStep(b, "7", 1, "a\nb"), /one line/);
      fails(op.renameDecision(b, "7", 1, " "), /empty/);
    });
  });

  test("questions: rename keeps id and state; remove; unknown ids are errors", () => {
    let b = must(op.addQuestion(seed(), "7", "first?")).board;
    b = must(op.addQuestion(b, "7", "second?")).board;
    b = must(op.answerQuestion(b, "7", "q2")).board;
    b = must(op.renameQuestion(b, "7", "q2", " Second, clearer? ")).board;
    assert.deepEqual(b.tasks[0]!.questions[1], { id: "q2", text: "Second, clearer?", answered: true });
    b = must(op.removeQuestion(b, "7", "q1")).board;
    assert.deepEqual(
      b.tasks[0]!.questions.map((q) => q.id),
      ["q2"],
    );
    fails(op.removeQuestion(b, "7", "q1"), /^no question "q1" in task "7"$/);
    fails(op.renameQuestion(b, "7", "q9", "x"), /^no question "q9" in task "7"$/);
    fails(op.renameQuestion(b, "7", "q2", ""), /empty/);
  });

  test("notes append with a blank line between", () => {
    let b = must(op.addNote(seed(), "7", "first\n")).board;
    b = must(op.addNote(b, "7", "- second")).board;
    assert.equal(b.tasks[0]!.notes, "first\n\n- second");
    fails(op.addNote(b, "7", "  "), /empty/);
  });

  test("unknown task ids error everywhere", () => {
    const b = seed();
    fails(op.addStep(b, "8", "s"), /no task "8"/);
    fails(op.addQuestion(b, "8", "q"), /no task "8"/);
    fails(op.addNote(b, "8", "n"), /no task "8"/);
    fails(op.setStatus(b, "8", "done"), /no task "8"/);
  });

  test("an id that breaks the rule gets the renumbering hint, not just 'no task'", () => {
    const b = seed();
    for (const id of ["pentest", "x", "3-1"]) {
      fails(
        op.addStep(b, id, "s"),
        new RegExp(`^"${id}" isn't a task id any more: ids are short now \\(e\\.g\\. 12, 3a, B2\\); long ones were renumbered, see listo view$`),
      );
    }
    assert.equal(noTaskError("8", "app"), 'no task "8" in app');
  });
});

describe("validation", () => {
  test("validateBoard accepts what operations produce and rejects broken files", () => {
    let b = seed();
    b = must(op.addQuestion(b, "7", "q")).board;
    b = must(op.addDecision(b, "7", "d", "2026-11-15", "q1")).board;
    b = must(op.addLink(b, "7", { kind: "ticket", key: "sc-1" })).board;
    must(validateBoard(JSON.parse(JSON.stringify(b))));
    fails(validateBoard({ ...b, tasks: [b.tasks[0], b.tasks[0]] }), /appears twice/);
    fails(validateBoard({ ...b, tasks: [{ ...b.tasks[0], status: "wip" }] }), /bad status/);
    fails(validateBoard([]), /not a JSON object/);
  });

  test("load repairs the question counter; duplicate question ids and empty link kinds are rejected", () => {
    let b = must(op.addQuestion(seed(), "7", "a")).board;
    b = must(op.addQuestion(b, "7", "b")).board;
    const hand = JSON.parse(JSON.stringify(b));
    hand.tasks[0].nextQuestionNumber = 1; // a hand edit
    const loaded = must(migrateBoard(hand));
    assert.equal(loaded.tasks[0]!.nextQuestionNumber, 3);
    assert.equal(must(op.addQuestion(loaded, "7", "c")).questionId, "q3");
    hand.tasks[0].questions[1].id = "q1";
    fails(validateBoard(hand), /duplicate question ids/);
    const link = JSON.parse(JSON.stringify(b));
    link.tasks[0].links = [{ kind: " ", key: "x" }];
    fails(validateBoard(link), /bad links/);
  });

  test("board-id rules", () => {
    assert.equal(checkBoardId("my-app"), null);
    assert.match(checkBoardId("App")!, /bad board-id/);
    assert.match(checkBoardId("bindings")!, /reserved/);
  });

  test("task-id rule: optional capital, up to 3 digits, optional a-z or .digit; 1-4 characters", () => {
    const valid = ["7", "0", "12", "123", "3a", "18.1", "123a", "B", "Z", "B1", "B12", "B123", "C3a", "B12a", "B1.2", "4.0"];
    const invalid = [
      ...["", " ", "a", "ab", ".1", "z"], //          nothing before the suffix / lowercase alone
      ...["B.1", "Ba", "BB", "b2", "3A"], //           a suffix needs a digit; only one capital, first
      ...["1234", "123.4", "1234a", "B12.1", "12.10"], // more than 4 characters / 3 digits / 1 suffix digit
      ...["3-1", "3_1", "3 a", "3ab", "3a.1", "pentest", "-x", "x".repeat(24)],
    ];
    for (const id of valid) assert.equal(checkTaskId(id), null, id);
    for (const id of invalid)
      assert.match(
        checkTaskId(id)!,
        /^bad task-id ".*": up to 4 characters: optional capital, up to 3 digits, optional a–z or \.digit \(e\.g\. 7, 3a, 18\.1, B12, C3a\)$/,
        id,
      );
  });

  test("validateBindings keeps good entries and drops bad ones", () => {
    const good = { board: "app", current_task_id: "7", tab_name: "App", bound_at: "2026-11-16T00:00:00Z" };
    assert.deepEqual(validateBindings({ tb1: good, tb2: { board: "app" }, tb3: "x", tb4: { ...good, extra: 1 } }), { tb1: good, tb4: good });
    const { current_task_id: _c, ...old } = good;
    assert.deepEqual(validateBindings({ tb1: old }), { tb1: { ...good, current_task_id: null } }, "no current_task_id (before Q21) → null");
    assert.deepEqual(validateBindings({ tb1: { ...good, current_task_id: null } }), { tb1: { ...good, current_task_id: null } });
    assert.deepEqual(validateBindings({ tb1: { ...good, current_task_id: 7 } }), { tb1: { ...good, current_task_id: null } }, "not text → null");
    assert.deepEqual(validateBindings([good]), {});
    assert.deepEqual(validateBindings(null), {});
  });
});

describe("migrations", () => {
  test("format 1 → 6 adds an empty description and summary to every task; 2 → 6 adds the summary", () => {
    const v1 = JSON.parse(JSON.stringify(seed()));
    v1.format_version = 1;
    for (const t of v1.tasks) {
      delete t.description;
      delete t.summary;
    }
    const b = must(migrateBoard(v1));
    assert.equal(b.format_version, 6);
    assert.deepEqual(
      b.tasks.map((t) => [t.description, t.summary]),
      [
        ["", ""],
        ["", ""],
        ["", ""],
      ],
    );
    const v2 = JSON.parse(JSON.stringify(seed()));
    v2.format_version = 2;
    v2.tasks[0].description = "kept";
    for (const t of v2.tasks) delete t.summary;
    const c = must(migrateBoard(v2));
    assert.equal(c.tasks[0]!.description, "kept");
    assert.equal(c.tasks[0]!.summary, "");
  });

  test("migrateBoard: current passes; newer or unversioned files are refused", () => {
    must(migrateBoard(seed()));
    fails(migrateBoard({ ...seed(), format_version: 99 }), /newer than this listo CLI/);
    fails(migrateBoard({ ...seed(), format_version: 7 }), /newer than this listo CLI/);
    fails(migrateBoard({ id: "x" }), /no format_version/);
  });

  /** A format-3 file with these task ids (validation is skipped: they may break the new rule). */
  const v3 = (ids: string[], focus: string | null = null): Raw => ({
    ...emptyBoard("app", "App"),
    format_version: 3,
    focusTaskId: focus,
    tasks: ids.map((id) => emptyTask(id, `task ${id}`)),
  });
  const ids = (b: Board) => b.tasks.map((t) => t.id);

  test("3 → 4 renumbers long ids to the next free numbers above the highest, in board order; titles untouched", () => {
    const b = must(migrateBoard(v3(["pentest", "3a", "24", "analytics", "18.1", "B30", "signup"], "analytics")));
    assert.deepEqual(ids(b), ["25", "3a", "24", "26", "18.1", "B30", "27"]);
    assert.deepEqual(
      b.tasks.map((t) => t.title),
      ["task pentest", "task 3a", "task 24", "task analytics", "task 18.1", "task B30", "task signup"],
    );
    assert.ok(!("focusTaskId" in b), "4 → 5 then drops thefocus");
    assert.deepEqual(
      b.tasks.map((t) => t.notes),
      ["", "", "", "", "", "", ""],
    );
  });

  test("3 → 4 is deterministic, skips taken numbers, and counts numbered ids with a suffix", () => {
    const raw = v3(["x-1", "24", "25", "y-2", "26a"], "24");
    assert.deepEqual(must(migrateBoard(raw)), must(migrateBoard(JSON.parse(JSON.stringify(raw)))));
    const b = must(migrateBoard(raw));
    assert.deepEqual(ids(b), ["27", "24", "25", "28", "26a"]);
    assert.deepEqual(ids(must(migrateBoard(v3(["long-one", "other"])))), ["1", "2"], "no numbers yet: from 1");
    assert.deepEqual(ids(must(migrateBoard(v3(["B5", "1234", "7"])))), ["B5", "8", "7"], "an over-long number counts for nothing");
  });

  test("3 → 4 leaves a board whose ids are all short unchanged; the focus follows a renumbered task", () => {
    const raw = v3(["7", "3a", "18.1", "B", "C3a"], "C3a");
    assert.deepEqual(renumberLongTaskIds(raw), raw);
    assert.equal(renumberLongTaskIds(v3(["pentest", "4"], "pentest")).focusTaskId, "5");
  });

  test("4 → 5 drops the board's focusTaskId (no seeding: tabs start with none) and nothing else", () => {
    const v4: Raw = { ...emptyBoard("app", "App"), format_version: 4, focusTaskId: "7", tasks: [emptyTask("7", "x")] };
    const b = must(migrateBoard(v4));
    assert.equal(b.format_version, 6);
    assert.ok(!("focusTaskId" in b));
    const { focusTaskId: _f, ...rest } = v4;
    assert.deepEqual(b, { ...rest, format_version: 6 });
    assert.deepEqual(dropBoardFocus({ format_version: 4, id: "x" }), { format_version: 4, id: "x" }, "a file without it is unchanged");
  });

  test("5 → 6 gives the board an empty summary, description and links (Q23) and keeps the rest", () => {
    const { summary: _s, description: _d, links: _l, ...v5 } = { ...emptyBoard("app", "App"), format_version: 5, tasks: [emptyTask("7", "x")] };
    const b = must(migrateBoard(v5));
    assert.deepEqual(b, { ...v5, format_version: 6, summary: "", description: "", links: [] });
    assert.deepEqual(addBoardHeader({ format_version: 5, summary: "kept", links: [] }), { format_version: 5, summary: "kept", description: "", links: [] });
    fails(migrateBoard({ ...v5, format_version: 6 }), /board summary must be text/);
  });

  test("runMigrations runs each step in order and refuses a gap (a synthetic chain, 7 → 9)", () => {
    const steps = { 7: (r: Raw) => ({ ...r, a: 1 }), 8: (r: Raw) => ({ ...r, b: (r.a as number) + 1 }) };
    assert.deepEqual(must(runMigrations({ format_version: 7 }, steps, 9)), { format_version: 9, a: 1, b: 2 });
    fails(runMigrations({ format_version: 7 }, {}, 8), /no migration from format 7/);
    fails(runMigrations({ format_version: 10 }, steps, 9), /newer than this listo CLI/);
    fails(runMigrations([], steps, 9), /not a JSON object/);
  });
});
