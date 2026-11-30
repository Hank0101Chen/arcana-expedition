import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import Game
out=[]
for mode,roles in [('solo',['knight']),('solo',['mage']),('coop',['knight','knight']),('coop',['mage','mage'])]:
 g=Game(mode,roles);s=g.state
 for stage in range(12):
  s['stage']=stage;g.set_enemy();out.append(dict(mode=mode,stage=stage,players=[{k:p[k] for k in ['seat','roleId','model','maxHp','deck','hand']} for p in s['players']],enemies=[{k:e[k] for k in ['id','hp','maxHp','damage','guard','rest','partySize','chargeGain','pressureAfter','pressureStep','pressureCap','intent']} for e in s['enemies']]))
print(json.dumps(out,ensure_ascii=False))
