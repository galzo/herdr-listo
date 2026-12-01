#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): sets the scene for the README's screenshots. Seeds `demo-api`,
# makes a Herdr space "orders-api" with the tabs "api", "db" and "tests" (each with a made-up agent
# session), binds them to the board, and opens the Listo panel on "api". Needs the Herdr app running.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
space_name=orders-api
folder=/tmp/orders-api
mkdir -p "$folder"

# id of the demo space, or of one of its tabs, from `herdr-app ls`.
find_id() {
  herdr-app ls | node -e '
    const ls = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const [name, want] = process.argv.slice(1);
    const space = ls.spaces.find((s) => s.name === name);
    const hit = !space ? undefined : want === "space" ? space : space.tabs.find((t) => t.name === want);
    if (hit) console.log(hit.id);
  ' "$space_name" "$1"
}
pane() { printf '["bash","-c","%s/pane.sh %s; BASH_SILENCE_DEPRECATION_WARNING=1 exec bash"]' "$here" "$1"; }

"$here/seed.sh"
if [ -z "$(find_id space)" ]; then
  herdr-app do space.new "{\"name\":\"$space_name\",\"folder\":\"$folder\",\"tab\":\"api\",\"argv\":$(pane api)}" >/dev/null
  space=$(find_id space)
  for tab in db tests; do
    herdr-app do tab.new "{\"name\":\"$tab\",\"space\":\"$space\",\"folder\":\"$folder\",\"argv\":$(pane $tab),\"focus\":false}" >/dev/null
  done
fi
for pair in api:3 db:3a tests:5; do
  tab=${pair%%:*} task=${pair#*:}
  id=$(find_id "$tab")
  listo tab bind demo-api --tab "$id" --tab-name "$tab" >/dev/null
  listo tab set-current-task "$task" --tab "$id" >/dev/null
done
herdr-app do tab.select "{\"id\":\"$(find_id api)\"}" >/dev/null
listo panel open --board demo-api >/dev/null || true
echo "staged: space $space_name, tabs api (task 3), db (3a), tests (5)"
