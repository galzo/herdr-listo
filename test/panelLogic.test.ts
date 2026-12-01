// The mods' pure logic, run under Node (these files import nothing from Herdr).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { moveSel, clampSel, neighbourTask } from "../src/mods/listo/logic/rows.ts";
import { isRelevant } from "../src/mods/listo/logic/relevance.ts";
import { handleKey, type Nav } from "../src/mods/listo/logic/keys.ts";
import { argvFor, type PanelAction } from "../src/mods/listo/logic/argv.ts";
import { ForgetQueue, unbindSucceeded } from "../src/mods/listo/logic/forgetQueue.ts";
import { PANEL_TWO_LINES, boardDescriptionView, clampChars, clampMarkdown, descriptionView } from "../src/mods/listo/logic/clamp.ts";
import { openCount, placeQuestions, questionBadge, questionsFold, splitQuestions } from "../src/mods/listo/logic/questions.ts";
import {
  OPEN_BY_DEFAULT,
  TASK_FOLDS,
  closePicker,
  goBack,
  isOpen,
  newFullState,
  newPanelState,
  selectFullTask,
  showList,
  showTask,
  taskGone,
  toggleFold,
  togglePicker,
  type FoldKey,
} from "../src/mods/listo/logic/panelState.ts";
import { parseGoto, parseProps } from "../src/mods/listo/logic/props.ts";
import { TAB_TAG_MAX, currentView, shortTabName, tabTags } from "../src/mods/listo/logic/currentTask.ts";
import { emptyBoard, emptyTask, type Bindings } from "../src/domain/model.ts";
import { idColumnPx } from "../src/mods/listo/logic/sizes.ts";
import { parse } from "../src/cli/router.ts";
import { run } from "../src/cli/main.ts";

/** Lets every pending promise callback run (no timers, no clock). */
const settle = () => new Promise<void>((r) => setImmediate(r));

describe("rows", () => {
  const rows = [{ selectable: false }, { selectable: true }, { selectable: false }, { selectable: true }];
  test("moveSel skips headers and stops at the ends; clampSel finds a selectable row", () => {
    assert.equal(moveSel(rows, 1, 1), 3);
    assert.equal(moveSel(rows, 3, 1), 3);
    assert.equal(moveSel(rows, 3, -1), 1);
    assert.equal(clampSel(rows, 0), 1);
    assert.equal(clampSel(rows, 3), 3);
    assert.equal(clampSel([{ selectable: false }], 0), 0);
  });
  test("neighbourTask (J/K)", () => {
    assert.equal(neighbourTask(["a", "b", "c"], "b", 1), "c");
    assert.equal(neighbourTask(["a", "b", "c"], "c", 1), "c");
    assert.equal(neighbourTask(["a", "b", "c"], null, -1), "c");
    assert.equal(neighbourTask([], null, 1), null);
  });
});

test("isRelevant: board/bindings json and the folder itself; not the lock, temp files or the archive", () => {
  const d = "/h/.config/herdr-app/data/boards";
  assert.ok(isRelevant([`${d}/app.json`], d));
  assert.ok(isRelevant([d], d));
  assert.ok(isRelevant([`${d}/bindings.json`], d));
  assert.ok(!isRelevant([`${d}/.write-lock`, `${d}/app.json.tmp-1-ab`, `${d}/app.json.1`], d));
  assert.ok(!isRelevant([`${d}/archive/old.json`], d));
});

describe("keys", () => {
  const log: string[] = [];
  const nav = (): Nav<string> => ({
    rows: [{ selectable: true, enter: (c) => void log.push(`enter:${c}`), space: () => void log.push("space") }, { selectable: true }],
    sel: 0,
    setSel: (i) => void log.push(`sel:${i}`),
    back: () => void log.push("back"),
    stepTask: (d) => void log.push(`step:${d}`),
    focusTask: () => void log.push("focus"),
    openFull: () => void log.push("full"),
  });
  test("each key does its one thing; unknown keys are left alone", () => {
    for (const k of ["j", "enter", "space", "escape", "shift-j", "shift-k", "f", "o"]) assert.equal(handleKey({ keystroke: k }, nav(), "cx"), true);
    assert.deepEqual(log, ["sel:1", "enter:cx", "space", "back", "step:1", "step:-1", "focus", "full"]);
    assert.equal(handleKey({ keystroke: "x" }, nav(), "cx"), false);
    assert.equal(handleKey({ keystroke: "J" }, nav(), "cx"), false, "J is spelled shift-j");
    assert.equal(handleKey({ keystroke: "escape" }, { rows: [], sel: 0, setSel: () => {} }, "cx"), false);
  });
});

