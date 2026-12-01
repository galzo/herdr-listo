// Full-view tab: the whole ordered list on the left, every field of the selected task on the
// right (notes as rendered markdown), bound tabs at the bottom with ×. While a question is open,
// ⚠ OPEN QUESTIONS (N) comes just before the steps in the detail column. A task that is some tab's
// current task (Q21) is marked "▶ <tab>", one per tab; this tab has no binding, so no current task
// of its own (no "Set as current task", and f does nothing).
import { div, type Color, type Context, type NativeElement } from "gpui-kit";
import { h_flex, v_flex, TextView, type ScrollHandle } from "gpui-base";
import { type Board, type Task, STATUS_GLYPH, isClosed } from "../../domain/model.ts";
import { nextAction } from "../../domain/boardSummary.ts";
import { descriptionView } from "./logic/clamp.ts";
import { tabTags } from "./logic/currentTask.ts";
import { act } from "./cliActions.ts";
import type { FullState } from "./logic/panelState.ts";
import { placeQuestions, splitQuestions } from "./logic/questions.ts";
import { idColumnPx } from "./logic/sizes.ts";
import type { ScrollTarget } from "../../shared/fullTab.ts";
import type { Host } from "./state.ts";
import {
  type Row,
  type Theme,
  FULL_ROW,
  finishedFoldRow,
  hint,
  linkChips,
  pill,
  progress,
  questionRow,
  rowBox,
  section,
  statusColor,
  stepRow,
} from "./widgets.ts";

export interface FullHost extends Host {
  readonly full: FullState;
  selectTask(id: string, cx: Context): void;
}

/** The keyboard rows of the detail column. */
export interface DetailRows {
  /** Every row, in the order drawn: steps then questions, or questions first while one is open. */
  all: Row[];
  steps: Row[];
  /** The open questions, then "✓ N answered" and (when unfolded) the answered ones; with none
   *  open, every question. */
  questions: Row[];
  /** How many questions are open. */
  open: number;
}

export const NO_DETAIL: DetailRows = { all: [], steps: [], questions: [], open: 0 };

export function detailRows(h: Host, board: Board, task: Task): DetailRows {
  const next = nextAction(task);
  const q = (x: Task["questions"][number]) => questionRow(h, board, task, x, FULL_ROW);
  const { open, answered } = splitQuestions(task.questions);
  const steps = task.steps.map((_s, i) => stepRow(h, board, task, i, next?.step === i + 1, FULL_ROW));
  const questions =
    open.length === 0
      ? answered.map(q)
      : [
          ...open.map(q),
          ...(answered.length ? [finishedFoldRow(h, "q-answered", `${answered.length} answered`, "answeredQuestions")] : []),
          ...(h.isOpen("answeredQuestions") ? answered.map(q) : []),
        ];
  const all = placeQuestions(["steps", "questions"] as const, "questions", open.length, (p) => p === "steps").flatMap((p) =>
    p === "steps" ? steps : questions,
  );
  return { all, steps, questions, open: open.length };
}

function listColumn(h: FullHost, board: Board): NativeElement {
  const t = h.t;
  const open = board.tasks.filter((x) => !isClosed(x.status));
  const closed = board.tasks.filter((x) => isClosed(x.status));
  const current = h.current(board).others;
  const item = (x: Task) => {
    const sel = h.full.task === x.id;
    const done = x.steps.filter((s) => s.done).length;
    return rowBox(t, `list-${x.id}`, sel)
      .h(28)
      .on_click((_e, cx) => h.selectTask(x.id, cx))
      .on_mouse_down("right", (_e, cx) => {
        h.selectTask(x.id, cx);
        h.openMenu(board.id, x.id);
      })
      .child(div().w(16).flex_none().text_size(11.5).text_color(statusColor(t, x.status)).child(STATUS_GLYPH[x.status]))
      .child(div().w(idColumnPx(11.5)).flex_none().text_size(11.5).text_color(t.dim).child(x.id))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(12.5)
          .text_color(x.status === "dropped" ? t.dim : t.foreground)
          .child(x.title),
      )
      .children(tabTags(current.get(x.id), "▶").map((tag) => div().flex_none().max_w(110).truncate().text_size(10.5).text_color(t.accent).child(tag)))
      .when(x.steps.length > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`${done}/${x.steps.length}`)));
  };
  const tabs = Object.entries(h.snap.bindings).filter(([, b]) => b.board === board.id);
  return v_flex()
    .w(320)
    .flex_none()
    .h_full()
    .border_r(1)
    .border_color(t.border)
    .child(section(t, "TASKS (ordered)"))
    .child(
      v_flex()
        .id("full-list")
        .flex_1()
        .min_h(0)
        .px(4)
        .overflow_y_scrollbar()
        .children(open.map(item))
        .when(closed.length > 0, (el) =>
          el
            .child(
              rowBox(t, "full-done", false)
                .mt(6)
                .on_click((_e, cx) => h.toggleFold("done", cx))
                .child(
                  div()
                    .text_size(10.5)
                    .font_semibold()
                    .text_color(t.dim)
                    .child(`DONE ${h.isOpen("done") ? "▾" : "▸"} (${closed.length})`),
                ),
            )
            .when(h.isOpen("done"), (el) => el.children(closed.map(item))),
        ),
    )
    .child(
      h_flex()
        .flex_wrap()
        .px(10)
        .py(8)
        .gap(6)
        .items_center()
        .border_t(1)
        .border_color(t.border)
        .child(
          div()
            .text_size(11)
            .text_color(t.dim)
            .child(tabs.length ? "Tabs:" : "No tabs bound"),
        )
        .children(
          tabs.map(([id, b]) =>
            h_flex()
              .gap(4)
              .px(6)
              .rounded(6)
              .bg(t.raised)
              .items_center()
              .child(div().text_size(11.5).text_color(t.foreground).child(b.tab_name))
              .child(
                div()
                  .id(`unbind-${id}`)
                  .cursor_pointer()
                  .text_size(11)
                  .text_color(t.dim)
                  .hover((x) => x.text_color(t.foreground))
                  .on_click(() => void act.unbind(id))
                  .child("×"),
              ),
          ),
        ),
    );
}

