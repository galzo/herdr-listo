// Right panel: the summary list. CURRENT TASK (this tab's current task, Q21; only when the tab is
// bound to the board), DOING, BLOCKED, UP NEXT (each cut at 10 by sectionCut, the rest behind
// "N more (show all)", which spreads out inline), DONE folded. DOING, BLOCKED and UP NEXT rows end
// in a warning-coloured `?N` while the task has open questions. A task that is the current task of
// another tab bound to this board carries a dim "◆ <tab>" tag. Everything comes from boardSummary,
// like `listo view`.
import { div, type Context, type NativeElement } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { type Board, isClosed } from "../../domain/model.ts";
import { sectionCut, suggestedNext, summarizeBoard, type TaskSummary } from "../../domain/boardSummary.ts";
import { boardDescriptionView } from "./logic/clamp.ts";
import { tabTags } from "./logic/currentTask.ts";
import type { FoldKey, Section } from "./logic/panelState.ts";
import { questionBadge } from "./logic/questions.ts";
import { idColumnPx } from "./logic/sizes.ts";
import type { Host } from "./state.ts";
import { type Row, foldRow, headerBar, hint, iconButton, linkChips, progress, rowBox, statusColor } from "./widgets.ts";
import { plural } from "../../shared/text.ts";

/** A foldable section (all but DONE): its header, then its rows unless folded. */
function sectionRows(h: Host, id: Section, label: string, count: number | null, body: () => Row[]): Row[] {
  const head = foldRow(h, `h-${id}`, label, id, count);
  return h.isOpen(id) ? [head, ...body()] : [head];
}

/** A section's task rows, cut by sectionCut: the first 10 and "N more (show all)", or, spread out
 *  (`all`), every task and "show fewer ▴". Short sections show every task with no button. */
function cutRows(h: Host, id: Section, all: FoldKey, tasks: TaskSummary[], row: (s: TaskSummary) => Row): Row[] {
  const shown = sectionCut(tasks.length);
  if (shown === tasks.length) return tasks.map(row);
  const spread = h.isOpen(all);
  const t = h.t;
  const key = `more-${id}`;
  const toggle = (cx: Context) => h.toggleFold(all, cx);
  return [
    ...(spread ? tasks : tasks.slice(0, shown)).map(row),
    {
      key,
      selectable: true,
      enter: toggle,
      el: (sel) =>
        // A link, centred on its row: accent colour, underlined on hover.
        rowBox(t, key, sel)
          .justify_center()
          .on_click((_e, cx) => {
            h.select(key, cx);
            toggle(cx);
          })
          .child(
            div()
              .id(`${key}-label`)
              .text_size(11.5)
              .text_color(t.accent)
              .hover((x) => x.underline())
              .child(spread ? "show fewer ▴" : `${tasks.length - shown} more (show all) ▾`),
          ),
    },
  ];
}

/** The dim "◆ <tab>" tags: the other tabs whose current task it is. */
function tagEls(h: Host, tags: string[]): NativeElement[] {
  return tags.map((tag) => div().flex_none().max_w(120).truncate().text_size(10.5).text_color(h.t.dim).child(tag));
}

/** One task on one line; right-click opens the status menu. `extra`: the blocked reason.
 *  `badge`: the `?N` open-question count (DOING, BLOCKED, UP NEXT). `tags`: tagEls'. */
