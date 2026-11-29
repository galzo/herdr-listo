// The argument lists the panel passes to the `listo` CLI, built in one place so the CLI's router can
// never misread them: flags first as one word (`--name=value`, so a value may start with "--"), then
// "--", then the positionals. All user text sits after "--", so it can never be taken for a flag or
// for --help. Pure, so a Node test runs every action through the real router.
import type { Status } from "../../../domain/model.ts";

export type PanelAction =
  | { kind: "checkStep"; board: string; task: string; step: number; done: boolean }
  | { kind: "answerQuestion"; board: string; task: string; question: string }
  | { kind: "setCurrentTask"; tab: string; task: string }
  | { kind: "setStatus"; board: string; task: string; status: Status; reason?: string }
  | { kind: "bind"; board: string; tab: string; tabName: string }
  | { kind: "unbind"; tab: string };

export function argvFor(a: PanelAction): string[] {
  switch (a.kind) {
    case "checkStep":
      return ["step", a.done ? "check" : "uncheck", `--board=${a.board}`, "--", a.task, String(a.step)];
    case "answerQuestion":
      return ["question", "answer", `--board=${a.board}`, "--", a.task, a.question];
    case "setCurrentTask":
      return ["tab", "set-current-task", `--tab=${a.tab}`, "--", a.task];
    case "setStatus":
      return ["task", "set-status", `--board=${a.board}`, ...(a.reason !== undefined ? [`--reason=${a.reason}`] : []), "--", a.task, a.status];
    case "bind":
      return ["tab", "bind", `--tab=${a.tab}`, `--tab-name=${a.tabName}`, "--", a.board];
    case "unbind":
      return ["tab", "unbind", `--tab=${a.tab}`];
  }
}
