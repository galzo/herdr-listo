// install / uninstall, as functions (tests call them with a fake home).
//   install:   dependencies (if missing) → build → symlink both mods into ~/.config/herdr-app/mods →
//              write the CLI wrapper ~/.local/bin/listo → add the Board block to the personal
//              layouts' panel stack → bind cmd-shift-b (only if free) → symlink the Claude Code
//              skill → remove the old CLI's lock file → herdr-app check. Before that, it moves a
//              machine set up under the old name (herdr-taskboard) to the new names (migrateOldName).
//   uninstall: undoes each of those (only what install did, recorded in a state file), and
//              never touches board data.
// Every file it edits is backed up first to data/listo-install/ (once: the first backup is
// the pre-install original). It is idempotent: running it again changes nothing.
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { appHome } from "../src/storage/paths.ts";
import { MOD_ID, PANELS_KEY, TOGGLE_MOD_ID } from "../src/shared/names.ts";
import type { LayoutNode } from "../src/shared/slot.ts";

export const MODS = [MOD_ID, TOGGLE_MOD_ID] as const;
/** The Claude Code skill: Claude loads it when relevant, and it's typed as /listo. */
export const SKILLS = ["listo"] as const;
/** The CLI's command name (the wrapper in ~/.local/bin). */
export const CLI = "listo";
export const KEY = "cmd-shift-b";
export const KEY_ACTION = `mod.open:${TOGGLE_MOD_ID}`;
export const BLOCK = { type: "block", id: MOD_ID, content: { mod: MOD_ID } } as const;
/** Herdr's own layouts: never edited (Herdr replaces them on start). */
const SHIPPED_LAYOUTS = new Set(["main", "terminals", "win98"]);
const PANEL_STACK = "panel-body";

export interface Paths {
  repo: string;
  appHome: string;
  binDir: string;
  skillsDir: string;
}

export function defaultPaths(repo: string, env: NodeJS.ProcessEnv = process.env): Paths {
  const home = env.HOME ?? homedir();
  return {
    repo,
    appHome: appHome(env),
    binDir: join(home, ".local", "bin"),
    skillsDir: join(home, ".claude", "skills"),
  };
}

interface State {
  links: string[];
  layouts: string[];
  key: boolean;
}

/** Notes a link install made, so uninstall removes it. */
const remember = (state: State, l: string): void => void (state.links.includes(l) || state.links.push(l));

const stateDir = (p: Paths) => join(p.appHome, "data", "listo-install");
const statePath = (p: Paths) => join(stateDir(p), "state.json");

function readState(p: Paths): State {
  try {
    return { links: [], layouts: [], key: false, ...(JSON.parse(readFileSync(statePath(p), "utf8")) as Partial<State>) };
  } catch {
    return { links: [], layouts: [], key: false };
  }
}

function writeState(p: Paths, s: State): void {
  mkdirSync(stateDir(p), { recursive: true });
  writeFileSync(statePath(p), `${JSON.stringify(s, null, 2)}\n`);
}

/** Copies `file` to the backup folder once (the first copy is the pre-install original). */
function backup(p: Paths, file: string): string {
  const dest = join(stateDir(p), "backups", file.slice(p.appHome.length + 1).replaceAll("/", "__"));
  mkdirSync(dirname(dest), { recursive: true });
  if (!existsSync(dest)) copyFileSync(file, dest);
  return dest;
}

function writeJsonAtomic(file: string, value: unknown): void {
  const tmp = `${file}.listo-tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(tmp, file);
}

/** lstat that answers "nothing usable there" (undefined) instead of throwing, e.g. ENOTDIR. */
function statLink(path: string) {
  try {
    return lstatSync(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

/** Creates `link` → `target`; fine if it already points there; refuses to replace anything else. */
function link(target: string, linkPath: string, log: string[]): boolean {
  const st = statLink(linkPath);
  if (st) {
    if (st.isSymbolicLink() && resolve(dirname(linkPath), readlinkSync(linkPath)) === target) {
      log.push(`= ${linkPath}`);
      return true;
    }
    log.push(`! ${linkPath} exists and isn't ours: left alone`);
    return false;
  }
  mkdirSync(dirname(linkPath), { recursive: true });
  symlinkSync(target, linkPath);
  log.push(`+ ${linkPath} → ${target}`);
  return true;
}

