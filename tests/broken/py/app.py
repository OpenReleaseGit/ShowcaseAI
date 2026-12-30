import os
from http.server import BaseHTTPRequestHandler, HTTPServer
import humanize
from slugify import slugify  # nobody listed this one


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        body = f"<title>Sizes</title><h1>Sizes</h1><p>{humanize.naturalsize(5_000_000)} and {slugify('Hello There')}</p><button>Again</button>".encode()
        self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers(); self.wfile.write(body)


HTTPServer(("127.0.0.1", int(os.environ["PORT"])), Page).serve_forever()
