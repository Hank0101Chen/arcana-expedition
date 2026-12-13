"""Local account storage and opaque sessions for the game server."""

from contextlib import closing
import hashlib
import hmac
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time


PASSWORD_ROUNDS = 600_000
SESSION_SECONDS = 7 * 24 * 60 * 60
USERNAME = re.compile(r'[\w.]{1,24}')
SESSION_TOKEN = re.compile(r'[A-Za-z0-9_-]{43}')


class AccountError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def credentials(payload, registering):
    username, password = payload.get('username'), payload.get('password')
    if isinstance(username, str):
        username = username.strip().casefold()
    if not isinstance(username, str) or not USERNAME.fullmatch(username):
        raise AccountError('帳號需為 1–24 字，可用中文、英文字母、數字、底線或句點')
    minimum = 8 if registering else 1
    if not isinstance(password, str) or not minimum <= len(password) <= 128:
        raise AccountError('密碼長度需為 8–128 個字元' if registering else '帳號或密碼不正確',
                           400 if registering else 401)
    try:
        return username, password.encode('utf-8')
    except UnicodeEncodeError:
        raise AccountError('密碼含有無效字元') from None


def password_hash(password, salt, rounds):
    return hashlib.pbkdf2_hmac('sha256', password, salt, rounds)


def session_hash(token):
    return hashlib.sha256(token.encode('ascii')).digest()


class Accounts:
    def __init__(self, filename):
        self.filename = Path(filename)
        self.filename.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        descriptor = os.open(self.filename, os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
        try:
            os.fchmod(descriptor, 0o600)
        finally:
            os.close(descriptor)
        self.hash_slots = threading.BoundedSemaphore(4)
        self.rate_lock = threading.Lock()
        self.attempts = {}
        self.next_cleanup = 0
        self.dummy_salt = secrets.token_bytes(16)
        with closing(self.connect()) as db, db:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS users (
                    username TEXT PRIMARY KEY,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    rounds INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash BLOB PRIMARY KEY,
                    username TEXT NOT NULL REFERENCES users(username),
                    expires INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
            ''')

    def connect(self):
        db = sqlite3.connect(self.filename, timeout=5)
        db.execute('PRAGMA foreign_keys = ON')
        return db

    def limit_attempt(self, address, username, registering):
        now = time.monotonic()
        operation = 'register' if registering else 'login'
        limits = [(('all',), 180), ((operation, address), 30)]
        if not registering:
            limits.append((('login-user', address, username), 8))
        with self.rate_lock:
            if now >= self.next_cleanup:
                self.attempts = {key: value for key, value in self.attempts.items() if value[0] > now}
                self.next_cleanup = now + 60
            updated = {}
            for key, limit in limits:
                expiry, count = self.attempts.get(key, (0, 0))
                if expiry <= now:
                    expiry, count = now + (60 if key[0] == 'all' else 300), 0
                if count >= limit:
                    raise AccountError('嘗試次數過多，請稍後再試', 429)
                updated[key] = (expiry, count + 1)
            self.attempts.update(updated)

    def authenticate(self, payload, *, registering, address, previous_session):
        username, password = credentials(payload, registering)
        self.limit_attempt(address, username, registering)
        if not self.hash_slots.acquire(blocking=False):
            raise AccountError('帳號服務忙碌，請稍後再試', 429)
        try:
            if registering:
                salt = secrets.token_bytes(16)
                digest = password_hash(password, salt, PASSWORD_ROUNDS)
                with closing(self.connect()) as db, db:
                    try:
                        db.execute('INSERT INTO users VALUES (?, ?, ?, ?)', (username, salt, digest, PASSWORD_ROUNDS))
                    except sqlite3.IntegrityError:
                        raise AccountError('這個帳號名稱已被使用', 409) from None
                    return username, self.issue_session(db, username, previous_session)
            with closing(self.connect()) as db, db:
                record = db.execute('SELECT salt, password_hash, rounds FROM users WHERE username = ?', (username,)).fetchone()
                salt, expected, rounds = record or (self.dummy_salt, bytes(32), PASSWORD_ROUNDS)
                verified = hmac.compare_digest(password_hash(password, salt, rounds), expected)
                if not verified or record is None:
                    raise AccountError('帳號或密碼不正確', 401)
                return username, self.issue_session(db, username, previous_session)
        finally:
            self.hash_slots.release()

    def issue_session(self, db, username, previous_session):
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute('DELETE FROM sessions WHERE expires <= ?', (now,))
        if SESSION_TOKEN.fullmatch(previous_session):
            db.execute('DELETE FROM sessions WHERE token_hash = ?', (session_hash(previous_session),))
        db.execute('INSERT INTO sessions VALUES (?, ?, ?)', (session_hash(token), username, now + SESSION_SECONDS))
        return token

    def username_for(self, token):
        if not SESSION_TOKEN.fullmatch(token):
            return None
        with closing(self.connect()) as db:
            result = db.execute('SELECT username FROM sessions WHERE token_hash = ? AND expires > ?',
                                (session_hash(token), int(time.time()))).fetchone()
        return result[0] if result else None

    def revoke(self, token):
        if SESSION_TOKEN.fullmatch(token):
            with closing(self.connect()) as db, db:
                db.execute('DELETE FROM sessions WHERE token_hash = ?', (session_hash(token),))
