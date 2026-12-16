#!/usr/bin/env bash
# The chat lane's browser journey at 1440 light, 1440 dark and 390, and the a11y journey with two code blocks.
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup
export ATLAS_VERIFY_OUT="$WB_OUT/evidence"; mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up: $?"
for m in "" --dark --phone; do
  node "$V" run "$WB_HOME/job/journeys/chat-lane.mjs" $m > "$WB_OUT/chat-lane$m.log" 2>&1; echo "chat-lane $m: $?"
done
for m in "" --phone; do
  node "$V" run "$WB_HOME/job/journeys/a11y-two-code-blocks.mjs" $m > "$WB_OUT/a11y$m.log" 2>&1; echo "a11y $m: $?"
done
node "$V" down > /dev/null 2>&1
cat "$ATLAS_VERIFY_OUT"/checks-*.json 2>/dev/null | head -200
for f in "$WB_OUT"/chat-lane*.log "$WB_OUT"/a11y*.log; do echo "== $f"; tail -30 "$f"; done