function taskRow(h: Host, board: Board, s: TaskSummary, opts: { extra?: string; badge?: boolean; tags?: string[] } = {}): Row {
  const extra = opts.extra;
  const badge = opts.badge === true ? questionBadge(s.openQuestions) : null;
  const tags = opts.tags ?? [];
  const t = h.t;
  const key = `task-${s.id}`;
  return {
    key,
    selectable: true,
    task: s.id,
    enter: (cx) => h.openTask(s.id, cx),
    el: (sel) =>
      rowBox(t, key, sel)
        .on_click((_e, cx) => {
          h.select(key, cx);
          h.openTask(s.id, cx);
        })
        .on_mouse_down("right", (_e, cx) => {
          h.select(key, cx);
          h.openMenu(board.id, s.id);
        })
        .child(div().w(idColumnPx(11.5)).flex_none().text_size(11.5).text_color(t.dim).child(s.id))
        // The title, and under it (wrapping, not cut) the reason of a blocked task.
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .when(extra !== undefined && extra !== "", (el) => el.py(3))
            .child(
              div()
                .truncate()
                .text_size(12.5)
                .text_color(s.status === "dropped" ? t.dim : t.foreground)
                .child(s.title),
            )
            .when(extra !== undefined && extra !== "", (el) =>
              el.child(
                div()
                  .text_size(11.5)
                  .text_color(statusColor(t, s.status))
                  .child(extra ?? ""),
              ),
            ),
        )
        .children(tagEls(h, tags))
        .children(badge ? [div().flex_none().text_size(11).font_semibold().text_color(t.blocked).child(badge)] : []),
  };
}

/** The CURRENT TASK card. `tags`: other tabs whose current task it is too. */
function currentRow(h: Host, board: Board, f: TaskSummary, next: TaskSummary | null, tags: string[]): Row {
  const t = h.t;
  const key = `current-${f.id}`;
  const finished = isClosed(f.status);
  return {
    key,
    selectable: true,
    task: f.id,
    enter: (cx) => h.openTask(f.id, cx),
    el: (sel) =>
      v_flex()
        .id(key)
        .mx(6)
        .px(10)
        .py(8)
        .gap(3)
        .rounded(8)
        .border_1()
        .border_color(sel ? t.accent : t.border)
        .bg(t.raised)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          h.select(key, cx);
          h.openTask(f.id, cx);
        })
        .on_mouse_down("right", (_e, cx) => {
          h.select(key, cx);
          h.openMenu(board.id, f.id);
        })
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(div().text_color(statusColor(t, f.status)).text_size(12).child("▶"))
            .child(div().w(idColumnPx(11.5)).flex_none().text_size(11.5).text_color(t.dim).child(f.id))
            .child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().text_color(t.foreground).child(f.title))
            .children(tagEls(h, tags))
            .when(f.stepsTotal > 0, (el) => el.child(progress(t, f.stepsDone, f.stepsTotal, 44))),
        )
        .when(f.status === "blocked" && Boolean(f.reason), (el) =>
          el.child(div().pl(18).truncate().text_size(11.5).text_color(statusColor(t, "blocked")).child(`blocked: ${f.reason}`)),
        )
        .children(f.next ? [div().pl(18).truncate().text_size(12).text_color(t.muted).child(`next: ${f.next.text}`)] : [])
        .when(finished, (el) =>
          el.child(
            div()
              .pl(18)
              .truncate()
              .text_size(11.5)
              .text_color(t.accent)
              .child(next ? `${f.status}: next is ${next.id} ${next.title} (select it, press f)` : `${f.status}: pick the next task (select it, press f)`),
          ),
        )
        .when(f.openQuestions > 0, (el) =>
          el.child(
            div()
              .pl(18)
              .text_size(11.5)
              .text_color(t.blocked)
              .child(`⚠ ${plural(f.openQuestions, "open question")}`),
          ),
        ),
  };
}

/** The board's own top (Q23): its links as chips, then its summary cut to about two lines, and
 *  "full ▾" swapping in the long description. Nothing for a board without them. */
