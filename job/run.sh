#!/usr/bin/env bash
# The second chat lane's browser journey at 1440 light, 1440 dark and 390.
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup
export ATLAS_VERIFY_OUT="$WB_OUT/evidence"; mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up: $?"
for m in "" --dark --phone; do
  node "$V" run "$WB_HOME/job/journeys/chat-2.mjs" $m > "$WB_OUT/chat-2$m.log" 2>&1; echo "chat-2 $m: $?"
done
node "$V" down > /dev/null 2>&1
for f in "$WB_OUT"/chat-2*.log; do echo "== $f"; tail -40 "$f"; done
