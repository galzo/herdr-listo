#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): prints a short, made-up agent transcript in a demo tab, so the
# screenshots show an agent next to the board. `pane.sh checkout` or `pane.sh emails`.
dim=$'\e[2m' green=$'\e[32m' cyan=$'\e[36m' yellow=$'\e[33m' bold=$'\e[1m' off=$'\e[0m'
say() { printf '%s\n' "$*"; }
run() { printf '%s$ %s%s\n' "$dim" "$1" "$off"; printf '  %s%s%s\n' "$cyan" "$2" "$off"; }

clear
case "${1:-checkout}" in
  checkout)
    say "${bold}agent${off} › working on task 3: Checkout: card payments"
    say ""
    say "${green}✓${off} Read src/checkout/PaymentStep.tsx and api/payments.ts"
    say "${green}✓${off} Added the payment step after the address step"
    run 'listo step check 3 1' '✓ 3 · step 1 checked (1/6)'
    say "${green}✓${off} createPaymentIntent() on the server, amount from the cart total"
    run 'listo step check 3 2' '✓ 3 · step 2 checked (2/6)'
    say "${green}✓${off} Mounted Stripe's Payment Element with the shop's colours"
    run 'listo step check 3 3' '✓ 3 · step 3 checked (3/6)'
    say ""
    say "${yellow}?${off} Before the totals: should EU orders pay VAT on shipping too?"
    run 'listo question add 3 "Charge VAT on shipping for EU orders?"' '? 3 · q1 added'
    say ""
    say "${dim}Next: handle 3-D Secure challenges (step 4) while you decide.${off}"
    ;;
  emails)
    say "${bold}agent${off} › working on task 4: Order confirmation email"
    say ""
    say "${green}✓${off} Template with order lines, totals and the delivery address"
    run 'listo step check 4 1' '✓ 4 · step 1 checked (1/4)'
    say ""
    say "${yellow}?${off} Which address should these come from?"
    run 'listo question add 4 "Send from orders@ or hello@?"' '? 4 · q1 added'
    ;;
esac
printf '\n'
