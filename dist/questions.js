// Shared question contract. Only numeric strings in the stated unit are accepted.
export const questionKind=q=>q.kind??'choice';
export const kindLabel=q=>({choice:'單選題',boolean:'判斷題',numeric:'數值填答',order:'步驟排序'})[questionKind(q)];
export function validAnswer(q,value){
  const kind=questionKind(q);
  if(kind==='numeric')return typeof value==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())&&Number.isFinite(Number(value));
  if(kind==='order')return Array.isArray(value)&&value.length===q.options.length&&value.every(Number.isInteger)&&new Set(value).size===q.options.length&&value.every(n=>n>=0&&n<q.options.length);
  return Number.isInteger(value)&&value>=0&&value<q.options.length;
}
export function correctAnswer(q,value){
  if(questionKind(q)==='numeric')return Number(value)===q.answer;
  if(questionKind(q)==='order')return value.every((n,i)=>n===q.answer[i]);
  return value===q.answer;
}
export function answerText(q,value=q.answer){
  if(questionKind(q)==='numeric')return `${value}${q.unit?` ${q.unit}`:''}`;
  if(questionKind(q)==='order')return value.map(i=>q.options[i]).join(' → ');
  return q.options[value];
}
export function questionPool(data,state,topic,difficulty){
  const excluded=new Set(state.pendingByPlayer.filter(Boolean).map(p=>p.question.id));
  for(const player of state.players??[])for(const id of player.boundQuestions??[])if(id)excluded.add(id);
  const counts=new Map();
  for(const id of state.seen)counts.set(id,(counts.get(id)??0)+1);
  const eligible=data.questions.filter(q=>!excluded.has(q.id)&&q.difficulty>=difficulty);
  const uses=q=>counts.get(q.id)??0;
  const minimum=data.lesson?.repeat&&eligible.length?Math.min(...eligible.map(uses)):0;
  const unseen=eligible.filter(q=>uses(q)===minimum);
  // Keep the minimum difficulty; exhaust the card's subject before crossing subjects.
  for(const sameTopic of [true,false])for(let tier=difficulty;tier<=3;tier++){
    const pool=unseen.filter(q=>(q.topic===topic)===sameTopic&&q.difficulty===tier);
    if(pool.length)return pool;
  }
  return [];
}
export function useTalent(data,state,actor,pendingId){
  const p=state.players[actor],pending=state.pendingByPlayer[actor];
  if(!pending||pending.id!==pendingId)throw Error('題目已更新，請重新開啟');
  if(p.talentUsed)throw Error('本場戰鬥的天生技已使用');
  const q=pending.question;
  if(p.roleId==='knight'){
    if(questionKind(q)!=='choice'||q.options.length<3)throw Error('戰術判讀適用於三個以上選項的單選題');
    pending.eliminated=[q.options.map((_,i)=>i).find(i=>i!==q.answer)];
  }else pending.hint=q.hint??'先列出題目的已知條件，再判斷要使用的規則；留意「至少」、「最壞情況」與單位。';
  p.talentUsed=true;
  return pending;
}
