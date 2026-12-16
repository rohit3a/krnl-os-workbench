#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1
cd hub
npx vitest run --project=app > "$WB_OUT/vitest.log" 2>&1; echo "vitest exit $?"
grep -E "FAIL|Test Files|Tests " "$WB_OUT/vitest.log" | head -60
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint exit $?"
grep -E "error|✖" "$WB_OUT/lint.log" | grep -v warning | head -30
npx vite build > "$WB_OUT/build.log" 2>&1; echo "build exit $?"
tail -5 "$WB_OUT/build.log"
