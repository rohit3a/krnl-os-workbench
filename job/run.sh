#!/usr/bin/env bash
# Screens of the page's saves: the desktop page (krnl-serve's desktop bundle, with a stand-in for the app's save
# commands) and a browser, at 1440 light and dark and 390.
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1
wb_browser > "$WB_OUT/browser.log" 2>&1
wb_core > "$WB_OUT/core-build.log" 2>&1
wb_desktop_ui > "$WB_OUT/ui-build.log" 2>&1
node "$WB_HOME/job/journey.mjs" "$KRNL_SERVE" "$WB_OUT/shots" > "$WB_OUT/journey.log" 2>&1
echo "journey $?" | tee "$WB_OUT/codes"
tail -60 "$WB_OUT/journey.log"
