from answer_helpers import test_answer
"""Real simultaneous HTTP clients exercise the room lock and retry boundary."""
import copy,json,sys,tempfile,threading,unittest,uuid
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request,urlopen
sys.path.insert(0,str(Path(__file__).parents[1]/'server'))
from server import Handler,ROOMS
from accounts import Accounts
class RoomTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        cls.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        cls.server.accounts=Accounts(Path(cls.temp.name)/'accounts.sqlite3')
        cls.cookies=[]
        for username in ('room_tester_a','room_tester_b'):
            _, session=cls.server.accounts.authenticate({'username':username,'password':'fixture password for testing'},
                registering=True,address='test',previous_session='')
            cls.cookies.append('arcana-session='+session)
        cls.room_actors={}
        threading.Thread(target=cls.server.serve_forever,daemon=True).start();cls.base=f'http://127.0.0.1:{cls.server.server_port}'
    @classmethod
    def tearDownClass(cls):cls.server.shutdown();cls.server.server_close();cls.temp.cleanup()
    def api(self,path,body=None,token=None):
        actor=self.room_actors.get(token, int(path.endswith('/join')))
        headers={'Content-Type':'application/json','Cookie':self.cookies[actor]}
        if token:headers['Authorization']='Bearer '+token
        try:
            with urlopen(Request(self.base+path,data=json.dumps(body).encode() if body is not None else None,headers=headers),timeout=8) as r:
                result=json.load(r)
                if 'token' in result:self.room_actors[result['token']]=actor
                return r.status,result
        except HTTPError as e:return e.code,json.load(e)
    def setUp(self):
        _,self.a=self.api('/api/rooms',{});self.code=self.a['code'];_,self.b=self.api('/api/rooms/'+self.code+'/join',{});self.room=ROOMS[self.code];self.path=f'/api/rooms/{self.code}/action'
    def action(self,actor,**body):
        s=self.room.game.state;p=s['players'][actor];payload=dict(body,requestId=str(uuid.uuid4()),stage=s['stage'],round=s['round'])
        if body['type']=='prepare':payload.update(cardId=p['hand'][body['index']],targetId=body.get('targetId',s['enemy']['id']))
        if body['type'] in ['answer','cancel','talent']:payload['pendingId']=s['pendingByPlayer'][actor]['id']
        return payload
    def simultaneous(self,items):
        barrier=threading.Barrier(len(items))
        def send(item):barrier.wait();return self.api(self.path,item[1],item[0])
        with ThreadPoolExecutor(max_workers=len(items)) as ex:return list(ex.map(send,items))
    def test_parallel_prepare_answer_and_duplicate_retry(self):
        prepared=self.simultaneous([(self.a['token'],self.action(0,type='prepare',index=0)),(self.b['token'],self.action(1,type='prepare',index=0))])
        self.assertTrue(all(status==200 for status,_ in prepared));self.assertTrue(all(self.room.game.state['pendingByPlayer']))
        for _,r in prepared:
            for p in r['state']['pendingByPlayer']:
                if p:self.assertNotIn('answer',p['question'])
        actions=[self.action(i,type='answer',answer=test_answer(self.room.game.state['pendingByPlayer'][i]['question'])) for i in [0,1]]
        results=self.simultaneous([(self.a['token'],actions[0]),(self.b['token'],actions[1]),(self.a['token'],actions[0])])
        self.assertTrue(all(status==200 for status,_ in results));s=self.room.game.state
        self.assertEqual(s['total'],2);self.assertEqual([p['energy'] for p in s['players']],[2,2]);self.assertEqual(len([e for e in s['events'] if e['kind']=='card']),2)
        self.assertEqual(s['enemy']['hp'],25);self.assertEqual([e['id'] for e in s['events']],[1,2]);self.assertEqual(s['revision'],5)
        bad=dict(actions[0],answer='changed-payload');self.assertEqual(self.api(self.path,bad,self.a['token'])[0],400)
    def test_parallel_end_executes_one_enemy_phase_and_stale_end_fails(self):
        actions=[self.action(i,type='end') for i in [0,1]]
        results=self.simultaneous([(self.a['token'],actions[0]),(self.b['token'],actions[1]),(self.a['token'],actions[0])])
        self.assertTrue(all(status==200 for status,_ in results));s=self.room.game.state;self.assertEqual(s['round'],2)
        self.assertEqual(len([e for e in s['events'] if e['kind']=='enemy']),2)
        stale=dict(actions[1],requestId=str(uuid.uuid4()));self.assertEqual(self.api(self.path,stale,self.b['token'])[0],400);self.assertEqual(s['ready'],[False,False])
    def test_simultaneous_rewards_advance_exactly_one_stage(self):
        with self.room.lock:
            for e in self.room.game.state['enemies']:e['hp']=0
            self.room.game.victory()
        s=self.room.game.state;choice=s['rewardChoices'][0];a=self.action(0,type='reward',cardId=choice);b=self.action(1,type='reward',cardId=choice)
        replies=self.simultaneous([(self.a['token'],a),(self.b['token'],b),(self.b['token'],b)])
        self.assertTrue(all(code==200 for code,_ in replies));self.assertEqual(s['stage'],1);self.assertEqual([len(p['deck']) for p in s['players']],[11,11])
    def test_shared_shield_updates_do_not_overwrite_each_other(self):
        # Use the actual team-shield ID from the card catalogue.
        from engine import DATA
        card=next(id for id,c in DATA['cards'].items() if c['type']=='teamshield')
        with self.room.lock:
            for p in self.room.game.state['players']:p['hand']=[card]
        self.simultaneous([(self.a['token'],self.action(0,type='prepare',index=0)),(self.b['token'],self.action(1,type='prepare',index=0))])
        answers=[self.action(i,type='answer',answer=test_answer(self.room.game.state['pendingByPlayer'][i]['question'])) for i in [0,1]]
        replies=self.simultaneous([(self.a['token'],answers[0]),(self.b['token'],answers[1])])
        self.assertTrue(all(code==200 for code,_ in replies));value=DATA["cards"][card]['value']
        self.assertEqual([p['shield'] for p in self.room.game.state['players']],[value*2+1,value*2+1])
        fresh=dict(answers[0],requestId=str(uuid.uuid4()))
        self.assertEqual(self.api(self.path,fresh,self.a['token'])[0],400)
        self.assertEqual(self.room.game.state['total'],2)
    def test_simultaneous_talents_and_retry_consume_one_use_each(self):
        from engine import DATA
        self.api(self.path,self.action(0,type='prepare',index=0),self.a['token'])
        self.api(self.path,self.action(1,type='prepare',index=0),self.b['token'])
        with self.room.lock:
            self.room.game.state['pendingByPlayer'][0]['question']=copy.deepcopy(DATA['questions'][0])
        revision=self.room.game.state['revision']
        a=self.action(0,type='talent');b=self.action(1,type='talent')
        replies=self.simultaneous([(self.a['token'],a),(self.a['token'],a),(self.b['token'],b)])
        self.assertTrue(all(code==200 for code,_ in replies))
        s=self.room.game.state;self.assertEqual(s['revision'],revision+2)
        self.assertEqual([p['talentUsed'] for p in s['players']],[True,True])
        self.assertEqual(len(s['pendingByPlayer'][0]['eliminated']),1);self.assertIn('hint',s['pendingByPlayer'][1])
        self.assertEqual([p['energy'] for p in s['players']],[3,3])
        fresh=dict(a,requestId=str(uuid.uuid4()));before=copy.deepcopy(s)
        self.assertEqual(self.api(self.path,fresh,self.a['token'])[0],400);self.assertEqual(s,before)
    def test_reconnect_room_isolation_and_tokens(self):
        self.assertEqual(self.api(f'/api/rooms/{self.code}',token='wrong')[0],403)
        self.assertEqual(self.api(f'/api/rooms/{self.code}/join',{})[0],400)
        _,other=self.api('/api/rooms',{});self.assertNotEqual(other['code'],self.code)
        self.api(f'/api/rooms/{self.code}/leave',{},self.b['token']);self.assertEqual(self.api(self.path,self.action(0,type='end'),self.a['token'])[0],400)
        self.api(f'/api/rooms/{self.code}',token=self.b['token']);self.assertEqual(self.api(self.path,self.action(0,type='end'),self.a['token'])[0],200)
        self.assertEqual(other['state']['round'],1)

    def test_same_class_selection_and_invalid_choice_is_atomic(self):
        for role in ['knight','mage']:
            status,host=self.api('/api/rooms',dict(roleId=role,name='同職測試'))
            self.assertEqual(status,201);room=ROOMS[host['code']]
            before=copy.deepcopy(room.game.state)
            status,_=self.api('/api/rooms/'+host['code']+'/join',dict(roleId='invalid'))
            self.assertEqual(status,400);self.assertFalse(room.joined);self.assertEqual(room.game.state,before);self.assertEqual(len(room.tokens),1)
            status,guest=self.api('/api/rooms/'+host['code']+'/join',dict(roleId=role))
            self.assertEqual(status,200);players=guest['state']['players']
            self.assertEqual([p['roleId'] for p in players],[role,role]);self.assertEqual([p['seat'] for p in players],[0,1]);self.assertEqual(players[0]['deck'],players[1]['deck'])
            self.assertEqual([p['model'] for p in players],['Mage' if role=='mage' else 'Knight']*2)
            self.assertIsNot(players[0]['hand'],players[1]['hand'])
        status,_=self.api('/api/rooms',dict(roleId='__proto__'))
        self.assertEqual(status,400)

    def view(self, actor, opened, sequence, **context):
        state=self.room.game.state
        payload=dict(handOpen=opened,sequence=sequence,stage=state['stage'],round=state['round'])
        payload.update(context)
        return self.api(f'/api/rooms/{self.code}/view',payload,[self.a,self.b][actor]['token'])

    def test_presence_only_when_revision_and_events_match(self):
        _, full = self.view(0, False, 1)
        state = full['state']
        _, heartbeat = self.view(0, False, 2, revision=state['revision'], after=state['eventSeq'])
        self.assertEqual(set(heartbeat), {'revision', 'online', 'handViews'})
        _, update = self.view(0, True, 3, revision=state['revision'], after=state['eventSeq'])
        self.assertTrue(update['state']['handViews'][0])
        self.assertEqual(update['state']['events'], [])

    def test_independent_hand_views_and_out_of_order_messages(self):
        before=copy.deepcopy(self.room.game.state)
        with ThreadPoolExecutor(max_workers=2) as ex:
            replies=list(ex.map(lambda i:self.view(i,True,10),[0,1]))
        self.assertTrue(all(code==200 for code,_ in replies))
        self.assertEqual(self.room.public()['handViews'],[True,True])
        self.view(0,False,12)
        self.view(0,True,11)
        self.assertEqual(self.room.public()['handViews'],[False,True])
        after=copy.deepcopy(self.room.game.state)
        before.pop('revision');after.pop('revision')
        self.assertEqual(before,after,'Opening hands cannot consume energy, cards or change combat.')

    def test_hand_view_action_barrier_and_round_boundary(self):
        self.view(0,True,1);self.view(1,True,1)
        self.api(self.path,self.action(0,type='prepare',index=0),self.a['token'])
        answer=self.action(0,type='answer',answer=test_answer(self.room.game.state['pendingByPlayer'][0]['question']))
        answer['handViewSequence']=100
        with ThreadPoolExecutor(max_workers=2) as ex:
            replies=[ex.submit(self.api,self.path,answer,self.a['token']),ex.submit(self.view,0,True,99)]
            self.assertTrue(all(reply.result()[0]==200 for reply in replies))
        self.view(0,True,99)
        self.assertEqual(self.room.public()['handViews'],[False,True],'A delayed open must not undo casting.')
        old_round=self.room.game.state['round']
        for i in [0,1]:
            self.api(self.path,self.action(i,type='end'),[self.a,self.b][i]['token'])
        self.assertEqual(self.room.public()['handViews'],[False,False])
        self.view(0,True,200,round=old_round)
        self.assertEqual(self.room.public()['handViews'],[False,False])
        self.view(0,True,201)
        self.assertEqual(self.room.public()['handViews'],[True,False])

    def test_hand_view_expiry_leave_auth_and_validation(self):
        path=f'/api/rooms/{self.code}/view'
        self.assertEqual(self.api(path,dict(handOpen=True,stage=0,round=1,sequence=1),'wrong')[0],403)
        for invalid in [dict(handOpen='yes'),dict(sequence=True),dict(sequence=-1)]:
            payload=dict(handOpen=True,stage=0,round=1,sequence=1);payload.update(invalid)
            self.assertEqual(self.api(path,payload,self.a['token'])[0],400)
        self.view(0,True,5);self.room.hand_seen[0]-=9
        self.assertEqual(self.room.public()['handViews'],[False,False])
        self.view(0,True,6)
        self.assertTrue(self.room.public()['handViews'][0])
        self.api(f'/api/rooms/{self.code}/leave',{},self.a['token'])
        self.assertEqual(self.room.public()['handViews'],[False,False])
