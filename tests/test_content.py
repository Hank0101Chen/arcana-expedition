import copy
import io
from contextlib import redirect_stdout
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'server'))
import content
from questions import question_pool


class Lessons(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        env = patch.dict(os.environ, ARCANA_CONTENT_DIR=directory.name)
        env.start()
        self.addCleanup(env.stop)
        self.pack = content.read(ROOT / '.agents/skills/arcana-content/references/math.json')

    def test_partial_rename_and_rollback(self):
        original = content.activate('apply', self.pack)
        rename = {'version': 1, 'cards': {'strike': {'name': '等值斬擊'}}}
        modified = content.activate('apply', rename)
        self.assertEqual(original['questions'], modified['questions'])
        self.assertEqual(modified['cards']['strike']['name'], '等值斬擊')
        self.assertNotEqual(original['lesson']['id'], modified['lesson']['id'])
        self.assertEqual(content.activate('restore'), original)
        self.assertEqual(content.activate('reset'), content.read(content.DEFAULT))
        self.assertEqual(content.activate('restore'), original)

    def test_export_merged_lesson(self):
        content.activate('apply', self.pack)
        current = content.activate('apply', {'version':1, 'cards':{'strike':{'name':'等值斬擊'}}})
        target = content.store_path().with_name('export.json')
        with patch.object(sys, 'argv', ['content.py', 'export', str(target)]), redirect_stdout(io.StringIO()):
            content.main()
        self.assertEqual(content.compile_pack(content.read(target)), current)

    def test_invalid_edits_are_atomic(self):
        content.activate('apply', self.pack)
        original = content.store_path().read_bytes()
        for change in [{'answer': True}, {'answer': 4}, {'topic': '<img>'},
                       {'kind': 'order', 'answer': [1,1,2,3]}, {'id':'__proto__'}]:
            pack = copy.deepcopy(self.pack)
            pack['questions'][0].update(change)
            with self.assertRaises(ValueError):
                content.activate('apply', pack)
            self.assertEqual(content.store_path().read_bytes(), original)
        for card in [{'cost':0}, {'name':'折扣護盾'}, {'topic':'缺少的科目'}]:
            with self.assertRaises(ValueError):
                content.activate('apply', {'version':1,'cards':{'strike':card}})
        self.assertEqual(content.store_path().read_bytes(), original)

    def test_repeat_respects_teammate_and_difficulty(self):
        data = content.compile_pack(self.pack)
        questions = data['questions']
        state = dict(seen=[q['id'] for q in questions], pendingByPlayer=[None, {'question':questions[-1]}],
                     players=[{'boundQuestions':[questions[-2]['id']]}])
        pool = question_pool(data, state, '數感', 3)
        self.assertTrue(pool)
        self.assertTrue(all(q['difficulty']==3 and q not in questions[-2:] for q in pool))
        data['lesson']['repeat'] = False
        self.assertFalse(question_pool(data, state, '數感', 3))

    def test_questions_only_keep_card_names_and_restore_previous_topics(self):
        content.activate('apply', self.pack)
        update = {k:v for k,v in self.pack.items() if k != 'cards'}
        update = copy.deepcopy(update)
        for question in update['questions']:
            question['topic'] = '算術'
        changed = content.activate('apply', update)
        self.assertEqual({c['topic'] for c in changed['cards'].values()}, {'算術'})
        self.assertEqual(changed['cards']['strike']['name'], '分數斬擊')
        self.assertEqual(content.activate('restore'), content.compile_pack(self.pack))
        independent = content.activate('apply', update, replace=True)
        self.assertEqual(independent['cards']['strike']['name'], '陣列斬擊')
