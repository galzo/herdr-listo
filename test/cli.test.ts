// Each command end to end: the printed line and the exit code.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { run } from "../src/cli/main.ts";
import { ROUTES } from "../src/cli/router.ts";
import { COMMANDS } from "../src/cli/presenters/guideText.ts";
import { fakeHc } from "./fixtures/fake-hc.ts";
import { fakeHerdrApp } from "./fixtures/fake-herdr-app.ts";

const here = dirname(fileURLToPath(import.meta.url));
const MAIN = join(here, "..", "src", "cli", "main.ts");
const TX = "tbaaaa0000aaaa0000"; // Herdr-shaped tab ids
const T1 = "tb1111000011110000";
const T2 = "tb2222000022220000";
const appDir = fakeHerdrApp([
  { id: TX, name: "docs" },
  { id: "tbdup1dup1dup1", name: "twin" },
  { id: "tbdup2dup2dup2", name: "twin" },
]);
const hcDir = fakeHc({
  t4: { "herdr.tab": "tabA", where: "space / api work" },
  t5: { "herdr.tab": "tabB", where: "space / scratch" },
});

let env: NodeJS.ProcessEnv;
beforeEach(() => {
  env = {
    LISTO_DIR: mkdtempSync(join(tmpdir(), "tb-cli-")),
    LISTO_TODAY: "2026-11-16",
    PATH: `${hcDir}:${appDir}:${process.env.PATH}`,
  };
});

/** Runs one command; asserts exit code; returns stdout (or stderr when failing). */
async function b(cmd: string[], code = 0, extraEnv: NodeJS.ProcessEnv = {}): Promise<string> {
  const r = await run(cmd, { ...env, ...extraEnv });
  assert.equal(r.code, code, `listo ${cmd.join(" ")} → exit ${r.code}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`);
  return code === 0 ? r.stdout : r.stderr;
}
const app = (...cmd: string[]) => ["--board", "app", ...cmd];

async function seed() {
  await b(["board", "create", "app", "My App"]);
  await b(app("task", "add", "7", "Dependency baseline"));
  await b(app("task", "add", "9", "Alerts → Slack"));
}

