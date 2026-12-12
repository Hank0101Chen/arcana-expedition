"""Owner-side lesson pack validation, preview and atomic activation."""
import argparse
import hashlib
import json
import math
import os
from collections import Counter
from pathlib import Path
import re
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DEFAULT = ROOT / 'dist' / 'data.json'
MAX_BYTES = 12 * 1024 * 1024
FIELDS = {'id', 'topic', 'kind', 'difficulty', 'question', 'options', 'answer',
          'hint', 'explanation', 'steps', 'pitfall', 'unit'}


def unique_keys(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f'重複的 JSON 欄位 {key}')
        obj[key] = value
    return obj


def read(path, limit=MAX_BYTES):
    with path.open('rb') as source:
        raw = source.read(limit + 1)
    if len(raw) > limit:
        raise ValueError(f'{path.name} 超過大小上限')
    return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique_keys)


def store_path():
    folder = Path(os.getenv('ARCANA_CONTENT_DIR') or ROOT / '.arcana-data')
    folder = folder.expanduser().resolve()
    if folder == DEFAULT.parent or DEFAULT.parent in folder.parents:
        raise ValueError('教材設定目錄必須位於 dist 之外')
    return folder / 'lessons.json'


def settings():
    path = store_path()
    if not path.exists():
        return {'current': None}
    return read(path, 2 * MAX_BYTES + 1024)


def check(condition, message):
    if not condition:
        raise ValueError(message)


def text(value, field, maximum=600):
    check(isinstance(value, str) and value.strip() and len(value) <= maximum
          and value.isprintable(), f'{field} 須為 1–{maximum} 字的單行文字')
    value.encode('utf-8')
    return value.strip()


def label(value, field, maximum):
    value = text(value, field, maximum)
    check(not any(c in value for c in '<>"&'), f'{field} 含不支援的標記符號')
    return value


def topic(value):
    value = label(value, 'topic', 24)
    check(value != '全部', '「全部」保留給圖鑑篩選器')
    return value


def question(item):
    check(isinstance(item, dict) and not set(item) - FIELDS, '題目格式或欄位錯誤')
    q = dict(item)
    identifier = text(q.get('id'), 'id', 64)
    check(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*', identifier)
          and identifier not in ('constructor', 'prototype', 'toString'), 'id 格式錯誤')
    q['id'] = identifier
    q['topic'] = topic(q.get('topic'))
    for key in ('question', 'hint', 'explanation'):
        q[key] = text(q.get(key), key, 1200)
    for key in ('pitfall', 'unit'):
        if key in q and q[key] != '':
            q[key] = text(q[key], key, 500 if key == 'pitfall' else 32)
    steps = q.get('steps', [])
    check(isinstance(steps, list) and len(steps) <= 12, 'steps 需為最多 12 項的文字陣列')
    q['steps'] = [text(step, 'steps') for step in steps]
    check(type(q.get('difficulty')) is int and 1 <= q['difficulty'] <= 3, 'difficulty 必須為 1、2 或 3')
    kind = q.get('kind')
    options = q.setdefault('options', [])
    answer = q.get('answer')
    check(isinstance(options, list), 'options 需為陣列')
    q['options'] = [text(option, '選項', 300) for option in options]
    n = len(options)
    check(len(set(q['options'])) == n, '選項重複')
    if kind == 'numeric':
        check(not options and type(answer) in (int, float) and abs(answer) <= 2**53-1
              and math.isfinite(answer), '數值題須有有限數值答案，options 留空')
    elif kind == 'order':
        check(2 <= n <= 8 and isinstance(answer, list) and all(type(i) is int for i in answer)
              and sorted(answer) == list(range(n)), '排序答案須為全部選項索引的排列')
    else:
        check((kind == 'choice' and 3 <= n <= 4) or (kind == 'boolean' and n == 2),
              '單選需 3–4 項，判斷需 2 項')
        check(type(answer) is int and 0 <= answer < n, '答案須為從 0 起算的選項索引')
    return q


def compile_pack(pack):
    data = read(DEFAULT)
    if pack is None:
        return data
    check(isinstance(pack, dict) and type(pack.get('version')) is int and pack['version'] == 1,
          '請使用 version 1')
    check(not set(pack) - {'version','title','cards','questions','repeat'}, '未知的教材欄位')
    title = label(pack.get('title'), 'title', 60)
    cards = pack.get('cards', {})
    check(isinstance(cards, dict) and (cards or 'questions' in pack), '至少提供 cards 或 questions')
    repeat = pack.get('repeat', False)
    check(type(repeat) is bool and (not repeat or 'questions' in pack), 'repeat 僅適用於自訂題庫')
    if 'questions' in pack:
        items = pack['questions']
        check(isinstance(items, list) and 1 <= len(items) <= 5000, '題庫須包含 1–5000 題')
        ids, prompts, bank = set(), set(), []
        for index, item in enumerate(items, 1):
            try:
                q = question(item)
                check(q['id'] not in ids, 'id 重複')
                check(q['question'] not in prompts, '題幹重複')
            except ValueError as exc:
                raise ValueError(f'第 {index} 題：{exc}') from exc
            ids.add(q['id'])
            prompts.add(q['question'])
            bank.append(q)
        data['questions'] = bank
        check(sum(q['difficulty'] == 3 for q in bank) >= 2, '至少需要兩道挑戰題供雙人同時作答')
    topics = list(dict.fromkeys(q['topic'] for q in data['questions']))
    check(not set(cards) - set(data['cards']), '未知卡牌 ID，請用 cards 指令核對')
    for index, (key, card) in enumerate(data['cards'].items()):
        patch = cards.get(key, {})
        check(isinstance(patch, dict) and not set(patch) - {'name','topic'}, f'{key} 僅支援 name、topic')
        if 'name' in patch:
            card['name'] = label(patch['name'], key, 24)
        if 'topic' in patch:
            card['topic'] = topic(patch['topic'])
            check(card['topic'] in topics, f'{key} 科目不在題庫中')
        elif card['topic'] not in topics:
            card['topic'] = topics[index % len(topics)]
    names = [c['name'] for c in data['cards'].values()]
    check(len(set(names)) == len(names), '卡名重複會混淆升級效果')
    fingerprint = hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True).encode()
                                 + bytes([repeat])).hexdigest()[:20]
    data['lesson'] = dict(title=title, id=fingerprint, repeat=repeat)
    return data


