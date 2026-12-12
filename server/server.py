#!/usr/bin/env python3
"""Dependency-free Python HTTP server with token-based two-player rooms."""
import argparse
import json
from http.cookies import CookieError, SimpleCookie
from ipaddress import ip_address
import os
import re
import secrets
import shutil
import sqlite3
import string
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from accounts import AccountError, Accounts, SESSION_SECONDS
from engine import DATA, Game, RuleError
import content
from security import CONTENT_TYPES, SECURITY_HEADERS, canonical_origin, request_origin, static_file

ROOT = Path(__file__).parents[1] / 'dist'
ROOMS = {}
ROOMS_LOCK = threading.RLock()
ROOM_TTL = 24 * 60 * 60

class Room:
    def __init__(self, name, role_id, username):
        self.game = Game(mode="coop", roles=[role_id,"mage"])
        self.game.state['phase'] = 'lobby'
        self.tokens = {secrets.token_urlsafe(32): 0}
        self.members = [username, None]
        self.seen = [time.time(), 0]
        self.joined = False
        self.lock = threading.RLock()
        self.requests = [{}, {}]
        self.hand_open = [False, False]
        self.hand_context = [None, None]
        self.hand_sequence = [0, 0]
        self.hand_seen = [0, 0]
        if name:
            self.game.state['players'][0]['name'] = name

    def player(self, token, username):
        seat = self.tokens.get(token)
        if seat is None or self.members[seat] != username:
            raise PermissionError('這個帳號沒有此房間的操作權限')
        return seat

    def presence(self):
        state = self.game.state
        online = [time.time() - seen < 10 for seen in self.seen]
        context = (state['stage'], state['round'])
        views = [bool(state['phase'] == 'battle' and online[i]
            and not state['ready'][i] and state['players'][i]['hp'] > 0
            and self.hand_context[i] == context and self.hand_open[i]
            and time.time() - self.hand_seen[i] < 8) for i in range(2)]
        return dict(online=online, handViews=views, revision=state['revision'])

    def public(self, after=0):
        state = self.game.public(after)
        state.update(self.presence())
        state['handViewSequences'] = self.hand_sequence.copy()
        state['features'] = 8
        return state

    def set_hand_view(self, actor, payload):
        if type(payload.get('handOpen')) is not bool or any(type(payload.get(k)) is not int for k in ['stage', 'round', 'sequence']):
            raise RuleError('握牌狀態格式錯誤')
        sequence = payload['sequence']
        if not 0 < sequence < 2**53:
            raise RuleError('握牌狀態序號錯誤')
        if sequence <= self.hand_sequence[actor]:
            return
        self.hand_sequence[actor] = sequence
        state = self.game.state
        context = (state['stage'], state['round'])
        # An old round's delayed message cannot reopen or close a newer hand.
        if (payload['stage'], payload['round']) != context:
            return
        opened = bool(payload['handOpen'] and state['phase'] == 'battle' and not state['ready'][actor])
        changed = self.hand_open[actor] != opened or self.hand_context[actor] != context or (opened and time.time() - self.hand_seen[actor] >= 8)
        self.hand_open[actor] = opened
        self.hand_context[actor] = context
        self.hand_seen[actor] = time.time()
        if changed:
            state['revision'] += 1

def nickname(value):
    if value is None:
        return ''
    if not isinstance(value, str):
        raise RuleError('暱稱格式錯誤')
    return ''.join(c for c in value.strip() if c.isprintable())[:16]

