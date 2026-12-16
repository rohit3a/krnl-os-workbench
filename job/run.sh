#!/usr/bin/env bash
# C5 and C2: krnld's plan tests, krnld's stdin pairing test, the desktop's local runner tests.
set +e
. "$WB_HOME/lib/wb.sh"
wb_desktop_deps
sudo apt-get install -y -q libxdo-dev > /dev/null
mkdir -p hub/dist-desktop
cd krnl
step() { local name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; local code=$?; echo "$name: exit $code"; tail -n 30 "$WB_OUT/$name.log"; }
step plan cargo test -p krnld --locked --lib runner::plan
step pair-stdin cargo test -p krnld --locked --test pair a_code_given_as_a_dash
step desktop-runner cargo test -p krnl-desktop --locked local_runner
