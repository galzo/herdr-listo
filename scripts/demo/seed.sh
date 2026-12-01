#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): fills the made-up board `demo-shop` for the README's screenshots
# and GIF. Creates it, or empties it and fills it again, using only `listo` commands. Touches no
# other board. If the demo tabs ("checkout", "emails") are bound to it, sets their current tasks.
set -euo pipefail
export LISTO_BOARD=demo-shop
q() { listo "$@" >/dev/null; }

if listo boards | grep -q '^demo-shop '; then
  for id in 1 2 3 4 5 6 7 8 9; do listo task remove "$id" >/dev/null 2>&1 || true; done
else
  q create demo-shop "Bramble & Co. web shop"
fi

q task add 1 "Product pages with photos and stock levels"
q task add 2 "Cart that survives a page refresh"
q task add 3 "Checkout: card payments"
q task add 4 "Order confirmation email"
q task add 5 "Discount codes"
q task add 6 "Guest checkout (no account needed)"
q task add 7 "Shipping rates by country"
q task add 8 "Accessibility pass on checkout"
q task add 9 "Wishlist"

for s in "Gallery with zoom" "Stock badge (in stock / low / sold out)" "Structured data for search"; do q step add 1 "$s"; done
for n in 1 2 3; do q step check 1 "$n"; done
q task set-status 1 done
for s in "Save the cart in local storage" "Merge it with the server cart on login"; do q step add 2 "$s"; done
for n in 1 2; do q step check 2 "$n"; done
q task set-status 2 done

q task set-summary 3 "Take card payments at checkout with Stripe, including 3-D Secure and clear errors."
q task set-description 3 "## Scope
- Payment step after the address step, using Stripe's Payment Element.
- 3-D Secure challenges in place, no redirect.
- Errors in plain words (\"Your card was declined\"), never raw codes.

## Out of scope
Apple Pay and Google Pay come after launch.

## Risks
Webhook delivery is slow in test mode, so the order page polls for the payment status for up to 30 s."
q task set-goal 3 "A test card completes an order end to end, and a declined card shows a clear message."
for s in "Add the payment step to the checkout flow" "Create the PaymentIntent on the server" "Mount Stripe's Payment Element" \
  "Handle 3-D Secure challenges" "Show declined-card errors in plain words" "Confirm the order from the webhook"; do
  q step add 3 "$s"
done
for n in 1 2 3; do q step check 3 "$n"; done
q decision add 3 "Use Stripe's Payment Element, not a custom card form (less PCI scope)"
q question add 3 "Charge VAT on shipping for EU orders?"
q task add-link 3 ticket --key SHOP-118 --url https://tracker.example.com/SHOP-118
q task add-link 3 pr --key "#42" --url https://github.com/example/bramble-shop/pull/42
q task set-status 3 doing

q task set-summary 4 "Send a branded email with the order details the moment payment succeeds."
for s in "Email template (order lines, totals, address)" "Send it from the payment webhook" "Plain-text version" "Test in Gmail, Outlook and Apple Mail"; do
  q step add 4 "$s"
done
q step check 4 1
q question add 4 "Send from orders@ or hello@?"
q task set-status 4 doing

q step add 5 "Code rules: percent or fixed, expiry, one per order"
q task set-status 5 blocked --reason "waiting for the pricing rules from finance"
q step add 6 "Checkout without signing in, offer an account after"
q step add 7 "Rates table per country, free over 50 EUR"
q task set-status 9 dropped --reason "out of scope for launch"

# The demo tabs' current tasks, when stage.sh bound them.
if listo tab list | grep -q '^checkout *→ demo-shop'; then q tab set-current-task 3 --tab checkout; fi
if listo tab list | grep -q '^emails *→ demo-shop'; then q tab set-current-task 4 --tab emails; fi
echo "demo-shop seeded"
