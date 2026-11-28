// Finds the Herdr tab a command runs in. Herdr puts HC_TERMINAL_ID (e.g. "t4") in every
// terminal's environment; `hc get t4 --json` shows that terminal's labels, and
// labels["herdr.tab"] is the tab's id. The "where" label ("<space> / <tab>") gives its name.
import { isPlainObject } from "../domain/model.ts";
import { execText } from "./exec.ts";
import type { Tab } from "./herdrApp.ts";

export type TabLookup =
  | { kind: "tab"; tab: Tab }
  | { kind: "outside" } // not in a Herdr terminal
  | { kind: "error"; reason: string };

/** Runs `hc` and returns stdout; rejects on failure. Injectable for tests. */
export type HcRunner = (args: string[]) => Promise<string>;

export const runHc = (args: string[], env: NodeJS.ProcessEnv = process.env): Promise<string> => execText("hc", args, env);

export async function currentTab(env: NodeJS.ProcessEnv = process.env, hc: HcRunner = (args) => runHc(args, env)): Promise<TabLookup> {
  const terminal = env.HC_TERMINAL_ID;
  if (!terminal) return { kind: "outside" };
  let info: unknown;
  try {
    info = JSON.parse(await hc(["get", terminal, "--json"]));
  } catch (e) {
    return { kind: "error", reason: `couldn't ask herdr-core about ${terminal}: ${(e as Error).message}` };
  }
  const labels = isPlainObject(info) && isPlainObject(info.labels) ? info.labels : {};
  const label = (key: string): string | undefined => (typeof labels[key] === "string" ? labels[key] : undefined);
  const id = label("herdr.tab");
  if (!id) return { kind: "error", reason: `terminal ${terminal} has no herdr.tab label (not started by Herdr?)` };
  const where = label("where");
  // "<space> / <tab>": split on the last " / ", so a space name containing " / " still works.
  const name = where?.includes(" / ") ? where.slice(where.lastIndexOf(" / ") + 3) : id;
  return { kind: "tab", tab: { id, name: name || id } };
}
