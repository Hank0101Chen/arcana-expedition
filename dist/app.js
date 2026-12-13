import {cardDescription,makePlayer,makeFormation} from './party.js?v=20261213-routes1';
import {createEventQueue} from './event-queue.js?v=20261213-routes1';
import {createGame} from './game.js?v=lesson1';
import {updateMeter,updateShield,updateStatuses} from './vitals.js?v=20261213-routes1';
import {splitDamage,defeatedEnemies} from './presentation-state.js?v=20261213-routes1';
import {questionDifficulty,cardPreview,difficultyLabel,handWindow} from './rules.js?v=20261213-routes1';

import {questionKind,kindLabel,answerText} from './questions.js?v=lesson1';

const $=id=>document.getElementById(id);
const icon=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const readStorage=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const saveStorage=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
const readRoom=()=>{try{return JSON.parse(sessionStorage.getItem('arcana-room'));}catch{return null;}};
const saveRoom=value=>{try{sessionStorage.setItem('arcana-room',JSON.stringify(value));}catch{}};
const clearRoom=()=>{try{sessionStorage.removeItem('arcana-room');}catch{}};
const data=await fetch('./data.json?v=lesson1',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('題庫載入失敗，請重新整理');return r.json();});
const lessonSuffix=data.lesson?'-'+data.lesson.id:'';
const saveKey='arcana-save'+lessonSuffix;
const subjects=[...new Set(data.questions.map(q=>q.topic))];
const repeatNotice=data.lesson?.repeat?'可用新題用完後，優先複習答題次數較少的題目。':'本趟遠征不重出已答題目。';
const game=createGame(data);const saved=readStorage(saveKey);let state;
try{state=saved?.version===1&&saved.players?.length>=1?game.restore(saved):game.start();if(!data.enemies[state.stage])state=game.start();}catch{state=game.start();}
let setupOpen=true,hasActiveRun=false;const preferences=readStorage('arcana-preferences')??{};
const setup={mode:preferences.mode==='coop'?'coop':'solo',roleId:Object.hasOwn(data.roles,preferences.roleId)?preferences.roleId:'knight',name:'',code:''};
let remote=null,serverAvailable=false,serverOutdated=false,scene=null,busy=false,modalType=null,previousFocus=null,lastStage=state.stage,pollFailures=0;
let account=null,authMode='login',authBusy=false;
const authDialog=$('auth-dialog');
const canSendPassword=location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const ownRoom=()=>{
  const stored=readRoom();
  return stored&&account&&stored.username===account.username?stored:null;
};
const settings={sound:false,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,...readStorage('arcana-settings')};
document.body.classList.toggle('no-motion',!settings.motion);
const typeLabels={attack:'攻擊',shield:'防禦',teamshield:'協作',heal:'恢復',draw:'技巧',energy:'技巧',weak:'削弱',vulnerable:'戰術',power:'能力',strength:'能力',teamstrength:'協作能力',dexterity:'能力',poison:'削弱',fortify:'戰術',gift:'協作',recycle:'技巧',momentum:'能力'};
const shownResults=new Set(state.resultsByPlayer?.filter(Boolean).map(r=>r.eventId)??[]);
let lastPresentedEvent=state.eventSeq??0,presentation=null,visualFrame=null;
let toastTimeout;
function toast(text){$('toast').textContent=text;$('toast').classList.add('visible');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').classList.remove('visible'),3500);}
let audio;
function playSound(success=true){if(!settings.sound)return;try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume();[0,.12,.24].forEach((delay,i)=>{const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.value=(success?[392,493.88,587.33]:[293.66,261.63,220])[i];gain.gain.setValueAtTime(0,audio.currentTime+delay);gain.gain.linearRampToValueAtTime(.05,audio.currentTime+delay+.02);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+delay+.5);osc.connect(gain).connect(audio.destination);osc.start(audio.currentTime+delay);osc.stop(audio.currentTime+delay+.6);});}catch{}}
function updateSound(){$('sound-state').textContent=settings.sound?'開':'關';$('sound-toggle').setAttribute('aria-label',settings.sound?'關閉音效':'開啟音效');$('sound-toggle').title=settings.sound?'關閉音效':'開啟音效';saveStorage('arcana-settings',settings);}
function openModal(type,html,wide=false){const scroll=type==='question'&&modalType==='question'?$('modal').scrollTop:0;if($('modal-backdrop').hidden)previousFocus=document.activeElement;modalType=type;$('modal-backdrop').dataset.view=type;document.body.classList.toggle('has-question',type==='question');$('modal').className=`modal${wide?' wide':''}`;$('modal').innerHTML=html;$('modal-backdrop').hidden=false;document.body.style.overflow='hidden';$('modal').focus({preventScroll:true});$('modal').scrollTop=scroll;}
function closeModal(){modalType=null;document.body.classList.remove('has-question');$('modal-backdrop').hidden=true;document.body.style.overflow='';if(previousFocus?.isConnected)previousFocus.focus();}
const closeButton=()=>`<button class="modal-close" data-close aria-label="關閉">${icon('close')}</button>`;
const actor=()=>remote?.player??state.active;
const myPending=()=>state.pendingByPlayer?.[actor()]??null;
const myResult=()=>state.resultsByPlayer?.[actor()]??null;
const isMyTurn=()=>!setupOpen&&state.phase==='battle'&&!state.ready?.[actor()];
const inputLocked=()=>busy||handDrawing||!!presentation||eventQueue.busy;
let handOpen=false,handDrawing=false,handDrawTimer,handContext='';
const desiredHandOpen=()=>handOpen&&!setupOpen&&state.phase==='battle'&&!state.ready[actor()]&&state.players[actor()].hp>0;
let selectedEnemyId=null;
const selectedEnemy=()=>state.enemies.find(e=>e.id===selectedEnemyId&&e.hp>0)||state.enemies.find(e=>e.hp>0)||state.enemies[0];
let renderedHand='',handPage=0,handOwner='',libraryLevel=0,libraryTopic='全部',libraryMissed=false;
const statusTooltip=$('status-tooltip');let statusTarget=null;
function statusBadge(symbol,name,value,description,kind=''){
  return `<button type="button" class="status-icon ${kind}" data-status-name="${name}" data-tooltip="${escapeHTML(description)}" aria-label="${name} ${value}，${escapeHTML(description)}">${icon(symbol)}<b>${value}</b></button>`;
}
function statuses(unit,enemy=false){
  if(enemy)return [unit.weak?statusBadge('weak','虛弱',unit.weak,'攻擊傷害降低 25%。每次敵方階段結束後減少 1 輪。','weak'):'',unit.vulnerable?statusBadge('target','易傷',unit.vulnerable,'受到卡牌攻擊的傷害提高 50%。每次敵方階段結束後減少 1 輪。','vulnerable'):'',unit.poison?statusBadge('poison','毒素',unit.poison,`敵方行動前造成 ${unit.poison} 點傷害，再減少 1 層。若毒素擊敗敵人，敵方不會攻擊。`,'poison'):''].join('');
  return [unit.roleId?statusBadge(data.roles[unit.roleId].talent.icon,data.roles[unit.roleId].talent.name,unit.talentUsed?'✓':'1',data.roles[unit.roleId].talent.description+(unit.talentUsed?' 本場已使用，下場戰鬥恢復。':' 可在答題畫面使用。'),'talent'):'',unit.strength?statusBadge('sword','力量',unit.strength,'每張攻擊卡增加此數值的傷害，持續本場戰鬥。','strength'):'',unit.dexterity?statusBadge('target','靈巧',unit.dexterity,'自己的防禦與全隊護盾卡增加此數值的護盾，持續本場戰鬥。','dexterity'):'',unit.armor?statusBadge('shield','持續防線',unit.armor,'隊伍下一回合開始時獲得此數值的護盾，持續本場戰鬥。','power'):'',unit.fortify?statusBadge('lock','壁壘',unit.fortify,'敵方階段結束後保留未用完的護盾。每次敵方階段結束後減少 1 輪。','fortify'):'',unit.nextEnergy?statusBadge('spark','能量接力',unit.nextEnergy,'下次隊伍回合開始時，獲得額外能量。觸發後清除。','energy'):'',unit.drawPower?statusBadge('cards','靈感不竭',unit.drawPower,'自己每回合先補到 5 張，再額外抽此數值的牌，手牌上限 8 張。持續本場戰鬥。','draw'):''].join('');
}
function cardHTML(id,index,reward=false,fanIndex=index,fanTotal=state.players[actor()].hand.length){
  const c=data.cards[id],p=state.players[actor()],tier=reward?c.difficulty:questionDifficulty(c,p,selectedEnemy()),preview=cardPreview(c,p,selectedEnemy(),{base:reward});
  const copy=cardDescription({...c,description:preview.description},state),richCopy=preview.changed?escapeHTML(copy).replace(`${preview.value} 點`, `<strong class="card-value value-${preview.direction}" title="基礎 ${c.value}，依目前狀態計算">${preview.value}</strong> 點`):escapeHTML(copy);
  return `<button style="--card-index:${fanIndex+1};--card-angle:${reward?0:(fanIndex-(fanTotal-1)/2)*2}deg;--card-lift:${reward?0:Math.abs(fanIndex-(fanTotal-1)/2)*3}px" class="card ${myPending()?.index===index&&!reward?'is-selected':''} ${c.type} ${c.rarity==='稀有'?'rarity-rare':''}" data-topic="${c.topic}" ${reward?`data-reward="${id}"`:`data-card="${index}"`} ${!reward&&(!isMyTurn()||inputLocked()||!!myPending()||state.phase!=='battle'||p.energy<c.cost)?'disabled':''} aria-label="第 ${index+1} 張，${c.name}，${c.cost} 能量，${escapeHTML(copy)} ${c.topic}${difficultyLabel(tier)}題"><div class="card-face"><div class="card-top"><span class="card-cost"><span>${c.cost}</span></span><span class="card-topic">${c.topic}</span></div><div class="card-art ${c.type}"><i class="art-circle"></i>${icon(c.icon)}<span class="difficulty-badge level-${tier}">${difficultyLabel(tier)}題</span></div><h3 class="card-name">${c.name}</h3><span class="card-kind">${typeLabels[c.type]} · ${c.exhaust?'消耗':c.rarity}</span><p class="card-description">${richCopy}</p><p class="card-flavor">${c.flavor}</p></div></button>`;
}
function renderEnemies(visual){
  if(!selectedEnemyId||!state.enemies.some(e=>e.id===selectedEnemyId&&e.hp>0))selectedEnemyId=selectedEnemy().id;
  const host=$('enemy-hud');
  if(host.dataset.stage!==String(state.stage)){host.dataset.stage=state.stage;host.innerHTML=state.enemies.map((e,i)=>`<div class="enemy-label" data-enemy-plate="${i}" data-unit-slot="${i+2}" data-enemy-target="${e.id}" role="group" aria-label="${escapeHTML(e.name)}，點擊血條可選為目標"><button class="enemy-select" data-enemy-target="${e.id}"><span class="target-mark" aria-hidden="true">▼</span><strong>${escapeHTML(e.name)}</strong></button><div class="enemy-health"></div><div class="enemy-health enemy-shield"></div><div class="status-icons enemy-statuses"></div></div><button class="enemy-intent enemy-intent-anchor" data-enemy-intent="${i}" data-enemy-target="${e.id}"><span class="intent-emblem"></span><b class="intent-value"></b></button>`).join('');}
  state.enemies.forEach((e,i)=>{const unit={...e,...visual.enemies?.[i]},plate=host.querySelector(`[data-enemy-plate="${i}"]`),node=host.querySelector(`[data-enemy-intent="${i}"]`),intent=unit.intent;
    const dying=unit.hp<=0&&presentation&&defeatedEnemies(presentation).includes(e.id);plate.hidden=unit.hp<=0&&!dying;plate.dataset.defeating=String(!!dying);node.hidden=unit.hp<=0;plate.classList.toggle('is-target',e.id===selectedEnemyId);plate.querySelector('.enemy-select').setAttribute('aria-pressed',String(e.id===selectedEnemyId));plate.querySelector('.enemy-select').setAttribute('aria-label',`${e.name}${e.id===selectedEnemyId?'，目前目標':'，點擊選為目標'}`);
    updateMeter(plate.querySelector('.enemy-health'),unit.hp,unit.maxHp,{label:`${e.name}的生命`,motion:settings.motion});updateShield(plate.querySelector('.enemy-shield'),unit.shield,{enemy:true,label:`${e.name}的護盾`,motion:settings.motion});updateStatuses(plate.querySelector('.enemy-statuses'),statuses(unit,true)+(intent?.pressure?statusBadge('sword','持久戰強化',intent.pressure,'單人第 5 回合起，敵人的攻擊逐回合提高，最高增加 8 點。盡早擊破敵人可減輕壓力。','strength'):'')+(unit.charge?statusBadge('spark','蓄力',unit.charge,'下次攻擊增加此數值的傷害，攻擊後清除。','strength'):''),settings.motion);
    node.querySelector('.intent-emblem').innerHTML=icon(intent.kind==='attack'?'sword':intent.kind==='guard'?'shield':'spark');node.querySelector('b').textContent=intent.kind==='attack'?splitDamage(intent.damage,intent.hits).join('+'):`+${intent.value}`;
    const target=intent.target==='all'?(state.players.length===1?'你':'全隊'):`${state.players.length>1?`${intent.targetActor+1}P · `:''}${state.players[intent.targetActor??0].name}`;
    if(intent.kind==='attack'&&state.players.length===2)node.querySelector('b').textContent+=' · '+(intent.target==='all'?'全隊':(intent.targetActor+1)+'P');
    node.title=`${e.name}：週期 ${intent.cycleStep}/${intent.cycleLength}。${intent.pressure?`持久戰強化：攻擊 +${intent.pressure}。`:''}${intent.kind==='attack'?`${intent.name}，攻擊${target}，共 ${intent.damage} 點傷害。`:intent.kind==='guard'?`獲得 ${intent.value} 點護盾。`:`下次攻擊傷害增加 ${intent.value} 點。`} 點擊可選為目標。`;
    node.dataset.intent=intent.kind;node.dataset.statusName=`敵方意圖 · ${{attack:'攻擊',guard:'防禦',charge:'蓄力'}[intent.kind]??'行動'}`;node.dataset.tooltip=node.title;node.setAttribute('aria-label',node.title);
  });
}
function setHandOpen(value){
  if(value&&(!isMyTurn()||inputLocked()||myPending()))return;
  handOpen=value;clearTimeout(handDrawTimer);handDrawing=value;
  document.body.classList.toggle('hand-open',value);document.body.classList.toggle('hand-opening',value);
  render();
  if(remote)pollRoom();
  if(value){
    requestAnimationFrame(()=>{
      const origin=scene?.getHandAnchor()??{x:innerWidth*.3,y:innerHeight*.65};
      document.querySelectorAll('#hand .card').forEach((card,i)=>{const r=card.getBoundingClientRect();card.style.setProperty('--deal-x',`${origin.x-r.left-r.width/2}px`);card.style.setProperty('--deal-y',`${origin.y-r.top-r.height/2}px`);card.style.setProperty('--deal-delay',`${i*.016}s`);});
    });
    handDrawTimer=setTimeout(()=>{handDrawing=false;document.body.classList.remove('hand-opening');render();},settings.motion?380:0);
  }
}
function render(){
  $('status-tooltip').hidden=true;
  const p=state.players[actor()],battle=state.phase==='battle';
  const context=`${state.stage}:${state.round}:${actor()}`;
  if(context!==handContext||!battle||setupOpen){handContext=context;handOpen=false;handDrawing=false;clearTimeout(handDrawTimer);document.body.classList.remove('hand-open','hand-opening');}
  document.body.classList.toggle('hand-view',handOpen&&!presentation&&!setupOpen);
  $('hand-section').hidden=!handOpen||!battle||!isMyTurn()||!!presentation;
  $('hand-prompt').hidden=setupOpen||!battle||!isMyTurn()||!!presentation||handOpen;
  $('open-hand').disabled=inputLocked()||!!myPending();
  $('open-hand').setAttribute('aria-label',`點擊${p.name}，展開全部 ${p.hand.length} 張手牌`);
  $('hand-close').disabled=busy||!!myPending();
  document.querySelectorAll('.character-label').forEach((label,i)=>label.classList.toggle('is-hand-owner',i===actor()));
  scene?.setHandView(handOpen&&!presentation&&!setupOpen,actor());
  $('hand-section').setAttribute('aria-label',`${p.name}的手牌，固定於畫面下方中央`);
  $('waiting-turn').hidden=battle&&isMyTurn()&&!presentation;
  $('waiting-label').textContent=presentation?presentation.kind==='enemy'?'敵方行動':presentation.kind==='status'?'毒素結算':'卡牌施放中':state.phase==='lobby'?'等待夥伴加入':state.phase==='reward'?'戰鬥勝利 · 選擇獎勵':state.phase==='won'?'遠征完成':state.phase==='lost'?'遠征結束':state.ready[actor()]?'已結束回合 · 等待夥伴':`等待${p.name}行動`;
  $('turn-order-actors').innerHTML=[...state.players.map((player,index)=>`<span class="order-token ${!state.ready[index]&&!presentation?'active':''}" title="${index+1}P · ${escapeHTML(player.name)} · ${player.role}">${icon(data.roles[player.roleId].icon)}</span>`).join('<span class="order-arrow">＋</span>'),'<span class="order-arrow">›</span>',`<span class="order-token enemy ${presentation?.kind?.startsWith('enemy')?'active':''}" title="敵方編隊">${icon('sword')}</span>`].join('');
  const visual=visualFrame??state,enemy={...state.enemy,...visual.enemy};
  const incoming=state.enemies.reduce((sum,e)=>sum+(e.hp>0&&e.intent.kind==='attack'&&(e.intent.target==='all'||e.intent.targetActor===actor())?e.intent.damage:0),0);
  $('end-turn').title=`預計受到 ${incoming} 點攻擊，護盾抵擋後扣 ${Math.max(0,incoming-p.shield)} 點生命`;
  $('chapter-name').textContent=state.enemy.chapter;$('area-name').textContent=state.enemy.area;$('round').textContent=String(state.round).padStart(2,'0');
  renderEnemies(visual);
  $('floor-label').textContent=`第 ${state.enemy.floor} 層`;$('encounter-label').textContent=`第 ${state.enemy.floor} 層 / 4 · 第 ${state.enemy.encounter} 戰 / 3 · ${state.enemy.boss?'本層 BOSS':'一般遭遇'}`;$('coins').textContent=state.coins;
  $('route').innerHTML=data.floors.map((floor,i)=>`${i?'<span class="route-line"></span>':''}<button class="route-node route-floor ${floor.id===state.enemy.floor?'current':''} ${floor.id<state.enemy.floor?'done':''}" data-floor="${floor.id}" title="第 ${floor.id} 層 · ${floor.name}" aria-label="第 ${floor.id} 層 ${floor.name}，三場戰鬥${floor.id===state.enemy.floor?'，目前位於此層':''}"><span>${floor.id<state.enemy.floor?'✓':`${floor.id}F`}</span><small>${[0,1,2].map(j=>`<i class="${(i*3+j)<state.stage?'done':i*3+j===state.stage?'current':''}"></i>`).join('')}</small></button>`).join('');
  const partyKey=state.players.map(p=>p.roleId).join(':');if($('party-members').dataset.party!==partyKey){$('party-members').dataset.party=partyKey;$('party-members').replaceChildren();}
  if(!$('party-members').children.length)$('party-members').innerHTML=state.players.map((x,i)=>`<div class="party-member" data-member="${i}"><div class="portrait ${x.roleId==='mage'?'mage':''}">${icon(data.roles[x.roleId].icon)}</div><div class="member-info"><div class="member-heading"><strong></strong><small>${x.role}</small><span class="you-badge">你</span></div><div class="member-hp">${icon('heart')}<div class="hp-bar"></div></div><div class="member-shield"><div class="hp-bar shield-bar"></div></div><div class="member-status"><span class="member-turn"></span><div class="status-icons"></div></div></div></div>`).join('');
  document.querySelector('.mage-label').hidden=state.players.length<2||state.phase==='lobby';
  state.players.forEach((player,index)=>{
    const playerLabel=`${state.players.length>1?`${index+1}P · `:''}${player.name}`;
    const v={...player,...visual.players[index]},label=document.querySelector(index?'.mage-label':'.knight-label'),member=document.querySelector(`[data-member="${index}"]`);
    label.querySelector('span:nth-child(2)').textContent=`${state.players.length>1?`${index+1}P · `:''}${player.name}`;label.querySelector('small').textContent=player.role;label.querySelector('.character-dot').classList.toggle('purple',player.roleId==='mage');
    label.classList.toggle('active',battle&&(!state.ready[index]&&(state.mode==='coop'||state.active===index))&&!presentation);
    const unit=$(index?'mage-vitals':'knight-vitals');
    if(!unit.children.length)unit.innerHTML='<div class="unit-health"></div><div class="unit-health unit-shield"></div><div class="status-icons unit-statuses"></div>';
    member.querySelector('strong').textContent=player.name;member.querySelector('.you-badge').hidden=index!==actor();
    for(const target of [unit.querySelector('.unit-health'),member.querySelector('.member-hp .hp-bar')])updateMeter(target,v.hp,v.maxHp,{label:`${playerLabel}的生命`,motion:settings.motion});
    for(const target of [unit.querySelector('.unit-shield'),member.querySelector('.shield-bar')])updateShield(target,v.shield,{label:`${playerLabel}的護盾`,motion:settings.motion});
    for(const target of [unit.querySelector('.status-icons'),member.querySelector('.status-icons')])updateStatuses(target,statuses({...v,talentUsed:player.talentUsed,roleId:player.roleId}),settings.motion);
    const turn=member.querySelector('.member-turn'),offline=remote&&state.online&&!state.online[index];turn.className=`member-turn ${offline?'status-offline':(!state.ready[index]&&(state.mode==='coop'||state.active===index))?'status-active':''}`;
    turn.textContent=offline?'暫時離線':state.phase==='lobby'?(index===0?'等待夥伴加入':'尚未加入'):(!state.ready[index]&&(state.mode==='coop'||state.active===index))&&battle?'✦ 正在行動':'· 準備就緒';
  });
  const combo=state.combo%3;$('combo-count').textContent=`${combo} / 3`;$('combo-track').innerHTML=[0,1,2].map(i=>`<i class="${i<combo?'filled':''}"></i>`).join('');
  $('battle-log').innerHTML=state.log.slice(0,8).map(text=>`<div class="log-entry">${escapeHTML(text)}</div>`).join('');
  const displayedEnergy=visual.players[actor()].energy;const energy=$('energy');if(energy.textContent!==String(displayedEnergy)){energy.textContent=displayedEnergy;energy.classList.remove('number-pulse');void energy.offsetWidth;energy.classList.add('number-pulse');}energy.closest('.energy-orb').setAttribute('aria-label',`目前能量 ${displayedEnergy} / 3`);$('deck-count').textContent=p.deck.length;$('draw-count').textContent=p.draw.length;$('discard-count').textContent=p.discard.length;
  const owner=`${state.stage}:${actor()}`;if(owner!==handOwner){handOwner=owner;handPage=0;}
  const window={start:0,end:p.hand.length,page:0,pages:1};handPage=0;
  $('hand-count').textContent=`${p.hand.length} / 8 張手牌`;$('hand-page-label').textContent=`${window.page+1} / ${window.pages} 頁`;
  $('hand-prev').disabled=window.page===0;$('hand-next').disabled=window.page===window.pages-1;
  const nextHand=p.hand.length?p.hand.slice(window.start,window.end).map((id,i)=>cardHTML(id,i+window.start,false,i,window.end-window.start)).join(''):'<div class="empty-hand">手牌已用完。<br>結束自己的回合，準備迎接敵方行動。</div>';
  if(nextHand!==renderedHand){$('hand').innerHTML=nextHand;renderedHand=nextHand;}
  if(handOpen){const count=p.hand.length,width=$('hand').querySelector('.card')?.offsetWidth??160,space=$('hand').clientWidth;const overlap=Math.max(18,Math.min(width-28,(count*width-space)/Math.max(1,count-1)));$('hand').style.setProperty('--card-overlap',`${overlap}px`);}
  $('end-turn').disabled=inputLocked()||!battle||!isMyTurn()||!!myPending()||!!(remote&&state.online?.some(x=>!x));$('end-turn').firstChild.textContent=state.ready[actor()]?'已準備完成 ':remote?'結束我的回合 ':'結束回合 ';$('next-turn').textContent=battle&&!state.ready[actor()]&&incoming>0?`預計受擊 ${incoming} · 扣血 ${Math.max(0,incoming-p.shield)}`:remote?`${state.ready.filter(Boolean).length} / 2 人結束 · 兩人完成後敵方行動`:'接下來：敵方行動';
  $('battle-status').textContent=presentation?.kind==='enemy'?'敵方正在攻擊':presentation?'卡牌施放中':({battle:remote&&state.online?.some(x=>!x)?'等待夥伴重新連線':'冒險進行中',lobby:'等待第二位冒險者',reward:'戰鬥勝利 · 選擇獎勵',won:'遠征成功 · 知識之光',lost:'遠征結束 · 再次出發'})[state.phase];
  $('connection-pill').innerHTML=`<i></i> ${remote?pollFailures?'正在重新連線':`房間 ${escapeHTML(remote.code)}`:'單人遠征'}`;
  scene?.update({...state,active:actor(),handViews:state.players.map((_,i)=>i===actor()?desiredHandOpen():!!state.handViews?.[i]),selectedEnemyId:selectedEnemy().id,players:state.players.map((p,i)=>({...p,...visual.players[i]})),enemies:state.enemies.map((e,i)=>({...e,...visual.enemies?.[i]})),enemy});if(!remote&&!setupOpen)saveStorage(saveKey,state);
  if(statusTarget?.isConnected&&(statusTarget.matches(':hover')||document.activeElement===statusTarget))showStatus(statusTarget);
}
let questionDraft={id:null,order:[],numeric:''};
function questionModal(){
  const pending=myPending();if(!pending||!isMyTurn())return;
  const c=data.cards[pending.cardId],q=pending.question,p=state.players[actor()],talent=data.roles[p.roleId].talent,kind=questionKind(q);
  if(questionDraft.id!==pending.id)questionDraft={id:pending.id,order:[],numeric:''};
  const supported=p.roleId!=='knight'||kind==='choice'&&q.options.length>=3,used=p.talentUsed;
  let inputs;
  if(kind==='numeric')inputs=`<form id="numeric-answer-form" class="numeric-answer"><label for="numeric-answer">你的答案 <small>僅填數字${q.unit?`，單位：${escapeHTML(q.unit)}`:''}；可用小數，不需輸入計算式。</small></label><div><input id="numeric-answer" name="answer" type="text" inputmode="decimal" maxlength="32" autocomplete="off" value="${escapeHTML(questionDraft.numeric)}" placeholder="輸入數值" required><span>${escapeHTML(q.unit??'')}</span><button class="primary-button" type="submit">確認答案 ${icon('arrow')}</button></div></form>`;
  else if(kind==='order')inputs=`<div class="order-answer"><p>依正確順序點選下方項目。再點已選項可撤回，或清空重排。</p><ol class="order-selected">${questionDraft.order.map((n,i)=>`<li><button data-order-remove="${i}"><b>${i+1}</b>${escapeHTML(q.options[n])}<span>撤回 ×</span></button></li>`).join('')||'<li class="order-empty">尚未排列</li>'}</ol><div class="order-pool">${q.options.map((o,i)=>`<button data-order-add="${i}" ${questionDraft.order.includes(i)?'disabled':''}>${escapeHTML(o)}</button>`).join('')}</div><div class="order-actions"><button class="text-button" data-order-clear>清空重排</button><button class="primary-button" data-submit-order ${questionDraft.order.length!==q.options.length?'disabled':''}>確認順序 ${icon('arrow')}</button></div></div>`;
  else inputs=`<div class="answer-options">${q.options.map((o,i)=>`<button class="answer-option ${(pending.eliminated??[]).includes(i)?'eliminated':''}" data-answer="${i}" ${(pending.eliminated??[]).includes(i)?'disabled':''}><span class="option-letter">${'ABCD'[i]}</span><span>${escapeHTML(o)}</span>${(pending.eliminated??[]).includes(i)?'<small>已排除</small>':''}</button>`).join('')}</div>`;
  openModal('question',`${closeButton()}<div class="modal-eyebrow">KNOWLEDGE IS YOUR POWER</div><h2 id="modal-title">以知識，喚醒卡牌。</h2><div class="question-meta"><span>${escapeHTML(q.topic)}</span><span class="question-level level-${q.difficulty}">${difficultyLabel(q.difficulty)} · ${kindLabel(q)}</span><span>${c.name} · ${c.cost} 能量</span></div>${q.topic!==c.topic?'<p class="question-subject-note">這張牌所屬科目的可用題目已答完，改抽其他科目；難度維持或提高。</p>':''}<p class="question-title">${escapeHTML(q.question)}</p>${inputs}<div class="talent-panel"><div>${icon(talent.icon)}<span><b>${talent.name}</b><small>${used?'本場已使用，下場戰鬥恢復':supported?talent.description:'適用於至少三個選項的單選題，本題保留次數。'}</small></span></div><button class="secondary-button" data-use-talent ${used||!supported?'disabled':''}>${used?'已使用':'使用天生技 · 1 次'}</button></div>${pending.hint?`<aside class="question-hint"><b>星光提示</b><p>${escapeHTML(pending.hint)}</p></aside>`:''}<p class="question-footer"><span>${repeatNotice}沒有時間限制。</span><button data-cancel-question>暫不出牌</button></p>`);
}
function solutionHTML(q){return `<p>${escapeHTML(q.explanation)}</p>${q.steps?.length?`<ol class="solution-steps">${q.steps.map(step=>`<li>${escapeHTML(step)}</li>`).join('')}</ol>`:''}${q.pitfall?`<p class="common-mistake"><b>容易混淆的地方：</b>${escapeHTML(q.pitfall)}</p>`:''}`;}
function resultModal(){
  const r=myResult();if(!r)return;shownResults.add(r.eventId);
  const source=data.questions.find(x=>x.id===r.questionId),q=r.question??source,c=data.cards[r.cardId],choice=r.choice??null;
  openModal('result',`<div class="modal-eyebrow">${escapeHTML(q.topic)} · ${difficultyLabel(q.difficulty)} · 作答回顧</div>
    <div class="result-heading"><div class="result-emblem ${r.correct?'':'wrong'}">${r.correct?'✓':'↺'}</div><h2 id="modal-title">${r.correct?'答對了！':'這題再看一次。'}</h2></div>
    <p class="result-effect">「${c.name}」${r.correct?'完整發動':'以一半效果發動，數值向下取整'}：${escapeHTML(r.effect??`${r.value} 點效果`)}。${r.bonus?'連續答對 3 題，連攜再造成 6 點傷害。':''}</p>
    <section class="result-question" aria-label="原題目與你的作答"><div class="modal-eyebrow">原題目</div><p class="question-title">${escapeHTML(q.question)}</p>
      ${['numeric','order'].includes(questionKind(q))?`<div class="result-answer-text"><p><b>你的答案</b><span class="${r.correct?'answer-correct':'answer-wrong'}">${choice===null?'尚無紀錄':escapeHTML(answerText(q,choice))}</span></p><p><b>正確答案</b><span class="answer-correct">${escapeHTML(answerText(q,r.answer))}</span></p></div>`:`<ul class="result-options">${q.options.map((option,i)=>`<li class="${i===r.answer?'answer-correct':i===choice?'answer-wrong':''}"><b>${'ABCD'[i]}</b><span class="option-copy">${escapeHTML(option)}</span>${i===r.answer?'<span class="answer-tag">✓ 正確答案</span>':''}${i===choice?'<span class="answer-tag">你的答案</span>':''}</li>`).join('')}</ul>`}
    </section>
    <section class="result-explanation" aria-label="解題說明"><h3>怎麼想這一題</h3>${solutionHTML(source??{explanation:r.explanation})}</section>
    ${!r.correct?'<p class="review-note">已加入知識圖鑑的「答錯的題目」，之後可以再複習。</p>':''}
    <div class="result-actions"><button class="text-button" data-replay>${icon('spark')} 重看施放動作</button><button class="primary-button" data-continue>繼續冒險 ${icon('arrow')}</button></div>`);
}
let selectedRoute=null;
function shopHTML(seat){
  const player=state.players[seat], purchase=state.purchases?.[seat];
  if(purchase)return `<p>已完成交易 · ${data.cards[purchase.item].name}</p>`;
  if(!state.allowance)return '';
  const options=ids=>[...new Set(ids)].map(id=>`<option value="${id}">${data.cards[id].name}</option>`).join('');
  const upgrades=player.deck.filter(id=>['attack','shield','teamshield'].includes(data.cards[id].type)&&!player.upgrades?.includes(data.cards[id].name));
  const rows=[
    ['remove','移除一張',15,player.deck],
    ['upgrade','同名攻防牌 +3',25,upgrades],
    ['buy','加購一張',30,state.rewardChoices]
  ];
  return `<details class="trail-shop"><summary>行商 · 可用 ${state.allowance} 枚金幣</summary>
    <p>先交易再領取獎勵。每人每站一次，強化持續到本次遠征結束。${state.branches.includes('market')?'已預留商隊路費。':''}</p>
    ${rows.map(([key,label,cost,items])=>`<div><select aria-label="${label}">${options(items)}</select>
    <button class="secondary-button" data-shop="${key}" ${cost>state.allowance||!items.length?'disabled':''}>${label} · ${cost}</button></div>`).join('')}</details>`;
}
function rewardModal(){
  const seat=actor(), next=data.enemies[state.stage+1], branches=state.branches??[];
  if(state.rewardPicks[seat]){
    const vote=state.votes?.[seat];
    openModal('reward-wait',`<h2 id="modal-title">等待夥伴選擇</h2><p>已確認獎勵${vote?'，投票前往'+data.routes[vote][0]:''}。</p>`);
    return;
  }
  if(selectedRoute?.stage!==state.stage||!branches.includes(selectedRoute?.id)){
    selectedRoute=null;
  }
  if(branches.length&&!selectedRoute){
    const vote=state.votes?.[1-seat];
    const tie=state.stage%2+1;
    openModal('route',`<div class="modal-eyebrow">第 ${next.floor} 層 · 第 ${next.encounter} 戰前</div>
      <h2 id="modal-title">選擇下一條路</h2>
      <div class="route-map">
        <span>✓ ${state.enemy.name} · ＋${state.enemy.rewardCoins} 金幣</span>
        <div class="route-fork">${branches.map(id=>{
          const [title,description]=data.routes[id];
          const symbol={spring:'heart',ward:'shield',forge:'sword',arcane:'book',market:'map',elite:'crown'}[id];
          return `<button data-route="${id}">${icon(symbol)}<strong>${title}</strong><small>${description}</small>${id===vote?'<b>夥伴已選</b>':''}</button>`;
        }).join('')}</div>
        <span>${next.boss?'♛ ':'⚔ '}${next.name}</span>
      </div><p>戰後回復 ${state.enemy.rest} 點生命。選好路線後挑選卡牌。${remote?'兩人各投一票，平票時由 '+tie+'P 決定，下一戰輪替。':''}</p>`);
    return;
  }
  const route=selectedRoute?.id;
  openModal('reward',`<h2 id="modal-title">挑選戰利品</h2>
    ${route?`<button class="text-button" data-change-route>‹ ${data.routes[route][0]} · 更換路線</button>`:''}
    <div class="cards">${state.rewardChoices.map((id,i)=>cardHTML(id,i,true)).join('')}</div>
    ${shopHTML(seat)}
    <button class="secondary-button" data-reward="skip">略過加牌</button>`,true);
}
function endingModal(){openModal('ending',`<div class="modal-eyebrow">${state.phase==='won'?'THE LIGHT OF KNOWLEDGE':'THE JOURNEY CONTINUES'}</div><div class="result-emblem">${state.phase==='won'?'✦':'☘'}</div><h2 id="modal-title">${state.phase==='won'?'並肩前行，終見星光。':'暫時休息，再度出發。'}</h2><p>${state.phase==='won'?'你們擊敗了知識吞噬者，讓知識之光重回書庫。':'有隊員的生命歸零，這次遠征結束了。累積的理解，會成為下一次的力量。'}</p><div class="library-stats"><div><b>${state.stage+(state.phase==='won'?1:0)} / ${data.enemies.length}</b><span>完成戰鬥</span></div><div><b>${state.correct} / ${state.total}</b><span>答對題目</span></div><div><b>${state.coins}</b><span>遠征金幣</span></div></div><button class="primary-button" data-restart>展開新的遠征 ${icon('arrow')}</button><button class="text-button" data-library>回顧這次學到的知識 ↗</button>`);}
function showPhase(){if(setupOpen)return;if(state.phase==='reward')rewardModal();else if(['won','lost'].includes(state.phase))endingModal();else if(myPending()&&isMyTurn())questionModal();else if(['route','reward','reward-wait','result','question','ending'].includes(modalType))closeModal();}
async function request(path,body,token){
  if(body&&path.startsWith('/api/rooms'))body={...body,lessonId:data.lesson?.id??'default'};
  const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(6000)});const result=await response.json().catch(()=>({error:'伺服器暫時無法回應'}));if(!response.ok){const error=Error(result.error||'連線失敗');error.serverResponse=true;error.status=response.status;throw error;}return result;}
