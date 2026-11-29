// What `listo panel …` and `listo expand` print: one short line about what's on screen now (they
// change the Herdr app's UI, not the board).

/** Said when the command ran outside Herdr, so it acted on the tab on screen. */
const where = (tab: string | null) => (tab ? "" : " (in the tab you're looking at)");

export const uiLines = {
  panelOpened: (wasShown: boolean) => (wasShown ? "▤ Listo panel already open" : "▤ Listo panel open"),
  panelClosed: (wasShown: boolean) => (wasShown ? "▤ Listo panel closed" : "▤ Listo panel already closed"),
  panelFocused: () => "▤ Listo panel open, keyboard on it",
  panelOnTask: (task: string, tab: string | null) => `▤ Listo panel open on task ${task}${where(tab)}`,
  panelOnList: (tab: string | null) => `▤ Listo panel on the task list${where(tab)}`,
  fullViewSelected: (boardId: string, task: string | undefined) => `⤢ ${boardId} · full view selected (already open${task ? `; pick task ${task} there` : ""})`,
  fullViewOpened: (boardId: string, task: string | undefined) => `⤢ ${boardId} · full view opened${task ? ` on task ${task}` : ""}`,
};

/** The Herdr app couldn't be asked or told something. */
export const cantReachHerdr = (e: unknown) => `can't reach the Herdr app (${(e as Error).message})`;
export const NO_BOARD_PANEL = "the shown Herdr layout has no Listo panel: run npm run install:local in herdr-listo";
