// Writes a fake `hc` executable into a temp folder, for tests that put it first on PATH.
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** `terminals`: terminal id → labels. Unknown ids exit 1 like the real hc. Returns the folder. */
export function fakeHc(terminals: Record<string, Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), "tb-fakehc-"));
  const data = JSON.stringify(terminals);
  const script = `#!/usr/bin/env node
const terminals = ${data};
const [cmd, id] = process.argv.slice(2);
if (cmd !== "get" || !terminals[id]) { process.stderr.write("hc: no terminal " + id + "\\n"); process.exit(1); }
process.stdout.write(JSON.stringify({ address: id, labels: terminals[id] }));
`;
  const p = join(dir, "hc");
  writeFileSync(p, script);
  chmodSync(p, 0o755);
  return dir;
}
