#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1; echo "npm ci: $?"
cd hub
FILES="desktop/authkit.tsx server/handler-platform.test.ts server/handler.ts src/ConvexProviderWithAuthKit.tsx src/ErrorBoundary.tsx src/auth/index.tsx src/backend/client.ts src/backend/react.tsx src/devmode/ConnectDevmode.tsx src/devmode/DevmodePage.tsx src/devmode/embed/frame.ts src/devmode/handoffMode.ts src/export/importer.ts src/homes/HomesRoot.tsx src/main.tsx src/shell/HomeAway.tsx src/shell/NotAnsweringBar.tsx src/shell/notAnsweringText.ts tests/backend-answering.test.ts tests/backend-rate-limit.test.ts tests/devmode-handoff.test.ts tests/home-away.test.ts tests/workspace-import.test.ts verify/authkit.tsx"
npx prettier --check $FILES > "$WB_OUT/prettier.log" 2>&1; echo "prettier: $?"
npx prettier --write $FILES >/dev/null 2>&1; git diff > "$WB_OUT/prettier.patch"
npx vitest run --project=app tests/backend-rate-limit.test.ts tests/backend-answering.test.ts tests/chunk-reload.test.ts tests/home-away.test.ts tests/shell-feedback.test.ts tests/workspace-import.test.ts tests/devmode-handoff.test.ts tests/backend-transport.test.ts tests/shell-2a.test.ts tests/states.test.ts tests/port-moved.test.ts tests/devmode-bundle.test.ts > "$WB_OUT/vitest.log" 2>&1; echo "vitest: $?"
sed 's/\x1b\[[0-9;]*m//g' "$WB_OUT/vitest.log" | grep -E "FAIL|×|Tests |Test Files" | head -40
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint: $?"
grep -E "error" "$WB_OUT/lint.log" | head -30
npm run build > "$WB_OUT/build.log" 2>&1; echo "build: $?"
tail -30 "$WB_OUT/build.log"
