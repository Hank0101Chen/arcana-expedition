// Seat identifies the player; roleId controls deck/model. Two seats may share a role.
export function roleIds(data,mode,selection){
  if(!['solo','coop'].includes(mode))throw Error('請選擇單人或雙人模式');
  const roles=selection??(mode==='solo'?['knight']:['knight','mage']);
  if(!Array.isArray(roles)||roles.length!==(mode==='solo'?1:2)||roles.some(id=>!Object.hasOwn(data.roles,id)))throw Error('請選擇有效的角色');
  return [...roles];
}
export function makePlayer(data,roleId,seat,mode,shuffle){
  const role=data.roles[roleId],deck=[...(mode==='solo'?role.soloDeck:role.deck)];
  return {seat,roleId,model:role.model,name:role.name,role:role.label,talentUsed:false,hp:role.hp,maxHp:role.hp,shield:0,energy:3,armor:0,strength:0,dexterity:0,fortify:0,nextEnergy:0,drawPower:0,deck,draw:shuffle(deck.slice(5)),hand:deck.slice(0,5),discard:[],exhausted:[]};
}
export function makeFormation(data,stage,mode,partySize){
  const leader=data.enemies[stage],config=data.balance.solo,solo=mode==='solo',floor=leader.floor-1;
  return leader.formation.slice(0,solo?config.enemyLimit:3).map((definition,slot)=>{
    const hp=solo?Math.max(1,Math.floor((definition.hp*config.hpByFloor[floor]+50)/100)):definition.hp;
    return {...structuredClone(leader),...structuredClone(definition),id:`${stage}:${slot}`,slot,partySize,hp,maxHp:hp,damage:solo?Math.max(1,Math.floor((definition.damage*config.damageByFloor[floor]+50)/100)):definition.damage,guard:solo?Math.max(1,Math.floor((definition.guard*config.guardPercent+50)/100)):definition.guard,pressureAfter:solo?config.pressureAfter:0,pressureStep:solo?config.pressureStep:0,pressureCap:solo?config.pressureCap:0,chargeGain:solo?config.chargeGain:2,rest:solo?(leader.boss?config.bossRest:config.rest):leader.rest,shield:0,charge:0,weak:0,vulnerable:0,poison:0,poisonActor:0,boss:leader.boss&&slot===0};
  });
}
export const partnerActor=(state,actor)=>state.players.length===1?actor:1-actor;

export function cardDescription(card,state){
  if(state.mode!=='solo')return card.description;
  if(card.type==='gift')return `下回合額外獲得 ${card.value} 點能量。`;
  return card.description.replaceAll('兩位隊員各','自己').replaceAll('兩位隊員','自己').replaceAll('全隊各','自己').replaceAll('全隊','自己').replaceAll('隊友','自己').replaceAll('夥伴','自己');
}
