// Where the Board block sits in a layout tree, and whether it shows. Used by the toggle mod
// (cmd-shift-b), `board panel` (herdr-core/herdrApp.ts) and install (scripts/installLib.ts). Pure.
import { MOD_ID } from "./names.ts";

/** A node of a Herdr layout file (only the fields we read or write). */
export interface LayoutNode {
  id?: string;
  type?: string;
  hidden?: boolean;
  active?: string;
  content?: { mod?: string };
  children?: LayoutNode[];
}

/** The path from the root to the block showing `mod` (not floating ones). */
function slotPath(node: LayoutNode | undefined, mod: string, trail: LayoutNode[] = []): LayoutNode[] | null {
  if (!node) return null;
  const here = [...trail, node];
  if (node.content?.mod === mod) return here;
  for (const c of node.children ?? []) {
    const found = slotPath(c, mod, here);
    if (found) return found;
  }
  return null;
}

/** Where the Board sits: its block, the stack holding it, the panel to show/hide, and whether it shows. */
export function boardSlot(root: LayoutNode | undefined): { slot: string; stack: string | null; panel: string; shown: boolean } | null {
  const path = slotPath(root, MOD_ID);
  if (!path) return null;
  const at = path.findLastIndex((n) => n.type === "stack");
  const slot = path.at(-1);
  const stack = path[at] ?? null;
  const panel = path[at - 1] ?? slot;
  if (!slot || !panel) return null;
  const shown = path.every((n) => !n.hidden) && (!stack || stack.active === slot.id);
  if (!slot.id || !panel.id) return null;
  return { slot: slot.id, stack: stack?.id ?? null, panel: panel.id, shown };
}
