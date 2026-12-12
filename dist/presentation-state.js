export const playerVisualFields=['hp','maxHp','shield','energy','armor','strength','dexterity','fortify','nextEnergy','drawPower'];
export function captureVisual(state){
  const enemies=(state.enemies??[state.enemy]).map(e=>Object.fromEntries(['id','hp','maxHp','shield','weak','vulnerable','poison','charge','intent'].map(k=>[k,typeof e[k]==='object'?structuredClone(e[k]):e[k]??0])));
  return {stage:state.stage,players:state.players.map(p=>Object.fromEntries(playerVisualFields.map(k=>[k,p[k]||0]))),enemies,enemy:enemies[0]};
}
export function enemyIntent(enemy,round=1){
  const moves=enemy.moves||[{name:enemy.attackName,style:'lunge',clip:'1H_Melee_Attack_Stab',hits:1}];
  const cycle=enemy.cycle??['attack','attack','attack'],step=(round-1+(enemy.cycleOffset??0))%cycle.length,coop=enemy.partySize===2;
  const sweep=coop&&(round-enemy.slot+2)%4===0;
  const kind=coop&&(round===1||sweep)?'attack':cycle[step];
  if(kind!=='attack')return {kind,name:kind==='guard'?'架起防線':'蓄勢待發',style:'support',clip:'Spellcast_Raise',hits:0,damage:0,value:kind==='guard'?enemy.guard:(enemy.chargeGain??2),cycleStep:step+1,cycleLength:cycle.length};
  const move={...moves[(round-1)%moves.length]},pressure=enemy.pressureStep?Math.min(enemy.pressureCap,Math.max(0,round-enemy.pressureAfter)*enemy.pressureStep):0,base=enemy.damage+(enemy.charge??0)+pressure;
  const raw=sweep&&enemy.attackTarget!=='all'?Math.ceil(base*.5):base;
  return {...move,pressure,kind:'attack',damage:enemy.weak?Math.floor(raw*.75):raw,target:sweep?'all':enemy.attackTarget??'single',targetActor:(round-1+(enemy.slot??0))%(enemy.partySize??2),cycleStep:step+1,cycleLength:cycle.length};
}
export function splitDamage(total,count=1){return Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));}
export function easedValue(from,to,progress){const t=Math.max(0,Math.min(1,progress)),ease=1-Math.pow(1-t,3);return from+(to-from)*ease;}

// Use event snapshots: the authoritative state may already include later hits.
export function defeatedEnemies(event){
  const before=event.visualBefore?.enemies??[];
  return (event.visualAfter?.enemies??[]).filter(enemy=>enemy.hp<=0&&before.some(prior=>prior.id===enemy.id&&prior.hp>0)).map(enemy=>enemy.id);
}
// Only these players need their cards put away for the current animation.
export function playerActing(event,index,count){
  if(!event)return false;
  if(event.kind==='card'||event.kind==='turnstart')return event.actor===index;
  if(event.kind==='enemy')return (event.targets??Array.from({length:count},(_,i)=>i)).includes(index);
  return event.kind==='roundend';
}
