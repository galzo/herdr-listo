// The taskboard mod. One View, four modes from props().mode:
//   (none)   the compact panel in Herdr's right panel; follows the active tab's binding
//   "full"   the full-view tab (props.board, props.task, props.part)
//   "menu"   the right-click status menu (a popup)
//   "reason" the Blocked…/Drop… reason prompt (a dialog)
// logic/props.ts checks the props (a menu or prompt missing a field closes itself). The state and
// its changes are in logic/panelState.ts.
// It reads the board files itself and never writes them: every click runs the `board` CLI.
// No polling: it waits on watchFolder(boardsDir), and Herdr re-renders it on focus changes.
import { View, div, type AsyncContext, type Context, type FocusHandle, type KeyEvent, type NativeElement } from "gpui-kit";
import { v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, focused, machines, nextCommand, notify, panes, props, setShared, shared, spaces, watchFolder } from "herdr";
import type { Board, Link, Status, Task } from "../../domain/model.ts";
import { boardsDir, emptySnapshot, ensureDir, isRelevant, loadSnapshot, type Snapshot } from "./boardFiles.ts";
import { act } from "./cliActions.ts";
import { listHeader, listRows } from "./compactList.ts";
import { taskHeader, taskRows } from "./compactTask.ts";
import { NO_DETAIL, detailRows, renderFull, type FullHost } from "./fullView.ts";
import { type PickerTab, pickerRows } from "./boardPicker.ts";
import { handleKey, type Nav as KeyNav } from "./logic/keys.ts";
import { clampSel, neighbourTask } from "./logic/rows.ts";
import { ForgetQueue } from "./logic/forgetQueue.ts";
import { type CurrentView, currentView } from "./logic/currentTask.ts";
import { LIST_PAD_PX, ROW_GAP } from "./logic/sizes.ts";
import {
  type FoldKey,
  type Folds,
  type FullState,
  type PanelState,
  closePicker,
  goBack,
  isOpen,
  newFullState,
  newPanelState,
  selectFullTask,
  showList,
  showTask,
  taskGone,
  toggleFold,
  togglePicker,
} from "./logic/panelState.ts";
import { parseGoto, parseProps } from "./logic/props.ts";
import { openFullView } from "./navigation.ts";
import { ReasonPrompt, StatusMenu, chooseStatus, openStatusMenu } from "./statusMenu.ts";
import { type Row, type Theme, colors } from "./widgets.ts";
import { FOCUS_COMMAND, parsePanelCommand } from "../../shared/commands.ts";
import { type ScrollTarget, fullViewBoard } from "../../shared/fullTab.ts";
import { GOTO_KEY, MOD_ID, PANELS_KEY } from "../../shared/names.ts";

type Mode = "panel" | "full" | "menu" | "reason" | "invalid";
type Nav = KeyNav<Context>;

/** Keys for a page with nothing to select (loading, no tab). */
const NO_NAV: Nav = { rows: [], sel: 0, setSel: () => {} };

/** How long a bound tab must stay missing from Herdr's tab list before its binding is removed. */
const FORGET_GRACE_MS = 10_000;

/** Herdr's `tabs` mod remembers which right-panel child each space had open and restores it when
 *  you come back, but only for the ids listed in shared PANELS_KEY ("workspace.panels", default
 *  ["files", "changes"]); anything else it closes. Listing MOD_ID there makes the Board
 *  remembered per space too. It adds no button: the tabs mod only draws Files and Changes.
 *  uninstall:local removes the entry again. */
function rememberPanelPerSpace(): void {
  const cur = shared(PANELS_KEY);
  const list = Array.isArray(cur) ? (cur as unknown[]) : ["files", "changes"];
  if (!list.includes(MOD_ID)) setShared(PANELS_KEY, [...list, MOD_ID]);
}

export default class Taskboard extends View implements FullHost {
  mode!: Mode;
  snap: Snapshot = emptySnapshot();
  loaded = false;
  handle!: FocusHandle;
  /** Panel state per Herdr tab id. */
  panels = new Map<string, PanelState>();
  full: FullState = newFullState();
  fullBoard: string | null = null;
  scroll!: ScrollHandle;
  pendingPart: ScrollTarget | null = null;
  lastGoto = 0;
  /** Rows of the last render, so mouse and keys act on what's on screen. */
  rows: Row[] = [];
  /** Removes the bindings of closed tabs (panel copy only). */
  forget: ForgetQueue | null = null;
  menu: StatusMenu | null = null;
  reason: ReasonPrompt | null = null;

