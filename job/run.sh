#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_core_deps > /dev/null 2>&1
cd krnl
cargo fmt --check > "$WB_OUT/fmt.log" 2>&1; echo "fmt: $?"; head -60 "$WB_OUT/fmt.log"
cargo test --locked -p krnl-api workspace_import > "$WB_OUT/test.log" 2>&1; echo "test: $?"
grep -E "^test |test result|panicked|error" "$WB_OUT/test.log" | tail -60
