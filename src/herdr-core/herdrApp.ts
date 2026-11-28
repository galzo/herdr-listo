// Driving the Herdr app from the CLI: show/hide the Board panel, open the full view, and list
// tabs (to turn a tab name given to `board tab bind --tab` into its id). Uses `herdr-app status`
// (the shown layout), `herdr-app ls` (spaces → tabs), `herdr-app do <command> <json>`, and reads
// the layout file plus Herdr's click state (layouts/.state/<name>.json: what's shown and which
// stack child is active). Needs the Herdr app running.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isPlainObject } from "../domain/model.ts";
import { boardSlot, type LayoutNode } from "../shared/slot.ts";
import { execJson, execText } from "./exec.ts";

/** A Herdr tab. */
export interface Tab {
  id: string;
  /** For display; a tab found by `hc` falls back to its id. */
  name: string;
}

/** Herdr tab ids look like "tb" + hex (e.g. tbd7fd3fbc…). Remote tabs' ids (with a "machine/"
 *  prefix) aren't handled yet: they don't match, so they go through the name lookup. */
export const TAB_ID = /^tb[0-9a-f]{8,}$/;

export interface HerdrApp {
  /** The Board's place in the shown layout, with Herdr's clicks applied; null if it has no Board. */
  boardSlot(): Promise<ReturnType<typeof boardSlot>>;
  /** Tabs of the active space. */
  activeTabs(): Promise<Tab[]>;
  /** Tabs of every space. */
  allTabs(): Promise<Tab[]>;
  do(command: string, args?: Record<string, unknown>): Promise<void>;
}

interface Space {
  active: boolean;
  tabs: Tab[];
}

/** `herdr-app ls` output → its spaces (only what we use). Throws if it isn't that shape. */
export function parseLs(raw: unknown): Space[] {
  const bad = () => new Error("herdr-app ls printed something unexpected");
  if (!isPlainObject(raw)) throw bad();
  const spaces = raw.spaces ?? [];
  if (!Array.isArray(spaces)) throw bad();
  return spaces.map((s: unknown): Space => {
    if (!isPlainObject(s)) throw bad();
    const tabs = s.tabs ?? [];
    if (!Array.isArray(tabs)) throw bad();
    return {
      active: s.active === true,
      tabs: tabs.map((t: unknown): Tab => {
        if (!isPlainObject(t) || typeof t.id !== "string" || typeof t.name !== "string") throw bad();
        return { id: t.id, name: t.name };
      }),
    };
  });
}

/** Applies Herdr's click state (hidden / active per node id) to a layout tree. Pure. */
export function withClicks(tree: LayoutNode, nodes: Record<string, { hidden?: boolean; active?: string }>): LayoutNode {
  const walk = (n: LayoutNode): LayoutNode => {
    const c = n.id ? nodes[n.id] : undefined;
    return {
      ...n,
      ...(c?.hidden !== undefined ? { hidden: c.hidden } : {}),
      ...(c?.active !== undefined ? { active: c.active } : {}),
      ...(n.children ? { children: n.children.map(walk) } : {}),
    };
  };
  return walk(tree);
}

export function herdrApp(appHome: string, env: NodeJS.ProcessEnv = process.env): HerdrApp {
  const fallback = (args: string[]) => `herdr-app ${args[0]} failed (is Herdr running?)`;
  const json = (args: string[]) => execJson("herdr-app", args, env, fallback(args));
  const ls = async () => parseLs(await json(["ls"]));

  return {
    async boardSlot() {
      const status = await json(["status"]);
      const layout = isPlainObject(status) ? status.layout : undefined;
      if (typeof layout !== "string") throw new Error("herdr-app status printed something unexpected");
      const tree = JSON.parse(readFileSync(join(appHome, "layouts", `${layout}.json`), "utf8")) as LayoutNode;
      let nodes: Record<string, { hidden?: boolean; active?: string }> = {};
      try {
        nodes = (JSON.parse(readFileSync(join(appHome, "layouts", ".state", `${layout}.json`), "utf8")) as { nodes?: typeof nodes }).nodes ?? {};
      } catch {
        // no clicks yet: the file's values hold
      }
      return boardSlot(withClicks(tree, nodes));
    },
    async activeTabs() {
      return (await ls()).find((s) => s.active)?.tabs ?? [];
    },
    async allTabs() {
      return (await ls()).flatMap((s) => s.tabs);
    },
    async do(command, args = {}) {
      const argv = ["do", command, JSON.stringify(args)];
      await execText("herdr-app", argv, env, fallback(argv));
    },
  };
}
