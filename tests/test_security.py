"""HTTP security boundaries, using fake secrets rather than personal files."""
import base64
import hashlib
import http.client
import json
from pathlib import Path
import re
import sys
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'server'))
import server
from accounts import Accounts


class QuietHandler(server.Handler):
    def log_message(self, *_args):
        pass


class SecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name) / 'public'
        cls.root.mkdir()
        (cls.root / 'index.html').write_text('<h1>Game</h1>')
        (cls.root / 'app.js').write_text('export const game = true;')
        (cls.root / '.env').write_text('PRIVATE_SENTINEL=never-serve-this')
        (cls.root / '.git').mkdir()
        (cls.root / '.git/config').write_text('PRIVATE_SENTINEL')
        (cls.root / 'secrets.json').write_text('{"PRIVATE_SENTINEL":true}')
        (cls.root / 'app.js.bak').write_text('PRIVATE_SENTINEL')
        (cls.root / 'vendor/three').mkdir(parents=True)
        (cls.root / 'vendor/three/three.module.js').write_text('export {};')
        cls.secret = Path(cls.temp.name) / 'private.txt'
        cls.secret.write_text('PRIVATE_SENTINEL')
        cls.root_patch = patch.object(server, 'ROOT', cls.root)
        cls.root_patch.start()
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
        cls.httpd.accounts = Accounts(Path(cls.temp.name) / 'accounts.sqlite3')
        cls.httpd.public_origins = ('https://game.example.com',)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()
        cls.root_patch.stop()
        cls.temp.cleanup()

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=4)
        try:
            conn.request(method, path, body=body, headers=headers or {})
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            conn.close()

    def test_only_reviewed_public_assets_are_served(self):
        for path in ['/', '/app.js?v=test', '/vendor/three/three.module.js']:
            with self.subTest(path=path):
                self.assertEqual(self.request('GET', path)[0], 200)
        for path in ['/.env', '/.git/config', '/secrets.json', '/app.js.bak',
                     '/server/server.py', '/package.json', '/assets/', '/vendor/three/']:
            for method in ['GET', 'HEAD']:
                with self.subTest(path=path, method=method):
                    status, _, body = self.request(method, path)
                    self.assertIn(status, (403, 404))
                    self.assertNotIn(b'PRIVATE_SENTINEL', body)
                    self.assertNotIn(b'Directory listing', body)

    def test_encoded_traversal_is_denied_for_get_and_head(self):
        for path in ['/../private.txt', '/%2e%2e/private.txt',
                     '/..%2fprivate.txt', '/%252e%252e/private.txt',
                     '/app.js/../app.js', '/%2eenv', '/app.js%00', '/..%5cprivate.txt']:
            for method in ['GET', 'HEAD']:
                with self.subTest(path=path, method=method):
                    status, _, body = self.request(method, path)
                    self.assertIn(status, (400, 403, 404))
                    self.assertNotIn(b'PRIVATE_SENTINEL', body)

    def test_get_and_head_cannot_follow_symlinks(self):
        app = self.root / 'app.js'
        original = app.read_bytes()
        app.unlink()
        app.symlink_to(self.secret)
        try:
            for method in ['GET', 'HEAD']:
                status, _, body = self.request(method, '/app.js')
                self.assertIn(status, (403, 404))
                self.assertNotIn(b'PRIVATE_SENTINEL', body)
        finally:
            app.unlink()
            app.write_bytes(original)

    def test_host_allowlist_blocks_dns_rebinding(self):
        for host in ['attacker.example', 'localhost.attacker.example',
                     'game.example.com.attacker.example',
                     'localhost:1', 'user@localhost', 'game.example.com:80']:
            with self.subTest(host=host):
                self.assertEqual(self.request('GET', '/api/health', headers={'Host': host})[0], 403)
        self.assertEqual(self.request('GET', '/api/health', headers={
            'Host': 'game.example.com'})[0], 200)

    def test_api_rejects_cross_origin_and_cross_site_requests(self):
        for headers in [{'Origin': 'https://attacker.example'}, {'Origin': 'null'},
                        {'Sec-Fetch-Site': 'cross-site'}, {'Sec-Fetch-Site': 'same-site'},
                        {'Origin': 'http://game.example.com',
                         'Host': 'game.example.com'}]:
            for method in ['GET', 'HEAD', 'POST']:
                with self.subTest(headers=headers, method=method):
                    status, response_headers, _ = self.request(
                        method, '/api/health', '{}' if method == 'POST' else None,
                        dict({'Content-Type': 'application/json'}, **headers))
                    self.assertEqual(status, 403)
                    self.assertNotIn('Access-Control-Allow-Origin', response_headers)
        status, _, _ = self.request('GET', '/api/health', headers={
            'Host': 'game.example.com',
            'Origin': 'https://game.example.com',
            'Sec-Fetch-Site': 'same-origin'})
        self.assertEqual(status, 200)

    def test_every_response_has_security_headers(self):
        for path in ['/', '/api/health', '/.env']:
            status, headers, _ = self.request('GET', path)
            with self.subTest(path=path, status=status):
                self.assertEqual(headers.get('X-Content-Type-Options'), 'nosniff')
                self.assertEqual(headers.get('X-Frame-Options'), 'DENY')
                self.assertEqual(headers.get('Referrer-Policy'), 'no-referrer')
                self.assertEqual(headers.get('Cross-Origin-Resource-Policy'), 'same-origin')
                self.assertIn("connect-src 'self' data: blob:", headers.get('Content-Security-Policy', ''))
                self.assertIn("frame-ancestors 'none'", headers.get('Content-Security-Policy', ''))
                self.assertNotIn('Python', headers.get('Server', ''))
                self.assertNotIn('Access-Control-Allow-Origin', headers)

    def test_json_only_post_and_bounded_request_framing(self):
        status, headers, _ = self.request('POST', '/api/rooms', '{}', {'Content-Type': 'text/plain'})
        self.assertEqual(status, 415)
        self.assertEqual(headers.get('Connection'), 'close')
        for header in [{'Content-Length': '9000'}, {'Content-Length': '-1'},
                       {'Transfer-Encoding': 'chunked'}]:
            status, headers, _ = self.request('POST', '/api/rooms', '{}',
                                             dict({'Content-Type': 'application/json'}, **header))
            self.assertIn(status, (400, 413))
            self.assertEqual(headers.get('Connection'), 'close')
        for method in ['OPTIONS', 'PUT', 'DELETE', 'TRACE']:
            self.assertIn(self.request(method, '/api/health')[0], (405, 501))

    def test_duplicate_host_and_content_length_are_rejected(self):
        for extra_header in [('Host', 'attacker.example'), ('Content-Length', '2')]:
            conn = http.client.HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=4)
            try:
                conn.putrequest('POST', '/api/rooms')
                conn.putheader('Content-Type', 'application/json')
                conn.putheader('Content-Length', '2')
                conn.putheader(*extra_header)
                conn.endheaders(b'{}')
                response = conn.getresponse()
                self.assertIn(response.status, (400, 403))
                response.read()
            finally:
                conn.close()

    def test_room_tokens_are_required_and_never_in_public_state(self):
        _, token = self.httpd.accounts.authenticate({'username':'security_tester','password':'fixture password for testing'},
            registering=True,address='test',previous_session='')
        cookie = {'Cookie': 'arcana-session=' + token}
        _, _, raw = self.request('POST', '/api/rooms', '{}', dict(cookie, **{'Content-Type': 'application/json'}))
        room = json.loads(raw)
        try:
            path = '/api/rooms/' + room['code']
            self.assertEqual(self.request('GET', path)[0], 401)
            self.assertEqual(self.request('GET', path, headers=dict(cookie, Authorization='Bearer wrong'))[0], 403)
            status, headers, raw = self.request('GET', path, headers=dict(cookie, Authorization='Bearer ' + room['token']))
            self.assertEqual(status, 200)
            self.assertEqual(headers.get('Cache-Control'), 'no-store')
            self.assertNotIn(room['token'].encode(), raw)
        finally:
            with server.ROOMS_LOCK:
                server.ROOMS.pop(room['code'], None)


class PolicyTests(unittest.TestCase):
    def test_public_manifest_and_importmap_csp_match_real_assets(self):
        from security import PUBLIC_FILES, CONTENT_SECURITY_POLICY
        root = Path(__file__).parents[1] / 'dist'
        actual = {p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}
        self.assertEqual(actual, set(PUBLIC_FILES), 'Review new public assets before adding them to the allowlist.')
        html = (root / 'index.html').read_text()
        scripts = re.findall(r'<script\s+[^>]*>(.*?)</script>', html, re.S)
        for source in filter(str.strip, scripts):
            digest = base64.b64encode(hashlib.sha256(source.encode()).digest()).decode()
            self.assertIn("'sha256-" + digest + "'", CONTENT_SECURITY_POLICY)
        self.assertNotIn("'unsafe-eval'", CONTENT_SECURITY_POLICY)
        self.assertNotIn("script-src 'self' 'unsafe-inline'", CONTENT_SECURITY_POLICY)