  override init(_props: unknown, cx: AsyncContext): void {
    const p = parseProps(props());
    this.mode = p.mode;
    if (p.mode === "menu") return void (this.menu = new StatusMenu(cx, p));
    if (p.mode === "reason") return void (this.reason = new ReasonPrompt(cx, p));
    if (p.mode === "invalid") {
      // a menu or prompt opened without what it needs: nothing to show, so it closes
      if (p.overlay !== null) closeOverlay(p.overlay);
      return;
    }

    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    if (p.mode === "panel") rememberPanelPerSpace();
    if (p.mode === "full") {
      this.fullBoard = p.board;
      this.full = newFullState(p.task);
      this.pendingPart = p.part;
      this.lastGoto = Date.now();
    }

    cx.spawn(async (cx) => {
      await ensureDir();
      await this.reload();
      cx.notify();
      for (;;) {
        let paths: string[];
        try {
          paths = await watchFolder(boardsDir());
        } catch {
          await cx.sleep(5000); // folder missing or unwatchable: look again later
          await ensureDir();
          paths = [boardsDir()];
        }
        if (!isRelevant(paths)) continue;
        await this.reload();
        if (this.mode === "panel") this.lookForClosedTabs();
        cx.notify();
      }
    });

    if (this.mode === "panel") {
      const queue = (this.forget = new ForgetQueue({
        graceMs: FORGET_GRACE_MS,
        now: () => Date.now(),
        unbind: (id) => act.forget(id),
        recheck: () => this.lookForClosedTabs(),
      }));
      cx.spawn(async (cx) => queue.run((ms) => cx.sleep(ms)));
    }

    cx.spawn(async (cx) => {
      for (;;) {
        this.onCommand(await nextCommand());
        cx.notify();
      }
    });
  }

  /** A command from Herdr (`herdr-app do taskboard.<command>`, shared/commands.ts). */
  onCommand(c: string): void {
    if (c === FOCUS_COMMAND) this.handle.focus();
    // From the CLI (board panel focus <task-id> / board panel list), aimed at the tab it ran in:
    // change that tab's panel state, so it shows there whether or not that tab is on screen now.
    const req = parsePanelCommand(c);
    if (req && this.mode === "panel") {
      const tab = req.tab ?? this.tabId() ?? "";
      const s = this.panelFor(tab);
      if (req.kind === "task") showTask(s, req.task);
      else showList(s);
      if (tab === this.tabId()) this.handle.focus();
    }
  }

  async reload(): Promise<void> {
    try {
      this.snap = await loadSnapshot();
    } catch (e) {
      console.error(`taskboard: ${(e as Error).message}`);
    }
    this.loaded = true;
  }

  // ── Host ──────────────────────────────────────────────────────────────────

  get t(): Theme {
    return colors();
  }

  tabId(): string | null {
    return focused()?.tab ?? null;
  }

  /** The panel state of Herdr tab `tabId`, made on first use. */
  panelFor(tabId: string): PanelState {
    let s = this.panels.get(tabId);
    if (!s) this.panels.set(tabId, (s = newPanelState()));
    return s;
  }

  get state(): PanelState {
    return this.panelFor(this.tabId() ?? "");
  }

  /** Where the selection lives in this mode. */
  sel(): number {
    return this.mode === "full" ? this.full.sel : this.state.sel;
  }

  setSel(i: number): void {
    if (this.mode === "full") this.full.sel = i;
    else this.state.sel = i;
  }

  select(key: string, cx: Context): void {
    const i = this.rows.findIndex((r) => r.key === key);
    if (i >= 0) this.setSel(i);
    this.handle?.focus();
    cx.notify();
  }

  openTask(id: string, cx: Context): void {
    showTask(this.state, id);
    cx.notify();
  }

  back(cx: Context): void {
    goBack(this.state);
    cx.notify();
  }

  /** This view's folds: the full view's, or the shown tab's panel's. */
  folds(): Folds {
    return this.mode === "full" ? this.full.open : this.state.open;
  }

  isOpen(key: FoldKey): boolean {
    return isOpen(this.folds(), key);
  }

  toggleFold(key: FoldKey, cx: Context): void {
    toggleFold(this.folds(), key);
    cx.notify();
  }

  togglePicker(cx: Context): void {
    togglePicker(this.state);
    cx.notify();
  }

  openFull(boardId: string, task: string | null, part?: ScrollTarget): void {
    openFullView(boardId, this.snap.boards.get(boardId)?.title ?? boardId, task, part ?? null);
  }

  /** The panel: its tab's current task (if bound to `board`) and the other tabs'. The full view:
   *  every tab's (its own tab has no binding). */
  current(board: Board): CurrentView {
    return currentView(board, this.snap.bindings, this.mode === "panel" ? this.tabId() : null);
  }

