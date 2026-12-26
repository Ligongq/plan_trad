"""Preview the compiled React UI using the Python standard library, without an API."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import webbrowser

DIST = Path(__file__).resolve().parent / 'frontend' / 'dist'


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def send_head(self):
        path = urlsplit(self.path).path
        if path.startswith('/api/') or not (path.startswith(('/assets/', '/fonts/')) or
            path in ['/index.html', '/theme-boot.js', '/favicon.svg', '/logo.svg']):
            if 'text/html' not in self.headers.get('Accept','') or path.startswith('/api/'):
                self.send_error(404)
                return None
            self.path = '/index.html'
        return super().send_head()

    def list_directory(self, path):
        self.send_error(403)


if __name__ == '__main__':
    if not (DIST / 'index.html').is_file():
        raise SystemExit('Missing frontend/dist. Run the frontend build first.')
    with ThreadingHTTPServer(('127.0.0.1', 0), Preview) as server:
        url = f'http://127.0.0.1:{server.server_port}/web-trade'
        print('React UI preview only. API offline. Close this window to stop.', url, flush=True)
        webbrowser.open(url)
        server.serve_forever()
