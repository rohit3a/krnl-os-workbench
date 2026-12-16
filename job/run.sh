#!/usr/bin/env bash
# One full workspace test run, as AGENTS.md gives it, with its summary and any failure kept.
set -u
. "$WB_HOME/lib/wb.sh"
wb_core_deps
cd krnl
git log --oneline -1 > "$WB_OUT/head.txt"
python3 ../.github/ci/test-with-temp.py cargo test --workspace --exclude krnl-desktop --locked > "$WB_OUT/test.log" 2>&1
code=$?
grep -E '^test result:' "$WB_OUT/test.log" | awk -v c=$code '{p+=$4; f+=$6} END {print "exit=" c " passed=" p " failed=" f}' > "$WB_OUT/summary.txt"
grep -A3 -E 'panicked at|^failures:' "$WB_OUT/test.log" | head -60 >> "$WB_OUT/summary.txt"
cat "$WB_OUT/summary.txt"
[ "$code" = 0 ] && gzip "$WB_OUT/test.log"
exit $code
