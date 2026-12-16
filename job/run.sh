#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list /etc/apt/sources.list.d/microsoft-prod.sources
wb_verify_setup > "$WB_OUT/setup.log" 2>&1; echo "setup $?"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up $?"
J="$WB_HOME/job/walk.mjs"
TAG=probe-desktop node "$V" run "$J" > "$WB_OUT/run-desktop.log" 2>&1; echo "desktop $?"
TAG=probe-phone node "$V" run "$J" --phone > "$WB_OUT/run-phone.log" 2>&1; echo "phone $?"
node "$V" down > /dev/null 2>&1
for f in "$WB_OUT"/probe-*.json; do echo "== $f"; cat "$f"; done
