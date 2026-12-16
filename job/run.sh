#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup > "$WB_OUT/setup.log" 2>&1; echo "setup: $?"
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up: $?"
for flags in "" "--dark" "--phone" "--phone --dark"; do
  node "$V" run "$WB_HOME/job/db-design.mjs" $flags > "$WB_OUT/run-${flags// /}.log" 2>&1; echo "run [$flags]: $?"
  tail -5 "$WB_OUT/run-${flags// /}.log"
done
node "$V" down > /dev/null 2>&1
ls -R "$WB_OUT/shots" | head -80
