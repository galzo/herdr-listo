#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): prints a short, made-up agent session in a demo tab, so the
# screenshots show an agent next to the board. `pane.sh api`, `pane.sh db` or `pane.sh tests`.
dim=$'\e[2m' green=$'\e[32m' red=$'\e[31m' cyan=$'\e[36m' yellow=$'\e[33m' bold=$'\e[1m' off=$'\e[0m'
say() { printf '%s\n' "$*"; }
tool() { printf '%s●%s %s%s%s %s\n' "$green" "$off" "$bold" "$1" "$off" "$2"; }
out() { printf '  %s⎿%s  %s\n' "$dim" "$off" "$*"; }
run() { printf '%s$ %s%s\n' "$dim" "$1" "$off"; printf '  %s%s%s\n' "$cyan" "$2" "$off"; }

clear
case "${1:-api}" in
  api)
    say "${bold}agent${off} › task 3: Move auth from sessions to JWT"
    say ""
    tool Read "src/auth/session.ts, src/auth/middleware.ts, src/routes/login.ts"
    tool Edit "src/auth/keys.ts"
    out "${green}+ export const signingKey = await kms.getPublicKey(env.JWT_KEY_ID)${off}"
    run 'listo step check 3 1' '✓ 3 · step 1 checked (1/6)'
    tool Edit "src/auth/requireAuth.ts"
    out "${red}- const session = await db.sessions.find(req.cookies.sid)${off}"
    out "${green}+ const { payload } = await jwtVerify(token, signingKey)${off}"
    run 'listo step check 3 2' '✓ 3 · step 2 checked (2/6)'
    tool Bash "npm test -- auth"
    out "${green}✓${off} 42 passed ${dim}(1.8s)${off}"
    run 'listo step check 3 3' '✓ 3 · step 3 checked (3/6)'
    say ""
    say "${yellow}?${off} Access token TTL: 15 min (more refreshes) or 1 h (longer exposure if leaked)?"
    run 'listo question add 3 "Access token TTL: 15 min or 1 h?"' '? 3 · q1 added'
    say ""
    say "${dim}Next: refresh-token rotation (step 4) while you decide.${off}"
    ;;
  db)
    say "${bold}agent${off} › task 3a: Migration: refresh_tokens table"
    say ""
    tool Write "migrations/0042_refresh_tokens.sql"
    out "${green}+ CREATE TABLE refresh_tokens (id uuid PRIMARY KEY, user_id uuid NOT NULL,${off}"
    out "${green}+   family_id uuid NOT NULL, token_hash bytea NOT NULL, revoked_at timestamptz,${off}"
    out "${green}+   expires_at timestamptz NOT NULL);${off}"
    run 'listo step check 3a 1' '✓ 3a · step 1 checked (1/3)'
    tool Bash "psql \$DATABASE_URL -c '\\d refresh_tokens'"
    out "Indexes:"
    out "    \"refresh_tokens_pkey\" PRIMARY KEY, btree (id)"
    out "    \"refresh_tokens_user_live\" btree (user_id, revoked_at)"
    run 'listo step check 3a 2' '✓ 3a · step 2 checked (2/3)'
    say ""
    say "${dim}Next: run it on staging and check the EXPLAIN (step 3).${off}"
    ;;
  tests)
    say "${bold}agent${off} › task 5: Fix flaky e2e: orders › cancels expired carts"
    say ""
    tool Bash "npx vitest run test/e2e/orders.e2e.ts --repeat 50"
    out "${red}✗${off} orders › cancels expired carts ${dim}(2 of 50 runs)${off}"
    out "  expected status 'cancelled', received 'pending'"
    out "${green}✓${off} 48 passed, ${red}2 failed${off}"
    run 'listo note add 5 "Fails 2/50 locally too, not only CI"' '✎ 5 · note added'
    say ""
    say "${dim}Next: freeze the clock in the cron job and rerun.${off}"
    ;;
esac
printf '\n'
