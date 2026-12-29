"""Serve only the self-contained desktop page on a stable local origin."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
ADDRESS = ('127.0.0.1', 17683)
ORIGIN = 'http://%s:%s/' % ADDRESS

class Desktop(BaseHTTPRequestHandler):
    def respond(self, body=True):
        if self.headers.get('Host') != ORIGIN[7:-1] or self.path not in ('/', '/Ciye.html'):
            return self.send_error(404)
        page = ROOT / 'output/Ciye-offline.html'
        if not page.is_file():
            page = ROOT / 'Ciye.html'
        data = page.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        if body:
            self.wfile.write(data)

    def do_GET(self):
        self.respond()

    def do_HEAD(self):
        self.respond(False)

if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--no-browser', action='store_true')
    args = cli.parse_args()
    try:
        httpd = ThreadingHTTPServer(ADDRESS, Desktop)
    except OSError as exc:
        raise SystemExit('Could not start on ' + ORIGIN + ' - ' + str(exc))
    with httpd:
        print('Ciye 2.0   ' + ORIGIN + '   Press Ctrl+C to quit.', flush=True)
        if not args.no_browser:
            webbrowser.open(ORIGIN)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
