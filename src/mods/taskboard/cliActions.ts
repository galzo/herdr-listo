// Every click → the `board` CLI. The panel never writes files itself; the CLI does, and the folder
// watch brings the change back to every view. Argument lists come from argvFor (logic/argv.ts).
// The CLI is run by its installed path, so it works whatever PATH Herdr's exec has; plain `board`
// is the fallback when that path can't start.
import { exec, home, notify, type ExecResult } from "herdr";
import type { Status } from "../../domain/model.ts";
import { argvFor, type PanelAction } from "./logic/argv.ts";
import { unbindSucceeded } from "./logic/forgetQueue.ts";

/** How long one CLI run may take (it waits up to ~8 s for a busy lock). */
const CLI_TIMEOUT_MS = 15_000;

async function runBoard(args: string[]): Promise<ExecResult> {
  try {
    return await exec(`${home()}/.local/bin/board`, args, { timeout: CLI_TIMEOUT_MS });
  } catch {
    return exec("board", args, { timeout: CLI_TIMEOUT_MS });
  }
}

/** Runs an action; on failure shows the CLI's one-line error as a toast. */
async function run(action: PanelAction): Promise<boolean> {
  try {
    const r = await runBoard(argvFor(action));
    if (r.code === 0) return true;
    const line = (r.stderr || r.stdout).trim().split("\n")[0] ?? "failed";
    notify({ title: "Board", body: line.replace(/^✗ /, ""), level: "error" });
  } catch (e) {
    notify({ title: "Board", body: `couldn't run the board CLI (${(e as Error).message}); run npm run install:local`, level: "error" });
  }
  return false;
}

export const act = {
  checkStep: (board: string, task: string, step: number, done: boolean) => run({ kind: "checkStep", board, task, step, done }),
  answerQuestion: (board: string, task: string, question: string) => run({ kind: "answerQuestion", board, task, question }),
  /** Makes `task` the current task of tab `tab` (which must be bound to the task's board). */
  setCurrentTask: (tab: string, task: string) => run({ kind: "setCurrentTask", tab, task }),
  setStatus: (board: string, task: string, status: Status, reason?: string) => run({ kind: "setStatus", board, task, status, reason }),
  bind: (board: string, tab: string, tabName: string) => run({ kind: "bind", board, tab, tabName }),
  unbind: (tab: string) => run({ kind: "unbind", tab }),
  /** A closed tab's binding, from the forget queue: quiet (never toasts). True when it's gone. */
  forget: async (tab: string): Promise<boolean> => {
    try {
      return unbindSucceeded(await runBoard(argvFor({ kind: "unbind", tab })));
    } catch {
      return false;
    }
  },
};
