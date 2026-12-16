#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
cd hub
fail=0
echo "== app tests"
npx vitest run --project=app > "$WB_OUT/tests.log" 2>&1; c=$?; echo "tests exit $c"; [ $c = 0 ] || fail=1
grep -E "FAIL|✗|×| Test Files | Tests " "$WB_OUT/tests.log" | head -60
echo "== lint"
npm run lint > "$WB_OUT/lint.log" 2>&1; c=$?; echo "lint exit $c"; [ $c = 0 ] || { fail=1; tail -60 "$WB_OUT/lint.log"; }
tail -3 "$WB_OUT/lint.log"
echo "== build"
npm run build > "$WB_OUT/build.log" 2>&1; c=$?; echo "build exit $c"; [ $c = 0 ] || { fail=1; tail -40 "$WB_OUT/build.log"; }
exit $fail