class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version = 'Arcana'
    sys_version = ''
    timeout = 15

    def version_string(self):
        return self.server_version

    def parse_request(self):
        if not super().parse_request():
            return False
        # Invalid framing is closed, so unread bytes cannot become another request.
        if len(self.headers.get_all('Host', [])) != 1:
            return self.reject('Host 格式錯誤', 400)
        self.expected_origin = request_origin(self.server, self.headers['Host'])
        if self.expected_origin is None:
            return self.reject('不允許的網站位址', 403)
        if not self.path.startswith('/') or self.headers.get('Transfer-Encoding') is not None:
            return self.reject('請求格式錯誤', 400)
        lengths = self.headers.get_all('Content-Length', [])
        if len(lengths) > 1 or len(self.headers.get_all('Origin', [])) > 1:
            return self.reject('請求格式錯誤', 400)
        self.body_length = 0
        if lengths:
            if not re.fullmatch(r'[0-9]{1,5}', lengths[0]):
                return self.reject('請求大小不正確', 400)
            self.body_length = int(lengths[0])
            if self.body_length > 8192:
                return self.reject('請求內容過大', 413)
            if self.command != 'POST' and self.body_length:
                return self.reject('此請求不接受內容', 400)
        return True

    def reject(self, message, status):
        self.close_connection = True
        self.send_json({'error': message}, status)
        return False

    def browser_context_allowed(self):
        origin = self.headers.get('Origin')
        if ((origin is not None and canonical_origin(origin) != self.expected_origin)
                or self.headers.get('Sec-Fetch-Site') in ('cross-site', 'same-site')):
            self.reject('僅允許同來源操作', 403)
            return False
        return True

    def end_headers(self):
        for name, value in SECURITY_HEADERS.items():
            self.send_header(name, value)
        if self.close_connection:
            self.send_header('Connection', 'close')
        super().end_headers()

    def send_error(self, code, message=None, explain=None):
        # Do not echo request targets, local paths, or Python exception details.
        self.close_connection = True
        self.send_json({'error': '找不到此資源' if code == 404 else '請求無法處理'}, code)

    def log_message(self, fmt, *args):
        if '/api/rooms/' not in getattr(self, 'path', ''):
            # No query strings, credentials, or terminal control characters in logs.
            path = getattr(self, 'path', '').split('?', 1)[0]
            safe = ''.join(c if c.isprintable() else '?' for c in path)
            super().log_message('%s %s', getattr(self, 'command', ''), safe[:256])

    def send_json(self, value, status=200, *, cookie=None):
        body = json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        if cookie is not None:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def token(self):
        return self.headers.get('Authorization', '').removeprefix('Bearer ')

    @property
    def cookie_name(self):
        return '__Host-arcana-session' if self.expected_origin[0] == 'https' else 'arcana-session'

    def session_token(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
        except CookieError:
            return ''
        return cookie[self.cookie_name].value if self.cookie_name in cookie else ''

    def session_cookie(self, token):
        max_age = SESSION_SECONDS if token else 0
        secure = '; Secure' if self.expected_origin[0] == 'https' else ''
        return f'{self.cookie_name}={token}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Strict{secure}'

    def current_username(self):
        return self.server.accounts.username_for(self.session_token())

    def require_account(self):
        username = self.current_username()
        if username is None:
            raise AccountError('請先登入帳號', 401)
        return username

    def throttle_address(self):
        peer = ip_address(self.client_address[0])
        if peer.is_loopback and self.expected_origin[0] == 'https' and getattr(self.server, 'cloudflare_proxy', False):
            try:
                return str(ip_address(self.headers.get('CF-Connecting-IP', '')))
            except ValueError:
                pass
        return str(peer)

    def account_operation(self, path, payload):
        if path not in ('/api/auth/register', '/api/auth/login', '/api/auth/logout'):
            raise KeyError('找不到此 API')
        if self.headers.get('Origin') is None:
            raise AccountError('僅允許同來源操作', 403)
        scheme, hostname, _ = self.expected_origin
        if scheme != 'https' and hostname not in ('localhost', '127.0.0.1', '::1'):
            raise AccountError('帳號功能需透過 HTTPS 使用', 403)
        previous_session = self.session_token()
        if path == '/api/auth/logout':
            self.server.accounts.revoke(previous_session)
            return self.send_json({'user': None}, cookie=self.session_cookie(''))
        registering = path == '/api/auth/register'
        username, token = self.server.accounts.authenticate(payload, registering=registering,
                                                             address=self.throttle_address(),
                                                             previous_session=previous_session)
        return self.send_json({'user': {'username': username}}, 201 if registering else 200,
                              cookie=self.session_cookie(token))

    def get_room(self, code):
        with ROOMS_LOCK:
            room = ROOMS.get(code)
        if not room:
            raise KeyError('房間不存在或已過期')
        return room

    def error_response(self, exc):
        if isinstance(exc, sqlite3.Error):
            return self.send_json({'error': '帳號服務暫時無法使用，請稍後再試'}, 503)
        if isinstance(exc, AccountError):
            status = exc.status
        elif isinstance(exc, PermissionError):
            status = 403
        elif isinstance(exc, KeyError):
            status = 404
        else:
            status = 400
        self.send_json({'error': str(exc).strip("'")}, status)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith('/api/') and not self.browser_context_allowed():
            return
        if path == '/data.json':
            return self.send_json(DATA)
        if path == '/api/health':
            return self.send_json({'service': 'arcana', 'version': 2, 'features': 8})
        if path.startswith('/api/'):
            try:
                if path == '/api/auth/me':
                    username = self.current_username()
                    return self.send_json({'user': {'username': username} if username else None})
                match = re.fullmatch(r'/api/rooms/([A-Z0-9]{6})', path)
                if not match:
                    raise KeyError('找不到此 API')
                username = self.require_account()
                room = self.get_room(match[1])
                with room.lock:
                    actor = room.player(self.token(), username)
                    room.seen[actor] = time.time()
                    return self.send_json({'state': room.public()})
            except (AccountError, RuleError, PermissionError, KeyError, sqlite3.Error) as exc:
                return self.error_response(exc)
        target = static_file(ROOT, path)
        if target is None:
            return self.send_json({'error': '找不到此資源'}, 404)
        try:
            source = target.open('rb')
        except OSError:
            return self.send_json({'error': '找不到此資源'}, 404)
        with source:
            self.send_response(200)
            self.send_header('Content-Type', CONTENT_TYPES[target.suffix])
            self.send_header('Content-Length', str(os.fstat(source.fileno()).st_size))
            self.send_header('Cache-Control', 'no-cache' if target.suffix == '.html' else 'public, max-age=3600')
            self.end_headers()
            if self.command != 'HEAD':
                shutil.copyfileobj(source, self.wfile)

    def do_HEAD(self):
        # HEAD must traverse the exact same authorization and file policy as GET.
        self.do_GET()

    def do_POST(self):
        if not self.browser_context_allowed():
            return
        if self.headers.get('Content-Type', '').split(';', 1)[0].strip().lower() != 'application/json':
            return self.reject('僅接受 JSON 請求', 415)
        if not self.body_length:
            return self.reject('請求大小不正確', 400)
        try:
            payload = json.loads(self.rfile.read(self.body_length))
            if not isinstance(payload, dict):
                raise RuleError('請求格式錯誤')
            path = urlsplit(self.path).path
            if path.startswith('/api/rooms') and payload.get('lessonId', 'default') != DATA.get('lesson', {}).get('id', 'default'):
                return self.send_json({'error': '教材已切換，請重新整理網頁後再進入房間。'}, 409)
            if path.startswith('/api/auth/'):
                return self.account_operation(path, payload)
            if path == '/api/rooms':
                username = self.require_account()
                name = nickname(payload.get('name'))
                with ROOMS_LOCK:
                    for code in list(ROOMS):
                        if time.time() - max(ROOMS[code].seen) > ROOM_TTL:
                            del ROOMS[code]
                    if len(ROOMS) >= 200:
                        raise RuleError('房間已滿，請稍後再試')
                    code = ''.join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(6))
                    while code in ROOMS:
                        code = ''.join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(6))
                    room = ROOMS[code] = Room(name, payload.get('roleId', 'knight'), username)
                token = next(iter(room.tokens))
                return self.send_json({'code': code, 'player': 0, 'token': token, 'state': room.public()}, 201)
            match = re.fullmatch(r'/api/rooms/([A-Z0-9]{6})/(join|action|leave|view)', path)
            if not match:
                raise KeyError('找不到此 API')
            username = self.require_account()
            code, operation = match.groups()
            room = self.get_room(code)
            with room.lock:
                if operation == 'join':
                    if room.joined:
                        raise RuleError('這個房間已經有兩位玩家')
                    if room.members[0] == username:
                        raise RuleError('請使用另一個帳號加入這個房間')
                    name = nickname(payload.get('name'))
                    room.game.choose_role(1,payload.get('roleId','mage'),name)
                    token = secrets.token_urlsafe(32)
                    room.tokens[token] = 1
                    room.members[1] = username
                    room.joined = True
                    room.seen[1] = time.time()
                    if name:
                        room.game.state['players'][1]['name'] = name
                    room.game.state['phase'] = 'battle'
                    room.game.state['revision'] += 1
                    room.game.log('夥伴已加入，遠征正式開始！')
                    return self.send_json({'code': code, 'player': 1, 'token': token, 'state': room.public()})
                actor = room.player(self.token(), username)
                if operation == 'leave':
                    room.seen[actor] = 0
                    room.hand_open[actor] = False
                    room.hand_sequence[actor] += 1
                    room.game.state['revision'] += 1
                    return self.send_json({'ok': True})
                room.seen[actor] = time.time()
                if operation == 'view':
                    room.set_hand_view(actor, payload)
                    after = payload.get('after', 0)
                    if type(after) is not int or not 0 <= after <= room.game.state['eventSeq']:
                        after = 0
                    if payload.get('revision') == room.game.state['revision'] and after == room.game.state['eventSeq']:
                        return self.send_json(room.presence())
                    return self.send_json({'state': room.public(after)})
                if not all(room.presence()['online']):
                    raise RuleError('等待夥伴連線後，即可繼續遠征')
                request_id=payload.get('requestId')
                if not isinstance(request_id,str) or not 8<=len(request_id)<=128:raise RuleError('缺少有效的操作識別碼，請重新整理網頁')
                fingerprint=json.dumps(payload,sort_keys=True,ensure_ascii=False)
                cached=room.requests[actor].get(request_id)
                if cached is not None:
                    if cached!=fingerprint:raise RuleError('操作識別碼已被使用')
                    return self.send_json({'state':room.public(),'duplicate':True})
                if any(type(payload.get(k)) is not int for k in ['stage','round']):raise RuleError('缺少戰鬥回合資訊')
                if payload.get('type') in ['answer','cancel'] and not isinstance(payload.get('pendingId'),str):raise RuleError('缺少題目識別碼')
                if payload.get('type')=='prepare' and (not isinstance(payload.get('targetId'),str) or not isinstance(payload.get('cardId'),str)):raise RuleError('缺少卡牌或目標識別碼')
                if 'handViewSequence' in payload and (type(payload['handViewSequence']) is not int or not 0 < payload['handViewSequence'] < 2**53):
                    raise RuleError('握牌狀態序號錯誤')
                room.game.apply(actor, payload, snapshot=False)
                if payload.get('type') in ['answer', 'end', 'reward']:
                    room.hand_open[actor] = False
                    room.hand_sequence[actor] = max(room.hand_sequence[actor] + 1, payload.get('handViewSequence', 0))
                room.requests[actor][request_id]=fingerprint
                if len(room.requests[actor])>512:del room.requests[actor][next(iter(room.requests[actor]))]
                after = payload.get('after', 0)
                if type(after) is not int or not 0 <= after <= room.game.state['eventSeq']:
                    after = 0
                return self.send_json({'state': room.public(after)})
        except RecursionError:
            return self.reject('請求內容過於複雜', 400)
        except (AccountError, RuleError, PermissionError, KeyError, ValueError, TypeError, sqlite3.Error) as exc:
            return self.error_response(exc)

