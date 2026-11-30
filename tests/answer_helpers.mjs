export function testAnswer(q,correct=true){
 const kind=q.kind??'choice';
 if(kind==='numeric')return String(q.answer+(correct?0:1));
 if(kind==='order')return correct?[...q.answer]:[...q.answer.slice(1),q.answer[0]];
 return correct?q.answer:(q.answer+1)%q.options.length;
}
