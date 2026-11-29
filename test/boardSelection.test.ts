import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { currentTab } from "../src/herdr-core/currentTab.ts";
import { selectBoard } from "../src/cli/boardSelection.ts";
import type { Bindings } from "../src/domain/model.ts";
import { fakeHc } from "./fixtures/fake-hc.ts";

const labels = {
  t4: { "herdr.space": "sp1", "herdr.tab": "tbc2f53f", where: "my-space / api work" },
  t9: { "herdr.space": "sp1" },
};
const pathWithFake = `${fakeHc(labels)}:${process.env.PATH}`;
const bindings: Bindings = { tbc2f53f: { board: "my-app", current_task_id: null, tab_name: "api work", bound_at: "2026-11-16T00:00:00Z" } };

describe("currentTab (fake hc on PATH)", () => {
  test("reads herdr.tab and the tab name from the terminal's labels", async () => {
    const r = await currentTab({ HC_TERMINAL_ID: "t4", PATH: pathWithFake });
    assert.deepEqual(r, { kind: "tab", tab: { id: "tbc2f53f", name: "api work" } });
  });

  test("outside Herdr (no HC_TERMINAL_ID) → outside", async () => {
    assert.deepEqual(await currentTab({}), { kind: "outside" });
  });

  test("terminal without herdr.tab, or hc failing → error with a reason", async () => {
    const a = await currentTab({ HC_TERMINAL_ID: "t9", PATH: pathWithFake });
    assert.ok(a.kind === "error");
    assert.match(a.reason, /no herdr.tab label/);
    const b = await currentTab({ HC_TERMINAL_ID: "t77", PATH: pathWithFake });
    assert.ok(b.kind === "error");
    assert.match(b.reason, /no terminal t77/);
  });
});

describe("selectBoard", () => {
  const tabT4 = async () => ({ kind: "tab" as const, tab: { id: "tbc2f53f", name: "api work" } });
  const other = async () => ({ kind: "tab" as const, tab: { id: "tbOTHER", name: "scratch" } });
  const never = async (): Promise<never> => assert.fail("must not be asked");

  test("--board wins over LISTO_BOARD and the tab, without asking hc", async () => {
    assert.deepEqual(await selectBoard({ flag: "x", env: { LISTO_BOARD: "y" }, tab: never, bindings: never }), { ok: true, boardId: "x", source: "flag" });
  });

  test("LISTO_BOARD wins over the tab", async () => {
    assert.deepEqual(await selectBoard({ env: { LISTO_BOARD: "y" }, tab: never, bindings: never }), { ok: true, boardId: "y", source: "env" });
  });

  test("the tab's binding", async () => {
    assert.deepEqual(await selectBoard({ env: {}, tab: tabT4, bindings: async () => bindings }), {
      ok: true,
      boardId: "my-app",
      source: "tab",
    });
  });

  test("unbound tab / outside Herdr / unknown tab → errors", async () => {
    assert.deepEqual(await selectBoard({ env: {}, tab: other, bindings: async () => bindings }), { ok: false, why: "unbound-tab", tabName: "scratch" });
    assert.deepEqual(await selectBoard({ env: {}, tab: async () => ({ kind: "outside" }), bindings: never }), { ok: false, why: "outside-herdr" });
    const r = await selectBoard({ env: {}, tab: async () => ({ kind: "error", reason: "boom" }), bindings: never });
    assert.deepEqual(r, { ok: false, why: "tab-unknown", reason: "boom" });
  });

  test("end to end with the fake hc", async () => {
    const env = { HC_TERMINAL_ID: "t4", PATH: pathWithFake };
    const r = await selectBoard({ env, tab: () => currentTab(env), bindings: async () => bindings });
    assert.deepEqual(r, { ok: true, boardId: "my-app", source: "tab" });
  });
});
