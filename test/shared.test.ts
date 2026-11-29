// src/shared/: what the CLI, the install scripts and the mods agree on (names, the full-view tab,
// the panel commands, where the Board sits in a layout), plus shared text helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardSlot } from "../src/shared/slot.ts";
import { fullTabName, fullViewBoard, fullViewTab } from "../src/shared/fullTab.ts";
import { FOCUS_COMMAND, herdrCommand, listCommand, parsePanelCommand, taskCommand } from "../src/shared/commands.ts";
import { plural } from "../src/shared/text.ts";

test("boardSlot finds the Board block, its stack and panel, and whether it shows", () => {
  const tree = (hidden: boolean, active: string) => ({
    id: "root",
    type: "row",
    children: [
      {
        id: "panel",
        type: "column",
        hidden,
        children: [
          {
            id: "panel-body",
            type: "stack",
            active,
            children: [
              { id: "files", content: { mod: "files" } },
              { id: "listo", content: { mod: "listo" } },
            ],
          },
        ],
      },
    ],
  });
  assert.deepEqual(boardSlot(tree(false, "listo")), { slot: "listo", stack: "panel-body", panel: "panel", shown: true });
  assert.equal(boardSlot(tree(true, "listo"))?.shown, false);
  assert.equal(boardSlot(tree(false, "files"))?.shown, false);
  assert.equal(boardSlot({ id: "root", type: "row", children: [] }), null);
});

test("fullViewBoard: a full-view tab mirrors its board; anything else doesn't", () => {
  const boards = [
    { id: "app", title: "My App" },
    { id: "x", title: "Other" },
  ];
  assert.equal(fullViewBoard(fullTabName("My App"), true, boards), "app");
  assert.equal(fullViewBoard(fullTabName("My App"), false, boards), null, "a terminal tab named like it doesn't count");
  assert.equal(fullViewBoard("My App", true, boards), null);
  assert.equal(fullViewBoard(fullTabName("Gone"), true, boards), null);
});

test("panel commands: the CLI's format round-trips; tab ids end at the first _", () => {
  assert.deepEqual(parsePanelCommand(taskCommand("tbd7fd3fbc", "4a")), { kind: "task", tab: "tbd7fd3fbc", task: "4a" });
  assert.deepEqual(parsePanelCommand(taskCommand(null, "a_b")), { kind: "task", tab: null, task: "a_b" });
  assert.deepEqual(parsePanelCommand(listCommand("tbd7fd3fbc")), { kind: "list", tab: "tbd7fd3fbc" });
  assert.deepEqual(parsePanelCommand(listCommand(null)), { kind: "list", tab: null });
  assert.equal(parsePanelCommand("focus"), null);
});

test("fullViewTab: the tab.new args listo expand and ⤢ both send; absent task/part left out", () => {
  const b = { id: "app", title: "My App" };
  assert.deepEqual(fullViewTab(b), { name: "Listo · My App", mod: "listo", props: { mode: "full", board: "app" } });
  assert.deepEqual(fullViewTab(b, null, null).props, { mode: "full", board: "app" });
  assert.deepEqual(fullViewTab(b, "7", "questions").props, { mode: "full", board: "app", task: "7", part: "questions" });
});

test("herdrCommand: mod commands run as listo.<command>", () => {
  assert.equal(herdrCommand(FOCUS_COMMAND), "listo.focus");
  assert.equal(herdrCommand(listCommand(null)), "listo.list_-");
});

test("plural", () => {
  assert.equal(plural(0, "task"), "0 tasks");
  assert.equal(plural(1, "task"), "1 task");
  assert.equal(plural(2, "open question"), "2 open questions");
});
