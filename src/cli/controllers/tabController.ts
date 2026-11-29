// tab bind/unbind/list/set-current-task/clear-current-task. A tab is this terminal's Herdr tab, or
// --tab <tab-id> (the panel passes it, since its commands don't run in a terminal).
import type { Binding, Bindings, Status } from "../../domain/model.ts";
import { currentTaskOf } from "../../domain/boardSummary.ts";
import { TAB_ID, type Tab } from "../../herdr-core/herdrApp.ts";
import { type Args, flag, pos } from "../args.ts";
import { CliError, type Ctx, loadError } from "../context.ts";
import { lines } from "../presenters/resultLine.ts";
import { NO_BOARD } from "../../shared/names.ts";

/** This terminal's tab. `hint`: what to do instead when there is none. */
async function thisTab(ctx: Ctx, hint = "pass --tab <tab-id>"): Promise<Tab> {
  const t = await ctx.tab();
  if (t.kind === "tab") return t.tab;
  if (t.kind === "outside") throw new CliError(`not in a Herdr terminal: ${hint}`, { code: 2 });
  throw new CliError(`can't tell which tab this is (${t.reason}): ${hint}`);
}

/** --tab matches a tab id, else a bound tab's name (must be unique). */
function resolveTab(bindings: Bindings, ref: string): string {
  if (bindings[ref]) return ref;
  const byName = Object.entries(bindings).filter(([, b]) => b.tab_name === ref);
  const [only, ...others] = byName;
  if (only && others.length === 0) return only[0];
  if (byName.length > 1) throw new CliError(`several tabs are named "${ref}": use the tab id (listo tab list)`);
  return ref;
}

/** `bind --tab <value>`: a value shaped like a Herdr tab id is taken as is (the panel's case: one
 *  process, no lookup); anything else is a tab name, resolved through `herdr-app ls`. Only bind
 *  checks this: unbind must work for closed tabs, which `ls` no longer lists. */
async function tabForBind(ctx: Ctx, value: string, all: Bindings, nameFlag: string | undefined): Promise<Tab> {
  if (TAB_ID.test(value)) return { id: value, name: nameFlag ?? all[value]?.tab_name ?? value };
  let tabs;
  try {
    tabs = await ctx.app.allTabs();
  } catch (e) {
    throw new CliError(`can't look up tab "${value}" (${(e as Error).message}): pass the tab id instead`);
  }
  const hits = tabs.filter((t) => t.name === value);
  const [hit, ...more] = hits;
  if (!hit) throw new CliError(`unknown tab "${value}": pass an open tab's name or id`);
  if (more.length > 0) throw new CliError(`several tabs are named "${value}": pass the tab id`);
  return { id: hit.id, name: nameFlag ?? hit.name };
}

export async function bind(ctx: Ctx, a: Args): Promise<string> {
  const boardId = pos(a, 0);
  const r = await ctx.repo.load(boardId);
  if (!r.ok) throw loadError(r);
  const tabFlag = flag(a, "tab");
  const all = await ctx.bindings.all();
  const tab = tabFlag !== undefined ? await tabForBind(ctx, tabFlag, all, flag(a, "tab-name")) : await thisTab(ctx);
  const was = all[tab.id]?.board;
  // Re-binding to the same board keeps the tab's current task; another board starts with none.
  const current = was === boardId ? (all[tab.id]?.current_task_id ?? null) : null;
  await ctx.bindings.set(tab.id, { board: boardId, current_task_id: current, tab_name: tab.name, bound_at: new Date().toISOString() });
  return lines.tabBound(tab.name, boardId, was);
}

export async function unbind(ctx: Ctx, a: Args): Promise<string> {
  const allFlag = flag(a, "all");
  const tabFlag = flag(a, "tab");
  if (allFlag !== undefined && tabFlag !== undefined) throw new CliError("use --tab or --all, not both", { code: 2 });
  if (allFlag !== undefined) return lines.tabsUnboundFromBoard(allFlag, await ctx.bindings.removeBoard(allFlag));
  const all = await ctx.bindings.all();
  const tabId = tabFlag !== undefined ? resolveTab(all, tabFlag) : (await thisTab(ctx)).id;
  const old = await ctx.bindings.remove(tabId);
  if (!old) throw new CliError(tabFlag !== undefined ? `tab "${tabFlag}" ${NO_BOARD}` : `this tab ${NO_BOARD}`);
  return lines.tabUnbound(old.tab_name, old.board);
}

/** Each tab: its board, its current task (▶, when set and still on the board), its id. */
export async function list(ctx: Ctx): Promise<string> {
  const all = Object.entries(await ctx.bindings.all());
  if (all.length === 0) return "no tab bindings: listo tab bind <board-id>";
  const boards = new Map(await Promise.all([...new Set(all.map(([, b]) => b.board))].map(async (id) => [id, await ctx.repo.load(id)] as const)));
  const current = (b: Binding) => {
    const r = boards.get(b.board);
    return r?.ok ? currentTaskOf(r.value, b) : null;
  };
  const w = Math.max(...all.map(([, b]) => b.tab_name.length));
  return all
    .map(([id, b]) => {
      const cur = current(b);
      return `${b.tab_name.padEnd(w)} → ${b.board}${cur !== null ? ` · ▶ ${cur}` : ""}   (${id})`;
    })
    .join("\n");
}

/** Sets (or, with null, clears) a tab's current task: `tabRef` (--tab, an id or a bound tab's
 *  name), else this tab. The tab must be bound, and the task must be on its board (checked under
 *  the lock). `hint`: what to do outside Herdr. Returns the binding as saved. */
export async function changeCurrentTask(ctx: Ctx, tabRef: string | undefined, taskId: string | null, hint?: string): Promise<Binding> {
  const tabId = tabRef !== undefined ? resolveTab(await ctx.bindings.all(), tabRef) : (await thisTab(ctx, hint ?? "pass --tab <tab-id-or-name>")).id;
  const r = await ctx.bindings.setCurrentTask(tabId, taskId, (id) => ctx.repo.load(id));
  if (r.ok) return r.value;
  if (r.code === "no-binding") {
    const who = tabRef !== undefined ? `tab "${tabRef}"` : "this tab";
    throw new CliError(`${who} ${NO_BOARD}: run \`listo tab bind <board-id>${tabRef !== undefined ? " --tab <tab>" : ""}\` first`);
  }
  throw loadError(r);
}

/** A task's status, for the "still todo" reminder; undefined if the board can't be read now. */
export async function statusOf(ctx: Ctx, boardId: string, taskId: string): Promise<Status | undefined> {
  const r = await ctx.repo.load(boardId);
  return r.ok ? r.value.tasks.find((t) => t.id === taskId)?.status : undefined;
}

export async function setCurrentTask(ctx: Ctx, a: Args): Promise<string> {
  const tabRef = flag(a, "tab");
  const id = pos(a, 0);
  const b = await changeCurrentTask(ctx, tabRef, id);
  return lines.currentTaskSet(id, tabRef !== undefined ? b.tab_name : null, await statusOf(ctx, b.board, id));
}

export async function clearCurrentTask(ctx: Ctx, a: Args): Promise<string> {
  const tabRef = flag(a, "tab");
  const b = await changeCurrentTask(ctx, tabRef, null);
  return lines.currentTaskCleared(tabRef !== undefined ? b.tab_name : null);
}
