#!/usr/bin/env bash
set +e
. "$WB_HOME/lib/wb.sh"
wb_verify_setup > "$WB_OUT/setup.log" 2>&1 || { echo setup failed; tail -50 "$WB_OUT/setup.log"; exit 1; }
export ATLAS_VERIFY_OUT="$WB_OUT/shots"
mkdir -p "$ATLAS_VERIFY_OUT"
node "$V" up > "$WB_OUT/up.log" 2>&1; echo "up=$?"
for flags in "" "--dark" "--phone" "--phone --dark"; do
  name="${flags//-/_}"; name="${name// /}"
  node "$V" run "$WB_HOME/job/tour.mjs" $flags > "$WB_OUT/tour${name}.log" 2>&1; echo "tour $flags=$?"
  node "$V" run "$WB_HOME/job/part2.mjs" $flags > "$WB_OUT/part2${name}.log" 2>&1; echo "part2 $flags=$?"
done
node "$V" down >/dev/null 2>&1
ls "$ATLAS_VERIFY_OUT" | wc -l
for f in "$ATLAS_VERIFY_OUT"/results-*.json; do echo "== $f"; node -e 'const r=require(process.argv[1]);for(const s of r.steps)console.log(s.name,s.ok,JSON.stringify(s.value??s.error).slice(0,1200))' "$f"; done
