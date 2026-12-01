#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): the README's GIF scene. Run it in the demo "checkout" tab (after
# stage.sh) while recording: a made-up agent finishes task 3 and the board beside it updates live.
# It re-seeds first, so every take starts the same. SPEED=2 plays it twice as slow.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
export LISTO_BOARD=demo-shop
speed="${SPEED:-1}"
dim=$'\e[2m' green=$'\e[32m' cyan=$'\e[36m' yellow=$'\e[33m' bold=$'\e[1m' off=$'\e[0m'

pause() { sleep "$(echo "$1 * $speed" | bc -l)"; }
say() { printf '%s\n' "$*"; pause 0.9; }
# Types a listo command, runs it for real, and shows its one-line answer.
run() {
  printf '%s$ ' "$dim"
  local i
  for ((i = 0; i < ${#1}; i++)); do printf '%s' "${1:i:1}"; pause 0.02; done
  printf '%s\n' "$off"
  printf '  %s%s%s\n' "$cyan" "$(eval "$1")" "$off"
  pause 1.4
}

"$here/seed.sh" >/dev/null
listo question remove 3 q1 >/dev/null # it lands live below
clear
pause 1

say "${bold}agent${off} › working on task 3: Checkout: card payments (steps 1-3 done)"
say ""
say "${green}✓${off} 3-D Secure challenges open in place, no redirect"
run 'listo step check 3 4'
say "${green}✓${off} A declined card now says \"Your card was declined\", not card_declined"
run 'listo step check 3 5'
say ""
say "${yellow}?${off} Before the totals: should EU orders pay VAT on shipping too?"
run 'listo question add 3 "Charge VAT on shipping for EU orders?"'
pause 1.5
say "${bold}you${off} › yes, charge it"
run 'listo decision add 3 "Charge VAT on shipping for EU orders" --answers q1'
say "${green}✓${off} Orders are confirmed from the payment webhook"
run 'listo step check 3 6'
run 'listo task set-status 3 done'
say ""
say "${bold}agent${off} › task 3 done. Next up: task 6, guest checkout"
run 'listo tab set-current-task 6 --tab checkout'
run 'listo task set-status 6 doing'
pause 2
