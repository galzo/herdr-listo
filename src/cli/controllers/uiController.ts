// panel open|close|focus|list, expand: drive the Herdr app's UI. These change what's on screen, not
// the board; they need the Herdr app running.
import { FOCUS_COMMAND, herdrCommand, listCommand, taskCommand } from "../../shared/commands.ts";
import { fullViewTab } from "../../shared/fullTab.ts";
import type { Args } from "../args.ts";
import { CliError, type Ctx, findTaskOrThrow } from "../context.ts";
import { NO_BOARD_PANEL, cantReachHerdr, uiLines } from "../presenters/uiLine.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The panel hears commands once it's drawn: wait this long after showing it. */
const DRAW_MS = 200;

async function slot(ctx: Ctx) {
  let s;
  try {
    s = await ctx.app.boardSlot();
  } catch (e) {
    throw new CliError(cantReachHerdr(e));
  }
  if (!s) throw new CliError(NO_BOARD_PANEL);
  return s;
}

/** Shows the Board in the right panel. Returns whether it already showed. */
async function show(ctx: Ctx): Promise<boolean> {
  const s = await slot(ctx);
  if (s.shown) return true;
  if (s.stack) await ctx.app.do("layout.select", { stack: s.stack, child: s.slot });
  await ctx.app.do("layout.show", { id: s.panel });
  return false;
}

/** Shows the Board and, if it wasn't showing, waits until it can hear commands. */
async function showAndWait(ctx: Ctx): Promise<void> {
  if (!(await show(ctx))) await sleep(DRAW_MS);
}

/** This terminal's Herdr tab id, or null outside Herdr (the panel then acts on the tab on screen). */
async function thisTab(ctx: Ctx): Promise<string | null> {
  const here = await ctx.tab();
  return here.kind === "tab" ? here.tab.id : null;
}

/** `board panel open` (also bare `board panel`). */
export async function open(ctx: Ctx): Promise<string> {
  return uiLines.panelOpened(await show(ctx));
}

export async function close(ctx: Ctx): Promise<string> {
  const s = await slot(ctx);
  if (s.shown) await ctx.app.do("layout.hide", { id: s.panel });
  return uiLines.panelClosed(s.shown);
}

/** Keyboard on the panel; with a task id, that task's page in this tab's panel. */
export async function focus(ctx: Ctx, a: Args): Promise<string> {
  const task = a.pos[0];
  if (task !== undefined) findTaskOrThrow(await ctx.load(), task); // this tab's board: the task must be on it
  await showAndWait(ctx);
  if (task === undefined) {
    await ctx.app.do(herdrCommand(FOCUS_COMMAND));
    return uiLines.panelFocused();
  }
  const tab = await thisTab(ctx);
  await ctx.app.do(herdrCommand(taskCommand(tab, task)));
  return uiLines.panelOnTask(task, tab);
}

/** Back to the task list in this tab's panel. */
export async function list(ctx: Ctx): Promise<string> {
  await showAndWait(ctx);
  const tab = await thisTab(ctx);
  await ctx.app.do(herdrCommand(listCommand(tab)));
  return uiLines.panelOnList(tab);
}

/** Opens the board's full view (⤢): selects its tab if it's already open in this space, else opens
 *  a new tab, on <task-id> if given. */
export async function expand(ctx: Ctx, a: Args): Promise<string> {
  const board = await ctx.load();
  const task = a.pos[0];
  if (task !== undefined) findTaskOrThrow(board, task);
  const tab = fullViewTab(board, task);
  try {
    const existing = (await ctx.app.activeTabs()).find((t) => t.name === tab.name);
    if (existing) {
      await ctx.app.do("tab.select", { id: existing.id });
      return uiLines.fullViewSelected(board.id, task);
    }
    await ctx.app.do("tab.new", tab);
  } catch (e) {
    if (e instanceof CliError) throw e;
    throw new CliError(cantReachHerdr(e));
  }
  return uiLines.fullViewOpened(board.id, task);
}
