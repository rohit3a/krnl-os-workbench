#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
cd hub
fail=0
FILES="src/issues/NewIssue.tsx src/issues/newIssueDraft.ts src/issues/limits.ts src/issues/LabelsChip.tsx src/issues/IssueKey.tsx src/issues/keyColumn.ts src/issues/IssuesPage.tsx src/issues/IssueDetail.tsx src/issues/IssueFamily.tsx src/issues/MyIssues.tsx src/issues/pickers.tsx src/issues/rowMenu.ts src/lib/deleteForever.ts src/components/DeleteForeverDialog.tsx src/auth/index.tsx src/issues/phoneHeader.ts tests/issue-phone-header.test.ts tests/new-issue-draft.test.ts tests/new-issue-labels.test.ts tests/issue-list-phone.test.ts tests/delete-forever-dialog.test.ts tests/delete-forever-copy.test.ts tests/sign-out-issue-drafts.test.ts"
echo "== prettier"
npx prettier --write $FILES > "$WB_OUT/prettier.log" 2>&1
git diff > "$WB_OUT/prettier.patch"
echo "prettier changed $(git diff --stat | tail -1)"
echo "== tests"
npx vitest run --project=app tests/new-issue-draft.test.ts tests/new-issue-labels.test.ts tests/delete-forever-dialog.test.ts tests/delete-forever-copy.test.ts tests/issue-list-phone.test.ts tests/sign-out-issue-drafts.test.ts tests/issues-screens.test.ts tests/list-row.test.ts tests/lint-rules.test.ts tests/css-type-scale.test.ts tests/mobile-css-build.test.ts tests/title-focus-ring.test.ts tests/ui-contracts.test.ts tests/build-inputs.test.ts tests/keys.test.ts tests/issue-phone-header.test.ts tests/assign-agent-ready.test.ts tests/wave3-gate.test.ts > "$WB_OUT/tests.log" 2>&1; c=$?; echo "tests exit $c"; [ $c = 0 ] || fail=1
grep -E "✓|✗|×|FAIL|Test Files|Tests " "$WB_OUT/tests.log" | grep -v "✓" | tail -60
echo "== lint"
npm run lint > "$WB_OUT/lint.log" 2>&1; c=$?; echo "lint exit $c"; [ $c = 0 ] || { fail=1; grep -E "error|✖" "$WB_OUT/lint.log" | head -60; }
grep -E "src/issues|src/lib/deleteForever|DeleteForeverDialog|auth/index|tests/(new-issue|issue-list|delete-forever|sign-out)" -A0 "$WB_OUT/lint.log" | head -5
awk '/\/(NewIssue|newIssueDraft|LabelsChip|IssueKey|keyColumn|IssuesPage|IssueDetail|phoneHeader|context-menu|IssueFamily|MyIssues|pickers|rowMenu|DeleteForeverDialog|deleteForever|index)\.tsx?$/{f=1;print;next} /^\//{f=0} f' "$WB_OUT/lint.log" | grep -E "^/|warning|error" | head -40
exit $fail
