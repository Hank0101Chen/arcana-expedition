from answer_helpers import test_answer
import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import Game
class UtilityTests(unittest.TestCase):
    def play(self,g,actor,id,correct=True):
        s=g.state;p=s['players'][actor];p['hand']=[id];p['energy']=10
        g.apply(actor,dict(type='prepare',index=0));q=s['pendingByPlayer'][actor]['question'];g.apply(actor,dict(type='answer',answer=test_answer(q,correct)))
    def test_coop_gift_and_power_apply_to_both_at_round_start(self):
        g=Game('coop');self.play(g,0,'focus');self.play(g,1,'gift');g.apply(1,dict(type='end'));self.assertEqual(g.state['players'][0]['nextEnergy'],2)
        g.apply(0,dict(type='end'));self.assertEqual(g.state['players'][0]['energy'],5);self.assertEqual(g.state['players'][0]['shield'],4)
    def test_draw_cap_exhaust_and_half_poison(self):
        g=Game('coop');p=g.state['players'][0];p['draw']=['strike']*12;self.play(g,0,'insight');self.assertEqual(len(p['hand']),2)
        self.play(g,0,'overclock',False);self.assertIn('overclock',p['exhausted']);self.assertNotIn('overclock',p['discard'])
        self.play(g,1,'poison',False);self.assertEqual(g.state['enemy']['poison'],3)
    def test_poison_kill_skips_only_dead_enemy(self):
        g=Game('coop');s=g.state;s['enemy'].update(hp=1,poison=5);g.apply(0,dict(type='end'));g.apply(1,dict(type='end'))
        self.assertEqual(s['phase'],'battle');self.assertEqual(s['enemy']['hp'],0);self.assertEqual(len([e for e in s['events'] if e['kind']=='enemy']),1)