describe("boards", () => {
  test("create / list / archive", async () => {
    assert.equal(await b(["board", "list"]), 'no boards yet: listo board create <board-id> "title"');
    assert.equal(await b(["board", "create", "app", "My App"]), '✓ app · board "My App" created');
    assert.equal(await b(["board", "create", "app", "again"], 1), '✗ board "app" already exists');
    assert.equal(await b(["board", "create", "Bad", "x"], 1), '✗ bad board-id "Bad": use lowercase letters, digits, - or _ (e.g. my-app)');
    assert.equal(await b(["board", "list"]), "app  My App  0/0");
    await b(["tab", "bind", "app"], 0, { HC_TERMINAL_ID: "t4" });
    assert.equal(await b(["board", "archive", "app"]), "✓ app · archived (1 tab binding removed)");
    assert.equal(await b(["board", "list"]), 'no boards yet: listo board create <board-id> "title"');
    assert.match(await b(app("view"), 1), /board "app" is archived/);
  });

  test("rename changes the title, keeps the id", async () => {
    await seed();
    assert.equal(await b(app("board", "rename", "App v2")), "✓ app · renamed: App v2");
    assert.match(await b(app("view")), /^App v2 \(app\)/);
    assert.equal(await b(app("board", "rename", " "), 1), "✗ title is empty");
  });

  test("board set-summary / set-description / add-link / remove-link (Q23); view shows them, --all the description", async () => {
    await seed();
    assert.equal(await b(app("board", "set-summary", "Stateless auth\nbefore launch.")), "✓ app · summary: Stateless auth before launch.");
    assert.equal(await b(app("board", "set-description", "## Why\nslow")), "✓ app · description set (2 lines, 11 chars)");
    assert.equal(await b(app("board", "add-link", "epic", "--key", "ENG-400", "--url", "https://x.example/ENG-400")), "🔗 app · epic ENG-400 added");
    assert.equal(await b(app("board", "add-link", "pr", "--key", "#9")), "🔗 app · pr #9 added");
    const view = await b(app("view"));
    assert.match(
      view,
      /^My App \(app\) {2}0\/2 done\n {2}Stateless auth\n {2}before launch\.\n {2}links: 1 epic ENG-400 <https:\/\/x\.example\/ENG-400> · 2 pr #9\n/,
    );
    assert.doesNotMatch(view, /DESCRIPTION/);
    assert.match(await b(app("view", "--all")), /\nDESCRIPTION\n {2}## Why\n {2}slow\n/);
    assert.equal(await b(app("board", "remove-link", "1")), "✗ app · link 1 removed (1 link left)");
    assert.equal(await b(app("board", "remove-link", "5"), 1), '✗ no link 5 on board "app" (it has 1–1)');
    assert.equal(await b(app("board", "add-link", "epic"), 1), "✗ a link needs --key and/or --url");
    assert.match(await b(app("board", "set-summary", "x".repeat(401)), 1), /keep it to 400 at most/);
    assert.equal(await b(app("board", "set-summary", "")), "✓ app · summary cleared");
    assert.equal(await b(app("board", "set-description", "")), "✓ app · description cleared");
    assert.match(await b(app("view")), /^My App \(app\) {2}0\/2 done\n {2}links: 1 pr #9\n/);
    assert.match(await b(["boards"], 2), /unknown command "listo boards"/);
    assert.match(await b(["create", "x", "X"], 2), /unknown command "listo create"/);
  });

  test("thelist goes under an error only when the board doesn't exist", async () => {
    await seed();
    await b(["board", "create", "old", "Old"]);
    await b(["board", "archive", "old"]);
    assert.equal(await b(["--board", "nope", "view"], 1), '✗ no board "nope"\n  boards: app');
    assert.equal(await b(["--board", "old", "view"], 1), '✗ board "old" is archived');
    assert.equal(await b(["tab", "bind", "old", "--tab", T1], 1), '✗ board "old" is archived');
    assert.match(await b(["tab", "bind", "nope", "--tab", T1], 1), /no board "nope"\n {2}boards: app/);
  });
});

describe("tasks", () => {
  beforeEach(seed);

  test("task add: with id, auto id, --after", async () => {
    assert.equal(await b(app("task", "add", "Auto numbered")), "+ 10 · added: Auto numbered · 3 tasks");
    assert.equal(await b(app("task", "add", "4a", "Headers", "--after", "7")), "+ 4a · added: Headers (after 7) · 4 tasks");
    assert.equal(await b(app("task", "add", "7", "dup"), 1), '✗ task "7" already exists');
  });

  test("task move", async () => {
    assert.equal(await b(app("task", "move", "9", "--before", "7")), "↕ 9 · moved before 7 (now 1/2)");
    assert.equal(await b(app("task", "move", "9", "--after=7")), "↕ 9 · moved after 7 (now 2/2)");
    assert.match(await b(app("task", "move", "9"), 2), /exactly one of --before/);
  });

  test("task rename / set-goal / set-next", async () => {
    assert.equal(await b(app("task", "rename", "7", "Deps")), "✓ 7 · renamed: Deps");
    assert.equal(await b(app("task", "set-goal", "7", "audit passes")), "✓ 7 · goal: audit passes");
    assert.equal(await b(app("task", "set-goal", "7", "")), "✓ 7 · goal cleared");
    assert.equal(await b(app("task", "set-next", "7", "wait for review")), "✓ 7 · next: wait for review");
    await b(app("step", "add", "7", "smoke"));
    assert.equal(await b(app("task", "set-next", "7", "")), "✓ 7 · next cleared (now step 1: smoke)");
  });

  test("task set-status", async () => {
    assert.equal(await b(app("task", "set-status", "7", "todo")), "○ 7 · todo");
    assert.equal(await b(app("task", "set-status", "7", "doing")), "◐ 7 · doing");
    assert.equal(await b(app("task", "set-status", "9", "blocked", "--reason", "webhook")), "⛔ 9 · blocked: webhook");
    assert.equal(await b(app("task", "set-status", "9", "dropped"), 1), '✗ dropped needs --reason "why"');
    assert.equal(await b(app("task", "set-status", "7", "done")), "✓ 7 · done (1/2 done)");
    assert.equal(await b(app("task", "set-status", "9", "dropped", "--reason", "accepted risk")), "✗ 9 · dropped: accepted risk");
    assert.match(await b(app("task", "set-status", "7", "wip"), 2), /bad status "wip"/);
  });

  test("task add-link / remove-link", async () => {
    assert.equal(await b(app("task", "add-link", "7", "ticket", "--key", "ABC-123")), "🔗 7 · ticket ABC-123 added");
    assert.equal(await b(app("task", "add-link", "7", "pr", "--url", "https://github.com/o/r/pull/1")), "🔗 7 · pr https://github.com/o/r/pull/1 added");
    assert.equal(await b(app("task", "add-link", "7", "pr"), 1), "✗ a link needs --key and/or --url");
    assert.match(await b(app("view", "7")), /LINKS\n {2}1 ticket ABC-123\n {2}2 pr https:\/\/github.com\/o\/r\/pull\/1/);
    assert.equal(await b(app("task", "remove-link", "7", "1")), "✗ 7 · link 1 removed (1 link left)");
    assert.match(await b(app("view", "7")), /LINKS\n {2}1 pr https:/);
    assert.equal(await b(app("task", "remove-link", "7", "5"), 1), '✗ no link 5 in task "7" (it has 1–1)');
    assert.match(await b(app("task", "remove-link", "7", "x"), 2), /bad link-number "x"/);
  });

  test("task remove; tabs whose current task it was lose it", async () => {
    assert.equal(await b(app("task", "remove", "9")), "✗ 9 · removed (1 task left)");
    await b(["tab", "bind", "app", "--tab", T1, "--tab-name", "one"]);
    await b(["tab", "bind", "app", "--tab", T2, "--tab-name", "two"]);
    await b(["tab", "set-current-task", "7", "--tab", T1]);
    await b(["tab", "set-current-task", "7", "--tab", T2]);
    assert.equal(await b(app("task", "remove", "7")), "✗ 7 · removed (0 tasks left; was current in 2 tabs)");
    const saved = JSON.parse(readFileSync(join(env.LISTO_DIR!, "bindings.json"), "utf8"));
    assert.equal(saved[T1].current_task_id, null);
    assert.equal(saved[T2].current_task_id, null);
  });

  test("task set-id: renumbers, tabs whose current task it was follow it; refuses a bad, taken or same id", async () => {
    await b(["tab", "bind", "app", "--tab", T1, "--tab-name", "one"]);
    await b(["tab", "set-current-task", "9", "--tab", T1]);
    assert.equal(await b(app("task", "set-id", "9", "3b")), "✓ task 9 is now 3b (still current in 1 tab)");
    assert.match(await b(["tab", "list"]), /one → app · ▶ 3b/);
    assert.match(await b(app("view")), /3b/);
    assert.equal(await b(app("task", "set-id", "7", "B1")), "✓ task 7 is now B1");
    assert.match(await b(app("task", "set-id", "B1", "pentest"), 1), /^✗ bad task-id "pentest": up to 4 characters: .*\(e\.g\. 7, 3a, 18\.1, B12, C3a\)$/);
    assert.equal(await b(app("task", "set-id", "B1", "3b"), 1), '✗ task "3b" already exists');
    assert.equal(await b(app("task", "set-id", "B1", "B1"), 1), '✗ task "B1" already has that id');
    assert.equal(await b(app("task", "set-id", "99", "4"), 1), '✗ no task "99"');
  });

  test("a bad task-id says the rule; an old long id gets the renumbering hint", async () => {
    assert.match(await b(app("task", "add", "sign-up", "x"), 1), /^✗ bad task-id "sign-up": up to 4 characters/);
    const hint = '"pentest" isn\'t a task id any more: ids are short now (e.g. 12, 3a, B2); long ones were renumbered, see listo view';
    assert.equal(await b(app("view", "pentest"), 1), `✗ ${hint}`);
    assert.equal(await b(app("step", "add", "pentest", "x"), 1), `✗ ${hint}`);
    assert.equal(await b(app("task", "move", "7", "--after", "pentest"), 1), `✗ ${hint}`);
  });

  test("one task, singular", async () => {
    await b(["board", "create", "solo", "Solo"]);
    assert.equal(await b(["--board", "solo", "task", "add", "1", "Only"]), "+ 1 · added: Only · 1 task");
  });

  test("control characters are refused", async () => {
    assert.match(await b(app("task", "rename", "7", "bad\u001b[31m"), 1), /title contains control characters/);
  });
});

describe("inside a task", () => {
  beforeEach(seed);

  test("step add / check / uncheck", async () => {
    assert.equal(await b(app("step", "add", "7", "triage")), "+ 7 · step 1 added (0/1)");
    await b(app("step", "add", "7", "fix"));
    assert.equal(await b(app("step", "check", "7", "2")), "✓ 7 · step 2 checked (1/2)");
    assert.equal(await b(app("step", "uncheck", "7", "2")), "☐ 7 · step 2 unchecked (0/2)");
    assert.equal(await b(app("step", "check", "7", "5"), 1), '✗ no step 5 in task "7" (it has 1–2)');
    assert.match(await b(app("step", "check", "7", "x"), 2), /bad step-number "x"/);
  });

  test("step rename / remove: later steps move up", async () => {
    for (const x of ["a", "b", "c"]) await b(app("step", "add", "7", x));
    await b(app("step", "check", "7", "3"));
    assert.equal(await b(app("step", "rename", "7", "1", "A, better")), "✓ 7 · step 1: A, better");
    assert.equal(await b(app("step", "remove", "7", "2")), "✗ 7 · step 2 removed (1/2)");
    assert.match(await b(app("view", "7")), /1 ☐ A, better {3}◀ next\n {2}2 ☑ c/);
    assert.equal(await b(app("step", "remove", "7", "9"), 1), '✗ no step 9 in task "7" (it has 1–2)');
  });

  test("question rename / remove: ids are never reused", async () => {
    await b(app("question", "add", "7", "q?"));
    await b(app("question", "add", "7", "second?"));
    assert.equal(await b(app("question", "remove", "7", "q1")), "✗ 7 · q1 removed (1 open)");
    assert.equal(await b(app("question", "add", "7", "third?")), "? 7 · q3 added");
    assert.equal(await b(app("question", "rename", "7", "q2", "Second, clearer?")), "✓ 7 · q2: Second, clearer?");
    assert.match(await b(app("view", "7")), /q2 \? Second, clearer\?/);
    assert.equal(await b(app("question", "remove", "7", "q1"), 1), '✗ no question "q1" in task "7"');
  });

  test("decision rename / remove", async () => {
    await b(app("decision", "add", "7", "first"));
    await b(app("decision", "add", "7", "second"));
    assert.equal(await b(app("decision", "remove", "7", "1")), "✗ 7 · decision 1 removed (1 left)");
    assert.match(await b(app("view", "7")), /DECISIONS\n {2}1 2026-11-16 · second/);
    assert.match(await b(app("decision", "remove", "7", "x"), 2), /bad decision-number "x"/);
    assert.equal(await b(app("decision", "rename", "7", "1", "second, reworded")), "✓ 7 · decision 1: second, reworded");
    assert.match(await b(app("view", "7")), /1 2026-11-16 · second, reworded/);
  });

  test("question add / answer, decision --answers", async () => {
    assert.equal(await b(app("question", "add", "7", "Where do CSP reports go?")), "? 7 · q1 added");
    assert.equal(await b(app("question", "add", "7", "Second?")), "? 7 · q2 added");
    assert.equal(await b(app("decision", "add", "7", "reports go to Sentry", "--answers", "q1")), "✔ 7 · decision added (answers q1) · 1 total");
    assert.equal(await b(app("question", "answer", "7", "q2")), "✓ 7 · q2 answered (0 open)");
    assert.equal(await b(app("decision", "add", "7", "pin axios")), "✔ 7 · decision added · 2 total");
    const text = await b(app("view", "7"));
    assert.match(text, /2026-11-16 · reports go to Sentry \(answers q1\)/);
    assert.match(text, /q1 ✓ Where do CSP reports go\? \(answered\)/);
  });

  test("note add keeps text starting with '-'", async () => {
    assert.equal(await b(app("note", "add", "7", "- start:mock hides Rollup CJS bugs")), "✎ 7 · note added");
    assert.match(await b(app("view", "7")), /NOTES\n {2}- start:mock hides Rollup CJS bugs/);
  });

  test("notes allow newline and tab, normalize CRLF, refuse other control characters", async () => {
    assert.equal(await b(app("note", "add", "7", "a\r\n\tb")), "✎ 7 · note added");
    assert.match(await b(app("view", "7")), /NOTES\n {2}a\n {2}\tb/);
    assert.match(await b(app("note", "add", "7", "x\u0007"), 1), /note contains control characters/);
  });
});

describe("reads", () => {
  test("view: compact summary agrees with boardSummary", async () => {
    await seed();
    for (const id of ["8", "10", "11", "12"]) await b(app("task", "add", id, `Task ${id}`));
    const t4 = { HC_TERMINAL_ID: "t4" };
    await b(["tab", "bind", "app"], 0, t4);
    await b(["tab", "set-current-task", "7"], 0, t4);
    await b(app("task", "set-status", "7", "doing"));
    await b(app("step", "add", "7", "a"));
    await b(app("step", "add", "7", "Smoke on dev"));
    await b(app("step", "check", "7", "1"));
    await b(app("question", "add", "7", "open?"));
    await b(app("task", "set-status", "9", "blocked", "--reason", "needs webhook"));
    assert.equal(
      await b(app("view"), 0, t4),
      [
        "My App (app)  0/6 done",
        "CURRENT TASK",
        "▶ 7 Dependency baseline [doing]   ▰▱ 1/2",
        "  next: Smoke on dev",
        "  ⚠ 1 open question",
        "BLOCKED",
        "  9 Alerts → Slack · needs webhook",
        "UP NEXT",
        "  8 Task 8",
        "  10 Task 10",
        "  11 Task 11",
        "  12 Task 12",
        "tabs: api work",
      ].join("\n"),
    );
    assert.equal(await b(app("view", "99"), 1), '✗ no task "99" in app');
  });

  test("view cuts DOING, BLOCKED and UP NEXT at 10 (11 still all); --all shows every task, DONE and DROPPED in full", async () => {
    await b(["board", "create", "app", "My App"]);
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => String(from + i));
    for (const id of ids(1, 12 + 11 + 25 + 2)) await b(app("task", "add", id, `Task ${id}`));
    for (const id of ids(1, 12)) await b(app("task", "set-status", id, "doing"));
    for (const id of ids(13, 11)) await b(app("task", "set-status", id, "blocked", "--reason", `r${id}`));
    await b(app("task", "set-status", "49", "done"));
    await b(app("task", "set-status", "50", "dropped", "--reason", "no need"));

    const cut = (await b(app("view"))).split("\n");
    const section = (text: string[], head: string) =>
      text.slice(
        text.indexOf(head) + 1,
        text.findIndex((l, i) => i > text.indexOf(head) && !l.startsWith("  ")),
      );
    assert.deepEqual(section(cut, "DOING"), [...ids(1, 9).map((id) => `  ${id} Task ${id}`), "  10 Task 10   +2 more (listo view --all)"]);
    assert.deepEqual(
      section(cut, "BLOCKED"),
      ids(13, 11).map((id) => `  ${id} Task ${id} · r${id}`),
      "11: all, no more",
    );
    assert.equal(section(cut, "UP NEXT").length, 10);
    assert.equal(section(cut, "UP NEXT").at(-1), "  33 Task 33   +15 more (listo view --all)");
    assert.deepEqual(cut.slice(-2), ["DONE (1): 49", "DROPPED (1): 50"]);

    const all = (await b(app("view", "--all"))).split("\n");
    assert.deepEqual(
      section(all, "DOING"),
      ids(1, 12).map((id) => `  ${id} Task ${id}`),
    );
    assert.equal(section(all, "UP NEXT").length, 25);
    assert.ok(!all.some((l) => l.includes("more")));
    assert.deepEqual(all.slice(-4), ["DONE (1)", "  49 Task 49", "DROPPED (1)", "  50 Task 50 · no need"]);
    assert.equal(await b(["--all", ...app("view")]), all.join("\n"), "--all before the command");

    assert.match(await b(app("view", "7", "--all"), 2), /--all is for the whole board.*usage: listo view \[<task-id> \| --all\]/);
    assert.match(await b(app("context", "--all"), 2), /listo context has no --all/);
    assert.match(await b(app("context")), /\+15 more \(listo view --all\)/, "context keeps the cut view");
  });

  test("context: board + task + guide when bound; the reason + listo boards when not; always exit 0", async () => {
    await seed();
    const ok = await b(app("context", "7"));
    assert.match(ok, /^My App \(app\)/);
    assert.match(ok, /\n7 · Dependency baseline {2}\[todo\]/);
    assert.match(ok, /WHEN TO UPDATE THE BOARD/);
    const unbound = await b(["context"], 0, { HC_TERMINAL_ID: "t5" });
    assert.match(unbound, /^✗ this tab \("scratch"\) has no board: run `listo tab bind <board-id>`\n {2}boards: app/);
    assert.match(unbound, /WHEN TO UPDATE THE BOARD/);
    assert.match(await b(app("context", "99")), /✗ no task "99" in app/);
  });

  test("guide and help print without a board", async () => {
    assert.match(await b(["guide"]), /WHEN TO UPDATE THE BOARD/);
    assert.match(await b([]), /^usage: listo/);
    assert.match(await b(["--help"]), /^usage: listo/);
  });
});

describe("board selection and tabs", () => {
  test("LISTO_BOARD env, tab binding, and the unbound/outside errors with thelist", async () => {
    await seed();
    assert.match(await b(["view"], 0, { LISTO_BOARD: "app" }), /^My App/);
    assert.equal(await b(["view"], 1, { HC_TERMINAL_ID: "t4" }), '✗ this tab ("api work") has no board: run `listo tab bind <board-id>`\n  boards: app');
    assert.equal(await b(["view"], 1), "✗ no board selected: pass --board <board-id> or set BOARD (outside Herdr there is no tab binding)\n  boards: app");
    assert.equal(await b(["tab", "bind", "app"], 0, { HC_TERMINAL_ID: "t4" }), '✓ tab "api work" → app');
    assert.match(await b(["view"], 0, { HC_TERMINAL_ID: "t4" }), /^My App/);
    assert.match(await b(["view"], 0, { HC_TERMINAL_ID: "t4" }), /tabs: api work/);
    assert.equal(await b(["step", "add", "7", "x"], 0, { HC_TERMINAL_ID: "t4" }), "+ 7 · step 1 added (0/1)");
  });

  test("tab bind --tab (the panel's way), tab list, unbind by name / this tab / --all", async () => {
    await seed();
    await b(["board", "create", "other", "Other"]);
    assert.equal(await b(["tab", "bind", "app", "--tab", TX, "--tab-name", "docs"]), '✓ tab "docs" → app');
    assert.equal(await b(["tab", "bind", "other", "--tab", TX]), '✓ tab "docs" → other (was app)');
    await b(["tab", "bind", "app"], 0, { HC_TERMINAL_ID: "t4" });
    assert.equal(await b(["tab", "list"]), `docs     → other   (${TX})\napi work → app   (tabA)`);
    assert.equal(await b(["tab", "unbind", "--tab", "docs"]), '✓ tab "docs" unbound (was other)');
    assert.equal(await b(["tab", "unbind"], 0, { HC_TERMINAL_ID: "t4" }), '✓ tab "api work" unbound (was app)');
    assert.equal(await b(["tab", "unbind"], 1, { HC_TERMINAL_ID: "t4" }), "✗ this tab has no board");
    assert.match(await b(["tab", "unbind"], 2), /not in a Herdr terminal/);
    await b(["tab", "bind", "app", "--tab", T1]);
    await b(["tab", "bind", "app", "--tab", T2]);
    assert.equal(await b(["tab", "unbind", "--all", "app"]), "✓ 2 tabs unbound from app");
    assert.equal(await b(["tab", "list"]), "no tab bindings: listo tab bind <board-id>");
    assert.match(await b(["tab", "bind", "nope", "--tab", T1], 1), /no board "nope"\n {2}boards: app, other/);
  });

  test("bind --tab <name> resolves through herdr-app ls; unknown, ambiguous or no Herdr is refused", async () => {
    await seed();
    assert.equal(await b(["tab", "bind", "app", "--tab", "docs"]), '✓ tab "docs" → app');
    assert.match(await b(["tab", "list"]), new RegExp(`docs → app   \\(${TX}\\)`));
    assert.match(await b(["tab", "bind", "app", "--tab", "nope"], 1), /unknown tab "nope"/);
    assert.match(await b(["tab", "bind", "app", "--tab", "twin"], 1), /several tabs are named "twin"/);
    const noApp = fakeHerdrApp([], { fail: true });
    assert.match(
      await b(["tab", "bind", "app", "--tab", "docs"], 1, { PATH: `${hcDir}:${noApp}:${process.env.PATH}` }),
      /can't look up tab "docs".*pass the tab id/,
    );
  });

  test("unbind --tab works for a closed tab herdr-app doesn't list", async () => {
    await seed();
    await b(["tab", "bind", "app", "--tab", T1, "--tab-name", "gone"]);
    assert.equal(await b(["tab", "unbind", "--tab", T1]), '✓ tab "gone" unbound (was app)');
  });
});

describe("current task per tab (Q21)", () => {
  const t4 = { HC_TERMINAL_ID: "t4" }; // tab "api work" (tabA)
  const t5 = { HC_TERMINAL_ID: "t5" }; // tab "scratch" (tabB)
  beforeEach(async () => {
    await seed();
    await b(app("task", "add", "B2", "Auth"));
    await b(["tab", "bind", "app"], 0, t4);
  });

  /** What set-current-task appends for a task that isn't started yet. */
  const STILL_TODO = (id: string) => ` (still todo: \`listo task set-status ${id} doing\` when you start it)`;

  test("set-current-task on a task already doing: no reminder", async () => {
    await b(app("task", "set-status", "7", "doing"));
    assert.equal(await b(["tab", "set-current-task", "7"], 0, t4), "▶ task 7 is now this tab's current task");
  });

  test("set / clear for this tab (via hc) and for --tab by id or name; tab list shows ▶", async () => {
    assert.equal(await b(["tab", "set-current-task", "7"], 0, t4), "▶ task 7 is now this tab's current task" + STILL_TODO("7"));
    await b(["tab", "bind", "app", "--tab", T1, "--tab-name", "auth work"]);
    assert.equal(await b(["tab", "set-current-task", "B2", "--tab", "auth work"]), '▶ task B2 is now the current task of "auth work"' + STILL_TODO("B2"));
    assert.equal(await b(["tab", "list"]), `api work  → app · ▶ 7   (tabA)\nauth work → app · ▶ B2   (${T1})`);
    assert.equal(await b(["tab", "clear-current-task", "--tab", T1]), '▶ tab "auth work" has no current task');
    assert.equal(await b(["tab", "clear-current-task"], 0, t4), "▶ this tab has no current task");
    assert.equal(await b(["tab", "list"]), `api work  → app   (tabA)\nauth work → app   (${T1})`);
  });

  test("errors: unbound tab, outside Herdr without --tab, unknown task (named with the board)", async () => {
    assert.equal(await b(["tab", "set-current-task", "7"], 1, t5), "✗ this tab has no board: run `listo tab bind <board-id>` first");
    assert.equal(await b(["tab", "set-current-task", "7", "--tab", "nope"], 1), '✗ tab "nope" has no board: run `listo tab bind <board-id> --tab <tab>` first');
    assert.match(await b(["tab", "set-current-task", "7"], 2), /not in a Herdr terminal: pass --tab <tab-id-or-name>/);
    assert.match(await b(["tab", "clear-current-task"], 2), /not in a Herdr terminal/);
    assert.equal(await b(["tab", "set-current-task", "99"], 1, t4), '✗ no task "99" in app');
    assert.match(await b(["tab", "set-current-task"], 2), /usage: listo tab set-current-task <task-id>/);
  });

  test("set-status doing does not set the current task", async () => {
    await b(app("task", "set-status", "7", "doing"));
    assert.equal(await b(["tab", "list"]), "api work → app   (tabA)");
  });

  test("listo view: this tab's CURRENT TASK, other tabs tagged ◆; outside a tab only the tags", async () => {
    await b(["tab", "bind", "app", "--tab", T1, "--tab-name", "auth work"]);
    await b(["tab", "set-current-task", "7"], 0, t4);
    await b(["tab", "set-current-task", "B2", "--tab", T1]);
    const mine = await b(["view"], 0, t4);
    assert.match(mine, /CURRENT TASK\n▶ 7 Dependency baseline \[todo\]\n/);
    assert.match(mine, /\n {2}B2 Auth {2}◆ auth work\n/);
    assert.doesNotMatch(mine, /◆ api work/);
    const outside = await b(app("view"));
    assert.doesNotMatch(outside, /CURRENT TASK/);
    assert.match(outside, /\n {2}7 Dependency baseline {2}◆ api work\n/);
    assert.match(outside, /\n {2}B2 Auth {2}◆ auth work\n/);
    assert.match(await b(app("view", "7"), 0, t4), /^7 · Dependency baseline {2}\[todo\] {2}▶ current$/m);
    assert.match(await b(app("view", "7")), /^7 · Dependency baseline {2}\[todo\] {2}◆ api work$/m);
    await b(["tab", "clear-current-task"], 0, t4);
    assert.match(await b(["view"], 0, t4), /CURRENT TASK\n {2}\(none: listo tab set-current-task <task-id>\)/);
  });

  test("a done current task suggests the next with set-current-task", async () => {
    await b(app("task", "add", "8", "Next one"));
    await b(["tab", "set-current-task", "7"], 0, t4);
    await b(app("task", "set-status", "7", "done"));
    assert.match(await b(["view"], 0, t4), /▶ 7 Dependency baseline \[done\]\n {2}done: listo tab set-current-task 9 \(or listo tab clear-current-task\)/);
  });

  test("a dangling current task (hand-edited bindings) reads as none everywhere", async () => {
    const file = join(env.LISTO_DIR!, "bindings.json");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    saved.tabA.current_task_id = "42";
    writeFileSync(file, JSON.stringify(saved));
    assert.equal(await b(["tab", "list"]), "api work → app   (tabA)");
    assert.match(await b(["view"], 0, t4), /CURRENT TASK\n {2}\(none:/);
    assert.doesNotMatch(await b(app("view")), /◆/);
  });

  test("bindings without current_task_id (older files) read as none; re-binding the same board keeps it, another board clears it", async () => {
    const file = join(env.LISTO_DIR!, "bindings.json");
    writeFileSync(file, JSON.stringify({ tabA: { board: "app", tab_name: "api work", bound_at: "2026-11-01T00:00:00Z" } }));
    assert.equal(await b(["tab", "list"]), "api work → app   (tabA)");
    await b(["tab", "set-current-task", "7"], 0, t4);
    await b(["tab", "bind", "app"], 0, t4);
    assert.match(await b(["tab", "list"]), /▶ 7/);
    await b(["board", "create", "other", "Other"]);
    await b(["tab", "bind", "other"], 0, t4);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).tabA.current_task_id, null);
  });
});

