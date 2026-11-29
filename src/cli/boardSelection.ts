// Picks the board a command acts on (Q6, v1): --board → env LISTO_BOARD → this tab's binding.
// None of those → a structured error the presenter turns into one line + thelist.
import type { Bindings } from "../domain/model.ts";
import type { TabLookup } from "../herdr-core/currentTab.ts";

export type Selection =
  | { ok: true; boardId: string; source: "flag" | "env" | "tab" }
  | { ok: false; why: "unbound-tab"; tabName: string }
  | { ok: false; why: "outside-herdr" }
  | { ok: false; why: "tab-unknown"; reason: string };

export interface SelectionInput {
  flag?: string;
  env: NodeJS.ProcessEnv;
  /** Asked only when neither --board nor LISTO_BOARD is given. */
  tab: () => Promise<TabLookup>;
  bindings: () => Promise<Bindings>;
}

export async function selectBoard(input: SelectionInput): Promise<Selection> {
  if (input.flag) return { ok: true, boardId: input.flag, source: "flag" };
  if (input.env.LISTO_BOARD) return { ok: true, boardId: input.env.LISTO_BOARD, source: "env" };
  const tab = await input.tab();
  if (tab.kind === "outside") return { ok: false, why: "outside-herdr" };
  if (tab.kind === "error") return { ok: false, why: "tab-unknown", reason: tab.reason };
  const bound = (await input.bindings())[tab.tab.id];
  if (bound) return { ok: true, boardId: bound.board, source: "tab" };
  return { ok: false, why: "unbound-tab", tabName: tab.tab.name };
}
