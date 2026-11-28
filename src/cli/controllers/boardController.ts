// view, context, list, create, archive, rename, and focus (deprecated: board tab set-current-task).
import { checkBoardId, checkLine, emptyBoard } from "../../domain/model.ts";
import * as op from "../../domain/operations.ts";
import { type Args, pos, usageError } from "../args.ts";
import { CliError, type Ctx, findTaskOrThrow, loadError } from "../context.ts";
import { boardText, taskText } from "../presenters/boardText.ts";
import { errorText } from "../presenters/errorLine.ts";
import { guideText } from "../presenters/guideText.ts";
import { FOCUS_ALIAS_NOTE, FOCUS_CLEAR_ALIAS_NOTE, lines } from "../presenters/resultLine.ts";
import { changeCurrentTask, statusOf } from "./tabController.ts";

/** The selected board's summary (what `board view` prints; every task with `all`, `--all`). */
async function boardView(ctx: Ctx, all = false): Promise<string> {
  return boardText(await ctx.load(), await ctx.bindings.all(), all, await ctx.tabId());
}

/** One task of the selected board, every field (what `board view <task-id>` prints). */
async function taskView(ctx: Ctx, id: string): Promise<string> {
  const board = await ctx.load();
  return taskText(board, findTaskOrThrow(board, id), await ctx.bindings.all(), await ctx.tabId());
}

export async function view(ctx: Ctx, a: Args): Promise<string> {
  const id = a.pos[0];
  const all = a.flags.all === true;
  if (id === undefined) return boardView(ctx, all);
  if (all) throw new CliError(`--all is for the whole board; a task's view always shows every field (usage: ${a.usage})`, { code: 2 });
  return taskView(ctx, id);
}

/** Everything an agent needs at the start of a session, in one read that never fails (exit 0):
 *  this tab's board (or why there is none, with the board list), optionally one task in full, and
 *  the guide. Used by the /board Claude Code skill, whose inline commands abort on a non-zero exit. */
export async function context(ctx: Ctx, a: Args): Promise<string> {
  const parts: string[] = [];
  try {
    parts.push(await boardView(ctx));
    const id = a.pos[0];
    if (id !== undefined) parts.push(await taskView(ctx, id));
  } catch (e) {
    if (!(e instanceof CliError)) throw e;
    parts.push(errorText(e.message, e.listBoards ? await ctx.repo.list() : undefined));
  }
  parts.push(guideText());
  return parts.join("\n\n");
}

export async function list(ctx: Ctx): Promise<string> {
  const boards = await ctx.repo.list();
  if (boards.length === 0) return `no boards yet: board create <board-id> "title"`;
  const bindings = Object.values(await ctx.bindings.all());
  const w = Math.max(...boards.map((b) => b.id.length));
  return boards
    .map((b) => {
      const tabs = bindings.filter((x) => x.board === b.id).map((x) => x.tab_name);
      return `${b.id.padEnd(w)}  ${b.title}  ${b.done}/${b.total}${tabs.length ? `  · tabs: ${tabs.join(", ")}` : ""}`;
    })
    .join("\n");
}

export async function create(ctx: Ctx, a: Args): Promise<string> {
  const id = pos(a, 0);
  const title = pos(a, 1);
  const e = checkBoardId(id) ?? checkLine("title", title);
  if (e) throw new CliError(e);
  const r = await ctx.repo.create(emptyBoard(id, title.trim()));
  if (!r.ok) throw new CliError(r.error);
  return lines.boardCreated(r.value);
}

export async function archive(ctx: Ctx, a: Args): Promise<string> {
  const r = await ctx.repo.archive(pos(a, 0));
  if (!r.ok) throw loadError(r);
  const n = await ctx.bindings.removeBoard(r.value.id);
  return lines.boardArchived(r.value, n);
}

export async function rename(ctx: Ctx, a: Args): Promise<string> {
  const title = pos(a, 0);
  const c = await ctx.update((b) => op.renameBoard(b, title));
  return lines.boardRenamed(c.board);
}

/** Deprecated alias (Q21): `board focus <id>` is `board tab set-current-task <id>` for this tab,
 *  `--clear` is `board tab clear-current-task`; the line says so. A --board must be this tab's. */
export async function focus(ctx: Ctx, a: Args): Promise<string> {
  const id = a.pos[0];
  const clear = a.flags.clear === true;
  if (clear === (id !== undefined)) throw usageError(a);
  if (ctx.boardFlag !== undefined) {
    const tabId = await ctx.tabId();
    const bound = tabId !== null ? (await ctx.bindings.get(tabId))?.board : undefined;
    if (bound !== undefined && bound !== ctx.boardFlag)
      throw new CliError(`this tab works on ${bound}, not ${ctx.boardFlag}: board focus sets this tab's current task`);
  }
  const hint = "board focus sets this tab's current task; use board tab set-current-task <task-id> --tab <tab>";
  const b = await changeCurrentTask(ctx, undefined, id ?? null, hint);
  return id === undefined
    ? `${lines.currentTaskCleared(null)} ${FOCUS_CLEAR_ALIAS_NOTE}`
    : `${lines.currentTaskSet(id, null, await statusOf(ctx, b.board, id))} ${FOCUS_ALIAS_NOTE}`;
}
