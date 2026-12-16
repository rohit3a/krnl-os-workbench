#!/usr/bin/env bash
# C1 on Windows: everything still builds where the app runs no krnld.
set +e
. "$WB_HOME/lib/wb.sh"
mkdir -p hub/dist-desktop
cd krnl
step() { local name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; local code=$?; echo "$name: exit $code" | tee -a "$WB_OUT/summary.txt"; tail -n 60 "$WB_OUT/$name.log"; }
export OPENSSL_SRC_PERL="C:\\Strawberry\\perl\\bin\\perl.exe"
step check cargo check --workspace --all-targets --locked
cat "$WB_OUT/summary.txt"