async function presentEvent(event){
  presentation=event;visualFrame=event.visualBefore??null;render();
  const panel=document.querySelector('.battle-panel');
  // render() owns button availability, including the cached hand.
  let banner=document.getElementById('combat-banner');
  if(!banner){banner=document.createElement('div');banner.id='combat-banner';banner.className='combat-banner';banner.setAttribute('role','status');panel.append(banner);}
  const title=document.createElement('strong'),subtitle=document.createElement('span');
  if(event.kind==='status'){title.textContent='毒素發作';subtitle.textContent=`持續傷害 · ${event.value} 點`;}
  else if(event.kind==='enemy'||event.kind==='enemySupport'){title.textContent=event.name+' · '+(event.attackName||'大地重擊');subtitle.textContent='敵方行動 · 全隊注意防禦';}
  else if(event.kind==='roundend'){title.textContent='敵方行動結束';subtitle.textContent='護盾與狀態結算';}
  else if(event.kind==='turnstart'){title.textContent=state.players[event.actor].name+' · 回合開始';subtitle.textContent='能力觸發 · '+(event.gains?.shield?`護盾 +${event.gains.shield}`:event.gains?.energy?`額外能量 +${event.gains.energy}`:'額外抽牌');}
  else{title.textContent=(state.players.length>1?`${event.actor+1}P · `:'')+state.players[event.actor].name+' · '+data.cards[event.cardId].name;subtitle.textContent=event.correct?'答對題目 · 完整發動':'答錯題目 · 半效發動';}
  banner.replaceChildren(title,subtitle);banner.classList.add('visible');document.body.classList.add('combat-playing');
  try{await sceneReady;const applyFrame=frame=>{visualFrame=frame??event.visualAfter??null;render();};if(scene)await scene.play(event,{onImpact:index=>{applyFrame(event.impacts?.[index]?.visualAfter);if(event.kind==='card')playSound(event.correct);},onSettle:()=>applyFrame(event.visualAfter)});else applyFrame(event.visualAfter);}
  catch(error){console.error('Combat presentation failed',error);}
  finally{lastPresentedEvent=Math.max(lastPresentedEvent,event.id);presentation=null;visualFrame=null;banner.classList.remove('visible');document.body.classList.remove('combat-playing');}
}
const eventQueue=createEventQueue(presentEvent,{onIdle:()=>{render();if(!busy)syncModal();}});
function resumeHand(){
  const player=state.players[actor()];
  if(state.phase==='battle'&&!handOpen&&!modalType&&player.hand.some(id=>data.cards[id].cost<=player.energy))setHandOpen(true);
}
function syncModal(){
  if(setupOpen)return;
  if(eventQueue.busy)return;
  const r=myResult();
  if(r&&!shownResults.has(r.eventId)){
    const key=studyKey();
    const stats=readStorage(key)??{};
    const item=Object.hasOwn(stats,r.questionId)?stats[r.questionId]:{attempts:0,correct:0};
    item.attempts++;
    if(r.correct)item.correct++;
    item.missed=!r.correct;
    stats[r.questionId]=item;
    saveStorage(key,stats);
    if(!r.correct||settings.reviewAll){resultModal();return;}
    shownResults.add(r.eventId);
    toast('答對了！'+r.effect);
    resumeHand();
  }
  if(myPending()){if(modalType!=='question')questionModal();return;}
  if(modalType==='question')closeModal();
  if(!['result','library','practice','settings','help','deck','catalog','floor','stage','team'].includes(modalType))showPhase();
}
function acceptState(next){
  if((next.revision??0)<(state.revision??0))return;
  if(remote&&next.stage===state.stage){
    const known=state.events??[];
    const last=known.at(-1)?.id??0;
    next.events=known.concat((next.events??[]).filter(e=>e.id>last)).slice(-128);
  }
  state=next;render();return eventQueue.enqueue((state.events??[]).filter(e=>e.id>lastPresentedEvent&&e.stage===state.stage));
}
async function presentNewEvents(){return eventQueue.enqueue((state.events??[]).filter(e=>e.id>lastPresentedEvent&&e.stage===state.stage));}
async function dispatch(action){
  if(setupOpen||busy||(['prepare','end'].includes(action.type)&&inputLocked()))return;busy=true;const currentActor=actor(),oldStage=state.stage,pending=myPending();
  const envelope={...action,after:state.eventSeq,requestId:crypto.randomUUID(),stage:state.stage,round:state.round};
  if(action.type==='prepare'){envelope.cardId=state.players[currentActor].hand[action.index];envelope.targetId=selectedEnemy().id;}
  if(['answer','cancel','talent'].includes(action.type))envelope.pendingId=pending?.id;
  if(action.type==='answer'||action.type==='cancel')closeModal();
  if(['answer','end','reward'].includes(action.type)){if(remote)envelope.handViewSequence=handViewSequence=Math.max(handViewSequence,state.handViewSequences?.[currentActor]??0)+1;handOpen=false;handDrawing=false;clearTimeout(handDrawTimer);document.body.classList.remove('hand-open','hand-opening','hand-view');scene?.setHandView(false,actor());}
  render();
  try{
    if(remote){const room=remote;let response;for(let attempt=0;attempt<2;attempt++){try{response=await request(`/api/rooms/${room.code}/action`,envelope,room.token);break;}catch(error){if(error.serverResponse||attempt)throw error;}}if(remote!==room)return;acceptState(response.state);}
    else{state=game.apply(currentActor,envelope);render();presentNewEvents();saveStorage(saveKey,state);}
    if(state.stage!==oldStage)toast(`第 ${state.enemy.floor} 層 · 第 ${state.enemy.encounter} 戰，休息恢復生命。`);
    if(['prepare','talent'].includes(action.type))questionModal();
  }catch(error){if(error.status===401)expireAccount();else{toast(error.message);if(remote){const room=remote;try{const result=await request(`/api/rooms/${room.code}`,null,room.token);if(remote===room)acceptState(result.state);}catch{}}}}
  finally{busy=false;render();syncModal();if(remote)pollRoom();}
}
function studyKey(){return 'arcana-study-'+(account?.username??'@guest')+lessonSuffix;}
function studySummary(){
  const stats=Object.assign(Object.create(null),readStorage(studyKey())??{});
  const topics=[...new Set(data.questions.map(q=>q.topic))];
  return `<details class="trail-shop"><summary>我的各科表現 · 這台裝置</summary>
    ${topics.map(topic=>{
      const records=data.questions.filter(q=>q.topic===topic&&stats[q.id]).map(q=>stats[q.id]);
      const total=records.reduce((n,r)=>n+r.attempts,0);
      const correct=records.reduce((n,r)=>n+r.correct,0);
      return `<div><strong>${topic}</strong><span>${total?correct+' / '+total+' · '+Math.round(correct*100/total)+'%':'尚未作答'}</span></div>`;
    }).join('')}
    <button class="secondary-button" data-practice>重練歷次錯題</button></details>`;
}
function practiceQuestion(){
  const stats=Object.assign(Object.create(null),readStorage(studyKey())??{});
  const pool=data.questions.filter(q=>stats[q.id]?.missed);
  if(!pool.length){toast('目前沒有待複習的錯題');return;}
  const q=pool[Math.floor(Math.random()*pool.length)];
  openModal('practice',`${closeButton()}<h2 id="modal-title">錯題複習 · ${q.topic}</h2>
    <p>${escapeHTML(q.question)}</p>${q.options.map(o=>`<p>${escapeHTML(o)}</p>`).join('')}
    <details class="trail-shop"><summary>顯示答案與解析</summary><strong>${escapeHTML(answerText(q))}</strong>${solutionHTML(q)}
    <button class="primary-button" data-mastered="${q.id}">已理解，移出複習</button></details>
    <button class="secondary-button" data-practice>再抽一題</button>`);
}
function libraryModal(topic='全部',missed=false){libraryTopic=topic;libraryMissed=missed;const history=state.history??[],wrong=new Set(history.filter(x=>!x.correct&&(x.actor==null||x.actor===actor())).map(x=>x.id));const questions=data.questions.filter(q=>(topic==='全部'||q.topic===topic)&&(!missed||wrong.has(q.id))&&(!libraryLevel||q.difficulty===libraryLevel));openModal('library',`${closeButton()}<div class="modal-eyebrow">THE KNOWLEDGE CODEX</div><h2 id="modal-title">讓理解，慢慢累積。</h2>${studySummary()}<p>${escapeHTML(data.lesson?.title??'資訊工程')} · ${subjects.length} 科，共 ${data.questions.length} 題。點開即可查看答案與解析。</p><div class="library-stats"><div><b>${state.total}</b><span>本次作答</span></div><div><b>${state.total?Math.round(state.correct/state.total*100):0}%</b><span>答對比例</span></div><div><b>${wrong.size}</b><span>待複習觀念</span></div></div><div class="library-tabs">${['全部',...subjects].map(t=>`<button data-topic-tab="${t}" class="${topic===t&&!missed?'selected':''}">${t}</button>`).join('')}<button data-missed class="${missed?'selected':''}">答錯的題目</button></div><div class="library-tabs level-tabs">${[0,1,2,3].map(level=>`<button data-library-level="${level}" class="${libraryLevel===level?'selected':''}">${level?difficultyLabel(level):'所有難度'}</button>`).join('')}</div><div class="question-list">${questions.length?questions.map(q=>`<details class="study-item"><summary>${escapeHTML(q.question)}<span class="question-tag">${q.topic} · ${difficultyLabel(q.difficulty)} · ${kindLabel(q)}</span></summary><strong>答案：${escapeHTML(answerText(q))}</strong>${solutionHTML(q)}</details>`).join(''):'<p>目前沒有待複習題目。繼續保持好奇心！</p>'}</div>`,true);}
function helpModal(){openModal('help',`${closeButton()}<div class="modal-eyebrow">YOUR FIRST EXPEDITION</div><h2 id="modal-title">選好角色，開始知識冒險。</h2><p>符文騎士與星術師各自擁有生命、能量與牌組。單人只操控選定的一名角色，也可以開啟 Python 伺服器，透過房間碼連線。</p><div class="help-steps"><div class="help-step"><span>01</span><div><h3>選牌 · 用策略鋪路</h3><p>輪到你時，畫面下方中央會顯示手牌。每回合有 3 點能量，點擊卡牌（或按 1–8）後才會出現題目。</p></div></div><div class="help-step"><span>02</span><div><h3>答題 · 用知識施放</h3><p>題型包含單選、判斷、數值填答與步驟排序。兩人共享已答清單。${repeatNotice}用完本科可用題目時會跨科抽取，但不降低難度。題目難度取卡牌與關卡中較高的一級。高傷害牌通常是進階或挑戰題，後段關卡也會提高難度。答對發動完整效果；答錯發動一半效果並附上解析。連續答對 3 題，額外造成 6 點傷害。每場戰鬥各有一次天生技：騎士的戰術判讀排除一個錯誤選項，星術師的星光提示提供解題方向。</p></div></div><div class="help-step"><span>03</span><div><h3>合作 · 一起走得更遠</h3><p>單人模式只操作選定的角色，結束後即進入敵方回合；雙人同一回合各答對一題，觸發雙核共鳴，各獲得 1 點護盾，每回合一次。雙人連線時兩人可以同時選牌、答題，各自按下結束我的回合後，敵人才會依序行動。護盾會先抵擋傷害。整個敵方階段結束後，未使用的護盾才會消退；有壁壘時則保留。每場有 2–3 隻敵人，各自依不同週期攻擊、防禦或蓄力。點擊敵人頭上的血條選擇卡牌目標；頭上意圖顯示下一步行動與攻擊對象。</p></div></div><div class="help-step"><span>04</span><div><h3>技巧 · 安排你的連攜</h3><p>靈感湧現抽牌、超頻運算回能量；虛弱讓敵方攻擊降低 25%，易傷讓全隊卡牌攻擊提高 50%。狀態在敵方攻擊後減少 1 輪。持續防線在你的回合開始時提供護盾，持續本場戰鬥。消耗牌本場不再抽到，下場恢復。手牌最多 8 張，點擊自己的角色或按 E，鏡頭會移到肩後並展開全部手牌；收牌或施放時恢復戰場遠景。狀態以圖示顯示，懸停或點擊可看說明。</p></div></div><div class="help-step"><span>05</span><div><h3>成長 · 打造獨特牌組</h3><p>打敗敵人後，先選分支，再選擇加牌或略過。菁英遺物讓之後每回合自動獲得 1 點護盾，可疊加。休息後繼續挑戰四層、每層三場戰鬥與一位層末 Boss。${state.mode==='solo'?`單人一般戰後恢復 ${data.balance.solo.rest} 點生命，層末 Boss 後恢復 ${data.balance.solo.bossRest} 點。每場兩名敵人，第 5 回合起攻擊逐步提高，最高 +8。`:'雙人一般戰後恢復 8 點生命，層末 Boss 後恢復 18 點。'}</p></div></div></div><p class="inline-note">任一隊員生命歸零，遠征即結束。沒有作答倒數，先理解、再出發。${data.lesson?escapeHTML(data.lesson.title):'這些是原創練習題，並非歷屆試題。'}</p><button class="primary-button" data-close>準備好了 ${icon('arrow')}</button>`);}
function deckModal(pile){const p=state.players[remote?.player??state.active],counts={},cards=pile?p[pile]:p.deck;cards.forEach(id=>counts[id]=(counts[id]??0)+1);const label=pile==='draw'?'抽牌堆':pile==='discard'?'棄牌堆':'牌組';openModal('deck',`${closeButton()}<div class="modal-eyebrow">YOUR CARDS · YOUR STRATEGY</div><h2 id="modal-title">${escapeHTML(p.name)}的${label}</h2><p>共 ${cards.length} 張卡牌${pile?'（依卡牌種類整理）':` · 抽牌堆 ${p.draw.length} · 棄牌堆 ${p.discard.length} · 消耗 ${p.exhausted?.length??0}`}。抽牌堆用盡時，棄牌會洗回抽牌堆。消耗牌於本場戰鬥移出，下場戰鬥恢復。</p>${!pile&&p.exhausted?.length?`<p class="inline-note">已消耗：${p.exhausted.map(id=>data.cards[id].name).join('、')}</p>`:''}<button class="secondary-button" data-catalog>查看全部 ${Object.keys(data.cards).length} 張卡牌</button><div class="deck-grid">${cards.length?Object.entries(counts).map(([id,count])=>`<div class="deck-item">${icon(data.cards[id].icon)}<div>${data.cards[id].name}<br><small style="color:#b3bea1">${cardDescription(data.cards[id],state)}</small></div><span>× ${count}</span></div>`).join(''):'<p>目前沒有卡牌。</p>'}</div>`);}
function teamModal(){if(!remote){openStartScreen('coop');return;}openModal('team',`${closeButton()}<div class="modal-eyebrow">BETTER TOGETHER</div><h2 id="modal-title">你的遠征小隊</h2><div class="team-roles">${state.players.map((p,i)=>`<div class="role-box">${icon(data.roles[p.roleId].icon)}<h3>${i+1}P · ${escapeHTML(p.name)}</h3><p>${i===1&&state.phase==='lobby'?'等待夥伴選角加入':`${p.role} · 生命 ${p.maxHp}`}</p></div>`).join('')}</div><p>房間碼 <strong class="room-code">${escapeHTML(remote.code)}</strong></p><p class="network-status">你是 ${remote.player+1}P · ${state.players[remote.player].role}。夥伴可選任一職業，包含與你相同的職業。雙方選好獎勵後才會前往下一戰。</p><button class="secondary-button" data-copy-room>複製房間碼</button> <button class="secondary-button" data-leave-room>離開房間，返回啟程畫面</button> <button class="text-button" data-auth-logout>登出帳號</button>`);}
function settingsModal(){openModal('settings',`${closeButton()}<div class="modal-eyebrow">MAKE YOURSELF AT HOME</div><h2 id="modal-title">冒險設定</h2><div class="settings-row"><div><h3>快速戰鬥</h3><p>以 1.65 倍速播放出牌與敵方動作。</p></div><button class="toggle ${settings.fast?'on':''}" data-setting="fast" role="switch" aria-checked="${!!settings.fast}" aria-label="快速戰鬥"></button></div><div class="settings-row"><div><h3>每題顯示解析</h3><p>關閉時答對會直接繼續，答錯仍顯示詳解。</p></div><button class="toggle ${settings.reviewAll?'on':''}" data-setting="reviewAll" role="switch" aria-checked="${!!settings.reviewAll}" aria-label="每題顯示解析"></button></div><div class="settings-row"><div><h3>輕柔音效</h3><p>答題結果的星光提示音。</p></div><button class="toggle ${settings.sound?'on':''}" data-setting="sound" role="switch" aria-checked="${settings.sound}" aria-label="輕柔音效"></button></div><div class="settings-row"><div><h3>戰場動態</h3><p>開啟完整戰鬥動畫；關閉後保留簡短命中提示。</p></div><button class="toggle ${settings.motion?'on':''}" data-setting="motion" role="switch" aria-checked="${settings.motion}" aria-label="戰場動態"></button></div><div class="settings-row"><div><h3>重新開始遠征</h3><p>將重設本次牌組、戰鬥與答題紀錄。</p></div><button class="secondary-button danger-button" data-confirm-reset>重新開始</button></div><p class="credits">人物模型：<a href="https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0" target="_blank" rel="noopener">KayKit Adventurers · Kay Lousberg</a>（CC0）<br>敵人模型：<a href="https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0" target="_blank" rel="noopener">KayKit Skeletons · Kay Lousberg</a>（CC0）<br>3D 引擎：Three.js（MIT）· 題目為本專案原創入門練習。</p>`);}
function floorModal(id){const floor=data.floors.find(f=>f.id===id),encounters=data.enemies.map((e,i)=>({...e,index:i,units:makeFormation(data,i,state.mode,state.players.length)})).filter(e=>e.floor===id);openModal('floor',`${closeButton()}<div class="modal-eyebrow">EXPEDITION · FLOOR ${id} / 4</div><h2 id="modal-title">第 ${id} 層 · ${floor.name}</h2>${state.relics?`<p>守護遺物 × ${state.relics} · 每回合護盾 +${state.relics}</p>`:''}<p>三場戰鬥，第三場為本層 Boss。關卡題目至少為${difficultyLabel(floor.questionTier)}，高傷害牌可能再提高難度。</p><div class="floor-encounters">${encounters.map(e=>`<button class="floor-encounter ${e.index===state.stage?'current':''}" data-stage="${e.index}"><span>${icon(e.boss?'crown':'sword')}</span><div><strong>${e.encounter}. ${e.name}</strong>${state.path?.[e.index-1]?`<small>途經 ${data.routes[state.path[e.index-1]][0]}</small>`:''}<small>${e.boss?'層末 Boss':'一般遭遇'} · ${e.units.length} 名敵人 · 生命共 ${e.units.reduce((n,u)=>n+u.hp,0)} · ${difficultyLabel(e.questionTier)}題</small></div><b>${e.index<state.stage?'✓':e.index===state.stage?'目前':'›'}</b></button>`).join('')}</div>`);}
function catalogModal(){openModal('catalog',`${closeButton()}<div class="modal-eyebrow">CARD CODEX · ${Object.keys(data.cards).length} CARDS</div><h2 id="modal-title">為策略，找到下一張牌。</h2><p>基礎、進階、挑戰標記代表卡牌的起始題目難度；關卡與攻擊加成可能提高實際難度。每次戰鬥獎勵會從目前樓層已解鎖的卡牌中抽選。</p><div class="deck-grid">${Object.entries(data.cards).map(([id,c])=>`<div class="deck-item">${icon(c.icon)}<div><strong>${c.name}</strong><small>${c.cost} 能量 · ${typeLabels[c.type]} · ${difficultyLabel(c.difficulty)}題 · 第 ${c.minFloor} 層解鎖</small><p>${cardDescription(c,state)}</p></div></div>`).join('')}</div>`,true);}
function stageModal(index){const e=data.enemies[index],units=makeFormation(data,index,state.mode,state.players.length);openModal('stage',`${closeButton()}<div class="modal-eyebrow">第 ${e.floor} 層 · 第 ${e.encounter} 戰 / 3</div><h2 id="modal-title">${e.chapter}</h2><div class="stage-info">${icon(index===3?'book':'map')}<div><h3>${e.name}</h3><p>${e.subtitle}<br>${units.map(u=>`${u.name}：生命 ${u.hp}、基本傷害 ${u.damage}`).join('<br>')}<br>${e.boss?'層末 Boss':'一般遭遇'} · 最低${difficultyLabel(e.questionTier)}題</p></div></div><p>${index===state.stage?'你們目前正在這裡探索。':index<state.stage?'這一站的挑戰已經完成。':'沿著遠征路線，完成前一站的挑戰即可抵達。'}</p>`);}
function resetPresentation(){selectedRoute=null;lastPresentedEvent=state.eventSeq??0;eventQueue.reset(lastPresentedEvent);shownResults.clear();state.resultsByPlayer.filter(Boolean).forEach(r=>shownResults.add(r.eventId));selectedEnemyId=null;$('enemy-hud').dataset.stage='';}
function closeStartScreen(){setupOpen=false;if(!remote)hasActiveRun=true;$('start-screen').hidden=true;document.body.classList.remove('in-start');$('game-screen').inert=false;$('game-screen').removeAttribute('aria-hidden');}
function openStartScreen(mode=setup.mode){
  if(eventQueue.busy||busy){toast('請等目前的動作結束。');return;}
  showStartScreen(mode);
}
function showStartScreen(mode=setup.mode){
  setup.mode=mode;setupOpen=true;closeModal();$('start-screen').hidden=false;document.body.classList.add('in-start');$('game-screen').inert=true;$('game-screen').setAttribute('aria-hidden','true');renderSetup();$('start-title').focus();
}
function accountActions(){
  if(account)return `<span class="start-account-name" title="${escapeHTML(account.username)}">${escapeHTML(account.username)}</span><button class="secondary-button" data-auth-logout ${authBusy||busy?'disabled':''}>登出</button>`;
  if(!serverAvailable||!canSendPassword)return '';
  return '<button class="secondary-button" data-auth-open="login">登入</button><button class="secondary-button" data-auth-open="register">註冊</button>';
}
function roomSetup(stored){
  if(!serverAvailable)return `<div class="start-network"><p class="start-network-note">${serverOutdated?'雙人服務版本較舊，請更新 Python 伺服器。':'雙人遊玩需連上遊戲伺服器。'}</p></div>`;
  if(!canSendPassword)return '<div class="start-network"><p class="start-network-note">請使用 HTTPS 網址登入並進行雙人遊玩。</p></div>';
  if(!account)return `<div class="start-network start-account-gate"><p class="start-network-note">登入後即可建立或加入雙人房間。</p><div class="start-account-actions">${accountActions()}</div></div>`;
  const disabled=busy||authBusy?'disabled':'';
  return `<div class="start-network"><p class="start-network-note">兩人使用不同帳號登入。一人建立房間，另一人輸入房間碼加入。</p>
    <label class="field">冒險者暱稱<input id="start-name" maxlength="16" value="${escapeHTML(setup.name)}" placeholder="暱稱（選填）" autocomplete="nickname"></label>
    <div class="start-room-actions"><button class="primary-button" data-create-room ${disabled}>建立雙人房間 ${icon('arrow')}</button><span>或</span><label class="field"><span class="sr-only">房間碼</span><input id="start-code" aria-label="房間碼" maxlength="6" value="${escapeHTML(setup.code)}" placeholder="6 位房間碼" autocomplete="off"></label><button class="secondary-button" data-join-room ${disabled}>加入房間</button></div>
    ${stored?`<button class="start-resume" data-resume-room ${disabled}>重新加入房間 ${escapeHTML(stored.code)}</button>`:''}</div>`;
}
function renderSetup(){
  const role=data.roles[setup.roleId],stored=ownRoom(),continuable=game.state?.phase&&!['won','lost'].includes(game.state.phase)&&(saved||hasActiveRun);
  $('start-screen').innerHTML=`<div class="start-shell"><div class="start-topline"><div class="start-brand">${icon('logo')}<span>知識遠征<small>ARCANA EXPEDITION</small></span></div><div class="start-account">${setup.mode==='solo'||account?accountActions():''}</div></div><header class="start-heading"><span class="modal-eyebrow">YOUR EXPEDITION STARTS HERE</span><h1 id="start-title" tabindex="-1">這次，如何啟程？</h1><p>${escapeHTML(data.lesson?.title??'選一種旅程，再選擇屬於你的力量。')}</p></header>
    <div class="start-modes" role="group" aria-label="遊玩模式"><button data-start-mode="solo" aria-pressed="${setup.mode==='solo'}">${icon('sword')}<span><b>單人遠征</b><small>一名角色，獨自迎戰</small></span></button><button data-start-mode="coop" aria-pressed="${setup.mode==='coop'}">${icon('team')}<span><b>雙人同行</b><small>同時出牌，也能選同一職業</small></span></button></div>
    <div class="start-role-heading"><span>選擇你的角色</span><small>${setup.mode==='solo'?'單人專屬起始牌組':'每位玩家各自選擇，職業不設限制'}</small></div>
    <div class="start-roles" role="group" aria-label="角色選擇">${Object.entries(data.roles).map(([id,r])=>`<button class="start-role ${id}" data-start-role="${id}" aria-pressed="${setup.roleId===id}"><span class="role-selected">${setup.roleId===id?'✓ 已選擇':'選擇角色'}</span><span class="role-sigil">${icon(r.icon)}</span><span class="role-name">${r.label}<small>${r.name}</small></span><span class="role-traits">${r.strengths.map(x=>`<i>${x}</i>`).join('')}</span><span class="role-talent">天生技 · ${r.talent.name}<small>${r.talent.description}</small></span><span class="role-description">${setup.mode==='solo'?r.description:id==='knight'?'用護盾與斬擊穩住戰線，為夥伴創造進攻空間。':'掌握星火、治療與能量，讓團隊的策略持續運轉。'}</span></button>`).join('')}</div>
    ${setup.mode==='solo'?`<div class="start-note">${icon('map')}<p><b>一人，也是一場完整遠征。</b>每場兩名敵人，強度依樓層調整。第 5 回合起敵人會逐步強化，答題、進攻與防守都很重要。</p></div><button class="primary-button start-primary" data-start-solo ${busy?'disabled':''}>以${role.label}出發 ${icon('arrow')}</button>${continuable?`<button class="start-resume" data-resume-solo>繼續${escapeHTML(game.state.players[0].name)}的遠征 · 第 ${game.state.enemy.floor} 層</button>`:''}`:
    roomSetup(stored)}
    <p id="setup-error" class="form-error" role="alert"></p>${hasActiveRun&&!remote?'<button class="start-back" data-back-to-run>返回目前遠征</button>':''}<footer class="start-footer">四層遠征 · 答題施放卡牌 · 每個選擇，都讓理解更深一點</footer></div>`;
  saveStorage('arcana-preferences',{mode:setup.mode,roleId:setup.roleId});
}
async function beginSolo(resume=false){
  if(busy||authBusy||eventQueue.busy)return;busy=true;const roleId=setup.roleId;
  try{
    const stored=ownRoom();if(stored){try{await request(`/api/rooms/${stored.code}/leave`,{},stored.token);}catch{}clearRoom();}
    remote=null;state=resume?game.state:game.start('solo',[roleId]);resetPresentation();closeStartScreen();render();showPhase();
  }finally{busy=false;render();}
}
async function resumeRoom(){
  const stored=ownRoom();if(!stored||busy||authBusy||!serverAvailable)return;busy=true;
  try{const result=await request(`/api/rooms/${stored.code}`,null,stored.token);remote=stored;state=result.state;resetPresentation();closeStartScreen();render();showPhase();}
  catch(error){if(error.status===401)expireAccount();if(error.status===404){clearRoom();renderSetup();}$('setup-error').textContent=error.message;}finally{busy=false;if(!setupOpen)render();}
}
async function enterRoom(join=false){
  if(busy||authBusy||eventQueue.busy||!setupOpen||!serverAvailable)return;
  if(!account){openAuth('login');return;}
  const code=setup.code.trim().toUpperCase();if(join&&!/^[A-Z0-9]{6}$/.test(code)){$('setup-error').textContent='請輸入 6 位英數字房間碼。';return;}
  busy=true;renderSetup();
  try{const result=await request(join?`/api/rooms/${code}/join`:'/api/rooms',{name:setup.name.trim(),roleId:setup.roleId});remote={code:result.code,token:result.token,player:result.player,username:account.username};saveRoom(remote);state=result.state;resetPresentation();closeStartScreen();render();if(state.phase==='lobby')teamModal();else toast('已加入遠征，兩人現在可以同時出牌。');}
  catch(error){if(error.status===401)expireAccount();$('setup-error').textContent=error.message;}finally{busy=false;if(!setupOpen)render();else $('start-screen').querySelectorAll('[data-create-room],[data-join-room],[data-resume-room],[data-auth-logout]').forEach(b=>b.disabled=!account);}
}
function restart(){if(remote){toast('先離開房間，再選擇新的遠征。');return;}openStartScreen('solo');}
async function leaveRoom(){
  if(eventQueue.busy){toast('請等目前的戰鬥動畫結束。');return;}
  if(remote){try{await request(`/api/rooms/${remote.code}/leave`,{},remote.token);}catch{}}
  clearRoom();returnFromRoom();
}
function returnFromRoom(){
  remote=null;
  state=game.state;
  resetPresentation();
  showStartScreen('coop');
  render();
}
function expireAccount(){
  account=null;
  if(remote)returnFromRoom();
  else if(setupOpen)renderSetup();
  if(setupOpen)$('setup-error').textContent='請重新登入以繼續雙人遊玩。';
}
function authError(message){
  $('auth-error').textContent=message;
  $('auth-error').hidden=!message;
}
function revealPassword(visible){
  $('auth-password').type=visible?'text':'password';
  $('auth-reveal').textContent=visible?'隱藏':'顯示';
  $('auth-reveal').setAttribute('aria-label',visible?'隱藏密碼':'顯示密碼');
}
function setAuthMode(mode){
  authMode=mode;
  const registering=mode==='register';
  $('auth-title').textContent=registering?'註冊帳號':'登入';
  $('auth-submit').textContent=registering?'註冊並登入':'登入';
  $('auth-switch').textContent=registering?'已有帳號？登入':'還沒有帳號？註冊';
  $('auth-password').autocomplete=registering?'new-password':'current-password';
  $('auth-password').value='';
  revealPassword(false);
  $('auth-username-hint').hidden=!registering;
  $('auth-password-hint').hidden=!registering;
  authError('');
}
function openAuth(mode){
  if(!serverAvailable||!canSendPassword||authBusy||busy||authDialog.open)return;
  $('auth-form').reset();
  setAuthMode(mode);
  authDialog.showModal();
  $('auth-username').focus();
}
function setAuthSubmitting(submitting){
  authBusy=submitting;
  $('auth-submit').disabled=submitting;
  $('auth-close').disabled=submitting;
  $('auth-switch').disabled=submitting;
  $('auth-username').readOnly=submitting;
  $('auth-password').readOnly=submitting;
  $('auth-reveal').disabled=submitting;
}
async function submitAuth(event){
  event.preventDefault();
  if(authBusy)return;
  authError('');
  const password=$('auth-password').value;
  const username=$('auth-username').value.trim();
  if(!username||[...username].length>24){
    authError('帳號長度需為 1–24 字。');
    $('auth-username').focus();
    return;
  }
  const length=[...password].length;
  if(authMode==='register'&&(length<8||length>128)){
    authError('密碼長度需為 8–128 個字元。');
    $('auth-password').focus();
    return;
  }
  revealPassword(false);
  setAuthSubmitting(true);
  try{
    const result=await request(`/api/auth/${authMode}`,{username,password});
    account=result.user;
  }catch(error){
    authError(error.serverResponse?error.message:'目前無法連上帳號服務，請稍後再試。');
    return;
  }finally{setAuthSubmitting(false);}
  authDialog.close();
  renderSetup();
  $('start-title').focus();
}
async function signOut(){
  if(!account||busy||authBusy||eventQueue.busy)return;
  const room=remote||ownRoom();
  authBusy=true;
  document.querySelectorAll('[data-auth-logout]').forEach(button=>button.disabled=true);
  try{
    if(room){try{await request(`/api/rooms/${room.code}/leave`,{},room.token);}catch{}}
    await request('/api/auth/logout',{});
    account=null;
    setup.name='';
    setup.code='';
    clearRoom();
    authBusy=false;
    if(remote)returnFromRoom();
    else if(setupOpen)renderSetup();
    $('start-title')?.focus();
  }catch(error){
    if(setupOpen)$('setup-error').textContent='登出未完成，請再試一次。';
    else toast('登出未完成，請再試一次。');
  }finally{
    authBusy=false;
    document.querySelectorAll('[data-auth-logout]').forEach(button=>button.disabled=false);
  }
}
$('auth-reveal').addEventListener('click',()=>revealPassword($('auth-password').type==='password'));
$('auth-form').addEventListener('submit',submitAuth);
$('auth-close').addEventListener('click',()=>authDialog.close());
$('auth-switch').addEventListener('click',()=>setAuthMode(authMode==='login'?'register':'login'));
authDialog.addEventListener('cancel',event=>{if(authBusy)event.preventDefault();});
authDialog.addEventListener('close',()=>$('auth-form').reset());
document.addEventListener('click',async event=>{const enemyTarget=event.target.closest('[data-enemy-target]');if(enemyTarget){if(!setupOpen&&state.phase==='battle'&&!myPending()&&!inputLocked()&&state.enemies.some(e=>e.id===enemyTarget.dataset.enemyTarget&&e.hp>0)){selectedEnemyId=enemyTarget.dataset.enemyTarget;render();}return;}const button=event.target.closest('button');if(!button)return;if(busy&&button.matches('[data-start-mode],[data-start-role]'))return;
  if(button.hasAttribute('data-auth-open'))openAuth(button.dataset.authOpen);
  else if(button.hasAttribute('data-auth-logout'))signOut();
  else if(button.hasAttribute('data-start-mode')){setup.mode=button.dataset.startMode;renderSetup();$('start-screen').querySelector(`[data-start-mode="${setup.mode}"]`).focus();}
  else if(button.hasAttribute('data-start-role')){setup.roleId=button.dataset.startRole;renderSetup();$('start-screen').querySelector(`[data-start-role="${setup.roleId}"]`).focus();}
  else if(button.hasAttribute('data-start-solo')){if(!$('start-screen').querySelector('[data-resume-solo]')||confirm('開始新的遠征會取代目前的單人進度。確定重新開始？'))beginSolo();}
  else if(button.hasAttribute('data-resume-solo'))beginSolo(true);
  else if(button.hasAttribute('data-resume-room'))resumeRoom();
  else if(button.hasAttribute('data-back-to-run')){closeStartScreen();render();showPhase();}
  else if(button.hasAttribute('data-card'))dispatch({type:'prepare',index:Number(button.dataset.card)});
  else if(button.hasAttribute('data-use-talent')){if(questionKind(myPending().question)==='numeric')questionDraft.numeric=$('numeric-answer').value;dispatch({type:'talent'});}
  else if(button.hasAttribute('data-order-add')){const n=Number(button.dataset.orderAdd);if(!questionDraft.order.includes(n))questionDraft.order.push(n);questionModal();}
  else if(button.hasAttribute('data-order-remove')){questionDraft.order.splice(Number(button.dataset.orderRemove),1);questionModal();}
  else if(button.hasAttribute('data-order-clear')){questionDraft.order=[];questionModal();}
  else if(button.hasAttribute('data-submit-order'))dispatch({type:'answer',answer:[...questionDraft.order]});
  else if(button.hasAttribute('data-answer')){document.querySelectorAll('[data-answer]').forEach(x=>x.disabled=true);dispatch({type:'answer',answer:Number(button.dataset.answer)});}
  else if(button.hasAttribute('data-practice'))practiceQuestion();
  else if(button.hasAttribute('data-mastered')){
    const stats=Object.assign(Object.create(null),readStorage(studyKey())??{});
    if(stats[button.dataset.mastered])stats[button.dataset.mastered].missed=false;
    saveStorage(studyKey(),stats);
    libraryModal();
  }
  else if(button.hasAttribute('data-route')){
    selectedRoute={stage:state.stage,id:button.dataset.route};
    rewardModal();
  }
  else if(button.hasAttribute('data-change-route')){selectedRoute=null;rewardModal();}
  else if(button.hasAttribute('data-shop')){
    const item=button.previousElementSibling.value;
    if(item)dispatch({type:'shop',service:button.dataset.shop,item});
  }
  else if(button.hasAttribute('data-reward'))dispatch({type:'reward',cardId:button.dataset.reward,route:selectedRoute?.id});
  else if(button.hasAttribute('data-close')||button.hasAttribute('data-cancel-question')){if(modalType==='question')dispatch({type:'cancel'});else closeModal();}
  else if(button.hasAttribute('data-continue')){closeModal();showPhase();resumeHand();}
  else if(button.hasAttribute('data-replay')){if(busy||eventQueue.busy)return;const event=(state.events??[]).filter(e=>e.kind==='card'&&e.actor===actor()).at(-1);if(event){busy=true;try{await presentEvent(event);}finally{busy=false;render();resultModal();}}}
  else if(button.hasAttribute('data-view')){({battle:()=>{closeModal();showPhase();},library:()=>libraryModal(),team:teamModal,settings:settingsModal,help:helpModal})[button.dataset.view]?.();}
  else if(button.hasAttribute('data-topic-tab'))libraryModal(button.dataset.topicTab);
  else if(button.hasAttribute('data-missed'))libraryModal('全部',true);
  else if(button.hasAttribute('data-library'))libraryModal();
  else if(button.hasAttribute('data-pile'))deckModal(button.dataset.pile);
  else if(button.hasAttribute('data-catalog'))catalogModal();
  else if(button.hasAttribute('data-floor'))floorModal(Number(button.dataset.floor));
  else if(button.hasAttribute('data-library-level')){libraryLevel=Number(button.dataset.libraryLevel);libraryModal(libraryTopic,libraryMissed);}
  else if(button.hasAttribute('data-stage'))stageModal(Number(button.dataset.stage));
  else if(button.hasAttribute('data-setting')){const key=button.dataset.setting;settings[key]=!settings[key];saveStorage('arcana-settings',settings);updateSound();document.body.classList.toggle('no-motion',!settings.motion);scene?.setMotion(settings.motion);scene?.setSpeed(settings.fast);if(key==='sound')playSound();settingsModal();}
  else if(button.hasAttribute('data-confirm-reset')){if(remote){toast('連線中請先從組隊頁面返回單人模式。');return;}openModal('confirm-reset',`${closeButton()}<h2 id="modal-title">展開新的遠征？</h2><p>本次牌組、戰鬥與答題紀錄將會重設。</p><button class="primary-button" data-restart>重新出發 ${icon('arrow')}</button>`);}
  else if(button.hasAttribute('data-restart')){if(remote)await leaveRoom();restart();}
  else if(button.hasAttribute('data-create-room'))enterRoom();
  else if(button.hasAttribute('data-join-room'))enterRoom(true);
  else if(button.hasAttribute('data-leave-room'))leaveRoom();
  else if(button.hasAttribute('data-copy-room')){try{await navigator.clipboard.writeText(remote.code);toast('房間碼已複製');}catch{toast(`房間碼：${remote.code}`);}}
});
document.addEventListener('submit',e=>{if(e.target.id!=='numeric-answer-form')return;e.preventDefault();questionDraft.numeric=$('numeric-answer').value.trim();dispatch({type:'answer',answer:questionDraft.numeric});});
$('end-turn').addEventListener('click',()=>dispatch({type:'end'}));$('invite-button').addEventListener('click',teamModal);$('help-button').addEventListener('click',helpModal);$('deck-button').addEventListener('click',()=>deckModal());$('sound-toggle').addEventListener('click',()=>{settings.sound=!settings.sound;updateSound();playSound();});$('reset-camera').addEventListener('click',()=>scene?.resetCamera());
$('modal-backdrop').addEventListener('click',e=>{if(e.target===$('modal-backdrop')&&!['route','result','reward','reward-wait','ending'].includes(modalType)){if(modalType==='question')dispatch({type:'cancel'});else closeModal();}});
document.addEventListener('keydown',e=>{if(setupOpen)return;if($('modal-backdrop').hidden){if(e.key==='Escape'){if(handOpen&&!myPending())setHandOpen(false);hideStatus();return;}if(e.code==='Space'&&e.target.closest('button,a,summary,input,textarea,select'))return;if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key.toLowerCase()==='e'){e.preventDefault();setHandOpen(!handOpen);}else if(e.key.toLowerCase()==='f'){e.preventDefault();toggleFullscreen();}else if(/^[1-8]$/.test(e.key)&&!inputLocked()&&state.phase==='battle'&&isMyTurn()&&!myPending()){if(!handOpen){setHandOpen(true);return;}const index=Number(e.key)-1,p=state.players[actor()];if(index<p.hand.length&&p.energy>=data.cards[p.hand[index]].cost){handPage=Math.floor(index/handWindow(p.hand.length,0,innerWidth,innerHeight).size);dispatch({type:'prepare',index});}}else if(e.code==='Space'&&!$('end-turn').disabled){e.preventDefault();$('end-turn').click();}return;}if(e.key==='Escape'&&!['route','result','reward','reward-wait','ending'].includes(modalType)){if(modalType==='question')dispatch({type:'cancel'});else closeModal();}if(e.key==='Tab'){const focusable=[...$('modal').querySelectorAll('button:not(:disabled),a,input,summary,[tabindex="0"]')];const first=focusable[0],last=focusable.at(-1);if(!first){e.preventDefault();return;}if(e.shiftKey&&(document.activeElement===first||document.activeElement===$('modal'))){e.preventDefault();last.focus();}else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===$('modal'))){e.preventDefault();first.focus();}}});
let polling=false,handViewSequence=0;
async function pollRoom(){
  if(!remote||polling||authBusy)return;const room=remote,view={after:state.eventSeq,revision:state.revision,handOpen:desiredHandOpen(),stage:state.stage,round:state.round,sequence:handViewSequence=Math.max(handViewSequence,state.handViewSequences?.[actor()]??0)+1};polling=true;let received=false;
  try{const result=await request(`/api/rooms/${room.code}/view`,view,room.token);if(remote!==room)return;received=true;pollFailures=0;const oldPhase=state.phase;
    if(!result.state){
      if(result.revision===state.revision&&(String(state.online)!==String(result.online)||String(state.handViews)!==String(result.handViews))){
        state.online=result.online;
        state.handViews=result.handViews;
        render();
      }
      return;
    }
    acceptState(result.state);
    if(oldPhase==='lobby'&&state.phase==='battle'){closeModal();toast('夥伴已加入，兩人現在可以同時出牌。');}if(!busy)syncModal();
  }catch(error){
    if(remote===room&&!authBusy){
      if(error.status===401||error.status===403)expireAccount();
      else if(error.status===404){clearRoom();returnFromRoom();$('setup-error').textContent='房間已結束，請重新建立房間。';}
      else{pollFailures++;renderConnection();if(pollFailures===3)toast('連線暫時中斷，正在自動重連。進度會保留。');}
    }
  }finally{polling=false;if(received&&remote===room&&(view.handOpen!==desiredHandOpen()||view.stage!==state.stage||view.round!==state.round))pollRoom();}
}
function renderConnection(){$('connection-pill').innerHTML=`<i></i> ${remote?pollFailures?'正在重新連線':`房間 ${escapeHTML(remote.code)}`:'單人遠征'}`;}
render();updateSound();
const sceneReady=import('./scene.js?v=20261213-routes1').then(async({createBattlefield})=>{scene=await createBattlefield($('battlefield'),{onError:toast,initial:state,encounters:data.enemies,floors:data.floors,cards:data.cards,onCharacterClick:index=>{if(index===actor())setHandOpen(!handOpen);else toast('點擊自己的角色，可以查看手牌。');}});scene.setMotion(settings.motion);scene.setSpeed(settings.fast);scene.update(state);}).catch(error=>{console.error(error);$('scene-loading').innerHTML='<span>3D 戰場無法載入，請確認瀏覽器支援 WebGL。卡牌仍可正常遊玩。</span>';});
try{
  const response=await fetch('/api/health',{signal:AbortSignal.timeout(2500)});
  if(response.ok){
    const health=await response.json();
    serverAvailable=health.service==='arcana'&&health.features>=8;
    serverOutdated=health.service==='arcana'&&!serverAvailable;
    if(serverAvailable)account=(await request('/api/auth/me')).user;
  }
}catch{}
setInterval(pollRoom,500);document.addEventListener('visibilitychange',()=>{if(remote)pollRoom();});openStartScreen();
document.addEventListener('input',event=>{if(event.target.id==='start-name')setup.name=event.target.value;if(event.target.id==='start-code')setup.code=event.target.value.toUpperCase();});


