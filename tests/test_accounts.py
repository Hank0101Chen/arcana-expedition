"""Exercise accounts through the real HTTP and SQLite boundaries."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import http.client
from http.cookies import SimpleCookie
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / 'server'))
from accounts import AccountError, Accounts
from server import Handler, ROOMS, ROOMS_LOCK


PASSPHRASE = 'a fixture phrase for this account'


class QuietHandler(Handler):
    def log_message(self, *_args):
        pass


class AccountTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.temp.name) / 'private' / 'accounts.sqlite3'
        cls.httpd = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
        cls.httpd.accounts = Accounts(cls.db_path)
        cls.httpd.public_origins = ('https://game.example.com',)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()
        cls.temp.cleanup()

    def request(self, path, payload=None, cookie=None, token=None, extra=None):
        origin = f'http://127.0.0.1:{self.httpd.server_port}'
        headers = {'Content-Type': 'application/json', 'Origin': origin}
        if cookie:
            headers['Cookie'] = cookie
        if token:
            headers['Authorization'] = 'Bearer ' + token
        if extra:
            headers.update(extra)
        conn = http.client.HTTPConnection('127.0.0.1', self.httpd.server_port, timeout=8)
        try:
            conn.request('GET' if payload is None else 'POST', path,
                         None if payload is None else json.dumps(payload), headers)
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), json.loads(response.read())
        finally:
            conn.close()

    def register(self, username):
        code, headers, reply = self.request('/api/auth/register', {'username': username, 'password': PASSPHRASE})
        self.assertEqual(code, 201, reply)
        return headers['Set-Cookie'].split(';', 1)[0]

    def test_simple_signup(self):
        payload = {'username': ' 星 ', 'password': 'abcdefgh'}
        register = '/api/auth/register'
        for change in [{'username': '  '}, {'username': '星'*25}, {'username': '<>'},
                       {'password': 'abcdefg'}, {'password': 'x'*129}]:
            self.assertEqual(self.request(register, {**payload, **change})[0], 400)
        code, headers, reply = self.request(register, payload)
        self.assertEqual(code, 201)
        self.assertEqual(reply['user']['username'], '星')
        cookie = headers['Set-Cookie'].split(';', 1)[0]
        self.assertEqual(self.request('/api/auth/me', cookie=cookie)[2], reply)
        self.assertEqual(self.request('/api/auth/login', dict(payload, username='星'))[0], 200)
        self.assertEqual(self.request(register, dict(payload, username='星.A'))[0], 201)
        self.assertEqual(self.request(register, dict(payload, username='星.a'))[0], 409)

    def test_registration_and_login_survive_store_reopen_and_logout_revokes(self):
        identity = 'persist_tester'
        registered = self.register(identity.upper())
        self.assertEqual(self.request('/api/auth/me', cookie=registered)[2], {'user': {'username': identity}})
        self.assertEqual(self.request('/api/auth/register', {'username': identity, 'password': PASSPHRASE})[0], 409)
        with closing(sqlite3.connect(self.db_path)) as db:
            salt, digest, rounds = db.execute('SELECT salt,password_hash,rounds FROM users WHERE username=?', (identity,)).fetchone()
            self.assertEqual((len(salt), len(digest), rounds), (16, 32, 600_000))
        self.assertNotIn(PASSPHRASE.encode(), self.db_path.read_bytes())
        self.assertNotIn(registered.split('=', 1)[1].encode(), self.db_path.read_bytes())
        self.assertEqual(self.db_path.stat().st_mode & 0o777, 0o600)
        reopened = Accounts(self.db_path)
        self.assertEqual(reopened.username_for(registered.split('=', 1)[1]), identity)
        wrong = self.request('/api/auth/login', {'username': identity, 'password': 'incorrect'})
        unknown = self.request('/api/auth/login', {'username': 'unknown_tester', 'password': 'incorrect'})
        self.assertEqual((wrong[0], wrong[2]), (unknown[0], unknown[2]))
        self.assertEqual(wrong[0], 401)
        code, headers, _ = self.request('/api/auth/login', {'username': identity, 'password': PASSPHRASE}, cookie=registered)
        self.assertEqual(code, 200)
        new_cookie = headers['Set-Cookie'].split(';', 1)[0]
        self.assertNotEqual(new_cookie, registered)
        self.assertIsNone(self.request('/api/auth/me', cookie=registered)[2]['user'])
        code, headers, _ = self.request('/api/auth/logout', {}, cookie=new_cookie)
        self.assertEqual(code, 200)
        self.assertIn('Max-Age=0', headers['Set-Cookie'])
        self.assertIsNone(self.request('/api/auth/me', cookie=new_cookie)[2]['user'])

    def test_https_session_and_cross_origin_rejection(self):
        login = {'username': 'https_tester', 'password': PASSPHRASE}
        for origin in ('https://other.example', 'null'):
            code, headers, _ = self.request('/api/auth/register', login, extra={'Origin': origin})
            self.assertEqual(code, 403)
            self.assertNotIn('Set-Cookie', headers)
        code, headers, body = self.request('/api/auth/register', login,
            extra={'Host': 'game.example.com', 'Origin': 'https://game.example.com'})
        self.assertEqual(code, 201)
        cookie = SimpleCookie(headers['Set-Cookie'])['__Host-arcana-session']
        self.assertTrue(cookie['secure'] and cookie['httponly'])
        self.assertEqual(cookie['samesite'], 'Strict')
        self.assertEqual(cookie['path'], '/')
        self.assertEqual(cookie['domain'], '')
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertNotIn(cookie.value, json.dumps(body))

    def test_coop_seats_require_both_account_and_room_token(self):
        self.assertEqual(self.request('/api/rooms', {})[0], 401)
        first = self.register('party_tester_a')
        second = self.register('party_tester_b')
        code, _, room = self.request('/api/rooms', {}, cookie=first)
        self.assertEqual(code, 201)
        path = f'/api/rooms/{room["code"]}'
        try:
            self.assertEqual(self.request(path + '/join', {}, cookie=first)[0], 400)
            self.assertEqual(self.request(path + '/join', {})[0], 401)
            result = self.request(path + '/join', {'roleId': 'mage'}, cookie=second)
            self.assertEqual(result[0], 200)
            self.assertEqual(result[2]['state']['phase'], 'battle')
            self.assertEqual(self.request(path, token=room['token'])[0], 401)
            self.assertEqual(self.request(path, cookie=second, token=room['token'])[0], 403)
            ok = self.request(path, cookie=first, token=room['token'])
            self.assertEqual(ok[0], 200)
            self.assertNotIn('party_tester', json.dumps(ok[2]))
            self.assertEqual(self.request('/api/auth/logout', {}, cookie=first)[0], 200)
            self.assertEqual(self.request(path, cookie=first, token=room['token'])[0], 401)
        finally:
            with ROOMS_LOCK:
                ROOMS.pop(room['code'], None)

    def test_duplicate_registration_race_and_login_rate_limit(self):
        payload = {'username': 'race_tester', 'password': PASSPHRASE}
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(lambda _: self.request('/api/auth/register', payload)[0], range(2)))
        self.assertEqual(sorted(statuses), [201, 409])
        store = self.httpd.accounts
        for _ in range(8):
            store.limit_attempt('fixture', 'limited_tester', False)
        with self.assertRaises(AccountError) as caught:
            store.limit_attempt('fixture', 'limited_tester', False)
        self.assertEqual(caught.exception.status, 429)
