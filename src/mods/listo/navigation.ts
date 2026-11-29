// Opening the full view: a tab whose only pane is this mod (props.mode "full"). If that board's
// full-view tab is already open, select it and tell it which task/part to show (shared goto).
import { run, setShared, spaces } from "herdr";
import { type ScrollTarget, fullViewTab } from "../../shared/fullTab.ts";
import { GOTO_KEY } from "../../shared/names.ts";
import type { Goto } from "./logic/props.ts";

export function openFullView(board: string, title: string, task: string | null, part: ScrollTarget | null = null): void {
  const tab = fullViewTab({ id: board, title }, task, part);
  const space = spaces().find((s) => s.active);
  const existing = space?.tabs.find((t) => t.name === tab.name);
  if (existing) {
    const g: Goto = { board, task, part, n: Date.now() };
    setShared(GOTO_KEY, g);
    run("tab.select", { id: existing.id });
    return;
  }
  run("tab.new", tab);
}
