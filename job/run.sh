#!/usr/bin/env bash
# C1 on macOS: krnld's tests (the socket, pairing and runner ones among them) and the desktop's runner and socket tests.
set +e
. "$WB_HOME/lib/wb.sh"
mkdir -p hub/dist-desktop
cd krnl
step() { local name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; local code=$?; echo "$name: exit $code" | tee -a "$WB_OUT/summary.txt"; tail -n 40 "$WB_OUT/$name.log"; }
step krnld cargo test -p krnld --locked --no-fail-fast
step api-socket cargo test -p krnl-api --locked --lib the_cores_socket
step desktop cargo test -p krnl-desktop --locked --no-fail-fast -- local_runner core_socket
cat "$WB_OUT/summary.txt"