describe("argvFor → the real router", () => {
  const cases: [PanelAction, string, string[], Record<string, string | true>, string | undefined][] = [
    [{ kind: "checkStep", board: "app", task: "7", step: 5, done: true }, "step check", ["7", "5"], {}, "app"],
    [{ kind: "checkStep", board: "app", task: "7", step: 2, done: false }, "step uncheck", ["7", "2"], {}, "app"],
    [{ kind: "answerQuestion", board: "app", task: "7", question: "q1" }, "question answer", ["7", "q1"], {}, "app"],
    [{ kind: "setCurrentTask", tab: "tbaaaa0000aaaa", task: "4a" }, "tab set-current-task", ["4a"], { tab: "tbaaaa0000aaaa" }, undefined],
    [{ kind: "setCurrentTask", tab: "tbaaaa0000aaaa", task: "--help" }, "tab set-current-task", ["--help"], { tab: "tbaaaa0000aaaa" }, undefined],
    [{ kind: "setStatus", board: "app", task: "9", status: "doing" }, "task set-status", ["9", "doing"], {}, "app"],
    [
      { kind: "setStatus", board: "app", task: "9", status: "blocked", reason: "--no-verify, -h and --help are text" },
      "task set-status",
      ["9", "blocked"],
      { reason: "--no-verify, -h and --help are text" },
      "app",
    ],
    [
      { kind: "bind", board: "app", tab: "tbaaaa0000aaaa", tabName: "--scratch" },
      "tab bind",
      ["app"],
      { tab: "tbaaaa0000aaaa", "tab-name": "--scratch" },
      undefined,
    ],
    [{ kind: "unbind", tab: "tbaaaa0000aaaa" }, "tab unbind", [], { tab: "tbaaaa0000aaaa" }, undefined],
  ];
  for (const [action, name, pos, flags, board] of cases)
    test(`${action.kind} ${JSON.stringify(pos)}`, () => {
      const p = parse(argvFor(action));
      assert.ok(!("help" in p), "never read as help");
      if ("help" in p) return;
      assert.equal(p.name, name);
      assert.deepEqual(p.args.pos, pos);
      assert.deepEqual(p.args.flags, flags);
      assert.equal(p.boardFlag, board);
    });
});

