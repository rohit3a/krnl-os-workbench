#!/usr/bin/env bash
# Store readers before and after, both built here and run on this one machine, in turns.
set +e
. "$WB_HOME/lib/wb.sh"
JOB=$(cd "$(dirname "$0")" && pwd)
wb_core_deps > /dev/null 2>&1
ROOT=$PWD
nproc > "$WB_OUT/machine.txt"; lscpu | head -20 >> "$WB_OUT/machine.txt"; free -m >> "$WB_OUT/machine.txt"
cd krnl
cargo build --release --locked -p krnl-api --bin krnl-serve > "$WB_OUT/build-after.log" 2>&1; echo "build after: $?"
cp target/release/krnl-serve /tmp/serve-after
cp "$JOB/before/lib.rs" crates/krnl-store/src/lib.rs
cp "$JOB/before/rpc.rs" crates/krnl-api/src/rpc.rs
rm crates/krnl-store/src/readers.rs
cargo build --release --locked -p krnl-api --bin krnl-serve > "$WB_OUT/build-before.log" 2>&1; echo "build before: $?"
cp target/release/krnl-serve /tmp/serve-before
git checkout -- . ; git status --short | head
cd "$ROOT"
for round in 1 2; do
  for which in before after; do
    node "$JOB"/bench.mjs /tmp/serve-$which $which "$WB_OUT/$which-$round.json" > "$WB_OUT/$which-$round.log" 2>&1; echo "$which $round: $?"
    tail -c 1500 "$WB_OUT/$which-$round.log"; echo
  done
done
KRNL_STORE_READERS=8 node "$JOB"/bench.mjs /tmp/serve-after after-8 "$WB_OUT/after-8.json" > "$WB_OUT/after-8.log" 2>&1; echo "after-8: $?"
KRNL_STORE_READERS=2 node "$JOB"/bench.mjs /tmp/serve-after after-2 "$WB_OUT/after-2.json" > "$WB_OUT/after-2.log" 2>&1; echo "after-2: $?"
tail -c 1500 "$WB_OUT/after-8.log"; echo; tail -c 1500 "$WB_OUT/after-2.log"
