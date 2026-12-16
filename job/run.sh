#!/usr/bin/env bash
# The chat lane's browser journey at 1440 light, 1440 dark and 390, and the a11y journey with two code blocks.
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup
export ATLAS_VERIFY_OUT="$WB_OUT/evidence"; mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up: $?"
for m in "" --dark --phone; do
  node "$V" run "$WB_HOME/job/journeys/chat-lane.mjs" $m > "$WB_OUT/chat-lane$m.log" 2>&1; echo "chat-lane $m: $?"
done
for m in "" --phone; do
  node "$V" run "$WB_HOME/job/journeys/a11y-two-code-blocks.mjs" $m > "$WB_OUT/a11y$m.log" 2>&1; echo "a11y $m: $?"
done
node "$V" down > /dev/null 2>&1
cat "$ATLAS_VERIFY_OUT"/checks-*.json 2>/dev/null | head -200
for f in "$WB_OUT"/chat-lane*.log "$WB_OUT"/a11y*.log; do echo "== $f"; tail -30 "$f"; done
# The new legacy tests on the base, with the harness fixed: each should fail at its own assertion.
cp "$WB_HOME/job/tests/"*.ts hub/tests/
cd hub
printf 'tests/chat-sent-row.test.ts\ntests/chat-channel-gone.test.ts\n' >> vitest.legacy-files.txt
for f in chat-sent-row chat-channel-gone; do
  npx vitest run --project=legacy tests/$f.test.ts > "$WB_OUT/legacy-$f.log" 2>&1; echo "legacy $f: $?"
done
for f in chat-drafts; do npx vitest run --project=app tests/$f.test.ts > "$WB_OUT/app-$f.log" 2>&1; echo "app $f: $?"; done
sed 's/\x1b\[[0-9;]*m//g' "$WB_OUT"/legacy-*.log "$WB_OUT"/app-*.log | grep -E '✓|×|AssertionError|Error:|❯ tests' | head -80
