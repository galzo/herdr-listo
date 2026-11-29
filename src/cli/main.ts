#!/usr/bin/env node
// The `listo` command: read argv → router → controller → print one line → exit code.
// Exit codes: 0 ok, 1 failed, 2 bad usage.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "./router.ts";
import { CliError, createContext, type Ctx } from "./context.ts";
import { errorText } from "./presenters/errorLine.ts";
import { LockBusyError, LockLostError } from "../storage/fileLock.ts";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export async function run(argv: string[], env: NodeJS.ProcessEnv = process.env): Promise<RunResult> {
  let ctx: Ctx | undefined;
  try {
    const p = parse(argv);
    if ("help" in p) return { code: 0, stdout: p.help, stderr: "" };
    ctx = createContext({ env, boardFlag: p.boardFlag });
    return { code: 0, stdout: await p.route.run(ctx, p.args), stderr: "" };
  } catch (e) {
    if (e instanceof CliError) {
      // Only an action's errors list the boards, and an action always has a ctx.
      const boards = e.listBoards && ctx ? await ctx.repo.list().catch(() => []) : undefined;
      return { code: e.code, stdout: "", stderr: errorText(e.message, boards) };
    }
    if (e instanceof LockBusyError || e instanceof LockLostError) return { code: 1, stdout: "", stderr: errorText(e.message) };
    return { code: 1, stdout: "", stderr: errorText(`unexpected: ${(e as Error).message}`) };
  }
}

const invokedDirectly = (() => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const r = await run(process.argv.slice(2));
  if (r.stdout) process.stdout.write(`${r.stdout}\n`);
  if (r.stderr) process.stderr.write(`${r.stderr}\n`);
  process.exitCode = r.code;
}