describe("ForgetQueue (fake clock)", () => {
  function setup(opts: { fail?: Set<string> } = {}) {
    let now = 0;
    const unbound: string[] = [];
    let gone: string[] = [];
    let trusted = true;
    const q = new ForgetQueue({
      graceMs: 10_000,
      now: () => now,
      unbind: async (id) => {
        unbound.push(id);
        return !opts.fail?.has(id);
      },
      recheck: () => {
        if (!trusted) return false;
        q.observe(gone);
        return true;
      },
    });
    const sleep = async (ms: number) => void (now += ms);
    return {
      q,
      unbound,
      sleep,
      setGone: (g: string[]) => (gone = g),
      setTrusted: (t: boolean) => (trusted = t),
      advance: (ms: number) => (now += ms),
    };
  }

  test("a closed tab is unbound only after the grace period", async () => {
    const t = setup();
    t.setGone(["A"]);
    t.q.observe(["A"]);
    await t.q.drain(t.sleep);
    assert.deepEqual(t.unbound, ["A"]);
    assert.equal(t.q.missingSince.size, 0);
  });

  test("a tab that reappears within the grace period is never unbound", async () => {
    const t = setup();
    t.q.observe(["A"]);
    t.setGone([]); // back by the time the queue looks again
    await t.q.drain(t.sleep);
    assert.deepEqual(t.unbound, []);
    assert.equal(t.q.missingSince.size, 0);
  });

  test("tabs closed while the queue is busy are not lost", async () => {
    const t = setup();
    t.setGone(["A", "B"]);
    t.q.observe(["A"]);
    t.advance(5000);
    t.q.observe(["A", "B"]); // B closes 5 s later, while A is waiting
    await t.q.drain(t.sleep);
    assert.deepEqual(t.unbound, ["A", "B"]);
  });

  test("a poke while the loop is running isn't lost (run + observe)", async () => {
    const t = setup();
    t.setGone(["A"]);
    void t.q.run(t.sleep);
    t.q.observe(["A"]);
    await settle();
    t.setGone(["A", "B"]);
    t.q.observe(["A", "B"]);
    await settle();
    assert.deepEqual(t.unbound.sort(), ["A", "B"]);
  });

  test("a failing unbind runs once, then waits for a later observe; it never spins", async () => {
    const t = setup({ fail: new Set(["A"]) });
    t.setGone(["A"]);
    t.q.observe(["A"]);
    await t.q.drain(t.sleep);
    assert.deepEqual(t.unbound, ["A"]);
    await t.q.drain(t.sleep); // nothing armed: no retry
    assert.deepEqual(t.unbound, ["A"]);
    t.q.observe(["A"]); // activity re-arms it, after another grace period
    await t.q.drain(t.sleep);
    assert.deepEqual(t.unbound, ["A", "A"]);
  });

  test("when Herdr's tab list can't be trusted at recheck time, nothing is unbound yet", async () => {
    const t = setup();
    t.setGone(["A"]);
    t.q.observe(["A"]);
    t.setTrusted(false);
    let sleeps = 0;
    const sleep = async (ms: number) => {
      await t.sleep(ms);
      if (++sleeps === 2) t.setTrusted(true);
    };
    await t.q.drain(sleep);
    assert.deepEqual(t.unbound, ["A"]);
    assert.equal(sleeps, 2, "the grace period started over once");
  });
});

test("unbindSucceeded: the real `listo tab unbind` on a tab with no board counts as done", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tb-forget-"));
  const env = { HERDR_APP_HOME: dir, LISTO_DIR: join(dir, "boards") };
  const r = await run(argvFor({ kind: "unbind", tab: "tbaaaa0000aaaa" }), env);
  assert.notEqual(r.code, 0, r.stdout);
  assert.ok(unbindSucceeded({ code: r.code, stderr: r.stderr }), r.stderr);
  assert.ok(!unbindSucceeded({ code: 1, stderr: "✗ can't take the lock" }));
  assert.ok(unbindSucceeded({ code: 0, stderr: "" }));
});

test("clampMarkdown: short text untouched; long text cut at a line end and marked", () => {
  assert.deepEqual(clampMarkdown("a\nb"), { text: "a\nb", clamped: false });
  const long = Array.from({ length: 10 }, (_, i) => `line ${i}`).join("\n");
  const c = clampMarkdown(long);
  assert.equal(c.clamped, true);
  assert.ok(c.text.startsWith("line 0\nline 1"));
  assert.ok(!c.text.includes("line 6"));
  assert.ok(c.text.endsWith("…"));
  const wide = clampMarkdown("x".repeat(2000));
  assert.ok(wide.clamped && wide.text.length <= 601);
});

test("descriptionView: summary by default, full on demand; without a summary, the description's first lines", () => {
  assert.deepEqual(descriptionView("", "", false), { text: "", toggle: false });
  assert.deepEqual(descriptionView("Short.", "", false), { text: "Short.", toggle: false });
  assert.deepEqual(descriptionView("Short.", "Long.", false), { text: "Short.", toggle: true });
  assert.deepEqual(descriptionView("Short.", "Long.", true), { text: "Long.", toggle: true });
  assert.deepEqual(descriptionView("", "Long.", false), { text: "Long.", toggle: false });
  const long = Array.from({ length: 10 }, (_, i) => `l${i}`).join("\n");
  assert.equal(descriptionView("", long, false).toggle, true);
  assert.equal(descriptionView("", long, true).text, long);
});

