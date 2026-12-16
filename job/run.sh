#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
wb_browser >> "$WB_OUT/setup.log" 2>&1
cd hub
npx vite --config vite.preview.config.ts --port 3058 --strictPort > "$WB_OUT/preview.log" 2>&1 &
for i in $(seq 1 60); do curl -sf http://localhost:3058/ > /dev/null && break; sleep 2; done
echo "preview up after $i"
mkdir -p "$WB_OUT/cap"
ENGINE=chromium WIDTHS=1440 OUT="$WB_OUT/cap/1440" BASE_URL=http://localhost:3058 node e2e/capture.mjs after > "$WB_OUT/capture-1440.log" 2>&1; echo "capture 1440: $?"
node scripts/hue-budget.mjs --check "$WB_OUT/cap/1440" --waiting inbox > "$WB_OUT/hue-budget.txt" 2>&1; c=$?; echo "hue-budget exit $c"
grep -c "^ok" "$WB_OUT/hue-budget.txt"; grep -v "^ok" "$WB_OUT/hue-budget.txt" | head -30
ENGINE=chromium WIDTHS=390,1024 OUT="$WB_OUT/cap/other" BASE_URL=http://localhost:3058 node e2e/capture.mjs after > "$WB_OUT/capture-other.log" 2>&1; echo "capture 390,1024: $?"
grep -i "error" "$WB_OUT"/capture-*.log | head -20
exit $c
