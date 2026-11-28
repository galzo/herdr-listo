import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, lstatSync, readlinkSync, existsSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { install, uninstall, type Paths, KEY, KEY_ACTION } from "../scripts/installLib.ts";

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

  assert.equal(readlinkSync(join(p.appHome, "mods", "taskboard")), join(repo, "dist", "mods", "taskboard"));
  assert.equal(readlinkSync(join(p.appHome, "mods", "taskboard-toggle")), join(repo, "dist", "mods", "taskboard-toggle"));
  const wrapper = readFileSync(join(p.binDir, "board"), "utf8");
  assert.match(wrapper, /herdr-taskboard: board CLI wrapper/);
  assert.ok(wrapper.includes(join(repo, "src", "cli", "main.ts")));
  const r = spawnSync(join(p.binDir, "board"), ["guide"], { encoding: "utf8", env: { PATH: "/usr/bin:/bin" } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /WHEN TO UPDATE/);
  assert.deepEqual(panelChildren(p), ["files", "taskboard"]);
  assert.equal(readFileSync(join(p.appHome, "layouts", "main.json"), "utf8"), mainBefore);
  assert.equal(readlinkSync(join(p.skillsDir, "taskboard")), join(repo, "skill", "taskboard"));
  assert.equal(readlinkSync(join(p.skillsDir, "board")), join(repo, "skill", "board"));
  assert.equal(JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8")).global[KEY], KEY_ACTION);
  assert.ok(existsSync(join(p.appHome, "data", "taskboard-install", "backups", "keys.json")));

  mkdirSync(join(p.appHome, "data", "boards"), { recursive: true });
  writeFileSync(join(p.appHome, "data", "boards", "x.json"), "{}");
  uninstall(p);
  assert.ok(!lstatSync(join(p.appHome, "mods", "taskboard"), { throwIfNoEntry: false }));
  assert.ok(!lstatSync(join(p.binDir, "board"), { throwIfNoEntry: false }));
  assert.deepEqual(panelChildren(p), ["files"]);
  assert.ok(!lstatSync(join(p.skillsDir, "board"), { throwIfNoEntry: false }));
  const keys = JSON.parse(readFileSync(join(p.appHome, "keys.json"), "utf8"));
  assert.deepEqual(keys, { global: { "cmd-b": "layout.toggle:sidebar" } });
  assert.ok(existsSync(join(p.appHome, "data", "boards", "x.json")), "board data is never deleted");

  install(p, { deps: false, build: false, check: false }); // reinstall → same state
  assert.deepEqual(panelChildren(p), ["files", "taskboard"]);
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
  writeFileSync(join(p.binDir, "board"), "#!/bin/sh\necho other\n");
  const log = install(p, { deps: false, build: false, check: false });
  assert.ok(log.some((l) => l.includes("isn't ours")));
  uninstall(p);
  assert.equal(readFileSync(join(p.binDir, "board"), "utf8"), "#!/bin/sh\necho other\n");
});

test("an older symlink install is upgraded to the wrapper", () => {
  const p = fakeHome();
  mkdirSync(p.binDir, { recursive: true });
  symlinkSync(join(repo, "src", "cli", "main.ts"), join(p.binDir, "board"));
  install(p, { deps: false, build: false, check: false });
  assert.ok(lstatSync(join(p.binDir, "board")).isFile());
  uninstall(p);
  assert.ok(!lstatSync(join(p.binDir, "board"), { throwIfNoEntry: false }));
});

test("uninstall takes taskboard out of shared workspace.panels, keeping the rest", () => {
  const p = fakeHome();
  writeFileSync(join(p.appHome, "shared.json"), JSON.stringify({ layout: "main-copy", "workspace.panels": ["files", "changes", "taskboard"] }));
  install(p, { deps: false, build: false, check: false });
  uninstall(p);
  assert.deepEqual(JSON.parse(readFileSync(join(p.appHome, "shared.json"), "utf8")), { layout: "main-copy", "workspace.panels": ["files", "changes"] });
});

test("state is saved even when a later step fails; a broken keys.json is a warning", () => {
  const p = fakeHome();
  writeFileSync(join(p.appHome, "keys.json"), "{ not json");
  const log = install(p, { deps: false, build: false, check: false });
  assert.ok(log.some((l) => l.includes("keys.json isn't valid JSON")));
  const state = JSON.parse(readFileSync(join(p.appHome, "data", "taskboard-install", "state.json"), "utf8"));
  assert.equal(state.layouts.length, 1);
  assert.equal(readFileSync(join(p.appHome, "keys.json"), "utf8"), "{ not json");
  // a failing step: a non-directory where the skills folder must go
  const q = fakeHome();
  mkdirSync(dirname(q.skillsDir), { recursive: true });
  writeFileSync(q.skillsDir, "not a folder");
  assert.throws(() => install(q, { deps: false, build: false, check: false }));
  const st = JSON.parse(readFileSync(join(q.appHome, "data", "taskboard-install", "state.json"), "utf8"));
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
