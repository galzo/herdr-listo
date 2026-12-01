#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): the README's GIF scene. Run it in the demo "api" tab (after
# stage.sh) while recording: a made-up agent finishes task 3 and the board beside it updates live.
# It re-seeds first, so every take starts the same. SPEED=2 plays it twice as slow.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
export LISTO_BOARD=demo-api
speed="${SPEED:-1}"
dim=$'\e[2m' green=$'\e[32m' cyan=$'\e[36m' yellow=$'\e[33m' bold=$'\e[1m' off=$'\e[0m'

pause() { sleep "$(echo "$1 * $speed" | bc -l)"; }
say() { printf '%s\n' "$*"; pause 0.9; }
tool() { printf '%s●%s %s%s%s %s\n' "$green" "$off" "$bold" "$1" "$off" "$2"; pause 0.7; }
out() { printf '  %s⎿%s  %s\n' "$dim" "$off" "$*"; pause 0.5; }
# Types a listo command, runs it for real, and shows its one-line answer.
run() {
  printf '%s$ ' "$dim"
  local i
  for ((i = 0; i < ${#1}; i++)); do printf '%s' "${1:i:1}"; pause 0.02; done
  printf '%s\n' "$off"
  printf '  %s%s%s\n' "$cyan" "$(eval "$1")" "$off"
  pause 1.4
}

DEMO_PLAY=1 "$here/seed.sh" >/dev/null
clear
pause 1

say "${bold}agent${off} › task 3: JWT auth · steps 1-3 done, on to refresh rotation"
say ""
tool Edit "src/auth/refresh.ts"
out "${green}+ if (row.revoked_at) await revokeFamily(row.family_id) // reuse = theft${off}"
tool Bash "npm test -- auth/refresh"
out "${green}✓${off} 11 passed ${dim}(0.9s)${off}"
run 'listo step check 3 4'
tool Edit "src/routes/logout.ts, src/routes/password.ts"
run 'listo step check 3 5'
say ""
say "${yellow}?${off} Before the e2e suite: access token TTL, 15 min or 1 h?"
run 'listo question add 3 "Access token TTL: 15 min or 1 h?"'
pause 1.2
say "${bold}you${off} › 15 min, refresh is cheap now"
run 'listo decision add 3 "Access token TTL: 15 min" --answers q1'
tool Bash "npm run test:e2e -- auth"
out "${yellow}!${off} 1 failed: token expired 4s early on the CI runner"
run 'listo note add 3 "CI clock skew: verify with a 30 s leeway"'
out "${green}✓${off} 58 passed ${dim}(12.4s)${off}"
tool Bash "gh pr create --fill"
run 'listo task add-link 3 pr --key "#318"'
run 'listo step check 3 6'
run 'listo task set-status 3 done'
say ""
say "${bold}agent${off} › task 3 done. Next: task 6, remove /v1/sessions"
run 'listo tab set-current-task 6 --tab api'
run 'listo task set-status 6 doing'
pause 2
