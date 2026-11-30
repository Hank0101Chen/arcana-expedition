from answer_helpers import test_answer
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import Game

def snapshots():
 g=Game('coop');s=g.state;s['enemy'].update(hp=1000,maxHp=1000);s['enemies'][1].update(hp=200,maxHp=200)
 for p in s['players']:p.update(energy=50,draw=['strike']*20,discard=[])
 s['players'][0]['hand']=['strength','precision','fortify','guard','poison','mark','recycle','quickshot']
 s['players'][1]['hand']=['overclock','flow','gift','teamstrength','momentum']
 out=[]
 def snap():
  out.append(dict(round=s['round'],ready=s['ready'][:],combo=s['combo'],total=s['total'],enemies=[{k:e[k] for k in ['hp','shield','charge','weak','vulnerable','poison','intent']} for e in s['enemies']],players=[dict(**{k:p[k] for k in ['hp','shield','energy','armor','strength','dexterity','fortify','nextEnergy','drawPower']},hand=len(p['hand']),draw=len(p['draw']),discard=len(p['discard']),exhausted=len(p['exhausted'])) for p in s['players']],events=[{k:e.get(k) for k in ['id','kind','actor','enemyId','targetId','type','value','damage','hits']} for e in s['events']]))
 for actor,ids in [(0,['strength','precision','fortify','guard','poison','mark','quickshot','recycle']),(1,['overclock','flow','gift','teamstrength','momentum'])]:
  for id in ids:g.apply(actor,dict(type='prepare',index=s['players'][actor]['hand'].index(id)));g.apply(actor,dict(type='answer',answer=test_answer(s['pendingByPlayer'][actor]['question'])));snap()
 for _ in range(4):g.apply(1,dict(type='end'));snap();g.apply(0,dict(type='end'));snap()
 return out
if __name__=='__main__':print(json.dumps(snapshots(),ensure_ascii=False))
