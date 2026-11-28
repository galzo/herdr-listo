// decision add (--answers), rename, remove.
import * as op from "../../domain/operations.ts";
import { type Args, flag, pos, positiveInt } from "../args.ts";
import type { Ctx } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";

export async function add(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const answers = flag(a, "answers");
  const c = await ctx.update((b) => op.addDecision(b, id, text, ctx.today(), answers));
  return lines.decisionAdded(c.board, id, answers);
}

export async function rename(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "decision-number");
  const text = pos(a, 2);
  const c = await ctx.update((b) => op.renameDecision(b, id, n, text));
  return lines.decisionRenamed(c.board, id, n);
}

export async function remove(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "decision-number");
  const c = await ctx.update((b) => op.removeDecision(b, id, n));
  return lines.decisionRemoved(c.board, id, n);
}
