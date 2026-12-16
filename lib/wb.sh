#!/usr/bin/env bash
# Helpers for workbench scripts. Source it: `. "$WB_HOME/lib/wb.sh"`. The working directory is the
# root of the KRNL OS checkout. Write anything to keep under "$WB_OUT"; it comes back as the run's
# artifact. Linux only unless a helper says otherwise.

# The hub's dependencies.
wb_hub() { (cd hub && npm ci --no-audit --no-fund); }

# A private PostgreSQL 17 on 127.0.0.1:54329, as the pull request checks use.
wb_pg() {
  bash .github/ci/postgres.sh start
  export ATLAS_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres
}

# Headless Chromium for Playwright.
wb_browser() { (cd hub && npx playwright install --with-deps --only-shell chromium); }

# Everything the verify skill needs, then `node $V <command>` drives it. Evidence goes to
# "$ATLAS_VERIFY_OUT", which is inside "$WB_OUT".
wb_verify_setup() {
  wb_hub && wb_pg && wb_browser
  if [ -f packages/devmode/package.json ]; then (cd packages/devmode && npm ci --omit=dev --no-audit --no-fund); fi
  export V=.claude/skills/verify/atlas-verify.mjs
}

# What the Rust core needs to build on Linux. Dispatch with rust=true for the toolchain and cache.
wb_core_deps() {
  pkg-config --exists dbus-1 || { sudo apt-get update -q && sudo apt-get install -y -q libdbus-1-dev pkg-config; }
}

# What the desktop shell needs to build on Linux, on top of wb_core_deps.
wb_desktop_deps() {
  sudo apt-get update -q
  sudo apt-get install -y -q libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev pkg-config
}
