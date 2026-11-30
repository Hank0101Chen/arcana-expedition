def test_answer(q,correct=True):
    kind=q.get('kind','choice')
    if kind=='numeric':return format(q['answer']+(0 if correct else 1),'.15g')
    if kind=='order':return q['answer'][:] if correct else q['answer'][1:]+q['answer'][:1]
    return q['answer'] if correct else (q['answer']+1)%len(q['options'])
