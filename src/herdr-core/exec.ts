// Running Herdr's command-line tools (`hc`, `herdr-app`): one way to run them, one rule for the
// error line. Callers narrow execJson's `unknown` themselves.
import { execFile } from "node:child_process";
import { isPlainObject } from "../domain/model.ts";

const TIMEOUT_MS = 5000;
const MAX_BUFFER = 4 * 1024 * 1024;

const firstLine = (s: string): string => s.trim().split("\n")[0] ?? "";

/** The one-line reason a run failed: the tool's JSON {"error"} if it printed one, else the first
 *  line of its stderr, then its stdout, then `fallback`, then Node's own message. */
function failure(stdout: string, stderr: string, error: Error, fallback: string | undefined): string {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (isPlainObject(parsed) && typeof parsed.error === "string" && parsed.error) return parsed.error;
  } catch {
    // not JSON
  }
  return firstLine(stderr) || firstLine(stdout) || fallback || firstLine(error.message);
}

/** Runs `cmd args` and resolves with its stdout; rejects with a one-line Error. `fallback` is the
 *  message when the tool printed nothing. */
export function execText(cmd: string, args: string[], env: NodeJS.ProcessEnv, fallback?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { env, timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
      if (error) reject(new Error(failure(stdout, stderr, error, fallback)));
      else resolve(stdout);
    });
  });
}

/** execText, then JSON.parse. Unchecked: the caller narrows the result. */
export async function execJson(cmd: string, args: string[], env: NodeJS.ProcessEnv, fallback?: string): Promise<unknown> {
  const text = await execText(cmd, args, env, fallback);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${[cmd, ...args.slice(0, 1)].join(" ")} printed something unexpected`);
  }
}
