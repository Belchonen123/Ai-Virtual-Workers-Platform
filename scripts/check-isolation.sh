#!/bin/bash
# Checks that accounts are isolated from each other and from the shared demo.
# Runs against the Convex deployment in .env.local using made-up identities.
#   bash scripts/check-isolation.sh
# It creates one small test worker in a throwaway private workspace each run.
set -u
ISS="${CLERK_JWT_ISSUER_DOMAIN:-https://example.clerk.accounts.dev}"
A="{\"subject\":\"user_isolation_a\",\"issuer\":\"$ISS\"}"
B="{\"subject\":\"user_isolation_b\",\"issuer\":\"$ISS\"}"
fail=0
count() { python -c "import sys,json;r=sys.stdin.read();i=r.find('[');print(len(json.loads(r[i:])) if i>=0 else -1)"; }
# The CLI prints nothing (or "null") when a query returns null.
isnull() { out=$(tr -d '
 '); if [ -z "$out" ] || [ "$out" = "null" ]; then echo hidden; else echo visible; fi; }
expect() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1 (got $2, want $3)"; fail=1; fi; }

npx convex run --identity "$A" workspaces:ensureMine '{}' >/dev/null
demo_before=$(npx convex run workers:list '{}' | count)
a_before=$(npx convex run --identity "$A" workers:list '{}' | count)
WID=$(npx convex run --identity "$A" workers:create '{"name":"Isolation check","type":"browser","status":"active","description":"Created by scripts/check-isolation.sh","configuration":{}}' | tr -d '"\r\n ')

expect "owner sees the new worker" "$(npx convex run --identity "$A" workers:list '{}' | count)" "$((a_before + 1))"
expect "demo worker count is unchanged" "$(npx convex run workers:list '{}' | count)" "$demo_before"
expect "another account sees none of it" "$(npx convex run --identity "$B" workers:list '{}' | count)" "0"
expect "demo cannot read it by id" "$(npx convex run workers:get "{\"id\":\"$WID\"}" | tr -d '\r\n ')" "null"
expect "another account cannot read it by id" "$(npx convex run --identity "$B" workers:get "{\"id\":\"$WID\"}" | tr -d '\r\n ')" "null"
npx convex run --identity "$B" workers:update "{\"id\":\"$WID\",\"name\":\"changed\"}" >/dev/null 2>&1 && r=changed || r=refused
expect "another account cannot rename it" "$r" "refused"
npx convex run workerKnowledge:saveNotes "{\"workerId\":\"$WID\",\"notes\":\"x\"}" >/dev/null 2>&1 && r=changed || r=refused
expect "demo cannot write notes to it" "$r" "refused"
expect "owner sees no demo customers" "$(npx convex run --identity "$A" customers:listForTable '{"includeDemo":true}' | count)" "0"

[ $fail -eq 0 ] && echo "All isolation checks passed." || { echo "Isolation checks FAILED."; exit 1; }
