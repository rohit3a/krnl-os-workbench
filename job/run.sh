#!/usr/bin/env bash
# Does the webview the desktop app uses on Linux (WebKitGTK 4.1, as Tauri links it) expose Web Locks to a page served
# from http://127.0.0.1:<port>, as the app's own pages are? And from http://localhost?
set +e
export DEBIAN_FRONTEND=noninteractive
timeout 300 sudo -E apt-get update -q > /dev/null && timeout 600 sudo -E apt-get install -y -q python3-gi gir1.2-webkit2-4.1 gir1.2-gtk-3.0 xvfb > "$WB_OUT/apt.log" 2>&1
dpkg -l | grep -E "libwebkit2gtk-4.1-0 " | tee "$WB_OUT/webkit-version.txt"
mkdir -p /tmp/site && cat > /tmp/site/index.html <<'HTML'
<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(async () => {
  const out = { origin: location.origin, secure: window.isSecureContext, locks: typeof navigator.locks };
  try { if (navigator.locks) { await navigator.locks.request('probe', { ifAvailable: true }, (l) => { out.ifAvailable = !!l; }); out.query = !!(await navigator.locks.query()).held; } } catch (e) { out.error = String(e); }
  document.title = JSON.stringify(out);
})();
</script></body></html>
HTML
(cd /tmp/site && timeout 300 python3 -m http.server 8765 --bind 127.0.0.1 > /dev/null 2>&1 < /dev/null &) ; sleep 1
cat > /tmp/probe.py <<'PY'
import sys, gi
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2, GLib
url = sys.argv[1]
w = Gtk.Window(); v = WebKit2.WebView(); w.add(v); w.show_all()
def title(view, _):
    t = view.get_title()
    if t and t.startswith('{'):
        print(url, t, flush=True); Gtk.main_quit()
v.connect('notify::title', title)
GLib.timeout_add_seconds(20, lambda: (print(url, 'timeout', flush=True), Gtk.main_quit()))
v.load_uri(url); Gtk.main()
PY
for u in http://127.0.0.1:8765/ http://localhost:8765/; do timeout 60 xvfb-run -a python3 /tmp/probe.py "$u" < /dev/null 2>>"$WB_OUT/probe.err"; done | tee "$WB_OUT/locks-linux.txt"
tail -5 "$WB_OUT/probe.err"
