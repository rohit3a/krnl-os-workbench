#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1 || { echo npm ci failed; tail -30 "$WB_OUT/npm-ci.log"; exit 1; }
cd hub
npx vitest run --project=app tests/doc-new-page.test.ts tests/doc-hit-preview.test.ts tests/doc-markdown-export.test.ts tests/doc-markdown-attack.test.ts tests/doc-knowledge-menus.test.ts tests/doc-file-panel.test.ts tests/doc-table-cue.test.ts tests/doc-export-images.test.ts tests/doc-file-panel-keyboard.test.ts tests/open-file.test.ts tests/doc-page-links.test.ts tests/knowledge-ui-import.test.ts tests/doc-issue-keys.test.ts tests/doc-file-paste.test.ts src/appPages/__tests__/embed.test.tsx tests/devmode-handoff.test.ts tests/lint-rules.test.ts tests/css-type-scale.test.ts tests/build-inputs.test.ts > "$WB_OUT/tests.log" 2>&1; echo "tests=$?"
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint=$?"
npm run build > "$WB_OUT/build.log" 2>&1; echo "build=$?"
grep -E "✓|×|FAIL|Test Files|Tests " "$WB_OUT/tests.log" | grep -v "^ *✓" | head -80; grep -B2 -A40 "FAIL|AssertionError" "$WB_OUT/tests.log" | head -300
grep -E "error|✖" "$WB_OUT/lint.log" | head -40
tail -15 "$WB_OUT/build.log"
