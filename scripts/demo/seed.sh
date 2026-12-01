#!/usr/bin/env bash
# DEMO ONLY (not part of Listo): fills the made-up board `demo-api` ("Orders API: auth &
# reliability") for the README's screenshots and GIF. Creates it, or empties it and fills it again,
# using only `listo` commands. Touches no other board. If the demo tabs ("api", "db", "tests") are
# bound to it, sets their current tasks. DEMO_PLAY=1 leaves out what play.sh adds live (task 3's
# open question and PR link).
set -euo pipefail
export LISTO_BOARD=demo-api
q() { listo "$@" >/dev/null; }

if listo board list | grep -q '^demo-api '; then
  for id in 1 2 3 3a 4 5 6 7 8; do listo task remove "$id" >/dev/null 2>&1 || true; done
  while listo board remove-link 1 >/dev/null 2>&1; do :; done
else
  q board create demo-api "Orders API: auth & reliability"
fi

# The board's own top: what it's for, the epic, and the plan behind "full ▾".
q board set-summary "Auth and reliability work before the mobile app launch on Jan 15."
q board set-description "## Goal
Ship the mobile app on Jan 15 with token auth and no checkout outages.

## Plan
1. JWT auth (3, 3a), then retire /v1/sessions (6).
2. Rate limits per API key (4) once platform has Redis.
3. Load test checkout at 500 rps (7) before the freeze on Jan 8."
q board add-link epic --key ENG-400 --url https://linear.app/example/project/ENG-400
q board add-link doc --key "RFC: token auth" --url https://docs.example.com/rfc-token-auth

q task add 1 "Add OpenTelemetry tracing to HTTP + DB"
q task add 2 "Upgrade runtime to Node 22"
q task add 3 "Move auth from sessions to JWT"
q task add 3a "Migration: refresh_tokens table" --after 3
q task add 4 "Rate limiting per API key"
q task add 5 "Fix flaky e2e: orders › cancels expired carts"
q task add 6 "Remove legacy /v1/sessions endpoints"
q task add 7 "Load test checkout at 500 rps (k6)"
q task add 8 "GraphQL gateway"

# Done.
for s in "Auto-instrument express and pg" "Trace id in every log line" "Export to the OTLP collector"; do q step add 1 "$s"; done
for n in 1 2 3; do q step check 1 "$n"; done
q task set-status 1 done
for s in "Bump engines and the Docker base image" "Replace node-fetch with global fetch"; do q step add 2 "$s"; done
for n in 1 2; do q step check 2 "$n"; done
q task set-status 2 done

# 3: the full task.
q task set-summary 3 "Stateless auth: short-lived access tokens, rotating refresh tokens, sessions table retired."
q task set-description 3 "## Why
Every request does a sessions lookup in Postgres (p95 +9 ms), and the mobile app needs tokens.

## Approach
- Access token: JWT, RS256, signing keys in KMS, verified in \`requireAuth\`.
- Refresh token: opaque, one-time use, stored hashed in \`refresh_tokens\` (task 3a).
- Behind the \`AUTH_JWT\` flag; sessions keep working until task 6.

## Out of scope
SSO and API keys (task 4 owns keys)."
q task set-goal 3 "All /v2 routes accept only JWTs, e2e green, AUTH_JWT on in staging."
for s in "Add jose; load signing keys from KMS at boot" "requireAuth middleware: verify the access token, set req.user" \
  "Issue access + refresh tokens on POST /v2/login" "Rotate refresh tokens; reuse revokes all" \
  "Revoke on logout and on password change" "Update the e2e auth suite; ship behind AUTH_JWT"; do
  q step add 3 "$s"
done
for n in 1 2 3; do q step check 3 "$n"; done
q decision add 3 "RS256 with keys in KMS, not HS256 (no shared secret in every service)"
q decision add 3 "Refresh tokens are opaque, not JWTs, so they can be revoked"
[ "${DEMO_PLAY:-}" = 1 ] || q question add 3 "Access token TTL: 15 min or 1 h?"
q task add-link 3 ticket --key ENG-412 --url https://linear.app/example/issue/ENG-412
q task add-link 3 branch --key feat/jwt-auth
[ "${DEMO_PLAY:-}" = 1 ] || q task add-link 3 pr --key "#318" --url https://github.com/example/orders-api/pull/318
q note add 3 "Keep accepting the old session cookie for 7 days after deploy, so nobody is logged out mid-checkout."
q task set-status 3 doing

# 3a: a sub-task, on its own tab.
q task set-summary 3a "New table for refresh tokens: hashed, grouped by family, revocable."
for s in "Write migrations/0042_refresh_tokens.sql" "Index on (user_id, revoked_at)" "Run on staging; check EXPLAIN on the lookup"; do
  q step add 3a "$s"
done
for n in 1 2; do q step check 3a "$n"; done
q decision add 3a "Store sha256(token), never the raw token"
q task add-link 3a branch --key feat/jwt-auth
q task set-status 3a doing

# 4: blocked.
for s in "Token bucket in Redis (Lua script)" "429 with Retry-After"; do q step add 4 "$s"; done
q task set-status 4 blocked --reason "waiting on the Redis cluster from platform (INFRA-77)"

# 5: a flaky test, with its own next action.
q task set-summary 5 "Fails about 1 run in 30, only in CI."
q task add-link 5 ticket --key ENG-431
q note add 5 "Suspect: the expiry cron and the test read the clock separately."
q task set-next 5 "reproduce with vitest --repeat 50"
q task set-status 5 doing

# Up next and dropped.
q step add 6 "Access logs: zero /v1/sessions calls for 7 days"
q step add 7 "k6 script for login → cart → checkout"
q task set-status 8 dropped --reason "REST is enough for v1"

# The demo tabs' current tasks, when stage.sh bound them.
for pair in api:3 db:3a tests:5; do
  tab=${pair%%:*} task=${pair#*:}
  if listo tab list | grep -q "^$tab *→ demo-api"; then q tab set-current-task "$task" --tab "$tab"; fi
done
echo "demo-api seeded"