describe("panelState: folds", () => {
  test("defaults: sections and ⚠ OPEN QUESTIONS open; DONE, each section's show all, done steps, the long description, answered questions, the other task parts and the board's description closed", () => {
    const open: FoldKey[] = ["current", "doing", "blocked", "next", "openQuestions"];
    const closed: FoldKey[] = [
      "done",
      "doingAll",
      "blockedAll",
      "upNextAll",
      "doneSteps",
      "description",
      "questions",
      "answeredQuestions",
      "decisions",
      "notes",
      "boardDescription",
    ];
    const s = newPanelState();
    for (const k of open) assert.equal(isOpen(s.open, k), true, k);
    for (const k of closed) assert.equal(isOpen(s.open, k), false, k);
    assert.equal(Object.keys(OPEN_BY_DEFAULT).length, open.length + closed.length);
  });

  test("toggleFold flips one key from its default, both ways", () => {
    const s = newPanelState();
    toggleFold(s.open, "doing");
    toggleFold(s.open, "done");
    assert.equal(isOpen(s.open, "doing"), false);
    assert.equal(isOpen(s.open, "done"), true);
    toggleFold(s.open, "doing");
    assert.equal(isOpen(s.open, "doing"), true);
    assert.equal(isOpen(s.open, "blocked"), true, "others untouched");
  });
});

describe("questions", () => {
  const q = (id: string, answered: boolean) => ({ id, answered });
  const mixed = [q("q1", true), q("q2", false), q("q3", true), q("q4", false)];
  const answeredOnly = [q("q1", true)];

  test("openCount and splitQuestions: open ones first, answered ones apart, order kept", () => {
    assert.equal(openCount(mixed), 2);
    assert.equal(openCount([]), 0);
    const { open, answered } = splitQuestions(mixed);
    assert.deepEqual(
      open.map((x) => x.id),
      ["q2", "q4"],
    );
    assert.deepEqual(
      answered.map((x) => x.id),
      ["q1", "q3"],
    );
  });

  test("questionsFold: open by default only while a question is open", () => {
    const s = newPanelState();
    assert.equal(questionsFold(mixed), "openQuestions");
    assert.equal(isOpen(s.open, questionsFold(mixed)), true);
    for (const qs of [answeredOnly, []]) {
      assert.equal(questionsFold(qs), "questions");
      assert.equal(isOpen(s.open, questionsFold(qs)), false);
    }
    toggleFold(s.open, "openQuestions");
    assert.equal(isOpen(s.open, "openQuestions"), false, "the header folds");
    assert.equal(isOpen(s.open, "questions"), false, "the bottom QUESTIONS is a separate fold");
    showTask(s, "2");
    assert.equal(isOpen(s.open, "openQuestions"), true, "starts over on another task");
  });

  test("placeQuestions: just before the steps while any is open, else where it was", () => {
    const parts = ["description", "steps", "questions", "decisions"] as const;
    const steps = (p: string) => p === "steps";
    assert.deepEqual(placeQuestions(parts, "questions", 2, steps), ["description", "questions", "steps", "decisions"]);
    assert.deepEqual(placeQuestions(parts, "questions", 0, steps), [...parts]);
    assert.deepEqual(placeQuestions(["description", "questions"], "questions", 1, steps), ["description", "questions"], "no steps: after the rest");
    assert.deepEqual(parts, ["description", "steps", "questions", "decisions"], "input untouched");
  });

  test("questionBadge: ?N while any is open, nothing otherwise", () => {
    assert.equal(questionBadge(0), null);
    assert.equal(questionBadge(1), "?1");
    assert.equal(questionBadge(12), "?12");
  });
});