function unlinkOurs(target: string, linkPath: string, log: string[]): void {
  const st = statLink(linkPath);
  if (!st) return;
  if (st.isSymbolicLink() && resolve(dirname(linkPath), readlinkSync(linkPath)) === target) {
    unlinkSync(linkPath);
    log.push(`- ${linkPath}`);
  } else log.push(`! ${linkPath} isn't our link: left alone`);
}

export const WRAPPER_MARK = "# herdr-listo: listo CLI wrapper";

export function wrapperText(p: Paths, node = process.execPath): string {
  const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
  return [
    "#!/bin/sh",
    `${WRAPPER_MARK} (written by npm run install:local; uninstall:local removes it)`,
    `NODE=${q(node)}`,
    '[ -x "$NODE" ] || NODE="$(command -v node)"',
    `exec "$NODE" ${q(join(p.repo, "src", "cli", "main.ts"))} "$@"`,
    "",
  ].join("\n");
}

const hasMark = (file: string, mark: string): boolean => {
  try {
    return readFileSync(file, "utf8").includes(mark);
  } catch {
    return false;
  }
};
const isOurWrapper = (file: string): boolean => hasMark(file, WRAPPER_MARK);

/** Writes the wrapper; replaces our own wrapper or our older symlink; refuses anything else. */
function writeWrapper(p: Paths, bin: string, log: string[]): boolean {
  const st = statLink(bin);
  const text = wrapperText(p);
  const oldLink = st?.isSymbolicLink() && resolve(dirname(bin), readlinkSync(bin)) === join(p.repo, "src", "cli", "main.ts");
  if (st && !oldLink && !(st.isFile() && isOurWrapper(bin))) {
    log.push(`! ${bin} exists and isn't ours: left alone`);
    return false;
  }
  if (st?.isFile() && readFileSync(bin, "utf8") === text) {
    log.push(`= ${bin}`);
    return true;
  }
  if (oldLink) unlinkSync(bin);
  mkdirSync(dirname(bin), { recursive: true });
  writeFileSync(bin, text, { mode: 0o755 });
  chmodSync(bin, 0o755);
  log.push(`+ ${bin} (wrapper → src/cli/main.ts)`);
  return true;
}

