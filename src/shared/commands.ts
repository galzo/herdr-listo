// Commands the CLI (and the toggle mod) send to the panel through Herdr (`herdr-app do
// taskboard.<command>`), which arrive at the mod's nextCommand(). Pure, so both sides share the format.
//   focus                     take the keyboard                          (board panel focus, cmd-shift-b)
//   task_<tab-id>_<task-id>   open <task-id>'s page in <tab-id>'s panel  (board panel focus <task-id>)
//   list_<tab-id>             back to the list in <tab-id>'s panel        (board panel list)
// "-" as the tab id means whichever tab is on screen (the CLI ran outside Herdr). Tab ids never
// contain "_", so the first "_" after the tab id ends it; task ids may contain it.

import { MOD_ID } from "./names.ts";

/** The name Herdr runs a mod command by: "taskboard.<command>". */
export const herdrCommand = (command: string): string => `${MOD_ID}.${command}`;

export const FOCUS_COMMAND = "focus";

export type PanelCommand = { kind: "task"; tab: string | null; task: string } | { kind: "list"; tab: string | null };

export function taskCommand(tab: string | null, task: string): string {
  return `task_${tab ?? "-"}_${task}`;
}

export function listCommand(tab: string | null): string {
  return `list_${tab ?? "-"}`;
}

export function parsePanelCommand(c: string): PanelCommand | null {
  const tab = (id: string | undefined) => (id === undefined || id === "-" ? null : id);
  const [, taskTab, task] = /^task_([^_]+)_(.+)$/.exec(c) ?? [];
  if (task !== undefined) return { kind: "task", tab: tab(taskTab), task };
  const [whole, listTab] = /^list_([^_]+)$/.exec(c) ?? [];
  if (whole !== undefined) return { kind: "list", tab: tab(listTab) };
  return null;
}
