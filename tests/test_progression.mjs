import {testAnswer} from './answer_helpers.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createGame} from '../dist/game.js';
import {questionDifficulty,handWindow,zoomDistance} from '../dist/rules.js';
const data=JSON.parse(readFileSync(new URL('../dist/data.json',import.meta.url)));
assert.equal(Object.keys(data.cards).length,40);assert.equal(data.questions.length,464);
for(const topic of ['資料結構','演算法','作業系統','計算機組織'])for(const difficulty of [1,2,3])assert.equal(data.questions.filter(q=>q.topic===topic&&q.difficulty===difficulty).length,difficulty===3?60:28);
for(const e of data.enemies){assert.ok(e.formation.length>=2&&e.formation.length<=3);assert.ok(new Set(e.formation.map(u=>u.cycle.join(','))).size>=2);}
for(const width of [320,390,844,1280])for(let length=0;length<=8;length++){let indices=[];for(let page=0;page<handWindow(length,0,width).pages;page++){const w=handWindow(length,page,width);for(let i=w.start;i<w.end;i++)indices.push(i);}assert.deepEqual(indices,Array.from({length},(_,i)=>i));}
assert.ok(zoomDistance(14.6,150)>14.6);assert.equal(questionDifficulty(data.cards.meteor,{strength:0,shield:0},{questionTier:1}),3);
const g=createGame(data);g.start('coop');const s=g.state;Object.assign(s.enemy,{hp:1000,maxHp:1000});Object.assign(s.enemies[1],{hp:200,maxHp:200});s.players.forEach(p=>Object.assign(p,{energy:50,draw:Array(20).fill('strike'),discard:[]}));s.players[0].hand=['strength','precision','fortify','guard','poison','mark','recycle','quickshot'];s.players[1].hand=['overclock','flow','gift','teamstrength','momentum'];
const out=[];const keys=(o,list)=>Object.fromEntries(list.map(k=>[k,o[k]??null]));
function snap(){out.push({round:s.round,ready:[...s.ready],combo:s.combo,total:s.total,enemies:s.enemies.map(e=>keys(e,['hp','shield','charge','weak','vulnerable','poison','intent'])),players:s.players.map(p=>({...keys(p,['hp','shield','energy','armor','strength','dexterity','fortify','nextEnergy','drawPower']),hand:p.hand.length,draw:p.draw.length,discard:p.discard.length,exhausted:p.exhausted.length})),events:s.events.map(e=>keys(e,['id','kind','actor','enemyId','targetId','type','value','damage','hits']))});}
for(const [actor,ids] of [[0,['strength','precision','fortify','guard','poison','mark','quickshot','recycle']],[1,['overclock','flow','gift','teamstrength','momentum']]])for(const id of ids){g.apply(actor,{type:'prepare',index:s.players[actor].hand.indexOf(id)});g.apply(actor,{type:'answer',answer:testAnswer(s.pendingByPlayer[actor].question)});snap();}
for(let i=0;i<4;i++){g.apply(1,{type:'end'});snap();g.apply(0,{type:'end'});snap();}
const python=JSON.parse(execFileSync('python3',[fileURLToPath(new URL('./progression_fixture.py',import.meta.url))],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},encoding:'utf8'}));assert.deepEqual(out,python,'The browser and authoritative server must agree across multi-enemy rounds.');
console.log('Content, difficulty, hand paging, zoom, and JavaScript/Python cooperative rule parity passed.');
