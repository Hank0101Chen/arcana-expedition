export const HAND_LIMIT=8;
export const difficultyLabel=level=>({1:'基礎',2:'進階',3:'挑戰'})[level]||'基礎';
export const attackTypes=new Set(['attack']);
export const upgradeBonus=(card,player)=>player.upgrades?.includes(card.name)?3:0;
export function attackValue(card,player,enemy){
  let value=card.value;
  if(card.shieldScale)value=Math.min(32,value+Math.floor(player.shield/2));
  value+=(player.strength||0)+upgradeBonus(card,player);
  return enemy.vulnerable>0?Math.floor(value*1.5):value;
}
export function cardPreview(card,player,enemy,{base=false}={}){
  let value=card.value,description=card.description;
  if(card.type==='attack'){
    value=base?card.value:attackValue(card,player,enemy);
    description=`造成 ${value} 點傷害${card.drawBonus?`，並抽 ${card.drawBonus} 張牌`:''}${card.healBonus?`，並恢復自己 ${card.healBonus} 點生命`:''}。${card.exhaust?'消耗。':''}`;
  }else if(['shield','teamshield'].includes(card.type)){
    value=card.value+(base?0:(player.dexterity||0)+upgradeBonus(card,player));
    description=description.replace(`${card.value} 點護盾`,`${value} 點護盾`);
  }
  return {value,description,changed:value!==card.value,direction:value>card.value?'raised':value<card.value?'lowered':'base'};
}
export function questionDifficulty(card,player,enemy){
  const damage=card.type==='attack'?attackValue(card,player,enemy):0;
  return Math.min(3,Math.max(card.difficulty||1,enemy.questionTier||1,damage>=28?3:damage>=16?2:1));
}
export function handWindow(length,page,width,height=Infinity){
  const size=width<=1100||height<600?3:5,pages=Math.max(1,Math.ceil(length/size)),current=Math.min(Math.max(0,page),pages-1);
  return {size,pages,page:current,start:current*size,end:Math.min(length,(current+1)*size)};
}
export function zoomDistance(distance,delta,mode=0){
  const pixels=delta*(mode===1?16:mode===2?600:1);
  return Math.min(22,Math.max(10,distance*Math.exp(Math.min(250,Math.max(-250,pixels))*.0015)));
}