def merged(current, patch):
    check(isinstance(patch, dict) and 'version' in patch, '教材須包含 version')
    current = current or {}
    result = {**current, **patch}
    cards = {key: dict(value) for key, value in current.get('cards', {}).items()}
    if 'questions' in patch:
        result['repeat'] = patch.get('repeat', False)
        for card in cards.values():
            card.pop('topic', None)
    updates = patch.get('cards', {})
    check(isinstance(updates, dict), 'cards 須為物件')
    for key, value in updates.items():
        check(isinstance(value, dict), '卡牌設定須為物件')
        cards[key] = {**cards.get(key, {}), **value}
    result['cards'] = cards
    return result


def samples(data):
    for level in (1, 2, 3):
        q = next((item for item in data['questions'] if item['difficulty'] == level), None)
        if q is None:
            continue
        answer = q['answer']
        if q['kind'] == 'order':
            answer = ' → '.join(q['options'][i] for i in answer)
        elif q['kind'] != 'numeric':
            answer = q['options'][answer]
        print(f"難度 {level} · {q['topic']}｜{q['question']}")
        print('答案', answer, q.get('unit', ''))
        print('詳解', q['explanation'])


def preview(data):
    info = data.get('lesson', {})
    print(info.get('title', '內建資工題庫'), info.get('id', 'default'))
    print('科目', dict(Counter(q['topic'] for q in data['questions'])))
    levels = Counter(q['difficulty'] for q in data['questions'])
    print('基礎／進階／挑戰', [levels[i] for i in (1,2,3)])
    print('題型', dict(Counter(q['kind'] for q in data['questions'])))
    if info.get('repeat'):
        print('合格題目用盡後循環複習，兩人待答題仍分開。')
    elif len(data['questions']) < 300 or levels[3] < 150:
        print('提醒：題庫較小，長途遠征可能耗盡合格題目。')
    for key, card in data['cards'].items():
        print(key, card['name'], card['topic'])


def activate(action, patch=None, replace=False):
    path = store_path()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock = path.with_suffix('.lock')
    try:
        fd = os.open(lock, os.O_WRONLY | os.O_EXCL | os.O_CREAT, 0o600)
    except FileExistsError:
        raise ValueError(f'有其他寫入作業，請檢查 {lock}') from None
    os.close(fd)
    temporary = None
    try:
        state = settings()
        current = state['current']
        if action == 'restore':
            check('previous' in state, '沒有上一版')
            candidate = state['previous']
        elif action == 'reset':
            candidate = None
        else:
            candidate = merged(None if replace else current, patch)
        data = compile_pack(candidate)
        if candidate == current:
            return data
        encode = lambda obj: json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()
        check(len(encode(candidate)) <= MAX_BYTES, '合併後教材過大')
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            temporary = Path(tmp.name)
            tmp.write(encode(dict(current=candidate, previous=current)))
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(temporary, path)
        return data
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)
        lock.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description='Arcana 自架教材管理')
    commands = parser.add_subparsers(dest='command', required=True)
    for name in ('preview', 'apply'):
        cmd = commands.add_parser(name)
        cmd.add_argument('file', type=Path)
        cmd.add_argument('--replace', action='store_true', help='從內建內容建立獨立版本')
    for name in ('cards', 'status', 'restore', 'reset'):
        commands.add_parser(name)
    export = commands.add_parser('export', help='將目前設定匯出為獨立的教材檔')
    export.add_argument('file', type=Path)
    args = parser.parse_args()
    try:
        if args.command in ('preview', 'apply'):
            patch = read(args.file)
            if args.command == 'apply':
                data = activate('apply', patch, args.replace)
            else:
                data = compile_pack(merged(None if args.replace else settings()['current'], patch))
        elif args.command in ('restore', 'reset'):
            data = activate(args.command)
        else:
            data = compile_pack(settings()['current'])
        if args.command == 'export':
            pack = settings()['current']
            check(pack is not None, '目前使用內建教材，無需匯出')
            compile_pack(pack)
            encoded = json.dumps(pack, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
            with args.file.open('x', encoding='utf-8') as destination:
                destination.write(encoded)
            print('已匯出教材', args.file)
            return
        if args.command == 'preview':
            samples(data)
        if args.command == 'cards':
            print(json.dumps({key: {k:card[k] for k in ('name','topic','type','cost','value')}
                              for key,card in data['cards'].items()}, ensure_ascii=False, indent=2))
        else:
            preview(data)
        if args.command in ('apply', 'restore', 'reset'):
            print('設定已儲存。重啟使用此設定的 Python 服務，並重新整理遊戲頁面。')
    except (ValueError, OSError, RecursionError) as exc:
        parser.error(str(exc))


if __name__ == '__main__':
    main()
