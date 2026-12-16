#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list /etc/apt/sources.list.d/microsoft-prod.sources
wb_verify_setup > "$WB_OUT/setup.log" 2>&1
echo "setup $?"
PHASE=${PHASE:-$(cat "$WB_HOME/job/phase" 2>/dev/null || echo after)}
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up $?"
J="$WB_HOME/job/walk.mjs"
TAG=$PHASE-desktop-light node "$V" run "$J" > "$WB_OUT/run-desktop-light.log" 2>&1; echo "desktop-light $?"
TAG=$PHASE-desktop-dark node "$V" run "$J" --dark > "$WB_OUT/run-desktop-dark.log" 2>&1; echo "desktop-dark $?"
TAG=$PHASE-phone-light node "$V" run "$J" --phone > "$WB_OUT/run-phone-light.log" 2>&1; echo "phone-light $?"
TAG=$PHASE-phone-dark node "$V" run "$J" --phone --dark > "$WB_OUT/run-phone-dark.log" 2>&1; echo "phone-dark $?"
for f in "$WB_OUT"/walk-*.json; do echo "== $f"; grep -B1 -A2 '"ok": false' "$f" | head -30; grep '"note"' "$f" | head -5; done
node "$V" down > /dev/null 2>&1
