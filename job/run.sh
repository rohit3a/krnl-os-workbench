#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_core_deps > /dev/null 2>&1
cd krnl
cargo fmt > /dev/null 2>&1; git diff > "$WB_OUT/fmt.diff"; echo "fmt diff lines: $(wc -l < "$WB_OUT/fmt.diff")"
cargo test -p krnl-api --locked --lib -- burn_tracker templates_are_listed archive:: nope ui_template > "$WB_OUT/test.log" 2>&1; echo "test exit $?"
grep -E "^test |test result|panicked|error\[|error:" "$WB_OUT/test.log" | grep -v " ok$" | tail -80
cargo clippy -p krnl-api --all-targets --locked -- -D warnings > "$WB_OUT/clippy.log" 2>&1; echo "clippy exit $?"
grep -E "^(error|warning)" -A12 "$WB_OUT/clippy.log" | head -120
