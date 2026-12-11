#!/usr/bin/env bash
# Full verification: syntax + headless UI smoke + backend API test + screenshot.
set -e
cd "$(dirname "$0")"

for f in server.js lib/pdf-template.js public/app.js public/js/validator.js scripts/*.js; do
  node --check "$f"
done
echo "[1/4] syntax OK"

node scripts/ui_smoke.js > /tmp/ui_smoke.out 2>&1 || { tail -20 /tmp/ui_smoke.out; exit 1; }
grep -q "ALL SMOKE CHECKS PASSED" /tmp/ui_smoke.out && echo "[2/4] UI smoke OK"

TESTPORT=3399
if ss -ltn 2>/dev/null | grep -q ":$TESTPORT "; then TESTPORT=$(( (RANDOM % 20000) + 20000 )); fi
PORT=$TESTPORT node server.js > /tmp/vpn_srv.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 $SRV 2>/dev/null || break; sleep 0.3; done; kill -9 $SRV 2>/dev/null || true' EXIT
ready=0
for _ in $(seq 1 30); do
  curl -sf "http://127.0.0.1:$TESTPORT/api/health" > /dev/null && { ready=1; break; }
  kill -0 "$SRV" 2>/dev/null || break
  sleep 0.4
done
if [ "$ready" != 1 ]; then
  echo "test server failed to start on port $TESTPORT:"; cat /tmp/vpn_srv.log; exit 1
fi
PORT=$TESTPORT node scripts/test_post.js
echo "[3/4] backend PDF API OK"

node server.js --screenshot app/shots/verify.png > /dev/null && test -s app/shots/verify.png && echo "[4/4] screenshot OK"
echo "VERIFY OK"
