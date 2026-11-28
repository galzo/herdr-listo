// Builds every mod in src/mods/<name>/ into dist/mods/<name>/ for Herdr:
//   *.ts      → *.js via Node's built-in module.stripTypeScriptTypes() (erasableSyntaxOnly
//               guarantees stripping is safe), with relative ".ts" imports rewritten to ".js"
//   ../../domain/*.ts and ../../shared/*.ts imports → that folder is copied (stripped) into the
//               mod's own domain/ or shared/ folder, since Herdr loads a mod only from its own
//               folder (VENDORED lists the folders; they sit side by side there as in src/)
//   anything else (mod.json, icons/*.svg) → copied as-is
// No bundler, no runtime dependencies.
import { stripTypeScriptTypes } from "node:module";
import { cpSync, existsSync, lstatSync, lutimesSync, realpathSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { appHome } from "../src/storage/paths.ts";

const SKIP = new Set(["tsconfig.json"]);
/** The pure folders under src/ a mod may import; each is copied into the mods that use it. */
export const VENDORED = ["domain", "shared"] as const;

/** Rewrites relative import specifiers ending in .ts to .js; `relocate` maps a specifier into a
 *  vendored folder to where the output file sees it. */
export function rewriteImports(code: string, relocate: (spec: string) => string): string {
  return code.replace(
    /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])(\.{1,2}\/[^"']+?)\.ts\2/g,
    (_m, lead: string, q: string, spec: string) => `${lead}${q}${relocate(spec)}.js${q}`,
  );
}

function compile(srcFile: string, rewrite: (spec: string) => string): string {
  const code = readFileSync(srcFile, "utf8");
  return rewriteImports(stripTypeScriptTypes(code, { mode: "strip" }), rewrite);
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

/** Writes only when the content differs, so Herdr reloads only for real changes. */
function writeIfChanged(path: string, text: string): void {
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  writeFileSync(path, text);
}

function posix(p: string): string {
  return p.split(sep).join("/");
}

/** Builds one mod folder; `vendored` are the source folders (src/domain, src/shared) its imports
 *  may reach. Returns the output files written (relative to outDir). */
export function buildMod(modSrc: string, vendored: string[], modOut: string): string[] {
  // Update in place rather than deleting the folder: Herdr watches the installed (symlinked)
  // folder, and replacing the directory itself can go unnoticed, so the mod wouldn't reload.
  mkdirSync(modOut, { recursive: true });
  const before = existsSync(modOut) ? walk(modOut).map((f) => relative(modOut, f)) : [];
  const written: string[] = [];
  const used = new Set<string>();

  for (const file of walk(modSrc)) {
    const rel = relative(modSrc, file);
    if (SKIP.has(rel)) continue;
    const outPath = join(modOut, rel.replace(/\.ts$/, ".js"));
    mkdirSync(dirname(outPath), { recursive: true });
    if (!file.endsWith(".ts")) {
      cpSync(file, outPath);
      written.push(relative(modOut, outPath));
      continue;
    }
    const js = compile(file, (spec) => {
      const target = join(dirname(file), spec);
      for (const folder of vendored) {
        const inside = relative(folder, target);
        if (inside.startsWith("..")) continue;
        used.add(folder);
        let r = posix(relative(dirname(outPath), join(modOut, basename(folder), inside)));
        if (!r.startsWith(".")) r = `./${r}`;
        return r;
      }
      return spec; // the mod's own file
    });
    writeIfChanged(outPath, js);
    written.push(relative(modOut, outPath));
  }

  // A vendored folder may import a sibling one (../domain/…): the copies sit side by side as in
  // src/, so its specifiers stay as they are. Copy until no new folder is reached.
  const copied = new Set<string>();
  while (copied.size < used.size) {
    for (const folder of [...used]) {
      if (copied.has(folder)) continue;
      copied.add(folder);
      for (const file of walk(folder)) {
        if (!file.endsWith(".ts")) continue;
        const outPath = join(modOut, basename(folder), relative(folder, file).replace(/\.ts$/, ".js"));
        mkdirSync(dirname(outPath), { recursive: true });
        const js = compile(file, (spec) => {
          const sibling = vendored.find((v) => !relative(v, join(dirname(file), spec)).startsWith(".."));
          if (sibling) used.add(sibling);
          return spec;
        });
        writeIfChanged(outPath, js);
        written.push(relative(modOut, outPath));
      }
    }
  }
  // Drop files a previous build wrote that this one didn't (keep what herdr-app check adds).
  const keep = new Set([...written, "gpui-kit.d.ts", "jsconfig.json"]);
  for (const rel of before) if (!keep.has(rel)) rmSync(join(modOut, rel), { force: true });
  return written.sort();
}

export function buildAll(root: string): Record<string, string[]> {
  const modsSrc = join(root, "src", "mods");
  const vendored = VENDORED.map((f) => join(root, "src", f));
  const result: Record<string, string[]> = {};
  if (!existsSync(modsSrc)) return result;
  for (const name of readdirSync(modsSrc)) {
    const modSrc = join(modsSrc, name);
    if (!statSync(modSrc).isDirectory()) continue;
    result[name] = buildMod(modSrc, vendored, join(root, "dist", "mods", name));
  }
  return result;
}

/** Herdr watches ~/.config/herdr-app/mods, and macOS doesn't report changes behind a symlink:
 *  touching the installed link itself is what makes Herdr reload a rebuilt mod. */
export function pokeInstalled(root: string, names: string[]): void {
  const mods = join(appHome(), "mods");
  for (const name of names) {
    const link = join(mods, name);
    const st = lstatSync(link, { throwIfNoEntry: false });
    if (!st?.isSymbolicLink()) continue;
    if (realpathSync(link) !== realpathSync(join(root, "dist", "mods", name))) continue;
    const now = new Date();
    lutimesSync(link, now, now);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const built = buildAll(root);
  pokeInstalled(root, Object.keys(built));
  const names = Object.keys(built);
  if (names.length === 0) console.log("✓ build: no mods yet");
  for (const [name, files] of Object.entries(built)) console.log(`✓ build: dist/mods/${name} (${files.length} files)`);
}
