import {testAnswer} from './answer_helpers.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame} from '../dist/game.js';
import {cardDescription} from '../dist/party.js';
import {enemyIntent} from '../dist/presentation-state.js';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
for(const role of ['knight','mage']){
 const g=createGame(data);g.start('solo',[role]);const s=g.state;
 assert.equal(s.players.length,1);assert.equal(s.players[0].roleId,role);assert.equal(s.players[0].model,data.roles[role].model);assert.deepEqual(s.players[0].deck,data.roles[role].soloDeck);
 assert.throws(()=>g.apply(1,{type:'end'}));g.apply(0,{type:'end'});assert.equal(s.round,2);assert.equal(s.active,0);assert.equal(s.ready.length,1);assert.equal(s.pendingByPlayer.length,1);
 const gift=s.players[0];gift.hand=['gift'];gift.energy=3;g.apply(0,{type:'prepare',index:0});g.apply(0,{type:'answer',answer:testAnswer(s.pendingByPlayer[0].question)});assert.equal(gift.nextEnergy,2);assert.match(cardDescription(data.cards.gift,s),/下回合/);g.apply(0,{type:'end'});assert.equal(gift.energy,5);
 for(let stage=0;stage<12;stage++){
  const legacy=structuredClone(s);legacy.stage=stage;legacy.features=4;legacy.enemy={hp:100,maxHp:100};legacy.enemies=undefined;g.restore(legacy);
  assert.equal(g.state.enemies.length,2);
  g.state.enemies.forEach((e,i)=>{assert.ok(e.maxHp<data.enemies[stage].formation[i].hp);assert.ok(e.damage<=data.enemies[stage].formation[i].damage);for(let r=1;r<=9;r++){const move=enemyIntent(e,r);if(move.kind==='attack')assert.equal(move.target,'all');}});
 }
}
for(const role of ['knight','mage']){
 const g=createGame(data);g.start('coop',[role,role]);const s=g.state;assert.equal(s.players.length,2);assert.notEqual(s.players[0].hand,s.players[1].hand);assert.deepEqual(s.players.map(p=>p.roleId),[role,role]);
 g.apply(0,{type:'prepare',index:0});g.apply(1,{type:'prepare',index:0});assert.ok(s.pendingByPlayer.every(Boolean));
}
for(const args of [['solo',['knight','mage']],['coop',['mage']],['solo',['bad']],['solo',['__proto__']]])assert.throws(()=>createGame(data).start(...args));
// Every card remains usable without an absent teammate; the one reward advances immediately.
for(const [id,card] of Object.entries(data.cards))for(const correct of [true,false]){
 const g=createGame(data);g.start('solo',['mage']);const s=g.state,p=s.players[0];p.hand=[id];p.energy=8;p.draw=['strike','guard'];p.discard=['sort'];p.hp=20;s.enemy.hp=999;
 g.apply(0,{type:'prepare',index:0});const q=s.pendingByPlayer[0].question;g.apply(0,{type:'answer',answer:testAnswer(q,correct)});assert.ok(p.energy>=0&&p.hp<=p.maxHp&&p.hand.length<=8);
}
const g=createGame(data);g.start('solo');g.state.enemies.forEach(e=>e.hp=1);g.state.players[0].hand=['strike','sort'];
for(let i=0;i<2;i++){g.apply(0,{type:'prepare',index:0});g.apply(0,{type:'answer',answer:testAnswer(g.state.pendingByPlayer[0].question)});}
assert.equal(g.state.phase,'reward');g.apply(0,{type:'reward',cardId:g.state.rewardChoices[0]});assert.equal(g.state.stage,1);assert.equal(g.state.phase,'battle');
console.log('Party rules passed: true one-character solo, duplicate classes, every solo card, valid targeting, one reward, save migration.');
const {execFileSync}=await import('node:child_process');const {fileURLToPath}=await import('node:url');const {makeFormation}=await import('../dist/party.js');
const fixture=[];const pick=(value,keys)=>Object.fromEntries(keys.map(k=>[k,value[k]]));
for(const [mode,roles] of [['solo',['knight']],['solo',['mage']],['coop',['knight','knight']],['coop',['mage','mage']]]){
 const g=createGame(data);g.start(mode,roles);
 for(let stage=0;stage<12;stage++)fixture.push({mode,stage,players:g.state.players.map(p=>pick(p,['seat','roleId','model','maxHp','deck','hand'])),enemies:makeFormation(data,stage,mode,roles.length).map(e=>pick({...e,intent:enemyIntent(e,1)},['id','hp','maxHp','damage','guard','rest','partySize','chargeGain','pressureAfter','pressureStep','pressureCap','intent']))});
}
const online=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./party_fixture.py',import.meta.url))],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}}));assert.deepEqual(fixture,online,'Solo scaling and both duplicate-class rosters must match the authoritative server.');
