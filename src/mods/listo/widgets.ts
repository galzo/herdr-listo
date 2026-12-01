// Shared UI pieces: status pill, progress bar, section and fold headers, selectable row, hint,
// icon button, header bar, and the step and question rows both the panel and the full view use.
// Colors come from theme(), so the board follows light and dark themes.
import { div, type Color, type Context, type NativeElement } from "gpui-kit";
import { theme } from "herdr";
import { h_flex } from "gpui-base";
import type { Board, Link, Question, Status, Task } from "../../domain/model.ts";
import { linkLabel } from "../../domain/boardSummary.ts";
import { act } from "./cliActions.ts";
import type { KeyRow } from "./logic/keys.ts";
import type { FoldKey } from "./logic/panelState.ts";
import { FOLD_MT, HEADER_PX, ROW_MIN_H } from "./logic/sizes.ts";
import type { Host } from "./state.ts";

/** The theme colors the mod uses. herdr.d.ts documents every one of them as always present (light
 *  and dark themes name the same colors), so none is optional. */
export interface Theme {
  background: Color;
  surface: Color;
  popover: Color;
  raised: Color;
  hover: Color;
  selected: Color;
  border: Color;
  input: Color;
  foreground: Color;
  muted: Color;
  dim: Color;
  accent: Color;
  solid: Color;
  solid_foreground: Color;
  working: Color;
  blocked: Color;
  done: Color;
}

/** theme(), typed: Herdr's colors are all #rrggbb[aa]. The one cast. */
export const colors = (): Theme => theme() as unknown as Theme;

/** A line in a keyboard-navigable list. Headers aren't selectable. */
export interface Row extends KeyRow<Context> {
  key: string;
  el: (selected: boolean) => NativeElement;
  /** The task this row is about (f, o, right-click). */
  task?: string;
}

export function statusColor(t: Theme, s: Status): Color {
  switch (s) {
    case "doing":
      return t.working;
    case "blocked":
      return t.blocked;
    case "done":
      return t.done;
    case "dropped":
      return t.dim;
    default:
      return t.muted;
  }
}

export function pill(t: Theme, s: Status): NativeElement {
  const c = statusColor(t, s);
  return div().px(7).py(1).rounded(8).border_1().border_color(c).text_color(c).text_size(10.5).flex_none().child(s);
}

/** A thin progress bar plus "4/6". */
export function progress(t: Theme, done: number, total: number, width = 56): NativeElement {
  const fill = total > 0 ? Math.round((done / total) * width) : 0;
  return h_flex()
    .gap(6)
    .items_center()
    .flex_none()
    .child(div().w(width).h(5).rounded(3).bg(t.border).child(div().w(fill).h(5).rounded(3).bg(t.accent)))
    .child(div().text_size(11).text_color(t.muted).child(`${done}/${total}`));
}

/** A section header; `color` for one that needs attention (⚠ OPEN QUESTIONS). */
export function section(t: Theme, text: string, color: Color = t.dim): NativeElement {
  return div().px(10).pt(10).pb(3).text_size(10.5).font_semibold().text_color(color).child(text);
}

/** The frame of a selectable line: highlight when selected, hover, pointer. */
export function rowBox(t: Theme, id: string, selected: boolean): NativeElement {
  return h_flex()
    .id(id)
    .px(10)
    .min_h(ROW_MIN_H)
    .gap(6)
    .items_center()
    .rounded(6)
    .cursor_pointer()
    .when(selected, (el) => el.bg(t.selected))
    .hover((s) => s.bg(t.hover));
}

/** A clickable header that folds `fold` in this view: "<label> (count) ▾" open, "… ▸" folded.
 *  Click or Enter toggles it. `color`: for one that needs attention (⚠ OPEN QUESTIONS). */
export function foldRow(h: Host, key: string, label: string, fold: FoldKey, count: number | null = null, color: Color = h.t.dim): Row {
  const t = h.t;
  const open = h.isOpen(fold);
  const toggle = (cx: Context) => h.toggleFold(fold, cx);
  return {
    key,
    selectable: true,
    enter: toggle,
    el: (sel) =>
      rowBox(t, key, sel)
        .mt(FOLD_MT)
        .on_click((_e, cx) => {
          h.select(key, cx);
          toggle(cx);
        })
        .child(
          div()
            .text_size(10.5)
            .font_semibold()
            .text_color(color)
            .child(`${label}${count === null ? "" : ` (${count})`} ${open ? "▾" : "▸"}`),
        ),
  };
}

/** The fold inside a list for its finished items: "✓ 3 done ▸", "✓ 2 answered ▾". Click or Enter
 *  toggles it. */
export function finishedFoldRow(h: Host, key: string, label: string, fold: FoldKey): Row {
  const t = h.t;
  const toggle = (cx: Context) => h.toggleFold(fold, cx);
  return {
    key,
    selectable: true,
    enter: toggle,
    el: (sel) =>
      rowBox(t, key, sel)
        .on_click((_e, cx) => {
          h.select(key, cx);
          toggle(cx);
        })
        .child(
          div()
            .text_size(12)
            .text_color(t.dim)
            .child(`✓ ${label} ${h.isOpen(fold) ? "▾" : "▸"}`),
        ),
  };
}

/** A dim one-line hint ("No questions", "No tasks yet…"). */
export function hint(t: Theme, text: string): NativeElement {
  return div().px(10).text_size(12).text_color(t.dim).child(text);
}

