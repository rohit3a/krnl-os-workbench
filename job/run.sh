#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1; echo "npm ci exit $?"
wb_pg > "$WB_OUT/pg.log" 2>&1; echo "pg exit $?"
(cd hub && npm run lint > "$WB_OUT/lint.log" 2>&1); echo "lint exit $?"
grep -E "error|✖" "$WB_OUT/lint.log" | tail -20
(cd hub && npm test > "$WB_OUT/test.log" 2>&1); echo "npm test exit $?"
grep -E "×|FAIL|Test Files|Tests " "$WB_OUT/test.log" | tail -60
(cd hub && npm run build > "$WB_OUT/build.log" 2>&1); echo "build exit $?"
tail -15 "$WB_OUT/build.log"
