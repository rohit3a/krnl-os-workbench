#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup > "$WB_OUT/setup.log" 2>&1; echo "setup: $?"
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up --built > "$WB_OUT/up.log" 2>&1; rc=$?; echo "up --built: $rc"
if [ $rc -ne 0 ]; then tail -20 "$WB_OUT/up.log"; node "$V" down > /dev/null 2>&1; node "$V" up > "$WB_OUT/up2.log" 2>&1; echo "up (dev): $?"; fi
for flags in "" "--dark" "--phone" "--phone --dark"; do
  node "$V" run "$WB_HOME/job/probe.mjs" $flags > "$WB_OUT/run-${flags// /}.log" 2>&1; echo "run [$flags]: $?"
  tail -3 "$WB_OUT/run-${flags// /}.log"
done
for flags in "" "--phone"; do
  node "$V" run "$PWD/.claude/skills/verify/journeys/toast-room.mjs" $flags > "$WB_OUT/toast-room-${flags// /}.log" 2>&1; echo "toast-room [$flags]: $?"
  tail -4 "$WB_OUT/toast-room-${flags// /}.log"
done
node "$V" down > /dev/null 2>&1
ls "$WB_OUT/shots" | wc -l
