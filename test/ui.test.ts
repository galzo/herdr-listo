// board panel / board expand against a fake herdr-app and a fake Herdr home (layout + click state).
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../src/cli/main.ts";
import { withClicks } from "../src/herdr-core/herdrApp.ts";
import { boardSlot } from "../src/shared/slot.ts";
import { fakeHerdrApp } from "./fixtures/fake-herdr-app.ts";

const layout = {
  id: "root",
  type: "row",
  children: [
    {
      id: "panel",
      type: "column",
      hidden: true,
      children: [
        {
          id: "panel-body",
          type: "stack",
          active: "files",
          children: [
            { id: "files", type: "block", content: { mod: "files" } },
            { id: "taskboard", type: "block", content: { mod: "taskboard" } },
          ],
        },
      ],
    },
  ],
};

let env: NodeJS.ProcessEnv;
let log: string;
let home: string;
const clicks = (nodes: object) => writeFileSync(join(home, "layouts", ".state", "main-copy.json"), JSON.stringify({ nodes }));
const sent = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "tb-ui-"));
  mkdirSync(join(home, "layouts", ".state"), { recursive: true });
  writeFileSync(join(home, "layouts", "main-copy.json"), JSON.stringify(layout));
  log = join(home, "do.log");
  const tabs = [{ id: "tbfull000000000", name: "Board · My App" }];
  env = {
    HERDR_APP_HOME: home,
    TASKBOARD_DIR: join(home, "data", "boards"),
    PATH: `${fakeHerdrApp(tabs, { log })}:${process.env.PATH}`,
  };
  await run(["create", "app", "My App"], env);
  await run(["create", "other", "Other"], env);
  await run(["--board", "app", "task", "add", "7", "Seven"], env);
});

async function b(cmd: string[], code = 0): Promise<string> {
  const r = await run(cmd, env);
  assert.equal(r.code, code, `${cmd.join(" ")} → ${r.code}\n${r.stdout}${r.stderr}`);
  return code === 0 ? r.stdout : r.stderr;
}

test("withClicks applies Herdr's click state over the layout file", () => {
  assert.equal(boardSlot(withClicks(layout, {}))?.shown, false);
  assert.equal(boardSlot(withClicks(layout, { panel: { hidden: false }, "panel-body": { active: "taskboard" } }))?.shown, true);
  assert.equal(boardSlot(withClicks(layout, { panel: { hidden: false } }))?.shown, false, "panel open on Files");
});

describe("board panel", () => {
  test("open: selects the Board and shows the panel; already open does nothing", async () => {
    assert.equal(await b(["panel"]), "▤ Board panel open");
    assert.deepEqual(sent(), ['layout.select {"stack":"panel-body","child":"taskboard"}', 'layout.show {"id":"panel"}']);
    clicks({ panel: { hidden: false }, "panel-body": { active: "taskboard" } });
    assert.equal(await b(["panel", "open"]), "▤ Board panel already open");
    assert.equal(sent().length, 2);
  });

  test("open while the panel shows Files switches it to the Board", async () => {
    clicks({ panel: { hidden: false } });
    assert.equal(await b(["panel", "open"]), "▤ Board panel open");
    assert.equal(sent()[0], 'layout.select {"stack":"panel-body","child":"taskboard"}');
  });

  test("close hides only when the Board shows", async () => {
    assert.equal(await b(["panel", "close"]), "▤ Board panel already closed");
    clicks({ panel: { hidden: false }, "panel-body": { active: "taskboard" } });
    assert.equal(await b(["panel", "close"]), "▤ Board panel closed");
    assert.deepEqual(sent(), ['layout.hide {"id":"panel"}']);
  });

  test("focus opens it and sends taskboard.focus", async () => {
    assert.equal(await b(["panel", "focus"]), "▤ Board panel open, keyboard on it");
    assert.equal(sent().at(-1), "taskboard.focus {}");
  });

  test("focus <task-id>: opens that task in the sending tab's panel (or the active tab outside Herdr)", async () => {
    assert.equal(await b(["--board", "app", "panel", "focus", "7"]), "▤ Board panel open on task 7 (in the tab you're looking at)");
    assert.equal(sent().at(-1), "taskboard.task_-_7 {}");
    assert.match(await b(["--board", "app", "panel", "focus", "99"], 1), /no task "99" in app/);
    assert.match(await b(["--board", "app", "panel", "open", "7"], 2), /^✗ usage: board panel open$/m);
    assert.equal(await b(["panel", "list"]), "▤ Board panel on the task list (in the tab you're looking at)");
    assert.equal(sent().at(-1), "taskboard.list_- {}");
  });

  test("a layout without the Board, and a bad verb, are refused", async () => {
    writeFileSync(join(home, "layouts", "main-copy.json"), JSON.stringify({ id: "root", type: "row", children: [] }));
    assert.match(await b(["panel"], 1), /has no Board panel: run npm run install:local/);
    assert.match(await b(["panel", "wide"], 2), /unknown command "board panel wide": open, close, focus, list/);
  });

  test("--help per verb (focus --help is help, not a task id); bare panel --help lists the verbs", async () => {
    assert.equal(await b(["panel", "focus", "--help"]), "usage: board panel focus [<task-id>]");
    assert.equal(await b(["panel", "close", "-h"]), "usage: board panel close");
    const all = await b(["panel", "--help"]);
    for (const v of ["open", "close", "focus [<task-id>]", "list"]) assert.ok(all.includes(`usage: board panel ${v}`), v);
    assert.match(all, /bare `board panel` is `board panel open`/);
    assert.deepEqual(sent(), [], "help sends nothing to Herdr");
  });
});

describe("board expand", () => {
  test("selects the full-view tab when it's open in this space", async () => {
    assert.equal(await b(["--board", "app", "expand"]), "⤢ app · full view selected (already open)");
    assert.deepEqual(sent(), ['tab.select {"id":"tbfull000000000"}']);
  });

  test("otherwise opens a new full-view tab, on a task if given", async () => {
    assert.equal(await b(["--board", "other", "expand"]), "⤢ other · full view opened");
    await b(["--board", "other", "task", "add", "1", "One"]);
    assert.equal(await b(["--board", "other", "expand", "1"]), "⤢ other · full view opened on task 1");
    assert.deepEqual(sent(), [
      'tab.new {"name":"Board · Other","mod":"taskboard","props":{"mode":"full","board":"other"}}',
      'tab.new {"name":"Board · Other","mod":"taskboard","props":{"mode":"full","board":"other","task":"1"}}',
    ]);
    assert.match(await b(["--board", "other", "expand", "99"], 1), /no task "99" in other/);
  });
});
