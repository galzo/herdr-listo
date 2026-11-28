import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildMod, rewriteImports } from "../scripts/build.ts";

test("rewriteImports turns relative .ts specifiers into .js, leaves bare ones", () => {
  const code = `import { a } from "./a.ts";\nimport x from '../b/c.ts';\nimport { View } from "gpui-kit";\nconst m = import("./d.ts");`;
  const out = rewriteImports(code, (s) => s);
  assert.match(out, /from "\.\/a\.js"/);
  assert.match(out, /from '\.\.\/b\/c\.js'/);
  assert.match(out, /from "gpui-kit"/);
  assert.match(out, /import\("\.\/d\.js"\)/);
});

test("buildMod strips types, copies assets, and vendors domain imports", () => {
  const root = mkdtempSync(join(tmpdir(), "tb-build-"));
  const src = join(root, "src", "mods", "demo");
  const domain = join(root, "src", "domain");
  mkdirSync(join(src, "icons"), { recursive: true });
  mkdirSync(domain, { recursive: true });
  writeFileSync(join(domain, "model.ts"), `export type N = number;\nexport const one: N = 1;\n`);
  writeFileSync(join(domain, "ops.ts"), `import { one } from "./model.ts";\nexport const two = (): number => one + 1;\n`);
  writeFileSync(join(src, "main.ts"), `import { two } from "../../domain/ops.ts";\nimport { h } from "./helper.ts";\nexport const v: number = two() + h;\n`);
  writeFileSync(join(src, "helper.ts"), `export const h: number = 3;\n`);
  writeFileSync(join(src, "mod.json"), `{"place":"none"}`);
  writeFileSync(join(src, "icons", "x.svg"), `<svg/>`);
  writeFileSync(join(src, "tsconfig.json"), `{}`);

  const out = join(root, "dist", "mods", "demo");
  const files = buildMod(src, [domain], out);
  assert.deepEqual(files, ["domain/model.js", "domain/ops.js", "helper.js", "icons/x.svg", "main.js", "mod.json"]);
  const main = readFileSync(join(out, "main.js"), "utf8");
  assert.match(main, /from "\.\/domain\/ops\.js"/);
  assert.match(main, /from "\.\/helper\.js"/);
  assert.doesNotMatch(main, /: number/);
  assert.match(readFileSync(join(out, "domain", "ops.js"), "utf8"), /from "\.\/model\.js"/);
  assert.ok(!existsSync(join(out, "tsconfig.json")));
});

test("buildMod vendors shared/ beside domain/, and the domain files a shared file imports", () => {
  const root = mkdtempSync(join(tmpdir(), "tb-build3-"));
  const src = join(root, "src", "mods", "demo");
  const domain = join(root, "src", "domain");
  const shared = join(root, "src", "shared");
  for (const d of [join(src, "logic"), domain, shared]) mkdirSync(d, { recursive: true });
  writeFileSync(join(domain, "model.ts"), `export const one: number = 1;\n`);
  writeFileSync(join(shared, "names.ts"), `import { one } from "../domain/model.ts";\nexport const ID: string = "x" + one;\n`);
  writeFileSync(join(src, "logic", "a.ts"), `import { ID } from "../../../shared/names.ts";\nexport const a = ID;\n`);
  const out = join(root, "dist", "mods", "demo");
  assert.deepEqual(buildMod(src, [domain, shared], out), ["domain/model.js", "logic/a.js", "shared/names.js"]);
  assert.match(readFileSync(join(out, "logic", "a.js"), "utf8"), /from "\.\.\/shared\/names\.js"/);
  assert.match(readFileSync(join(out, "shared", "names.js"), "utf8"), /from "\.\.\/domain\/model\.js"/);
});

test("buildMod updates in place: keeps the folder, removes stale files", () => {
  const root = mkdtempSync(join(tmpdir(), "tb-build2-"));
  const src = join(root, "src", "mods", "m");
  const domain = join(root, "src", "domain");
  mkdirSync(src, { recursive: true });
  mkdirSync(domain, { recursive: true });
  writeFileSync(join(src, "main.ts"), `export const a: number = 1;\n`);
  writeFileSync(join(src, "old.ts"), `export const b = 2;\n`);
  const out = join(root, "dist", "m");
  buildMod(src, [domain], out);
  const ino = statSync(out).ino;
  rmSync(join(src, "old.ts"));
  writeFileSync(join(out, "jsconfig.json"), "{}");
  assert.deepEqual(buildMod(src, [domain], out), ["main.js"]);
  assert.equal(statSync(out).ino, ino);
  assert.ok(!existsSync(join(out, "old.js")));
  assert.ok(existsSync(join(out, "jsconfig.json")));
});
