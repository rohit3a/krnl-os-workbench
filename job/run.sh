#!/usr/bin/env bash
. "$WB_HOME/lib/wb.sh"
set +e
wb_hub > "$WB_OUT/setup.log" 2>&1 || { tail -40 "$WB_OUT/setup.log"; exit 1; }
cd hub
npm run lint > "$WB_OUT/lint.log" 2>&1; echo "lint exit $?"
tail -3 "$WB_OUT/lint.log"
