// task add/move/rename/set-id/set-status/set-summary/set-description/set-goal/set-next/add-link/remove-link/remove.
import { STATUSES, isStatus } from "../../domain/model.ts";
import * as op from "../../domain/operations.ts";
import { type Args, flag, pos, positiveInt } from "../args.ts";
import { CliError, type Ctx } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";

export async function add(ctx: Ctx, a: Args): Promise<string> {
  const id = a.pos.length === 2 ? pos(a, 0) : undefined;
  const title = pos(a, a.pos.length - 1);
  const after = flag(a, "after");
  const c = await ctx.update((b) => op.addTask(b, { id, title, after }));
  return lines.taskAdded(c.board, c.taskId ?? title, after);
}

export async function move(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const before = flag(a, "before");
  const after = flag(a, "after");
  if (before !== undefined && after === undefined) {
    const c = await ctx.update((b) => op.moveTask(b, id, { before }));
    return lines.taskMoved(c.board, id, `before ${before}`);
  }
  if (after !== undefined && before === undefined) {
    const c = await ctx.update((b) => op.moveTask(b, id, { after }));
    return lines.taskMoved(c.board, id, `after ${after}`);
  }
  throw new CliError("task move needs exactly one of --before <task-id> / --after <task-id>", { code: 2 });
}

export async function rename(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const title = pos(a, 1);
  const c = await ctx.update((b) => op.renameTask(b, id, title));
  return lines.taskRenamed(c.board, id);
}

export async function setId(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const newId = pos(a, 1);
  const r = await ctx.updateAndRetarget(
    (b) => op.setTaskId(b, id, newId),
    id,
    () => newId,
  );
  return lines.taskIdSet(id, newId, r.tabs);
}

export async function setStatus(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const status = pos(a, 1);
  if (!isStatus(status)) throw new CliError(`bad status "${status}": use ${STATUSES.join("|")}`, { code: 2 });
  const reason = flag(a, "reason");
  const c = await ctx.update((b) => op.setStatus(b, id, status, reason));
  return lines.statusSet(c.board, id, status);
}

export async function setSummary(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.setSummary(b, id, text));
  return lines.summarySet(c.board, id);
}

export async function setDescription(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.setDescription(b, id, text));
  return lines.descriptionSet(c.board, id);
}

export async function setGoal(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.setGoal(b, id, text));
  return lines.goalSet(c.board, id);
}

export async function setNext(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const text = pos(a, 1);
  const c = await ctx.update((b) => op.setNext(b, id, text));
  return lines.nextSet(c.board, id);
}

export async function addLink(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const kind = pos(a, 1);
  const c = await ctx.update((b) => op.addLink(b, id, { kind, key: flag(a, "key"), url: flag(a, "url") }));
  return lines.linkAdded(c.board, id);
}

export async function removeLink(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const n = positiveInt(a, 1, "link-number");
  const c = await ctx.update((b) => op.removeLink(b, id, n));
  return lines.linkRemoved(c.board, id, n);
}

export async function remove(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const r = await ctx.updateAndRetarget(
    (b) => op.removeTask(b, id),
    id,
    () => null,
  );
  return lines.taskRemoved(r.change.board, id, r.tabs);
}
