from answer_helpers import test_answer
import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import DATA,Game,RuleError,enemy_intent

class GameTests(unittest.TestCase):
    def setUp(self):self.g=Game('coop');self.s=self.g.state
    def prepare(self,actor=0,index=0,target=None):
        self.g.apply(actor,dict(type='prepare',index=index,targetId=target or next(e['id'] for e in self.s['enemies'] if e['hp']>0)))
        return copy.deepcopy(self.s['pendingByPlayer'][actor])
    def answer(self,actor=0,correct=True):
        p=self.s['pendingByPlayer'][actor]
        return self.g.apply(actor,dict(type='answer',pendingId=p['id'],answer=test_answer(p['question'],correct)))
    def test_bound_question_tracks_hand_and_reserves_for_partner(self):
        first = self.prepare(index=1)
        self.g.apply(0, dict(type='cancel', pendingId=first['id']))
        self.assertNotEqual(self.prepare(1)['question']['id'], first['question']['id'])
        self.prepare()
        self.answer()
        again = self.prepare()
        self.assertEqual(first['question']['id'], again['question']['id'])
        self.assertNotEqual(first['id'], again['id'])

    def test_shop_spending_is_per_seat_and_upgrade_survives_stage(self):
        for enemy in self.s['enemies']:
            enemy['hp'] = 0
        self.s['coins'] = 100
        self.g.victory()
        balance = self.s['coins']
        item = self.s['players'][0]['deck'][0]
        purchase = dict(type='shop', service='upgrade', item=item)
        self.g.apply(0, purchase)
        with self.assertRaises(RuleError):
            self.g.apply(0, purchase)
        self.assertEqual(self.s['coins'], balance-25)
        for actor in [0,1]:
            self.g.apply(actor, dict(type='reward', cardId='skip', route=self.s['branches'][0]))
        self.assertIn(DATA['cards'][item]['name'], self.s['players'][0]['upgrades'])

    def test_branch_vote_is_independent_of_submission_order(self):
        for enemy in self.s['enemies']:
            enemy['hp'] = 0
        self.g.victory()
        self.s['branches'] = ['ward', 'forge']
        with self.assertRaises(RuleError):
            self.g.apply(1, dict(type='reward', cardId='skip', route='elite'))
        self.g.apply(1, dict(type='reward', cardId='skip', route='forge'))
        self.g.apply(0, dict(type='reward', cardId='skip', route='ward'))
        self.assertEqual(self.s['path'], ['ward'])
        self.assertEqual([p['shield'] for p in self.s['players']], [9,9])

    def test_parallel_questions_and_independent_results(self):
        a=self.prepare(0);b=self.prepare(1)
        self.assertNotEqual(a['id'],b['id']);self.assertEqual(self.s['enemy']['hp'],50)
        public=self.g.public()
        for p in public['pendingByPlayer']:
            for key in ['answer','explanation','steps','pitfall']:self.assertNotIn(key,p['question'])
        self.answer(1);self.assertEqual(self.s['pendingByPlayer'][0]['id'],a['id'])
        self.answer(0,False)
        self.assertEqual(self.s['total'],2);self.assertEqual(self.s['players'][0]['energy'],2)
        self.assertEqual([r['actor'] for r in self.s['resultsByPlayer']],[0,1]);self.assertFalse(self.s['resultsByPlayer'][0]['correct'])
        self.assertEqual(self.s['resultsByPlayer'][0]['question']['question'],a['question']['question'])
        self.assertEqual([e['actor'] for e in self.s['events']],[1,0])
    def test_single_player_has_one_role_and_immediate_enemy_phase(self):
        g=Game('solo',['mage'])
        self.assertEqual(len(g.state['players']),1)
        self.assertEqual(g.state['players'][0]['roleId'],'mage')
        self.assertEqual(g.state['players'][0]['model'],'Mage')
        with self.assertRaises(RuleError):g.apply(1,dict(type='prepare',index=0))
        g.apply(0,dict(type='end'))
        self.assertEqual(g.state['active'],0);self.assertEqual(g.state['round'],2)
        self.assertTrue(all(e['intent']['kind']!='attack' or e['intent']['target']=='all' for e in g.state['enemies']))
    def test_end_waits_for_both_and_rejects_duplicate_end(self):
        self.prepare(0);self.g.apply(1,dict(type='end'))
        self.assertEqual(self.s['round'],1);self.assertEqual(self.s['players'][0]['hp'],52)
        with self.assertRaises(RuleError):self.g.apply(1,dict(type='end'))
        with self.assertRaises(RuleError):self.g.apply(0,dict(type='end'))
        self.g.apply(0,dict(type='cancel',pendingId=self.s['pendingByPlayer'][0]['id']));self.g.apply(0,dict(type='end'))
        self.assertEqual(self.s['round'],2);self.assertEqual(self.s['ready'],[False,False]);self.assertTrue(all(p['energy']==3 and len(p['hand'])==5 for p in self.s['players']))
    def test_target_death_retargets_unresolved_card_once(self):
        self.s['enemy']['hp']=1;a=self.prepare(0);self.prepare(1)
        self.answer(0);self.assertEqual(self.s['phase'],'battle');hp=self.s['enemies'][1]['hp']
        self.answer(1);self.assertLess(self.s['enemies'][1]['hp'],hp)
        self.assertEqual(self.s['events'][-1]['targetId'],self.s['enemies'][1]['id'])
        self.assertIn('原目標已倒下',self.s['resultsByPlayer'][1]['effect'])
        with self.assertRaises(RuleError):self.g.apply(0,dict(type='answer',pendingId=a['id'],answer=0))
    def test_stale_round_card_and_pending_are_rejected_without_mutation(self):
        for action in [dict(type='prepare',index=-1),dict(type='prepare',index=True),dict(type='prepare',index=0,round=0),dict(type='prepare',index=0,cardId='wrong')]:
            before=copy.deepcopy(self.s)
            with self.assertRaises(RuleError):self.g.apply(0,action)
            self.assertEqual(self.s,before)
        a=self.prepare();self.g.apply(0,dict(type='cancel',pendingId=a['id']));self.prepare()
        with self.assertRaises(RuleError):self.g.apply(0,dict(type='answer',pendingId=a['id'],answer=0))
    def test_block_survives_all_enemy_actions_then_expires_once(self):
        for e in self.s['enemies']:e.update(attackTarget='all',cycle=['attack'])
        self.s['players'][0]['shield']=20;self.s['players'][0]['armor']=4
        self.g.apply(1,dict(type='end'));self.g.apply(0,dict(type='end'))
        attacks=[e for e in self.s['events'] if e['kind']=='enemy']
        self.assertEqual(len(attacks),2);self.assertEqual(attacks[0]['visualAfter']['players'][0]['shield'],13)
        self.assertEqual(attacks[1]['visualBefore']['players'][0]['shield'],13)
        self.assertEqual(attacks[1]['visualAfter']['players'][0]['shield'],8)
        expiry=next(e for e in self.s['events'] if e['kind']=='roundend')
        self.assertEqual(expiry['visualAfter']['players'][0]['shield'],0);self.assertEqual(self.s['players'][0]['shield'],4)
    def test_every_attack_hits_both_with_independent_shields(self):
        first, second = self.s['players']
        first['shield'] = 5
        hp = [first['hp'], second['hp']]
        self.g.apply(0, dict(type='end'))
        self.g.apply(1, dict(type='end'))
        attacks = [event for event in self.s['events'] if event['kind']=='enemy']
        self.assertEqual([event['targets'] for event in attacks], [[0,1],[0,1]])
        self.assertEqual([event['damage'] for event in attacks], [4,3])
        self.assertEqual([first['hp'], second['hp']], [hp[0]-2, hp[1]-7])

    def test_enemy_cycles_targeting_and_guard(self):
        e=self.s['enemies'][1]
        self.assertEqual([enemy_intent(e,r)['kind'] for r in range(1,5)],['attack','guard','attack','charge'])
        for enemy in self.s['enemies']:
            for turn in range(1, 13):
                move = enemy_intent(enemy, turn)
                if move['kind'] == 'attack':
                    self.assertEqual(move['target'], 'all')
                    self.assertNotIn('targetActor', move)
        self.s['round']=2;self.g.apply(0,dict(type='end'));self.g.apply(1,dict(type='end'))
        self.assertEqual(e['shield'],7)
        self.s['players'][0].update(hand=['strike'],energy=3);hp=e['hp'];self.prepare(target=e['id']);self.answer()
        self.assertEqual(e['hp'],hp-5);self.assertEqual(e['shield'],0)
    def test_victory_requires_every_enemy_and_rewards_are_independent(self):
        self.s['enemy']['hp']=1;self.prepare();self.answer();self.assertEqual(self.s['phase'],'battle')
        self.s['enemies'][1]['hp']=1;self.s['players'][0].update(hand=['strike'],energy=3);self.prepare();self.answer();self.assertEqual(self.s['phase'],'reward')
        choice=self.s['rewardChoices'][0];self.g.apply(1,dict(type='reward',cardId=choice));self.assertEqual(self.s['stage'],0)
        with self.assertRaises(RuleError):self.g.apply(1,dict(type='reward',cardId=choice))
        self.g.apply(0,dict(type='reward',cardId=choice));self.assertEqual(self.s['stage'],1);self.assertEqual(self.s['ready'],[False,False]);self.assertTrue(all(len(p['deck'])==11 for p in self.s['players']))
    def test_all_cards_correct_and_wrong_with_powers_and_exhaust(self):
        for id in DATA['cards']:
            for correct in [True,False]:
                self.setUp();p=self.s['players'][0];p.update(hand=[id],draw=['strike','guard'],discard=['sort','cache'],energy=5,hp=20,shield=20);self.s['enemy']['hp']=1000
                self.prepare();self.answer(correct=correct)
                self.assertGreaterEqual(p['energy'],0);self.assertLessEqual(p['hp'],p['maxHp']);self.assertLessEqual(len(p['hand']),8)
                self.assertEqual(self.s['events'][-1]['cardId'],id)
    def test_formations_and_questions(self):
        for stage in range(12):
            self.s['stage']=stage;self.g.set_enemy();self.assertIn(len(self.s['enemies']),[2,3]);self.assertEqual(len({e['id'] for e in self.s['enemies']}),len(self.s['enemies']))
        self.assertEqual(len({e['model'] for battle in DATA['enemies'] for e in battle['formation']}),9)
        self.assertEqual(len(DATA['questions']),464)
        self.assertTrue(all(len(q['steps'])==2 and q['pitfall'] for q in DATA['questions']))

    def test_all_solo_cards_and_single_reward(self):
        for card in DATA['cards']:
            for correct in [True,False]:
                g=Game('solo',['mage']);s=g.state;p=s['players'][0];p.update(hand=[card],energy=8,hp=20,draw=['strike','guard'],discard=['sort']);s['enemy']['hp']=999
                g.apply(0,dict(type='prepare',index=0));q=s['pendingByPlayer'][0]['question'];g.apply(0,dict(type='answer',pendingId=s['pendingByPlayer'][0]['id'],answer=test_answer(q,correct)))
                self.assertGreaterEqual(p['energy'],0);self.assertEqual(len(s['events'][-1]['visualAfter']['players']),1)
        g=Game('solo');s=g.state
        for e in s['enemies']:e['hp']=0
        s['enemy']['hp']=1;g.apply(0,dict(type='prepare',index=0));g.apply(0,dict(type='answer',answer=test_answer(s['pendingByPlayer'][0]['question'])))
        self.assertEqual(s['phase'],'reward');g.apply(0,dict(type='reward',cardId=s['rewardChoices'][0]));self.assertEqual(s['stage'],1);self.assertEqual(len(s['players'][0]['deck']),11)

if __name__=='__main__':unittest.main()
