#!/usr/bin/env bash
# The new tests on the base, without the fixes: each should fail for the reason it names.
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub; wb_pg
cp "$WB_HOME/job/tests/"*.ts hub/tests/
cd hub
printf 'tests/chat-sent-row.test.ts\ntests/chat-channel-gone.test.ts\n' >> vitest.legacy-files.txt
for f in chat-feed chat-wide-blocks chat-drafts chat-sending attached-files; do
  npx vitest run --project=app tests/$f.test.ts > "$WB_OUT/app-$f.log" 2>&1; echo "app $f: $?"
done
for f in chat-sent-row chat-channel-gone; do
  npx vitest run --project=legacy tests/$f.test.ts > "$WB_OUT/legacy-$f.log" 2>&1; echo "legacy $f: $?"
done
grep -h -E '✓|×|FAIL|AssertionError|Error:' "$WB_OUT"/*.log | head -120
