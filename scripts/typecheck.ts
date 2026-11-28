// Type-checks both halves of the repo:
//   tsconfig.json           Node side (domain, shared, storage, herdr-core, cli, scripts, tests)
//   src/mods/tsconfig.json  Herdr mods, against Herdr's herdr.d.ts / gpui-kit.d.ts
// Herdr rewrites its .d.ts files on every start, so we link to them instead of copying.
// TypeScript 6, not 7: typescript-eslint needs TypeScript's JS API, which 7 doesn't have yet.
import { existsSync, lstatSync, symlinkSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { appHome as herdrHome } from "../src/storage/paths.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appHome = herdrHome();

for (const name of ["herdr.d.ts", "gpui-kit.d.ts"]) {
  const target = join(appHome, name);
  const link = join(root, "types", name);
  if (!existsSync(target)) {
    console.error(`✗ ${target} not found (start the Herdr app once; it writes its type files)`);
    process.exit(1);
  }
  if (lstatSync(link, { throwIfNoEntry: false })) unlinkSync(link);
  symlinkSync(target, link);
}

const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
let failed = false;
for (const project of ["tsconfig.json", "src/mods/tsconfig.json"]) {
  const r = spawnSync(tsc, ["-p", project], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) failed = true;
  else console.log(`✓ ${project}`);
}
process.exit(failed ? 1 : 0);
