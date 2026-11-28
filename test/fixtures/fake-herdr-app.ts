// Writes a fake `herdr-app` executable into a temp folder, for tests that put it first on PATH.
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** `ls` → one active space with `tabs`; `status` → layout "main-copy"; `do <cmd> <json>` → appends
 *  "<cmd> <json>" to `opts.log` (if given) and prints {"ok":true}. `fail: true` makes every command
 *  exit 1 (Herdr isn't running). Returns the folder. */
export function fakeHerdrApp(tabs: { id: string; name: string }[], opts: { log?: string; fail?: boolean } = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "tb-fakeapp-"));
  const ls = JSON.stringify({ spaces: [{ id: "sp1", name: "s", active: true, tabs }] });
  const script = opts.fail
    ? "#!/bin/sh\nexit 1\n"
    : `#!/bin/sh
case "$1" in
  status) echo '{"layout":"main-copy"}' ;;
  ls) cat <<'JSON'
${ls}
JSON
  ;;
  do) shift; ${opts.log ? `echo "$*" >> '${opts.log}';` : ""} echo '{"ok":true}' ;;
  *) exit 2 ;;
esac
`;
  const p = join(dir, "herdr-app");
  writeFileSync(p, script);
  chmodSync(p, 0o755);
  return dir;
}