def main():
    parser = argparse.ArgumentParser(description='Arcana 知識遠征 · Python 雙人房間伺服器')
    parser.add_argument('--host', default='127.0.0.1', help='Use 0.0.0.0 for LAN access')
    parser.add_argument('--port', type=int, default=4173)
    parser.add_argument('--public-origin', action='append', default=[],
                        help='Explicit allowed origin, e.g. https://game.example.com (repeatable; no trailing slash)')
    parser.add_argument('--account-db', type=Path, default=ROOT.parent / '.arcana-data' / 'accounts.sqlite3',
                        help='SQLite file for accounts, outside the public assets directory')
    parser.add_argument('--cloudflare-proxy', action='store_true',
                        help='Use Cloudflare client addresses for login throttling behind a loopback Tunnel')
    parser.add_argument('--content', type=Path, help='啟動單一獨立教材，優先於本機設定')
    parser.add_argument('--builtin-content', action='store_true', help='使用內建教材')
    args = parser.parse_args()
    if args.content and args.builtin_content:
        parser.error('請選擇一種教材來源')
    try:
        if args.content:
            pack = content.read(args.content)
            content.check(isinstance(pack, dict), '請提供有效的教材物件')
        else:
            pack = None if args.builtin_content else content.settings()['current']
        loaded = content.compile_pack(pack)
    except (ValueError, OSError, RecursionError) as exc:
        parser.error(str(exc))
    DATA.clear()
    DATA.update(loaded)
    if any(canonical_origin(origin) is None for origin in args.public_origin):
        parser.error('--public-origin 必須是完整的 http(s) 來源，不包含路徑或結尾斜線')
    if args.cloudflare_proxy and args.host != '127.0.0.1':
        parser.error('--cloudflare-proxy 須搭配回環監聽位址 127.0.0.1')
    if ROOT.resolve() in (args.account_db.resolve(), *args.account_db.resolve().parents):
        parser.error('帳號資料庫必須放在公開檔案目錄之外')
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.public_origins = tuple(args.public_origin)
    server.accounts = Accounts(args.account_db)
    server.cloudflare_proxy = args.cloudflare_proxy
    server.daemon_threads = True
    print('知識遠征已啟動：http://localhost:{}'.format(args.port), flush=True)
    if args.host == '0.0.0.0':
        print('區域網路模式：請以 --public-origin http://<這台電腦的區網 IP>:{} 設定允許的位址'.format(args.port), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
