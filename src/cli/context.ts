// What every controller action gets: the repositories, the environment, today's date, and
// lazy lookups of the current tab and the selected board.
import { type Board, type ErrorCode, type Result, type Task, noTaskError } from "../domain/model.ts";
import type { Change } from "../domain/operations.ts";
import { BoardRepository } from "../storage/boardRepository.ts";
import { BindingRepository } from "../storage/bindingRepository.ts";
import { appHome, boardsDir } from "../storage/paths.ts";
import { herdrApp, type HerdrApp } from "../herdr-core/herdrApp.ts";
import { currentTab, runHc, type HcRunner, type TabLookup } from "../herdr-core/currentTab.ts";
import { selectBoard, type Selection } from "./boardSelection.ts";

/** A one-line failure. `listBoards` adds the board list under it; `code` 2 = usage error. */
export class CliError extends Error {
  readonly listBoards: boolean;
  readonly code: number;
  constructor(message: string, opts: { listBoards?: boolean; code?: number } = {}) {
    super(message);
    this.listBoards = opts.listBoards ?? false;
    this.code = opts.code ?? 1;
  }
}

export interface Ctx {
  repo: BoardRepository;
  bindings: BindingRepository;
  env: NodeJS.ProcessEnv;
  /** --board, if given. */
  boardFlag: string | undefined;
  today(): string;
  tab(): Promise<TabLookup>;
  /** The Herdr app: its UI (panel, full view) and its open tabs (for resolving a tab name). */
  app: HerdrApp;
  /** The selected board's id, or throws a CliError explaining how to pick one. */
  boardId(): Promise<string>;
  /** Loads the selected board, or throws. */
  load(): Promise<Board>;
  /** Load → apply → save the selected board under the lock, or throws with the op's error. */
  update(apply: (b: Board) => Result<Change>): Promise<Change>;
  /** update(), then, in the same lock, every tab whose current task was `from` follows it to
   *  `to(change)` (a new id, or null when the task is gone). Returns the change and how many tabs
   *  followed (task set-id / remove, Q21). */
  updateAndRetarget(apply: (b: Board) => Result<Change>, from: string, to: (c: Change) => string | null): Promise<{ change: Change; tabs: number }>;
  /** This terminal's Herdr tab id, or null (outside Herdr, or it can't be told). */
  tabId(): Promise<string | null>;
}

function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A failed board load or update as a CliError; the board list goes under it only when the board
 *  doesn't exist (not when it's archived or unreadable). */
export function loadError(r: { error: string; code?: ErrorCode }): CliError {
  return new CliError(r.error, { listBoards: r.code === "no-board" });
}

/** The task `id` on `board`, or a CliError saying it isn't there. */
export function findTaskOrThrow(board: Board, id: string): Task {
  const t = board.tasks.find((t) => t.id === id);
  if (!t) throw new CliError(noTaskError(id, board.id));
  return t;
}

export function selectionError(s: Exclude<Selection, { ok: true }>): CliError {
  switch (s.why) {
    case "unbound-tab":
      return new CliError(`this tab ("${s.tabName}") has no board: run \`board tab bind <board-id>\``, { listBoards: true });
    case "outside-herdr":
      return new CliError("no board selected: pass --board <board-id> or set BOARD (outside Herdr there is no tab binding)", { listBoards: true });
    case "tab-unknown":
      return new CliError(`no board selected (${s.reason}): pass --board <board-id>`, { listBoards: true });
  }
}

export function createContext(opts: { env?: NodeJS.ProcessEnv; boardFlag?: string; hc?: HcRunner } = {}): Ctx {
  const env = opts.env ?? process.env;
  const repo = new BoardRepository(boardsDir(env));
  const bindings = new BindingRepository(repo.dir, (fn) => repo.locked(fn));
  let tabPromise: Promise<TabLookup> | undefined;
  const tab = () => (tabPromise ??= currentTab(env, opts.hc ?? ((args) => runHc(args, env))));
  let idPromise: Promise<string> | undefined;

  const ctx: Ctx = {
    repo,
    bindings,
    env,
    boardFlag: opts.boardFlag,
    today: () => env.TASKBOARD_TODAY ?? localDate(),
    tab,
    app: herdrApp(appHome(env), env),
    boardId: () =>
      (idPromise ??= selectBoard({ flag: opts.boardFlag, env, tab, bindings: () => bindings.all() }).then((s) => {
        if (!s.ok) throw selectionError(s);
        return s.boardId;
      })),
    async load() {
      const id = await ctx.boardId();
      const r = await repo.load(id);
      if (!r.ok) throw loadError(r);
      return r.value;
    },
    async update(apply) {
      const id = await ctx.boardId();
      const r = await repo.update(id, apply);
      if (!r.ok) throw loadError(r);
      return r.value;
    },
    async updateAndRetarget(apply, from, to) {
      const id = await ctx.boardId();
      return repo.locked(async (guard) => {
        const r = await repo.updateLocked(id, apply, guard);
        if (!r.ok) throw loadError(r);
        const tabs = await bindings.retargetLocked(guard, id, from, to(r.value));
        return { change: r.value, tabs };
      });
    },
    async tabId() {
      const t = await tab();
      return t.kind === "tab" ? t.tab.id : null;
    },
  };
  return ctx;
}
