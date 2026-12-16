#!/usr/bin/env bash
# The settings lane's screens: Welcome, every Settings tab, the homes menu and dialogs, Dev mode and Apps,
# local and hosted, at 1440 light and dark and at 390 light and dark.
set +e
. "$WB_HOME/lib/wb.sh"
wb_hub > "$WB_OUT/npm-ci.log" 2>&1 || { echo "npm ci failed"; exit 1; }
wb_browser > "$WB_OUT/browser.log" 2>&1
wb_core > "$WB_OUT/core.log" 2>&1 || { echo "core build failed"; tail -30 "$WB_OUT/core.log"; exit 1; }
wb_desktop_ui > "$WB_OUT/ui.log" 2>&1 || { echo "desktop ui build failed"; tail -30 "$WB_OUT/ui.log"; exit 1; }

COMMON=(
  /welcome
  'click:button:Import a workspace export' 'dialog:Import' press:Escape closed:
  '/w/{ws}/inbox'
  '/w/{ws}/settings'
  'click:button:Delete workspace' 'dialog:Delete' press:Escape closed:
  '/w/{ws}/settings/rules'
  '/w/{ws}/settings/agents'
  '/w/{ws}/settings/archive'
  '/w/{ws}/settings/export'
  '/w/{ws}/settings/nope'
  '/w/{ws}/p/{project}/devmode'
  'click:button:Add a site' 'dialog:Add a site' press:Escape closed:
  '/w/{ws}/p/{project}/apps'
  '/w/{ws}/p/{project}/settings/archive'
)
LOCAL=(
  '/w/{ws}/settings/sharing'
  '/w/{ws}/settings/connectors'
  '/w/{ws}/settings/members'
  '/w/{ws}/settings/codes'
  '/w/{ws}/inbox'
  'click:button:Home: This computer. Switch home'
  'click:menuitem:Manage homes' 'dialog:Homes' press:Escape closed:
)
HOSTED=(
  '/w/{ws}/settings/members'
  '/w/{ws}/settings/codes'
  '/w/{ws}/settings/connectors'
)
for mode in local hosted; do
  for v in 1440:900:light 1440:900:dark 390:844:light 390:844:dark; do
    IFS=: read -r w hgt theme <<<"$v"
    out="$WB_OUT/screens/$mode-$w-$theme"
    if [ "$mode" = local ]; then flag=--local; extra=("${LOCAL[@]}"); else flag=; extra=("${HOSTED[@]}"); fi
    wb_screens $flag --width "$w" --height "$hgt" --theme "$theme" --out "$out" "${COMMON[@]}" "${extra[@]}" > "$out.log" 2>&1
    echo "$mode-$w-$theme exit $?"
    grep -E "FAIL|fail|refused|boundary|native:" "$out.log" | head -12
  done
done
