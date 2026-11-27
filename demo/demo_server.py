#!/usr/bin/env python3
"""Flyvo demo server. Serves this site with a pretend Firebase so you can click through a customer visa application
and then see it in the admin. Nothing touches your real Firebase; everything lives in your browser and "Reset demo" clears it."""
import http.server, os, re, socketserver, sys, webbrowser
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.dirname(HERE); PORT = 8765
FAKE = open(os.path.join(HERE, 'fake-firebase.js'), 'rb').read()
SRC = re.compile(r'<script\b[^>]*\bsrc="https://www\.gstatic\.com/firebasejs/[^"]*"[^>]*>\s*</script>', re.I)
def swap(m):
    return '<script src="/__demo/fake-firebase.js"></script>' if 'app-compat' in m.group(0) else ''
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=SITE, **k)
    def log_message(s, *a): pass
    def end_headers(s): s.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(s):
        p = s.path.split('?')[0]
        if p == '/__demo/fake-firebase.js':
            s.send_response(200); s.send_header('Content-Type', 'text/javascript'); s.send_header('Content-Length', str(len(FAKE))); s.end_headers(); s.wfile.write(FAKE); return
        if p.endswith('.html') or p == '/':
            f = os.path.join(SITE, p.lstrip('/') or 'index.html')
            if os.path.isfile(f):
                t = SRC.sub(swap, open(f, encoding='utf-8', errors='replace').read()).encode()
                s.send_response(200); s.send_header('Content-Type', 'text/html; charset=utf-8'); s.send_header('Content-Length', str(len(t))); s.end_headers(); s.wfile.write(t); return
        super().do_GET()
socketserver.TCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(('127.0.0.1', PORT), H) as srv:
    print(f'Demo running at http://localhost:{PORT}  (press Ctrl+C to stop)')
    webbrowser.open(f'http://localhost:{PORT}/visa-detail.html?id=visa_ae_44')
    srv.serve_forever()
