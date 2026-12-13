import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame} from '../dist/game.js';
import {createEventQueue} from '../dist/event-queue.js';
import {enemyIntent,splitDamage,captureVisual,defeatedEnemies,playerActing} from '../dist/presentation-state.js';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
const g=createGame(data);g.start('coop');const s=g.state;s.enemies.forEach(e=>{e.attackTarget='all';e.cycle=['attack'];});s.round=2;s.players[0].shield=6;s.players[1].shield=20;g.apply(0,{type:'end'});g.apply(1,{type:'end'});
const e=s.events.find(e=>e.kind==='enemy');assert.equal(e.impacts.length,2);assert.equal(e.impacts[0].visualAfter.players[0].shield,2);assert.equal(e.impacts[1].visualAfter.players[0].hp,51);assert.equal(e.visualAfter.players[1].shield,13);assert.equal(s.events.find(e=>e.kind==='roundend').visualAfter.players[1].shield,0);
assert.deepEqual(e.targets,[0,1]);
for(const battle of data.enemies)for(const [slot,unit] of battle.formation.entries()){
  for(let round=1;round<=12;round++){
    const move=enemyIntent({...unit,slot,partySize:2},round);
    if(move.kind!=='attack')continue;
    assert.equal(move.target,'all');
    assert.equal(move.damage,unit.attackTarget==='all'?unit.damage:Math.ceil(unit.damage/2));
  }
}
const before=structuredClone(e.visualBefore);s.enemies[0].hp=900;assert.deepEqual(e.visualBefore,before);
for(const battle of data.enemies)for(const u of battle.formation)for(let round=1;round<8;round++){const move=enemyIntent({...u,weak:0},round);if(move.kind==='attack')assert.equal(splitDamage(move.damage,move.hits).reduce((a,b)=>a+b,0),u.damage);}
// A poll may deliver player 2 while player 1 is still animating. Never overlap,
// truncate the current animation, or replay duplicates from an action response.
const order=[],gates=[];let active=0,maxActive=0;
const queue=createEventQueue(async event=>{active++;maxActive=Math.max(maxActive,active);order.push(`start${event.id}`);await new Promise(resolve=>gates.push(resolve));order.push(`end${event.id}`);active--;});
const first=queue.enqueue([{id:1}]);queue.enqueue([{id:1},{id:2}]);assert.deepEqual(order,['start1']);gates.shift()();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(order,['start1','end1','start2']);queue.enqueue([{id:2},{id:3}]);gates.shift()();await new Promise(resolve=>setTimeout(resolve,0));gates.shift()();await first;assert.equal(maxActive,1);assert.deepEqual(order,['start1','end1','start2','end2','start3','end3']);
console.log('Per-hit HP/block frames, independent snapshots, enemy cycles and strictly serial, deduplicated animation queue passed.');

// Fatal card hits, poison, and a bonus that defeats a second enemy must all
// animate exactly once. Already-dead enemies are absent from the transition.
const fatalBefore={enemies:[{id:'a',hp:12},{id:'b',hp:6},{id:'c',hp:0}]};
for(const kind of ['card','status']){
  assert.deepEqual(defeatedEnemies({kind,visualBefore:fatalBefore,visualAfter:{enemies:[{id:'a',hp:0},{id:'b',hp:6},{id:'c',hp:0}]}}),['a']);
}
assert.deepEqual(defeatedEnemies({visualBefore:fatalBefore,visualAfter:{enemies:[{id:'a',hp:0},{id:'b',hp:0},{id:'c',hp:0}]}}),['a','b']);
assert.deepEqual(defeatedEnemies({visualBefore:fatalBefore,visualAfter:fatalBefore}),[]);
assert.deepEqual(defeatedEnemies({}),[]);
console.log('Fatal-hit snapshots passed: attacks, poison, bonus double kills, and no repeat defeats.');
assert.equal(playerActing({kind:'card',actor:0},0,2),true);
assert.equal(playerActing({kind:'card',actor:0},1,2),false,'The teammate must keep holding cards while the other player casts.');
assert.equal(playerActing({kind:'enemy',targets:[1]},0,2),false);
assert.equal(playerActing({kind:'enemy',targets:[1]},1,2),true);
assert.equal(playerActing({kind:'enemy'},1,2),true);
assert.equal(playerActing({kind:'enemySupport'},1,2),false);
assert.equal(playerActing(null,0,2),false);
console.log('Independent hand poses passed: only the caster or hit targets put away cards.');
