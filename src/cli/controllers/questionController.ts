// question add/answer/rename/remove.
import * as op from "../../domain/operations.ts";
import { type Args, pos } from "../args.ts";
import type { Ctx } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";

export async function add(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.addQuestion(b, id, text));
  return lines.questionAdded(id, c.questionId ?? "?");
}

export async function answer(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const qid = pos(a, 1);
  const c = await ctx.update((b) => op.answerQuestion(b, id, qid));
  return lines.questionAnswered(c.board, id, qid);
}

export async function rename(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const qid = pos(a, 1);
  const text = pos(a, 2);
  const c = await ctx.update((b) => op.renameQuestion(b, id, qid, text));
  return lines.questionRenamed(c.board, id, qid);
}

export async function remove(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const qid = pos(a, 1);
  const c = await ctx.update((b) => op.removeQuestion(b, id, qid));
  return lines.questionRemoved(c.board, id, qid);
}
