import copy,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import Game,DATA,RuleError
from questions import valid_answer
from answer_helpers import test_answer

class QuestionTests(unittest.TestCase):
    def test_talent_is_once_per_battle_and_not_refunded_by_cancel(self):
        g=Game('solo');s=g.state
        q=next(q for q in DATA['questions'] if q['topic']=='資料結構' and q['kind']=='choice')
        s['pendingByPlayer'][0]=dict(id='fixed',question=copy.deepcopy(q),eliminated=[])
        g.apply(0,dict(type='talent',pendingId='fixed'))
        self.assertTrue(s['players'][0]['talentUsed']);self.assertNotIn(q['answer'],s['pendingByPlayer'][0]['eliminated'])
        before=copy.deepcopy(s)
        with self.assertRaises(RuleError):g.apply(0,dict(type='talent',pendingId='fixed'))
        self.assertEqual(s,before)
        g.apply(0,dict(type='cancel',pendingId='fixed'));self.assertTrue(s['players'][0]['talentUsed'])
        for e in s['enemies']:e['hp']=0
        g.victory();g.apply(0,dict(type='reward',cardId=s['rewardChoices'][0]));self.assertFalse(s['players'][0]['talentUsed'])

    def test_mage_hint_is_hidden_until_used_and_public_never_contains_answer(self):
        g=Game('coop',['mage','mage']);s=g.state
        g.apply(0,dict(type='prepare',index=0));g.apply(1,dict(type='prepare',index=0))
        self.assertNotEqual(s['pendingByPlayer'][0]['question']['id'],s['pendingByPlayer'][1]['question']['id'])
        for p in g.public()['pendingByPlayer']:
            for key in ['answer','hint','explanation','steps','pitfall']:self.assertNotIn(key,p['question'])
            self.assertNotIn('hint',p)
        g.apply(0,dict(type='talent',pendingId=s['pendingByPlayer'][0]['id']))
        self.assertIn('hint',g.public()['pendingByPlayer'][0]);self.assertFalse(s['players'][1]['talentUsed'])

    def test_invalid_numeric_and_order_answers_do_not_consume_card_or_talent(self):
        for kind,bad in [('numeric','12 cycles'),('numeric','NaN'),('order',[0,0,1]),('order',[True,1,2])]:
            g=Game('solo');s=g.state;q=next(q for q in DATA['questions'] if q['kind']==kind)
            s['pendingByPlayer'][0]=dict(id='q',question=q,index=0,cardId=s['players'][0]['hand'][0],targetId=s['enemy']['id'],eliminated=[])
            before=copy.deepcopy(s)
            with self.assertRaises(RuleError):g.apply(0,dict(type='answer',answer=bad))
            self.assertEqual(s,before)

    def test_seen_and_reserved_questions_are_never_reissued(self):
        g=Game('coop',['knight','knight']);s=g.state
        ids=[q['id'] for q in DATA['questions']];remaining=next(q for q in DATA['questions'] if q['topic']=='資料結構' and q['difficulty']==3)
        s['seen']=[i for i in ids if i!=remaining['id']]
        g.apply(0,dict(type='prepare',index=0));self.assertEqual(s['pending']['question']['id'],remaining['id'])
        before=copy.deepcopy(s)
        with self.assertRaises(RuleError):g.apply(1,dict(type='prepare',index=0))
        self.assertEqual(s,before)
        g.apply(0,dict(type='answer',answer=test_answer(remaining,False)))
        with self.assertRaises(RuleError):g.apply(1,dict(type='prepare',index=0))
