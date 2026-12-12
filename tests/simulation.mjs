import {testAnswer} from './answer_helpers.mjs';
import {createGame} from '../dist/game.js';
export function seededRandom(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
// Deterministic heuristic policies give regression evidence, not human win-rate predictions.
export function simulate(data,{mode='solo',roles=['knight'],accuracy=1,strategy='careful',seed=1,chooseRoute=null}={}){
 const previous=Math.random;Math.random=seededRandom(seed*31);
 try{
  const game=createGame(data);game.start(mode,roles);const s=game.state;let limit=0,enemyPhases=0,damageTaken=0;
  while(['battle','reward'].includes(s.phase)&&limit++<3000){
   const actor=s.phase==='reward'?s.players.findIndex((_,i)=>!s.rewardPicks[i]):s.ready.findIndex(x=>!x),p=s.players[actor];
   if(s.phase==='reward'){
    const options=s.rewardChoices;let pick=options.find(id=>data.cards[id].type==='attack');
    if(p.deck.filter(id=>data.cards[id].type==='heal'||data.cards[id].healBonus).length<2&&strategy==='careful')pick=options.find(id=>data.cards[id].type==='heal'||data.cards[id].healBonus)??pick;
    const route=chooseRoute?chooseRoute(s,actor):s.branches[(s.stage+actor)%s.branches.length];
    game.apply(actor,{type:'reward',cardId:pick??options[0],route});continue;
   }
   const incoming=s.enemies.filter(e=>e.hp>0).reduce((n,e)=>n+(e.intent.kind==='attack'&&(e.intent.target==='all'||e.intent.targetActor===actor)?e.intent.damage:0),0),threat=Math.max(0,incoming-p.shield);
   const priority=c=>c.type==='heal'?(s.players.some(x=>x.hp<x.maxHp-c.value*.8)?90:-20):['shield','teamshield'].includes(c.type)?(strategy==='careful'&&threat>0?65+Math.min(c.value,threat):0):c.type==='attack'?60+c.value*.2:['strength','teamstrength','power','poison','energy','draw'].includes(c.type)?75:20;
   const cards=p.hand.map((id,index)=>({id,index,c:data.cards[id]})).filter(x=>x.c.cost<=p.energy).sort((a,b)=>priority(b.c)-priority(a.c));
   if(!cards.length){const hp=s.players.reduce((n,p)=>n+p.hp,0),round=s.round;game.apply(actor,{type:'end'});damageTaken+=Math.max(0,hp-s.players.reduce((n,p)=>n+p.hp,0));if(s.round!==round||s.phase==='lost')enemyPhases++;continue;}
   const enemy=s.enemies.find(e=>e.hp>0);game.apply(actor,{type:'prepare',index:cards[0].index,targetId:enemy.id});const pending=s.pendingByPlayer[actor];game.apply(actor,{type:'answer',pendingId:pending.id,answer:testAnswer(pending.question,Math.random()<accuracy)});
  }
  if(limit>=3000)throw Error('Simulation stalled');
  return {phase:s.phase,stage:s.stage,enemyPhases,damageTaken,hp:s.players.reduce((n,p)=>n+p.hp,0),total:s.total};
 }finally{Math.random=previous;}
}