/** A small clickable glyph in a header (⤢). */
export function iconButton(t: Theme, id: string, glyph: string, onClick: () => void): NativeElement {
  return div()
    .id(id)
    .px(4)
    .rounded(4)
    .cursor_pointer()
    .text_size(13)
    .text_color(t.muted)
    .hover((x) => x.bg(t.hover))
    .on_click(() => onClick())
    .child(glyph);
}

/** The panel's header bar (HEADER_PX high, a line below); the caller adds its contents. */
/** Links as accent chips ("ENG-400 ↗" in the panel, "epic ENG-400 ↗" in the full view); a click
 *  opens one. A task's card and the board's top. */
export function linkChips(h: Host, idPrefix: string, links: readonly Link[], style: "short" | "full" = "short"): NativeElement {
  const t = h.t;
  const full = style === "full";
  return h_flex()
    .flex_wrap()
    .gap(full ? 10 : 8)
    .children(
      links.map((l, i) =>
        div()
          .id(`${idPrefix}-${i}`)
          .cursor_pointer()
          .text_size(full ? 12.5 : 12)
          .text_color(t.accent)
          .hover((x) => x.underline())
          .on_click((_e, cx) => h.openLink(l, cx))
          .child(`${linkLabel(l, style)}${l.url ? " ↗" : ""}`),
      ),
    );
}

export function headerBar(t: Theme): NativeElement {
  return h_flex().h(HEADER_PX).px(10).gap(6).items_center().border_b(1).border_color(t.border);
}

/** How a step or question row is drawn. The panel: compact, one line for steps. The full view:
 *  larger text, wraps. Steps are numbered in both (the number `listo step check` takes). */
export interface ItemRowOpts {
  textSize: number;
  /** Cut the text to one line with "…" (default: it wraps). */
  truncate?: boolean;
  /** A leading column with the question id (steps always get their number there). Without it, an
   *  open question shows its id at the end of the row instead, so both views show it. */
  lead?: boolean;
}

/** The full view's rows. (The panel's: { textSize: 12.5 }, steps also truncated.) */
export const FULL_ROW: ItemRowOpts = { textSize: 13, lead: true };

/** The parts every item row shares: the leading column, the mark, the text (struck through when
 *  done), and a trailing note. Enter and space `run` it; a click on the row only selects it. With
 *  `markRuns`, a click on the mark itself (a step's checkbox) runs it. */
function itemRow(
  h: Host,
  key: string,
  run: () => void,
  markRuns: boolean,
  opts: ItemRowOpts,
  item: { lead: string; mark: string; markColor: Color; text: string; done: boolean; trailing: (() => NativeElement) | null },
): Row {
  const t = h.t;
  return {
    key,
    selectable: true,
    enter: run,
    space: run,
    el: (sel) => {
      const mark = div().w(16).flex_none().text_color(item.markColor).child(item.mark);
      // Text that wraps keeps the number, mark and trailing note on its first line (top-aligned;
      // the smaller texts get a little top padding to sit on that line).
      const wraps = opts.truncate !== true;
      const row = rowBox(t, key, sel)
        .when(wraps, (el) => el.items_start().py(2))
        .on_click((_e, cx) => h.select(key, cx))
        .when(opts.lead === true, (el) =>
          el.child(
            div()
              .w(22)
              .flex_none()
              .when(wraps, (x) => x.pt(2))
              .text_size(11)
              .text_color(t.dim)
              .child(item.lead),
          ),
        )
        .child(
          markRuns
            ? mark
                .id(`${key}-mark`)
                .cursor_pointer()
                .hover((x) => x.text_color(t.accent))
                .on_click((_e, cx) => {
                  cx.stop_propagation(); // the row's own click would only select
                  h.select(key, cx);
                  run();
                })
            : mark,
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .when(opts.truncate === true, (el) => el.truncate())
            .text_size(opts.textSize)
            .text_color(item.done ? t.dim : t.foreground)
            .when(item.done, (el) => el.line_through())
            .child(item.text),
        );
      return item.trailing ? row.child(item.trailing().when(wraps, (x) => x.pt(2))) : row;
    },
  };
}

/** Step `i` (0-based) of `task`, numbered: a click on its box, or Enter / space, checks/unchecks
 *  it; a click elsewhere on the row only selects it. `isNext`: "◀ next". */
export function stepRow(h: Host, board: Board, task: Task, i: number, isNext: boolean, opts: ItemRowOpts): Row {
  const t = h.t;
  const step = task.steps[i];
  if (!step) throw new Error(`task ${task.id} has no step ${i + 1}`);
  return itemRow(
    h,
    `step-${i}`,
    () => void act.checkStep(board.id, task.id, i + 1, !step.done),
    true,
    { ...opts, lead: true },
    {
      lead: String(i + 1),
      mark: step.done ? "☑" : "☐",
      markColor: step.done ? t.done : t.muted,
      text: step.text,
      done: step.done,
      trailing: isNext ? () => div().flex_none().text_size(11).text_color(t.accent).child("◀ next") : null,
    },
  );
}

/** A question: a click selects it; Enter or space marks an open one answered. */
export function questionRow(h: Host, board: Board, task: Task, q: Question, opts: ItemRowOpts): Row {
  const t = h.t;
  const answer = () => void (q.answered ? undefined : act.answerQuestion(board.id, task.id, q.id));
  return itemRow(h, `q-${q.id}`, answer, false, opts, {
    lead: q.id,
    mark: q.answered ? "✓" : "?",
    markColor: q.answered ? t.done : t.blocked,
    text: q.text,
    done: q.answered,
    trailing: !q.answered && opts.lead !== true ? () => div().flex_none().text_size(10.5).text_color(t.dim).child(q.id) : null,
  });
}
