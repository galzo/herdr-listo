#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): removes what stage.sh and seed.sh made: the demo tabs' bindings,
# the Herdr space "orders-api", the board `demo-api` and /tmp/orders-api. No other board is touched.
set -euo pipefail
boards="${LISTO_DIR:-${HERDR_APP_HOME:-$HOME/.config/herdr-app}/data/boards}"

listo tab unbind --all demo-api >/dev/null 2>&1 || true
space=$(herdr-app ls 2>/dev/null | node -e '
  const ls = JSON.parse(require("fs").readFileSync(0, "utf8"));
  console.log(ls.spaces.find((s) => s.name === "orders-api")?.id ?? "");
' || true)
if [ -n "$space" ]; then herdr-app do space.close "{\"id\":\"$space\",\"confirmed\":true}" >/dev/null; fi
if listo board list | grep -q '^demo-api '; then listo board archive demo-api >/dev/null; fi
# The archived copy is demo data too. (Outside the demo, only the CLI touches board files.)
rm -f "$boards/archive/demo-api.json" "$boards/archive/demo-api.json.1"
rm -rf /tmp/orders-api
echo "demo removed"
