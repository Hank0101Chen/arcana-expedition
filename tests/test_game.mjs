import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from './simulation.mjs';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
for(const roles of [['knight','mage'],['knight','knight'],['mage','mage']]){
 let wins=0;
 for(let seed=1;seed<=20;seed++){const result=simulate(data,{mode:'coop',roles,seed});wins+=result.phase==='won';assert.ok(result.stage>=8,'Cooperative expeditions should reach later floors with correct answers.');}
 assert.ok(wins>=15,`${roles.join('+')} should be viable; won ${wins}/20`);
 console.log(`Cooperative expedition ${roles.join('+')}: ${wins}/20 completed.`);
}
