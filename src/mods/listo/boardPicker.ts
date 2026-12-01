// The ▾ picker: lists boards; picking one runs `listo tab bind <board-id> --tab <this tab>`.
// An unbound tab shows it in place of the list.
import { div } from "gpui-kit";
import type { Context } from "gpui-kit";
import type { Snapshot } from "./boardFiles.ts";
import { act } from "./cliActions.ts";
import { type Row, type Theme, hint, rowBox, section } from "./widgets.ts";

export interface PickerTab {
  id: string;
  name: string;
  /** The board this tab is bound to now, if any. */
  bound: string | null;
}

export function pickerRows(t: Theme, snap: Snapshot, tab: PickerTab, close: (cx: Context) => void, select: (key: string, cx: Context) => void): Row[] {
  const rows: Row[] = [{ key: "h-pick", selectable: false, el: () => section(t, tab.bound ? "SWITCH THIS TAB TO" : "PICK A BOARD FOR THIS TAB") }];
  for (const b of snap.listing) {
    const key = `pick-${b.id}`;
    const pick = (cx: Context) => {
      close(cx);
      if (b.id !== tab.bound) void act.bind(b.id, tab.id, tab.name);
    };
    rows.push({
      key,
      selectable: true,
      enter: pick,
      el: (sel) =>
        rowBox(t, key, sel)
          .h(28)
          .on_click((_e, cx) => {
            select(key, cx);
            pick(cx);
          })
          .child(
            div()
              .w(14)
              .flex_none()
              .text_size(11)
              .text_color(t.accent)
              .child(b.id === tab.bound ? "✓" : ""),
          )
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(b.title))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(`${b.id} · ${b.done}/${b.total}`)),
    });
  }
  if (snap.listing.length === 0)
    rows.push({
      key: "no-boards",
      selectable: false,
      el: () => hint(t, 'No boards yet. In a terminal: listo board create <board-id> "title"').py(4),
    });
  for (const [id, why] of snap.errors)
    rows.push({ key: `err-${id}`, selectable: false, el: () => div().px(10).text_size(11).text_color(t.blocked).child(`${id}: ${why}`) });
  if (tab.bound) {
    const unbind = (cx: Context) => {
      close(cx);
      void act.unbind(tab.id);
    };
    rows.push({
      key: "unbind",
      selectable: true,
      enter: unbind,
      el: (sel) =>
        rowBox(t, "unbind", sel)
          .mt(6)
          .on_click((_e, cx) => {
            select("unbind", cx);
            unbind(cx);
          })
          .child(div().text_size(12).text_color(t.muted).child("Unbind this tab")),
    });
  }
  return rows;
}
