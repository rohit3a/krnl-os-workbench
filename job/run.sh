#!/usr/bin/env bash
# Each fix taken out on its own: its test must then fail. The tree is put back after each.
set +e
. "$WB_HOME/lib/wb.sh"
wb_desktop_deps
sudo apt-get install -y -q libxdo-dev > /dev/null
mkdir -p hub/dist-desktop
HERE="$(cd "$(dirname "$0")" && pwd)"
cd krnl
S="$WB_OUT/summary.txt"
# without NAME FILE OLD NEW -- cargo test args...
without() {
  local name=$1 file=$2 old=$3 new=$4; shift 5
  if ! python3 "$HERE/undo.py" "$file" "$old" "$new" > "$WB_OUT/$name.undo" 2>&1; then
    echo "$name: UNDO FAILED $(cat "$WB_OUT/$name.undo")" | tee -a "$S"; git checkout -- "$file"; return
  fi
  cargo test --locked "$@" > "$WB_OUT/$name.log" 2>&1
  local code=$?
  if [ $code -ne 0 ] && grep -q "test result: FAILED\|panicked" "$WB_OUT/$name.log"; then
    echo "$name: fails without the fix (good)" | tee -a "$S"
  else
    echo "$name: exit $code, did NOT fail as a test (bad)" | tee -a "$S"
  fi
  git checkout -- "$file"
}
without c5-path crates/krnld/src/runner/plan.rs "&& (agent.contains(['/', '\\\\']) || agent.starts_with(['-', '.']))" "&& false" -- -p krnld --lib runner::plan::tests::an_agent_name_never_chooses_the_program
without c5-option crates/krnld/src/runner/plan.rs "if a.starts_with(\"{agent}\") && escaped.starts_with('-') {" "if false {" -- -p krnld --lib runner::plan::tests::an_agent_name_that_looks_like_an_option_stays_the_name
without c5-begins crates/krnld/src/runner/plan.rs "program.trim_start().starts_with(\"{agent}\")" "false" -- -p krnld --lib runner::plan::tests::an_agent_name_never_chooses_the_program
without c2-krnld crates/krnld/src/main.rs "if code == \"-\" { code_from_stdin().await? } else { code.clone() }" "code.clone()" -- -p krnld --test pair a_code_given_as_a_dash_is_read_from_stdin
without c2-desktop crates/krnl-desktop/src/local_runner.rs "self.krnld_fed(&[\"pair\", self.origin(), \"-\", \"--core-socket\", &socket], Some(code.trim()))?;" "self.krnld(&[\"pair\", self.origin(), code.trim(), \"--core-socket\", &socket])?;" -- -p krnl-desktop local_runner::tests::the_pairing_code_goes_to_krnld_on_stdin
without c1-client-api crates/krnld/src/core_socket.rs "Some(path) => builder.unix_socket(path)," "Some(_) => builder," -- -p krnld --lib runner::api::tests::the_apps_core_is_reached_only
without c1-client-mcp crates/krnld/src/core_socket.rs "Some(path) => builder.unix_socket(path)," "Some(_) => builder," -- -p krnld --lib runner::mcp::tests::a_run_on_the_apps_core
without c1-client-pair crates/krnld/src/core_socket.rs "Some(path) => builder.unix_socket(path)," "Some(_) => builder," -- -p krnld --test pair a_home_paired_through_the_cores_socket
without c1-client-pin crates/krnld/src/core_socket.rs "Some(path) => builder.unix_socket(path)," "Some(_) => builder," -- -p krnld --test pair a_pairing_an_older_app_made_is_pinned
without c1-group-write crates/krnld/src/core_socket.rs "    no_one_else_writes(path).with_context(|| format!(\"the core's socket {} is not usable\", path.display()))?;" "" -- -p krnld --lib core_socket::tests
without c1-run-key crates/krnld/src/runner/launch.rs "        None if through_socket => (None, vec![\"ATLAS_KEY\".into()])," "" -- -p krnld --lib runner::launch::tests::a_run_on_the_apps_own_core
without c1-host crates/krnl-api/src/lib.rs "req.headers_mut().insert(header::HOST, host);" "let _ = host;" -- -p krnl-api --lib the_cores_socket
without c1-no-socket crates/krnl-desktop/src/local_runner.rs "let socket = self.core_socket.as_ref().ok_or(NO_SOCKET)?.to_string_lossy().into_owned();" "let socket = self.core_socket.as_ref().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();" -- -p krnl-desktop local_runner::tests::without_its_socket
without c1-pin crates/krnl-desktop/src/local_runner.rs "if home[\"coreSocket\"].as_str() == Some(socket.as_ref()) {" "if true || home[\"coreSocket\"].as_str() == Some(socket.as_ref()) {" -- -p krnl-desktop local_runner::tests::a_pairing_an_older_app_made
without c1-new-pair crates/krnl-desktop/src/local_runner.rs "self.krnld_fed(&[\"pair\", self.origin(), \"-\", \"--core-socket\", &socket], Some(code.trim()))?;" "self.krnld_fed(&[\"pair\", self.origin(), \"-\"], Some(code.trim()))?;" -- -p krnl-desktop local_runner::tests::a_new_pairing_reaches
cat "$S"