  openMenu(boardId: string, task: string): void {
    const board = this.snap.boards.get(boardId);
    openStatusMenu(boardId, board?.title ?? boardId, task, board ? this.current(board).tab : null);
  }

  openLink(link: Link, cx: Context): void {
    if (link.url && /^https?:\/\//i.test(link.url)) return cx.open_url(link.url);
    const text = link.key ?? link.url ?? "";
    cx.write_to_clipboard(text);
    notify({ title: "Board", body: `Copied ${link.kind} ${text}`, level: "info", timeout: 2000 });
  }

  setStatus(boardId: string, task: string, status: Status): void {
    chooseStatus(boardId, task, status);
  }

  selectTask(id: string, cx: Context): void {
    if (this.full.task !== id) selectFullTask(this.full, id);
    this.handle.focus();
    cx.notify();
  }

  // ── keys ──────────────────────────────────────────────────────────────────

  /** J/K: previous/next task, in list order. */
  stepTask(board: Board, from: string | null, dir: 1 | -1): string | null {
    return neighbourTask(
      board.tasks.map((t) => t.id),
      from,
      dir,
    );
  }

  key(e: KeyEvent, cx: Context, nav: Nav): void {
    if (handleKey(e, nav, cx)) {
      cx.stop_propagation();
      cx.notify();
    }
  }

  // ── panel cleanup ─────────────────────────────────────────────────────────

  /** Tells the forget queue which bound tabs aren't open right now. Returns false (and tells it
   *  nothing) when Herdr's tab list can't be trusted: some machine's layout is still loading, or no
   *  tab exists at all, so a loading screen never looks like "every tab closed". Called on every
   *  redraw and reload; it only records, the queue's own task does the work (render can't start any). */
  lookForClosedTabs(): boolean {
    if (!this.forget) return false;
    const ms = machines();
    if (ms.length === 0 || !ms.every((m) => m.layout === "ready")) return false;
    const open = new Set(spaces().flatMap((s) => s.tabs.map((t) => t.id)));
    if (open.size === 0) return false;
    this.forget.observe(Object.keys(this.snap.bindings).filter((id) => !open.has(id)));
    return true;
  }

  // ── render ────────────────────────────────────────────────────────────────

  override render(): NativeElement | string {
    if (this.menu) return this.menu.render();
    if (this.reason) return this.reason.render();
    if (this.mode === "invalid") return "";
    return this.mode === "full" ? this.renderFullMode() : this.renderPanel();
  }

  frame(nav: Nav): NativeElement {
    return v_flex()
      .id("taskboard")
      .size_full()
      .bg(this.t.surface)
      .text_color(this.t.foreground)
      .track_focus(this.handle)
      .on_mouse_down("left", () => this.handle.focus())
      .on_key_down((e, cx) => this.key(e, cx, nav));
  }

  scrollList(rows: Row[], sel: number): NativeElement {
    return v_flex()
      .id("rows")
      .flex_1()
      .min_h(0)
      .py(LIST_PAD_PX)
      .gap(ROW_GAP)
      .overflow_y_scrollbar()
      .children(rows.map((r, i) => r.el(i === sel)));
  }

  message(text: string): NativeElement {
    return div().p(14).text_size(12.5).text_color(this.t.dim).child(text);
  }

  /** The panel: the board picker, a task's page, or the list, for the shown tab's board. */
  renderPanel(): NativeElement {
    this.lookForClosedTabs();
    const tabId = this.tabId();
    if (!this.loaded) return this.frame(NO_NAV).child(this.message("Loading boards…"));
    if (!tabId) return this.frame(NO_NAV).child(this.message("No tab is focused."));

    const binding = this.snap.bindings[tabId];
    const tabName =
      spaces()
        .flatMap((x) => x.tabs)
        .find((x) => x.id === tabId)?.name ?? tabId;
    // A full-view tab has no binding: mirror the board it shows.
    const mirrored = binding
      ? null
      : fullViewBoard(
          tabName,
          panes().some((p) => p.tab === tabId && p.mod === MOD_ID),
          this.snap.listing,
        );
    const boardId = binding?.board ?? mirrored;
    const board = boardId ? this.snap.boards.get(boardId) : undefined;
    const s = this.state;

    // Picker: unbound tab, a bound board that's gone, or ▾ opened.
    if (!board || s.pickerOpen) return this.renderPicker(s, board, { id: tabId, name: tabName, bound: binding?.board ?? null });
    if (s.page === "task") {
      const task = board.tasks.find((x) => x.id === s.task);
      if (task) return this.renderTaskPage(s, board, task);
      taskGone(s);
    }
    return this.renderList(s, board);
  }

  renderPicker(s: PanelState, board: Board | undefined, tab: PickerTab): NativeElement {
    const rows = pickerRows(
      this.t,
      this.snap,
      tab,
      (cx) => {
        closePicker(s);
        cx.notify();
      },
      (key, cx) => this.select(key, cx),
    );
    this.rows = rows;
    s.sel = clampSel(rows, s.sel);
    const nav: Nav = { rows, sel: s.sel, setSel: (i) => (s.sel = i) };
    if (board) nav.back = (cx) => this.back(cx);
    const head = board
      ? listHeader(this, board)
      : this.message(tab.bound ? `Board "${tab.bound}" is gone (archived or unreadable).` : `Tab "${tab.name}" has no board yet.`);
    return this.frame(nav).child(head).child(this.scrollList(rows, s.sel));
  }

  renderTaskPage(s: PanelState, board: Board, task: Task): NativeElement {
    const rows = taskRows(this, board, task);
    this.rows = rows;
    s.sel = clampSel(rows, s.sel);
    const nav: Nav = {
      rows,
      sel: s.sel,
      setSel: (i) => (s.sel = i),
      back: (cx) => this.back(cx),
      stepTask: (dir, cx) => {
        const id = this.stepTask(board, task.id, dir);
        if (id) this.openTask(id, cx);
      },
      openFull: () => this.openFull(board.id, task.id),
    };
    const tab = this.current(board).tab;
    if (tab !== null) nav.focusTask = () => void act.setCurrentTask(tab, task.id);
    return this.frame(nav)
      .child(taskHeader(this, board, task))
      .child(this.scrollList(rows, s.sel));
  }

  renderList(s: PanelState, board: Board): NativeElement {
    const rows = listRows(this, board);
    this.rows = rows;
    if (s.reselect !== null) {
      const want = s.reselect;
      const i = rows.findIndex((r) => r.task === want);
      s.sel = i >= 0 ? i : 0;
      s.reselect = null;
    }
    s.sel = clampSel(rows, s.sel);
    const selTask = () => rows[s.sel]?.task;
    const nav: Nav = {
      rows,
      sel: s.sel,
      setSel: (i) => (s.sel = i),
      stepTask: (dir) => {
        // J/K in the list: jump between task rows
        for (let i = s.sel + dir; i >= 0 && i < rows.length; i += dir) if (rows[i]?.task) return void (s.sel = i);
      },
      openFull: () => this.openFull(board.id, selTask() ?? null),
    };
    const tab = this.current(board).tab;
    if (tab !== null)
      nav.focusTask = () => {
        const id = selTask();
        if (id) void act.setCurrentTask(tab, id);
      };
    return this.frame(nav).child(listHeader(this, board)).child(this.scrollList(rows, s.sel));
  }

  renderFullMode(): NativeElement {
    if (!this.loaded) return this.frame(NO_NAV).child(this.message("Loading board…"));
    const board = this.fullBoard ? this.snap.boards.get(this.fullBoard) : undefined;
    if (!board) return this.frame(NO_NAV).child(this.message(`Board "${this.fullBoard ?? "?"}" not found (archived or unreadable).`));

    const g = parseGoto(shared(GOTO_KEY));
    if (g && g.n > this.lastGoto && g.board === board.id) {
      this.lastGoto = g.n;
      if (g.task) selectFullTask(this.full, g.task);
      this.pendingPart = g.part;
    }
    if (!this.full.task || !board.tasks.some((x) => x.id === this.full.task)) {
      // Start on a task some tab is on (the first in list order), else the first task.
      const others = this.current(board).others;
      this.full.task = (board.tasks.find((x) => others.has(x.id)) ?? board.tasks[0])?.id ?? null;
      this.full.sel = 0;
    }
    const task = board.tasks.find((x) => x.id === this.full.task);
    const detail = task ? detailRows(this, board, task) : NO_DETAIL;
    const rows = detail.all;
    this.rows = rows;
    this.full.sel = clampSel(rows, this.full.sel);
    const scrollTo = this.pendingPart;
    this.pendingPart = null;
    const nav: Nav = {
      rows,
      sel: this.full.sel,
      setSel: (i) => (this.full.sel = i),
      stepTask: (dir) => {
        const id = this.stepTask(board, this.full.task, dir);
        if (id && id !== this.full.task) selectFullTask(this.full, id);
      },
      // no focusTask: the full-view tab has no binding, so no current task of its own (f does nothing)
    };
    return this.frame(nav).child(renderFull(this, board, detail, this.full.sel, this.scroll, scrollTo));
  }
}
