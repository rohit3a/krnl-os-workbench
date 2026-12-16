#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
cd hub
fail=0
echo "== tests"
npx vitest run --project=app tests/new-issue-draft.test.ts tests/new-issue-labels.test.ts tests/delete-forever-dialog.test.ts tests/delete-forever-copy.test.ts tests/issue-list-phone.test.ts tests/folder-page-per-folder.test.ts tests/issue-times-tick.test.ts tests/title-focus-ring.test.ts tests/issues-screens.test.ts tests/list-row.test.ts tests/lint-rules.test.ts tests/css-type-scale.test.ts tests/mobile-css-build.test.ts > "$WB_OUT/tests.log" 2>&1; c=$?; echo "tests exit $c"; [ $c = 0 ] || fail=1
tail -80 "$WB_OUT/tests.log"
echo "== lint"
npm run lint > "$WB_OUT/lint.log" 2>&1; c=$?; echo "lint exit $c"; [ $c = 0 ] || { fail=1; tail -60 "$WB_OUT/lint.log"; }
exit $fail
