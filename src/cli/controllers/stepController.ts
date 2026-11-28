// step add/check/uncheck/rename/remove.
import * as op from "../../domain/operations.ts";
import { type Args, pos, positiveInt } from "../args.ts";
import type { Ctx } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";

export async function add(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.addStep(b, id, text));
  return lines.stepAdded(c.board, id);
}

async function setDone(ctx: Ctx, a: Args, done: boolean): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "step-number");
  const c = await ctx.update((b) => (done ? op.checkStep(b, id, n) : op.uncheckStep(b, id, n)));
  return lines.stepChecked(c.board, id, n, done);
}

export const check = (ctx: Ctx, a: Args) => setDone(ctx, a, true);
export const uncheck = (ctx: Ctx, a: Args) => setDone(ctx, a, false);

export async function rename(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "step-number");
  const text = pos(a, 2);
  const c = await ctx.update((b) => op.renameStep(b, id, n, text));
  return lines.stepRenamed(c.board, id, n);
}

export async function remove(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "step-number");
  const c = await ctx.update((b) => op.removeStep(b, id, n));
  return lines.stepRemoved(c.board, id, n);
}