function block(t: Theme, title: string, body: NativeElement[], empty: string, color: Color = t.dim): NativeElement {
  return v_flex()
    .pb(6)
    .child(section(t, title, color))
    .children(body.length ? body : [hint(t, empty)]);
}

/** The selected task, every field. `scrollTo`: a part to scroll to (from ⤢ on a part, or a goto). */
function detailColumn(
  h: FullHost,
  board: Board,
  task: Task | undefined,
  rows: DetailRows,
  sel: number,
  scroll: ScrollHandle,
  scrollTo: ScrollTarget | null,
): NativeElement {
  const t = h.t;
  const col = v_flex().id("full-detail").flex_1().min_w(0).h_full().px(14).py(10).overflow_y_scrollbar().track_scroll(scroll);
  if (!task)
    return col.child(
      div()
        .text_size(13)
        .text_color(t.dim)
        .child(board.tasks.length ? "Select a task" : "No tasks yet"),
    );
  const done = task.steps.filter((s) => s.done).length;
  const selKey = rows.all[sel]?.key;
  const stepEls = rows.steps.map((r) => r.el(r.key === selKey));
  const questionEls = rows.questions.map((r) => r.el(r.key === selKey));
  type Part = { part: ScrollTarget | null; el: NativeElement };
  const questions: Part = {
    part: "questions",
    el: rows.open > 0 ? block(t, `⚠ OPEN QUESTIONS (${rows.open})`, questionEls, "", t.blocked) : block(t, "QUESTIONS", questionEls, "No questions"),
  };
  const below: Part[] = [
    { part: null, el: aboutBlock(h, task) },
    {
      part: "steps",
      el: v_flex()
        .pb(6)
        .child(
          h_flex()
            .items_center()
            .gap(10)
            .child(section(t, "STEPS"))
            .when(task.steps.length > 0, (el) =>
              el.child(
                div()
                  .pt(7)
                  .child(progress(t, done, task.steps.length, 80)),
              ),
            ),
        )
        .children(stepEls.length ? stepEls : [hint(t, "No steps")]),
    },
    questions,
    {
      part: "decisions",
      el: block(
        t,
        "DECISIONS",
        task.decisions.map((d) =>
          // Top-aligned, so a decision that wraps keeps its date on its first line (the smaller
          // text gets a little top padding to sit on that line's baseline).
          h_flex()
            .px(10)
            .py(2)
            .gap(8)
            .min_h(22)
            .items_start()
            .child(div().flex_none().pt(2).text_size(11.5).text_color(t.dim).child(d.date))
            .child(div().flex_1().min_w(0).text_size(13).text_color(t.foreground).child(d.text))
            .when(d.questionId !== undefined, (el) => el.child(div().flex_none().pt(2).text_size(11).text_color(t.dim).child(`answers ${d.questionId}`))),
        ),
        "No decisions",
      ),
    },
    {
      part: "notes",
      el: block(
        t,
        "NOTES",
        task.notes.trim()
          ? [
              div()
                .px(10)
                .text_size(13)
                .text_color(t.foreground)
                .child(TextView.markdown(`notes-${task.id}`, task.notes).selectable(true)),
            ]
          : [],
        "No notes",
      ),
    },
  ];
  const parts: Part[] = [
    { part: null, el: titleLine(h, board, task) },
    { part: null, el: cardBlock(h, task) },
    ...placeQuestions(below, questions, rows.open, (p) => p.part === "steps"),
  ];
  const at = scrollTo ? parts.findIndex((p) => p.part === scrollTo) : -1;
  if (at >= 0) scroll.scroll_to_item(at);
  return col.children(parts.map((p) => p.el));
}

/** id · title · "▶ <tab>" per tab whose current task it is · status pill; right-click opens the
 *  status menu. */
