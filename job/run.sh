#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/setup.log" 2>&1; echo "setup $?"
cd hub
npx vitest run --project=app tests/shell-2a.test.ts tests/boards-phone.test.ts tests/boards-per-project.test.ts tests/agents-model.test.ts tests/agents-phone.test.ts tests/agents-page.test.ts tests/client-recipe.test.ts tests/client-recipe-phone.test.ts tests/settings-screens.test.ts tests/mobile-layers.test.ts tests/css-type-scale.test.ts tests/lint-rules.test.ts tests/new-project-prefetch.test.ts tests/prefetch.test.ts ${EXTRA_TESTS} > "$WB_OUT/vitest.log" 2>&1; echo "vitest $?"
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint $?"