describe("panelState: panel transitions", () => {
  /** A panel on task 3's page with every fold flipped and the picker open. */
  const busy = () => {
    const s = newPanelState();
    showTask(s, "3");
    for (const k of Object.keys(OPEN_BY_DEFAULT) as FoldKey[]) toggleFold(s.open, k);
    s.sel = 5;
    s.pickerOpen = true;
    return s;
  };

  test("showTask: the task's page from the top, picker closed, its folds start over, list folds kept", () => {
    const s = busy();
    showTask(s, "7");
    assert.deepEqual([s.page, s.task, s.sel, s.pickerOpen], ["task", "7", 0, false]);
    for (const k of TASK_FOLDS) assert.equal(isOpen(s.open, k), OPEN_BY_DEFAULT[k], k);
    assert.equal(isOpen(s.open, "done"), true, "DONE stays as the user left it");
    assert.equal(isOpen(s.open, "doing"), false);
  });

  test("showList: back to the list, reselecting the task that was open, and always closes the picker", () => {
    const s = busy();
    showList(s);
    assert.deepEqual([s.page, s.sel, s.reselect, s.pickerOpen], ["list", -1, "3", false]);
  });

  test("goBack: closes the picker first, then leaves the task page", () => {
    const s = busy();
    goBack(s);
    assert.deepEqual([s.page, s.pickerOpen, s.sel], ["task", false, 5]);
    goBack(s);
    assert.deepEqual([s.page, s.reselect], ["list", "3"]);
    goBack(s);
    assert.equal(s.page, "list", "nothing further back");
  });

  test("taskGone: the list from the top, no task", () => {
    const s = busy();
    taskGone(s);
    assert.deepEqual([s.page, s.task, s.sel], ["list", null, 0]);
  });

  test("togglePicker resets the selection; closePicker keeps it", () => {
    const s = newPanelState();
    s.sel = 4;
    togglePicker(s);
    assert.deepEqual([s.pickerOpen, s.sel], [true, 0]);
    s.sel = 2;
    closePicker(s);
    assert.deepEqual([s.pickerOpen, s.sel], [false, 2]);
  });
});

test("selectFullTask: from the top, short description again, DONE list kept", () => {
  const f = newFullState("1");
  f.sel = 3;
  toggleFold(f.open, "description");
  toggleFold(f.open, "done");
  selectFullTask(f, "2");
  assert.deepEqual([f.task, f.sel], ["2", 0]);
  assert.equal(isOpen(f.open, "description"), false);
  assert.equal(isOpen(f.open, "done"), true);
});

describe("sizes", () => {
  test("the task-id column fits the widest 4-character id (≈3.1em) at every size the views use", () => {
    for (const px of [11.5, 12, 13]) assert.ok(idColumnPx(px) >= px * 3.1 && Number.isInteger(idColumnPx(px)), String(px));
    assert.equal(idColumnPx(11.5), 36);
  });
});

describe("props", () => {
  test("parseProps: the four modes; an unknown or missing mode is the panel", () => {
    assert.deepEqual(parseProps(undefined), { mode: "panel" });
    assert.deepEqual(parseProps({ mode: "what" }), { mode: "panel" });
    assert.deepEqual(parseProps({ mode: "full", board: "app", task: "3", part: "notes" }), { mode: "full", board: "app", task: "3", part: "notes" });
    assert.deepEqual(parseProps({ mode: "full", board: "app", part: "bogus" }), { mode: "full", board: "app", task: null, part: null });
    assert.deepEqual(parseProps({ mode: "menu", board: "app", task: "3", overlay: "o1" }), {
      mode: "menu",
      overlay: "o1",
      board: "app",
      title: "app",
      task: "3",
      tab: null,
    });
    assert.deepEqual(parseProps({ mode: "menu", board: "app", title: "App", task: "3", overlay: "o1", tab: "tb1" }), {
      mode: "menu",
      overlay: "o1",
      board: "app",
      title: "App",
      task: "3",
      tab: "tb1",
    });
    assert.deepEqual(parseProps({ mode: "reason", board: "app", task: "3", status: "blocked", overlay: "o2" }), {
      mode: "reason",
      overlay: "o2",
      board: "app",
      task: "3",
      status: "blocked",
    });
  });

  test("parseProps: a menu or prompt missing a field is invalid (and keeps its overlay id to close)", () => {
    assert.deepEqual(parseProps({ mode: "menu", board: "app", overlay: "o1" }), { mode: "invalid", overlay: "o1" });
    assert.deepEqual(parseProps({ mode: "reason", board: "app", task: "3", status: "nope", overlay: "o2" }), { mode: "invalid", overlay: "o2" });
    assert.deepEqual(parseProps({ mode: "reason" }), { mode: "invalid", overlay: null });
  });

  test("parseGoto: board and n required; task and part checked", () => {
    assert.deepEqual(parseGoto({ board: "app", task: "3", part: "steps", n: 5 }), { board: "app", task: "3", part: "steps", n: 5 });
    assert.deepEqual(parseGoto({ board: "app", task: null, part: "x", n: 5 }), { board: "app", task: null, part: null, n: 5 });
    for (const raw of [undefined, null, "x", { board: "app" }, { n: 1 }]) assert.equal(parseGoto(raw), null, JSON.stringify(raw));
  });
});

