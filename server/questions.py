"""Question selection and grading, mirrored by dist/questions.js."""
from collections import Counter
import math
import re

def kind(q): return q.get('kind','choice')

def valid_answer(q,value):
    if kind(q)=='numeric':
        return isinstance(value,str) and bool(re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)',value.strip())) and math.isfinite(float(value))
    if kind(q)=='order':
        return isinstance(value,list) and len(value)==len(q['options']) and all(type(n) is int for n in value) and sorted(value)==list(range(len(q['options'])))
    return type(value) is int and 0<=value<len(q['options'])

def correct_answer(q,value):
    return float(value)==q['answer'] if kind(q)=='numeric' else value==q['answer']

def question_pool(data,state,topic,difficulty):
    reserved = {p['question']['id'] for p in state['pendingByPlayer'] if p}
    for player in state.get('players', []):
        reserved.update(player.get('boundQuestions', []))
    counts = Counter(state['seen'])
    eligible = [q for q in data['questions'] if q['id'] not in reserved and q['difficulty'] >= difficulty]
    minimum = 0
    if data.get('lesson', {}).get('repeat') and eligible:
        minimum = min(counts[q['id']] for q in eligible)
    unseen = [q for q in eligible if counts[q['id']] == minimum]
    for same_topic in [True,False]:
        for tier in range(difficulty,4):
            pool=[q for q in unseen if (q['topic']==topic)==same_topic and q['difficulty']==tier]
            if pool:return pool
    return []

def use_talent(state,actor,pending_id):
    p=state['players'][actor];pending=state['pendingByPlayer'][actor]
    if not pending or pending['id']!=pending_id:raise ValueError('題目已更新，請重新開啟')
    if p.get('talentUsed'):raise ValueError('本場戰鬥的天生技已使用')
    q=pending['question']
    if p['roleId']=='knight':
        if kind(q)!='choice' or len(q['options'])<3:raise ValueError('戰術判讀適用於三個以上選項的單選題')
        pending['eliminated']=[next(i for i in range(len(q['options'])) if i!=q['answer'])]
    else:pending['hint']=q.get('hint','先列出題目的已知條件，再判斷要使用的規則；留意「至少」、「最壞情況」與單位。')
    p['talentUsed']=True
    return pending
