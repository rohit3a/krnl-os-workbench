#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup > "$WB_OUT/setup.log" 2>&1 || { echo setup failed; tail -50 "$WB_OUT/setup.log"; exit 1; }
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up=$?"
for flags in "" "--dark" "--phone"; do
  node "$V" run "$WB_HOME/job/tour.mjs" $flags > "$WB_OUT/tour${flags//-/_}.log" 2>&1; echo "run $flags=$?"
done
node "$V" down >/dev/null 2>&1
ls "$ATLAS_VERIFY_OUT" | head -100
