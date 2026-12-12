import {roleIds,makePlayer,makeFormation,partnerActor} from './party.js?v=20261213-routes1';
import {upgradeBonus,attackValue,questionDifficulty,HAND_LIMIT} from './rules.js?v=20261213-routes1';
import {captureVisual,enemyIntent,splitDamage} from './presentation-state.js?v=20261213-routes1';
import {questionPool,validAnswer,correctAnswer,useTalent} from './questions.js?v=lesson1';
export function createGame(data) {
  const shuffle=a=>{const result=[...a];for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}return result;};
  let state;
  const log=text=>{state.log.unshift(text);state.log=state.log.slice(0,30);};
  const emit=event=>{state.eventSeq=(state.eventSeq??0)+1;state.events.push({...event,id:state.eventSeq,stage:state.stage});state.events=state.events.slice(-128);};
  const formation=stage=>makeFormation(data,stage,state.mode,state.players.length).map(e=>({...e,intent:enemyIntent(e,1)}));
  const target=id=>state.enemies.find(e=>e.id===id&&e.hp>0);
  const damageEnemy=(e,value)=>{const blocked=Math.min(e.shield,value);e.shield-=blocked;e.hp=Math.max(0,e.hp-Math.max(0,value-blocked));};
  const freshPowers=()=>({armor:0,strength:0,dexterity:0,fortify:0,nextEnergy:0,drawPower:0});
  function draw(p,count){let drawn=0;while(drawn<count&&p.hand.length<HAND_LIMIT&&p.draw.length+p.discard.length){if(!p.draw.length){p.draw=shuffle(p.discard);p.discard=[];}p.hand.push(p.draw.pop());drawn++;}return drawn;}
  function start(mode='solo',selection){
    const roles=roleIds(data,mode,selection);
    state={version:1,features:6,mode,revision:0,ready:roles.map(()=>false),pendingByPlayer:roles.map(()=>null),resultsByPlayer:roles.map(()=>null),stage:0,round:1,active:0,phase:'battle',combo:0,coins:0,correct:0,total:0,pending:null,result:null,rewardChoices:[],rewardPicks:{},eventSeq:0,events:[],log:['第一層 · 苔光遺跡。四層遠征，現在開始。'],seen:[],history:[],players:roles.map((roleId,i)=>makePlayer(data,roleId,i,mode,shuffle))};state.enemies=formation(0);state.enemy=state.enemies[0];return state;
  }
  function check(actor,pending=false){if(state.phase!=='battle')throw Error('本場戰鬥已結束，卡牌未消耗');if(state.ready[actor])throw Error('你已結束本回合，請等待夥伴');if(state.pendingByPlayer[actor]&&!pending)throw Error('請先完成自己的題目');}
  function victory(){
    if(state.enemies.some(e=>e.hp>0))return false;
    state.pendingByPlayer=state.players.map(()=>null);state.pending=null;
    if(state.route==='elite')state.relics=(state.relics??0)+1;
    state.coins+=state.enemy.rewardCoins||30;
    if(state.stage===data.enemies.length-1){state.phase='won';log('第四層 Boss 倒下了！你們完成了四層遠征。');}
    else{
      state.phase='reward';state.rewardPicks={};
      const routes=Object.keys(data.routes).filter(id=>
        (id!=='market'||state.coins>=30)&&(id!=='elite'||state.stage<data.enemies.length-2));
      state.branches=shuffle(routes).slice(0,2);
      state.votes={};
      state.purchases={};
      state.allowance=Math.floor((state.coins-(state.branches.includes('market')?30:0))/state.players.length);
      const pool=Object.keys(data.cards).filter(id=>(data.cards[id].minFloor||1)<=state.enemy.floor);
      const attack=shuffle(pool.filter(id=>data.cards[id].type==='attack'))[0];
      const utility=shuffle(pool.filter(id=>data.cards[id].type!=='attack'))[0];
      state.rewardChoices=[attack,utility,shuffle(pool.filter(id=>id!==attack&&id!==utility))[0]];
      log(`${state.enemy.boss?'本層 Boss 擊破':'戰鬥勝利'}！每位隊員選擇一張新卡牌。`);
    }return true;
  }
  function enemyPhase(){
    for(const enemy of state.enemies){
      if(enemy.hp<=0)continue;
      if(enemy.poison){const before=captureVisual(state),value=Math.min(enemy.hp,enemy.poison);enemy.hp-=value;enemy.poison--;emit({kind:'status',type:'poison',targetId:enemy.id,value,actor:enemy.poisonActor,visualBefore:before,visualAfter:captureVisual(state)});if(victory())return;if(enemy.hp<=0)continue;}
      const move=enemyIntent(enemy,state.round),before=captureVisual(state);
      if(move.kind!=='attack'){
        if(move.kind==='guard')enemy.shield+=move.value;else enemy.charge+=move.value;
        emit({kind:'enemySupport',enemyId:enemy.id,type:move.kind,value:move.value,name:enemy.name,attackName:move.name,visualBefore:before,visualAfter:captureVisual(state)});log(`${enemy.name}：${move.name}。`);
      }else{
        const damage=move.damage,targets=move.target==='all'?state.players.map((_,i)=>i):[move.targetActor],hits=state.players.map(()=>({blocked:0,damage:0})),impacts=[];
        for(const part of splitDamage(damage,move.hits)){
          const strike=state.players.map((x,i)=>targets.includes(i)?{blocked:Math.min(x.shield,part),damage:Math.min(x.hp,Math.max(0,part-x.shield))}:{blocked:0,damage:0});
          state.players.forEach((x,i)=>{x.hp-=strike[i].damage;x.shield-=strike[i].blocked;hits[i].blocked+=strike[i].blocked;hits[i].damage+=strike[i].damage;});impacts.push({hits:strike,visualAfter:captureVisual(state)});
        }
        enemy.charge=0;emit({kind:'enemy',enemyId:enemy.id,targets,name:enemy.name,attackName:move.name,model:enemy.model,style:move.style,clip:move.clip,damage,hits,impacts,visualBefore:before,visualAfter:captureVisual(state)});log(`${enemy.name}使出「${move.name}」，造成 ${damage} 點攻擊傷害。`);
        if(state.players.some(x=>x.hp===0)){state.phase='lost';return;}
      }
    }
    const before=captureVisual(state);
    state.players.forEach(x=>{if(!x.fortify)x.shield=0;x.fortify=Math.max(0,x.fortify-1);});
    state.enemies.forEach(e=>{e.weak=Math.max(0,e.weak-1);e.vulnerable=Math.max(0,e.vulnerable-1);});
    state.round++;state.ready=state.players.map(()=>false);state.active=0;state.enemies.forEach(e=>e.intent=enemyIntent(e,state.round));
    emit({kind:'roundend',type:'expiry',visualBefore:before,visualAfter:captureVisual(state)});
    state.players.forEach((p,actor)=>{const before=captureVisual(state),gains={shield:p.armor,energy:p.nextEnergy,draw:p.drawPower};p.energy=3+p.nextEnergy;p.nextEnergy=0;p.shield+=p.armor;draw(p,Math.max(0,5-p.hand.length)+p.drawPower);if(Object.values(gains).some(Boolean))emit({kind:'turnstart',type:gains.shield?'power':gains.energy?'energy':'draw',actor,value:gains.shield||gains.energy||gains.draw,gains,visualBefore:before,visualAfter:captureVisual(state)});});
    log(state.mode==='coop'?'隊伍回合開始，兩位隊員可同時行動。':`輪到${state.players[0].name}行動。`);
  }
  function apply(actor,action){
    if(!Number.isInteger(actor)||actor<0||actor>=state.players.length)throw Error('無效的玩家');
    const p=state.players[actor];
    for(const key of ['stage','round'])if(key in action&&(!Number.isInteger(action[key])||action[key]!==state[key]))throw Error('操作已過期，請依目前回合重新操作');
    if(action.type==='prepare'){
      check(actor);const index=action.index;
      if(!Number.isInteger(index)||index<0||index>=p.hand.length)throw Error('找不到這張卡牌');
      const cardId=p.hand[index],card=data.cards[cardId];if(!card)throw Error('找不到這張卡牌');if(p.energy<card.cost)throw Error('能量不足，試試其他卡牌');
      if(action.cardId&&action.cardId!==cardId)throw Error('手牌已更新，請重新選牌');
      const enemy='targetId' in action?target(action.targetId):state.enemies.find(e=>e.hp>0);if(!enemy)throw Error('目標已被擊倒，請重新選擇');
      const difficulty=questionDifficulty(card,p,enemy);
      const pool=questionPool(data,state,card.topic,difficulty);
      const bound=p.boundQuestions??=[];
      if(!bound[index]&&!pool.length)throw Error('本趟遠征可用的未答題目已用完；不會重出已答題目，卡牌與能量未消耗。可在圖鑑複習，或展開新遠征。');
      const q=structuredClone(bound[index]?data.questions.find(q=>q.id===bound[index]):pool[Math.floor(Math.random()*pool.length)]);
      bound[index]=q.id;
      const pending={id:crypto.randomUUID(),actor,targetId:enemy.id,index,cardId,question:q,difficulty:q.difficulty,eliminated:[]};state.pendingByPlayer[actor]=pending;state.pending=pending;state.resultsByPlayer[actor]=null;state.result=null;
    }else if(action.type==='talent'){
      check(actor,true);useTalent(data,state,actor,action.pendingId);
    }else if(action.type==='cancel'){check(actor,true);const pending=state.pendingByPlayer[actor];if(action.pendingId&&action.pendingId!==pending?.id)throw Error('題目已更新');state.pendingByPlayer[actor]=null;state.pending=null;
    }else if(action.type==='answer'){
      check(actor,true);if(!state.pendingByPlayer[actor])throw Error('目前沒有待回答的題目');
      const pending=state.pendingByPlayer[actor];if(action.pendingId&&action.pendingId!==pending.id)throw Error('這份題目已失效，請使用目前的題目');
      if(p.hand[pending.index]!==pending.cardId)throw Error('手牌已更新');
      const enemy=target(pending.targetId)||state.enemies.find(e=>e.hp>0),retargeted=enemy.id!==pending.targetId;
      if(!validAnswer(pending.question,action.answer)||(pending.eliminated??[]).includes(action.answer))throw Error('請依題型填入有效答案');
      const {index,cardId,question:q}=pending,c=data.cards[cardId],correct=correctAnswer(q,action.answer);
      const before=captureVisual(state);const half=n=>correct?n:Math.floor(n*.5);let value=half(c.value),effect='';
      p.energy-=c.cost;p.hand.splice(index,1);p.boundQuestions?.splice(index,1);if(c.exhaust)p.exhausted.push(cardId);
      state.total++;if(correct)state.correct++;state.seen.push(q.id);state.history.unshift({id:q.id,actor,correct,choice:action.answer});state.combo=correct?state.combo+1:0;
      const bonus=correct&&state.combo%3===0?6:0;if(bonus){damageEnemy(enemy,bonus);log('✦ 連攜發動！額外造成 6 點傷害。');}
      switch(c.type){
        case 'attack':{
          // Halve the complete attack, including powers and shield scaling, on a wrong answer.
          value=half(attackValue(c,p,enemy));damageEnemy(enemy,value);effect=`造成 ${value} 點傷害`;
          if(c.drawBonus){const n=draw(p,half(c.drawBonus));effect+=`，抽 ${n} 張牌`;}
          if(c.healBonus){const n=half(c.healBonus);p.hp=Math.min(p.maxHp,p.hp+n);effect+=`，自己恢復 ${n} 點生命`;}break;
        }
        case 'shield':value=half(c.value+p.dexterity+upgradeBonus(c,p));p.shield+=value;effect=`獲得 ${value} 點護盾`;break;
        case 'teamshield':state.players.forEach(x=>x.shield+=half(c.value+p.dexterity+upgradeBonus(c,p)));value=half(c.value+p.dexterity+upgradeBonus(c,p));effect=`全隊各獲得 ${value} 點護盾`;break;
        case 'heal':state.players.forEach(x=>x.hp=Math.min(x.maxHp,x.hp+value));effect=`全隊各恢復 ${value} 點生命`;break;
        case 'draw':value=draw(p,value);effect=`抽到 ${value} 張牌（手牌上限 8 張）`;break;
        case 'energy':p.energy+=value;effect=`獲得 ${value} 點能量`;break;
        case 'weak':enemy.weak+=value;effect=`施加 ${value} 輪虛弱，敵方攻擊降低 25%`;break;
        case 'vulnerable':enemy.vulnerable+=value;effect=`施加 ${value} 輪易傷，全隊攻擊傷害提高 50%`;break;
        case 'power':p.armor+=value;effect=`能力生效：你的回合開始時，獲得 ${p.armor} 點護盾`;break;
        case 'strength':p.strength+=value;effect=`能力：本場戰鬥攻擊傷害 +${value}`;break;
        case 'teamstrength':state.players.forEach(x=>x.strength+=value);effect=`能力：全隊本場戰鬥攻擊傷害各 +${value}`;break;
        case 'dexterity':p.dexterity+=value;effect=`能力：本場戰鬥防禦卡護盾 +${value}`;break;
        case 'poison':enemy.poison+=value;enemy.poisonActor=actor;effect=`施加 ${value} 層毒素，敵人行動前造成持續傷害`;break;
        case 'fortify':p.fortify+=value;effect=`施加 ${value} 輪壁壘，敵方攻擊後保留剩餘護盾`;break;
        case 'gift':state.players[partnerActor(state,actor)].nextEnergy+=value;effect=`${state.players.length===1?'自己':'夥伴'}下次回合額外獲得 ${value} 點能量`;break;
        case 'recycle':{let n=0;while(n<value&&p.discard.length&&p.hand.length<HAND_LIMIT){p.hand.push(p.discard.pop());n++;}value=n;effect=`從棄牌堆取回 ${n} 張牌`;break;}
        case 'momentum':p.drawPower+=value;effect=`能力生效：你的回合開始時，額外抽 ${p.drawPower} 張牌`;break;
        default:throw Error('未知卡牌效果');
      }
      if(correct&&state.players.length===2){
        const key=state.stage+':'+state.round;
        if(p.linkedRound!==key){
          p.linkedRound=key;
          if(state.players.every(player=>player.linkedRound===key)){
            state.players.forEach(player=>player.shield++);
            effect+='，雙核共鳴使全隊各獲得 1 點護盾';
          }
        }
      }
      if(c.exhaust)effect+='；消耗（下場戰鬥恢復）';else p.discard.push(cardId);
      if(state.players.length===1)effect=effect.replaceAll('全隊各','自己').replaceAll('全隊','自己');
      if(retargeted)effect=`原目標已倒下，改為對${enemy.name}發動；`+effect;
      state.result={eventId:state.eventSeq+1,actor,correct,questionId:q.id,difficulty:q.difficulty,answer:q.answer,choice:action.answer,explanation:q.explanation,question:{id:q.id,topic:q.topic,difficulty:q.difficulty,kind:q.kind??'choice',unit:q.unit??'',question:q.question,options:[...q.options]},value,bonus,cardId,effect};state.resultsByPlayer[actor]=structuredClone(state.result);state.pendingByPlayer[actor]=null;state.pending=null;
      state.enemies.forEach(e=>e.intent=enemyIntent(e,state.round));
      emit({kind:'card',actor,targetId:enemy.id,cardId,type:c.type,value,bonus,correct,effect,visualBefore:before,visualAfter:captureVisual(state)});log(`${p.name} ${correct?'答對了':'答錯了'}，使用「${c.name}」：${effect}。`);victory();
    }else if(action.type==='end'){
      check(actor);p.boundQuestions=[];p.discard.push(...p.hand);p.hand=[];state.ready[actor]=true;
      if(state.ready.every(Boolean))enemyPhase();
    }else if(action.type==='shop'){
      if(state.phase!=='reward'||state.rewardPicks[actor]||state.purchases?.[actor])throw Error('本次交易已結束');
      const {item,service}=action,prices={remove:15,upgrade:25,buy:30};
      if(!Object.hasOwn(prices,service)||prices[service]>(state.allowance??0))throw Error('可用金幣不足');
      if(!Object.hasOwn(data.cards,item))throw Error('請選擇有效卡牌');
      const card=data.cards[item];
      if(service==='buy'){
        if(!state.rewardChoices.includes(item))throw Error('本次沒有這張卡牌');
        p.deck.push(item);
      }else if(!p.deck.includes(item))throw Error('這張卡牌不在牌組內');
      else if(service==='remove'){
        if(p.deck.length<=6||(card.type==='attack'&&p.deck.filter(id=>data.cards[id].type==='attack').length<=1))throw Error('至少保留六張牌與一張攻擊牌');
        p.deck.splice(p.deck.indexOf(item),1);
      }else{
        if(!['attack','shield','teamshield'].includes(card.type)||upgradeBonus(card,p))throw Error('這張牌無法再強化');
        (p.upgrades??=[]).push(card.name);
      }
      state.coins-=prices[service];
      state.purchases[actor]={service,item};
    }else if(action.type==='reward'){
      if(state.phase!=='reward'||state.rewardPicks[actor])throw Error('目前無法選擇獎勵');if(action.route&&!state.branches?.includes(action.route))throw Error('請重新選擇路線');
      if(action.cardId!=='skip'&&!state.rewardChoices.includes(action.cardId))throw Error('無效的獎勵');
      if(action.route)state.votes[actor]=action.route;
      if(action.cardId!=='skip')p.deck.push(action.cardId);
      state.rewardPicks[actor]=action.cardId;
      if(Object.keys(state.rewardPicks).length===state.players.length){
        const rest=state.enemy.rest||8;state.stage++;state.round=1;state.active=0;state.phase='battle';state.combo=0;state.result=null;state.pending=null;state.pendingByPlayer=state.players.map(()=>null);state.resultsByPlayer=state.players.map(()=>null);state.ready=state.players.map(()=>false);state.enemies=formation(state.stage);state.enemy=state.enemies[0];
        state.players.forEach(x=>{Object.assign(x,freshPowers(),{talentUsed:false,hp:Math.min(x.maxHp,x.hp+rest),shield:0,energy:3,draw:shuffle(x.deck),hand:[],discard:[],exhausted:[]});draw(x,5);});
        const votes=state.votes??{};
        const route=votes[(state.stage-1)%state.players.length]??Object.values(votes)[0]??null;
        state.route=route;
        (state.path??=[]).push(route);
        if(route==='market')state.coins-=30;
        if(route==='elite')state.enemy.hp=state.enemy.maxHp=Math.ceil(state.enemy.hp*1.2);
        for(const player of state.players){
          player.boundQuestions=[];
          player.armor=state.relics??0;
          if(route==='spring')player.hp=Math.min(player.maxHp,player.hp+5);
          if(route==='market'){player.maxHp+=3;player.hp+=3;}
          if(route==='forge')player.strength+=2;
          if(route==='ward')player.shield+=9;
          if(route==='arcane')player.energy+=1;
        }
        if(route)log('途經'+data.routes[route][0]);
        log(`休息後每位隊員恢復 ${rest} 點生命。第 ${state.enemy.floor} 層 · 第 ${state.enemy.encounter} 戰。`);
      }
    }else throw Error('無效的操作');state.revision++;return state;
  }
  function restore(saved){
    state=structuredClone(saved);state.events??=[];state.eventSeq??=0;state.revision??=0;
    if((state.features??0)<3)state.stage=Math.min(data.enemies.length-1,(state.stage||0)*3+2);
    if(!data.enemies[state.stage])throw Error('存檔關卡不存在');
    if((state.features??0)<5){
      const oldPlayers=state.players,chosen=oldPlayers[state.active??0]??oldPlayers[0],roleId=chosen.role==='星術師'?'mage':'knight',oldEnemies=state.enemies??[state.enemy];
      state.mode='solo';state.players=[{...makePlayer(data,roleId,0,'solo',shuffle),...chosen,seat:0,roleId,model:data.roles[roleId].model}];state.active=0;state.enemies=formation(state.stage);
      state.enemies.forEach((e,i)=>{const old=oldEnemies[i];if(old)e.hp=Math.max(0,Math.min(e.maxHp,Math.ceil(e.maxHp*old.hp/(old.maxHp||old.hp||1))));});
      state.ready=[false];state.pendingByPlayer=[null];state.resultsByPlayer=[null];state.pending=null;state.result=null;state.events=[];state.rewardPicks={};
    }
    if(state.mode!=='solo'||state.players.length!==1)throw Error('請透過房間重新連線');
    roleIds(data,'solo',state.players.map(p=>p.roleId));
    state.enemy=state.enemies[0];state.players.forEach(p=>{p.exhausted??=[];for(const [key,value] of Object.entries(freshPowers()))p[key]??=value;});
    if(!data.lesson?.repeat)state.seen=[...new Set([...(state.seen??[]),...(state.history??[]).map(h=>h.id)])];
    state.seen??=[];
    state.players.forEach(p=>p.talentUsed??=false);state.features=6;return state;
  }
  return {start,apply,get state(){return state;},restore};
}
