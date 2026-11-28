// note add.
import * as op from "../../domain/operations.ts";
import { type Args, pos } from "../args.ts";
import type { Ctx } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";

export async function add(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  await ctx.update((b) => op.addNote(b, id, text));
  return lines.noteAdded(id);
}
