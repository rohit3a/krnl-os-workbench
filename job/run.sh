#!/usr/bin/env bash
# The second chat lane's tests on a commit without its fixes: each new test should fail at an assertion, not at an
# import or a missing function. Where a module or function the tests import is missing there, a stub stands in for it.
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub
cp "$WB_HOME/job/tests/"*.ts hub/tests/
cd hub
git log --oneline -1
if [ ! -f src/chat/drafts.ts ]; then
  echo "stub: src/chat/drafts.ts"
  cat > src/chat/drafts.ts <<'TS'
// A stand-in with nothing kept, so the tests reach their assertions on a commit that keeps no drafts.
export const chatDraftKey = (..._: unknown[]) => '';
export const readChatDraft = (..._: unknown[]) => null;
export const writeChatDraft = (..._: unknown[]) => {};
export const clearChatDraft = (..._: unknown[]) => {};
export const channelDrafts = (..._: unknown[]) => [];
export const forgetChatDrafts = (..._: unknown[]) => {};
TS
elif ! grep -q forgetChatDrafts src/chat/drafts.ts; then
  echo "stub: forgetChatDrafts"
  printf '\n// A stand-in: this commit forgets nothing on sign-out.\nexport function forgetChatDrafts() {}\n' >> src/chat/drafts.ts
fi
npx vitest run --project=app $(cd "$WB_HOME/job/tests" && ls *.test.ts | sed "s,^,tests/,") --reporter=verbose > "$WB_OUT/tests.log" 2>&1; echo "tests: $?"
sed 's/\x1b\[[0-9;]*m//g' "$WB_OUT/tests.log" > "$WB_OUT/tests.clean.log"
grep -E "^ +(✓|×|↓) " "$WB_OUT/tests.clean.log"
echo "== why each failed (first line of each failure)"
awk '/^ FAIL /{name=$0; getline; getline; print name; print "   " $0}' "$WB_OUT/tests.clean.log" | head -200