describe("format 3 → 5 (short task-ids, then no board-level focus)", () => {
  test("a read shows the renumbered ids and leaves the file alone; the next write saves them", async () => {
    await seed();
    const file = join(env.LISTO_DIR!, "app.json");
    const v3 = JSON.parse(readFileSync(file, "utf8"));
    v3.format_version = 3;
    v3.tasks[0].id = "pentest";
    v3.focusTaskId = "pentest";
    const text = JSON.stringify(v3, null, 2);
    writeFileSync(file, text);
    assert.match(await b(app("view")), /10 Dependency baseline/);
    assert.equal(readFileSync(file, "utf8"), text, "a read never writes");
    assert.match(await b(app("view", "pentest"), 1), /"pentest" isn't a task id any more/);
    assert.equal(await b(app("task", "set-id", "10", "D1")), "✓ task 10 is now D1");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(saved.format_version, 6);
    assert.deepEqual(
      saved.tasks.map((t: { id: string }) => t.id),
      ["D1", "9"],
    );
    assert.ok(!("focusTaskId" in saved), "4 → 5 dropped thefocus");
  });
});

describe("usage", () => {
  test("every route's usage (what --help prints) appears in listo guide; view is the one three-line entry", () => {
    const guide = COMMANDS.split("\n")
      .filter((l) => l.startsWith("listo "))
      .map((l) => l.split(" #")[0]!.replace(/\s+/g, " ").trim());
    for (const [name, route] of Object.entries(ROUTES)) {
      if (name === "view") {
        for (const l of ["listo view", "listo view <task-id>", "listo view --all"]) assert.ok(guide.includes(l), `view's line "${l}"`);
        continue;
      }
      assert.ok(guide.includes(route.usage.replace(/\s+/g, " ")), `listo ${name}: "${route.usage}" isn't in listo guide`);
    }
  });

  test("help only as the first word or right after the command words; elsewhere it's text", async () => {
    await seed();
    assert.match(await b(["--help"]), /^usage: listo/);
    assert.match(
      await b(["task", "add", "--help"]),
      /^usage: listo task add \[<task-id>\] "title" \[--after <task-id>\]\n {2}a new <task-id> is up to 4 characters/,
    );
    assert.match(await b(["task", "set-id", "--help"]), /^usage: listo task set-id <task-id> <new-task-id>\n {2}a new <task-id> is .*18\.1/);
    assert.equal((await b(["task", "--help"])).match(/a new <task-id> is/g)?.length, 1, "listo task --help: the note once");
    assert.equal(await b(["view", "-h"]), "usage: listo view [<task-id> | --all]");
    assert.equal(await b(app("note", "add", "7", "-h")), "✎ 7 · note added");
    assert.equal(await b(app("note", "add", "7", "--help")), "✎ 7 · note added");
    assert.match(await b(app("view", "7")), /NOTES\n {2}-h\n {2}\n {2}--help/);
  });

  test("--board only on commands that act on a board; never empty; values may start with -- via =", async () => {
    await seed();
    assert.match(await b(["board", "list", "--board", "app"], 2), /listo board list doesn't act on a selected board/);
    assert.match(await b(["tab", "list", "--board", "app"], 2), /takes no --board/);
    assert.match(await b(["view", "--board="], 2), /--board needs a board-id/);
    assert.equal(await b(app("board", "rename", "App 2")), "✓ app · renamed: App 2");
    assert.equal(await b(app("task", "set-status", "9", "blocked", "--reason=--no-verify is required")), "⛔ 9 · blocked: --no-verify is required");
  });

  test("errors exit 2: unknown command, missing verb, wrong arity, unknown flag, flag without value", async () => {
    assert.match(await b(["frob"], 2), /unknown command "listo frob"/);
    assert.match(await b(["task"], 2), /listo task needs a verb: add, move/);
    assert.match(await b(["step", "check", "7"], 2), /usage: listo step check <task-id> <step-number>/);
    assert.match(await b(app("step", "add", "7", "x", "--after", "1"), 2), /listo step add has no --after/);
    assert.match(await b(app("task", "set-status", "7", "blocked", "--reason"), 2), /--reason needs a value/);
  });
});

describe("the real executable", () => {
  test("prints one line to stdout and exits 0; errors go to stderr with exit 1", () => {
    const e = { ...process.env, ...env };
    delete e.BOARD;
    delete e.HC_TERMINAL_ID;
    let r = spawnSync(process.execPath, [MAIN, "board", "create", "app", "App"], { env: e, encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '✓ app · board "App" created\n');
    assert.equal(r.stderr, "");
    r = spawnSync(process.execPath, [MAIN, "--board", "app", "task", "rename", "7", "x"], { env: e, encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.equal(r.stderr, '✗ no task "7"\n');
    assert.ok(existsSync(join(env.LISTO_DIR!, "app.json")));
    assert.equal(JSON.parse(readFileSync(join(env.LISTO_DIR!, "app.json"), "utf8")).format_version, 6);
  });
});
