#!/usr/bin/env bash
# Runs both database oracles twice and keeps what they wrote, with a probe of 10 ** k against the decimal 1ek.
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1; echo "npm ci: $?"
node --version | tee "$WB_OUT/node-version.txt"
uname -a | tee "$WB_OUT/uname.txt"
cd hub
for i in 1 2; do
  ./node_modules/.bin/tsx ../krnl/tools/database-oracle/cases.mts > "$WB_OUT/cases-$i.log" 2>&1; echo "cases.mts run $i: $?"
  cp ../krnl/crates/krnl-api/src/functions/database_cases.json "$WB_OUT/database_cases-$i.json"
  ./node_modules/.bin/tsx ../krnl/tools/database-oracle/csv.mts > "$WB_OUT/csv-$i.log" 2>&1; echo "csv.mts run $i: $?"
  cp ../krnl/crates/krnl-api/src/functions/database_csv/cases.json "$WB_OUT/csv_cases-$i.json"
done
cmp "$WB_OUT/database_cases-1.json" "$WB_OUT/database_cases-2.json" && echo "cases.mts: two runs the same"
git diff --stat -- ../krnl/crates/krnl-api/src/functions/database_cases.json
git diff -- ../krnl/crates/krnl-api/src/functions/database_cases.json > "$WB_OUT/database_cases.diff"
node -e '
const rows = [];
for (let k = -25; k <= 25; k++) { const a = 10 ** k; const b = Number(`1e${k}`); const c = Math.pow(10, k); if (a !== b || c !== b) rows.push({ k, pow: a, mathPow: c, decimal: b }); }
console.log(JSON.stringify(rows));
' | tee "$WB_OUT/pow-probe.json"