describe("current task per tab (Q21)", () => {
  const board = { ...emptyBoard("app", "App"), tasks: ["7", "9", "B2"].map((id) => emptyTask(id, `task ${id}`)) };
  const at = "2026-11-22T00:00:00Z";
  const bindings: Bindings = {
    tbMine: { board: "app", current_task_id: "7", tab_name: "api work", bound_at: at },
    tbB2: { board: "app", current_task_id: "B2", tab_name: "auth work", bound_at: at },
    tbAlso7: { board: "app", current_task_id: "7", tab_name: "reviewer", bound_at: at },
    tbGone: { board: "app", current_task_id: "42", tab_name: "dangling", bound_at: at },
    tbOther: { board: "other", current_task_id: "9", tab_name: "elsewhere", bound_at: at },
  };

  test("currentView, the panel of a bound tab: its own current task, and the other tabs' as tags", () => {
    const v = currentView(board, bindings, "tbMine");
    assert.equal(v.tab, "tbMine");
    assert.equal(v.current, "7");
    assert.deepEqual(
      [...v.others],
      [
        ["B2", ["auth work"]],
        ["7", ["reviewer"]],
      ],
    );
  });

  test("currentView: no binding to this board (a full view, a mirroring panel, another board's tab) → no tab, no current, every tab's", () => {
    for (const tab of [null, "tbNone", "tbOther"]) {
      const v = currentView(board, bindings, tab);
      assert.equal(v.tab, null, String(tab));
      assert.equal(v.current, null, String(tab));
      assert.deepEqual(
        [...v.others],
        [
          ["7", ["api work", "reviewer"]],
          ["B2", ["auth work"]],
        ],
      );
    }
  });

  test("a dangling current task reads as none", () => {
    assert.equal(currentView(board, bindings, "tbGone").current, null);
    assert.equal(currentView(board, bindings, "tbGone").tab, "tbGone", "still bound: f and the menu work");
  });

  test("tabTags: one per tab, long names cut with …", () => {
    assert.deepEqual(tabTags(["auth work", "reviewer"], "◆"), ["◆ auth work", "◆ reviewer"]);
    assert.deepEqual(tabTags(undefined, "▶"), []);
    const long = "a very long tab name indeed";
    assert.equal(shortTabName(long).length, TAB_TAG_MAX);
    assert.equal(shortTabName(long), "a very long tab n…");
    assert.equal(shortTabName("  two\n lines "), "two lines");
  });
});

test("clampChars: one line, cut at a word with …; short text untouched", () => {
  assert.deepEqual(clampChars("a  b\nc", 10), { text: "a b c", clamped: false });
  assert.deepEqual(clampChars("alpha beta gamma delta", 12), { text: "alpha beta…", clamped: true });
  assert.deepEqual(clampChars("x".repeat(20), 10), { text: `${"x".repeat(9)}…`, clamped: true });
});

test("boardDescriptionView (Q23): summary cut to two lines; open shows the description (or the whole summary)", () => {
  const long = "word ".repeat(40).trim();
  assert.deepEqual(boardDescriptionView("", "", false), { text: "", toggle: false });
  assert.deepEqual(boardDescriptionView("Short.", "", false), { text: "Short.", toggle: false });
  assert.deepEqual(boardDescriptionView("Short.", "## Long", false), { text: "Short.", toggle: true });
  assert.deepEqual(boardDescriptionView("Short.", "## Long", true), { text: "## Long", toggle: true });
  const cut = boardDescriptionView(long, "", false);
  assert.ok(cut.toggle && cut.text.endsWith("…") && cut.text.length <= PANEL_TWO_LINES);
  assert.deepEqual(boardDescriptionView(long, "", true), { text: long, toggle: true });
  assert.deepEqual(boardDescriptionView("", "Only a description.", false), { text: "Only a description.", toggle: false });
});
