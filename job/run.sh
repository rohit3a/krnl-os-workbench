#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub; wb_pg
cd hub
T="tests/chat-drafts.test.ts tests/chat-drafts-signout.test.ts tests/chat-sent-row.test.ts tests/chat-channel-gone.test.ts tests/chat-wide-blocks.test.ts tests/attached-files.test.ts tests/chat-sending.test.ts tests/chat-feed.test.ts tests/composer-mention-a11y.test.ts tests/chat-mentions.test.ts tests/confirm-dialog.test.ts"
T=$(for f in $T; do [ -f "$f" ] && echo "$f"; done)
npx vitest run --project=app $T > "$WB_OUT/app-tests.log" 2>&1; echo "app tests: $?"
npx vitest run --project=legacy tests/chat-sent-row-engine.test.ts tests/chat-page.test.ts tests/chat-edited-marker.test.ts > "$WB_OUT/legacy-tests.log" 2>&1; echo "legacy tests: $?"
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint: $?"
grep -E "✓|✗|×|FAIL|passed|failed" "$WB_OUT/app-tests.log" | tail -80
grep -B5 -A40 "FAIL" "$WB_OUT/app-tests.log" | head -300
tail -30 "$WB_OUT/legacy-tests.log"; grep -E "error|warning" "$WB_OUT/lint.log" | grep -v "^$" | head -60; tail -5 "$WB_OUT/lint.log"
