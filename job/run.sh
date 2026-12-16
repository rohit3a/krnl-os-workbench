#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_verify_setup > "$WB_OUT/setup.log" 2>&1 || { echo setup failed; tail -50 "$WB_OUT/setup.log"; exit 1; }
export ATLAS_VERIFY_OUT="$WB_OUT/evidence"
node "$V" up > "$WB_OUT/up.log" 2>&1 || { cat "$WB_OUT/up.log"; exit 1; }
fail=0
for flags in "" "--dark" "--phone" "--phone --dark"; do
  echo "== issues2 $flags"
  node "$V" run "$WB_HOME/job/issues2.mjs" $flags > "$WB_OUT/issues2${flags// /}.log" 2>&1; c=$?; echo "exit $c"; [ $c = 0 ] || fail=1
  grep -E "^CHECK" "$WB_OUT/issues2${flags// /}.log"
  grep -iE "error|fail" "$WB_OUT/issues2${flags// /}.log" | grep -v "^CHECK" | head -8
done
if [ "${WB_DELETE:-1}" = 1 ]; then
for flags in "" "--phone"; do
  echo "== delete-forever $flags"
  node "$V" run .claude/skills/verify/journeys/delete-forever.mjs $flags > "$WB_OUT/delete-forever${flags// /}.log" 2>&1; c=$?; echo "exit $c"; [ $c = 0 ] || { fail=1; tail -15 "$WB_OUT/delete-forever${flags// /}.log"; }
done
fi
node "$V" down > /dev/null 2>&1
exit $fail
