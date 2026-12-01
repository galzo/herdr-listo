// view, context; board list/create/archive/rename/set-summary/set-description/add-link/remove-link.
import { checkBoardId, checkLine, emptyBoard } from "../../domain/model.ts";
import * as op from "../../domain/operations.ts";
import { type Args, flag, pos, positiveInt } from "../args.ts";
import { CliError, type Ctx, findTaskOrThrow, loadError } from "../context.ts";
import { boardText, taskText } from "../presenters/boardText.ts";
import { errorText } from "../presenters/errorLine.ts";
import { guideText } from "../presenters/guideText.ts";
import { lines } from "../presenters/resultLine.ts";

/** The selected board's summary (what `listo view` prints; every task with `all`, `--all`). */
async function boardView(ctx: Ctx, all = false): Promise<string> {
  return boardText(await ctx.load(), await ctx.bindings.all(), all, await ctx.tabId());
}

/** One task of the selected board, every field (what `listo view <task-id>` prints). */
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
 *  this tab's board (or why there is none, with thelist), optionally one task in full, and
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
  if (boards.length === 0) return `no boards yet: listo board create <board-id> "title"`;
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

export async function setSummary(ctx: Ctx, a: Args): Promise<string> {
  const text = pos(a, 0);
  const c = await ctx.update((b) => op.setBoardSummary(b, text));
  return lines.boardSummarySet(c.board);
}

export async function setDescription(ctx: Ctx, a: Args): Promise<string> {
  const text = pos(a, 0);
  const c = await ctx.update((b) => op.setBoardDescription(b, text));
  return lines.boardDescriptionSet(c.board);
}

export async function addLink(ctx: Ctx, a: Args): Promise<string> {
  const kind = pos(a, 0);
  const c = await ctx.update((b) => op.addBoardLink(b, { kind, key: flag(a, "key"), url: flag(a, "url") }));
  return lines.boardLinkAdded(c.board);
}

export async function removeLink(ctx: Ctx, a: Args): Promise<string> {
  const n = positiveInt(a, 0, "link-number");
  const c = await ctx.update((b) => op.removeBoardLink(b, n));
  return lines.boardLinkRemoved(c.board, n);
}