function titleLine(h: FullHost, board: Board, task: Task): NativeElement {
  const t = h.t;
  const tags = tabTags(h.current(board).others.get(task.id), "▶");
  return h_flex()
    .id("detail-head")
    .gap(8)
    .items_center()
    .pb(4)
    .on_mouse_down("right", () => h.openMenu(board.id, task.id))
    .child(div().w(idColumnPx(13)).flex_none().text_size(13).text_color(t.dim).child(task.id))
    .child(div().flex_1().min_w(0).text_size(16).font_semibold().text_color(t.foreground).child(task.title))
    .children(tags.map((tag) => div().flex_none().text_size(11).text_color(t.accent).child(tag)))
    .child(pill(t, task.status));
}

/** Reason and links, under the title. */
function cardBlock(h: FullHost, task: Task): NativeElement {
  const t = h.t;
  return v_flex()
    .gap(4)
    .when(task.reason !== null || task.links.length > 0, (el) => el.pb(4))
    .when(task.reason !== null, (el) => el.child(div().text_size(12.5).text_color(statusColor(t, task.status)).child(`${task.status}: ${task.reason}`)))
    .when(task.links.length > 0, (el) => el.child(linkChips(h, "flink", task.links, "full")));
}

/** The board's own top under the title bar (Q23): links, the whole summary, and "full ▾" opening
 *  the long description under it. Nothing for a board without them. */
function boardTop(h: FullHost, board: Board): NativeElement | null {
  const t = h.t;
  const summary = board.summary.trim();
  const description = board.description.trim();
  if (!summary && !description && board.links.length === 0) return null;
  const open = h.isOpen("boardDescription");
  // Without a summary, the description shows in its place, always open.
  const lead = summary || description;
  const more = summary !== "" && description !== "";
  return v_flex()
    .px(14)
    .py(8)
    .gap(4)
    .border_b(1)
    .border_color(t.border)
    .when(board.links.length > 0, (el) => el.child(linkChips(h, "board-flink", board.links, "full")))
    .when(lead !== "", (el) =>
      el.child(
        div()
          .text_size(12.5)
          .text_color(t.muted)
          .child(TextView.markdown(`fboard-sum-${board.id}`, lead).selectable(true)),
      ),
    )
    .when(more && open, (el) =>
      el.child(
        div()
          .pt(4)
          .text_size(12.5)
          .text_color(t.foreground)
          .child(TextView.markdown(`fboard-desc-${board.id}`, description).selectable(true)),
      ),
    )
    .when(more, (el) =>
      el.child(
        div()
          .id("fboard-desc-toggle")
          .cursor_pointer()
          .text_size(11.5)
          .text_color(t.accent)
          .hover((x) => x.underline())
          .on_click((_e, cx) => h.toggleFold("boardDescription", cx))
          .child(open ? "less ▴" : "full ▾"),
      ),
    );
}

/** The summary (or the long description), goal and next. */
function aboutBlock(h: FullHost, task: Task): NativeElement {
  const t = h.t;
  const next = nextAction(task);
  const desc = descriptionView(task.summary, task.description, h.isOpen("description"));
  return (
    v_flex()
      .gap(4)
      .pb(4)
      .when(desc.text !== "", (el) =>
        el.child(
          div()
            .py(4)
            .text_size(13)
            .text_color(t.foreground)
            .child(TextView.markdown(`fdesc-${task.id}-${h.isOpen("description") ? "full" : "short"}`, desc.text).selectable(true)),
        ),
      )
      .when(desc.toggle, (el) =>
        el.child(
          div()
            .id("fdesc-toggle")
            .cursor_pointer()
            .text_size(12)
            .text_color(t.accent)
            .hover((x) => x.underline())
            .on_click((_e, cx) => h.toggleFold("description", cx))
            .child(h.isOpen("description") ? "short ▴" : "full ▾"),
        ),
      )
      // One line each, wrapping: a long goal or next never runs past the column.
      .child(
        v_flex()
          .gap(2)
          .child(
            div()
              .min_w(0)
              .text_size(12.5)
              .text_color(t.muted)
              .child(`Goal: ${task.goal ?? "—"}`),
          )
          .child(
            div()
              .min_w(0)
              .text_size(12.5)
              .text_color(t.muted)
              .child(`Next: ${next?.text ?? "—"}`),
          ),
      )
  );
}

export function renderFull(h: FullHost, board: Board, rows: DetailRows, sel: number, scroll: ScrollHandle, scrollTo: ScrollTarget | null): NativeElement {
  const t = h.t;
  const task = board.tasks.find((x) => x.id === h.full.task);
  const top = boardTop(h, board);
  return v_flex()
    .size_full()
    .child(
      h_flex()
        .h(38)
        .px(14)
        .gap(10)
        .items_center()
        .border_b(1)
        .border_color(t.border)
        .child(div().text_size(14).font_semibold().text_color(t.foreground).child(board.title))
        .child(div().text_size(12).text_color(t.dim).child(board.id))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child("j/k move · space check · J/K task · right-click status")),
    )
    .when(top !== null, (el) => el.child(top as NativeElement))
    .child(
      h_flex()
        .flex_1()
        .min_h(0)
        .child(listColumn(h, board))
        .child(detailColumn(h, board, task, rows, sel, scroll, scrollTo)),
    );
}
