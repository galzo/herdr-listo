// npm run install:local — see installLib.ts.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultPaths, install } from "./installLib.ts";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
try {
  for (const line of install(defaultPaths(repo))) console.log(line);
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
}
