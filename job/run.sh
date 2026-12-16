#!/usr/bin/env bash
# C1 on Linux: fmt, clippy (workspace and desktop), krnld's tests, the core's socket test, the desktop's tests.
set +e
. "$WB_HOME/lib/wb.sh"
wb_desktop_deps
sudo apt-get install -y -q libxdo-dev > /dev/null
mkdir -p hub/dist-desktop
cd krnl
step() { local name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; local code=$?; echo "$name: exit $code" | tee -a "$WB_OUT/summary.txt"; tail -n 40 "$WB_OUT/$name.log"; }
step fmt cargo fmt --check
step clippy-ws cargo clippy --workspace --exclude krnl-desktop --exclude krnl-sync --exclude krnl-identity --all-targets --locked -- -D warnings
step clippy-desktop cargo clippy -p krnl-desktop --all-targets --locked -- -D warnings
step krnld cargo test -p krnld --locked --no-fail-fast
step api-socket cargo test -p krnl-api --locked --lib the_cores_socket
step desktop cargo test -p krnl-desktop --locked --no-fail-fast
cat "$WB_OUT/summary.txt"
