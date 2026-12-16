#!/usr/bin/env bash
# Each Rust test this lane changed, under the bad condition that breaks the version on main:
#   BAD_CLOCK=1  now_ms() starts 1 ms before a minute and runs 100,000 times fast
#   SLOW_PASS=1  each dev mode frame pass takes 100 ms
#   a fixed delay shortened below the time the work takes (runner, launch, sockets, native sign-in)
# The same script runs on main (expected to fail) and on the branch (expected to pass).
set +e
. "$WB_HOME/lib/wb.sh"
wb_core_deps
git rev-parse HEAD > "$WB_OUT/commit.txt"
cd krnl
python3 - <<'PY'
import re
def sub(p, old, new):
    s = open(p).read()
    n = s.count(old)
    print(f"{p}: {n} x {old[:50]!r}")
    open(p, 'w').write(s.replace(old, new))
sub('crates/krnl-api/src/functions/mod.rs', """pub fn now_ms() -> f64 {
""", """pub fn now_ms() -> f64 {
    if std::env::var_os("BAD_CLOCK").is_some() {
        static START: std::sync::OnceLock<(std::time::Instant, f64)> = std::sync::OnceLock::new();
        let (at, base) = *START.get_or_init(|| {
            let real = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as f64;
            (std::time::Instant::now(), (real / 60_000.0).ceil() * 60_000.0 - 1.0)
        });
        return (base + at.elapsed().as_secs_f64() * 1000.0 * 100_000.0).floor();
    }
""")
sub('crates/krnl-api/src/functions/devmode.rs', """pub(crate) fn frame_pass(ctx: &Ctx, w: &Write, hash: &str, origin: &str) -> AppResult<Value> {
""", """pub(crate) fn frame_pass(ctx: &Ctx, w: &Write, hash: &str, origin: &str) -> AppResult<Value> {
    if std::env::var_os("SLOW_PASS").is_some() {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
""")
sub('crates/krnld/tests/runner.rs', "tokio::time::sleep(Duration::from_millis(100)).await;", "tokio::time::sleep(Duration::from_millis(1)).await;")
sub('crates/krnld/tests/launch.rs', "printf received; sleep 0.4", "printf received; sleep 0")
sub('crates/krnl-api/src/remote_auth/tests.rs', "auth_deadline_ms.store(300, Relaxed)", "auth_deadline_ms.store(1, Relaxed)")
sub('crates/krnl-api/src/native_auth/tests.rs', "app.native_auth.limit = Duration::from_millis(200);", "app.native_auth.limit = Duration::from_millis(1);")
PY
git diff --stat > "$WB_OUT/patches.txt"; git diff >> "$WB_OUT/patches.txt"
cargo test -p krnl-api --lib --locked --no-run > "$WB_OUT/build-api.log" 2>&1; echo "build krnl-api $?" | tee -a "$WB_OUT/summary.tsv"
cargo test -p krnld --locked --test runner --test launch --no-run > "$WB_OUT/build-krnld.log" 2>&1; echo "build krnld $?" | tee -a "$WB_OUT/summary.tsv"
t() { name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; printf '%s\t%s\n' "$name" "$?" | tee -a "$WB_OUT/summary.tsv"; }
t rpc-limit-bad env BAD_CLOCK=1 cargo test -p krnl-api --lib --locked rpc_limits_each_caller_before_running_anything
t rpc-limit-real cargo test -p krnl-api --lib --locked rpc_limits_each_caller_before_running_anything
t frame-pass-slow env SLOW_PASS=1 cargo test -p krnl-api --lib --locked frame_pass_refusals_and_budgets
t frame-pass-real cargo test -p krnl-api --lib --locked frame_pass_refusals_and_budgets
t sockets-short cargo test -p krnl-api --lib --locked hosted_sockets_are_limited_must_sign_in_soon
t native-short cargo test -p krnl-api --lib --locked timed_out_or_stale_callback_cannot_publish
t runner-short cargo test -p krnld --locked --test runner once_waits_for_a_run_it_is_still_starting
t launch-short cargo test -p krnld --locked --test launch a_long_stdin_prompt_arrives_whole
