#!/usr/bin/env bash
# w4/loading in a real browser: the hosted app (verify skill) and the Rust core with the desktop UI.
set +e
. "$WB_HOME/lib/wb.sh"
JOB=$(cd "$(dirname "$0")" && pwd)
wb_verify_setup > "$WB_OUT/setup.log" 2>&1; echo "verify setup: $?"
# Does a dropped Realtime socket reach a channel as CHANNEL_ERROR? (realtime-js's phoenix adapter)
R=hub/node_modules/@supabase/realtime-js
{ ls $R/dist/main/phoenix; grep -rn "triggerChanError\|onConnClose\|onError(\|CHANNEL_EVENTS.error" $R/dist/main/phoenix hub/node_modules/phoenix/priv/static/phoenix.cjs.js 2>/dev/null | head -40;
  grep -n "triggerChanError()" -A12 hub/node_modules/phoenix/priv/static/phoenix.cjs.js 2>/dev/null | head -30; ls hub/node_modules | grep -i phoenix; } > "$WB_OUT/realtime-phoenix.txt" 2>&1
export ATLAS_VERIFY_OUT="$WB_OUT/hosted"; mkdir -p "$ATLAS_VERIFY_OUT"
node $V up > "$WB_OUT/up.log" 2>&1; echo "up: $?"; tail -5 "$WB_OUT/up.log"
for flag in "" --dark --phone; do
  node $V run "$JOB"/hosted.mjs $flag > "$WB_OUT/hosted$flag.log" 2>&1; echo "hosted $flag: $?"
  tail -c 2500 "$WB_OUT/hosted$flag.log"; echo
done
node $V down > /dev/null 2>&1
wb_core > "$WB_OUT/core-build.log" 2>&1; echo "core build: $?"
wb_desktop_ui > "$WB_OUT/desktop-ui.log" 2>&1; echo "desktop ui: $?"
node "$JOB"/core.mjs "$KRNL_SERVE" hub/dist-desktop "$WB_OUT/core" > "$WB_OUT/core.log" 2>&1; echo "core: $?"
tail -c 4000 "$WB_OUT/core.log"