async function toggleFullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else toast('戰場已填滿視窗；此瀏覽器未開放系統全螢幕。');
  }catch{toast('戰場已填滿視窗；可使用瀏覽器的全螢幕功能。');}
}
$('fullscreen-toggle').addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',()=>{$('fullscreen-toggle').setAttribute('aria-label',document.fullscreenElement?'離開全螢幕':'切換全螢幕');$('fullscreen-toggle').title=document.fullscreenElement?'離開全螢幕 · Esc':'切換全螢幕 · F';});

$('hand-prev').addEventListener('click',()=>{handPage--;render();});
$('hand-next').addEventListener('click',()=>{handPage++;render();});
addEventListener('resize',()=>{handPage=0;render();});
$('zoom-in').addEventListener('click',()=>scene?.zoom(-160));
$('zoom-out').addEventListener('click',()=>scene?.zoom(160));
function hideStatus(){statusTooltip.hidden=true;statusTarget?.removeAttribute('aria-describedby');statusTarget=null;}
function showStatus(target){
  hideStatus();statusTarget=target;target.setAttribute('aria-describedby','status-tooltip');
  statusTooltip.replaceChildren();const name=document.createElement('strong');name.textContent=target.dataset.statusName;const detail=document.createElement('span');detail.textContent=target.dataset.tooltip;statusTooltip.append(name,detail);statusTooltip.hidden=false;
  const r=target.getBoundingClientRect(),box=statusTooltip.getBoundingClientRect();
  statusTooltip.style.left=`${Math.max(10,Math.min(innerWidth-box.width-10,r.left+r.width/2-box.width/2))}px`;
  statusTooltip.style.top=`${r.top>box.height+18?r.top-box.height-10:Math.min(innerHeight-box.height-10,r.bottom+10)}px`;
}
document.addEventListener('pointerover',event=>{const target=event.target.closest('[data-tooltip]');if(target)showStatus(target);});
document.addEventListener('pointerout',event=>{if(event.target.closest('[data-tooltip]')&&!event.relatedTarget?.closest?.('[data-tooltip]'))hideStatus();});
document.addEventListener('focusin',event=>{const target=event.target.closest('[data-tooltip]');if(target)showStatus(target);});
document.addEventListener('focusout',event=>{if(event.target.closest('[data-tooltip]'))hideStatus();});
document.addEventListener('click',event=>{const target=event.target.closest('[data-tooltip]');if(target)showStatus(target);else hideStatus();});
addEventListener('resize',hideStatus);

$('open-hand').addEventListener('click',()=>setHandOpen(true));
$('hand-close').addEventListener('click',()=>setHandOpen(false));

document.addEventListener('pointermove',event=>{const target=event.target.closest('[data-tooltip]');if(target&&statusTooltip.hidden)showStatus(target);});
