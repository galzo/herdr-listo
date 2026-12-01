#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): sets the scene for the README's screenshots. Seeds `demo-shop`,
# makes a Herdr space "Demo shop" with the tabs "checkout" and "emails" (each with a made-up agent
# transcript), binds both to the board, and opens the Listo panel. Needs the Herdr app running.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
folder=/tmp/demo-shop
mkdir -p "$folder"

# id of the space named "Demo shop", or of one of its tabs, from `herdr-app ls`.
find_id() {
  herdr-app ls | node -e '
    const ls = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const space = ls.spaces.find((s) => s.name === "Demo shop");
    const want = process.argv[1];
    const hit = !space ? undefined : want === "space" ? space : space.tabs.find((t) => t.name === want);
    if (hit) console.log(hit.id);
  ' "$1"
}
pane() { printf '["bash","-c","%s/pane.sh %s; exec bash"]' "$here" "$1"; }

"$here/seed.sh"
if [ -z "$(find_id space)" ]; then
  herdr-app do space.new "{\"name\":\"Demo shop\",\"folder\":\"$folder\",\"tab\":\"checkout\",\"argv\":$(pane checkout)}" >/dev/null
  space=$(find_id space)
  herdr-app do tab.new "{\"name\":\"emails\",\"space\":\"$space\",\"folder\":\"$folder\",\"argv\":$(pane emails),\"focus\":false}" >/dev/null
fi
checkout=$(find_id checkout)
emails=$(find_id emails)
listo tab bind demo-shop --tab "$checkout" --tab-name checkout >/dev/null
listo tab bind demo-shop --tab "$emails" --tab-name emails >/dev/null
listo tab set-current-task 3 --tab "$checkout" >/dev/null
listo tab set-current-task 4 --tab "$emails" >/dev/null
herdr-app do tab.select "{\"id\":\"$checkout\"}" >/dev/null
listo panel open --board demo-shop >/dev/null || true
echo "Demo shop staged: checkout ($checkout) on task 3, emails ($emails) on task 4"
