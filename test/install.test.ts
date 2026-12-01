import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, lstatSync, readlinkSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { install, uninstall, type Paths, KEY, KEY_ACTION, STUB_MARK } from "../scripts/installLib.ts";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");

function fakeHome(keys: object = { global: { "cmd-b": "layout.toggle:sidebar" } }): Paths {
  const home = mkdtempSync(join(tmpdir(), "tb-install-"));
  const appHome = join(home, ".config", "herdr-app");
  mkdirSync(join(appHome, "layouts"), { recursive: true });
  mkdirSync(join(appHome, "mods"), { recursive: true });
  const layout = {
    id: "root",
    type: "row",
    children: [
      {
        id: "panel",
        type: "column",
        hidden: true,
        children: [{ id: "panel-body", type: "stack", active: "files", children: [{ id: "files", type: "block", content: { mod: "files" } }] }],
      },
    ],
  };
  writeFileSync(join(appHome, "layouts", "main-copy.json"), JSON.stringify(layout));
  writeFileSync(join(appHome, "layouts", "main.json"), JSON.stringify(layout)); // Herdr's own: never touched
  writeFileSync(join(appHome, "keys.json"), JSON.stringify(keys));
  return { repo, appHome, binDir: join(home, ".local", "bin"), skillsDir: join(home, ".claude", "skills") };
}

const panelChildren = (p: Paths, f = "main-copy.json") =>
  JSON.parse(readFileSync(join(p.appHome, "layouts", f), "utf8")).children[0].children[0].children.map((c: { id: string }) => c.id);

