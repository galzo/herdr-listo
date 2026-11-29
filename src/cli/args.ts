// Parsed command-line arguments: positionals and --flags, plus the helpers controllers read them with.
import { CliError } from "./context.ts";

export interface Args {
  pos: string[];
  flags: Record<string, string | true>;
  /** The route's usage line, for usage errors the router's arity check can't catch. */
  usage: string;
}

/** A usage error (exit 2) that prints the command's usage line. */
export function usageError(a: Pick<Args, "usage">): CliError {
  return new CliError(`usage: ${a.usage}`, { code: 2 });
}

/** Positional `i`. The router's min/max make it present; a missing one is a usage error. */
export function pos(a: Args, i: number): string {
  const v = a.pos[i];
  if (v === undefined) throw usageError(a);
  return v;
}

/** Positional `i` as a 1-based number (a step, link or decision number). */
export function positiveInt(a: Args, i: number, what: string): number {
  const v = pos(a, i);
  if (!/^[1-9][0-9]*$/.test(v)) throw new CliError(`bad ${what} "${v}": use 1, 2, 3… as \`listo view <task-id>\` lists them`, { code: 2 });
  return Number(v);
}

/** A flag's string value, or undefined. */
export function flag(a: Args, name: string): string | undefined {
  const v = a.flags[name];
  return typeof v === "string" ? v : undefined;
}
