// Right panel: one task's page, in place of the list. ← goes back. Top to bottom: the card (id,
// title, status, reason, links), the summary ("full ▾" swaps in the long description), goal and next,
// the steps (checkable), then QUESTIONS, DECISIONS and NOTES, each folded until opened. While a
// question is open, QUESTIONS moves up to just before the steps instead, open, as ⚠ OPEN QUESTIONS (N).
import { div, type NativeElement } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import type { Board, Task } from "../../domain/model.ts";
import { linkLabel, nextAction } from "../../domain/boardSummary.ts";
import { descriptionView } from "./logic/clamp.ts";
import { tabTags } from "./logic/currentTask.ts";
import type { FoldKey } from "./logic/panelState.ts";
import { placeQuestions, questionsFold, splitQuestions } from "./logic/questions.ts";
import type { Host } from "./state.ts";
import { idColumnPx } from "./logic/sizes.ts";
import {
  type Row,
  finishedFoldRow,
  foldRow,
  headerBar,
  hint,
  iconButton,
  pill,
  progress,
  questionRow,
  rowBox,
  section,
  statusColor,
  stepRow,
} from "./widgets.ts";

const textRow = (key: string, el: () => NativeElement): Row => ({ key, selectable: false, el });

/** The summary (short description) by default; "full ▾" swaps in the long description. */
function descriptionRows(h: Host, task: Task): Row[] {
  const t = h.t;
  const open = h.isOpen("description");
  const v = descriptionView(task.summary, task.description, open);
  if (!v.text) return [];
  const rows: Row[] = [
    textRow("desc", () =>
      div()
        .px(10)
        .pb(2)
        .text_size(12.5)
        .text_color(t.foreground)
        .child(TextView.markdown(`desc-${task.id}-${open ? "full" : "short"}`, v.text).selectable(true)),
    ),
  ];
  if (v.toggle)
    rows.push({
      key: "desc-more",
      selectable: true,
      enter: (cx) => h.toggleFold("description", cx),
      el: (sel) =>
        rowBox(t, "desc-more", sel)
          .on_click((_e, cx) => {
            h.select("desc-more", cx);
            h.toggleFold("description", cx);
          })
          .child(
            div()
              .text_size(11.5)
              .text_color(t.accent)
              .child(open ? "short ▴" : "full ▾"),
          ),
    });
  return rows;
}

/** A folded part: its header, and its rows when open. */
function partRows(h: Host, part: FoldKey, label: string, body: () => Row[]): Row[] {
  const head = foldRow(h, `h-${part}`, label, part);
  return h.isOpen(part) ? [head, ...body()] : [head];
}

/** QUESTIONS. With one open: "⚠ OPEN QUESTIONS (N)" in the warning colour, the open ones, then
 *  "✓ N answered" folding the rest. With none open: "QUESTIONS (0 open · N answered)", all of them. */
function questionPart(h: Host, board: Board, task: Task): Row[] {
  const fold = questionsFold(task.questions);
  const row = (q: Task["questions"][number]) => questionRow(h, board, task, q, { textSize: 12.5 });
  const { open, answered } = splitQuestions(task.questions);
  if (fold === "openQuestions") {
    const head = foldRow(h, "h-openQuestions", "⚠ OPEN QUESTIONS", fold, open.length, h.t.blocked);
    if (!h.isOpen(fold)) return [head];
    const rows = [head, ...open.map(row)];
    if (answered.length) {
      rows.push(finishedFoldRow(h, "q-answered", `${answered.length} answered`, "answeredQuestions"));
      if (h.isOpen("answeredQuestions")) rows.push(...answered.map(row));
    }
    return rows;
  }
  return partRows(h, fold, `QUESTIONS (0 open${answered.length ? ` · ${answered.length} answered` : ""})`, () =>
    answered.length ? answered.map(row) : [textRow("q-none", () => hint(h.t, "No questions"))],
  );
}

function decisionRows(h: Host, task: Task): Row[] {
  const t = h.t;
  if (task.decisions.length === 0) return [textRow("d-none", () => hint(t, "No decisions"))];
  return task.decisions.map((d, i) =>
    textRow(`d-${i}`, () =>
      v_flex()
        .px(10)
        .py(2)
        .child(div().text_size(12.5).text_color(t.foreground).child(d.text))
        .child(
          div()
            .text_size(10.5)
            .text_color(t.dim)
            .child(`${d.date}${d.questionId ? ` · answers ${d.questionId}` : ""}`),
        ),
    ),
  );
}

function noteRows(h: Host, task: Task): Row[] {
  const t = h.t;
  if (!task.notes.trim()) return [textRow("n-none", () => hint(t, "No notes"))];
  return [
    textRow("notes", () =>
      div()
        .px(10)
        .text_size(12.5)
        .text_color(t.foreground)
        .child(TextView.markdown(`notes-${task.id}`, task.notes).selectable(true)),
    ),
  ];
}

