// cmd-shift-b: show the Board in Herdr's right panel, or hide the panel when the Board already
// shows there. Bound in keys.json as "mod.open:taskboard-toggle"; opens as a 2×2 invisible
// window, acts, and closes itself (the same way gitview-sidebar's cmd-shift-g works). Draws nothing.
import { View, div, type AsyncContext, type NativeElement } from "gpui-kit";
import { closeOverlay, layout, notify, props, run } from "herdr";
import { FOCUS_COMMAND, herdrCommand } from "../../shared/commands.ts";
import { boardSlot, type LayoutNode } from "../../shared/slot.ts";

export default class TaskboardToggle extends View {
  override init(_props: unknown, cx: AsyncContext): void {
    const p: unknown = props();
    const overlay = typeof p === "object" && p !== null && "overlay" in p && typeof p.overlay === "string" ? p.overlay : null;
    cx.spawn(async (cx) => {
      try {
        const s = boardSlot(layout() as LayoutNode);
        if (!s) {
          notify({ title: "Board", body: "This layout has no Board panel (run npm run install:local in herdr-taskboard).", level: "warning" });
          return;
        }
        if (s.shown) {
          run("layout.hide", { id: s.panel });
          return;
        }
        if (s.stack) run("layout.select", { stack: s.stack, child: s.slot });
        run("layout.show", { id: s.panel });
        await cx.sleep(150); // the board hears commands once it's drawn
        run(herdrCommand(FOCUS_COMMAND));
      } finally {
        if (overlay) closeOverlay(overlay);
      }
    });
  }

  override render(): NativeElement {
    return div();
  }
}
