// Names the CLI, the install scripts and the mods must agree on. Pure (no Node, no Herdr): the build
// copies src/shared/ into each mod, like src/domain/.

/** The taskboard mod's id: its folder name, the layout block's `content.mod`, the prefix of the
 *  commands the CLI sends it (`herdr-app do taskboard.<command>`). */
export const MOD_ID = "taskboard";

/** The cmd-shift-b helper mod (shows or hides the Board panel). */
export const TOGGLE_MOD_ID = "taskboard-toggle";

/** Herdr's shared key listing the right-panel children the `tabs` mod remembers per space. The
 *  panel adds MOD_ID to it; uninstall takes it out again. */
export const PANELS_KEY = "workspace.panels";

/** Shared key holding a Goto (mods/taskboard/logic/props.ts) for an already open full-view tab. */
export const GOTO_KEY = `${MOD_ID}.goto`;

/** What `board tab unbind` says when the tab has no binding (`tab "x" has no board`, `this tab has
 *  no board`). The panel's forget queue reads it as "already done". */
export const NO_BOARD = "has no board";
