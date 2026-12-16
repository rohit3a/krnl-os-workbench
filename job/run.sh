#!/usr/bin/env bash
# macOS: the quarantine mark and the first-save sweep, the rest of the desktop tests, and an experiment on
# whether LSFileQuarantineEnabled marks files a program writes with open(2), as std::fs does.
set +e
step() { local name=$1; shift; "$@" > "$WB_OUT/$name.log" 2>&1; local code=$?; echo "$name $code" | tee -a "$WB_OUT/codes"; }

# The experiment first: it needs no Rust, so it says something even if the build fails.
X=$(mktemp -d)
cat > "$X/writer.c" <<'C'
#include <fcntl.h>
#include <unistd.h>
/* Writes the file named by its argument with open(2), the call std::fs::File::create makes. */
int main(int argc, char **argv) {
  if (argc < 2) return 2;
  int fd = open(argv[1], O_CREAT | O_WRONLY | O_TRUNC | O_CLOEXEC, 0644);
  if (fd < 0) return 1;
  write(fd, "x", 1);
  close(fd);
  return 0;
}
C
clang -o "$X/writer" "$X/writer.c" > "$WB_OUT/experiment.log" 2>&1
bundle() { # name, quarantine key (true/false/none)
  local app="$X/$1.app"
  mkdir -p "$app/Contents/MacOS"
  cp "$X/writer" "$app/Contents/MacOS/writer"
  local key=""
  [ "$2" != none ] && key="<key>LSFileQuarantineEnabled</key><$2/>"
  cat > "$app/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>writer</string>
<key>CFBundleIdentifier</key><string>test.krnl.quarantine.$1</string>
<key>CFBundleName</key><string>$1</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSBackgroundOnly</key><true/>
$key
</dict></plist>
P
  codesign --force --sign - "$app" >> "$WB_OUT/experiment.log" 2>&1
}
bundle Keyed true
bundle Plain none
OUTD="$HOME/qx-out"; mkdir -p "$OUTD"; rm -f "$OUTD"/*
{
  echo "== launched through Launch Services (open -W)"
  open -W "$X/Keyed.app" --args "$OUTD/keyed-open.txt"; echo "keyed exit $?"
  open -W "$X/Plain.app" --args "$OUTD/plain-open.txt"; echo "plain exit $?"
  echo "== the same bundles' program run directly"
  "$X/Keyed.app/Contents/MacOS/writer" "$OUTD/keyed-direct.txt"; echo "keyed direct exit $?"
  for f in "$OUTD"/*; do echo "-- $(basename "$f")"; xattr -l "$f"; done
  echo "== a hard link of a marked file"
  ln "$OUTD/keyed-open.txt" "$OUTD/keyed-link.txt" 2>/dev/null && xattr -l "$OUTD/keyed-link.txt"
} >> "$WB_OUT/experiment.log" 2>&1
cat "$WB_OUT/experiment.log"

cd krnl
step test-marks cargo test -p krnl-desktop --locked -- --nocapture save_file:: page_file:: notice:: system_open::
step test-desktop cargo test -p krnl-desktop --locked --no-fail-fast
# Each test of the two this job is for, by name, so the log shows they ran.
grep -E "a_saved_file_carries_the_quarantine_mark|first_save|starting_reads_nothing|test result" "$WB_OUT"/test-*.log > "$WB_OUT/summary.txt"
cat "$WB_OUT/summary.txt"
cat "$WB_OUT/codes"
