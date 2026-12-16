#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_verify_setup > "$WB_OUT/setup.log" 2>&1 || { echo setup failed; tail -50 "$WB_OUT/setup.log"; exit 1; }
export ATLAS_VERIFY_OUT="$WB_OUT/evidence"
node "$V" up > "$WB_OUT/up.log" 2>&1 || { cat "$WB_OUT/up.log"; exit 1; }
fail=0
for flags in "" "--dark" "--phone" "--phone --dark"; do
  echo "== issues-look $flags"
  node "$V" run "$WB_HOME/job/issues-look.mjs" $flags; c=$?; echo "exit $c"; [ $c = 0 ] || fail=1
done
for flags in "" "--dark" "--phone"; do
  echo "== delete-callers $flags"
  node "$V" run "$WB_HOME/job/delete-callers.mjs" $flags; c=$?; echo "exit $c"; [ $c = 0 ] || fail=1
done
if [ "${WB_USE:-1}" = 1 ]; then
for flags in "" "--dark" "--phone"; do
  echo "== issues-use $flags"
  node "$V" run "$WB_HOME/job/issues-use.mjs" $flags; c=$?; echo "exit $c"; [ $c = 0 ] || fail=1
done
fi
node "$V" down
exit $fail
