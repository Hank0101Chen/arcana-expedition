import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {simulate} from './simulation.mjs';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url))),results=[];
const count=process.argv.includes('--report')?60:20;
for(const role of ['knight','mage'])for(const accuracy of [1,.85,.65])for(const strategy of ['careful','rush']){
 const trials=Array.from({length:count},(_,i)=>simulate(data,{roles:[role],accuracy,strategy,seed:i+1}));
 results.push({role,accuracy,strategy,wins:trials.filter(t=>t.phase==='won').length,trials:count,averageEnemyPhases:+(trials.reduce((n,t)=>n+t.enemyPhases,0)/count).toFixed(1),averageDamageTaken:+(trials.reduce((n,t)=>n+t.damageTaken,0)/count).toFixed(1)});
}
for(const role of ['knight','mage']){
 const get=(a,s)=>results.find(r=>r.role===role&&r.accuracy===a&&r.strategy===s);
 assert.ok(get(1,'careful').wins>=count*.85,'Both roles must be viable with correct answers and defense.');
 assert.ok(get(.85,'careful').wins>get(.85,'rush').wins,'Defense must improve survival, not merely delay victory.');
 assert.ok(get(.65,'careful').wins<get(1,'careful').wins,'Low answer accuracy must remain meaningfully challenging.');
 assert.ok(get(.65,'rush').wins<count*.5,'Solo should not reward ignoring defense and accuracy.');
 assert.ok(get(1,'careful').averageEnemyPhases>=20,'A solo expedition should involve sustained encounters.');
}
if(process.argv.includes('--report'))writeFileSync(new URL('./solo-balance-report.json',import.meta.url),JSON.stringify({method:'Deterministic heuristic simulations. These are regression scenarios, not measured human win rates.',configuration:data.balance.solo,results},null,2)+'\n');
console.log(`Solo balance passed across ${count*12} expeditions; both roles viable, accuracy and defense matter.`);
