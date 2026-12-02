#!/usr/bin/env python3
"""Dev server: the app over HTTPS on the LAN, so a phone can install it.

Usage: ./serve.py HOST CERT_DIR
CERT_DIR holds cert.pem and key.pem, signed by a CA the phone trusts (mkcert's, for example)."""
import http.server, os, re, ssl, sys, urllib.parse

if len(sys.argv) != 3:
    sys.exit(__doc__)
HOST, PORT, CERT = sys.argv[1], 53317, os.path.abspath(os.path.expanduser(sys.argv[2]))
# Anyone on the Wi-Fi can reach this server, so it serves only the app's own files.
APP_FILE = re.compile(r"/((fonts|bars)/)?\w[\w-]*(\.[\w-]+)*\.(html|js|css|png|woff2|webmanifest)")

class H(http.server.SimpleHTTPRequestHandler):
    timeout = 15  # drops a client that goes silent; a slow trickle can still hold a thread
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".js": "text/javascript"}

    def send_head(self):
        path = urllib.parse.unquote(self.path.split("?", 1)[0].split("#", 1)[0])
        if path != "/" and not APP_FILE.fullmatch(path):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a): pass

os.chdir(os.path.dirname(os.path.abspath(__file__)))
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(f"{CERT}/cert.pem", f"{CERT}/key.pem")
http.server.ThreadingHTTPServer.daemon_threads = True
srv = http.server.ThreadingHTTPServer((HOST, PORT), H)
# Handshake lazily in the handler thread, so one stalled client can't block accept().
srv.socket = ctx.wrap_socket(srv.socket, server_side=True, do_handshake_on_connect=False)
print(f"https://{HOST}:{PORT}/", flush=True)
srv.serve_forever()
