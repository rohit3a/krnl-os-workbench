#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_core_deps > /dev/null 2>&1
cd krnl
cargo fmt --check > "$WB_OUT/fmt.log" 2>&1; echo "fmt: $?"
cargo fmt; git diff > "$WB_OUT/fmt.patch"
cargo clippy --workspace --exclude krnl-desktop --all-targets --locked -- -D warnings > "$WB_OUT/clippy.log" 2>&1; echo "clippy: $?"
grep -E "^(error|warning)" -A8 "$WB_OUT/clippy.log" | head -80
cargo test --workspace --exclude krnl-desktop --locked --no-fail-fast > "$WB_OUT/test.log" 2>&1; echo "test: $?"
grep -E "test result|FAILED|panicked|^failures" "$WB_OUT/test.log" | grep -v "ok. 0 passed" | head -60