test("install links, adds the block and key; is idempotent; uninstall undoes it", () => {
  const p = fakeHome();
  const mainBefore = readFileSync(join(p.appHome, "layouts", "main.json"), "utf8");
  install(p, { deps: false, build: false, check: false });
  const second = install(p, { deps: false, build: false, check: false });
  assert.ok(
    second.every((l) => !l.startsWith("+")),
    `second run changed something:\n${second.join("\n")}`,
  );

  assert.equal(readlinkSync(join(p.appHome, "mods", "listo")), join(repo, "dist", "mods", "listo"));
  assert.equal(readlinkSync(join(p.appHome, "mods", "listo-toggle")), join(repo, "dist", "mods", "listo-toggle"));
  const wrapper = readFileSync(join(p.binDir, "listo"), "utf8");
  assert.match(wrapper, /herdr-listo: listo CLI wrapper/);
  assert.ok(wrapper.includes(join(repo, "src", "cli", "main.ts")));
  const r = spawnSync(join(p.binDir, "listo"), ["guide"], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /WHEN TO UPDATE/);
  assert.deepEqual(panelChildren(p), ["files", "listo"]);
  assert.equal(readFileSync(join(p.appHome, "layouts", "main.json"), "utf8"), mainBefore);
  assert.equal(readlinkSync(join(p.skillsDir, "listo")), join(repo, "skill", "listo"));
  assert.equal(JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8")).global[KEY], KEY_ACTION);
  assert.ok(existsSync(join(p.appHome, "data", "listo-install", "backups", "keys.json")));

  mkdirSync(join(p.appHome, "data", "boards"), { recursive: true });
  writeFileSync(join(p.appHome, "data", "boards", "x.json"), "{}");
  uninstall(p);
  assert.ok(!lstatSync(join(p.appHome, "mods", "listo"), { throwIfNoEntry: false }));
  assert.ok(!lstatSync(join(p.binDir, "listo"), { throwIfNoEntry: false }));
  assert.deepEqual(panelChildren(p), ["files"]);
  assert.ok(!lstatSync(join(p.skillsDir, "listo"), { throwIfNoEntry: false }));
  const keys = JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8"));
  assert.deepEqual(keys, { global: { "cmd-b": "layout.toggle:sidebar" } });
  assert.ok(existsSync(join(p.appHome, "data", "boards", "x.json")), "board data is never deleted");

  install(p, { deps: false, build: false, check: false }); // reinstall → same state
  assert.deepEqual(panelChildren(p), ["files", "listo"]);
});

test("a taken key is left alone with a warning, and uninstall doesn't remove it", () => {
  const p = fakeHome({ global: { [KEY]: "something.else" } });
  const log = install(p, { deps: false, build: false, check: false });
  assert.ok(log.some((l) => l.includes(`${KEY} is taken`)));
  uninstall(p);
  assert.equal(JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8")).global[KEY], "something.else");
});

test("files that aren't ours are never replaced", () => {
  const p = fakeHome();
  mkdirSync(p.binDir, { recursive: true });
  writeFileSync(join(p.binDir, "listo"), "#!/bin/sh\necho other\n");
  const log = install(p, { deps: false, build: false, check: false });
  assert.ok(log.some((l) => l.includes("isn't ours")));
  uninstall(p);
  assert.equal(readFileSync(join(p.binDir, "listo"), "utf8"), "#!/bin/sh\necho other\n");
});

test("an older symlink install is upgraded to the wrapper", () => {
  const p = fakeHome();
  mkdirSync(p.binDir, { recursive: true });
  symlinkSync(join(repo, "src", "cli", "main.ts"), join(p.binDir, "listo"));
  install(p, { deps: false, build: false, check: false });
  assert.ok(lstatSync(join(p.binDir, "listo")).isFile());
  uninstall(p);
  assert.ok(!lstatSync(join(p.binDir, "listo"), { throwIfNoEntry: false }));
});

test("uninstall takes listo out of shared workspace.panels, keeping the rest", () => {
  const p = fakeHome();
  writeFileSync(join(p.appHome, "shared.json"), JSON.stringify({ layout: "main-copy", "workspace.panels": ["files", "changes", "listo"] }));
  install(p, { deps: false, build: false, check: false });
  uninstall(p);
  assert.deepEqual(JSON.parse(readFileSync(join(p.appHome, "shared.json"), "utf8")), { layout: "main-copy", "workspace.panels": ["files", "changes"] });
});

test("state is saved even when a later step fails; a broken keys.json is a warning", () => {
  const p = fakeHome();
  writeFileSync(join(p.appHome, "keys.json"), "{ not json");
  const log = install(p, { deps: false, build: false, check: false });
  assert.ok(log.some((l) => l.includes("keys.json isn't valid JSON")));
  const state = JSON.parse(readFileSync(join(p.appHome, "data", "listo-install", "state.json"), "utf8"));
  assert.equal(state.layouts.length, 1);
  assert.equal(readFileSync(join(p.appHome, "keys.json"), "utf8"), "{ not json");
  // a failing step: a non-directory where the skills folder must go
  const q = fakeHome();
  mkdirSync(dirname(q.skillsDir), { recursive: true });
  writeFileSync(q.skillsDir, "not a folder");
  assert.throws(() => install(q, { deps: false, build: false, check: false }));
  const st = JSON.parse(readFileSync(join(q.appHome, "data", "listo-install", "state.json"), "utf8"));
  assert.equal(st.layouts.length, 1, "the layout edit is recorded, so uninstall can undo it");
  uninstall(q);
  assert.deepEqual(panelChildren(q), ["files"]);
});

test("install removes the old CLI's .lock file", () => {
  const p = fakeHome();
  mkdirSync(join(p.appHome, "data", "boards"), { recursive: true });
  writeFileSync(join(p.appHome, "data", "boards", ".lock"), "");
  install(p, { deps: false, build: false, check: false });
  assert.ok(!existsSync(join(p.appHome, "data", "boards", ".lock")));
});

test("a machine set up under the old name (taskboard) moves to listo; the old board command only says it was renamed", () => {
  // A fake repo, so the old build folders install deletes are the test's, not this checkout's.
  const fakeRepo = mkdtempSync(join(tmpdir(), "tb-repo-"));
  mkdirSync(join(fakeRepo, "skill", "listo"), { recursive: true });
  writeFileSync(join(fakeRepo, "skill", "listo", "SKILL.md"), "---\nname: listo\n---\n");
  mkdirSync(join(fakeRepo, "dist", "mods", "taskboard"), { recursive: true });
  const p = { ...fakeHome({ global: { [KEY]: "mod.open:taskboard-toggle", "cmd-b": "layout.toggle:sidebar" } }), repo: fakeRepo };
  // The old install: block, key, shared entries, links, wrapper and state, all under the old names.
  const layoutFile = join(p.appHome, "layouts", "main-copy.json");
  const layout = JSON.parse(readFileSync(layoutFile, "utf8"));
  const stack = layout.children[0].children[0];
  stack.children.push({ type: "block", id: "taskboard", content: { mod: "taskboard" } });
  stack.active = "taskboard";
  writeFileSync(layoutFile, JSON.stringify(layout));
  writeFileSync(join(p.appHome, "shared.json"), JSON.stringify({ "workspace.panels": ["files", "taskboard"], "taskboard.goto": { board: "x" }, other: 1 }));
  symlinkSync(join(fakeRepo, "dist", "mods", "taskboard"), join(p.appHome, "mods", "taskboard"));
  symlinkSync(join(fakeRepo, "dist", "mods", "taskboard-toggle"), join(p.appHome, "mods", "taskboard-toggle"));
  mkdirSync(p.skillsDir, { recursive: true });
  symlinkSync(join(fakeRepo, "skill", "taskboard"), join(p.skillsDir, "taskboard"));
  symlinkSync(join(fakeRepo, "skill", "board"), join(p.skillsDir, "board"));
  mkdirSync(p.binDir, { recursive: true });
  writeFileSync(join(p.binDir, "board"), '#!/bin/sh\n# herdr-taskboard: board CLI wrapper (old)\nexec node main.ts "$@"\n', { mode: 0o755 });
  const oldState = join(p.appHome, "data", "taskboard-install");
  mkdirSync(oldState, { recursive: true });
  writeFileSync(
    join(oldState, "state.json"),
    JSON.stringify({ links: [join(p.binDir, "board"), join(p.skillsDir, "board")], layouts: [layoutFile], key: true }),
  );

  install(p, { deps: false, build: false, check: false });

  const after = JSON.parse(readFileSync(layoutFile, "utf8")).children[0].children[0];
  assert.deepEqual(
    after.children.map((c: { id: string }) => c.id),
    ["files", "listo"],
  );
  assert.equal(after.active, "listo");
  assert.equal(after.children[1].content.mod, "listo");
  const keys = JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8"));
  assert.equal(keys.global[KEY], KEY_ACTION);
  const shared = JSON.parse(readFileSync(join(p.appHome, "shared.json"), "utf8"));
  assert.deepEqual(shared, { "workspace.panels": ["files", "listo"], other: 1 });
  for (const gone of [
    join(p.appHome, "mods", "taskboard"),
    join(p.appHome, "mods", "taskboard-toggle"),
    join(p.skillsDir, "taskboard"),
    join(p.skillsDir, "board"),
  ])
    assert.ok(!lstatSync(gone, { throwIfNoEntry: false }), `${gone} should be gone`);
  assert.ok(!existsSync(oldState), "old state folder moved");
  assert.ok(!existsSync(join(fakeRepo, "dist", "mods", "taskboard")), "old build removed");
  const state = JSON.parse(readFileSync(join(p.appHome, "data", "listo-install", "state.json"), "utf8"));
  assert.equal(state.key, true);
  assert.ok(!state.links.includes(join(p.binDir, "board")));

  const stub = spawnSync(join(p.binDir, "board"), ["task", "add", "x"], { encoding: "utf8" });
  assert.equal(stub.status, 1);
  assert.equal(stub.stderr.trim(), "board was renamed to listo: run `listo task add x`");
  assert.ok(readFileSync(join(p.binDir, "board"), "utf8").includes(STUB_MARK));
  // The old board-level commands point at their `listo board …` names (Q23).
  const hint = (...args: string[]) => spawnSync(join(p.binDir, "board"), args, { encoding: "utf8" }).stderr.trim();
  assert.equal(hint("create", "x", "X"), "board was renamed to listo: run `listo board create x X`");
  assert.equal(hint("list"), "board was renamed to listo: run `listo board list`");

  const second = install(p, { deps: false, build: false, check: false });
  assert.ok(
    second.every((l) => !l.startsWith("~") && !l.startsWith("+")),
    `second run changed something:\n${second.join("\n")}`,
  );

  uninstall(p);
  assert.ok(!lstatSync(join(p.binDir, "board"), { throwIfNoEntry: false }), "uninstall removes the notice");
  assert.ok(!lstatSync(join(p.binDir, "listo"), { throwIfNoEntry: false }));
  assert.equal(JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8")).global[KEY], undefined);
});
