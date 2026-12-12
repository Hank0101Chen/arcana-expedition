"""Authoritative online rules; mirrored by the browser-local game engine."""
import copy
import json
import random
import secrets
from pathlib import Path
from questions import question_pool,valid_answer,correct_answer,use_talent

DATA = json.loads((Path(__file__).parents[1] / 'dist' / 'data.json').read_text())
HAND_LIMIT = 8

def powers():
    return dict(armor=0, strength=0, dexterity=0, fortify=0, nextEnergy=0, drawPower=0)

def upgrade_bonus(card, player):
    return 3 if card['name'] in player.get('upgrades', []) else 0

def attack_value(card, player, enemy):
    value = min(32, card['value'] + player['shield'] // 2) if card.get('shieldScale') else card['value']
    value += player.get('strength', 0) + upgrade_bonus(card, player)
    return value * 3 // 2 if enemy.get('vulnerable', 0) > 0 else value

def question_difficulty(card, player, enemy):
    damage = attack_value(card, player, enemy) if card['type'] == 'attack' else 0
    return min(3, max(card.get('difficulty', 1), enemy.get('questionTier', 1), 3 if damage >= 28 else 2 if damage >= 16 else 1))

def enemy_intent(enemy, round_number=1):
    moves = enemy['moves']
    cycle = enemy.get('cycle', ['attack']*3)
    step = (round_number-1+enemy.get('cycleOffset', 0)) % len(cycle)
    kind = cycle[step]
    coop = enemy.get('partySize') == 2
    if coop and kind != 'attack' and (round_number == 1 or (round_number - enemy['slot'] + 2) % 4 == 0):
        kind = 'attack'
    if kind != 'attack':
        return dict(kind=kind,name='架起防線' if kind=='guard' else '蓄勢待發',style='support',clip='Spellcast_Raise',hits=0,damage=0,value=enemy['guard'] if kind=='guard' else enemy.get('chargeGain',2),cycleStep=step+1,cycleLength=len(cycle))
    move = copy.deepcopy(moves[(round_number-1)%len(moves)])
    pressure=min(enemy.get('pressureCap',0),max(0,round_number-enemy.get('pressureAfter',0))*enemy.get('pressureStep',0))
    raw = enemy['damage']+enemy.get('charge',0)+pressure
    sweep = coop and (round_number - enemy['slot'] + 2) % 4 == 0
    if sweep and enemy.get('attackTarget') != 'all':
        raw = (raw + 1) // 2
    move.update(pressure=pressure,kind='attack',damage=raw*3//4 if enemy['weak'] else raw,target='all' if sweep else enemy.get('attackTarget','single'),targetActor=(round_number-1+enemy.get('slot',0))%enemy.get('partySize',2),cycleStep=step+1,cycleLength=len(cycle))
    return move

def capture_visual(state):
    keys=['hp','maxHp','shield','energy','armor','strength','dexterity','fortify','nextEnergy','drawPower']
    enemies=[{k:copy.deepcopy(e.get(k,0)) for k in ['id','hp','maxHp','shield','weak','vulnerable','poison','charge','intent']} for e in state['enemies']]
    return dict(stage=state['stage'],players=[{k:p.get(k,0) for k in keys} for p in state['players']],enemies=enemies,enemy=enemies[0])

def split_damage(total,count):
    return [total//count+int(i<total%count) for i in range(count)]

class RuleError(ValueError):
    pass

def validate_roles(mode, roles):
    if mode not in ['solo','coop']:raise RuleError('請選擇單人或雙人模式')
    if not isinstance(roles,list) or len(roles)!=(1 if mode=='solo' else 2) or any(not isinstance(r,str) or r not in DATA['roles'] for r in roles):raise RuleError('請選擇有效的角色')
    return roles

def make_player(role_id, seat, mode):
    role=DATA['roles'][role_id];deck=role['soloDeck' if mode=='solo' else 'deck'][:];draw=deck[5:];random.shuffle(draw)
    return dict(seat=seat,roleId=role_id,model=role['model'],name=role['name'],role=role['label'],talentUsed=False,hp=role['hp'],maxHp=role['hp'],shield=0,energy=3,**powers(),deck=deck,draw=draw,hand=deck[:5],discard=[],exhausted=[])

class Game:
    def __init__(self, mode="solo", roles=None):
        roles=validate_roles(mode,roles if roles is not None else ['knight'] if mode=='solo' else ['knight','mage'])
        self.state=dict(version=1,features=6,mode=mode,ready=[False]*len(roles),pendingByPlayer=[None]*len(roles),resultsByPlayer=[None]*len(roles),revision=0,stage=0,round=1,active=0,phase='battle',combo=0,coins=0,correct=0,total=0,pending=None,result=None,rewardChoices=[],rewardPicks={},eventSeq=0,events=[],log=['第一層 · 苔光遺跡。四層遠征，現在開始。'],seen=[],history=[],players=[make_player(r,i,mode) for i,r in enumerate(roles)])
        self.set_enemy()

    def choose_role(self, actor, role_id, name=''):
        if self.state['phase']!='lobby':raise RuleError('遠征開始後不能更換角色')
        validate_roles('solo',[role_id])
        if type(actor) is not int or not 0<=actor<len(self.state['players']):raise RuleError('無效的玩家')
        self.state['players'][actor]=make_player(role_id,actor,'coop')
        if name:self.state['players'][actor]['name']=name

    def set_enemy(self):
        s=self.state;leader=copy.deepcopy(DATA['enemies'][s['stage']]);config=DATA['balance']['solo'];solo=s['mode']=='solo';floor=leader['floor']-1;enemies=[]
        for slot,definition in enumerate(leader['formation'][:config['enemyLimit'] if solo else 3]):
            enemy=dict(leader,**copy.deepcopy(definition))
            if solo:
                enemy['hp']=max(1,(definition['hp']*config['hpByFloor'][floor]+50)//100)
                enemy['damage']=max(1,(definition['damage']*config['damageByFloor'][floor]+50)//100)
                enemy['guard']=max(1,(definition['guard']*config['guardPercent']+50)//100)
                enemy['rest']=config['bossRest'] if leader['boss'] else config['rest']
            enemy.update(id=f"{s['stage']}:{slot}",slot=slot,partySize=len(s['players']),maxHp=enemy['hp'],pressureAfter=config['pressureAfter'] if solo else 0,pressureStep=config['pressureStep'] if solo else 0,pressureCap=config['pressureCap'] if solo else 0,chargeGain=config['chargeGain'] if solo else 2,shield=0,charge=0,weak=0,vulnerable=0,poison=0,poisonActor=0,boss=leader['boss'] and slot==0)
            enemy['intent']=enemy_intent(enemy,1);enemies.append(enemy)
        s['enemies']=enemies;s['enemy']=enemies[0]

    def target(self, target_id=None):
        return next((e for e in self.state['enemies'] if e['id']==target_id and e['hp']>0),None)

    @staticmethod
    def damage_enemy(enemy, value):
        blocked=min(enemy['shield'],value)
        enemy['shield']-=blocked
        enemy['hp']=max(0,enemy['hp']-max(0,value-blocked))

    def log(self, text):
        self.state['log'].insert(0, text)
        self.state['log'] = self.state['log'][:30]

    def emit(self, event):
        self.state['eventSeq'] += 1
        self.state['events'].append(dict(event, id=self.state['eventSeq'], stage=self.state['stage']))
        self.state['events'] = self.state['events'][-128:]

    def public(self, after=0):
        events = [e for e in self.state['events'] if e['id'] > after]
        state = copy.deepcopy(dict(self.state, events=events))
        for pending in [state.get('pending'),*state['pendingByPlayer']]:
            if pending:
                for key in ['answer','explanation','steps','pitfall','hint']:pending['question'].pop(key,None)
        return state

    def require_turn(self, actor, pending=False):
        s=self.state
        if s['phase']!='battle':raise RuleError('本場戰鬥已結束，卡牌未消耗')
        if s['ready'][actor]:raise RuleError('你已結束本回合，請等待夥伴')
        if s['pendingByPlayer'][actor] and not pending:raise RuleError('請先完成自己的題目')

    @staticmethod
    def draw(player, count=None):
        count = max(0, 5-len(player['hand'])) if count is None else count
        drawn = 0
        while drawn < count and len(player['hand']) < HAND_LIMIT and (player['draw'] or player['discard']):
            if not player['draw']:
                player['draw'] = player['discard'][:]
                random.shuffle(player['draw'])
                player['discard'] = []
            player['hand'].append(player['draw'].pop())
            drawn += 1
        return drawn

    def victory(self):
        s = self.state
        if any(e['hp']>0 for e in s['enemies']): return False
        s['pendingByPlayer']=[None]*len(s['players']);s['pending']=None
        if s.get('route') == 'elite':
            s['relics'] = s.get('relics', 0) + 1
        s['coins'] += s['enemy'].get('rewardCoins', 30)
        if s['stage'] == len(DATA['enemies'])-1:
            s['phase'] = 'won'
            self.log('第四層 Boss 倒下了！你們完成了四層遠征。')
        else:
            s['phase'], s['rewardPicks'] = 'reward', {}
            routes = [key for key in DATA['routes'] if key != 'market' or s['coins'] >= 30]
            if s['stage'] == len(DATA['enemies'])-2:
                routes.remove('elite')
            s['branches'] = random.sample(routes, 2)
            s['votes'] = {}
            s['purchases'] = {}
            s['allowance'] = (s['coins'] - (30 if 'market' in s['branches'] else 0)) // len(s['players'])
            pool = [id for id,c in DATA['cards'].items() if c.get('minFloor',1) <= s['enemy']['floor']]
            attack = random.choice([id for id in pool if DATA['cards'][id]['type'] == 'attack'])
            utility = random.choice([id for id in pool if DATA['cards'][id]['type'] != 'attack'])
            s['rewardChoices'] = [attack, utility, random.choice([id for id in pool if id not in (attack,utility)])]
            self.log('本層 Boss 擊破！每位隊員選擇一張新卡牌。' if s['enemy']['boss'] else '戰鬥勝利！每位隊員選擇一張新卡牌。')
        return True

    def enemy_phase(self):
        s=self.state
        # One atomic room action resolves all enemies, then expires block once.
        for enemy in s['enemies']:
            if enemy['hp']<=0:continue
            if enemy['poison']:
                before=capture_visual(s);value=min(enemy['hp'],enemy['poison']);enemy['hp']-=value;enemy['poison']-=1
                self.emit(dict(kind='status',type='poison',targetId=enemy['id'],value=value,actor=enemy['poisonActor'],visualBefore=before,visualAfter=capture_visual(s)))
                if self.victory():return
                if enemy['hp']<=0:continue
            move=enemy_intent(enemy,s['round']);before=capture_visual(s)
            if move['kind']!='attack':
                if move['kind']=='guard':enemy['shield']+=move['value']
                else:enemy['charge']+=move['value']
                self.emit(dict(kind='enemySupport',enemyId=enemy['id'],type=move['kind'],value=move['value'],name=enemy['name'],attackName=move['name'],visualBefore=before,visualAfter=capture_visual(s)))
                self.log(f'{enemy["name"]}：{move["name"]}。')
            else:
                damage=move['damage'];hits=[dict(blocked=0,damage=0) for _ in s['players']];impacts=[]
                targets=list(range(len(s['players']))) if move['target']=='all' else [move['targetActor']]
                for part in split_damage(damage,move['hits']):
                    strike=[dict(blocked=min(x['shield'],part),damage=min(x['hp'],max(0,part-x['shield']))) if i in targets else dict(blocked=0,damage=0) for i,x in enumerate(s['players'])]
                    for x,hit,total in zip(s['players'],strike,hits):
                        x['hp']-=hit['damage'];x['shield']-=hit['blocked'];total['blocked']+=hit['blocked'];total['damage']+=hit['damage']
                    impacts.append(dict(hits=strike,visualAfter=capture_visual(s)))
                enemy['charge']=0
                self.emit(dict(kind='enemy',enemyId=enemy['id'],targets=targets,name=enemy['name'],attackName=move['name'],model=enemy['model'],style=move['style'],clip=move.get('clip'),damage=damage,hits=hits,impacts=impacts,visualBefore=before,visualAfter=capture_visual(s)))
                self.log(f'{enemy["name"]}使出「{move["name"]}」，造成 {damage} 點攻擊傷害。')
                if any(x['hp']==0 for x in s['players']):s['phase']='lost';return
        before=capture_visual(s)
        for x in s['players']:
            if not x['fortify']:x['shield']=0
            x['fortify']=max(0,x['fortify']-1)
        for enemy in s['enemies']:
            for status in ['weak','vulnerable']:enemy[status]=max(0,enemy[status]-1)
        s['round']+=1;s['ready']=[False]*len(s['players']);s['active']=0
        for enemy in s['enemies']:enemy['intent']=enemy_intent(enemy,s['round'])
        self.emit(dict(kind='roundend',type='expiry',visualBefore=before,visualAfter=capture_visual(s)))
        for actor,x in enumerate(s['players']):
            before=capture_visual(s);gains=dict(shield=x['armor'],energy=x['nextEnergy'],draw=x['drawPower'])
            x['energy']=3+x['nextEnergy'];x['nextEnergy']=0;x['shield']+=x['armor']
            self.draw(x,max(0,5-len(x['hand']))+x['drawPower'])
            if any(gains.values()):self.emit(dict(kind='turnstart',type='power' if gains['shield'] else 'energy' if gains['energy'] else 'draw',actor=actor,value=gains['shield'] or gains['energy'] or gains['draw'],gains=gains,visualBefore=before,visualAfter=capture_visual(s)))
        self.log('隊伍回合開始，兩位隊員可同時行動。' if s['mode']=='coop' else f'輪到{s["players"][0]["name"]}行動。')

    def apply(self, actor, action, *, snapshot=True):
        if type(actor) is not int or not 0<=actor<len(self.state['players']): raise RuleError('無效的玩家')
        if not isinstance(action, dict): raise RuleError('操作格式錯誤')
        s, p = self.state, self.state['players'][actor]
        for key in ['stage','round']:
            if key in action and (type(action[key]) is not int or action[key]!=s[key]):raise RuleError('操作已過期，請依目前回合重新操作')
        kind = action.get('type')
        if kind == 'prepare':
            self.require_turn(actor)
            index = action.get('index')
            if type(index) is not int or not 0 <= index < len(p['hand']): raise RuleError('找不到這張卡牌')
            card_id = p['hand'][index]
            card = DATA['cards'][card_id]
            if action.get('cardId',card_id)!=card_id:raise RuleError('手牌已更新，請重新選牌')
            enemy=self.target(action.get('targetId')) if 'targetId' in action else next((e for e in s['enemies'] if e['hp']>0),None)
            if not enemy:raise RuleError('目標已被擊倒，請重新選擇')
            if p['energy'] < card['cost']: raise RuleError('能量不足，試試其他卡牌')
            difficulty = question_difficulty(card,p,enemy)
            pool = question_pool(DATA,s,card['topic'],difficulty)
            bound = p.get('boundQuestions', [])
            if not pool and (index >= len(bound) or not bound[index]):
                raise RuleError('本趟遠征可用的未答題目已用完；不會重出已答題目，卡牌與能量未消耗。可在圖鑑複習，或展開新遠征。')
            bound = p.setdefault('boundQuestions', [])
            while len(bound) <= index:
                bound.append(None)
            if bound[index]:
                q = copy.deepcopy(next(q for q in DATA['questions'] if q['id'] == bound[index]))
            else:
                q = copy.deepcopy(random.choice(pool))
                bound[index] = q['id']
            pending=dict(id=secrets.token_hex(12),actor=actor,targetId=enemy['id'],index=index,cardId=card_id,question=q,difficulty=q['difficulty'],eliminated=[])
            s['pendingByPlayer'][actor]=pending;s['pending']=pending
            s['resultsByPlayer'][actor]=None;s['result']=None
        elif kind == 'talent':
            self.require_turn(actor,pending=True)
            try:use_talent(s,actor,action.get('pendingId'))
            except ValueError as error:raise RuleError(str(error)) from error
        elif kind == 'cancel':
            self.require_turn(actor, pending=True)
            pending=s['pendingByPlayer'][actor]
            if action.get('pendingId',pending['id'] if pending else None)!=(pending['id'] if pending else None):raise RuleError('題目已更新')
            s['pendingByPlayer'][actor]=None;s['pending']=None
        elif kind == 'answer':
            self.require_turn(actor, pending=True)
            if not s['pendingByPlayer'][actor]: raise RuleError('目前沒有待回答的題目')
            pending=s['pendingByPlayer'][actor]
            if action.get('pendingId',pending['id'])!=pending['id']:raise RuleError('這份題目已失效，請使用目前的題目')
            if pending['index']>=len(p['hand']) or p['hand'][pending['index']]!=pending['cardId']:raise RuleError('手牌已更新')
            enemy=self.target(pending['targetId']) or next(e for e in s['enemies'] if e['hp']>0)
            retargeted=enemy['id']!=pending['targetId']
            answer = action.get('answer')
            q,card_id = pending['question'],pending['cardId'];card=DATA['cards'][card_id]
            if not valid_answer(q,answer) or answer in pending.get('eliminated',[]):raise RuleError('請依題型填入有效答案')
            correct = correct_answer(q,answer)
            before=capture_visual(s)
            half = lambda n: n if correct else n//2
            value, effect = half(card['value']), ''
            if pending['index'] < len(p.get('boundQuestions', [])):
                p['boundQuestions'].pop(pending['index'])
            p['energy'] -= card['cost'];p['hand'].pop(pending['index'])
            if card.get('exhaust'): p['exhausted'].append(card_id)
            s['total'] += 1;s['correct'] += int(correct);s['seen'].append(q['id'])
            s['history'].insert(0, dict(id=q['id'], actor=actor, correct=correct, choice=answer))
            s['combo'] = s['combo']+1 if correct else 0
            bonus = 6 if correct and s['combo']%3 == 0 else 0
            if bonus:
                self.damage_enemy(enemy,bonus)
                self.log('✦ 連攜發動！額外造成 6 點傷害。')
            card_type = card['type']
            if card_type == 'attack':
                value = half(attack_value(card,p,enemy));self.damage_enemy(enemy,value)
                effect = f'造成 {value} 點傷害'
                if card.get('drawBonus'):
                    drawn = self.draw(p,half(card['drawBonus']));effect += f'，抽 {drawn} 張牌'
                if card.get('healBonus'):
                    heal = half(card['healBonus']);p['hp'] = min(p['maxHp'],p['hp']+heal);effect += f'，自己恢復 {heal} 點生命'
            elif card_type == 'shield':
                value = half(card['value']+p['dexterity']+upgrade_bonus(card,p));p['shield'] += value;effect = f'獲得 {value} 點護盾'
            elif card_type == 'teamshield':
                value = half(card['value']+p['dexterity']+upgrade_bonus(card,p))
                for x in s['players']: x['shield'] += value
                effect = f'全隊各獲得 {value} 點護盾'
            elif card_type == 'heal':
                for x in s['players']: x['hp'] = min(x['maxHp'],x['hp']+value)
                effect = f'全隊各恢復 {value} 點生命'
            elif card_type == 'draw':
                value = self.draw(p,value);effect = f'抽到 {value} 張牌（手牌上限 8 張）'
            elif card_type == 'energy':
                p['energy'] += value;effect = f'獲得 {value} 點能量'
            elif card_type == 'weak':
                enemy['weak'] += value;effect = f'施加 {value} 輪虛弱，敵方攻擊降低 25%'
            elif card_type == 'vulnerable':
                enemy['vulnerable'] += value;effect = f'施加 {value} 輪易傷，全隊攻擊傷害提高 50%'
            elif card_type == 'power':
                p['armor'] += value;effect = f'能力生效：你的回合開始時，獲得 {p["armor"]} 點護盾'
            elif card_type == 'strength':
                p['strength'] += value;effect = f'能力：本場戰鬥攻擊傷害 +{value}'
            elif card_type == 'teamstrength':
                for x in s['players']: x['strength'] += value
                effect = f'能力：全隊本場戰鬥攻擊傷害各 +{value}'
            elif card_type == 'dexterity':
                p['dexterity'] += value;effect = f'能力：本場戰鬥防禦卡護盾 +{value}'
            elif card_type == 'poison':
                enemy['poison'] += value;enemy['poisonActor'] = actor;effect = f'施加 {value} 層毒素，敵人行動前造成持續傷害'
            elif card_type == 'fortify':
                p['fortify'] += value;effect = f'施加 {value} 輪壁壘，敵方攻擊後保留剩餘護盾'
            elif card_type == 'gift':
                s['players'][0 if len(s['players'])==1 else 1-actor]['nextEnergy'] += value;effect = '{}下次回合額外獲得 {} 點能量'.format('自己' if len(s['players'])==1 else '夥伴',value)
            elif card_type == 'recycle':
                recovered = 0
                while recovered < value and p['discard'] and len(p['hand']) < HAND_LIMIT:
                    p['hand'].append(p['discard'].pop());recovered += 1
                value = recovered;effect = f'從棄牌堆取回 {value} 張牌'
            elif card_type == 'momentum':
                p['drawPower'] += value;effect = f'能力生效：你的回合開始時，額外抽 {p["drawPower"]} 張牌'
            else: raise RuleError('未知卡牌效果')
            if correct and len(s['players']) == 2:
                key = f"{s['stage']}:{s['round']}"
                if p.get('linkedRound') != key:
                    p['linkedRound'] = key
                    if all(player.get('linkedRound') == key for player in s['players']):
                        for player in s['players']:
                            player['shield'] += 1
                        effect += '，雙核共鳴使全隊各獲得 1 點護盾'
            if card.get('exhaust'): effect += '；消耗（下場戰鬥恢復）'
            else: p['discard'].append(card_id)
            if len(s['players'])==1:effect=effect.replace('全隊各','自己').replace('全隊','自己')
            if retargeted:effect=f'原目標已倒下，改為對{enemy["name"]}發動；'+effect
            s['result'] = dict(eventId=s['eventSeq']+1,actor=actor,correct=correct,questionId=q['id'],difficulty=q['difficulty'],answer=q['answer'],choice=answer,explanation=q['explanation'],question={k:copy.deepcopy(q[k]) for k in ['id','topic','difficulty','kind','question','options']},value=value,bonus=bonus,cardId=card_id,effect=effect)
            s['result']['question']['unit']=q.get('unit','')
            s['resultsByPlayer'][actor]=copy.deepcopy(s['result']);s['pendingByPlayer'][actor]=None;s['pending']=None
            for e in s['enemies']:e['intent']=enemy_intent(e,s['round'])
            self.emit(dict(kind='card',actor=actor,targetId=enemy['id'],cardId=card_id,type=card_type,value=value,bonus=bonus,correct=correct,effect=effect,visualBefore=before,visualAfter=capture_visual(s)))
            self.log('{}{}，使用「{}」：{}。'.format(p['name'],'答對了' if correct else '答錯了',card['name'],effect))
            self.victory()
        elif kind == 'end':
            self.require_turn(actor)
            p['boundQuestions']=[];p['discard'].extend(p['hand']);p['hand']=[];s['ready'][actor]=True
            if all(s['ready']):self.enemy_phase()
        elif kind == 'shop':
            if s['phase'] != 'reward' or str(actor) in s['rewardPicks'] or str(actor) in s.get('purchases', {}):
                raise RuleError('本次交易已結束')
            service, item = action.get('service'), action.get('item')
            prices = {'remove': 15, 'upgrade': 25, 'buy': 30}
            if not isinstance(service, str) or service not in prices or prices[service] > s.get('allowance', 0):
                raise RuleError('可用金幣不足')
            if not isinstance(item, str) or item not in DATA['cards']:
                raise RuleError('請選擇有效卡牌')
            card = DATA['cards'][item]
            if service == 'buy':
                if item not in s['rewardChoices']:
                    raise RuleError('本次沒有這張卡牌')
                p['deck'].append(item)
            elif item not in p['deck']:
                raise RuleError('這張卡牌不在牌組內')
            elif service == 'remove':
                if len(p['deck']) <= 6 or (card['type']=='attack' and sum(DATA['cards'][i]['type']=='attack' for i in p['deck']) <= 1):
                    raise RuleError('至少保留六張牌與一張攻擊牌')
                p['deck'].remove(item)
            else:
                if card['type'] not in ('attack','shield','teamshield') or card['name'] in p.get('upgrades', []):
                    raise RuleError('這張牌無法再強化')
                p.setdefault('upgrades', []).append(card['name'])
            s['coins'] -= prices[service]
            s['purchases'][str(actor)] = dict(service=service, item=item)
        elif kind == 'reward':
            if s['phase']!='reward' or str(actor) in s['rewardPicks']: raise RuleError('目前無法選擇獎勵')
            card_id=action.get('cardId')
            route = action.get('route')
            if route is not None and route not in s.get('branches', []):
                raise RuleError('請重新選擇路線')
            if card_id != 'skip' and card_id not in s['rewardChoices']:raise RuleError('無效的獎勵')
            if route:
                s['votes'][str(actor)] = route
            if card_id != 'skip':
                p['deck'].append(card_id)
            s['rewardPicks'][str(actor)] = card_id
            if len(s['rewardPicks'])==len(s['players']):
                rest=s['enemy'].get('rest',8);s['stage']+=1;s.update(round=1,active=0,phase='battle',combo=0,result=None,ready=[False]*len(s['players']),pending=None,pendingByPlayer=[None]*len(s['players']),resultsByPlayer=[None]*len(s['players']));self.set_enemy()
                for x in s['players']:
                    x.update(**powers(),talentUsed=False,hp=min(x['maxHp'],x['hp']+rest),shield=0,energy=3,draw=random.sample(x['deck'],len(x['deck'])),hand=[],discard=[],exhausted=[])
                    self.draw(x,5)
                votes = s.get('votes', {})
                route = votes.get(str((s['stage']-1) % len(s['players']))) or next(iter(votes.values()), None)
                s['route'] = route
                s.setdefault('path', []).append(route)
                if route == 'market':
                    s['coins'] -= 30
                if route == 'elite':
                    leader = s['enemy']
                    leader['hp'] = leader['maxHp'] = (leader['hp'] * 6 + 4) // 5
                for player in s['players']:
                    player['boundQuestions'] = []
                    player['armor'] = s.get('relics', 0)
                    if route == 'spring':
                        player['hp'] = min(player['maxHp'], player['hp'] + 5)
                    elif route == 'market':
                        player['maxHp'] += 3
                        player['hp'] += 3
                    elif route == 'forge':
                        player['strength'] += 2
                    elif route == 'ward':
                        player['shield'] += 9
                    elif route == 'arcane':
                        player['energy'] += 1
                if route:
                    self.log('途經' + DATA['routes'][route][0])
                self.log(f'休息後每位隊員恢復 {rest} 點生命。第 {s["enemy"]["floor"]} 層 · 第 {s["enemy"]["encounter"]} 戰。')
        else:raise RuleError('無效的操作')
        s['revision']+=1
        if snapshot:
            return self.public()