function boardTopRows(h: Host, board: Board): Row[] {
  const t = h.t;
  const rows: Row[] = [];
  if (board.links.length)
    rows.push({
      key: "board-links",
      selectable: false,
      el: () =>
        div()
          .px(10)
          .pt(6)
          .child(linkChips(h, "board-link", board.links)),
    });
  const open = h.isOpen("boardDescription");
  const v = boardDescriptionView(board.summary, board.description, open);
  // "full ▾" is a click-only link at the end of the text, not a selectable row, so the keyboard
  // selection still starts on the current task.
  if (v.text)
    rows.push({
      key: "board-desc",
      selectable: false,
      el: () =>
        v_flex()
          .px(10)
          .pt(4)
          .child(
            div()
              .text_size(12)
              .text_color(t.muted)
              .child(TextView.markdown(`board-desc-${board.id}-${open ? "full" : "short"}`, v.text).selectable(true)),
          )
          .when(v.toggle, (el) =>
            el.child(
              div()
                .id("board-desc-toggle")
                .cursor_pointer()
                .text_size(11.5)
                .text_color(t.accent)
                .hover((x) => x.underline())
                .on_click((_e, cx) => h.toggleFold("boardDescription", cx))
                .child(open ? "short ▴" : "full ▾"),
            ),
          ),
    });
  if (rows.length) rows.push({ key: "board-top-end", selectable: false, el: () => div().mx(10).mt(4).mb(2).h(1).bg(t.border) });
  return rows;
}

export function listRows(h: Host, board: Board): Row[] {
  const t = h.t;
  const cur = h.current(board);
  const s = summarizeBoard(board, cur.current);
  const tags = (id: string) => tabTags(cur.others.get(id), "◆");
  const nextId = suggestedNext(s);
  const next = [...s.doing, ...s.upNext].find((x) => x.id === nextId) ?? null;
  // A panel mirroring a full view has no binding, so no current task of its own: no card.
  const rows: Row[] = boardTopRows(h, board);
  if (cur.tab !== null)
    rows.push(
      ...sectionRows(h, "current", "CURRENT TASK", null, () => [
        s.current
          ? currentRow(h, board, s.current, next, tags(s.current.id))
          : {
              key: "no-current",
              selectable: false,
              el: () => hint(t, "No current task: press f on a task").py(4),
            },
      ]),
    );

  const badged = (x: TaskSummary) => taskRow(h, board, x, { badge: true, tags: tags(x.id) });
  if (s.doing.length) rows.push(...sectionRows(h, "doing", "DOING", s.doing.length, () => cutRows(h, "doing", "doingAll", s.doing, badged)));
  if (s.blocked.length)
    rows.push(
      ...sectionRows(h, "blocked", "BLOCKED", s.blocked.length, () =>
        cutRows(h, "blocked", "blockedAll", s.blocked, (x) => taskRow(h, board, x, { extra: x.reason ?? "", badge: true, tags: tags(x.id) })),
      ),
    );
  if (s.upNext.length) rows.push(...sectionRows(h, "next", "UP NEXT", s.upNext.length, () => cutRows(h, "next", "upNextAll", s.upNext, badged)));
  if (s.doneTasks.length) {
    rows.push(foldRow(h, "done", "DONE", "done", s.doneTasks.length));
    if (h.isOpen("done")) rows.push(...s.doneTasks.map((x) => taskRow(h, board, x, { tags: tags(x.id) })));
  }
  if (board.tasks.length === 0)
    rows.push({
      key: "empty",
      selectable: false,
      el: () => hint(t, 'No tasks yet: listo task add "title"').py(4),
    });
  return rows;
}

/** The header: board title ▾ (picker) · done/total · ⤢ (full view). */
export function listHeader(h: Host, board: Board): NativeElement {
  const t = h.t;
  const s = summarizeBoard(board);
  return headerBar(t)
    .child(
      h_flex()
        .id("picker-toggle")
        .flex_1()
        .min_w(0)
        .gap(4)
        .items_center()
        .cursor_pointer()
        .on_click((_e, cx) => h.togglePicker(cx))
        .child(div().truncate().text_size(13).font_semibold().text_color(t.foreground).child(board.title))
        .child(
          div()
            .text_size(11)
            .text_color(t.dim)
            .child(h.state.pickerOpen ? "▴" : "▾"),
        ),
    )
    .child(div().text_size(11.5).text_color(t.muted).child(`${s.done}/${s.total}`))
    .child(iconButton(t, "open-full", "⤢", () => h.openFull(board.id, null)));
}
