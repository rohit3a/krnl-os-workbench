#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub; wb_pg
cd hub
T="tests/chat-sending.test.ts tests/chat-drafts.test.ts tests/chat-feed.test.ts tests/chat-wide-blocks.test.ts tests/attached-files.test.ts tests/composer-mention-a11y.test.ts tests/chat-mentions.test.ts"
L="tests/chat-sent-row.test.ts tests/chat-channel-gone.test.ts tests/chat-page.test.ts tests/chat-edited-marker.test.ts"
npx vitest run --project=app $T > "$WB_OUT/app-tests.log" 2>&1; echo "app tests: $?"
npx vitest run --project=legacy $L > "$WB_OUT/legacy-tests.log" 2>&1; echo "legacy tests: $?"
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint: $?"
npm run build > "$WB_OUT/build.log" 2>&1; echo "build: $?"
tail -40 "$WB_OUT/app-tests.log"; tail -60 "$WB_OUT/legacy-tests.log"; tail -40 "$WB_OUT/lint.log"
