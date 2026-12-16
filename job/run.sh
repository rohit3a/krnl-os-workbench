#!/usr/bin/env bash
# The lane's new and changed tests on main's code: each item's test must fail here.
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
cd hub
for t in new-issue-draft new-issue-labels delete-forever-dialog delete-forever-copy issue-list-phone; do
  echo "== $t"
  npx vitest run --project=app "tests/$t.test.ts" > "$WB_OUT/$t.log" 2>&1; echo "exit $?"
  grep -E "✓|×|✗|FAIL|Tests " "$WB_OUT/$t.log" | head -40
done
exit 0