function findNode(n: LayoutNode, id: string): LayoutNode | null {
  if (n.id === id) return n;
  for (const c of n.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

/** Personal layouts (not Herdr's shipped ones) that have the right-panel stack. */
export function targetLayouts(p: Paths): string[] {
  const dir = join(p.appHome, "layouts");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && !SHIPPED_LAYOUTS.has(f.slice(0, -5)))
    .filter((f) => {
      try {
        return findNode(JSON.parse(readFileSync(join(dir, f), "utf8")) as LayoutNode, PANEL_STACK)?.type === "stack";
      } catch {
        return false;
      }
    })
    .map((f) => join(dir, f));
}

/** Every key bound to `KEY` in keys.json, as "section: action". */
function keyUses(keys: Record<string, Record<string, unknown>>): string[] {
  return Object.entries(keys).flatMap(([sec, map]) => (map && typeof map === "object" && KEY in map ? [`${sec}: ${JSON.stringify(map[KEY])}`] : []));
}

export interface InstallOptions {
  /** Install runtime dependencies (proper-lockfile) when missing. */
  deps?: boolean;
  build?: boolean;
  check?: boolean;
}

/** Runtime dependencies: `npm install` (or `npm ci` with a lockfile) only when they don't resolve.
 *  Never `--omit=dev`: this repo is also the dev checkout, and that would remove TypeScript. */
function ensureDeps(p: Paths, log: string[]): void {
  try {
    createRequire(join(p.repo, "package.json")).resolve("proper-lockfile");
    log.push("= dependencies");
    return;
  } catch {
    // missing: install below
  }
  const ci = existsSync(join(p.repo, "package-lock.json"));
  const r = spawnSync("npm", [ci ? "ci" : "install"], { cwd: p.repo, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`npm ${ci ? "ci" : "install"} failed (it needs the network once):\n${r.stderr}`);
  log.push(`+ dependencies (npm ${ci ? "ci" : "install"})`);
}

export function install(p: Paths, opts: InstallOptions = {}): string[] {
  const log: string[] = [];
  moveOldStateDir(p, log);
  const state = readState(p);

  // Every step records what it did in `state`; it's saved even if a later step fails, so
  // uninstall can always undo what was done.
  try {
    if (opts.deps !== false) ensureDeps(p, log);
    if (opts.build !== false) build(p, log);
    migrateOldName(p, state, log);
    linkMods(p, state, log);
    installCli(p, state, log);
    addLayoutBlock(p, state, log);
    bindKey(p, state, log);
    linkSkills(p, state, log);
    removeOldLock(p, log);
  } finally {
    writeState(p, state);
  }
  if (opts.check !== false) checkMods(p, log);
  return log;
}

function build(p: Paths, log: string[]): void {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", join(p.repo, "scripts", "build.ts")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`build failed:\n${r.stderr}`);
  log.push(r.stdout.trim());
}

/** Both mods, as symlinks into Herdr's mods folder (edit + npm run build = live reload). */
function linkMods(p: Paths, state: State, log: string[]): void {
  for (const m of MODS) {
    const l = join(p.appHome, "mods", m);
    if (link(join(p.repo, "dist", "mods", m), l, log)) remember(state, l);
  }
}

/** The CLI: a wrapper, not a symlink. Herdr's exec (the panel's clicks) runs with a PATH that may
 *  not hold the user's node (nvm puts it there only in interactive shells), so `#!/usr/bin/env
 *  node` would fail. The wrapper names the node that ran the install, else finds one on PATH. */
function installCli(p: Paths, state: State, log: string[]): void {
  const bin = join(p.binDir, CLI);
  if (writeWrapper(p, bin, log)) remember(state, bin);
}

/** The Board block in the right-panel stack of each personal layout. */
function addLayoutBlock(p: Paths, state: State, log: string[]): void {
  const layouts = targetLayouts(p);
  if (layouts.length === 0)
    log.push(
      `! no personal layout with a "${PANEL_STACK}" stack: clone Herdr's main layout first (herdr-app do layout.clone '{"name":"main"}'), then install again`,
    );
  for (const file of layouts) {
    const tree = JSON.parse(readFileSync(file, "utf8")) as LayoutNode;
    const stack = findNode(tree, PANEL_STACK);
    if (!stack) continue; // targetLayouts only lists layouts that have it
    if (findNode(tree, BLOCK.id)) log.push(`= ${file}: Board block already there`);
    else {
      backup(p, file);
      (stack.children ??= []).push(structuredClone(BLOCK));
      writeJsonAtomic(file, tree);
      log.push(`+ ${file}: Board block added to ${PANEL_STACK}`);
    }
    if (!state.layouts.includes(file)) state.layouts.push(file);
  }
}

/** cmd-shift-b → the toggle mod, only if no section binds the key already. */
function bindKey(p: Paths, state: State, log: string[]): void {
  const keysFile = join(p.appHome, "keys.json");
  let keys: Record<string, Record<string, unknown>> | null = {};
  try {
    if (existsSync(keysFile)) keys = JSON.parse(readFileSync(keysFile, "utf8")) as Record<string, Record<string, unknown>>;
  } catch {
    keys = null;
  }
  const uses = keys ? keyUses(keys) : [];
  if (!keys) log.push(`! keys.json isn't valid JSON: left alone; bind a key to "${KEY_ACTION}" yourself`);
  else if (keys.global?.[KEY] === KEY_ACTION) log.push(`= keys.json: ${KEY} already opens the Board`);
  else if (uses.length) log.push(`! ${KEY} is taken (${uses.join("; ")}): bind another key to "${KEY_ACTION}" in keys.json`);
  else {
    if (existsSync(keysFile)) backup(p, keysFile);
    (keys.global ??= {})[KEY] = KEY_ACTION;
    writeJsonAtomic(keysFile, keys);
    state.key = true;
    log.push(`+ keys.json: ${KEY} → ${KEY_ACTION}`);
  }
}

/** The Claude Code skills, as symlinks into ~/.claude/skills. */
function linkSkills(p: Paths, state: State, log: string[]): void {
  for (const name of SKILLS) {
    const skillSrc = join(p.repo, "skill", name);
    if (existsSync(join(skillSrc, "SKILL.md"))) {
      const l = join(p.skillsDir, name);
      if (link(skillSrc, l, log)) remember(state, l);
    } else log.push(`! skill/${name}/SKILL.md missing: skill not linked`);
  }
}

/** The old CLI's lock *file* (the lock is now the .write-lock folder). */
function removeOldLock(p: Paths, log: string[]): void {
  const oldLock = join(p.appHome, "data", "boards", ".lock");
  if (statLink(oldLock)?.isFile()) {
    unlinkSync(oldLock);
    log.push(`- ${oldLock} (old lock file)`);
  }
}

/** herdr-app check on both installed mods; a mod that doesn't load fails the install. */
function checkMods(p: Paths, log: string[]): void {
  for (const m of MODS) {
    const r = spawnSync("herdr-app", ["check", join(p.appHome, "mods", m)], { encoding: "utf8" });
    if (r.error) log.push(`! herdr-app check ${m}: ${r.error.message}`);
    else if (r.status !== 0) throw new Error(`herdr-app check ${m} failed:\n${r.stdout}${r.stderr}`);
    else log.push(`✓ herdr-app check ${m}`);
  }
  for (const f of ["layout.error", "keys.error"]) {
    const e = join(p.appHome, f);
    if (existsSync(e)) log.push(`! ${f}: ${readFileSync(e, "utf8").trim().split("\n")[0]}`);
  }
}

export function uninstall(p: Paths): string[] {
  const log: string[] = [];
  const state = readState(p);
  unlinkModsAndSkills(p, log);
  removeCli(p, log);
  removeLayoutBlock(state, log);
  unbindKey(p, state, log);
  removePanelsEntry(p, log);
  writeState(p, { links: [], layouts: [], key: false });
  log.push(`board data kept in ${join(p.appHome, "data", "boards")}; backups in ${join(stateDir(p), "backups")}`);
  return log;
}

function unlinkModsAndSkills(p: Paths, log: string[]): void {
  const targets: Record<string, string> = {
    ...Object.fromEntries(MODS.map((m) => [join(p.appHome, "mods", m), join(p.repo, "dist", "mods", m)])),
    ...Object.fromEntries(SKILLS.map((n) => [join(p.skillsDir, n), join(p.repo, "skill", n)])),
  };
  for (const [l, target] of Object.entries(targets)) unlinkOurs(target, l, log);
}

/** Our wrapper, or the older install's symlink to main.ts. */
function removeCli(p: Paths, log: string[]): void {
  const bin = join(p.binDir, CLI);
  if (isOurWrapper(bin)) {
    unlinkSync(bin);
    log.push(`- ${bin}`);
  } else unlinkOurs(join(p.repo, "src", "cli", "main.ts"), bin, log);
  const stub = join(p.binDir, OLD.cli);
  if (hasMark(stub, STUB_MARK)) {
    unlinkSync(stub);
    log.push(`- ${stub} (rename notice)`);
  }
}

/** Takes the Board block out of the layouts install recorded (just that entry, not a backup). */
function removeLayoutBlock(state: State, log: string[]): void {
  for (const file of state.layouts) {
    if (!existsSync(file)) continue;
    const tree = JSON.parse(readFileSync(file, "utf8")) as LayoutNode;
    const stack = findNode(tree, PANEL_STACK);
    const before = stack?.children?.length ?? 0;
    if (stack?.children) stack.children = stack.children.filter((c) => c.id !== BLOCK.id);
    if ((stack?.children?.length ?? 0) !== before) {
      if (stack?.active === BLOCK.id) stack.active = stack.children?.[0]?.id ?? "";
      writeJsonAtomic(file, tree);
      log.push(`- ${file}: Board block removed`);
    }
  }
}

/** The key, only if install bound it and it still maps to the toggle. */
function unbindKey(p: Paths, state: State, log: string[]): void {
  const keysFile = join(p.appHome, "keys.json");
  if (!state.key || !existsSync(keysFile)) return;
  const keys = JSON.parse(readFileSync(keysFile, "utf8")) as Record<string, Record<string, unknown>>;
  if (keys.global?.[KEY] === KEY_ACTION) {
    delete keys.global[KEY];
    writeJsonAtomic(keysFile, keys);
    log.push(`- keys.json: ${KEY}`);
  }
}

/** The panel adds MOD_ID to Herdr's shared PANELS_KEY ("workspace.panels") (so the tabs mod remembers the
 *  Board per space). Take it out again. Herdr keeps shared state in memory and saves it in the
 *  background, so if Herdr is running it can write the old list back: the log says to restart it. */
function removePanelsEntry(p: Paths, log: string[]): void {
  const sharedFile = join(p.appHome, "shared.json");
  try {
    const shared = JSON.parse(readFileSync(sharedFile, "utf8")) as Record<string, unknown>;
    const panels = shared[PANELS_KEY];
    if (Array.isArray(panels) && panels.includes(MOD_ID)) {
      backup(p, sharedFile);
      shared[PANELS_KEY] = panels.filter((x) => x !== MOD_ID);
      writeJsonAtomic(sharedFile, shared);
      log.push(`- shared.json: "${MOD_ID}" removed from ${PANELS_KEY} (if Herdr is running, quit and reopen it so it doesn't save it back)`);
    }
  } catch {
    // no shared.json: nothing to undo
  }
}

// ---- Moving a machine set up under the old name (herdr-taskboard) to Listo's names. ----

/** What the old name called things. */
const OLD = {
  mod: "taskboard",
  toggle: "taskboard-toggle",
  skills: ["taskboard", "board"],
  cli: "board",
  wrapperMark: "# herdr-taskboard: board CLI wrapper",
  stateDir: "taskboard-install",
  gotoKey: "taskboard.goto",
} as const;

export const STUB_MARK = "# herdr-listo: board was renamed to listo";

/** What ~/.local/bin/board becomes: no alias, just a one-line notice, so agents that still type
 *  `board …` learn the new name instead of getting "command not found". */
export function stubText(): string {
  return [
    "#!/bin/sh",
    `${STUB_MARK} (written by npm run install:local; uninstall:local removes it)`,
    "# The old board-level commands moved into `listo board …` (Q23).",
    'case "$1" in create | archive | rename) set -- board "$@" ;; list) shift; set -- board list "$@" ;; esac',
    'echo "board was renamed to listo: run \\`listo $*\\`" >&2',
    "exit 1",
    "",
  ].join("\n");
}

/** data/taskboard-install → data/listo-install, so uninstall still knows what install did. */
function moveOldStateDir(p: Paths, log: string[]): void {
  const old = join(p.appHome, "data", OLD.stateDir);
  if (!existsSync(old) || existsSync(stateDir(p))) return;
  renameSync(old, stateDir(p));
  log.push(`~ ${old} → ${stateDir(p)}`);
}

/** Every place the old name is wired in: layouts, keys, Herdr's shared state, links, the CLI. Safe to
 *  run again (it only acts on what still says the old name); files are backed up first. */
function migrateOldName(p: Paths, state: State, log: string[]): void {
  renameLayoutBlocks(p, log);
  renameKey(p, log);
  renameSharedEntries(p, log);
  // The old links point at the same repo's old folders.
  const oldLinks: Record<string, string> = {
    [join(p.appHome, "mods", OLD.mod)]: join(p.repo, "dist", "mods", OLD.mod),
    [join(p.appHome, "mods", OLD.toggle)]: join(p.repo, "dist", "mods", OLD.toggle),
    ...Object.fromEntries(OLD.skills.map((n) => [join(p.skillsDir, n), join(p.repo, "skill", n)])),
  };
  for (const [l, target] of Object.entries(oldLinks)) if (statLink(l)) unlinkOurs(target, l, log);
  for (const m of [OLD.mod, OLD.toggle]) {
    const dir = join(p.repo, "dist", "mods", m);
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
      log.push(`- ${dir} (old build)`);
    }
  }
  const bin = join(p.binDir, OLD.cli);
  // An old wrapper becomes the stub; an older stub is refreshed (its hints follow the CLI).
  const isStub = hasMark(bin, STUB_MARK);
  if (hasMark(bin, OLD.wrapperMark) || (isStub && readFileSync(bin, "utf8") !== stubText())) {
    writeFileSync(bin, stubText(), { mode: 0o755 });
    chmodSync(bin, 0o755);
    log.push(`~ ${bin}: ${isStub ? "notice updated" : 'now only says "board was renamed to listo"'}`);
  }
  state.links = state.links.filter((l) => !(l in oldLinks) && l !== bin);
}

/** The Board block: id and content.mod taskboard → listo (and the stack's active child). */
function renameLayoutBlocks(p: Paths, log: string[]): void {
  for (const file of targetLayouts(p)) {
    const tree = JSON.parse(readFileSync(file, "utf8")) as LayoutNode;
    const stack = findNode(tree, PANEL_STACK);
    const old = findNode(tree, OLD.mod);
    if (!stack || !old) continue;
    backup(p, file);
    if (findNode(tree, BLOCK.id)) stack.children = (stack.children ?? []).filter((c) => c.id !== OLD.mod);
    else Object.assign(old, structuredClone(BLOCK));
    if (stack.active === OLD.mod) stack.active = BLOCK.id;
    writeJsonAtomic(file, tree);
    log.push(`~ ${file}: Board block renamed ${OLD.mod} → ${MOD_ID}`);
  }
}

/** Any key that opened the old toggle now opens the new one. */
function renameKey(p: Paths, log: string[]): void {
  const keysFile = join(p.appHome, "keys.json");
  let keys: Record<string, Record<string, unknown>>;
  try {
    keys = JSON.parse(readFileSync(keysFile, "utf8")) as Record<string, Record<string, unknown>>;
  } catch {
    return;
  }
  const oldAction = `mod.open:${OLD.toggle}`;
  let changed = false;
  for (const map of Object.values(keys))
    if (map && typeof map === "object")
      for (const [k, v] of Object.entries(map))
        if (v === oldAction) {
          map[k] = KEY_ACTION;
          changed = true;
        }
  if (!changed) return;
  backup(p, keysFile);
  writeJsonAtomic(keysFile, keys);
  log.push(`~ keys.json: ${oldAction} → ${KEY_ACTION}`);
}

/** Herdr's shared state: the panel entry taskboard → listo, the old full-view goto key dropped. Like
 *  removePanelsEntry, a running Herdr may save its old copy back: the log says to restart it. */
function renameSharedEntries(p: Paths, log: string[]): void {
  const sharedFile = join(p.appHome, "shared.json");
  let shared: Record<string, unknown>;
  try {
    shared = JSON.parse(readFileSync(sharedFile, "utf8")) as Record<string, unknown>;
  } catch {
    return;
  }
  const panels = shared[PANELS_KEY];
  const hasOldPanel = Array.isArray(panels) && panels.includes(OLD.mod);
  if (!hasOldPanel && !(OLD.gotoKey in shared)) return;
  backup(p, sharedFile);
  if (hasOldPanel) shared[PANELS_KEY] = [...new Set((panels as unknown[]).map((x) => (x === OLD.mod ? MOD_ID : x)))];
  delete shared[OLD.gotoKey];
  writeJsonAtomic(sharedFile, shared);
  log.push(`~ shared.json: ${OLD.mod} → ${MOD_ID} (if Herdr is running, quit and reopen it so it doesn't save the old name back)`);
}
