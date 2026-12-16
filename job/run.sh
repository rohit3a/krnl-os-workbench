#!/usr/bin/env bash
set -uo pipefail
. "$WB_HOME/lib/wb.sh"
wb_core_deps
cd krnl
cargo fmt --check > "$WB_OUT/fmt.txt" 2>&1; echo "fmt exit: $?" | tee -a "$WB_OUT/verdict.txt"
cargo test --locked -p krnl-api --lib functions::history > "$WB_OUT/history-tests.txt" 2>&1; echo "history tests exit: $?" | tee -a "$WB_OUT/verdict.txt"
cargo clippy -p krnl-api --all-targets --locked -- -D warnings > "$WB_OUT/clippy.txt" 2>&1; echo "clippy exit: $?" | tee -a "$WB_OUT/verdict.txt"
node tools/redact-cases.mjs | cmp - crates/krnl-api/src/functions/history/redact_cases.json; echo "cases file matches its generator: $?" | tee -a "$WB_OUT/verdict.txt"
grep -h "test result\|FAILED\|panicked" "$WB_OUT/history-tests.txt" | head -20 > "$WB_OUT/summary.txt"
exit 0
