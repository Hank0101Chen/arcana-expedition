import {testAnswer} from './answer_helpers.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame} from '../dist/game.js';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
for(const id of Object.keys(data.cards))for(const correct of [true,false]){
 const g=createGame(data);g.start('coop');const p=g.state.players[1];Object.assign(p,{hand:[id],energy:5,hp:20,shield:20,draw:['strike','guard'],discard:['sort','cache']});g.state.enemy.hp=1000;
 g.apply(1,{type:'prepare',index:0});const q=g.state.pendingByPlayer[1].question;g.apply(1,{type:'answer',answer:testAnswer(q,correct)});
 assert.ok(p.energy>=0&&p.hp<=p.maxHp&&p.hand.length<=8);assert.equal(g.state.resultsByPlayer[1].cardId,id);assert.equal(g.state.events.at(-1).actor,1);
}
const g=createGame(data);g.start('coop');const s=g.state;s.players[0].hand=['gift'];g.apply(0,{type:'prepare',index:0});g.apply(0,{type:'answer',answer:testAnswer(s.pendingByPlayer[0].question)});g.apply(1,{type:'end'});assert.equal(s.players[1].nextEnergy,2);g.apply(0,{type:'end'});assert.equal(s.players[1].energy,5);
console.log('All 40 cards resolve correctly for either answer; cooperative energy starts on the next shared round.');
