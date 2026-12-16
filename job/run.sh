#!/usr/bin/env bash
# The verify skill's real app on the legacy backend: the part 2 journey at 1440 light and dark, and 390.
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup > "$WB_OUT/setup.log" 2>&1; echo "setup: $?"
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up: $?"
for flags in "" "--dark" "--phone" "--phone --dark"; do
  node "$V" run "$WB_HOME/job/db2.mjs" $flags > "$WB_OUT/run-${flags// /}.log" 2>&1; echo "run [$flags]: $?"
  tail -4 "$WB_OUT/run-${flags// /}.log"
done
node "$V" down > /dev/null 2>&1
find "$WB_OUT/shots" -name '*.png' | sort | head -80
