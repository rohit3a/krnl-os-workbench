#!/usr/bin/env bash
# Does the system WKWebView (what Tauri uses on macOS) expose Web Locks to a page served from http://127.0.0.1:<port>,
# as the desktop app's own pages are?
set +e
sw_vers | tee "$WB_OUT/macos.txt"
mkdir -p /tmp/site && cat > /tmp/site/index.html <<'HTML'
<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(async () => {
  const out = { origin: location.origin, secure: window.isSecureContext, locks: typeof navigator.locks, ua: navigator.userAgent };
  try { if (navigator.locks) { await navigator.locks.request('probe', { ifAvailable: true }, (l) => { out.ifAvailable = !!l; }); out.query = !!(await navigator.locks.query()).held; } } catch (e) { out.error = String(e); }
  document.title = JSON.stringify(out);
})();
</script></body></html>
HTML
cd /tmp/site && { python3 -m http.server 8765 --bind 127.0.0.1 > /dev/null 2>&1 < /dev/null & SRV=$!; }; cd - > /dev/null; sleep 1
cat > /tmp/probe.swift <<'SW'
import AppKit
import WebKit
final class Watch: NSObject, WKNavigationDelegate {
  func webView(_ web: WKWebView, didFinish _: WKNavigation!) { poll(web, 0) }
  func poll(_ web: WKWebView, _ n: Int) {
    if let t = web.title, t.hasPrefix("{") { print(web.url!.absoluteString, t); exit(0) }
    if n > 100 { print("timeout"); exit(2) }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { self.poll(web, n + 1) }
  }
}
let app = NSApplication.shared
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 200, height: 200), configuration: WKWebViewConfiguration())
let watch = Watch()
web.navigationDelegate = watch
web.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
DispatchQueue.main.asyncAfter(deadline: .now() + 30) { print("timeout"); exit(2) }
app.run()
SW
swiftc -O /tmp/probe.swift -o /tmp/probe 2> "$WB_OUT/swiftc.err" || { cat "$WB_OUT/swiftc.err"; exit 1; }
for u in http://127.0.0.1:8765/ http://localhost:8765/; do /tmp/probe "$u"; done | tee "$WB_OUT/locks-mac.txt"
kill $SRV 2> /dev/null
exit 0
