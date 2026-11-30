import copy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from engine import Game,DATA
from answer_helpers import test_answer
result=[]
for q in DATA['questions']:
    for correct in [True,False]:
        g=Game('solo');s=g.state;p=s['players'][0]
        card=next(k for k,c in DATA['cards'].items() if c['topic']==q['topic'] and c['difficulty']==1)
        p.update(hand=[card],energy=10);s['enemy'].update(hp=99999,questionTier=q['difficulty'])
        s['seen']=[x['id'] for x in DATA['questions'] if x['id']!=q['id']]
        g.apply(0,dict(type='prepare',index=0));assert s['pending']['question']['id']==q['id']
        value=test_answer(q,correct);g.apply(0,dict(type='answer',answer=value))
        assert s['result']['correct']==correct
        result.append(dict(id=q['id'],value=value,correct=s['result']['correct']))
print(json.dumps(result,ensure_ascii=False))
