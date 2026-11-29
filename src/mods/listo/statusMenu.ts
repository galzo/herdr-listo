// Right-click status menu (a popup of this same mod, props.mode "menu") and the reason prompt
// that Blocked…/Drop… open (a dialog, props.mode "reason"). Both run the CLI and close.
import { div, type AsyncContext, type Color, type Context, type FocusHandle, type KeyEvent, type NativeElement } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { closeOverlay, openOverlay } from "herdr";
import { NEEDS_REASON, STATUSES, STATUS_GLYPH, type Status } from "../../domain/model.ts";
import { MOD_ID } from "../../shared/names.ts";
import { act } from "./cliActions.ts";
import type { MenuProps, ReasonProps } from "./logic/props.ts";
import { openFullView } from "./navigation.ts";
import { colors, statusColor } from "./widgets.ts";

interface MenuItem {
  label: string;
  run: () => void;
  mark?: string;
  color?: Color;
  divider?: boolean;
}

const LABEL: Record<Status, string> = { todo: "Todo", doing: "Doing", blocked: "Blocked…", done: "Done", dropped: "Drop…" };

type Extra = Omit<MenuItem, "run"> & { run: (p: MenuProps) => void };

/** The items under the statuses. "Set as current task" only for a bound tab (not the full view). */
function extras(tab: string | null): Extra[] {
  const open: Extra = { label: "Open in full view", mark: "⤢", run: (p) => openFullView(p.board, p.title, p.task) };
  if (tab === null) return [{ ...open, divider: true }];
  return [{ label: "Set as current task", mark: "▶", divider: true, run: (p) => void act.setCurrentTask(tab, p.task) }, open];
}

/** One item: a 28 px row plus its share of the gaps and the divider. */
const ITEM_PX = 30;
/** The "Task <id>" line and the padding. */
const MENU_CHROME_PX = 34;

/** `tab`: the bound tab "Set as current task" is for, or null (no such item). */
export function openStatusMenu(board: string, title: string, task: string, tab: string | null): void {
  const height = (STATUSES.length + extras(tab).length) * ITEM_PX + MENU_CHROME_PX;
  openOverlay({ mod: MOD_ID, kind: "popup", width: 210, height, props: { mode: "menu", board, title, task, tab } });
}

export function openReasonPrompt(board: string, task: string, status: Status): void {
  openOverlay({ mod: MOD_ID, kind: "dialog", width: 400, height: 200, props: { mode: "reason", board, task, status } });
}

/** Sets a status from the UI: one that needs a reason (blocked, dropped) asks for it first. */
export function chooseStatus(board: string, task: string, status: Status): void {
  if (NEEDS_REASON.includes(status)) openReasonPrompt(board, task, status);
  else void act.setStatus(board, task, status);
}

export class StatusMenu {
  at = 0;
  handle: FocusHandle;
  readonly p: MenuProps;

  constructor(cx: AsyncContext, p: MenuProps) {
    this.p = p;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  items(): MenuItem[] {
    const p = this.p;
    const close = () => closeOverlay(p.overlay);
    const t = colors();
    const statuses: MenuItem[] = STATUSES.map((s) => ({
      label: LABEL[s],
      mark: STATUS_GLYPH[s],
      color: statusColor(t, s),
      run: () => {
        close();
        chooseStatus(p.board, p.task, s);
      },
    }));
    const more: MenuItem[] = extras(p.tab).map((x) => ({
      ...x,
      run: () => {
        close();
        x.run(p);
      },
    }));
    return [...statuses, ...more];
  }

  key(e: KeyEvent, cx: Context): void {
    const list = this.items();
    const k = e.keystroke;
    if (k === "down" || k === "j") this.at = (this.at + 1) % list.length;
    else if (k === "up" || k === "k") this.at = (this.at + list.length - 1) % list.length;
    else if (k === "enter") return list[this.at]?.run();
    else if (k === "escape") return void closeOverlay(this.p.overlay);
    else return;
    cx.notify();
  }

  render(): NativeElement {
    const t = colors();
    const p = this.p;
    return v_flex()
      .id("status-menu")
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pb(3).text_size(11).text_color(t.dim).child(`Task ${p.task}`))
      .children(
        this.items().map((it, i) =>
          v_flex()
            .when(Boolean(it.divider), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
            .child(
              h_flex()
                .id(`sm-${i}`)
                .h(28)
                .px(8)
                .gap(9)
                .rounded(7)
                .items_center()
                .text_color(t.foreground)
                .cursor_pointer()
                .when(i === this.at, (el) => el.bg(t.selected))
                .hover((s) => s.bg(t.hover))
                .on_click(() => it.run())
                .child(
                  div()
                    .w(14)
                    .text_color(it.color ?? t.muted)
                    .child(it.mark ?? ""),
                )
                .child(div().flex_1().child(it.label)),
            ),
        ),
      );
  }
}

export class ReasonPrompt {
  input: InputState;
  handle: FocusHandle;
  text = "";
  readonly p: ReasonProps;

  constructor(cx: AsyncContext, p: ReasonProps) {
    this.p = p;
    this.input = InputState.new({ placeholder: "why (one line)" });
    this.input.on("change", (_e, cx) => {
      this.text = this.input.value();
      cx.notify();
    });
    this.input.on("submit", () => this.submit());
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  submit(): void {
    const p = this.p;
    const reason = this.text.replace(/[\r\n]+/g, " ").trim();
    if (!reason) return;
    closeOverlay(p.overlay);
    void act.setStatus(p.board, p.task, p.status, reason);
  }

  render(): NativeElement {
    const t = colors();
    const p = this.p;
    const button = (id: string, text: string, primary: boolean, action: () => void) =>
      h_flex()
        .id(id)
        .h(30)
        .px(14)
        .items_center()
        .rounded(8)
        .border_1()
        .border_color(primary ? t.solid : t.input)
        .bg(primary ? t.solid : t.raised)
        .text_color(primary ? t.solid_foreground : t.foreground)
        .text_size(12.5)
        .cursor_pointer()
        .when(primary && !this.text.trim(), (el) => el.opacity(0.5))
        .on_click(action)
        .child(text);
    return v_flex()
      .id("reason")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.keystroke === "escape") {
          closeOverlay(p.overlay);
          cx.stop_propagation();
        }
      })
      .w_full()
      .p(18)
      .gap(10)
      .bg(t.popover)
      .text_color(t.foreground)
      .child(
        h_flex()
          .child(
            div()
              .flex_1()
              .text_size(15)
              .font_semibold()
              .child(`${p.status === "dropped" ? "Drop" : "Block"} task ${p.task}`),
          )
          .child(div().text_size(11).text_color(t.dim).child("Esc")),
      )
      .child(
        div()
          .text_size(11.5)
          .text_color(t.dim)
          .child(p.status === "dropped" ? "Why won't we do it?" : "What is it waiting for?"),
      )
      .child(Input.new(this.input).h(34).px(10).rounded(8).border_1().border_color(t.accent).bg(t.background).text_size(12.8))
      .child(
        h_flex()
          .pt(6)
          .gap(8)
          .justify_end()
          .child(button("rp-cancel", "Cancel", false, () => closeOverlay(p.overlay)))
          .child(button("rp-save", p.status === "dropped" ? "Drop" : "Block", true, () => this.submit())),
      );
  }
}