function stepRows(h: Host, board: Board, task: Task): Row[] {
  const t = h.t;
  if (!task.steps.length) return [];
  const done = task.steps.filter((s) => s.done).length;
  const next = nextAction(task);
  const rows: Row[] = [
    {
      key: "h-steps",
      selectable: false,
      el: () =>
        h_flex()
          .pr(10)
          .items_center()
          .justify_between()
          .child(section(t, "STEPS"))
          .child(
            div()
              .pt(7)
              .child(progress(t, done, task.steps.length)),
          ),
    },
  ];
  if (done > 0) rows.push(finishedFoldRow(h, "steps-done", `${done} done`, "doneSteps"));
  task.steps.forEach((s, i) => {
    if (s.done && !h.isOpen("doneSteps")) return;
    rows.push(stepRow(h, board, task, i, next?.step === i + 1, { textSize: 12.5, truncate: true }));
  });
  return rows;
}

type PagePart = "questions" | "description" | "goal" | "next" | "steps" | "more" | "decisions" | "notes";

/** The page under the card, top to bottom (QUESTIONS just before the steps while one is open). */
const PAGE_PARTS: readonly PagePart[] = ["description", "goal", "next", "steps", "more", "questions", "decisions", "notes"];

export function taskRows(h: Host, board: Board, task: Task): Row[] {
  const t = h.t;
  const part = (p: PagePart): Row[] => {
    switch (p) {
      case "questions":
        return questionPart(h, board, task);
      case "description":
        return descriptionRows(h, task);
      case "goal":
        return task.goal === null ? [] : [textRow("goal", () => div().px(10).text_size(12).text_color(t.muted).child(`Goal: ${task.goal}`))];
      case "next":
        return task.next === null ? [] : [textRow("next", () => div().px(10).text_size(12).text_color(t.muted).child(`Next: ${task.next}`))];
      case "steps":
        return stepRows(h, board, task);
      case "more":
        return [textRow("h-more", () => div().h(1).mx(10).my(6).bg(t.border))];
      case "decisions":
        return partRows(h, "decisions", `DECISIONS (${task.decisions.length})`, () => decisionRows(h, task));
      case "notes":
        return partRows(h, "notes", task.notes.trim() ? "NOTES" : "NOTES (none)", () => noteRows(h, task));
    }
  };
  const open = splitQuestions(task.questions).open.length;
  return placeQuestions(PAGE_PARTS, "questions", open, (p) => p === "steps").flatMap(part);
}

/** ← board · ⤢, then the card: id · title · pill, "▶ current" (this tab's) and "◆ <tab>" (other
 *  tabs' current task), reason, links. */
export function taskHeader(h: Host, board: Board, task: Task): NativeElement {
  const t = h.t;
  const cur = h.current(board);
  return v_flex()
    .child(
      headerBar(t)
        .child(
          div()
            .id("back")
            .flex_1()
            .min_w(0)
            .truncate()
            .cursor_pointer()
            .text_size(12.5)
            .text_color(t.muted)
            .hover((x) => x.text_color(t.foreground))
            .on_click((_e, cx) => h.back(cx))
            .child(`← ${board.title}`),
        )
        .child(iconButton(t, "open-full", "⤢", () => h.openFull(board.id, task.id))),
    )
    .child(
      v_flex()
        .id("task-card")
        .px(10)
        .pt(8)
        .pb(4)
        .gap(4)
        .on_mouse_down("right", () => h.openMenu(board.id, task.id))
        .child(
          h_flex()
            .gap(6)
            .items_center()
            .child(div().w(idColumnPx(12)).flex_none().text_size(12).text_color(t.dim).child(task.id))
            .child(div().flex_1().min_w(0).text_size(13.5).font_semibold().text_color(t.foreground).child(task.title))
            .child(pill(t, task.status)),
        )
        .when(cur.current === task.id || cur.others.has(task.id), (el) =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(8)
              .when(cur.current === task.id, (x) => x.child(div().text_size(11).text_color(t.accent).child("▶ current")))
              .children(tabTags(cur.others.get(task.id), "◆").map((tag) => div().text_size(11).text_color(t.dim).child(tag))),
          ),
        )
        .when(task.reason !== null, (el) => el.child(div().text_size(12).text_color(statusColor(t, task.status)).child(`${task.status}: ${task.reason}`)))
        .when(task.links.length > 0, (el) =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(8)
              .children(
                task.links.map((l, i) =>
                  div()
                    .id(`link-${i}`)
                    .cursor_pointer()
                    .text_size(12)
                    .text_color(t.accent)
                    .hover((x) => x.underline())
                    .on_click((_e, cx) => h.openLink(l, cx))
                    .child(`${linkLabel(l, "short")}${l.url ? " ↗" : ""}`),
                ),
              ),
          ),
        ),
    );
}
